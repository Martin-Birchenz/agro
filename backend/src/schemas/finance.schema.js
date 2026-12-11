import { z } from "zod";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, ACTIVITIES, CURRENCIES } from "../config/finance.js";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");
const id = z.number().int().positive();
const money = z.number().positive("El importe debe ser mayor a 0").max(1e12);
const rate = z.number().positive("El tipo de cambio debe ser mayor a 0").max(1e7);

const moneyFields = {
  txDate: isoDate,
  currency: z.enum(CURRENCIES),
  amount: money,
  exchangeRate: rate.nullish(),
  counterpartyId: id.nullish(),
  status: z.enum(["PAGADO", "PENDIENTE"]).default("PAGADO"),
  dueDate: isoDate.nullish(),
  documentNumber: z.string().trim().max(60).nullish(),
  description: z.string().trim().max(255).nullish(),
};
const needsRate = (t) => t.currency === "USD" || (t.exchangeRate ?? 0) > 0;
const RATE_MSG = { message: "Indicá el tipo de cambio para pasar los pesos a dólares", path: ["exchangeRate"] };

export const transactionSchema = z
  .object({
    farmId: id,
    direction: z.enum(["INGRESO", "EGRESO"]),
    category: z.string(),
    activity: z.enum(ACTIVITIES).optional(),
    campaignId: id.nullish(),
    ...moneyFields,
  })
  .refine((t) => (t.direction === "INGRESO" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES)[t.category], {
    message: "Categoría inválida",
    path: ["category"],
  })
  .refine((t) => !["COMPRA_HACIENDA", "VENTA_HACIENDA"].includes(t.category), {
    message: "Las compras y ventas de hacienda se cargan desde «Venta / compra de hacienda» para que muevan el stock",
    path: ["category"],
  })
  .refine(needsRate, RATE_MSG);

/** Venta (EGRESO del stock) o compra (INGRESO) de hacienda con su importe. */
export const livestockTradeSchema = z
  .object({
    farmId: id,
    type: z.enum(["VENTA", "COMPRA"]),
    occurredAt: z.string().datetime({ offset: true }),
    groupId: id,
    categoryId: id,
    heads: z.number().int().positive("Indicá las cabezas").max(100000),
    avgWeightKg: z.number().positive().max(1500).nullish(),
    pricing: z.enum(["POR_KG", "POR_CABEZA", "TOTAL"]),
    unitPrice: z.number().positive().nullish(),
    ...moneyFields,
    amount: money.optional(),
    txDate: isoDate.optional(),
    confirmWithdrawal: z.boolean().default(false),
  })
  .refine((t) => t.pricing === "TOTAL" ? t.amount : t.unitPrice, { message: "Indicá el precio", path: ["unitPrice"] })
  .refine((t) => t.pricing !== "POR_KG" || t.avgWeightKg, { message: "Para precio por kilo indicá el peso promedio", path: ["avgWeightKg"] })
  .refine(needsRate, RATE_MSG);

export const supplyPurchaseSchema = z
  .object({
    farmId: id,
    stockItemId: id,
    quantity: z.number().positive("Indicá la cantidad").max(1e9),
    ...moneyFields,
  })
  .refine(needsRate, RATE_MSG);

export const counterpartySchema = z.object({
  clientId: id.optional(),
  farmId: id,
  name: z.string().trim().min(2, "Poné el nombre").max(150),
  kind: z.enum(["CLIENTE", "PROVEEDOR", "AMBOS"]),
  taxId: z.string().trim().max(20).nullish(),
  phone: z.string().trim().max(50).nullish(),
  email: z.string().trim().email("Email inválido").max(150).nullish().or(z.literal("")),
  notes: z.string().trim().max(500).nullish(),
});

export const exchangeRateSchema = z.object({ farmId: id, rateDate: isoDate, arsPerUsd: rate });
export const voidSchema = z.object({ reason: z.string().trim().min(3, "Indicá el motivo").max(255) });
export const paySchema = z.object({ paidDate: isoDate });

export const cropPricesSchema = z.object({
  farmId: id,
  prices: z.array(z.object({ cropType: z.string().max(20), usdPerTn: z.number().nonnegative().max(100000) })).max(30),
});
export const valuationsSchema = z.object({
  farmId: id,
  values: z.array(z.object({ categoryId: id, usdPerHead: z.number().nonnegative().max(1000000) })).max(100),
});
