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

/**
 * Copia local de las últimas respuestas que necesitan los formularios de
 * campo (lotes, categorías, potreros, insumos, sesión). Sin señal se usan
 * estas copias para poder seguir cargando datos.
 */
const CACHE_PREFIX = "agro-cache:";
const CACHEABLE = [/^\/auth\/me$/, /^\/herd\//, /^\/paddocks(\?|$)/, /^\/admin\/farms\/\d+\/(stock|members)/, /^\/events(\?|$)/, /^\/grazing\/status/];
const cacheKey = (config) => {
  const params = config.params ? `?${new URLSearchParams(Object.entries(config.params).sort()).toString()}` : "";
  return `${CACHE_PREFIX}${config.url}${params}`;
};
const isCacheable = (config) => config?.method === "get" && config.responseType !== "blob" && CACHEABLE.some((re) => re.test(config.url));

export const clearApiCache = () => {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(CACHE_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* almacenamiento no disponible */
  }
};

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  // El servidor gratuito se duerme si nadie lo usa y tarda hasta un minuto en despertar
  timeout: 70000,
});

/**
 * Pedidos lentos: si alguno tarda más de 4 s se avisa (evento "agro:slow")
 * para mostrar que el servidor se está despertando.
 */
let pending = 0;
let slowTimer = null;
const setSlow = (slow) => window.dispatchEvent(new CustomEvent("agro:slow", { detail: slow }));
const trackStart = () => {
  pending += 1;
  if (!slowTimer) slowTimer = setTimeout(() => setSlow(true), 4000);
};
const trackEnd = () => {
  pending = Math.max(0, pending - 1);
  if (pending === 0) {
    clearTimeout(slowTimer);
    slowTimer = null;
    setSlow(false);
  }
};

/** Despierta al servidor sin esperar la respuesta (p. ej. al abrir el login). */
export const wakeServer = () => {
  fetch(`${API_BASE_URL}/health`).catch(() => {});
};

api.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  trackStart();
  return config;
});

// Desempaqueta { success, data, message } y normaliza los errores
api.interceptors.response.use(
  (response) => {
    trackEnd();
    if (response.config.responseType === "blob") return response;
    const data = response.data?.data ?? response.data;
    if (isCacheable(response.config)) {
      try {
        localStorage.setItem(cacheKey(response.config), JSON.stringify({ at: Date.now(), data }));
      } catch {
        /* sin espacio: se sigue sin copia */
      }
    }
    return data;
  },
  (error) => {
    trackEnd();
    // Sin señal: devolver la última copia guardada, si hay
    if (!error.response && isCacheable(error.config)) {
      try {
        const cached = JSON.parse(localStorage.getItem(cacheKey(error.config)) ?? "null");
        if (cached) return Promise.resolve(cached.data);
      } catch {
        /* copia ilegible */
      }
    }
    const status = error.response?.status;
    const body = error.response?.data;
    const fieldErrors = Array.isArray(body?.errors)
      ? body.errors.map((e) => e.message).join(" · ")
      : null;

    const timedOut = error.code === "ECONNABORTED" && !error.response;
    const wrapped = new Error(
      fieldErrors ||
        body?.message ||
        (timedOut ? "El servidor no respondió a tiempo. Probá de nuevo en unos segundos." : null) ||
        error.message ||
        "Error al conectar con la API central",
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
