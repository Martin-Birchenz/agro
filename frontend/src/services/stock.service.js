import api from "./api";

export const getFarmStock = (farmId, category = null) =>
  api.get(`/admin/farms/${farmId}/stock`, { params: category ? { category } : {} });

export const createStockItem = (payload) => api.post("/admin/stock", payload);

export const adjustStock = (stockItemId, deltaQuantity, reason) =>
  api.patch(`/admin/stock/${stockItemId}/adjust`, { deltaQuantity, reason });

export const getStockMovements = (stockItemId) => api.get(`/admin/stock/${stockItemId}/movements`);
