import api from "./api";

export const getCategories = () => api.get("/herd/categories");

export const getGroups = (farmId, includeInactive = false) =>
  api.get("/herd/groups", { params: { farmId, ...(includeInactive ? { includeInactive: true } : {}) } });

export const createGroup = (payload) => api.post("/herd/groups", payload);

export const updateGroup = (groupId, payload) => api.patch(`/herd/groups/${groupId}`, payload);
