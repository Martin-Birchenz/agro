import { Router } from "express";
import { z } from "zod";
import * as finance from "../services/finance.service.js";
import * as results from "../services/results.service.js";
import {
  transactionSchema,
  livestockTradeSchema,
  supplyPurchaseSchema,
  counterpartySchema,
  exchangeRateSchema,
  voidSchema,
  paySchema,
  valuationsSchema,
} from "../schemas/finance.schema.js";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "../config/finance.js";
import { assertFarmAccess, assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";
import { DomainError } from "../middlewares/error.middleware.js";
import pool from "../config/db.js";

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};
const id = (req) => Number(req.params.id);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** El contacto tiene que ser de la misma organización que el campo. */
async function assertCounterpartyOf(counterpartyId, clientId) {
  const [[cp]] = await pool.query("SELECT client_id FROM counterparties WHERE id = ? AND is_active = 1", [counterpartyId]);
  if (!cp || cp.client_id !== clientId) throw new DomainError("Contacto no encontrado", 404);
}

const router = Router();

router.get("/categories", (req, res) => sendSuccess(res, { expense: EXPENSE_CATEGORIES, income: INCOME_CATEGORIES }, "Categorías"));

router.get(
  "/transactions",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    const q = req.query;
    sendSuccess(
      res,
      await finance.listTransactions(farmId, {
        from: q.from && isoDate.parse(q.from),
        to: q.to && isoDate.parse(q.to),
        direction: q.direction,
        category: q.category,
        activity: q.activity,
        status: q.status,
        counterpartyId: q.counterpartyId ? Number(q.counterpartyId) : null,
        includeVoided: q.includeVoided === "true",
      }),
      "Movimientos",
    );
  }),
);

router.post(
  "/transactions",
  handle(async (req, res) => {
    const data = transactionSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    sendSuccess(res, { id: await finance.createTransaction(data, req.user.id) }, "Movimiento registrado", 201);
  }),
);

router.post(
  "/transactions/:id/pay",
  handle(async (req, res) => {
    const { paidDate } = paySchema.parse(req.body);
    await assertEntityAccess(req, "transaction", id(req), WRITE);
    await finance.markPaid(id(req), paidDate);
    sendSuccess(res, { id: id(req) }, "Marcado como pagado");
  }),
);

router.post(
  "/transactions/:id/void",
  handle(async (req, res) => {
    const { reason } = voidSchema.parse(req.body);
    await assertEntityAccess(req, "transaction", id(req), WRITE);
    await finance.voidTransaction(id(req), reason, req.user.id);
    sendSuccess(res, { id: id(req) }, "Movimiento anulado");
  }),
);

router.post(
  "/livestock-trades",
  handle(async (req, res) => {
    const data = livestockTradeSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    await assertEntityAccess(req, "herdGroup", data.groupId, WRITE);
    sendSuccess(res, await finance.registerLivestockTrade(data, req.user.id), data.type === "VENTA" ? "Venta registrada" : "Compra registrada", 201);
  }),
);

router.get(
  "/withdrawals",
  handle(async (req, res) => {
    const groupId = Number(req.query.groupId);
    await assertEntityAccess(req, "herdGroup", groupId, READ);
    sendSuccess(res, await finance.activeWithdrawals(groupId), "Carencias vigentes");
  }),
);

router.post(
  "/supply-purchases",
  handle(async (req, res) => {
    const data = supplyPurchaseSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    sendSuccess(res, await finance.registerSupplyPurchase(data, req.user.id), "Compra registrada", 201);
  }),
);

// ---------- Contactos ----------
router.get(
  "/counterparties",
  handle(async (req, res) => {
    const { farmId, clientId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await finance.listCounterparties(clientId, farmId), "Proveedores y clientes");
  }),
);

router.post(
  "/counterparties",
  handle(async (req, res) => {
    const data = counterpartySchema.parse(req.body);
    const { clientId } = await assertFarmAccess(req, data.farmId, WRITE);
    sendSuccess(res, { id: await finance.saveCounterparty(clientId, data) }, "Contacto guardado", 201);
  }),
);

router.put(
  "/counterparties/:id",
  handle(async (req, res) => {
    const data = counterpartySchema.parse(req.body);
    const { clientId } = await assertFarmAccess(req, data.farmId, WRITE);
    await assertCounterpartyOf(id(req), clientId);
    await finance.saveCounterparty(clientId, data, id(req));
    sendSuccess(res, { id: id(req) }, "Contacto actualizado");
  }),
);

router.delete(
  "/counterparties/:id",
  handle(async (req, res) => {
    const { clientId } = await assertFarmAccess(req, req.query.farmId, WRITE);
    await assertCounterpartyOf(id(req), clientId);
    await finance.deactivateCounterparty(id(req));
    sendSuccess(res, { id: id(req) }, "Contacto dado de baja");
  }),
);

// ---------- Tipo de cambio ----------
router.get(
  "/exchange-rates",
  handle(async (req, res) => {
    const { clientId } = await assertFarmAccess(req, req.query.farmId, READ);
    const date = req.query.date ? isoDate.parse(req.query.date) : undefined;
    sendSuccess(res, { current: await finance.rateAt(clientId, date), history: await finance.listRates(clientId) }, "Tipo de cambio");
  }),
);

router.post(
  "/exchange-rates",
  handle(async (req, res) => {
    const data = exchangeRateSchema.parse(req.body);
    const { clientId } = await assertFarmAccess(req, data.farmId, WRITE);
    await finance.saveRate(clientId, data.rateDate, data.arsPerUsd, req.user.id);
    sendSuccess(res, data, "Tipo de cambio guardado", 201);
  }),
);

// ---------- Resultado ----------
router.get(
  "/results",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    const from = isoDate.parse(req.query.from);
    const to = isoDate.parse(req.query.to);
    if (from > to) throw new DomainError("Período inválido", 400);
    sendSuccess(res, await results.getEconomicResult(farmId, { from, to }), "Resultado económico");
  }),
);

router.get(
  "/valuations",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await results.getValuations(farmId), "Valores de hacienda");
  }),
);

router.put(
  "/valuations",
  handle(async (req, res) => {
    const data = valuationsSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    await results.saveValuations(data.farmId, data.values);
    sendSuccess(res, null, "Valores guardados");
  }),
);

export default router;
