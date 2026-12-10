/**
 * Prepara una base de integración desde cero: BORRA la base TEST_DB_NAME,
 * aplica las migraciones y carga datos mínimos (2 clientes, 3 campos,
 * usuarios con distintos roles, una balanza e insumos).
 */
import request from "supertest";
import bcrypt from "bcryptjs";

export const TEST_DB = process.env.TEST_DB_NAME;
export const DEVICE_KEY = "test-device-key-123456";

export async function setupTestDatabase() {
  const tokens = {};
  let app;
  let pool;
  process.env.DB_NAME = TEST_DB;
  const { createMigrationConnection, migrateUp } = await import("../src/db/migrate.js");

  const admin = await createMigrationConnection({ database: undefined });
  await admin.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
  await admin.query(
    `CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await admin.end();

  const conn = await createMigrationConnection({ database: TEST_DB });
  await migrateUp(conn, { log: () => {} });

  const hash = await bcrypt.hash("Prueba1234", 4);
  const deviceHash = await bcrypt.hash(DEVICE_KEY, 4);
  await conn.query(`
    INSERT INTO clients (id, business_name, cuit) VALUES (1, 'Cliente A', '30-1'), (2, 'Cliente B', '30-2');
    INSERT INTO farms (id, client_id, name, total_surface_ha) VALUES (1, 1, 'Campo A1', 500), (2, 1, 'Campo A2', 300), (3, 2, 'Campo B1', 200);
    INSERT INTO paddocks (id, farm_id, name, surface_ha) VALUES (1, 1, 'P1', 50), (2, 1, 'P2', 40), (3, 3, 'PB', 30);
    INSERT INTO users (id, email, password_hash, full_name) VALUES
      (1, 'owner@a.com', '${hash}', 'Owner A'),
      (2, 'viewer@a.com', '${hash}', 'Viewer A2'),
      (3, 'owner@b.com', '${hash}', 'Owner B');
    INSERT INTO memberships (user_id, client_id, farm_id, role) VALUES
      (1, 1, NULL, 'OWNER'), (2, 1, 2, 'VIEWER'), (3, 2, NULL, 'OWNER');
    INSERT INTO devices (farm_id, device_code, name, api_key_hash) VALUES (1, 'BAL-01', 'Balanza', '${deviceHash}');
    INSERT INTO stock_items (id, farm_id, name, category, unit_of_measure, current_quantity, cost_per_unit_usd)
      VALUES (1, 1, 'Glifosato', 'FITOSANITARIO', 'lt', 100, 4), (2, 1, 'Urea', 'FERTILIZANTE', 'kg', 1000, 0.5);
    INSERT INTO agricultural_plots (id, farm_id, name, surface_ha) VALUES (1, 1, 'Lote 1', 50);
    INSERT INTO agricultural_campaigns (id, plot_id, crop_type, season_year, target_yield_tn_ha) VALUES (1, 1, 'SOJA_1RA', '2026/2027', 3);
  `);
  await conn.end();

  ({ default: app } = await import("../src/app.js"));
  ({ default: pool } = await import("../src/config/db.js"));

  for (const [key, email] of [
    ["ownerA", "owner@a.com"],
    ["viewerA", "viewer@a.com"],
    ["ownerB", "owner@b.com"],
  ]) {
    const res = await request(app).post("/api/auth/login").send({ email, password: "Prueba1234" });
    tokens[key] = res.body.data.token;
  }

  const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });
  return { app, pool, tokens, auth };
}
