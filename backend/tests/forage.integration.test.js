/**
 * Integración: curvas de crecimiento, reservas, balance forrajero y proyección del rodeo.
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { setupTestDatabase, TEST_DB } from "./helpers.js";

const suite = TEST_DB ? describe : describe.skip;
const DAY = 86400000;
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();
const daysIn = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();

let app;
let pool;
let auth;
let alfalfa;
let curveId;
let scenarioId;

suite("Cadena forrajera y proyección (integración)", () => {
  beforeAll(async () => {
    ({ app, pool, auth } = await setupTestDatabase());
    await pool.query("UPDATE paddocks SET resource_type = 'PASTURA', grazing_efficiency_percent = 50 WHERE id = 1");
    const [[cat]] = await pool.query("SELECT id FROM animal_categories WHERE name = 'Vaca seca'");
    const g = await request(app).post("/api/herd/groups").set(auth("ownerA")).send({ farmId: 1, name: "Rodeo", paddockId: 1 });
    await request(app).post("/api/events").set(auth("ownerA")).send({
      farmId: 1, eventType: "INGRESO", occurredAt: daysAgo(30), groupId: g.body.data.id, categoryId: cat.id, quantity: 100,
    });
    await request(app).post("/api/admin/stock").set(auth("ownerA")).send({
      farmId: 1, name: "Silo de maíz", category: "FORRAJE", unitOfMeasure: "tn", currentQuantity: 50, costPerUnitUsd: 40, dryMatterPercent: 35,
    });
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("lista las curvas de referencia y no deja editarlas", async () => {
    const res = await request(app).get("/api/forage/curves?farmId=1").set(auth("ownerA"));
    alfalfa = res.body.data.find((c) => c.name === "Pastura base alfalfa");
    expect(alfalfa).toMatchObject({ isReference: true, resource_type: "PASTURA" });
    expect(alfalfa.monthly_growth).toHaveLength(12);
    const edit = await request(app).put(`/api/forage/curves/${alfalfa.id}`).set(auth("ownerA")).send({
      farmId: 1, name: "Alfalfa", resourceType: "PASTURA", monthlyGrowth: Array(12).fill(10),
    });
    expect(edit.status).toBe(422);
  });

  it("calcula oferta, demanda y uso de reservas mes a mes", async () => {
    const plan = await request(app).post("/api/forage/reserve-plans").set(auth("ownerA")).send({
      farmId: 1, name: "Silo lote 1", reserveType: "SILO", availableMonth: "2099-01", dmKg: 1000, plotId: 1,
    });
    expect(plan.status).toBe(201);
    const res = await request(app).get("/api/forage/budget?farmId=1&months=12").set(auth("ownerA"));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const b = res.body.data;
    expect(b.months).toHaveLength(12);
    expect(b.reserves.totalDmKg).toBe(17500); // 50 tn × 35 % MS
    expect(b.excluded.map((p) => p.name)).toEqual(["P2"]); // sin recurso ni curva

    const first = b.months[0];
    const cm = Number(first.month.slice(5, 7));
    const days = daysIn(first.month);
    // P1: 50 ha × 50 % × curva de alfalfa; 100 vacas (1 EV) × 10 kg × días
    expect(first.supply).toBe(Math.round(alfalfa.monthly_growth[cm - 1] * days * 50 * 0.5));
    expect(first.ev).toBe(100);
    expect(first.demand).toBe(100 * 10 * days);
    expect(first.balance).toBe(first.supply - first.demand);
    // Las reservas solo bajan cuando hay déficit
    let left = 17500;
    for (const m of b.months) {
      left = left + m.plannedReserves - m.reservesUsed;
      expect(m.reservesLeft).toBe(left);
      if (m.balance >= 0) expect(m.reservesUsed).toBe(0);
    }
    expect(b.paddocks[0].monthly[0].dmKg).toBe(first.supply);
  });

  it("usa la curva propia asignada al potrero", async () => {
    const c = await request(app).post("/api/forage/curves").set(auth("ownerA")).send({
      farmId: 1, name: "Alfalfa propia", resourceType: "PASTURA", monthlyGrowth: Array(12).fill(20),
    });
    expect(c.status).toBe(201);
    curveId = c.body.data.id;
    expect((await request(app).put("/api/paddocks/1").set(auth("ownerA")).send({ forageCurveId: curveId })).status).toBe(200);
    const b = (await request(app).get("/api/forage/budget?farmId=1").set(auth("ownerA"))).body.data;
    const first = b.months[0];
    expect(first.supply).toBe(Math.round(20 * daysIn(first.month) * 50 * 0.5));
    expect(b.paddocks[0]).toMatchObject({ curveAssigned: true, curveId });

    // Una curva de otro cliente no se puede asignar
    const other = await request(app).post("/api/forage/curves").set(auth("ownerB")).send({
      farmId: 3, name: "Curva B", resourceType: "PASTURA", monthlyGrowth: Array(12).fill(5),
    });
    expect((await request(app).put("/api/paddocks/2").set(auth("ownerA")).send({ forageCurveId: other.body.data.id })).status).toBe(422);
  });

  it("proyecta el rodeo desde el stock real y guarda escenarios", async () => {
    const def = await request(app).get("/api/projection?farmId=1").set(auth("ownerA"));
    expect(def.status).toBe(200);
    expect(def.body.data.start).toMatchObject({ total: 100, ev: 100 });
    expect(def.body.data.months).toHaveLength(24);
    expect(def.body.data.history).toHaveLength(12);
    expect(def.body.data.history.at(-1).total).toBe(100);

    const s = await request(app).post("/api/projection/scenarios").set(auth("ownerA")).send({
      farmId: 1, name: "Preñez alta", params: { pregnancyRate: 95, horizonMonths: 12 },
    });
    expect(s.status, JSON.stringify(s.body)).toBe(201);
    scenarioId = s.body.data.id;
    const list = (await request(app).get("/api/projection/scenarios?farmId=1").set(auth("ownerA"))).body.data;
    expect(list.scenarios[0]).toMatchObject({ name: "Preñez alta", is_default: true });
    expect(list.scenarios[0].params.serviceStartMonth).toBe(11);

    const proj = (await request(app).get(`/api/projection?farmId=1&scenarioId=${scenarioId}`).set(auth("ownerA"))).body.data;
    expect(proj.months).toHaveLength(12);
    expect(proj.params.pregnancyRate).toBe(95);

    const dup = await request(app).post("/api/projection/scenarios").set(auth("ownerA")).send({ farmId: 1, name: "Preñez alta", params: {} });
    expect(dup.status).toBe(409);
    const bad = await request(app).post("/api/projection/preview").set(auth("ownerA")).send({ farmId: 1, params: { pregnancyRate: 140 } });
    expect(bad.status).toBe(400);
  });

  it("respeta permisos y aislamiento", async () => {
    expect((await request(app).get("/api/forage/budget?farmId=1").set(auth("ownerB"))).status).toBe(404);
    expect((await request(app).get("/api/projection?farmId=1").set(auth("ownerB"))).status).toBe(404);
    expect((await request(app).delete(`/api/projection/scenarios/${scenarioId}`).set(auth("ownerB"))).status).toBe(404);
    expect((await request(app).delete(`/api/forage/curves/${curveId}?farmId=3`).set(auth("ownerB"))).status).toBe(404);
    const viewer = await request(app).post("/api/projection/scenarios").set(auth("viewerA")).send({ farmId: 2, name: "X1", params: {} });
    expect(viewer.status).toBe(403);
  });
});
