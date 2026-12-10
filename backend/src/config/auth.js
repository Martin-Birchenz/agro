import dotenv from "dotenv";

dotenv.config();

const DEV_FALLBACK_SECRET = "dev-only-insecure-secret";

if (!process.env.JWT_SECRET && process.env.NODE_ENV === "production") {
  throw new Error("JWT_SECRET es obligatorio en producción");
}

export const authConfig = {
  jwtSecret: process.env.JWT_SECRET || DEV_FALLBACK_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "12h",
  // Transición: permite que el firmware actual de la balanza (sin X-Device-Key)
  // siga sincronizando mientras se actualiza. Dejar en false en producción.
  allowUnauthenticatedDevices:
    process.env.ALLOW_UNAUTHENTICATED_DEVICES === "true",
};

export const ROLE_RANK = {
  VIEWER: 1,
  MANAGER: 2,
  ADVISOR: 2,
  OWNER: 3,
};

/** Rol mínimo para leer y para escribir datos operativos. */
export const READ = "VIEWER";
export const WRITE = "MANAGER";
export const ADMIN = "OWNER";
