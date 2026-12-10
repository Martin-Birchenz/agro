import paddockRepository from "../repositories/paddock.repository.js";
import {
  calculateNutritionalRequirements,
  calculateStockingRate,
  calculateGrazingStrip,
} from "./zootechnics.service.js";
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { createEvent } from "./event.service.js";
import herdRepository from "../repositories/herd.repository.js";

class PaddockService {
  async getPaddockMetrics(paddockId) {
    const data = await paddockRepository.getPaddockWithHerd(paddockId);
    if (!data) return null;

    const { paddock, herd } = data;
    // Lotes ubicados en el potrero: suman cabezas y EV a la carga
    const groups = await herdRepository.getGroupsInPaddock(paddockId);
    const groupHeads = groups.reduce((acc, g) => acc + g.heads, 0);
    const groupEv = groups.reduce((acc, g) => acc + g.total_ev, 0);
    const lotes = groups.map((g) => ({
      groupId: g.group_id,
      nombre: g.name,
      cabezas: g.heads,
      ev: Number(g.total_ev.toFixed(2)),
    }));
    const headCount = herd.length + groupHeads;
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
        lotes,
        mensaje:
          "No hay animales activos asignados a este potrero actualmente.",
      };
    }

    // 1. Consolidación de peso y EV total del lote.
    // El peso promedio se calcula sobre los animales con pesaje válido;
    // la EV y la cantidad de cabezas incluyen a toda la hacienda presente.
    let totalWeight = 0;
    let weighedCount = 0;
    let totalEv = groupEv;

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

    // 3. Módulo 01: Demanda Nutricional y Reserva.
    // Hacienda caravaneada: por peso vivo (2,5 % PV). Lotes (sin peso
    // individual): por equivalente vaca, 10 kg MS/EV/día como la franja.
    const individual = calculateNutritionalRequirements({
      weight: avgWeight || 0,
      cmsPercent: 2.5,
      categoryFactor: 1.0,
      headCount: herd.length,
    });
    const groupCmsKgDay = groupEv * 10.0;
    const batchCmsTotalKgDay = Number((individual.batchCmsTotalKgDay + groupCmsKgDay).toFixed(2));
    const nutrition = {
      batchCmsTotalKgDay,
      reserve90DaysTons: Number(((batchCmsTotalKgDay * 90) / 1000).toFixed(2)),
    };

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
      lotes,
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
   * Traslada un animal a otro potrero del mismo establecimiento. Queda
   * registrado en la bitácora como evento CAMBIO_POTRERO.
   */
  async moveAnimalToPaddock(animalId, newPaddockId, { movedAt, notes, userId } = {}) {
    const [rows] = await pool.query("SELECT farm_id, rfid_tag, paddock_id FROM animals WHERE id = ?", [
      animalId,
    ]);
    const animal = rows[0];
    if (!animal) throw new DomainError("Animal no encontrado", 404);

    await createEvent(
      {
        farmId: animal.farm_id,
        eventType: "CAMBIO_POTRERO",
        occurredAt: movedAt ?? new Date().toISOString(),
        animalId,
        toPaddockId: newPaddockId,
        description: notes || null,
      },
      { userId },
    );
    return { animalId, rfidTag: animal.rfid_tag, fromPaddockId: animal.paddock_id, newPaddockId };
  }
}

export default new PaddockService();
