import { saveExchangeRate } from "../services/finance.service";

export const emptyMoney = (today) => ({ txDate: today, currency: "ARS", amount: "", exchangeRate: "", counterpartyId: "", status: "PAGADO", dueDate: "", documentNumber: "" });

/** Campos comunes listos para enviar a la API. */
export const moneyPayload = (v) => ({
  txDate: v.txDate,
  currency: v.currency,
  amount: Number(v.amount),
  exchangeRate: v.currency === "ARS" ? Number(v.exchangeRate) : v.exchangeRate ? Number(v.exchangeRate) : null,
  counterpartyId: v.counterpartyId ? Number(v.counterpartyId) : null,
  status: v.status,
  dueDate: v.status === "PENDIENTE" && v.dueDate ? v.dueDate : null,
  documentNumber: v.documentNumber.trim() || null,
});

/** Al cargar en pesos, el tipo de cambio usado queda guardado para esa fecha (se propone la próxima vez). */
export async function rememberRate(farmId, v) {
  if (v.currency !== "ARS" || !(Number(v.exchangeRate) > 0)) return;
  try {
    await saveExchangeRate(farmId, v.txDate, Number(v.exchangeRate));
  } catch {
    /* no es crítico */
  }
}
