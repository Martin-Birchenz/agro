import { Router } from "express";
import { validate } from "../middlewares/validate.middleware.js";
import { batchWeighingSchema } from "../schemas/weighing.schema.js";
import { requireAuth, requireDevice } from "../middlewares/auth.middleware.js";
import weighingController from "../controllers/weighing.controller.js";

const router = Router();

// Dispositivos de campo: autenticados con X-Device-Key, no con sesión de usuario
router.post(
  "/batch-sync",
  validate(batchWeighingSchema),
  requireDevice,
  (req, res, next) => weighingController.syncBatch(req, res, next),
);

// Usuarios
router.get("/fiche/:rfidTag", requireAuth, (req, res, next) =>
  weighingController.getByRfid(req, res, next),
);
router.post("/manual", requireAuth, (req, res, next) =>
  weighingController.createManual(req, res, next),
);
router.post("/:id/void", requireAuth, (req, res, next) =>
  weighingController.voidWeighing(req, res, next),
);

export default router;
