import { Router } from "express";
import pool from "../config/db.js";
import weighingRepository from "../repositories/weighing.repository.js";
import { recordWeighing } from "../services/weighing.service.js";
import { validateBody } from "../middlewares/validator.middleware.js";
import { createManualAnimalSchema } from "../schemas/animal.schema.js";
import { sendSuccess } from "../middlewares/response.middleware.js";
import { assertFarmAccess } from "../services/access.service.js";
import { WRITE } from "../config/auth.js";
import { DomainError } from "../middlewares/error.middleware.js";
import herdRepository from "../repositories/herd.repository.js";
import { insertEventRow } from "../services/event.service.js";

const router = Router();

router.get("/categories", async (req, res, next) => {
  try {
    const categories = await herdRepository.getCategories();
    return sendSuccess(res, categories, "Categorías obtenidas con éxito");
  } catch (error) {
    next(error);
  }
});

// Alta manual de un animal con su peso inicial
router.post("/", validateBody(createManualAnimalSchema), async (req, res, next) => {
  const data = req.body;
  let connection;
  try {
    await assertFarmAccess(req, data.farmId, WRITE);
    connection = await pool.getConnection();
    await connection.beginTransaction();

    if (data.paddockId) {
      const [p] = await connection.query("SELECT farm_id FROM paddocks WHERE id = ?", [
        data.paddockId,
      ]);
      if (!p[0] || p[0].farm_id !== data.farmId) {
        throw new DomainError("El potrero no pertenece a este establecimiento", 422);
      }
    }

    const animalId = await weighingRepository.createAnimal(
      { ...data, visualTag: data.visualTag || null },
      connection,
    );

    await insertEventRow(
      connection,
      data.farmId,
      "INGRESO",
      new Date().toISOString(),
      {
        animal_id: animalId,
        category_id: data.categoryId,
        to_paddock_id: data.paddockId ?? null,
        quantity: 1,
        description: `Alta del animal ${data.rfidTag}`,
      },
      { userId: req.user.id },
    );

    await recordWeighing(connection, {
      animal: { id: animalId, target_sale_weight: data.targetSaleWeight, target_gdpv: data.targetGdpv },
      weight: data.initialWeight,
      weighedAt: new Date().toISOString(),
      deviceId: "MANUAL_ENTRY",
      clientTransactionId: `TX-MANUAL-${Date.now()}-${data.rfidTag}`,
      userId: req.user.id,
    });

    await connection.commit();
    return sendSuccess(res, { id: animalId, ...data }, "Animal registrado con éxito", 201);
  } catch (error) {
    if (connection) await connection.rollback();
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

export default router;
