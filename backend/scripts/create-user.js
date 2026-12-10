/**
 * Crea un usuario (o le agrega una membresía si ya existe).
 *
 *   npm run user:create -- --email vet@campo.com --password "Secreta123" \
 *     --name "Dra. Pérez" --client 1 --role OWNER [--farm 2]
 *
 * Roles: VIEWER | MANAGER | ADVISOR | OWNER. Sin --farm la membresía alcanza
 * a todos los establecimientos del cliente.
 */
import { parseArgs } from "node:util";
import bcrypt from "bcryptjs";
import pool from "../src/config/db.js";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    password: { type: "string" },
    name: { type: "string" },
    client: { type: "string" },
    role: { type: "string", default: "VIEWER" },
    farm: { type: "string" },
  },
});

const ROLES = ["VIEWER", "MANAGER", "ADVISOR", "OWNER"];

async function main() {
  const email = values.email?.trim().toLowerCase();
  if (!email || !values.client) {
    throw new Error("Faltan --email y/o --client");
  }
  if (!ROLES.includes(values.role)) {
    throw new Error(`Rol inválido. Opciones: ${ROLES.join(", ")}`);
  }

  const [existing] = await pool.query("SELECT id FROM users WHERE email = ?", [email]);
  let userId = existing[0]?.id;

  if (!userId) {
    if (!values.password || values.password.length < 8) {
      throw new Error("La contraseña debe tener al menos 8 caracteres");
    }
    const hash = await bcrypt.hash(values.password, 12);
    const [result] = await pool.query(
      "INSERT INTO users (email, password_hash, full_name) VALUES (?, ?, ?)",
      [email, hash, values.name || email],
    );
    userId = result.insertId;
    console.log(`✓ Usuario creado (#${userId}) ${email}`);
  } else {
    console.log(`• Usuario existente (#${userId}) ${email}`);
  }

  // El índice único no impide duplicados con farm_id NULL: se busca antes
  const farmId = values.farm ? Number(values.farm) : null;
  const [current] = await pool.query(
    "SELECT id FROM memberships WHERE user_id = ? AND client_id = ? AND farm_id <=> ?",
    [userId, Number(values.client), farmId],
  );
  if (current.length > 0) {
    await pool.query("UPDATE memberships SET role = ? WHERE id = ?", [
      values.role,
      current[0].id,
    ]);
  } else {
    await pool.query(
      "INSERT INTO memberships (user_id, client_id, farm_id, role) VALUES (?, ?, ?, ?)",
      [userId, Number(values.client), farmId, values.role],
    );
  }
  console.log(
    `✓ Membresía: cliente ${values.client}, ${values.farm ? `establecimiento ${values.farm}` : "todos los establecimientos"}, rol ${values.role}`,
  );
}

main()
  .catch((error) => {
    console.error("✗", error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
