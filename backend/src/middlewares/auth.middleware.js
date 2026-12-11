import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import pool from "../config/db.js";
import { authConfig } from "../config/auth.js";
import { loadMemberships } from "../services/access.service.js";

const unauthorized = (res, message = "Sesión inválida o vencida") =>
  res.status(401).json({
    success: false,
    message,
    timestamp: new Date().toISOString(),
  });

/** Exige un JWT válido y carga usuario + membresías en req.user. */
export const requireAuth = async (req, res, next) => {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return unauthorized(res, "Se requiere iniciar sesión");
  }

  let payload;
  try {
    payload = jwt.verify(token, authConfig.jwtSecret);
  } catch {
    return unauthorized(res);
  }

  try {
    const [rows] = await pool.query(
      "SELECT id, email, full_name, is_active, is_platform_admin, must_change_password, password_changed_at FROM users WHERE id = ?",
      [payload.sub],
    );
    const user = rows[0];
    if (!user || !user.is_active) return unauthorized(res);
    // Un token emitido antes del último cambio de contraseña ya no vale
    // (margen de 1 s: iat tiene precisión de segundos)
    if (user.password_changed_at && payload.iat * 1000 < new Date(user.password_changed_at).getTime() - 1000) {
      return unauthorized(res, "La contraseña cambió: volvé a ingresar");
    }

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      mustChangePassword: Boolean(user.must_change_password),
      isPlatformAdmin: Boolean(user.is_platform_admin),
      memberships: await loadMemberships(user.id, { isPlatformAdmin: Boolean(user.is_platform_admin) }),
    };
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Autentica dispositivos de campo por `deviceId` (en el body) + cabecera
 * X-Device-Key. Deja el dispositivo en req.device.
 */
export const requireDevice = async (req, res, next) => {
  try {
    const deviceCode = req.body?.deviceId;
    const apiKey = req.headers["x-device-key"];

    const [rows] = await pool.query(
      "SELECT id, farm_id, device_code, api_key_hash, is_active FROM devices WHERE device_code = ?",
      [deviceCode ?? ""],
    );
    const device = rows[0];

    if (device && device.is_active && apiKey) {
      const ok = await bcrypt.compare(String(apiKey), device.api_key_hash);
      if (ok) {
        await pool.query(
          "UPDATE devices SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?",
          [device.id],
        );
        req.device = { id: device.id, farmId: device.farm_id, code: deviceCode };
        return next();
      }
    }

    // Modo transición: firmware viejo sin clave, solo si está habilitado
    // explícitamente y el dispositivo está registrado (así se sabe su campo).
    if (authConfig.allowUnauthenticatedDevices && device?.is_active && !apiKey) {
      console.warn(`[device] ${deviceCode} sincronizó sin X-Device-Key (modo transición)`);
      req.device = { id: device.id, farmId: device.farm_id, code: deviceCode };
      return next();
    }

    return unauthorized(res, "Dispositivo no autorizado");
  } catch (error) {
    next(error);
  }
};

/** Solo administradores de la plataforma (super admin). */
export const requirePlatformAdmin = (req, res, next) => {
  if (req.user?.isPlatformAdmin) return next();
  return res.status(403).json({
    success: false,
    message: "Solo el administrador de la plataforma puede entrar acá",
    timestamp: new Date().toISOString(),
  });
};
