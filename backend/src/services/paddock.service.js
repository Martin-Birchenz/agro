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
import { insertEventRow } from "./event.service.js";
import { areaHa } from "../utils/geo.js";
import { assertCurveUsable } from "./forage.service.js";

const round2 = (n) => Math.round(n * 100) / 100;

/** Superficie a guardar: la indicada o, si no, la del dibujo. */
function surfaceFrom(surfaceHa, geometry) {
  if (surfaceHa !== undefined && surfaceHa !== null) return surfaceHa;
  const ha = round2(areaHa(geometry));
  if (!(ha > 0)) throw new DomainError("El dibujo no tiene superficie: revisá la forma", 422);
  return ha;
}

class PaddockService {
  /** Valida el potrero padre de una parcela: mismo campo, activo y que no sea otra parcela. */
  async #checkParent(conn, farmId, parentId, selfId = null) {
    if (!parentId) return;
    if (parentId === selfId) throw new DomainError("Un potrero no puede contenerse a sí mismo", 422);
    const parent = await paddockRepository.getPaddock(parentId, conn);
    if (!parent || parent.farm_id !== farmId || !parent.is_active) {
      throw new DomainError("El potrero padre no existe en este establecimiento", 422);
    }
    if (parent.paddock_type === "PARCELA") {
      throw new DomainError("Una parcela no puede dividirse en otras parcelas", 422);
    }
  }

  /** Alta dentro de una transacción abierta (la usan el alta y la importación). */
  async #insertPaddock(conn, data, userId) {
    await this.#checkParent(conn, data.farmId, data.parentPaddockId);
    await assertCurveUsable(data.farmId, data.forageCurveId, conn);
    const surfaceHa = surfaceFrom(data.surfaceHa, data.geometry);
    const parentPaddockId = data.paddockType === "PARCELA" ? data.parentPaddockId : null;
    const id = await paddockRepository.createPaddock({ ...data, surfaceHa, parentPaddockId }, conn);
    await insertEventRow(
      conn,
      data.farmId,
      "NUEVO_POTRERO",
      new Date().toISOString(),
      {
        paddock_id: id,
        value_numeric: surfaceHa,
        value_unit: "ha",
        description: `Alta ${data.paddockType === "PARCELA" ? "de la parcela" : data.paddockType === "CORRAL" ? "del corral" : "del potrero"} ${data.name}`,
      },
      { userId, source: "SISTEMA" },
    );
    return { id, surfaceHa };
  }

  async createPaddock(data, userId) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await this.#insertPaddock(conn, data, userId);
      await conn.commit();
      return result;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  /**
   * Importación (KML/KMZ): cada forma crea un potrero nuevo o se asigna a uno
   * existente (actualiza su forma y su superficie). Todo o nada.
   */
  async importPaddocks(farmId, items, userId) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      let created = 0;
      let updated = 0;
      for (const [i, item] of items.entries()) {
        try {
          if (item.paddockId) {
            const current = await paddockRepository.getPaddock(item.paddockId, conn);
            if (!current || current.farm_id !== farmId || !current.is_active) throw new DomainError("el potrero elegido no existe en este campo", 422);
            await paddockRepository.updatePaddock(item.paddockId, { geometry: item.geometry, surfaceHa: surfaceFrom(undefined, item.geometry) }, conn);
            updated += 1;
          } else {
            await this.#insertPaddock(conn, { farmId, name: item.name, paddockType: item.paddockType ?? "POTRERO", geometry: item.geometry, availableForageKgHa: 3500, grazingEfficiencyPercent: 55 }, userId);
            created += 1;
          }
        } catch (error) {
          if (error instanceof DomainError) throw new DomainError(`«${item.name}» (fila ${i + 1}): ${error.message}`, error.statusCode ?? 422);
          throw error;
        }
      }
      await conn.commit();
      return { created, updated };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  async updatePaddock(paddockId, changes) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const current = await paddockRepository.getPaddock(paddockId, conn);
      const type = changes.paddockType ?? current.paddock_type;
      if (changes.forageCurveId) await assertCurveUsable(current.farm_id, changes.forageCurveId, conn);
      const update = { ...changes };

      if (type === "PARCELA") {
        const parentId = changes.parentPaddockId !== undefined ? changes.parentPaddockId : current.parent_paddock_id;
        if (!parentId) throw new DomainError("Indicá a qué potrero pertenece la parcela", 422);
        await this.#checkParent(conn, current.farm_id, parentId, paddockId);
        const [[children]] = await conn.query(
          "SELECT COUNT(*) AS n FROM paddocks WHERE parent_paddock_id = ? AND is_active = 1",
          [paddockId],
        );
        if (children.n > 0) throw new DomainError("Este potrero tiene parcelas: no puede ser una parcela", 422);
      } else if (changes.paddockType !== undefined || changes.parentPaddockId !== undefined) {
        update.parentPaddockId = null;
      }

      if (changes.geometry && changes.surfaceHa === undefined) {
        update.surfaceHa = surfaceFrom(undefined, changes.geometry);
      }

      if (changes.isActive === false && current.is_active) {
        const [[busy]] = await conn.query(
          `SELECT (SELECT COUNT(*) FROM herd_groups WHERE paddock_id = ? AND is_active = 1)
                + (SELECT COUNT(*) FROM animals WHERE paddock_id = ? AND is_active = 1) AS n,
                  (SELECT COUNT(*) FROM paddocks WHERE parent_paddock_id = ? AND is_active = 1) AS children`,
          [paddockId, paddockId, paddockId],
        );
        if (busy.n > 0) throw new DomainError("El potrero tiene hacienda: trasladala antes de darlo de baja", 422);
        if (busy.children > 0) throw new DomainError("Dá de baja primero las parcelas del potrero", 422);
      }

      await paddockRepository.updatePaddock(paddockId, update, conn);
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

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
