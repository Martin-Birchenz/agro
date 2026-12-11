import api from "./api";

export const getTeam = (clientId) => api.get("/team", { params: { clientId } });
export const inviteUser = (clientId, payload) => api.post("/team/users", { clientId, ...payload });
export const grantAccess = (clientId, payload) => api.post("/team/memberships", { clientId, ...payload });
export const changeRole = (clientId, membershipId, role) => api.patch(`/team/memberships/${membershipId}`, { clientId, role });
export const revokeMembership = (clientId, membershipId) => api.delete(`/team/memberships/${membershipId}`, { data: { clientId } });
export const revokeUser = (clientId, userId) => api.delete(`/team/users/${userId}`, { params: { clientId } });
export const issueResetLink = (clientId, userId) => api.post(`/team/users/${userId}/reset-link`, { clientId });

export const createFarm = (clientId, payload) => api.post("/admin/farms", { clientId, ...payload });
export const updateFarm = (farmId, payload) => api.patch(`/admin/farms/${farmId}`, payload);
