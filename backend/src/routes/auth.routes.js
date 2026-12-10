import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import pool from "../config/db.js";
import { authConfig } from "../config/auth.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { sendSuccess } from "../middlewares/response.middleware.js";
import { listAccessibleFarms } from "../services/access.service.js";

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
      "SELECT id, email, full_name, password_hash, is_active FROM users WHERE email = ?",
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

    await pool.query(
      "UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?",
      [user.id],
    );

    const token = jwt.sign({ sub: user.id }, authConfig.jwtSecret, {
      expiresIn: authConfig.jwtExpiresIn,
    });

    return sendSuccess(
      res,
      { token, user: { id: user.id, email: user.email, fullName: user.full_name } },
      "Sesión iniciada",
    );
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const farms = await listAccessibleFarms(req.user.memberships);
    return sendSuccess(res, {
      user: { id: req.user.id, email: req.user.email, fullName: req.user.fullName },
      farms,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
