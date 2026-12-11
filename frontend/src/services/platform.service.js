import api from "./api";

export const getOverview = () => api.get("/platform/overview");
export const listOrganizations = () => api.get("/platform/organizations");
export const createOrganization = (payload) => api.post("/platform/organizations", payload);
export const updateOrganization = (id, payload) => api.patch(`/platform/organizations/${id}`, payload);
export const setOrganizationStatus = (id, active, reason) => api.post(`/platform/organizations/${id}/status`, active ? { active } : { active, reason });
export const listPlatformUsers = () => api.get("/platform/users");
export const setUserStatus = (id, active, force = false) => api.post(`/platform/users/${id}/status`, { active, force });
export const setPlatformAdmin = (id, value) => api.post(`/platform/users/${id}/platform-admin`, { value });
export const issueUserLink = (id) => api.post(`/platform/users/${id}/reset-link`);
export const listAudit = () => api.get("/platform/audit");
