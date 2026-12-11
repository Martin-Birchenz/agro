import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import pool from "../config/db.js";
import { authConfig } from "../config/auth.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { sendSuccess } from "../middlewares/response.middleware.js";
import { listAccessibleFarms, roleForClient } from "../services/access.service.js";
import {
  passwordSchema,
  requestPasswordReset,
  inspectToken,
  resetPassword,
  changePassword,
} from "../services/account.service.js";

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email inválido"),
  password: z.string().min(1, "La contraseña es obligatoria"),
});

// Hash fijo para igualar el tiempo de respuesta cuando el email no existe
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", 10);

router.post("/login", validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const [rows] = await pool.query(
      "SELECT id, email, full_name, password_hash, is_active, is_platform_admin, must_change_password FROM users WHERE email = ?",
      [email],
    );
    const user = rows[0];
    const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);

    if (!user || !ok || !user.is_active) {
      return res.status(401).json({
        success: false,
        message: "Email o contraseña incorrectos",
        timestamp: new Date().toISOString(),
      });
    }

    // Si todas sus organizaciones están suspendidas, no entra (los datos se conservan)
    if (!user.is_platform_admin) {
      const [[m]] = await pool.query(
        `SELECT COUNT(*) AS total, COALESCE(SUM(c.is_active), 0) AS active
         FROM memberships m JOIN clients c ON c.id = m.client_id WHERE m.user_id = ?`,
        [user.id],
      );
      if (m.total > 0 && Number(m.active) === 0) {
        return res.status(403).json({
          success: false,
          message: "La cuenta de tu organización está suspendida. Comunicate con el administrador de Agro Gestión.",
          timestamp: new Date().toISOString(),
        });
      }
    }

    await pool.query(
      "UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?",
      [user.id],
    );

    const token = jwt.sign({ sub: user.id }, authConfig.jwtSecret, {
      expiresIn: authConfig.jwtExpiresIn,
    });

    return sendSuccess(
      res,
      {
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          mustChangePassword: Boolean(user.must_change_password),
          isPlatformAdmin: Boolean(user.is_platform_admin),
        },
      },
      "Sesión iniciada",
    );
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const farms = await listAccessibleFarms(req.user.memberships);
    const clientIds = [...new Set(req.user.memberships.map((m) => m.client_id))];
    const manageable = clientIds.filter((id) => roleForClient(req.user.memberships, id) === "OWNER");
    const [orgs] = manageable.length
      ? await pool.query("SELECT id, business_name AS name, is_active FROM clients WHERE id IN (?) ORDER BY business_name", [manageable])
      : [[]];
    // Primero las organizaciones propias; el super admin ve además todas las demás
    const own = new Set(req.user.memberships.filter((m) => !m.platform).map((m) => m.client_id));
    orgs.sort((a, b) => Number(own.has(b.id)) - Number(own.has(a.id)));
    return sendSuccess(res, {
      user: {
        id: req.user.id,
        email: req.user.email,
        fullName: req.user.fullName,
        mustChangePassword: req.user.mustChangePassword,
        isPlatformAdmin: req.user.isPlatformAdmin,
      },
      farms,
      // Organizaciones que el usuario administra (propietario de todos sus campos)
      manageableClients: orgs.map((o) => o.id),
      organizations: orgs.map((o) => ({ id: o.id, name: o.name, isActive: Boolean(o.is_active), own: own.has(o.id) })),
    });
  } catch (error) {
    next(error);
  }
});

const emailSchema = z.object({ email: z.string().trim().toLowerCase().email("Email inválido") });
const resetSchema = z.object({ token: z.string().min(20).max(200), password: passwordSchema });
const changeSchema = z.object({ currentPassword: z.string().min(1, "Ingresá tu contraseña actual"), newPassword: passwordSchema });
const GENERIC_RESET =
  "Si el email está registrado, te enviamos un enlace para elegir una nueva contraseña. Si no llega, pedile un enlace al propietario del campo.";

router.post("/forgot-password", validate(emailSchema), async (req, res, next) => {
  try {
    await requestPasswordReset(req.body.email);
    return sendSuccess(res, null, GENERIC_RESET);
  } catch (error) {
    next(error);
  }
});

router.get("/reset-password/:token", async (req, res, next) => {
  try {
    return sendSuccess(res, await inspectToken(req.params.token), "Enlace válido");
  } catch (error) {
    next(error);
  }
});

router.post("/reset-password", validate(resetSchema), async (req, res, next) => {
  try {
    await resetPassword(req.body.token, req.body.password);
    return sendSuccess(res, null, "Contraseña guardada. Ya podés ingresar.");
  } catch (error) {
    next(error);
  }
});

router.post("/change-password", requireAuth, validate(changeSchema), async (req, res, next) => {
  try {
    await changePassword(req.user.id, req.body.currentPassword, req.body.newPassword);
    // Las sesiones anteriores quedan invalidadas: se entrega un token nuevo
    const token = jwt.sign({ sub: req.user.id }, authConfig.jwtSecret, { expiresIn: authConfig.jwtExpiresIn });
    return sendSuccess(res, { token }, "Contraseña actualizada");
  } catch (error) {
    next(error);
  }
});

export default router;
