/**
 * Integración: finanzas (caja, hacienda, insumos, contactos, tipo de cambio,
 * resultado) y cierre de campañas agrícolas.
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { setupTestDatabase, TEST_DB } from "./helpers.js";

const suite = TEST_DB ? describe : describe.skip;
const DAY = 86400000;
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();
const dayStr = (n = 0) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

let app;
let pool;
let auth;
let groupId;
let cat;
let supplierId;
let clientCpId;
let saleTx;

suite("Finanzas y agricultura (integración)", () => {
  beforeAll(async () => {
    ({ app, pool, auth } = await setupTestDatabase());
    [[cat]] = await pool.query("SELECT id FROM animal_categories WHERE name = 'Novillito 1-2a'");
    const g = await request(app).post("/api/herd/groups").set(auth("ownerA")).send({ farmId: 1, name: "Invernada", purpose: "ENGORDE" });
    groupId = g.body.data.id;
    await request(app).post("/api/events").set(auth("ownerA")).send({ farmId: 1, eventType: "INGRESO", occurredAt: daysAgo(100), groupId, categoryId: cat.id, quantity: 100 });
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("guarda contactos y el tipo de cambio de la organización", async () => {
    const s = await request(app).post("/api/finance/counterparties").set(auth("ownerA")).send({ farmId: 1, name: "Veterinaria San Roque", kind: "PROVEEDOR", taxId: "20-1" });
    expect(s.status).toBe(201);
    supplierId = s.body.data.id;
    clientCpId = (await request(app).post("/api/finance/counterparties").set(auth("ownerA")).send({ farmId: 1, name: "Frigorífico Litoral", kind: "CLIENTE" })).body.data.id;
    // El nombre es único en la organización (los campos 1 y 2 son del mismo cliente)
    expect((await request(app).post("/api/finance/counterparties").set(auth("ownerA")).send({ farmId: 2, name: "Veterinaria San Roque", kind: "AMBOS" })).status).toBe(409);
    expect((await request(app).post("/api/finance/counterparties").set(auth("viewerA")).send({ farmId: 2, name: "Otro", kind: "AMBOS" })).status).toBe(403);
    expect((await request(app).post("/api/finance/exchange-rates").set(auth("ownerA")).send({ farmId: 1, rateDate: dayStr(10), arsPerUsd: 1200 })).status).toBe(201);
    await request(app).post("/api/finance/exchange-rates").set(auth("ownerA")).send({ farmId: 1, rateDate: dayStr(1), arsPerUsd: 1250 });
    const r = await request(app).get(`/api/finance/exchange-rates?farmId=1&date=${dayStr(5)}`).set(auth("ownerA"));
    expect(r.body.data.current.arsPerUsd).toBe(1200);
    // Otra organización no ve los contactos
    expect((await request(app).get("/api/finance/counterparties?farmId=3").set(auth("ownerB"))).body.data).toEqual([]);
  });

  it("registra gastos en pesos con tipo de cambio y deudas con proveedores", async () => {
    const noRate = await request(app).post("/api/finance/transactions").set(auth("ownerA")).send({
      farmId: 1, direction: "EGRESO", category: "SANIDAD", txDate: dayStr(5), currency: "ARS", amount: 600000,
    });
    expect(noRate.status).toBe(400);
    const pend = await request(app).post("/api/finance/transactions").set(auth("ownerA")).send({
      farmId: 1, direction: "EGRESO", category: "SANIDAD", txDate: dayStr(5), currency: "ARS", amount: 600000, exchangeRate: 1200,
      status: "PENDIENTE", dueDate: dayStr(-10), counterpartyId: supplierId, documentNumber: "A-0001-123",
    });
    expect(pend.status, JSON.stringify(pend.body)).toBe(201);
    await request(app).post("/api/finance/transactions").set(auth("ownerA")).send({
      farmId: 1, direction: "EGRESO", category: "SUELDOS", txDate: dayStr(3), currency: "USD", amount: 1500,
    });
    // La compra de hacienda va por su formulario (mueve el stock)
    expect((await request(app).post("/api/finance/transactions").set(auth("ownerA")).send({
      farmId: 1, direction: "EGRESO", category: "COMPRA_HACIENDA", txDate: dayStr(3), currency: "USD", amount: 10,
    })).status).toBe(400);

    const cps = (await request(app).get("/api/finance/counterparties?farmId=1").set(auth("ownerA"))).body.data;
    expect(cps.find((c) => c.id === supplierId)).toMatchObject({ owed_usd: 500, receivable_usd: 0 });
    expect((await request(app).delete(`/api/finance/counterparties/${supplierId}?farmId=1`).set(auth("ownerA"))).status).toBe(422);

    const pay = await request(app).post(`/api/finance/transactions/${pend.body.data.id}/pay`).set(auth("ownerA")).send({ paidDate: dayStr(0) });
    expect(pay.status).toBe(200);
    expect((await request(app).get("/api/finance/counterparties?farmId=1").set(auth("ownerA"))).body.data.find((c) => c.id === supplierId).owed_usd).toBe(0);
  });

  it("vende hacienda en un paso, avisa la carencia y al anular restituye las cabezas", async () => {
    await request(app).post("/api/events").set(auth("ownerA")).send({
      farmId: 1, eventType: "TRATAMIENTO", occurredAt: daysAgo(2), groupId, description: "Ivermectina", details: { product: "Ivermectina 3,15 %", withdrawalDays: 35 },
    });
    const sale = { farmId: 1, type: "VENTA", occurredAt: daysAgo(1), groupId, categoryId: cat.id, heads: 30, avgWeightKg: 420, pricing: "POR_KG", unitPrice: 2.2, currency: "USD", counterpartyId: clientCpId, status: "PENDIENTE" };
    const blocked = await request(app).post("/api/finance/livestock-trades").set(auth("ownerA")).send(sale);
    expect(blocked.status).toBe(422);
    expect(blocked.body.code).toBe("WITHDRAWAL_ACTIVE");
    const ok = await request(app).post("/api/finance/livestock-trades").set(auth("ownerA")).send({ ...sale, confirmWithdrawal: true });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body.data.amount).toBe(27720); // 30 × 420 kg × 2,20
    saleTx = ok.body.data;

    const heads = async () => (await pool.query("SELECT SUM(quantity_delta) AS n FROM herd_movements hm JOIN events e ON e.id = hm.event_id AND e.is_voided = 0 WHERE hm.group_id = ?", [groupId]))[0][0].n;
    expect(Number(await heads())).toBe(70);
    // El evento no se anula desde la bitácora: tiene un importe
    expect((await request(app).post(`/api/events/${saleTx.eventId}/void`).set(auth("ownerA")).send({ reason: "error" })).status).toBe(422);
    const v = await request(app).post(`/api/finance/transactions/${saleTx.transactionId}/void`).set(auth("ownerA")).send({ reason: "Se cargó dos veces" });
    expect(v.status, JSON.stringify(v.body)).toBe(200);
    expect(Number(await heads())).toBe(100);
    // Se vuelve a cargar bien
    saleTx = (await request(app).post("/api/finance/livestock-trades").set(auth("ownerA")).send({ ...sale, confirmWithdrawal: true, status: "PAGADO" })).body.data;
  });

  it("compra insumos: entran al galpón al costo promedio y anular los saca", async () => {
    // Urea: 1.000 kg a 0,50 USD; compra 1.000 kg por 750.000 ARS a 1.250 = 600 USD → 0,60/kg; promedio 0,55
    const res = await request(app).post("/api/finance/supply-purchases").set(auth("ownerA")).send({
      farmId: 1, stockItemId: 2, quantity: 1000, currency: "ARS", amount: 750000, exchangeRate: 1250, txDate: dayStr(2),
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toMatchObject({ unitCostUsd: 0.6, averageCostUsd: 0.55 });
    const [[urea]] = await pool.query("SELECT current_quantity, cost_per_unit_usd FROM stock_items WHERE id = 2");
    expect([Number(urea.current_quantity), Number(urea.cost_per_unit_usd)]).toEqual([2000, 0.55]);
    const [[tx]] = await pool.query("SELECT category, amount_usd FROM financial_transactions WHERE id = ?", [res.body.data.transactionId]);
    expect(tx).toEqual({ category: "FERTILIZANTES", amount_usd: 600 });

    await request(app).post(`/api/finance/transactions/${res.body.data.transactionId}/void`).set(auth("ownerA")).send({ reason: "Factura anulada" });
    const [[after]] = await pool.query("SELECT current_quantity FROM stock_items WHERE id = 2");
    expect(Number(after.current_quantity)).toBe(1000);
  });

  it("calcula el resultado del período con la diferencia de inventario", async () => {
    await request(app).put("/api/finance/valuations").set(auth("ownerA")).send({ farmId: 1, values: [{ categoryId: cat.id, usdPerHead: 600 }] });
    const res = await request(app).get(`/api/finance/results?farmId=1&from=${dayStr(30)}&to=${dayStr(0)}`).set(auth("ownerA"));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const r = res.body.data;
    // Egresos: 500 (sanidad) + 1.500 (sueldos); la compra de urea se anuló
    expect(r.totals).toMatchObject({ incomeUsd: 27720, expenseUsd: 2000, netUsd: 25720 });
    // Ganadería: 27.720 − 500 de sanidad + (70 − 100) × 600 = 9.220
    expect(r.livestock).toMatchObject({ salesUsd: 27720, expensesUsd: 500, inventoryChangeUsd: -18000, marginUsd: 9220, missingValuations: [] });
    expect(r.months.at(-1).cumulativeUsd).toBe(25720);
    expect(r.byActivity.GENERAL.expenseUsd).toBe(1500);
  });

  it("cierra una campaña: cosecha al galpón, margen real y anulación de labores", async () => {
    await request(app).put("/api/agriculture/crop-prices").set(auth("ownerA")).send({ farmId: 1, prices: [{ cropType: "SOJA_1RA", usdPerTn: 300 }] });
    // Labor con glifosato: 2 lt/ha × 50 ha a 4 USD = 400; labor 10 USD/ha × 50 = 500
    const labor = await request(app).post("/api/agriculture/labors").set(auth("ownerA")).send({
      campaignId: 1, laborType: "PULVERIZACION", laborCostUsdHa: 10, supplies: [{ stockItemId: 1, dosePerHa: 2 }],
    });
    expect(labor.status).toBe(201);
    // El costo queda congelado aunque después cambie el precio del insumo
    await pool.query("UPDATE stock_items SET cost_per_unit_usd = 40 WHERE id = 1");
    await request(app).post("/api/finance/transactions").set(auth("ownerA")).send({
      farmId: 1, direction: "EGRESO", category: "CONTRATISTAS", txDate: dayStr(1), currency: "USD", amount: 1000, campaignId: 1,
    });
    await request(app).patch("/api/agriculture/campaigns/1").set(auth("ownerA")).send({ commercialCostPct: 10 });

    const h = await request(app).post("/api/agriculture/campaigns/1/harvests").set(auth("ownerA")).send({ harvestDate: dayStr(0), tn: 160, destination: "GALPON" });
    expect(h.status, JSON.stringify(h.body)).toBe(201);
    const [[grain]] = await pool.query("SELECT category, unit_of_measure, current_quantity, cost_per_unit_usd FROM stock_items WHERE id = ?", [h.body.data.stockItemId]);
    expect(grain).toMatchObject({ category: "GRANO", unit_of_measure: "tn", current_quantity: 160, cost_per_unit_usd: 300 });

    const d = (await request(app).get("/api/agriculture/campaigns/1").set(auth("ownerA"))).body.data;
    expect(d.campaign).toMatchObject({ status: "COSECHADO", actual_yield_tn_ha: 3.2 });
    // Costos: 500 labor + 400 insumos + 1.000 contratista = 1.900; ingreso 160 × 300 = 48.000; −10 % = 43.200 − 1.900 = 41.300
    expect(d.margin.costUsd).toBe(1900);
    expect(d.margin.real).toMatchObject({ incomeUsd: 48000, marginUsd: 41300, yieldTnHa: 3.2 });

    // Anular la labor devuelve el glifosato y la saca del margen
    const [[glifoBefore]] = await pool.query("SELECT current_quantity FROM stock_items WHERE id = 1");
    expect((await request(app).post(`/api/agriculture/labors/${labor.body.data.laborId}/void`).set(auth("ownerA")).send({ reason: "Labor duplicada" })).status).toBe(200);
    const [[glifoAfter]] = await pool.query("SELECT current_quantity FROM stock_items WHERE id = 1");
    expect(Number(glifoAfter.current_quantity) - Number(glifoBefore.current_quantity)).toBe(100);
    const d2 = (await request(app).get("/api/agriculture/campaigns/1").set(auth("ownerA"))).body.data;
    expect(d2.margin.costUsd).toBe(1000);

    // Anular la cosecha la saca del galpón y vuelve el estado
    expect((await request(app).post(`/api/agriculture/harvests/${h.body.data.id}/void`).set(auth("ownerA")).send({ reason: "Carga errónea" })).status).toBe(200);
    const d3 = (await request(app).get("/api/agriculture/campaigns/1").set(auth("ownerA"))).body.data;
    expect(d3.campaign.actual_yield_tn_ha).toBeNull();
    expect(d3.campaign.status).toBe("EN_DESARROLLO");
  });

  it("edita establecimientos solo el propietario y respeta el aislamiento", async () => {
    expect((await request(app).patch("/api/admin/farms/1").set(auth("ownerA")).send({ location: "Nogoyá" })).status).toBe(200);
    expect((await request(app).patch("/api/admin/farms/2").set(auth("viewerA")).send({ location: "x" })).status).toBe(403);
    expect((await request(app).get("/api/finance/transactions?farmId=1").set(auth("ownerB"))).status).toBe(404);
    expect((await request(app).post(`/api/finance/transactions/${saleTx.transactionId}/void`).set(auth("ownerB")).send({ reason: "xxx" })).status).toBe(404);
    expect((await request(app).get("/api/agriculture/campaigns/1").set(auth("ownerB"))).status).toBe(404);
  });
});
