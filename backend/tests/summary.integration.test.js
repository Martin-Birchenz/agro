/**
 * Integración: resumen del establecimiento (stock, indicadores, evolución).
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { setupTestDatabase, TEST_DB } from "./helpers.js";

const suite = TEST_DB ? describe : describe.skip;

let app;
let pool;
let auth;
let summary;
const cat = {};

suite("Resumen del establecimiento (integración)", () => {
  beforeAll(async () => {
    ({ app, pool, auth } = await setupTestDatabase());
    const [rows] = await pool.query("SELECT id, name FROM animal_categories");
    for (const r of rows) cat[r.name] = r.id;

    const g = await request(app)
      .post("/api/herd/groups")
      .set(auth("ownerA"))
      .send({ farmId: 1, name: "Rodeo de cría", purpose: "CRIA", paddockId: 1 });
    const groupId = g.body.data.id;

    // Historia de un año de cría (fechas a las 12 h de Argentina)
    const ev = async (date, body) => {
      const res = await request(app)
        .post("/api/events")
        .set(auth("ownerA"))
        .send({ farmId: 1, groupId, occurredAt: `${date}T15:00:00Z`, ...body });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
    };
    await ev("2025-12-10", { eventType: "INGRESO", categoryId: cat["Vaca servida"], quantity: 100 });
    await ev("2026-02-01", { eventType: "INGRESO", categoryId: cat["Toro"], quantity: 4 });
    await ev("2026-03-01", { eventType: "CAMBIO_CATEGORIA", categoryId: cat["Vaca servida"], toCategoryId: cat["Vaca preñada"], quantity: 80 });
    await ev("2026-03-01", { eventType: "CAMBIO_CATEGORIA", categoryId: cat["Vaca servida"], toCategoryId: cat["Vaca vacía"], quantity: 20 });
    await ev("2026-08-10", { eventType: "NACIMIENTO", categoryId: cat["Ternero al pie"], quantity: 40 });
    await ev("2026-08-10", { eventType: "NACIMIENTO", categoryId: cat["Ternera al pie"], quantity: 38 });
    await ev("2026-09-01", { eventType: "MUERTE", categoryId: cat["Ternero al pie"], quantity: 3 });
    await ev("2026-10-01", { eventType: "DESTETE", categoryId: cat["Ternero al pie"], toCategoryId: cat["Ternero destetado"], quantity: 37 });
    await ev("2026-10-01", { eventType: "DESTETE", categoryId: cat["Ternera al pie"], toCategoryId: cat["Ternera destetada"], quantity: 38 });
    await ev("2026-11-01", { eventType: "EGRESO", categoryId: cat["Vaca vacía"], quantity: 20, details: { reason: "VENTA" } });

    const res = await request(app)
      .get("/api/summary?farmId=1&from=2026-01-01&to=2026-12-10")
      .set(auth("ownerA"));
    expect(res.status).toBe(200);
    summary = res.body.data;
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("calcula el stock actual por grupo y su variación en el período", () => {
    expect(summary.stock.byStockGroup).toMatchObject({ VACA_MADRE: 80, RECRIA: 75, TORO: 4, CRIA_AL_PIE: 0 });
    expect(summary.stock.totalHeads).toBe(159);
    expect(summary.stock.changeInPeriod).toMatchObject({ VACA_MADRE: -20, RECRIA: 75, TORO: 4 });
    expect(summary.stock.reproductive).toMatchObject({ prenadas: 80, vacias: 0, servidas: 0 });
  });

  it("calcula los indicadores reproductivos y productivos", () => {
    expect(summary.indicators).toMatchObject({
      vacasMadreAlInicio: 100,
      prenezTacto: 80,
      tactoDiagnosticadas: 100,
      prenezSobreVacasMadre: 100,
      baseReproductiva: 100,
      baseReproductivaOrigen: "TACTO",
      paricion: 78,
      destete: 75,
      mortandad: 2.3, // 3 muertes sobre un stock promedio de (100 + 159) / 2
      mortandadCrias: 3.8,
      torosCada100Vientres: 5,
      superficieGanaderaHa: 90,
    });
  });

  it("compara los movimientos con el período anterior", () => {
    expect(summary.flows.current).toMatchObject({ nacimientos: 78, destetes: 75, muertes: 3, ventas: 20, ingresos: 4 });
    expect(summary.flows.previous).toMatchObject({ ingresos: 100, nacimientos: 0 });
    expect(summary.previousPeriod).toEqual({ from: "2025-01-22", to: "2025-12-31" });
  });

  it("reconstruye la evolución mensual del stock", () => {
    const byMonth = Object.fromEntries(summary.evolution.map((m) => [m.month, m.total]));
    expect(summary.evolution).toHaveLength(12);
    expect(byMonth).toMatchObject({ "2026-01": 100, "2026-02": 104, "2026-08": 182, "2026-09": 179, "2026-11": 159, "2026-12": 159 });
    expect(summary.evolution.find((m) => m.month === "2026-08").groups.CRIA_AL_PIE).toBe(78);
  });

  it("valida el período y el acceso", async () => {
    expect((await request(app).get("/api/summary?farmId=1&from=2026-12-01&to=2026-01-01").set(auth("ownerA"))).status).toBe(400);
    expect((await request(app).get("/api/summary?farmId=1").set(auth("ownerB"))).status).toBe(404);
    const def = await request(app).get("/api/summary?farmId=1").set(auth("ownerA"));
    expect(def.body.data.period.days).toBeGreaterThanOrEqual(365);
  });
});
