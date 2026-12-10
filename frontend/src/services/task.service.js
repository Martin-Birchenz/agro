import api from "./api";

export const listTasks = (params) => api.get("/tasks", { params });
export const createTask = (payload) => api.post("/tasks", payload);
export const updateTask = (taskId, payload) => api.patch(`/tasks/${taskId}`, payload);
export const getFarmMembers = (farmId) => api.get(`/admin/farms/${farmId}/members`);
