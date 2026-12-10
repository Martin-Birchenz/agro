import paddockRepository from "../repositories/paddock.repository.js";
import {
  calculateNutritionalRequirements,
  calculateStockingRate,
  calculateGrazingStrip,
} from "./zootechnics.service.js";
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";

class PaddockService {
  async getPaddockMetrics(paddockId) {
    const data = await paddockRepository.getPaddockWithHerd(paddockId);
    if (!data) return null;

    const { paddock, herd } = data;
    const headCount = herd.length;
    const superficieHa = Number(paddock.surface_ha);
    const biomasaDisponibleKgHa = Number(paddock.available_forage_kg_ha);
    const eficienciaAprovechamiento = Number(
      paddock.grazing_efficiency_percent,
    );

    if (headCount === 0) {
      return {
        potrero: {
          id: paddock.id,
          nombre: paddock.name,
          superficieHa,
          biomasaDisponibleKgHa,
          eficienciaAprovechamiento,
        },
        rodeo: {
          totalCabezas: 0,
          pesoPromedioKg: 0,
          evTotal: 0,
          cargaActualEvHa: 0,
        },
        hacienda: [],
        mensaje:
          "No hay animales activos asignados a este potrero actualmente.",
      };
    }

    // 1. Consolidación de peso y EV total del lote.
    // El peso promedio se calcula sobre los animales con pesaje válido;
    // la EV y la cantidad de cabezas incluyen a toda la hacienda presente.
    let totalWeight = 0;
    let weighedCount = 0;
    let totalEv = 0;

    for (const animal of herd) {
      totalEv += Number(animal.ev_coefficient);
      if (animal.latest_weight !== null) {
        totalWeight += Number(animal.latest_weight);
        weighedCount += 1;
      }
    }

    const avgWeight = weighedCount > 0 ? totalWeight / weighedCount : 0;

    // 2. Módulos 11 y 03: Presión de Carga
    const stocking = calculateStockingRate({
      headCount,
      evCoefficient: totalEv / headCount,
      surfaceHa: superficieHa,
    });

    // 3. Módulo 01: Demanda Nutricional y Reserva
    const nutrition = calculateNutritionalRequirements({
      weight: avgWeight || 0,
      cmsPercent: 2.5,
      categoryFactor: 1.0,
      headCount,
    });

    // 4. Módulo 04: Dimensionamiento de Parcela Diaria
    const grazing = calculateGrazingStrip({
      availableForageKgHa: biomasaDisponibleKgHa,
      grazingEfficiencyPercent: eficienciaAprovechamiento,
      totalEv,
      evIntakeKgDay: 10.0,
      occupationDays: 1,
      headCount,
    });

    return {
      potrero: {
        id: paddock.id,
        nombre: paddock.name,
        superficieHa,
        biomasaDisponibleKgHa,
        eficienciaAprovechamiento,
      },
      rodeo: {
        totalCabezas: headCount,
        cabezasPesadas: weighedCount,
        pesoPromedioKg: Number(avgWeight.toFixed(2)),
        evTotal: stocking.totalEv,
        cargaActualEvHa: stocking.stockingRateEvHa,
      },
      hacienda: herd.map((a) => ({
        animalId: a.animal_id,
        rfidTag: a.rfid_tag,
        categoria: a.category_name,
        ultimoPesoKg: a.latest_weight !== null ? Number(a.latest_weight) : null,
      })),
      demandaAlimenticia: {
        cmsLoteKgDia: nutrition.batchCmsTotalKgDay,
        reserva90DiasTnMs: nutrition.reserve90DaysTons,
      },
      pastoreoRotativo: {
        superficieFranjaDiariaHa: grazing.stripSurfaceHa,
        superficieFranjaDiariaM2: grazing.stripSurfaceM2,
        asignacionPorCabezaKgDia: grazing.allowancePerHeadKgDay,
      },
    };
  }
  /**
   * Traslada un animal a otro potrero del mismo establecimiento y deja
   * asentado el movimiento (origen, destino, fecha y usuario).
   */
  async moveAnimalToPaddock(animalId, newPaddockId, { movedAt, notes, userId } = {}) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [animals] = await connection.query(
        "SELECT id, farm_id, paddock_id, rfid_tag FROM animals WHERE id = ? FOR UPDATE",
        [animalId],
      );
      const animal = animals[0];
      if (!animal) throw new DomainError("Animal no encontrado", 404);

      const [paddocks] = await connection.query(
        "SELECT id, farm_id, name FROM paddocks WHERE id = ?",
        [newPaddockId],
      );
      const target = paddocks[0];
      if (!target || target.farm_id !== animal.farm_id) {
        throw new DomainError("El potrero de destino no pertenece al establecimiento del animal", 422);
      }
      if (animal.paddock_id === newPaddockId) {
        throw new DomainError(`El animal ya está en ${target.name}`, 409);
      }

      await connection.query("UPDATE animals SET paddock_id = ? WHERE id = ?", [
        newPaddockId,
        animalId,
      ]);
      await connection.query(
        `INSERT INTO animal_movements (animal_id, farm_id, from_paddock_id, to_paddock_id, moved_at, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          animalId,
          animal.farm_id,
          animal.paddock_id,
          newPaddockId,
          movedAt ? new Date(movedAt) : new Date(),
          notes || null,
          userId || null,
        ],
      );
      await connection.commit();
      return {
        animalId,
        rfidTag: animal.rfid_tag,
        fromPaddockId: animal.paddock_id,
        newPaddockId,
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}

export default new PaddockService();
