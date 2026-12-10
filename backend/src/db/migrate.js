/**
 * Runner de migraciones SQL versionadas.
 *
 * - Lee backend/migrations/NNN_nombre.sql en orden.
 * - Registra cada versión aplicada en la tabla schema_migrations.
 * - Un archivo NNN_nombre.down.sql opcional revierte la migración.
 *
 * Uso:
 *   npm run migrate              aplica las migraciones pendientes
 *   npm run migrate -- status    muestra el estado
 *   npm run migrate -- down      revierte la última migración aplicada
 *
 * Nota: en MySQL las sentencias DDL hacen commit implícito, por lo que una
 * migración que falla a mitad de camino puede quedar aplicada en parte.
 * Probar siempre primero contra una copia de la base.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(__dirname, "../../migrations");

export async function createMigrationConnection(overrides = {}) {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "agro_gestion",
    multipleStatements: true,
    timezone: "Z",
    ...overrides,
  });
  await connection.query("SET time_zone = '+00:00'");
  return connection;
}

async function listMigrations() {
  const files = await fs.readdir(MIGRATIONS_DIR);
  return files
    .filter((f) => /^\d{3}_.+\.sql$/.test(f) && !f.endsWith(".down.sql"))
    .sort()
    .map((file) => ({
      version: file.slice(0, 3),
      name: file.replace(/\.sql$/, ""),
      file,
      downFile: file.replace(/\.sql$/, ".down.sql"),
    }));
}

async function ensureTable(connection) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(10) NOT NULL PRIMARY KEY,
      name VARCHAR(150) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function appliedVersions(connection) {
  const [rows] = await connection.query(
    "SELECT version FROM schema_migrations ORDER BY version",
  );
  return new Set(rows.map((r) => r.version));
}

export async function migrateUp(connection, { log = console.log } = {}) {
  await ensureTable(connection);
  const applied = await appliedVersions(connection);
  const pending = (await listMigrations()).filter(
    (m) => !applied.has(m.version),
  );

  for (const m of pending) {
    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, m.file), "utf8");
    log(`→ Aplicando ${m.name}`);
    await connection.query(sql);
    await connection.query(
      "INSERT INTO schema_migrations (version, name) VALUES (?, ?)",
      [m.version, m.name],
    );
  }
  log(
    pending.length
      ? `✓ ${pending.length} migración(es) aplicada(s)`
      : "✓ Base al día",
  );
  return pending.map((m) => m.name);
}

export async function migrateDown(connection, { log = console.log } = {}) {
  await ensureTable(connection);
  const [rows] = await connection.query(
    "SELECT version, name FROM schema_migrations ORDER BY version DESC LIMIT 1",
  );
  if (rows.length === 0) {
    log("No hay migraciones aplicadas.");
    return null;
  }
  const last = (await listMigrations()).find(
    (m) => m.version === rows[0].version,
  );
  if (!last) throw new Error(`No se encontró el archivo de ${rows[0].name}`);

  let sql;
  try {
    sql = await fs.readFile(path.join(MIGRATIONS_DIR, last.downFile), "utf8");
  } catch {
    throw new Error(`${last.name} no tiene archivo .down.sql: no es reversible`);
  }
  log(`← Revirtiendo ${last.name}`);
  await connection.query(sql);
  await connection.query("DELETE FROM schema_migrations WHERE version = ?", [
    last.version,
  ]);
  return last.name;
}

async function status(connection) {
  await ensureTable(connection);
  const applied = await appliedVersions(connection);
  for (const m of await listMigrations()) {
    console.log(`${applied.has(m.version) ? "[x]" : "[ ]"} ${m.name}`);
  }
}

const CONNECTION_HINTS = {
  ENOTFOUND: "no se encuentra el servidor: revisá DB_HOST o si el servicio está encendido (en Aiven, que figure Running)",
  ECONNREFUSED: "el servidor rechazó la conexión: revisá que MySQL esté corriendo y el DB_PORT",
  ETIMEDOUT: "se agotó el tiempo de conexión: revisá la red, el firewall o la lista de IPs permitidas",
  ER_ACCESS_DENIED_ERROR: "usuario o contraseña incorrectos (DB_USER / DB_PASSWORD)",
  ER_BAD_DB_ERROR: "la base indicada en DB_NAME no existe",
};

const isCli = process.argv[1] === fileURLToPath(import.meta.url);
if (isCli) {
  const command = process.argv[2] || "up";
  let connection;
  try {
    connection = await createMigrationConnection();
  } catch (error) {
    const host = `${process.env.DB_HOST || "localhost"}:${process.env.DB_PORT || 3306}`;
    console.error(`✗ No se pudo conectar a la base (${host}): ${CONNECTION_HINTS[error.code] ?? error.message}`);
    process.exit(1);
  }
  try {
    if (command === "up") await migrateUp(connection);
    else if (command === "down") await migrateDown(connection);
    else if (command === "status") await status(connection);
    else throw new Error(`Comando desconocido: ${command}`);
  } catch (error) {
    console.error("✗ Error de migración:", error.message);
    process.exitCode = 1;
  } finally {
    await connection.end();
  }
}
