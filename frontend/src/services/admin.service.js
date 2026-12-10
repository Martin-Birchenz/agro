import api from "./api";

export const getFarmsList = () => api.get("/admin/farms");

export const createFarm = (payload) => api.post("/admin/farms", payload);
