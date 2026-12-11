/**
 * Administración de la plataforma (super admin): organizaciones, usuarios y
 * su registro de auditoría. Solo la usan cuentas con users.is_platform_admin.
 *
 * Los equipos de cada organización se siguen administrando desde /api/team:
 * el super admin tiene acceso de propietario a todas, sin figurar en ellas.
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { createResetLink } from "./account.service.js";
import { inviteUserTx, sendInviteMail } from "./team.service.js";

const fail = (message, status = 422) => new DomainError(message, status);

export async function audit(conn, adminId, action, targetType, targetId, details = null) {
  await conn.query(
    "INSERT INTO platform_audit (admin_user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?)",
    [adminId, action, targetType, targetId, details ? JSON.stringify(details) : null],
  );
}

async function withTx(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

// --- Resumen -----------------------------------------------------------------

export async function getOverview() {
  const [[orgs]] = await pool.query(
    "SELECT COUNT(*) AS total, COALESCE(SUM(is_active), 0) AS active FROM clients",
  );
  const [[farms]] = await pool.query(
    "SELECT COUNT(*) AS total, COALESCE(SUM(total_surface_ha), 0) AS ha FROM farms",
  );
  const [[users]] = await pool.query(
    `SELECT COUNT(*) AS total, COALESCE(SUM(is_active), 0) AS active,
            COALESCE(SUM(last_login_at >= UTC_TIMESTAMP() - INTERVAL 30 DAY), 0) AS active30,
            COALESCE(SUM(must_change_password = 1 AND last_login_at IS NULL AND is_active = 1), 0) AS pending
     FROM users`,
  );
  return {
    organizations: { total: orgs.total, active: Number(orgs.active) },
    farms: { total: farms.total, surfaceHa: Number(farms.ha) },
    users: {
      total: users.total,
      active: Number(users.active),
      loggedInLast30Days: Number(users.active30),
      pendingActivation: Number(users.pending),
    },
  };
}

// --- Organizaciones ----------------------------------------------------------

export async function listOrganizations() {
  const [rows] = await pool.query(
    `SELECT c.id, c.business_name, c.cuit, c.email, c.phone, c.is_active, c.suspended_at,
            c.suspension_reason, c.notes, c.created_at,
            (SELECT COUNT(*) FROM farms f WHERE f.client_id = c.id) AS farms,
            (SELECT COALESCE(SUM(f.total_surface_ha), 0) FROM farms f WHERE f.client_id = c.id) AS surface_ha,
            (SELECT COUNT(DISTINCT m.user_id) FROM memberships m WHERE m.client_id = c.id) AS users,
            (SELECT MAX(u.last_login_at) FROM memberships m JOIN users u ON u.id = m.user_id
              WHERE m.client_id = c.id) AS last_login_at,
            (SELECT MAX(e.created_at) FROM events e JOIN farms f ON f.id = e.farm_id
              WHERE f.client_id = c.id) AS last_event_at
     FROM clients c ORDER BY c.business_name`,
  );
  const [owners] = await pool.query(
    `SELECT DISTINCT m.client_id, u.id, u.full_name, u.email
     FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.role = 'OWNER' AND m.farm_id IS NULL ORDER BY u.full_name`,
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.business_name,
    cuit: r.cuit,
    email: r.email,
    phone: r.phone,
    notes: r.notes,
    isActive: Boolean(r.is_active),
    suspendedAt: r.suspended_at,
    suspensionReason: r.suspension_reason,
    createdAt: r.created_at,
    farms: r.farms,
    surfaceHa: Number(r.surface_ha),
    users: r.users,
    lastLoginAt: r.last_login_at,
    lastEventAt: r.last_event_at,
    owners: owners
      .filter((o) => o.client_id === r.id)
      .map((o) => ({ id: o.id, fullName: o.full_name, email: o.email })),
  }));
}

async function assertCuitFree(conn, cuit, exceptId = null) {
  if (!cuit) return;
  const [[dup]] = await conn.query("SELECT id FROM clients WHERE cuit = ? AND id <> ?", [cuit, exceptId ?? 0]);
  if (dup) throw fail("Ya hay una organización con ese CUIT", 409);
}

/**
 * Alta de una organización con su propietario (y opcionalmente su primer
 * establecimiento). Si el propietario no tiene usuario, se crea con un enlace
 * de activación.
 */
export async function createOrganization(data, admin) {
  const invite = await withTx(async (conn) => {
    await assertCuitFree(conn, data.cuit);
    const [r] = await conn.query(
      "INSERT INTO clients (business_name, cuit, email, phone, notes) VALUES (?, ?, ?, ?, ?)",
      [data.name, data.cuit || null, data.email || null, data.phone || null, data.notes || null],
    );
    const clientId = r.insertId;
    let farmId = null;
    if (data.farm) {
      const [f] = await conn.query(
        "INSERT INTO farms (client_id, name, location, total_surface_ha) VALUES (?, ?, ?, ?)",
        [clientId, data.farm.name, data.farm.location || null, data.farm.totalSurfaceHa],
      );
      farmId = f.insertId;
    }
    const owner = await inviteUserTx(
      conn,
      clientId,
      { email: data.owner.email, fullName: data.owner.fullName, role: "OWNER", farmId: null },
      admin,
    );
    await audit(conn, admin.id, "ORGANIZACION_CREADA", "ORGANIZACION", clientId, {
      name: data.name,
      owner: data.owner.email,
      farm: data.farm?.name ?? null,
    });
    return { ...owner, clientId, farmId };
  });
  const mailSent = await sendInviteMail(invite, admin);
  return {
    id: invite.clientId,
    farmId: invite.farmId,
    owner: { userId: invite.userId, created: invite.created, link: invite.link, mailSent },
  };
}

export async function updateOrganization(clientId, data, admin) {
  return withTx(async (conn) => {
    const [[org]] = await conn.query("SELECT * FROM clients WHERE id = ? FOR UPDATE", [clientId]);
    if (!org) throw fail("Organización no encontrada", 404);
    const map = { name: "business_name", cuit: "cuit", email: "email", phone: "phone", notes: "notes" };
    const sets = [];
    const params = [];
    const changes = {};
    for (const [k, col] of Object.entries(map)) {
      if (data[k] === undefined) continue;
      const value = data[k] === "" ? null : data[k];
      if (k === "cuit") await assertCuitFree(conn, value, clientId);
      sets.push(`${col} = ?`);
      params.push(value);
      if (value !== org[col]) changes[k] = value;
    }
    if (sets.length) await conn.query(`UPDATE clients SET ${sets.join(", ")} WHERE id = ?`, [...params, clientId]);
    if (Object.keys(changes).length) await audit(conn, admin.id, "ORGANIZACION_EDITADA", "ORGANIZACION", clientId, changes);
  });
}

/** Suspende o reactiva una organización. Sus datos no se tocan. */
export async function setOrganizationActive(clientId, active, reason, admin) {
  return withTx(async (conn) => {
    const [[org]] = await conn.query("SELECT id, is_active FROM clients WHERE id = ? FOR UPDATE", [clientId]);
    if (!org) throw fail("Organización no encontrada", 404);
    if (Boolean(org.is_active) === active) {
      throw fail(active ? "La organización ya está activa" : "La organización ya está suspendida");
    }
    if (active) {
      await conn.query(
        "UPDATE clients SET is_active = 1, suspended_at = NULL, suspension_reason = NULL WHERE id = ?",
        [clientId],
      );
    } else {
      await conn.query(
        "UPDATE clients SET is_active = 0, suspended_at = UTC_TIMESTAMP(), suspension_reason = ? WHERE id = ?",
        [reason, clientId],
      );
    }
    await audit(conn, admin.id, active ? "ORGANIZACION_REACTIVADA" : "ORGANIZACION_SUSPENDIDA", "ORGANIZACION", clientId, reason ? { reason } : null);
  });
}

// --- Usuarios ----------------------------------------------------------------

export async function listUsers() {
  const [rows] = await pool.query(
    `SELECT u.id, u.email, u.full_name, u.is_active, u.is_platform_admin, u.must_change_password,
            u.last_login_at, u.created_at,
            m.id AS membership_id, m.client_id, c.business_name, c.is_active AS client_active,
            m.farm_id, f.name AS farm_name, m.role
     FROM users u
     LEFT JOIN memberships m ON m.user_id = u.id
     LEFT JOIN clients c ON c.id = m.client_id
     LEFT JOIN farms f ON f.id = m.farm_id
     ORDER BY u.full_name, c.business_name, m.farm_id IS NOT NULL, f.name`,
  );
  const users = new Map();
  for (const r of rows) {
    if (!users.has(r.id)) {
      users.set(r.id, {
        id: r.id,
        email: r.email,
        fullName: r.full_name,
        isActive: Boolean(r.is_active),
        isPlatformAdmin: Boolean(r.is_platform_admin),
        pendingActivation: Boolean(r.must_change_password) && !r.last_login_at,
        lastLoginAt: r.last_login_at,
        createdAt: r.created_at,
        memberships: [],
      });
    }
    if (r.membership_id) {
      users.get(r.id).memberships.push({
        id: r.membership_id,
        clientId: r.client_id,
        clientName: r.business_name,
        clientActive: Boolean(r.client_active),
        farmId: r.farm_id,
        farmName: r.farm_name,
        role: r.role,
      });
    }
  }
  return [...users.values()];
}

async function lockUser(conn, userId) {
  const [[u]] = await conn.query(
    "SELECT id, email, is_active, is_platform_admin, must_change_password, last_login_at FROM users WHERE id = ? FOR UPDATE",
    [userId],
  );
  if (!u) throw fail("Usuario no encontrado", 404);
  return u;
}

/**
 * Organizaciones activas en las que este usuario es el único propietario
 * (activo): desactivarlo las dejaría sin quien administre su equipo.
 */
async function orgsWhereOnlyOwner(conn, userId) {
  const [rows] = await conn.query(
    `SELECT c.business_name FROM memberships m JOIN clients c ON c.id = m.client_id
     WHERE m.user_id = ? AND m.role = 'OWNER' AND m.farm_id IS NULL AND c.is_active = 1
       AND NOT EXISTS (
         SELECT 1 FROM memberships o JOIN users u ON u.id = o.user_id
         WHERE o.client_id = m.client_id AND o.role = 'OWNER' AND o.farm_id IS NULL
           AND o.user_id <> m.user_id AND u.is_active = 1)`,
    [userId],
  );
  return rows.map((r) => r.business_name);
}

/** Activa o desactiva una cuenta en toda la plataforma (sus accesos se conservan). */
export async function setUserActive(userId, active, admin, { force = false } = {}) {
  return withTx(async (conn) => {
    const u = await lockUser(conn, userId);
    if (userId === admin.id) throw fail("No podés desactivar tu propia cuenta");
    if (Boolean(u.is_active) === active) throw fail(active ? "La cuenta ya está activa" : "La cuenta ya está desactivada");
    if (!active && u.is_platform_admin) throw fail("Es administrador de la plataforma: quitale ese permiso antes de desactivarlo");
    if (!active && !force) {
      const orphan = await orgsWhereOnlyOwner(conn, userId);
      if (orphan.length) {
        throw Object.assign(
          fail(`Es el único propietario de ${orphan.join(", ")}: esa organización quedaría sin quien administre su equipo. Confirmá para desactivarlo igual.`, 409),
          { code: "ONLY_OWNER", details: { organizations: orphan } },
        );
      }
    }
    // Desactivar también corta las sesiones abiertas
    await conn.query(
      `UPDATE users SET is_active = ? ${active ? "" : ", password_changed_at = UTC_TIMESTAMP()"} WHERE id = ?`,
      [active ? 1 : 0, userId],
    );
    await audit(conn, admin.id, active ? "USUARIO_ACTIVADO" : "USUARIO_DESACTIVADO", "USUARIO", userId, { email: u.email });
  });
}

/** Da o quita el permiso de administrador de la plataforma. Siempre queda al menos uno. */
export async function setPlatformAdmin(userId, value, admin) {
  return withTx(async (conn) => {
    const u = await lockUser(conn, userId);
    if (Boolean(u.is_platform_admin) === value) throw fail(value ? "Ya es administrador de la plataforma" : "No es administrador de la plataforma");
    if (value && !u.is_active) throw fail("La cuenta está desactivada: activala primero");
    if (!value) {
      const [[r]] = await conn.query(
        "SELECT COUNT(*) AS n FROM users WHERE is_platform_admin = 1 AND is_active = 1 AND id <> ? FOR UPDATE",
        [userId],
      );
      if (r.n === 0) throw fail("Es el único administrador de la plataforma: nombrá a otro antes de quitarle el permiso");
    }
    await conn.query("UPDATE users SET is_platform_admin = ? WHERE id = ?", [value ? 1 : 0, userId]);
    await audit(conn, admin.id, value ? "SUPERADMIN_OTORGADO" : "SUPERADMIN_QUITADO", "USUARIO", userId, { email: u.email });
  });
}

/** Enlace para que el usuario elija una contraseña nueva (lo comparte el super admin). */
export async function issueUserLink(userId, admin) {
  return withTx(async (conn) => {
    const u = await lockUser(conn, userId);
    if (!u.is_active) throw fail("La cuenta está desactivada");
    const purpose = u.must_change_password && !u.last_login_at ? "ACTIVACION" : "RECUPERACION";
    const link = await createResetLink(userId, purpose, admin.id, conn);
    await audit(conn, admin.id, "ENLACE_GENERADO", "USUARIO", userId, { email: u.email, purpose });
    return { ...link, purpose };
  });
}

// --- Auditoría ---------------------------------------------------------------

export async function listAudit({ limit = 200 } = {}) {
  const [rows] = await pool.query(
    `SELECT a.id, a.action, a.target_type, a.target_id, a.details, a.created_at,
            u.full_name AS admin_name,
            CASE a.target_type
              WHEN 'ORGANIZACION' THEN (SELECT business_name FROM clients WHERE id = a.target_id)
              WHEN 'USUARIO' THEN (SELECT full_name FROM users WHERE id = a.target_id)
              WHEN 'ESTABLECIMIENTO' THEN (SELECT name FROM farms WHERE id = a.target_id)
            END AS target_name
     FROM platform_audit a LEFT JOIN users u ON u.id = a.admin_user_id
     ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    targetName: r.target_name,
    details: typeof r.details === "string" ? JSON.parse(r.details) : r.details,
    adminName: r.admin_name,
    createdAt: r.created_at,
  }));
}
