/**
 * Seguimiento productivo por lote (recría, engorde y feedlot).
 *
 * Pesada de lote: cabezas pesadas y peso promedio. Entre la primera y la
 * última pesada válidas se calculan:
 *   GDPV (kg/día)        = (peso prom. final − inicial) / días
 *   kg producidos        = ganancia por cabeza × cabezas actuales del lote
 *   consumo de MS        = kg repartidos al lote en ese intervalo × % MS de cada carga
 *   conversión           = kg MS / kg producidos
 *   costo por kg producido = costo del alimento repartido / kg producidos
 * Consumo diario (últimos 7 días): kg MS / (cabezas × 7) y como % del peso vivo.
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { assessWeighingPlausibility } from "./zootechnics.service.js";
import { insertEventRow } from "./event.service.js";
import herdRepository from "../repositories/herd.repository.js";

const fail = (message, status = 422) => new DomainError(message, status);
const DAY = 86400000;
const round = (n, d = 2) => (n === null || n === undefined || !Number.isFinite(n) ? null : Number(n.toFixed(d)));

export async function createGroupWeighing(data, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[group]] = await conn.query("SELECT id, farm_id, name, paddock_id, is_active FROM herd_groups WHERE id = ? FOR UPDATE", [
      data.groupId,
    ]);
    if (!group) throw fail("Lote no encontrado", 404);
    if (!group.is_active) throw fail(`El lote "${group.name}" está inactivo`);

    const [[previous]] = await conn.query(
      `SELECT avg_weight_kg, weighed_at FROM group_weighings
       WHERE group_id = ? AND is_voided = 0 AND weighed_at < ? ORDER BY weighed_at DESC LIMIT 1`,
      [data.groupId, new Date(data.weighedAt)],
    );
    const days = previous
      ? Math.max(1, Math.round((new Date(data.weighedAt) - new Date(previous.weighed_at)) / DAY))
      : null;
    const issue = assessWeighingPlausibility({
      weight: data.avgWeightKg,
      previousWeight: previous ? Number(previous.avg_weight_kg) : null,
      daysElapsed: days,
    });
    if (issue && !data.confirmImplausible) {
      const error = fail(`${issue}. Si el dato es correcto, confirmalo para registrarlo igual.`);
      error.code = "IMPLAUSIBLE_WEIGHING";
      throw error;
    }

    const [r] = await conn.query(
      `INSERT INTO group_weighings (group_id, weighed_at, heads_weighed, avg_weight_kg, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [data.groupId, new Date(data.weighedAt), data.headsWeighed, data.avgWeightKg, data.notes ?? null, userId],
    );
    const eventId = await insertEventRow(
      conn,
      group.farm_id,
      "PESAJE",
      data.weighedAt,
      {
        group_id: group.id,
        paddock_id: group.paddock_id,
        quantity: data.headsWeighed,
        value_numeric: data.avgWeightKg,
        value_unit: "kg",
        description: `Pesada del lote ${group.name}: ${data.headsWeighed} cab., promedio ${data.avgWeightKg} kg`,
        details: { groupWeighingId: r.insertId, ...(issue ? { confirmedWarning: issue } : {}) },
      },
      { userId, source: "SISTEMA" },
    );
    await conn.query("UPDATE group_weighings SET event_id = ? WHERE id = ?", [eventId, r.insertId]);
    await conn.commit();
    return { id: r.insertId, acceptedWithWarning: issue };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function voidGroupWeighing(weighingId, reason, userId) {
  const [[w]] = await pool.query("SELECT id, is_voided, event_id FROM group_weighings WHERE id = ?", [weighingId]);
  if (!w) throw fail("Pesada no encontrada", 404);
  if (w.is_voided) throw fail("La pesada ya estaba anulada", 409);
  await pool.query("UPDATE group_weighings SET is_voided = 1, voided_reason = ? WHERE id = ?", [reason, weighingId]);
  if (w.event_id) {
    await pool.query(
      "UPDATE events SET is_voided = 1, voided_reason = ?, voided_at = UTC_TIMESTAMP(), voided_by = ? WHERE id = ?",
      [`Pesada anulada: ${reason}`, userId, w.event_id],
    );
  }
  return { id: weighingId, voided: true };
}

function sumFeed(deliveries, from = null, to = null) {
  let kg = 0;
  let msKg = 0;
  let costUsd = 0;
  let dmMissing = false;
  for (const d of deliveries) {
    const at = new Date(d.loaded_at).getTime();
    if (from !== null && at < from) continue;
    if (to !== null && at > to) continue;
    const dkg = Number(d.kg);
    kg += dkg;
    if (d.dry_matter_percent === null) dmMissing = true;
    else msKg += (dkg * Number(d.dry_matter_percent)) / 100;
    costUsd += dkg * Number(d.cost_per_kg_usd ?? 0);
  }
  return { kg, msKg: dmMissing ? null : msKg, costUsd, dmMissing };
}

/** Indicadores productivos de un lote a partir de sus pesadas y su alimento. */
export const FEED_START_TOLERANCE_DAYS = 7;

export function computeGroupMetrics({ heads, weighings, deliveries, now = Date.now() }) {
  const valid = weighings.filter((w) => !w.is_voided);
  const first = valid[0] ?? null;
  const last = valid[valid.length - 1] ?? null;
  const days = first && last && last !== first ? (new Date(last.weighed_at) - new Date(first.weighed_at)) / DAY : null;
  const gainPerHead = days ? Number(last.avg_weight_kg) - Number(first.avg_weight_kg) : null;
  const gdpvKg = days ? gainPerHead / days : null;
  const kgProduced = gainPerHead !== null ? gainPerHead * heads : null;

  // Conversión y costo: solo en la ventana entre pesadas en la que el lote ya comía ración.
  // Si se pesó antes de empezar a registrar alimento (p. ej. venía de pastoreo), esa ganancia
  // no se puede atribuir a la ración: la ventana arranca en la primera pesada hecha como mucho
  // FEED_START_TOLERANCE_DAYS antes de la primera carga repartida (hay quien registra el mixer
  // cada varios días en vez de a diario).
  const firstDelivery = deliveries.length ? Math.min(...deliveries.map((d) => new Date(d.loaded_at).getTime())) : null;
  const feedStart = firstDelivery !== null ? valid.find((w) => new Date(w.weighed_at).getTime() >= firstDelivery - FEED_START_TOLERANCE_DAYS * DAY) : null;
  const feedDays = feedStart && feedStart !== last ? (new Date(last.weighed_at) - new Date(feedStart.weighed_at)) / DAY : null;
  const feedKgProduced = feedDays ? (Number(last.avg_weight_kg) - Number(feedStart.avg_weight_kg)) * heads : null;
  const window = feedDays
    ? sumFeed(deliveries, new Date(feedStart.weighed_at).getTime(), new Date(last.weighed_at).getTime())
    : null;
  const conversion = window && window.msKg !== null && feedKgProduced > 0 ? window.msKg / feedKgProduced : null;
  const costPerKgProduced = window && feedKgProduced > 0 && window.costUsd > 0 ? window.costUsd / feedKgProduced : null;

  // Consumo de los últimos 7 días
  const last7 = sumFeed(deliveries, now - 7 * DAY, now);
  const msPerHeadDay = heads > 0 && last7.msKg !== null && last7.kg > 0 ? last7.msKg / (heads * 7) : null;
  const asFedPerHeadDay = heads > 0 && last7.kg > 0 ? last7.kg / (heads * 7) : null;
  const costPerHeadDay = heads > 0 && last7.kg > 0 ? last7.costUsd / (heads * 7) : null;

  return {
    heads,
    firstWeighing: first ? { date: first.weighed_at, avgKg: Number(first.avg_weight_kg) } : null,
    lastWeighing: last ? { date: last.weighed_at, avgKg: Number(last.avg_weight_kg), heads: last.heads_weighed } : null,
    daysBetweenWeighings: round(days, 0),
    gainPerHeadKg: round(gainPerHead, 1),
    gdpvKg: round(gdpvKg, 3),
    kgProduced: round(kgProduced, 0),
    feedWindow: window && {
      from: feedStart.weighed_at,
      to: last.weighed_at,
      days: round(feedDays, 0),
      kgProduced: round(feedKgProduced, 0), asFedKg: round(window.kg, 0), msKg: round(window.msKg, 0), costUsd: round(window.costUsd, 2), dmMissing: window.dmMissing },
    conversion: round(conversion, 2),
    costPerKgProducedUsd: round(costPerKgProduced, 2),
    last7Days: {
      asFedKg: round(last7.kg, 0),
      msKg: round(last7.msKg, 0),
      msPerHeadDayKg: round(msPerHeadDay, 2),
      asFedPerHeadDayKg: round(asFedPerHeadDay, 2),
      msPercentOfLiveWeight: msPerHeadDay && last ? round((msPerHeadDay / Number(last.avg_weight_kg)) * 100, 2) : null,
      costPerHeadDayUsd: round(costPerHeadDay, 2),
      dmMissing: last7.dmMissing,
    },
    daysOnFeed: firstDelivery ? Math.floor((now - firstDelivery) / DAY) : null,
  };
}

async function loadGroupData(groupIds) {
  const [weighings] = await pool.query(
    `SELECT w.id, w.group_id, w.weighed_at, w.heads_weighed, w.avg_weight_kg, w.notes, w.is_voided, w.voided_reason,
            u.full_name AS created_by_name
     FROM group_weighings w LEFT JOIN users u ON u.id = w.created_by
     WHERE w.group_id IN (?) ORDER BY w.weighed_at, w.id`,
    [groupIds],
  );
  const [deliveries] = await pool.query(
    `SELECT fd.group_id, fd.kg, fl.id AS feed_load_id, fl.loaded_at, fl.dry_matter_percent, fl.cost_per_kg_usd,
            d.name AS diet_name
     FROM feed_load_deliveries fd
     JOIN feed_loads fl ON fl.id = fd.feed_load_id AND fl.is_voided = 0
     JOIN diets d ON d.id = fl.diet_id
     WHERE fd.group_id IN (?) ORDER BY fl.loaded_at`,
    [groupIds],
  );
  return { weighings, deliveries };
}

/** Lotes de recría, engorde y feedlot (y cualquier lote con pesadas o alimento). */
export async function listProductionGroups(farmId) {
  const groups = await herdRepository.getGroupsByFarm(farmId);
  if (groups.length === 0) return [];
  const ids = groups.map((g) => g.id);
  const [stock, data] = await Promise.all([herdRepository.getStockByGroups(ids), loadGroupData(ids)]);

  return groups
    .map((g) => {
      const heads = stock.filter((s) => s.group_id === g.id).reduce((acc, s) => acc + Number(s.heads), 0);
      const weighings = data.weighings.filter((w) => w.group_id === g.id);
      const deliveries = data.deliveries.filter((d) => d.group_id === g.id);
      return { group: g, weighings, deliveries, metrics: computeGroupMetrics({ heads, weighings, deliveries }) };
    })
    .filter(
      (x) =>
        ["RECRIA", "ENGORDE", "FEEDLOT"].includes(x.group.purpose) ||
        x.weighings.length > 0 ||
        x.deliveries.length > 0,
    )
    .map(({ group, metrics }) => ({ ...group, metrics }));
}

export async function getProductionGroup(groupId) {
  const group = await herdRepository.getGroup(groupId);
  const stock = await herdRepository.getStockByGroups([groupId]);
  const heads = stock.reduce((acc, s) => acc + Number(s.heads), 0);
  const { weighings, deliveries } = await loadGroupData([groupId]);
  return {
    ...group,
    stock: stock.map((s) => ({ categoryName: s.category_name, heads: Number(s.heads) })),
    metrics: computeGroupMetrics({ heads, weighings, deliveries }),
    weighings,
    deliveries: deliveries.slice(-60).reverse(),
  };
}
