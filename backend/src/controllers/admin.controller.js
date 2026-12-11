import {
  createFarmSchema,
  updateFarmSchema,
  createStockItemSchema,
  adjustStockSchema,
} from "../schemas/admin.schema.js";
import * as adminService from "../services/admin.service.js";
import {
  assertFarmAccess,
  assertEntityAccess,
  listAccessibleFarms,
  roleForClient,
} from "../services/access.service.js";
import { READ, WRITE, ADMIN } from "../config/auth.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { sendSuccess } from "../middlewares/response.middleware.js";

export const listFarms = async (req, res, next) => {
  try {
    const farms = await listAccessibleFarms(req.user.memberships);
    return sendSuccess(res, farms, "Establecimientos obtenidos");
  } catch (error) {
    next(error);
  }
};

export const addFarm = async (req, res, next) => {
  try {
    const data = createFarmSchema.parse(req.body);
    const ownedClients = [
      ...new Set(
        req.user.memberships
          .filter((m) => m.role === "OWNER" && m.farm_id === null)
          .map((m) => m.client_id),
      ),
    ];
    const clientId = data.clientId ?? (ownedClients.length === 1 ? ownedClients[0] : null);

    if (!clientId) {
      throw new DomainError("Indicá el cliente (clientId) del establecimiento", 400);
    }
    if (roleForClient(req.user.memberships, clientId) !== "OWNER") {
      throw new DomainError("Solo un propietario puede crear establecimientos", 403);
    }

    const newFarm = await adminService.createFarm({ ...data, clientId });
    return sendSuccess(res, newFarm, "Establecimiento creado", 201);
  } catch (error) {
    next(error);
  }
};

export const listStock = async (req, res, next) => {
  try {
    const { farmId } = await assertFarmAccess(req, req.params.farmId, READ);
    const { category } = req.query;
    const stock = await adminService.getStockByFarm(farmId, category);
    return sendSuccess(res, stock, "Stock obtenido");
  } catch (error) {
    next(error);
  }
};

export const addStockItem = async (req, res, next) => {
  try {
    const data = createStockItemSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    const item = await adminService.createStockItem(data, req.user.id);
    return sendSuccess(res, item, "Insumo creado", 201);
  } catch (error) {
    next(error);
  }
};

export const updateStockQuantity = async (req, res, next) => {
  try {
    const stockItemId = Number(req.params.id);
    const { deltaQuantity, movementType, reason } = adjustStockSchema.parse(req.body);
    await assertEntityAccess(req, "stockItem", stockItemId, WRITE);

    const result = await adminService.adjustStockQuantity(stockItemId, deltaQuantity, {
      movementType: movementType ?? (deltaQuantity > 0 ? "INGRESO" : "CONSUMO"),
      reason,
      userId: req.user.id,
    });
    return sendSuccess(res, result, "Stock actualizado");
  } catch (error) {
    next(error);
  }
};

export const listStockMovements = async (req, res, next) => {
  try {
    const stockItemId = Number(req.params.id);
    await assertEntityAccess(req, "stockItem", stockItemId, READ);
    const rows = await adminService.getStockMovements(stockItemId);
    return sendSuccess(res, rows, "Movimientos de stock obtenidos");
  } catch (error) {
    next(error);
  }
};

export const editFarm = async (req, res, next) => {
  try {
    const data = updateFarmSchema.parse(req.body);
    const { farmId } = await assertFarmAccess(req, req.params.farmId, ADMIN);
    await adminService.updateFarm(farmId, data);
    return sendSuccess(res, { id: farmId, ...data }, "Establecimiento actualizado");
  } catch (error) {
    next(error);
  }
};
