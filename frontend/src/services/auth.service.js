import api from "./api";

export const login = (email, password) => api.post("/auth/login", { email, password });

export const getMe = () => api.get("/auth/me");

export const forgotPassword = (email) => api.post("/auth/forgot-password", { email });
export const inspectResetToken = (token) => api.get(`/auth/reset-password/${encodeURIComponent(token)}`);
export const resetPassword = (token, password) => api.post("/auth/reset-password", { token, password });
export const changePassword = (currentPassword, newPassword) => api.post("/auth/change-password", { currentPassword, newPassword });
