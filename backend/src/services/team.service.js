/**
 * Equipo: usuarios con acceso a los campos de una organización (cliente).
 * Solo lo administra un propietario de toda la organización (membresía OWNER
 * con farm_id NULL). La organización nunca se queda sin propietario.
 */
import crypto from "node:crypto";
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { roleForClient } from "./access.service.js";
import { createResetLink, hashPassword } from "./account.service.js";
import { sendMail, mailConfigured } from "./mail.service.js";

const fail = (message, status = 422) => new DomainError(message, status);

export function assertClientAdmin(req, clientId) {
  const id = Number(clientId);
  if (!Number.isInteger(id) || id <= 0) throw fail("Organización inválida", 400);
  const role = roleForClient(req.user.memberships, id);
  if (!req.user.memberships.some((m) => m.client_id === id)) throw fail("Organización no encontrada", 404);
  if (role !== "OWNER") throw fail("Solo el propietario puede administrar el equipo", 403);
  return id;
}

export async function listTeam(clientId) {
  const [[client]] = await pool.query("SELECT id, business_name, is_active FROM clients WHERE id = ?", [clientId]);
  const [farms] = await pool.query("SELECT id, name, location, total_surface_ha FROM farms WHERE client_id = ? ORDER BY name", [clientId]);
  const [rows] = await pool.query(
    `SELECT u.id AS user_id, u.email, u.full_name, u.is_active, u.last_login_at, u.must_change_password,
            m.id AS membership_id, m.farm_id, f.name AS farm_name, m.role, m.created_at
     FROM memberships m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN farms f ON f.id = m.farm_id
     WHERE m.client_id = ?
     ORDER BY u.full_name, m.farm_id IS NOT NULL, f.name`,
    [clientId],
  );
  const users = new Map();
  for (const r of rows) {
    if (!users.has(r.user_id)) {
      users.set(r.user_id, {
        id: r.user_id,
        email: r.email,
        fullName: r.full_name,
        isActive: Boolean(r.is_active),
        lastLoginAt: r.last_login_at,
        pendingActivation: Boolean(r.must_change_password) && !r.last_login_at,
        memberships: [],
      });
    }
    users.get(r.user_id).memberships.push({ id: r.membership_id, farmId: r.farm_id, farmName: r.farm_name, role: r.role });
  }
  return { client: { id: client.id, name: client.business_name, isActive: Boolean(client.is_active) }, farms, users: [...users.values()], mailConfigured: mailConfigured() };
}

async function assertFarmOfClient(conn, clientId, farmId) {
  if (farmId === null) return;
  const [[farm]] = await conn.query("SELECT client_id FROM farms WHERE id = ?", [farmId]);
  if (!farm || farm.client_id !== clientId) throw fail("El establecimiento no es de esta organización");
}

/** Cuenta propietarios de toda la organización, sin contar una membresía (si se va a quitar o cambiar). */
async function ownersLeft(conn, clientId, excludingMembershipIds = []) {
  const [[r]] = await conn.query(
    `SELECT COUNT(DISTINCT m.user_id) AS n FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.client_id = ? AND m.farm_id IS NULL AND m.role = 'OWNER' AND u.is_active = 1
       ${excludingMembershipIds.length ? "AND m.id NOT IN (?)" : ""}`,
    excludingMembershipIds.length ? [clientId, excludingMembershipIds] : [clientId],
  );
  return r.n;
}

async function addMembership(conn, { userId, clientId, farmId, role }) {
  const [[dup]] = await conn.query(
    "SELECT id FROM memberships WHERE user_id = ? AND client_id = ? AND farm_id <=> ?",
    [userId, clientId, farmId],
  );
  if (dup) throw fail(farmId ? "Ya tiene acceso a ese establecimiento: cambiá su rol" : "Ya tiene acceso a todos los campos: cambiá su rol", 409);
  const [r] = await conn.query("INSERT INTO memberships (user_id, client_id, farm_id, role) VALUES (?, ?, ?, ?)", [userId, clientId, farmId, role]);
  return r.insertId;
}

/**
 * Da acceso a una persona, dentro de una transacción ya abierta. Si no tiene
 * usuario, se crea con una contraseña aleatoria y un enlace de activación
 * (7 días) para que elija la suya.
 */
export async function inviteUserTx(conn, clientId, { email, fullName, role, farmId }, inviter) {
  await assertFarmOfClient(conn, clientId, farmId);
  const [[existing]] = await conn.query("SELECT id, full_name, is_active FROM users WHERE email = ?", [email]);
  let userId = existing?.id;
  let link = null;
  if (!existing) {
    const [r] = await conn.query(
      "INSERT INTO users (email, password_hash, full_name, must_change_password) VALUES (?, ?, ?, 1)",
      [email, await hashPassword(crypto.randomBytes(24).toString("base64url")), fullName],
    );
    userId = r.insertId;
    link = await createResetLink(userId, "ACTIVACION", inviter.id, conn);
  } else if (!existing.is_active) {
    throw fail("Ese usuario está desactivado. Escribinos para reactivarlo.");
  }
  await addMembership(conn, { userId, clientId, farmId, role });
  return { userId, created: !existing, link, email, fullName };
}

/** Manda el mail de bienvenida con el enlace de activación (si hay SMTP). */
export async function sendInviteMail(invite, inviter) {
  if (!invite.link) return false;
  const r = await sendMail({
    to: invite.email,
    subject: "Te dieron acceso a Agro Gestión",
    text: `Hola ${invite.fullName}:\n\n${inviter.fullName} te dio acceso a Agro Gestión. Para elegir tu contraseña entrá a este enlace (vale por 7 días):\n${invite.link.url}`,
  });
  return r.sent;
}

export async function inviteUser(clientId, data, inviter) {
  const conn = await pool.getConnection();
  let invite;
  try {
    await conn.beginTransaction();
    invite = await inviteUserTx(conn, clientId, data, inviter);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  const mailSent = await sendInviteMail(invite, inviter);
  return { userId: invite.userId, created: invite.created, link: invite.link, mailSent };
}

export async function grantAccess(clientId, { userId, farmId, role }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertFarmOfClient(conn, clientId, farmId);
    const [[inClient]] = await conn.query("SELECT 1 FROM memberships WHERE user_id = ? AND client_id = ? LIMIT 1", [userId, clientId]);
    if (!inClient) throw fail("Usuario no encontrado", 404);
    const id = await addMembership(conn, { userId, clientId, farmId, role });
    await conn.commit();
    return id;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function lockMembership(conn, clientId, membershipId) {
  const [[m]] = await conn.query("SELECT * FROM memberships WHERE id = ? FOR UPDATE", [membershipId]);
  if (!m || m.client_id !== clientId) throw fail("Acceso no encontrado", 404);
  return m;
}

export async function changeRole(clientId, membershipId, role) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const m = await lockMembership(conn, clientId, membershipId);
    if (m.farm_id === null && m.role === "OWNER" && role !== "OWNER" && (await ownersLeft(conn, clientId, [m.id])) === 0) {
      throw fail("Es el único propietario: nombrá a otro propietario antes de cambiarle el rol");
    }
    await conn.query("UPDATE memberships SET role = ? WHERE id = ?", [role, membershipId]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function revokeMembership(clientId, membershipId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const m = await lockMembership(conn, clientId, membershipId);
    if (m.farm_id === null && m.role === "OWNER" && (await ownersLeft(conn, clientId, [m.id])) === 0) {
      throw fail("Es el único propietario: no se le puede quitar el acceso");
    }
    await conn.query("DELETE FROM memberships WHERE id = ?", [membershipId]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/** Quita todos los accesos de un usuario a esta organización. */
export async function revokeUser(clientId, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [ms] = await conn.query("SELECT id FROM memberships WHERE user_id = ? AND client_id = ? FOR UPDATE", [userId, clientId]);
    if (ms.length === 0) throw fail("Usuario no encontrado", 404);
    if ((await ownersLeft(conn, clientId, ms.map((m) => m.id))) === 0) {
      throw fail("Es el único propietario: no se le puede quitar el acceso");
    }
    await conn.query("DELETE FROM memberships WHERE user_id = ? AND client_id = ?", [userId, clientId]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/** Enlace para que un miembro elija una contraseña nueva (lo comparte el propietario). */
export async function issueResetLink(clientId, userId, adminId) {
  const [[m]] = await pool.query("SELECT 1 FROM memberships WHERE user_id = ? AND client_id = ? LIMIT 1", [userId, clientId]);
  if (!m) throw fail("Usuario no encontrado", 404);
  const [[u]] = await pool.query("SELECT is_active, must_change_password, last_login_at FROM users WHERE id = ?", [userId]);
  if (!u.is_active) throw fail("Ese usuario está desactivado");
  const purpose = u.must_change_password && !u.last_login_at ? "ACTIVACION" : "RECUPERACION";
  return createResetLink(userId, purpose, adminId);
}
