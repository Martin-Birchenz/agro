/**
 * Integración: lotes de hacienda, bitácora de eventos, stock y adjuntos.
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { setupTestDatabase, TEST_DB } from "./helpers.js";

const suite = TEST_DB ? describe : describe.skip;

let app;
let pool;
let auth;
const cat = {};
const groups = {};
const now = () => new Date().toISOString();

suite("Lotes y bitácora (integración)", () => {
  beforeAll(async () => {
    ({ app, pool, auth } = await setupTestDatabase());
    const [rows] = await pool.query("SELECT id, name FROM animal_categories");
    for (const r of rows) cat[r.name] = r.id;

    for (const [key, name, purpose, paddockId] of [
      ["cria", "Rodeo de cría", "CRIA", 1],
      ["recria", "Recría", "RECRIA", 2],
    ]) {
      const res = await request(app)
        .post("/api/herd/groups")
        .set(auth("ownerA"))
        .send({ farmId: 1, name, purpose, paddockId });
      expect(res.status).toBe(201);
      groups[key] = res.body.data.id;
    }
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  const post = (body, who = "ownerA") =>
    request(app).post("/api/events").set(auth(who)).send({ farmId: 1, occurredAt: now(), ...body });

  const stockOf = async (groupKey) => {
    const res = await request(app).get("/api/herd/groups?farmId=1").set(auth("ownerA"));
    const g = res.body.data.find((x) => x.id === groups[groupKey]);
    return Object.fromEntries(g.stock.map((s) => [s.categoryName, s.heads]));
  };

  it("no permite lotes con nombre repetido", async () => {
    const res = await request(app)
      .post("/api/herd/groups")
      .set(auth("ownerA"))
      .send({ farmId: 1, name: "Rodeo de cría" });
    expect(res.status).toBe(409);
  });

  it("registra ingresos, nacimientos y muertes en el stock del lote", async () => {
    expect((await post({ eventType: "INGRESO", groupId: groups.cria, categoryId: cat["Vaca preñada"], quantity: 100, details: { origin: "COMPRA" } })).status).toBe(201);
    expect((await post({ eventType: "NACIMIENTO", groupId: groups.cria, categoryId: cat["Ternero al pie"], quantity: 30 })).status).toBe(201);
    expect((await post({ eventType: "NACIMIENTO", groupId: groups.cria, categoryId: cat["Ternera al pie"], quantity: 28 })).status).toBe(201);
    expect((await post({ eventType: "MUERTE", groupId: groups.cria, categoryId: cat["Ternero al pie"], quantity: 2, details: { cause: "Diarrea neonatal" } })).status).toBe(201);

    expect(await stockOf("cria")).toEqual({
      "Vaca preñada": 100,
      "Ternero al pie": 28,
      "Ternera al pie": 28,
    });
  });

  it("rechaza un nacimiento en una categoría que no es cría al pie", async () => {
    const res = await post({ eventType: "NACIMIENTO", groupId: groups.cria, categoryId: cat["Toro"], quantity: 1 });
    expect(res.status).toBe(422);
  });

  it("no deja stock negativo", async () => {
    const res = await post({ eventType: "EGRESO", groupId: groups.cria, categoryId: cat["Ternero al pie"], quantity: 500 });
    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/Stock insuficiente/);
  });

  it("el destete pasa crías al pie a recría, incluso a otro lote", async () => {
    const res = await post({
      eventType: "DESTETE",
      groupId: groups.cria,
      categoryId: cat["Ternero al pie"],
      toCategoryId: cat["Ternero destetado"],
      toGroupId: groups.recria,
      quantity: 28,
    });
    expect(res.status).toBe(201);
    expect((await stockOf("cria"))["Ternero al pie"]).toBeUndefined();
    expect(await stockOf("recria")).toEqual({ "Ternero destetado": 28 });
  });

  it("el destete exige partir de crías al pie", async () => {
    const res = await post({
      eventType: "DESTETE",
      groupId: groups.cria,
      categoryId: cat["Vaca preñada"],
      toCategoryId: cat["Vaca seca"],
      quantity: 1,
    });
    expect(res.status).toBe(422);
  });

  it("el recuento ajusta la diferencia y la deja registrada", async () => {
    const res = await post({ eventType: "RECUENTO", groupId: groups.cria, categoryId: cat["Vaca preñada"], quantity: 97 });
    expect(res.status).toBe(201);
    expect(res.body.data.lines).toEqual([{ groupId: groups.cria, categoryId: cat["Vaca preñada"], delta: -3 }]);
    expect((await stockOf("cria"))["Vaca preñada"]).toBe(97);
  });

  it("al anular un evento se revierte su efecto en el stock", async () => {
    const [[recount]] = await pool.query("SELECT id FROM events WHERE event_type = 'RECUENTO' ORDER BY id DESC LIMIT 1");
    const res = await request(app)
      .post(`/api/events/${recount.id}/void`)
      .set(auth("ownerA"))
      .send({ reason: "Conteo mal hecho" });
    expect(res.status).toBe(200);
    expect((await stockOf("cria"))["Vaca preñada"]).toBe(100);
  });

  it("no permite anular un ingreso si ya no queda esa hacienda", async () => {
    const ingreso = await post({ eventType: "INGRESO", groupId: groups.recria, categoryId: cat["Toro"], quantity: 2 });
    await post({ eventType: "EGRESO", groupId: groups.recria, categoryId: cat["Toro"], quantity: 2, details: { reason: "VENTA" } });
    const res = await request(app)
      .post(`/api/events/${ingreso.body.data.id}/void`)
      .set(auth("ownerA"))
      .send({ reason: "Prueba" });
    expect(res.status).toBe(422);
  });

  it("mueve un lote de potrero y su hacienda suma a la carga del potrero", async () => {
    const res = await post({ eventType: "CAMBIO_POTRERO", groupId: groups.cria, toPaddockId: 2 });
    expect(res.status).toBe(201);

    const metrics = await request(app).get("/api/paddocks/2/metrics").set(auth("ownerA"));
    const lote = metrics.body.data.lotes.find((l) => l.groupId === groups.cria);
    expect(lote.cabezas).toBe(128); // 100 vacas + 28 terneras al pie
    expect(lote.ev).toBe(100); // las crías al pie no suman EV
    expect(metrics.body.data.rodeo.totalCabezas).toBeGreaterThanOrEqual(128 + 28);

    const history = await request(app).get("/api/paddocks/2/movements").set(auth("ownerA"));
    expect(history.body.data[0]).toMatchObject({ direction: "ENTRADA", group_name: "Rodeo de cría" });
  });

  it("un tratamiento con insumo descuenta stock y su anulación lo devuelve", async () => {
    const res = await post({
      eventType: "TRATAMIENTO",
      groupId: groups.cria,
      quantity: 100,
      stockItemId: 1,
      stockQuantity: 10,
      details: { product: "Ivermectina 1%", dose: "1 ml/50 kg", withdrawalDays: 35 },
    });
    expect(res.status).toBe(201);
    let [[item]] = await pool.query("SELECT current_quantity FROM stock_items WHERE id = 1");
    const afterTreatment = Number(item.current_quantity);

    await request(app).post(`/api/events/${res.body.data.id}/void`).set(auth("ownerA")).send({ reason: "Duplicado" });
    [[item]] = await pool.query("SELECT current_quantity FROM stock_items WHERE id = 1");
    expect(Number(item.current_quantity)).toBe(afterTreatment + 10);
  });

  it("valida datos por tipo de evento", async () => {
    expect((await post({ eventType: "LLUVIA" })).status).toBe(422);
    expect((await post({ eventType: "LLUVIA", valueNumeric: 900 })).status).toBe(422);
    expect((await post({ eventType: "LLUVIA", valueNumeric: 32, paddockId: 1 })).status).toBe(201);
    expect((await post({ eventType: "NOVEDAD" })).status).toBe(422);
    expect((await post({ eventType: "PESAJE" })).status).toBe(400); // lo registra el sistema
    expect((await post({ eventType: "NOVEDAD", description: "x", occurredAt: "2099-01-01T00:00:00Z" })).status).toBe(400);
  });

  it("no acepta referencias de otro establecimiento ni escrituras de solo lectura", async () => {
    expect((await post({ eventType: "CAMBIO_POTRERO", groupId: groups.cria, toPaddockId: 3 })).status).toBe(422);
    const viewer = await request(app)
      .post("/api/events")
      .set(auth("viewerA"))
      .send({ farmId: 2, occurredAt: now(), eventType: "NOVEDAD", description: "x" });
    expect(viewer.status).toBe(403);
    const other = await request(app).get("/api/events?farmId=1").set(auth("ownerB"));
    expect(other.status).toBe(404);
  });

  it("lista la bitácora con filtros y paginación", async () => {
    const all = await request(app).get("/api/events?farmId=1&limit=3").set(auth("ownerA"));
    expect(all.body.data.items).toHaveLength(3);
    expect(all.body.data.nextBeforeId).toBeTruthy();

    const next = await request(app)
      .get(`/api/events?farmId=1&limit=3&beforeId=${all.body.data.nextBeforeId}`)
      .set(auth("ownerA"));
    const ids = new Set(all.body.data.items.map((e) => e.id));
    expect(next.body.data.items.some((e) => ids.has(e.id))).toBe(false);

    const births = await request(app).get("/api/events?farmId=1&types=NACIMIENTO").set(auth("ownerA"));
    expect(births.body.data.items.every((e) => e.event_type === "NACIMIENTO")).toBe(true);

    const voided = await request(app).get("/api/events?farmId=1&types=RECUENTO&includeVoided=true").set(auth("ownerA"));
    expect(voided.body.data.items[0].is_voided).toBe(1);
  });

  it("guarda y sirve adjuntos solo a quien tiene acceso", async () => {
    const ev = await post({ eventType: "NOVEDAD", description: "Alambrado cortado en el potrero 2" });
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const up = await request(app)
      .post(`/api/events/${ev.body.data.id}/attachments`)
      .set(auth("ownerA"))
      .attach("files", png, { filename: "alambrado.png", contentType: "image/png" });
    expect(up.status).toBe(201);

    const fileId = up.body.data[0].id;
    const down = await request(app).get(`/api/attachments/${fileId}`).set(auth("ownerA"));
    expect(down.status).toBe(200);
    expect(down.headers["content-type"]).toBe("image/png");

    const foreign = await request(app).get(`/api/attachments/${fileId}`).set(auth("ownerB"));
    expect(foreign.status).toBe(404);

    const bad = await request(app)
      .post(`/api/events/${ev.body.data.id}/attachments`)
      .set(auth("ownerA"))
      .attach("files", Buffer.from("MZ"), { filename: "virus.exe", contentType: "application/x-msdownload" });
    expect(bad.status).toBe(415);
  });

  it("no desactiva un lote que todavía tiene hacienda", async () => {
    const res = await request(app)
      .patch(`/api/herd/groups/${groups.cria}`)
      .set(auth("ownerA"))
      .send({ isActive: false });
    expect(res.status).toBe(422);
  });

  it("los traslados individuales y los pesajes quedan en la bitácora", async () => {
    await request(app).post("/api/animals").set(auth("ownerA")).send({
      farmId: 1, rfidTag: "982000000000555", categoryId: cat["Novillito 1-2a"], paddockId: 1, initialWeight: 250,
    });
    const [[animal]] = await pool.query("SELECT id FROM animals WHERE rfid_tag = '982000000000555'");
    await request(app).put(`/api/paddocks/animals/${animal.id}/move`).set(auth("ownerA")).send({ newPaddockId: 2 });
    await request(app)
      .post("/api/weighings/manual")
      .set(auth("ownerA"))
      .send({ rfidTag: "982000000000555", weightKg: 252, weighedAt: new Date(Date.now() + 2000).toISOString() });

    const [types] = await pool.query("SELECT event_type FROM events WHERE animal_id = ? ORDER BY id", [animal.id]);
    expect(types.map((t) => t.event_type)).toEqual(["INGRESO", "CAMBIO_POTRERO", "PESAJE"]);
  });
});
