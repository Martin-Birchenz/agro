/**
 * Servicio único de pesajes. Balanza (lotes del dispositivo), carga manual y
 * alta de animales pasan por recordWeighing, así todos los canales calculan
 * GDPV igual, aplican el mismo control de plausibilidad y mantienen
 * consistente la serie histórica.
 */
import pool from "../config/db.js";
import weighingRepository from "../repositories/weighing.repository.js";
import {
  calculateGdpvMetrics,
  assessWeighingPlausibility,
} from "./zootechnics.service.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { insertEventRow } from "./event.service.js";

const EMPTY_METRICS = {
  daysElapsed: null,
  weightGain: null,
  gdpvReal: null,
  gdpvGap: null,
  daysToTargetReal: null,
  daysToTargetObjective: null,
};

function metricsFrom(previous, weight, weighedAt, animal) {
  if (!previous) return { ...EMPTY_METRICS };
  return calculateGdpvMetrics({
    initialWeight: Number(previous.weight),
    finalWeight: Number(weight),
    initialDate: previous.weighed_at,
    finalDate: weighedAt,
    targetSaleWeight: Number(animal.target_sale_weight),
    targetGdpvKgDay: Number(animal.target_gdpv),
  });
}

/**
 * Recalcula las métricas del primer pesaje válido posterior a `weighedAt`:
 * su pesaje anterior cambió (se insertó o se anuló uno en el medio).
 */
async function recomputeNext(connection, animal, weighedAt) {
  const next = await weighingRepository.getNextValidWeighing(animal.id, weighedAt, connection);
  if (!next) return;
  const previous = await weighingRepository.getPreviousValidWeighing(
    animal.id,
    next.weighed_at,
    connection,
  );
  await weighingRepository.updateWeighingMetrics(
    next.id,
    metricsFrom(previous, next.weight, next.weighed_at, animal),
    connection,
  );
}

/**
 * @param {object} connection  conexión con transacción abierta
 * @param {object} params
 * @param {object} params.animal  { id, target_sale_weight, target_gdpv }
 * @param {'reject'|'void'|'accept'} params.onImplausible
 *   reject: lanza 422 (carga manual, el usuario puede confirmar)
 *   void:   lo guarda anulado con el motivo (balanza: no se pierde la lectura)
 *   accept: lo guarda válido (el usuario confirmó)
 */
export async function recordWeighing(
  connection,
  {
    animal,
    weight,
    weighedAt,
    deviceId,
    clientTransactionId,
    userId = null,
    onImplausible = "reject",
  },
) {
  const repeated = await weighingRepository.findSameReading(
    animal.id,
    weighedAt,
    weight,
    connection,
  );
  if (repeated) return { status: "duplicate", id: repeated.id };

  const previous = await weighingRepository.getPreviousValidWeighing(
    animal.id,
    weighedAt,
    connection,
  );
  const metrics = metricsFrom(previous, weight, weighedAt, animal);
  const issue = assessWeighingPlausibility({
    weight: Number(weight),
    previousWeight: previous ? Number(previous.weight) : null,
    daysElapsed: metrics.daysElapsed,
  });

  if (issue && onImplausible === "reject") {
    const error = new DomainError(
      `${issue}. Verificá la caravana y el peso; si el dato es correcto, confirmalo para registrarlo igual.`,
      422,
    );
    error.code = "IMPLAUSIBLE_WEIGHING";
    throw error;
  }
  const voidedReason = issue && onImplausible === "void" ? issue : null;

  const id = await weighingRepository.insertWeighing(
    {
      clientTransactionId,
      animalId: animal.id,
      weight,
      weighedAt,
      deviceId,
      ...(voidedReason ? EMPTY_METRICS : metrics),
      voidedReason,
      createdBy: userId,
    },
    connection,
  );

  if (!voidedReason) await recomputeNext(connection, animal, weighedAt);

  return {
    status: voidedReason ? "voided" : "recorded",
    id,
    previous,
    metrics: voidedReason ? EMPTY_METRICS : metrics,
    issue,
  };
}

class WeighingService {
  /** Sincronización de lote desde un dispositivo autenticado. */
  async processBatchSync({ weighings }, device) {
    const connection = await pool.getConnection();
    const summary = {
      totalReceived: weighings.length,
      processed: 0,
      skippedDuplicates: 0,
      flaggedImplausible: 0,
      rejected: [],
      records: [],
    };

    try {
      await connection.beginTransaction();
      const defaultCategoryId = await weighingRepository.getDefaultCategoryId(connection);

      const sorted = [...weighings].sort(
        (a, b) => new Date(a.weighedAt).getTime() - new Date(b.weighedAt).getTime(),
      );

      for (const item of sorted) {
        if (await weighingRepository.isTransactionProcessed(item.clientTransactionId, connection)) {
          summary.skippedDuplicates += 1;
          continue;
        }

        let animal = await weighingRepository.findAnimalByRfid(item.rfidTag, connection);
        if (animal && animal.farm_id !== device.farmId) {
          summary.rejected.push({
            clientTransactionId: item.clientTransactionId,
            rfidTag: item.rfidTag,
            reason: "La caravana pertenece a otro establecimiento",
          });
          continue;
        }
        if (!animal) {
          // Caravana desconocida: se da de alta y queda marcada para revisión
          const id = await weighingRepository.createAnimal(
            {
              farmId: device.farmId,
              rfidTag: item.rfidTag,
              categoryId: defaultCategoryId,
              needsReview: true,
            },
            connection,
          );
          animal = { id, target_sale_weight: 340, target_gdpv: 0.85 };
        }

        const result = await recordWeighing(connection, {
          animal,
          weight: item.weight,
          weighedAt: item.weighedAt,
          deviceId: device.code,
          clientTransactionId: item.clientTransactionId,
          onImplausible: "void",
        });

        if (result.status === "duplicate") {
          summary.skippedDuplicates += 1;
          continue;
        }
        if (result.status === "voided") summary.flaggedImplausible += 1;
        summary.processed += 1;
        summary.records.push({
          id: result.id,
          rfidTag: item.rfidTag,
          weight: item.weight,
          status: result.status,
          issue: result.issue,
          gdpvReal: result.metrics.gdpvReal,
          daysToTargetReal: result.metrics.daysToTargetReal,
        });
      }

      if (summary.processed > 0) {
        await insertEventRow(
          connection,
          device.farmId,
          "PESAJE",
          new Date().toISOString(),
          {
            quantity: summary.processed,
            description: `Sincronización de balanza ${device.code}: ${summary.processed} pesaje(s)`,
            details: {
              deviceCode: device.code,
              flaggedImplausible: summary.flaggedImplausible,
              weighingIds: summary.records.map((r) => r.id),
            },
          },
          { source: "BALANZA" },
        );
      }

      await connection.commit();
      return summary;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  /** Pesaje manual desde la web. El animal debe existir. */
  async processManualWeighing({ rfidTag, weightKg, weighedAt, confirmImplausible }, userId) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const animal = await weighingRepository.findAnimalByRfid(rfidTag, connection);
      if (!animal) {
        throw new DomainError(
          `No existe un animal con caravana ${rfidTag}. Registralo primero desde "Registrar animal".`,
          404,
        );
      }

      const result = await recordWeighing(connection, {
        animal,
        weight: weightKg,
        weighedAt,
        deviceId: "MANUAL_WEB",
        clientTransactionId: `MANUAL-${Date.now()}-${rfidTag}`,
        userId,
        onImplausible: confirmImplausible ? "accept" : "reject",
      });
      if (result.status === "duplicate") {
        throw new DomainError("Ese pesaje ya está registrado (misma caravana, fecha y peso)", 409);
      }
      await insertEventRow(
        connection,
        animal.farm_id,
        "PESAJE",
        weighedAt,
        {
          animal_id: animal.id,
          paddock_id: animal.paddock_id ?? null,
          quantity: 1,
          value_numeric: weightKg,
          value_unit: "kg",
          details: { weighingId: result.id, ...(result.issue ? { confirmedWarning: result.issue } : {}) },
        },
        { userId },
      );

      await connection.commit();
      const m = result.metrics;
      return {
        weighingId: result.id,
        rfidTag,
        currentWeightKg: weightKg,
        previousWeightKg: result.previous ? Number(result.previous.weight) : null,
        daysElapsed: m.daysElapsed,
        weightGainKg: m.weightGain,
        gdpvRealGramsDay: m.gdpvReal,
        gdpvRealKgDay: m.gdpvReal !== null ? Number((m.gdpvReal / 1000).toFixed(3)) : null,
        targetWeightKg: Number(animal.target_sale_weight),
        daysToTarget: m.daysToTargetReal,
        weighedAt,
        acceptedWithWarning: result.issue ?? null,
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  /** Anula un pesaje (no se borra) y recalcula el siguiente de la serie. */
  async voidWeighing(weighingId, reason, userId) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const w = await weighingRepository.getWeighingById(weighingId, connection);
      if (!w) throw new DomainError("Pesaje no encontrado", 404);
      if (w.is_voided) throw new DomainError("El pesaje ya estaba anulado", 409);

      await weighingRepository.voidWeighing(weighingId, reason, userId, connection);
      await recomputeNext(
        connection,
        { id: w.animal_id, target_sale_weight: w.target_sale_weight, target_gdpv: w.target_gdpv },
        w.weighed_at,
      );
      await connection.commit();
      return { weighingId, voided: true, reason };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async getAnimalFiche(rfidTag) {
    const data = await weighingRepository.getAnimalHistory(rfidTag);
    if (!data) return null;

    const { animal, history, movements } = data;
    const valid = history.filter((w) => !w.is_voided);
    const latest = valid.length > 0 ? valid[valid.length - 1] : null;

    return {
      trazabilidad: {
        animalId: animal.id,
        rfidTag: animal.rfid_tag,
        visualTag: animal.visual_tag,
        categoria: animal.category_name,
        sexo: animal.sex,
        equivalenciaVaca: animal.ev_coefficient,
        potrero: animal.paddock_name,
        requiereRevision: Boolean(animal.needs_review),
      },
      objetivos: {
        pesoVentaObjetivoKg: Number(animal.target_sale_weight),
        gdpvObjetivoKgDia: Number(animal.target_gdpv),
      },
      estadoActual: latest
        ? {
            ultimoPesoKg: Number(latest.weight),
            ultimaFecha: latest.weighed_at,
            gdpvActualGramosDia: latest.gdpv_real !== null ? Number(latest.gdpv_real) : null,
            diasRestantesFaena:
              latest.days_to_target_real !== null ? Number(latest.days_to_target_real) : null,
          }
        : null,
      pesajesHistoricos: history,
      movimientos: movements,
    };
  }
}

export default new WeighingService();
