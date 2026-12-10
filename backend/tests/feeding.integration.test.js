/**
 * Integración: dietas, cargas de mixer, reservas y seguimiento productivo.
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { setupTestDatabase, TEST_DB } from "./helpers.js";

const suite = TEST_DB ? describe : describe.skip;
const DAY = 86400000;
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();

let app;
let pool;
let auth;
const item = {};
let dietId;
let groupId;
const loads = [];

suite("Alimentación y feedlot (integración)", () => {
  beforeAll(async () => {
    ({ app, pool, auth } = await setupTestDatabase());
    const add = async (key, body) => {
      const res = await request(app).post("/api/admin/stock").set(auth("ownerA")).send({ farmId: 1, ...body });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      item[key] = res.body.data.id;
    };
    await add("maiz", { name: "Maíz grano", category: "GRANO", unitOfMeasure: "kg", currentQuantity: 10000, costPerUnitUsd: 0.2, dryMatterPercent: 88 });
    await add("silo", { name: "Silo de maíz", category: "FORRAJE", unitOfMeasure: "tn", currentQuantity: 50, costPerUnitUsd: 40, dryMatterPercent: 35 });
    await add("nucleo", { name: "Núcleo engorde", category: "RACION", unitOfMeasure: "kg", currentQuantity: 500, costPerUnitUsd: 1, dryMatterPercent: 90 });
    await add("rollos", { name: "Rollos", category: "FORRAJE", unitOfMeasure: "unidades", currentQuantity: 100 });

    const [[cat]] = await pool.query("SELECT id FROM animal_categories WHERE name = 'Novillito 1-2a'");
    const g = await request(app)
      .post("/api/herd/groups")
      .set(auth("ownerA"))
      .send({ farmId: 1, name: "Corral 1", purpose: "FEEDLOT" });
    groupId = g.body.data.id;
    await request(app).post("/api/events").set(auth("ownerA")).send({
      farmId: 1, eventType: "INGRESO", occurredAt: daysAgo(40), groupId, categoryId: cat.id, quantity: 100,
    });
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("calcula % MS y costo de la dieta", async () => {
    const res = await request(app).post("/api/feeding/diets").set(auth("ownerA")).send({
      farmId: 1,
      name: "Engorde",
      ingredients: [
        { stockItemId: item.maiz, proportionPct: 60 },
        { stockItemId: item.silo, proportionPct: 35 },
        { stockItemId: item.nucleo, proportionPct: 5 },
      ],
    });
    expect(res.status).toBe(201);
    dietId = res.body.data.id;
    expect(res.body.data.dryMatterPercent).toBe(69.55);
    expect(res.body.data.costPerKgUsd).toBe(0.184);
  });

  it("valida proporciones, unidades y tipo de insumo", async () => {
    const base = { farmId: 1, name: "Mala" };
    const bad = async (ingredients) =>
      (await request(app).post("/api/feeding/diets").set(auth("ownerA")).send({ ...base, ingredients })).status;
    expect(await bad([{ stockItemId: item.maiz, proportionPct: 90 }])).toBe(422);
    expect(await bad([{ stockItemId: item.rollos, proportionPct: 100 }])).toBe(422);
    expect(await bad([{ stockItemId: 1, proportionPct: 100 }])).toBe(422); // glifosato: no es alimento
  });

  it("registra cargas de mixer, descuenta el galpón (kg y tn) y deja el evento", async () => {
    for (const d of [25, 15, 5]) {
      const res = await request(app).post("/api/feeding/loads").set(auth("ownerA")).send({
        farmId: 1, dietId, loadedAt: daysAgo(d), totalKg: 3000, deliveries: [{ groupId, kg: 3000 }],
      });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      loads.push(res.body.data.id);
    }
    const [rows] = await pool.query("SELECT id, current_quantity FROM stock_items WHERE id IN (?)", [[item.maiz, item.silo, item.nucleo]]);
    const qty = Object.fromEntries(rows.map((r) => [r.id, Number(r.current_quantity)]));
    expect(qty[item.maiz]).toBe(4600); // 10.000 − 3 × 1.800 kg
    expect(qty[item.silo]).toBe(46.85); // 50 − 3 × 1,05 tn
    expect(qty[item.nucleo]).toBe(50); // 500 − 3 × 150 kg

    const [[event]] = await pool.query("SELECT event_type, source, value_numeric FROM events WHERE id = (SELECT event_id FROM feed_loads WHERE id = ?)", [loads[0]]);
    expect(event).toMatchObject({ event_type: "MIXER", source: "SISTEMA", value_numeric: 3000 });
  });

  it("no reparte más kilos que los cargados ni deja el galpón en negativo", async () => {
    const over = await request(app).post("/api/feeding/loads").set(auth("ownerA")).send({
      farmId: 1, dietId, loadedAt: daysAgo(1), totalKg: 1000, deliveries: [{ groupId, kg: 1500 }],
    });
    expect(over.status).toBe(422);
    const empty = await request(app).post("/api/feeding/loads").set(auth("ownerA")).send({
      farmId: 1, dietId, loadedAt: daysAgo(1), totalKg: 20000, deliveries: [{ groupId, kg: 20000 }],
    });
    expect(empty.status).toBe(422);
    expect(empty.body.message).toMatch(/Stock insuficiente/);
  });

  it("controla la plausibilidad de las pesadas de lote", async () => {
    const w = (days, avg, extra = {}) =>
      request(app)
        .post(`/api/production/groups/${groupId}/weighings`)
        .set(auth("ownerA"))
        .send({ weighedAt: daysAgo(days), headsWeighed: 100, avgWeightKg: avg, ...extra });
    expect((await w(30, 250)).status).toBe(201);
    expect((await w(0.01, 280)).status).toBe(201);
    const jump = await w(0, 400);
    expect(jump.status).toBe(422);
    expect(jump.body.code).toBe("IMPLAUSIBLE_WEIGHING");
  });

  it("calcula GDPV, conversión, costo por kg y consumo diario del lote", async () => {
    const res = await request(app).get(`/api/production/groups/${groupId}`).set(auth("ownerA"));
    const m = res.body.data.metrics;
    expect(m).toMatchObject({
      heads: 100,
      gainPerHeadKg: 30,
      gdpvKg: 1,
      kgProduced: 3000,
      conversion: 2.09, // 9.000 kg × 69,55 % MS = 6.259,5 kg MS / 3.000 kg
      costPerKgProducedUsd: 0.55, // 9.000 × 0,184 = 1.656 USD / 3.000 kg
    });
    expect(m.feedWindow).toMatchObject({ asFedKg: 9000, msKg: 6260 });
    expect(m.last7Days).toMatchObject({
      asFedKg: 3000,
      msPerHeadDayKg: 2.98, // 2.086,5 kg MS / (100 × 7)
      msPercentOfLiveWeight: 1.06,
      costPerHeadDayUsd: 0.79,
    });

    const list = await request(app).get("/api/production/groups?farmId=1").set(auth("ownerA"));
    expect(list.body.data.find((x) => x.id === groupId).metrics.gdpvKg).toBe(1);
  });

  it("informa la autonomía de las reservas según el consumo", async () => {
    const res = await request(app).get("/api/feeding/reserves?farmId=1").set(auth("ownerA"));
    const maiz = res.body.data.find((r) => r.id === item.maiz);
    expect(maiz.daily_use).toBeCloseTo(5400 / 14, 2);
    expect(maiz.autonomy_days).toBe(11);
    expect(res.body.data.find((r) => r.id === item.rollos).usable_in_diets).toBe(false);
  });

  it("al anular una carga devuelve los insumos y deja de contar en el lote", async () => {
    const res = await request(app)
      .post(`/api/feeding/loads/${loads[2]}/void`)
      .set(auth("ownerA"))
      .send({ reason: "Carga duplicada" });
    expect(res.status).toBe(200);
    const [[maiz]] = await pool.query("SELECT current_quantity FROM stock_items WHERE id = ?", [item.maiz]);
    expect(Number(maiz.current_quantity)).toBe(6400);

    const detail = await request(app).get(`/api/production/groups/${groupId}`).set(auth("ownerA"));
    expect(detail.body.data.metrics.feedWindow.asFedKg).toBe(6000);
    const [[ev]] = await pool.query("SELECT is_voided FROM events WHERE id = (SELECT event_id FROM feed_loads WHERE id = ?)", [loads[2]]);
    expect(ev.is_voided).toBe(1);
  });

  it("respeta permisos y aislamiento", async () => {
    expect((await request(app).get(`/api/production/groups/${groupId}`).set(auth("ownerB"))).status).toBe(404);
    expect((await request(app).get("/api/feeding/diets?farmId=1").set(auth("ownerB"))).status).toBe(404);
    const viewer = await request(app).post("/api/feeding/diets").set(auth("viewerA")).send({
      farmId: 2, name: "Dieta ajena", ingredients: [{ stockItemId: item.maiz, proportionPct: 100 }],
    });
    expect(viewer.status).toBe(403);
  });
});
