import { Router } from "express";
import {
  listFarms,
  addFarm,
  listStock,
  addStockItem,
  updateStockQuantity,
  listStockMovements,
} from "../controllers/admin.controller.js";

const router = Router();

// Establecimientos (solo los visibles para el usuario)
router.get("/farms", listFarms);
router.post("/farms", addFarm);

// Insumos / Stock
router.get("/farms/:farmId/stock", listStock);
router.post("/stock", addStockItem);
router.patch("/stock/:id/adjust", updateStockQuantity);
router.get("/stock/:id/movements", listStockMovements);

export default router;
