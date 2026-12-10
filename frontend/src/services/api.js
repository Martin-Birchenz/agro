import axios from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";
const TOKEN_KEY = "agro_token";

export const tokenStorage = {
  get() {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* almacenamiento no disponible */
    }
  },
  clear() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* almacenamiento no disponible */
    }
  },
};

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Desempaqueta { success, data, message } y normaliza los errores
api.interceptors.response.use(
  (response) =>
    response.config.responseType === "blob" ? response : (response.data?.data ?? response.data),
  (error) => {
    const status = error.response?.status;
    const body = error.response?.data;
    const fieldErrors = Array.isArray(body?.errors)
      ? body.errors.map((e) => e.message).join(" · ")
      : null;

    const wrapped = new Error(
      fieldErrors || body?.message || error.message || "Error al conectar con la API central",
    );
    wrapped.status = status;
    wrapped.code = body?.code;

    // Sesión vencida: el AuthContext escucha este evento y vuelve al login
    if (status === 401 && !error.config?.url?.includes("/auth/login")) {
      window.dispatchEvent(new Event("agro:unauthorized"));
    }
    return Promise.reject(wrapped);
  },
);

export default api;
