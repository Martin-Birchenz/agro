/**
 * Marca (o desmarca) una cuenta como administrador de la plataforma.
 *
 *   npm run platform:admin -- --email vos@mail.com
 *   npm run platform:admin -- --email otro@mail.com --revoke
 *   npm run platform:admin -- --list
 *
 * Desde Workbench es equivalente a:
 *   UPDATE users SET is_platform_admin = 1 WHERE email = 'vos@mail.com';
 */
import { parseArgs } from "node:util";
import pool from "../src/config/db.js";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    revoke: { type: "boolean", default: false },
    list: { type: "boolean", default: false },
  },
});

async function main() {
  if (values.list) {
    const [rows] = await pool.query(
      "SELECT id, email, full_name, is_active FROM users WHERE is_platform_admin = 1 ORDER BY id",
    );
    if (rows.length === 0) console.log("• No hay administradores de la plataforma");
    for (const r of rows) console.log(`• #${r.id} ${r.email} (${r.full_name})${r.is_active ? "" : " — desactivado"}`);
    return;
  }
  const email = values.email?.trim().toLowerCase();
  if (!email) throw new Error("Falta --email");
  const [[user]] = await pool.query("SELECT id, is_active, is_platform_admin FROM users WHERE email = ?", [email]);
  if (!user) throw new Error(`No hay ningún usuario con el email ${email}`);
  if (!values.revoke && !user.is_active) throw new Error("La cuenta está desactivada");
  if (values.revoke) {
    const [[r]] = await pool.query(
      "SELECT COUNT(*) AS n FROM users WHERE is_platform_admin = 1 AND is_active = 1 AND id <> ?",
      [user.id],
    );
    if (r.n === 0) throw new Error("Es el único administrador de la plataforma: nombrá a otro antes");
  }
  await pool.query("UPDATE users SET is_platform_admin = ? WHERE id = ?", [values.revoke ? 0 : 1, user.id]);
  await pool.query(
    "INSERT INTO platform_audit (admin_user_id, action, target_type, target_id, details) VALUES (NULL, ?, 'USUARIO', ?, ?)",
    [values.revoke ? "SUPERADMIN_QUITADO" : "SUPERADMIN_OTORGADO", user.id, JSON.stringify({ email, via: "consola" })],
  );
  console.log(`✓ ${email} ${values.revoke ? "ya no es" : "ahora es"} administrador de la plataforma. Cerrá sesión y volvé a entrar.`);
}

main()
  .catch((error) => {
    console.error("✗", error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
