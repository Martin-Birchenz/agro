/**
 * Tests de integración de la API contra una base MySQL real.
 *
 * Se ejecutan solo si TEST_DB_NAME está definido. La base indicada se BORRA y
 * se recrea desde las migraciones: nunca apuntar a una base con datos reales.
 *
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";

const TEST_DB = process.env.TEST_DB_NAME;
const suite = TEST_DB ? describe : describe.skip;

let app;
let pool;
const tokens = {};
const DEVICE_KEY = "test-device-key-123456";

suite("API (integración)", () => {
  beforeAll(async () => {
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
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });

  describe("autenticación y aislamiento", () => {
    it("rechaza pedidos sin sesión", async () => {
      const res = await request(app).get("/api/paddocks?farmId=1");
      expect(res.status).toBe(401);
    });

    it("rechaza credenciales inválidas", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "owner@a.com", password: "mala" });
      expect(res.status).toBe(401);
    });

    it("lista solo los establecimientos del usuario", async () => {
      const res = await request(app).get("/api/admin/farms").set(auth("viewerA"));
      expect(res.body.data.map((f) => f.id)).toEqual([2]);
      const owner = await request(app).get("/api/admin/farms").set(auth("ownerA"));
      expect(owner.body.data.map((f) => f.id).sort()).toEqual([1, 2]);
    });

    it("un cliente no ve establecimientos de otro", async () => {
      const res = await request(app).get("/api/paddocks?farmId=1").set(auth("ownerB"));
      expect(res.status).toBe(404);
      const metrics = await request(app).get("/api/paddocks/1/metrics").set(auth("ownerB"));
      expect(metrics.status).toBe(404);
    });

    it("el rol de solo lectura no puede escribir", async () => {
      const res = await request(app)
        .post("/api/paddocks")
        .set(auth("viewerA"))
        .send({ farmId: 2, name: "Nuevo", surfaceHa: 10 });
      expect(res.status).toBe(403);
    });
  });

  describe("hacienda y pesajes", () => {
    it("da de alta un animal con peso inicial y ubicación", async () => {
      const res = await request(app).post("/api/animals").set(auth("ownerA")).send({
        farmId: 1,
        rfidTag: "982000000000001",
        categoryId: 1,
        paddockId: 1,
        initialWeight: 200,
      });
      expect(res.status).toBe(201);
    });

    it("cuenta en el potrero a la hacienda sin pesajes", async () => {
      await pool.query(
        "INSERT INTO animals (farm_id, rfid_tag, category_id, paddock_id, entry_date) VALUES (1, '982000000000002', 1, 1, UTC_DATE())",
      );
      const res = await request(app).get("/api/paddocks/1/metrics").set(auth("ownerA"));
      expect(res.body.data.rodeo.totalCabezas).toBe(2);
      expect(res.body.data.rodeo.cabezasPesadas).toBe(1);
      expect(res.body.data.hacienda).toHaveLength(2);
    });

    it("rechaza un pesaje implausible salvo confirmación", async () => {
      // 2 s después del peso inicial: 200 → 400 kg en un día es imposible
      const weighedAt = new Date(Date.now() + 2000).toISOString();
      const res = await request(app)
        .post("/api/weighings/manual")
        .set(auth("ownerA"))
        .send({ rfidTag: "982000000000001", weightKg: 400, weighedAt });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe("IMPLAUSIBLE_WEIGHING");
    });

    it("recalcula la serie al insertar un pesaje intermedio y al anularlo", async () => {
      const day = 86400000;
      const t0 = Date.now() - 60 * day;
      await pool.query(
        "UPDATE weighings SET weighed_at = ? WHERE animal_id = (SELECT id FROM animals WHERE rfid_tag = '982000000000001')",
        [new Date(t0)],
      );
      const later = await request(app)
        .post("/api/weighings/manual")
        .set(auth("ownerA"))
        .send({ rfidTag: "982000000000001", weightKg: 248, weighedAt: new Date(t0 + 40 * day).toISOString() });
      expect(later.body.data.gdpvRealGramsDay).toBe(1200);

      const middle = await request(app)
        .post("/api/weighings/manual")
        .set(auth("ownerA"))
        .send({ rfidTag: "982000000000001", weightKg: 230, weighedAt: new Date(t0 + 20 * day).toISOString() });
      expect(middle.status).toBe(201);

      const [[afterInsert]] = await pool.query("SELECT gdpv_real FROM weighings WHERE id = ?", [
        later.body.data.weighingId,
      ]);
      expect(afterInsert.gdpv_real).toBe(900); // (248-230)/20 días

      const voided = await request(app)
        .post(`/api/weighings/${middle.body.data.weighingId}/void`)
        .set(auth("ownerA"))
        .send({ reason: "Error de carga" });
      expect(voided.status).toBe(200);

      const [[afterVoid]] = await pool.query("SELECT gdpv_real FROM weighings WHERE id = ?", [
        later.body.data.weighingId,
      ]);
      expect(afterVoid.gdpv_real).toBe(1200);
    });

    it("traslada con historial y no permite cruzar establecimientos", async () => {
      const [[animal]] = await pool.query("SELECT id FROM animals WHERE rfid_tag = '982000000000001'");
      const ok = await request(app)
        .put(`/api/paddocks/animals/${animal.id}/move`)
        .set(auth("ownerA"))
        .send({ newPaddockId: 2 });
      expect(ok.status).toBe(200);

      const history = await request(app).get("/api/paddocks/2/movements").set(auth("ownerA"));
      expect(history.body.data[0].direction).toBe("ENTRADA");

      const cross = await request(app)
        .put(`/api/paddocks/animals/${animal.id}/move`)
        .set(auth("ownerA"))
        .send({ newPaddockId: 3 });
      expect(cross.status).toBe(422);
    });
  });

  describe("balanza (dispositivos)", () => {
    const batch = {
      deviceId: "BAL-01",
      weighings: [
        { clientTransactionId: "TX-INT-0001", rfidTag: "982000000000099", weight: 180, weighedAt: "2026-11-01T10:00:00Z" },
        { clientTransactionId: "TX-INT-0002", rfidTag: "982000000000099", weight: 1.5, weighedAt: "2026-11-01T10:05:00Z" },
      ],
    };

    it("rechaza un dispositivo sin clave", async () => {
      const res = await request(app).post("/api/weighings/batch-sync").send(batch);
      expect(res.status).toBe(401);
    });

    it("sincroniza, da de alta caravanas nuevas y anula lecturas imposibles", async () => {
      const res = await request(app)
        .post("/api/weighings/batch-sync")
        .set("X-Device-Key", DEVICE_KEY)
        .send(batch);
      expect(res.status).toBe(201);
      expect(res.body.data.processed).toBe(2);
      expect(res.body.data.flaggedImplausible).toBe(1);

      const [[animal]] = await pool.query(
        "SELECT farm_id, needs_review FROM animals WHERE rfid_tag = '982000000000099'",
      );
      expect(animal).toEqual({ farm_id: 1, needs_review: 1 });
    });

    it("es idempotente ante reenvíos", async () => {
      const res = await request(app)
        .post("/api/weighings/batch-sync")
        .set("X-Device-Key", DEVICE_KEY)
        .send(batch);
      expect(res.body.data.skippedDuplicates).toBe(2);
    });
  });

  describe("stock y agricultura", () => {
    it("registra labores descontando insumos y calcula el margen sin duplicar costos", async () => {
      const res = await request(app).post("/api/agriculture/labors").set(auth("ownerA")).send({
        campaignId: 1,
        laborType: "PULVERIZACION",
        laborCostUsdHa: 10,
        supplies: [
          { stockItemId: 1, dosePerHa: 1 },
          { stockItemId: 2, dosePerHa: 10 },
        ],
      });
      expect(res.status).toBe(201);

      const margin = await request(app).get("/api/agriculture/farms/1/gross-margin").set(auth("ownerA"));
      const row = margin.body.data[0];
      expect(row.total_labor_cost_usd).toBe(500); // 10 USD/ha × 50 ha, una sola vez
      expect(row.total_supplies_cost_usd).toBe(450); // 50 lt × 4 + 500 kg × 0,5

      const moves = await request(app).get("/api/admin/stock/1/movements").set(auth("ownerA"));
      expect(moves.body.data[0]).toMatchObject({ movement_type: "LABOR", quantity_after: 50 });
    });

    it("no permite dejar stock negativo", async () => {
      const res = await request(app)
        .patch("/api/admin/stock/1/adjust")
        .set(auth("ownerA"))
        .send({ deltaQuantity: -9999, reason: "test" });
      expect(res.status).toBe(422);
    });
  });
});
