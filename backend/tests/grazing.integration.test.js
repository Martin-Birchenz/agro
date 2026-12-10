/**
 * Integración: mapa, potreros con forma, parcelas, estado de pastoreo y rotaciones.
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { setupTestDatabase, TEST_DB } from "./helpers.js";

const suite = TEST_DB ? describe : describe.skip;
const DAY = 86400000;
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const M_PER_DEG = 111319.49;
const square = (lat, lng, side) => {
  const dLat = side / M_PER_DEG;
  const dLng = side / (M_PER_DEG * Math.cos((lat * Math.PI) / 180));
  return { type: "Polygon", coordinates: [[[lng, lat], [lng + dLng, lat], [lng + dLng, lat + dLat], [lng, lat + dLat], [lng, lat]]] };
};

let app;
let pool;
let auth;
let groupId;
let planId;

suite("Mapa y pastoreo (integración)", () => {
  beforeAll(async () => {
    ({ app, pool, auth } = await setupTestDatabase());
    await pool.query("UPDATE paddocks SET target_rest_days = 25 WHERE id = 1");
    const [[cat]] = await pool.query("SELECT id FROM animal_categories WHERE name = 'Vaca preñada'"); // 1 EV
    const g = await request(app).post("/api/herd/groups").set(auth("ownerA")).send({ farmId: 1, name: "Rodeo cría", purpose: "CRIA" });
    groupId = g.body.data.id;
    const post = (body) => request(app).post("/api/events").set(auth("ownerA")).send({ farmId: 1, groupId, ...body });
    expect((await post({ eventType: "INGRESO", occurredAt: daysAgo(60), categoryId: cat.id, quantity: 100 })).status).toBe(201);
    expect((await post({ eventType: "CAMBIO_POTRERO", occurredAt: daysAgo(50), toPaddockId: 1 })).status).toBe(201);
    expect((await post({ eventType: "CAMBIO_POTRERO", occurredAt: daysAgo(30), toPaddockId: 2 })).status).toBe(201);
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("informa potrero ocupado, carga y potrero listo tras el descanso objetivo", async () => {
    const res = await request(app).get("/api/grazing/status?farmId=1").set(auth("ownerA"));
    expect(res.status).toBe(200);
    const p1 = res.body.data.find((p) => p.id === 1);
    const p2 = res.body.data.find((p) => p.id === 2);
    expect(p2).toMatchObject({ status: "OCUPADO", occupiedDays: 30, heads: 100, ev: 100, evPerHa: 2.5 });
    // 3.500 kg MS/ha × 55 % × 40 ha / (100 EV × 10 kg) = 77 días; quedan 47
    expect(p2).toMatchObject({ estimatedTotalDays: 77, estimatedDaysLeft: 47 });
    expect(p1).toMatchObject({ status: "LISTO", restDays: 30, targetRestDays: 25 });
    expect(p1.lastYear).toEqual({ entries: 1, evDaysPerHa: 40 }); // 100 EV × 20 días / 50 ha
  });

  it("devuelve el historial del potrero y el calendario de ocupación", async () => {
    const h = await request(app).get("/api/grazing/paddocks/1/history").set(auth("ownerA"));
    expect(h.body.data.stays).toHaveLength(1);
    expect(h.body.data.stays[0]).toMatchObject({ name: "Rodeo cría", days: 20, heads: 100, evDaysPerHa: 40 });
    const c = await request(app).get(`/api/grazing/calendar?farmId=1&from=${daysAgo(90)}`).set(auth("ownerA"));
    expect(c.body.data.stays.map((s) => [s.paddockId, s.days])).toEqual([
      [1, 20],
      [2, 30],
    ]);
  });

  it("crea potreros y parcelas desde el dibujo y recalcula la superficie al editar la forma", async () => {
    const res = await request(app).post("/api/paddocks").set(auth("ownerA")).send({
      farmId: 1, name: "Alfalfa norte", geometry: square(-32.39, -59.79, 1000), resourceType: "PASTURA", resourceDetail: "Alfalfa", targetRestDays: 35,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.surfaceHa).toBeCloseTo(100, 0);
    const padId = res.body.data.id;

    const parcel = await request(app).post("/api/paddocks").set(auth("ownerA")).send({
      farmId: 1, name: "Franja 1", paddockType: "PARCELA", parentPaddockId: padId, geometry: square(-32.39, -59.79, 500),
    });
    expect(parcel.status).toBe(201);
    const noParent = await request(app).post("/api/paddocks").set(auth("ownerA")).send({ farmId: 1, name: "Suelta", paddockType: "PARCELA", surfaceHa: 5 });
    expect(noParent.status).toBe(400);
    const nested = await request(app).post("/api/paddocks").set(auth("ownerA")).send({
      farmId: 1, name: "Sub-franja", paddockType: "PARCELA", parentPaddockId: parcel.body.data.id, surfaceHa: 2,
    });
    expect(nested.status).toBe(422);

    const upd = await request(app).put(`/api/paddocks/${padId}`).set(auth("ownerA")).send({ geometry: square(-32.39, -59.79, 800) });
    expect(upd.status).toBe(200);
    expect(Number(upd.body.data.surface_ha)).toBeCloseTo(64, 0);

    const map = await request(app).get("/api/map?farmId=1").set(auth("ownerA"));
    const drawn = map.body.data.paddocks.find((p) => p.id === padId);
    expect(drawn.geometry.type).toBe("Polygon");
    expect(drawn.status).toBe("SIN_REGISTRO");
    expect(map.body.data.paddocks.find((p) => p.id === parcel.body.data.id).parentPaddockId).toBe(padId);
  });

  it("no da de baja un potrero con hacienda", async () => {
    const res = await request(app).put("/api/paddocks/2").set(auth("ownerA")).send({ isActive: false });
    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/tiene hacienda/);
  });

  it("guarda aguadas, caminos y la forma de los lotes agrícolas", async () => {
    const aguada = await request(app).post("/api/map/features").set(auth("ownerA")).send({
      farmId: 1, featureType: "AGUADA", name: "Tanque australiano", geometry: { type: "Point", coordinates: [-59.79, -32.39] },
    });
    expect(aguada.status).toBe(201);
    const malCamino = await request(app).post("/api/map/features").set(auth("ownerA")).send({
      farmId: 1, featureType: "CAMINO", name: "Camino", geometry: { type: "Point", coordinates: [-59.79, -32.39] },
    });
    expect(malCamino.status).toBe(400);
    const abierto = await request(app).post("/api/map/features").set(auth("ownerA")).send({
      farmId: 1, featureType: "OTRO", name: "Abierto", geometry: { type: "Polygon", coordinates: [[[-59.79, -32.39], [-59.78, -32.39], [-59.78, -32.38], [-59.79, -32.381]]] },
    });
    expect(abierto.status).toBe(400);
    const plot = await request(app).put("/api/map/plots/1/geometry").set(auth("ownerA")).send({ geometry: square(-32.4, -59.8, 500) });
    expect(plot.status).toBe(200);
    const map = await request(app).get("/api/map?farmId=1").set(auth("ownerA"));
    expect(map.body.data.features.map((f) => f.name)).toEqual(["Tanque australiano"]);
    expect(map.body.data.plots[0]).toMatchObject({ surfaceHa: 25, crop: { cropType: "SOJA_1RA" } });

    expect((await request(app).delete(`/api/map/features/${aguada.body.data.id}`).set(auth("ownerA"))).status).toBe(200);
    expect((await request(app).get("/api/map?farmId=1").set(auth("ownerA"))).body.data.features).toHaveLength(0);
  });

  it("estima los días de pastoreo y planifica la rotación sin superponer fechas", async () => {
    const est = await request(app).get(`/api/grazing/estimate?groupId=${groupId}&paddockId=1`).set(auth("ownerA"));
    // 3.500 × 55 % × 50 ha = 96.250 kg MS; 100 EV × 10 kg = 1.000 kg/día
    expect(est.body.data).toMatchObject({ heads: 100, ev: 100, usableForageKgMs: 96250, demandKgMsDay: 1000, estimatedDays: 96 });

    const res = await request(app).post("/api/grazing/plans").set(auth("ownerA")).send({
      farmId: 1, groupId, paddockId: 1, plannedStart: today(), plannedDays: 20,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    planId = res.body.data.id;
    expect(res.body.data.warnings).toEqual([]);

    const overlap = await request(app).post("/api/grazing/plans").set(auth("ownerA")).send({
      farmId: 1, groupId, paddockId: 2, plannedStart: today(), plannedDays: 5,
    });
    expect(overlap.status).toBe(422);
  });

  it("al cumplir la rotación traslada el lote; si se anula el traslado, la rotación vuelve a pendiente", async () => {
    const ex = await request(app).post(`/api/grazing/plans/${planId}/execute`).set(auth("ownerA")).send({});
    expect(ex.status, JSON.stringify(ex.body)).toBe(200);
    const [[g]] = await pool.query("SELECT paddock_id FROM herd_groups WHERE id = ?", [groupId]);
    expect(g.paddock_id).toBe(1);
    const status = (await request(app).get("/api/grazing/status?farmId=1").set(auth("ownerA"))).body.data;
    expect(status.find((p) => p.id === 1).status).toBe("OCUPADO");
    expect(status.find((p) => p.id === 2)).toMatchObject({ status: "DESCANSO", restDays: 0 });
    expect((await request(app).post(`/api/grazing/plans/${planId}/execute`).set(auth("ownerA")).send({})).status).toBe(409);

    const v = await request(app).post(`/api/events/${ex.body.data.eventId}/void`).set(auth("ownerA")).send({ reason: "Se cargó por error" });
    expect(v.status, JSON.stringify(v.body)).toBe(200);
    const [[plan]] = await pool.query("SELECT status, executed_event_id FROM grazing_plans WHERE id = ?", [planId]);
    expect(plan).toEqual({ status: "PLANIFICADA", executed_event_id: null });
    const [[g2]] = await pool.query("SELECT paddock_id FROM herd_groups WHERE id = ?", [groupId]);
    expect(g2.paddock_id).toBe(2);

    expect((await request(app).post(`/api/grazing/plans/${planId}/cancel`).set(auth("ownerA"))).status).toBe(200);
    expect((await request(app).get("/api/grazing/plans?farmId=1").set(auth("ownerA"))).body.data).toHaveLength(0);
  });

  it("toma como inicio de la estadía el primer evento del lote si se cargó historia anterior al alta", async () => {
    const [[cat]] = await pool.query("SELECT id FROM animal_categories WHERE name = 'Vaca seca'");
    const g = await request(app).post("/api/herd/groups").set(auth("ownerA")).send({ farmId: 1, name: "Rodeo histórico", paddockId: 1 });
    expect(g.status, JSON.stringify(g.body)).toBe(201);
    const ev = await request(app).post("/api/events").set(auth("ownerA")).send({
      farmId: 1, eventType: "RECUENTO", occurredAt: daysAgo(90), groupId: g.body.data.id, categoryId: cat.id, quantity: 40,
    });
    expect(ev.status, JSON.stringify(ev.body)).toBe(201);
    const h = await request(app).get("/api/grazing/paddocks/1/history").set(auth("ownerA"));
    const stay = h.body.data.stays.find((s) => s.name === "Rodeo histórico");
    expect(stay).toMatchObject({ end: null, heads: 40 });
    expect(stay.days).toBeCloseTo(90, 0);
  });

  it("respeta permisos y aislamiento", async () => {
    expect((await request(app).get("/api/map?farmId=1").set(auth("ownerB"))).status).toBe(404);
    expect((await request(app).get("/api/grazing/paddocks/1/history").set(auth("ownerB"))).status).toBe(404);
    expect((await request(app).post(`/api/grazing/plans/${planId}/cancel`).set(auth("ownerB"))).status).toBe(404);
    const viewer = await request(app).post("/api/map/features").set(auth("viewerA")).send({
      farmId: 2, featureType: "AGUADA", name: "Molino", geometry: { type: "Point", coordinates: [-59, -32] },
    });
    expect(viewer.status).toBe(403);
    expect((await request(app).get("/api/map?farmId=2").set(auth("viewerA"))).status).toBe(200);
  });
});
