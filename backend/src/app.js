import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes.js";
import weighingRoutes from "./routes/weighing.routes.js";
import zootechnicsRoutes from "./routes/zootechnics.routes.js";
import paddockRoutes from "./routes/paddock.routes.js";
import alertRoutes from "./routes/alert.routes.js";
import animalRoutes from "./routes/animal.routes.js";
import reportRoutes from "./routes/report.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import agricultureRoutes from "./routes/agriculture.routes.js";
import { herdRouter, eventRouter, attachmentRouter } from "./routes/event.routes.js";
import { visitRouter, taskRouter } from "./routes/visit.routes.js";
import summaryRoutes from "./routes/summary.routes.js";
import { feedingRouter, productionRouter } from "./routes/feeding.routes.js";
import { mapRouter, grazingRouter } from "./routes/map.routes.js";
import { forageRouter, projectionRouter } from "./routes/forage.routes.js";
import teamRoutes from "./routes/team.routes.js";
import financeRoutes from "./routes/finance.routes.js";
import platformRoutes from "./routes/platform.routes.js";
import { requireAuth, requirePlatformAdmin } from "./middlewares/auth.middleware.js";
import { errorHandler } from "./middlewares/error.middleware.js";

const app = express();

// CORS_ORIGINS: lista separada por comas (p. ej. https://agro.vercel.app).
// Sin definir, se aceptan todos los orígenes (solo desarrollo).
const allowedOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors(
    allowedOrigins.length
      ? { origin: allowedOrigins, exposedHeaders: ["Content-Disposition"] }
      : { exposedHeaders: ["Content-Disposition"] },
  ),
);
// Las importaciones de formas (KML) pueden traer muchos vértices
app.use("/api/paddocks/import", express.json({ limit: "8mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// Públicas
app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "online", timestamp: new Date().toISOString() });
});
app.use("/api/auth", authRoutes);

// Pesajes: batch-sync autentica dispositivos; el resto, usuarios (ver el router)
app.use("/api/weighings", weighingRoutes);

// Requieren sesión de usuario
app.use("/api/zootechnics", requireAuth, zootechnicsRoutes);
app.use("/api/paddocks", requireAuth, paddockRoutes);
app.use("/api/alerts", requireAuth, alertRoutes);
app.use("/api/animals", requireAuth, animalRoutes);
app.use("/api/reports", requireAuth, reportRoutes);
app.use("/api/admin", requireAuth, adminRoutes);
app.use("/api/agriculture", requireAuth, agricultureRoutes);
app.use("/api/herd", requireAuth, herdRouter);
app.use("/api/events", requireAuth, eventRouter);
app.use("/api/attachments", requireAuth, attachmentRouter);
app.use("/api/visits", requireAuth, visitRouter);
app.use("/api/tasks", requireAuth, taskRouter);
app.use("/api/summary", requireAuth, summaryRoutes);
app.use("/api/feeding", requireAuth, feedingRouter);
app.use("/api/production", requireAuth, productionRouter);
app.use("/api/map", requireAuth, mapRouter);
app.use("/api/grazing", requireAuth, grazingRouter);
app.use("/api/forage", requireAuth, forageRouter);
app.use("/api/projection", requireAuth, projectionRouter);
app.use("/api/team", requireAuth, teamRoutes);
app.use("/api/finance", requireAuth, financeRoutes);
app.use("/api/platform", requireAuth, requirePlatformAdmin, platformRoutes);

app.use(errorHandler);

export default app;
