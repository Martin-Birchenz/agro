import { Router } from "express";
import paddockController from "../controllers/paddock.controller.js";

const router = Router();

router.get("/", (req, res, next) => paddockController.getAll(req, res, next));
router.post("/", (req, res, next) => paddockController.create(req, res, next));
router.post("/import", (req, res, next) => paddockController.importShapes(req, res, next));
router.put("/:paddockId", (req, res, next) => paddockController.update(req, res, next));
router.get("/:paddockId/metrics", (req, res, next) =>
  paddockController.getMetrics(req, res, next),
);
router.get("/:paddockId/movements", (req, res, next) =>
  paddockController.getMovements(req, res, next),
);
router.put("/animals/:animalId/move", (req, res, next) =>
  paddockController.moveAnimal(req, res, next),
);

export default router;
