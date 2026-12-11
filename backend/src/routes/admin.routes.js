import { Router } from "express";
import {
  listFarms,
  addFarm,
  editFarm,
  listStock,
  addStockItem,
  updateStockQuantity,
  listStockMovements,
} from "../controllers/admin.controller.js";
import { listMembers } from "../controllers/visit.controller.js";

const router = Router();

// Establecimientos (solo los visibles para el usuario)
router.get("/farms", listFarms);
router.post("/farms", addFarm);
router.patch("/farms/:farmId", editFarm);
router.get("/farms/:farmId/members", listMembers);

// Insumos / Stock
router.get("/farms/:farmId/stock", listStock);
router.post("/stock", addStockItem);
router.patch("/stock/:id/adjust", updateStockQuantity);
router.get("/stock/:id/movements", listStockMovements);

export default router;
