import api from "./api";

export const getCategories = () => api.get("/finance/categories");
export const listTransactions = (farmId, filters = {}) =>
  api.get("/finance/transactions", { params: { farmId, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== "" && v != null)) } });
export const createTransaction = (payload) => api.post("/finance/transactions", payload);
export const payTransaction = (txId, paidDate) => api.post(`/finance/transactions/${txId}/pay`, { paidDate });
export const voidTransaction = (txId, reason) => api.post(`/finance/transactions/${txId}/void`, { reason });
export const registerLivestockTrade = (payload) => api.post("/finance/livestock-trades", payload);
export const getWithdrawals = (groupId) => api.get("/finance/withdrawals", { params: { groupId } });
export const registerSupplyPurchase = (payload) => api.post("/finance/supply-purchases", payload);

export const listCounterparties = (farmId) => api.get("/finance/counterparties", { params: { farmId } });
export const createCounterparty = (payload) => api.post("/finance/counterparties", payload);
export const updateCounterparty = (id, payload) => api.put(`/finance/counterparties/${id}`, payload);
export const deleteCounterparty = (id, farmId) => api.delete(`/finance/counterparties/${id}`, { params: { farmId } });

export const getExchangeRates = (farmId, date) => api.get("/finance/exchange-rates", { params: { farmId, ...(date ? { date } : {}) } });
export const saveExchangeRate = (farmId, rateDate, arsPerUsd) => api.post("/finance/exchange-rates", { farmId, rateDate, arsPerUsd });

export const getResults = (farmId, from, to) => api.get("/finance/results", { params: { farmId, from, to } });
export const getValuations = (farmId) => api.get("/finance/valuations", { params: { farmId } });
export const saveValuations = (farmId, values) => api.put("/finance/valuations", { farmId, values });
