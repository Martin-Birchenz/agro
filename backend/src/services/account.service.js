/**
 * Cuentas: contraseñas, enlaces de un solo uso (recuperación y activación)
 * y cambio de contraseña. Del token solo se guarda su hash SHA-256.
 */
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { sendMail } from "./mail.service.js";

export const APP_URL = (process.env.APP_URL || "http://localhost:5173").replace(/\/$/, "");
const BCRYPT_ROUNDS = process.env.NODE_ENV === "test" ? 4 : 12;
const HOUR = 3600 * 1000;
export const TOKEN_TTL = { RECUPERACION: 1 * HOUR, ACTIVACION: 7 * 24 * HOUR };
const MAX_RESETS_PER_HOUR = 3;

export const passwordSchema = z
  .string()
  .min(8, "La contraseña debe tener al menos 8 caracteres")
  .max(100)
  .refine((p) => /[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(p) && /\d/.test(p), "La contraseña debe tener letras y números");

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const hashPassword = (p) => bcrypt.hash(p, BCRYPT_ROUNDS);

/** Crea un enlace de un solo uso. Invalida los anteriores pendientes del usuario. */
export async function createResetLink(userId, purpose, createdBy = null, conn = pool) {
  const token = crypto.randomBytes(32).toString("base64url");
  await conn.query("UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL", [userId]);
  await conn.query(
    "INSERT INTO password_resets (user_id, token_hash, purpose, expires_at, created_by) VALUES (?, ?, ?, ?, ?)",
    [userId, sha256(token), purpose, new Date(Date.now() + TOKEN_TTL[purpose]), createdBy],
  );
  return { url: `${APP_URL}/restablecer?token=${token}`, expiresAt: new Date(Date.now() + TOKEN_TTL[purpose]).toISOString() };
}

/** "Olvidé mi contraseña": nunca revela si el email existe. */
export async function requestPasswordReset(email) {
  const [[user]] = await pool.query("SELECT id, email, full_name, is_active FROM users WHERE email = ?", [email]);
  if (!user || !user.is_active) return;
  const [[recent]] = await pool.query(
    "SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ? AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR)",
    [user.id],
  );
  if (recent.n >= MAX_RESETS_PER_HOUR) return;
  const link = await createResetLink(user.id, "RECUPERACION");
  await sendMail({
    to: user.email,
    subject: "Agro Gestión: elegí una nueva contraseña",
    text: `Hola ${user.full_name}:\n\nPara elegir una nueva contraseña entrá a este enlace (vale por 1 hora):\n${link.url}\n\nSi no lo pediste, ignorá este mensaje: tu contraseña no cambia.`,
  });
}

/** Valida un token sin consumirlo (para mostrar a quién corresponde). */
export async function inspectToken(token) {
  const [[row]] = await pool.query(
    `SELECT pr.id, pr.purpose, pr.expires_at, pr.used_at, u.email, u.full_name, u.is_active
     FROM password_resets pr JOIN users u ON u.id = pr.user_id WHERE pr.token_hash = ?`,
    [sha256(token)],
  );
  if (!row || row.used_at || new Date(row.expires_at) < new Date() || !row.is_active) {
    throw new DomainError("El enlace no es válido o ya venció. Pedí uno nuevo.", 410);
  }
  return { email: row.email, fullName: row.full_name, purpose: row.purpose };
}

export async function resetPassword(token, password) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[row]] = await conn.query(
      `SELECT pr.id, pr.user_id, pr.expires_at, pr.used_at, u.is_active
       FROM password_resets pr JOIN users u ON u.id = pr.user_id WHERE pr.token_hash = ? FOR UPDATE`,
      [sha256(token)],
    );
    if (!row || row.used_at || new Date(row.expires_at) < new Date() || !row.is_active) {
      throw new DomainError("El enlace no es válido o ya venció. Pedí uno nuevo.", 410);
    }
    await conn.query(
      "UPDATE users SET password_hash = ?, must_change_password = 0, password_changed_at = UTC_TIMESTAMP() WHERE id = ?",
      [await hashPassword(password), row.user_id],
    );
    await conn.query("UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL", [row.user_id]);
    await conn.commit();
    return row.user_id;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function changePassword(userId, currentPassword, newPassword) {
  const [[user]] = await pool.query("SELECT password_hash FROM users WHERE id = ?", [userId]);
  if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
    throw new DomainError("La contraseña actual no es correcta", 422);
  }
  if (currentPassword === newPassword) throw new DomainError("La nueva contraseña tiene que ser distinta", 422);
  await pool.query(
    "UPDATE users SET password_hash = ?, must_change_password = 0, password_changed_at = UTC_TIMESTAMP() WHERE id = ?",
    [await hashPassword(newPassword), userId],
  );
}
