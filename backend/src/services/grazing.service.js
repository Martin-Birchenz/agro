/**
 * Pastoreo: estadías de la hacienda en cada potrero, estado actual (ocupado,
 * en descanso, listo), calendario de ocupación y rotaciones planificadas.
 *
 * Las estadías se reconstruyen desde la bitácora (CAMBIO_POTRERO e INGRESO con
 * potrero de destino), para lotes y para hacienda caravaneada. No se guardan:
 * anular un traslado corrige el historial automáticamente.
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { createEvent } from "./event.service.js";

const DAY = 86400000;
const EV_INTAKE_KG_MS_DAY = 10; // mismo consumo por EV que la franja diaria (paddock.service)
const round = (n, d = 1) => (n === null || n === undefined || Number.isNaN(n) ? null : Number(n.toFixed(d)));
const ms = (d) => new Date(d).getTime();
const fail = (message, status = 422) => new DomainError(message, status);

// ---------------------------------------------------------------------------
// Estadías
// ---------------------------------------------------------------------------

/** Reconstruye estadías a partir de los traslados de cada lote o animal. Función pura. */
export function buildStays({ entities, moves, now = Date.now() }) {
  const byEntity = new Map();
  for (const m of moves) {
    const key = `${m.entity_kind}:${m.entity_id}`;
    if (!byEntity.has(key)) byEntity.set(key, []);
    byEntity.get(key).push(m);
  }
  const stays = [];
  for (const entity of entities) {
    const key = `${entity.kind}:${entity.id}`;
    const list = (byEntity.get(key) ?? []).sort((a, b) => ms(a.occurred_at) - ms(b.occurred_at) || a.id - b.id);
    let current = null;
    const open = (paddockId, start, eventId) => {
      current = { kind: entity.kind, entityId: entity.id, name: entity.name, paddockId, start: ms(start), eventId };
    };
    const close = (end) => {
      if (current && end >= current.start) stays.push({ ...current, end });
      current = null;
    };
    for (const m of list) {
      if (m.event_type === "CAMBIO_POTRERO") {
        if (!current && m.paddock_id) open(m.paddock_id, entity.created_at, null);
        if (current && current.paddockId === m.to_paddock_id) continue;
        close(ms(m.occurred_at));
        open(m.to_paddock_id, m.occurred_at, m.id);
      } else if (m.event_type === "INGRESO" && m.to_paddock_id && !current) {
        open(m.to_paddock_id, m.occurred_at, m.id);
      }
    }
    if (!current && list.length === 0 && entity.paddock_id && entity.is_active) {
      open(entity.paddock_id, entity.created_at, null);
    }
    if (current) {
      const stillThere = entity.is_active && entity.paddock_id === current.paddockId;
      if (stillThere) stays.push({ ...current, end: null });
      else close(Math.max(current.start, ms(entity.updated_at ?? now)));
    }
  }
  return stays;
}

/** Cabezas y EV de un lote en un instante, desde el libro de hacienda. */
function headsAt(lines, t) {
  let heads = 0;
  let ev = 0;
  for (const l of lines) {
    if (ms(l.occurred_at) > t) break;
    heads += l.delta;
    ev += l.delta * l.ev;
  }
  return { heads, ev };
}

async function loadFarmGrazing(farmId, conn = pool) {
  const [paddocks] = await conn.query(
    `SELECT id, parent_paddock_id, name, paddock_type, surface_ha, resource_type, resource_detail, forage_curve_id,
            available_forage_kg_ha, grazing_efficiency_percent, target_rest_days, is_active
     FROM paddocks WHERE farm_id = ? ORDER BY COALESCE(parent_paddock_id, id), parent_paddock_id IS NOT NULL, name`,
    [farmId],
  );
  const [groups] = await conn.query(
    // Si se cargó historia con fechas anteriores al alta del lote, el lote ya estaba desde su primer evento
    `SELECT g.id, g.name, g.paddock_id, g.is_active, g.updated_at,
            LEAST(g.created_at, COALESCE((SELECT MIN(e.occurred_at) FROM events e
                                          WHERE e.group_id = g.id AND e.is_voided = 0), g.created_at)) AS created_at
     FROM herd_groups g WHERE g.farm_id = ?`,
    [farmId],
  );
  const [animals] = await conn.query(
    `SELECT a.id, a.rfid_tag AS name, a.paddock_id, a.is_active, a.updated_at, c.ev_coefficient,
            LEAST(a.created_at, CAST(a.entry_date AS DATETIME)) AS created_at
     FROM animals a JOIN animal_categories c ON c.id = a.category_id WHERE a.farm_id = ?`,
    [farmId],
  );
  const [moves] = await conn.query(
    `SELECT id, event_type, occurred_at, paddock_id, to_paddock_id,
            CASE WHEN group_id IS NOT NULL THEN 'GROUP' ELSE 'ANIMAL' END AS entity_kind,
            COALESCE(group_id, animal_id) AS entity_id
     FROM events
     WHERE farm_id = ? AND is_voided = 0 AND (group_id IS NOT NULL OR animal_id IS NOT NULL)
       AND (event_type = 'CAMBIO_POTRERO' OR (event_type = 'INGRESO' AND to_paddock_id IS NOT NULL))`,
    [farmId],
  );
  const [ledger] = await conn.query(
    `SELECT hm.group_id, e.occurred_at, hm.quantity_delta AS delta, c.ev_coefficient AS ev
     FROM herd_movements hm
     JOIN events e ON e.id = hm.event_id AND e.is_voided = 0
     JOIN animal_categories c ON c.id = hm.category_id
     WHERE e.farm_id = ? ORDER BY e.occurred_at, e.id`,
    [farmId],
  );
  const linesByGroup = new Map();
  for (const l of ledger) {
    if (!linesByGroup.has(l.group_id)) linesByGroup.set(l.group_id, []);
    linesByGroup.get(l.group_id).push({ occurred_at: l.occurred_at, delta: Number(l.delta), ev: Number(l.ev) });
  }
  const entities = [
    ...groups.map((g) => ({ ...g, kind: "GROUP", is_active: Boolean(g.is_active) })),
    ...animals.map((a) => ({ ...a, kind: "ANIMAL", is_active: Boolean(a.is_active) })),
  ];
  const animalEv = new Map(animals.map((a) => [a.id, Number(a.ev_coefficient)]));
  return { paddocks, groups, linesByGroup, animalEv, entities, moves };
}

/** Agrega cabezas y EV (al entrar y al salir o ahora) a cada estadía. */
function enrichStays(stays, { linesByGroup, animalEv }, now) {
  return stays.map((s) => {
    const end = s.end ?? now;
    let atStart;
    let atEnd;
    if (s.kind === "GROUP") {
      const lines = linesByGroup.get(s.entityId) ?? [];
      atStart = headsAt(lines, s.start);
      // Al salir: las cabezas justo antes del traslado (una baja en el mismo instante no cuenta)
      atEnd = headsAt(lines, s.end === null ? now : end - 1);
    } else {
      const ev = animalEv.get(s.entityId) ?? 1;
      atStart = { heads: 1, ev };
      atEnd = { heads: 1, ev };
    }
    const days = (end - s.start) / DAY;
    return {
      ...s,
      days,
      headsStart: atStart.heads,
      heads: s.end === null ? atEnd.heads : atStart.heads,
      evStart: atStart.ev,
      ev: s.end === null ? atEnd.ev : atStart.ev,
      evDays: ((atStart.ev + atEnd.ev) / 2) * days,
    };
  });
}

async function farmStays(farmId, now = Date.now()) {
  const data = await loadFarmGrazing(farmId);
  const stays = enrichStays(buildStays({ entities: data.entities, moves: data.moves, now }), data, now)
    // Lotes vacíos (sin cabezas en toda la estadía) no ocupan el potrero
    .filter((s) => s.kind === "ANIMAL" || s.headsStart > 0 || s.heads > 0);
  return { ...data, stays };
}

// ---------------------------------------------------------------------------
// Estado actual
// ---------------------------------------------------------------------------

/** Estado de un potrero a partir de sus estadías (incluye las de sus parcelas). Función pura. */
export function paddockStatus(paddock, stays, now = Date.now()) {
  const current = stays.filter((s) => s.end === null);
  const surface = Number(paddock.surface_ha);
  if (current.length > 0) {
    const since = Math.min(...current.map((s) => s.start));
    const heads = current.reduce((a, s) => a + s.heads, 0);
    const ev = current.reduce((a, s) => a + s.ev, 0);
    return {
      status: "OCUPADO",
      since: new Date(since).toISOString(),
      occupiedDays: Math.floor((now - since) / DAY),
      heads,
      ev: round(ev, 1),
      evPerHa: surface > 0 ? round(ev / surface, 2) : null,
      occupants: current.map((s) => ({ kind: s.kind, id: s.entityId, name: s.name, heads: s.heads, paddockId: s.paddockId })),
      restDays: null,
      lastExit: null,
    };
  }
  const closed = stays.filter((s) => s.end !== null);
  if (closed.length === 0) {
    return { status: paddock.paddock_type === "CORRAL" ? "VACIO" : "SIN_REGISTRO", heads: 0, ev: 0, occupants: [], restDays: null, lastExit: null };
  }
  const lastExit = Math.max(...closed.map((s) => s.end));
  const restDays = Math.floor((now - lastExit) / DAY);
  const target = paddock.target_rest_days ? Number(paddock.target_rest_days) : null;
  let status = "DESCANSO";
  if (paddock.paddock_type === "CORRAL") status = "VACIO";
  else if (target !== null && restDays >= target) status = "LISTO";
  return { status, heads: 0, ev: 0, occupants: [], restDays, lastExit: new Date(lastExit).toISOString(), targetRestDays: target };
}

/** Ids del potrero y de sus parcelas. */
const familyIds = (paddock, paddocks) => [paddock.id, ...paddocks.filter((p) => p.parent_paddock_id === paddock.id).map((p) => p.id)];

function capacityDays(paddock, ev) {
  const usable = Number(paddock.available_forage_kg_ha) * (Number(paddock.grazing_efficiency_percent) / 100) * Number(paddock.surface_ha);
  if (!(ev > 0) || !(usable > 0)) return null;
  return usable / (ev * EV_INTAKE_KG_MS_DAY);
}

export async function getGrazingStatus(farmId, now = Date.now()) {
  const { paddocks, stays } = await farmStays(farmId, now);
  const yearAgo = now - 365 * DAY;
  return paddocks
    .filter((p) => p.is_active)
    .map((p) => {
      const ids = familyIds(p, paddocks);
      const own = stays.filter((s) => ids.includes(s.paddockId));
      const st = paddockStatus(p, own, now);
      const lastYear = own.filter((s) => (s.end ?? now) > yearAgo);
      const evDaysYear = lastYear.reduce((a, s) => {
        const from = Math.max(s.start, yearAgo);
        const to = s.end ?? now;
        return a + (s.days > 0 ? s.evDays * ((to - from) / (to - s.start)) : 0);
      }, 0);
      const remaining = st.status === "OCUPADO" ? capacityDays(p, st.ev) : null;
      return {
        id: p.id,
        name: p.name,
        parentPaddockId: p.parent_paddock_id,
        paddockType: p.paddock_type,
        surfaceHa: Number(p.surface_ha),
        resourceType: p.resource_type,
        resourceDetail: p.resource_detail,
        forageCurveId: p.forage_curve_id,
        availableForageKgHa: Number(p.available_forage_kg_ha),
        grazingEfficiencyPercent: Number(p.grazing_efficiency_percent),
        targetRestDays: p.target_rest_days,
        ...st,
        // Días que alcanzaría el forraje cargado con la carga actual (estimación)
        estimatedTotalDays: round(remaining, 0),
        estimatedDaysLeft: remaining === null ? null : Math.max(0, Math.round(remaining - st.occupiedDays)),
        lastYear: {
          entries: lastYear.length,
          evDaysPerHa: Number(p.surface_ha) > 0 ? round(evDaysYear / Number(p.surface_ha), 0) : null,
        },
      };
    });
}

// ---------------------------------------------------------------------------
// Calendario e historial
// ---------------------------------------------------------------------------

export async function getOccupancyCalendar(farmId, fromIso, toIso, now = Date.now()) {
  const from = ms(fromIso);
  const to = ms(toIso);
  const { paddocks, stays } = await farmStays(farmId, now);
  const rows = stays
    .filter((s) => s.start < to && (s.end ?? now) > from)
    .map((s) => ({
      paddockId: s.paddockId,
      kind: s.kind,
      entityId: s.entityId,
      name: s.name,
      start: new Date(s.start).toISOString(),
      end: s.end === null ? null : new Date(s.end).toISOString(),
      days: round(s.days, 1),
      heads: s.heads,
    }));
  return {
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    paddocks: paddocks.filter((p) => p.is_active).map((p) => ({ id: p.id, name: p.name, parentPaddockId: p.parent_paddock_id, paddockType: p.paddock_type })),
    stays: rows,
  };
}

export async function getPaddockHistory(paddockId, now = Date.now()) {
  const [[paddock]] = await pool.query("SELECT * FROM paddocks WHERE id = ?", [paddockId]);
  const { paddocks, stays } = await farmStays(paddock.farm_id, now);
  const ids = familyIds(paddock, paddocks);
  const names = new Map(paddocks.map((p) => [p.id, p.name]));
  const own = stays.filter((s) => ids.includes(s.paddockId)).sort((a, b) => b.start - a.start);

  // Descansos entre ocupaciones (unión de estadías del potrero y sus parcelas)
  const sorted = [...own].sort((a, b) => a.start - b.start);
  const rests = [];
  let busyUntil = null;
  for (const s of sorted) {
    if (busyUntil !== null && s.start > busyUntil) rests.push((s.start - busyUntil) / DAY);
    const end = s.end ?? now;
    busyUntil = busyUntil === null ? end : Math.max(busyUntil, end);
  }

  return {
    paddock: { id: paddock.id, name: paddock.name, surfaceHa: Number(paddock.surface_ha), targetRestDays: paddock.target_rest_days },
    status: paddockStatus(paddock, own, now),
    averageRestDays: rests.length ? round(rests.reduce((a, b) => a + b, 0) / rests.length, 0) : null,
    stays: own.map((s) => ({
      paddockId: s.paddockId,
      paddockName: names.get(s.paddockId),
      kind: s.kind,
      entityId: s.entityId,
      name: s.name,
      start: new Date(s.start).toISOString(),
      end: s.end === null ? null : new Date(s.end).toISOString(),
      days: round(s.days, 1),
      heads: s.heads,
      ev: round(s.ev, 1),
      evDaysPerHa: Number(paddock.surface_ha) > 0 ? round(s.evDays / Number(paddock.surface_ha), 1) : null,
    })),
  };
}

// ---------------------------------------------------------------------------
// Rotaciones planificadas
// ---------------------------------------------------------------------------

async function groupNow(groupId, conn = pool) {
  const [[row]] = await conn.query(
    `SELECT CAST(COALESCE(SUM(hm.quantity_delta), 0) AS SIGNED) AS heads,
            COALESCE(SUM(hm.quantity_delta * c.ev_coefficient), 0) AS ev
     FROM herd_movements hm
     JOIN events e ON e.id = hm.event_id AND e.is_voided = 0
     JOIN animal_categories c ON c.id = hm.category_id
     WHERE hm.group_id = ?`,
    [groupId],
  );
  return { heads: Number(row.heads), ev: Number(row.ev) };
}

export async function estimateGrazing(groupId, paddockId) {
  const [[paddock]] = await pool.query("SELECT * FROM paddocks WHERE id = ?", [paddockId]);
  const { heads, ev } = await groupNow(groupId);
  const days = capacityDays(paddock, ev);
  return {
    heads,
    ev: round(ev, 1),
    evPerHa: Number(paddock.surface_ha) > 0 ? round(ev / Number(paddock.surface_ha), 2) : null,
    usableForageKgMs: round(Number(paddock.available_forage_kg_ha) * (Number(paddock.grazing_efficiency_percent) / 100) * Number(paddock.surface_ha), 0),
    demandKgMsDay: round(ev * EV_INTAKE_KG_MS_DAY, 0),
    estimatedDays: days === null ? null : Math.max(1, Math.floor(days)),
  };
}

const addDays = (isoDate, n) => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function assertPlanRefs(conn, farmId, groupId, paddockId) {
  const [[g]] = await conn.query("SELECT farm_id, is_active FROM herd_groups WHERE id = ?", [groupId]);
  if (!g || g.farm_id !== farmId || !g.is_active) throw fail("El lote no existe en este establecimiento");
  const [[p]] = await conn.query("SELECT farm_id, is_active, paddock_type FROM paddocks WHERE id = ?", [paddockId]);
  if (!p || p.farm_id !== farmId || !p.is_active) throw fail("El potrero no existe en este establecimiento");
}

async function assertNoOverlap(conn, plan, excludeId = null) {
  const end = addDays(plan.plannedStart, plan.plannedDays);
  const [rows] = await conn.query(
    `SELECT gp.id, gp.planned_start, p.name AS paddock_name
     FROM grazing_plans gp JOIN paddocks p ON p.id = gp.paddock_id
     WHERE gp.group_id = ? AND gp.status = 'PLANIFICADA' AND gp.id <> ?
       AND gp.planned_start < ? AND DATE_ADD(gp.planned_start, INTERVAL gp.planned_days DAY) > ?`,
    [plan.groupId, excludeId ?? 0, end, plan.plannedStart],
  );
  if (rows.length > 0) {
    throw fail(`El lote ya tiene planificado ${rows[0].paddock_name} desde el ${rows[0].planned_start} en esas fechas`);
  }
}

export async function listPlans(farmId, { includeClosed = false } = {}, now = Date.now()) {
  const [plans] = await pool.query(
    `SELECT gp.id, gp.group_id, g.name AS group_name, gp.paddock_id, p.name AS paddock_name,
            gp.planned_start, gp.planned_days, gp.status, gp.notes, gp.executed_event_id,
            e.occurred_at AS executed_at, u.full_name AS created_by_name, gp.created_at
     FROM grazing_plans gp
     JOIN herd_groups g ON g.id = gp.group_id
     JOIN paddocks p ON p.id = gp.paddock_id
     LEFT JOIN events e ON e.id = gp.executed_event_id
     LEFT JOIN users u ON u.id = gp.created_by
     WHERE gp.farm_id = ? ${includeClosed ? "" : "AND gp.status = 'PLANIFICADA'"}
     ORDER BY gp.status = 'PLANIFICADA' DESC, gp.planned_start, gp.id`,
    [farmId],
  );
  if (plans.length === 0) return [];
  const status = await getGrazingStatus(farmId, now);
  const byId = new Map(status.map((s) => [s.id, s]));
  const pending = plans.filter((p) => p.status === "PLANIFICADA");

  return plans.map((plan) => {
    const warnings = [];
    if (plan.status === "PLANIFICADA") {
      const st = byId.get(plan.paddock_id);
      const start = ms(`${plan.planned_start}T00:00:00Z`);
      if (st?.lastExit && st.targetRestDays && st.status !== "OCUPADO") {
        const restAtStart = Math.floor((start - ms(st.lastExit)) / DAY);
        if (restAtStart < st.targetRestDays) {
          warnings.push(`Al entrar llevaría ${restAtStart} días de descanso (objetivo ${st.targetRestDays})`);
        }
      }
      if (st?.status === "OCUPADO" && !st.occupants.some((o) => o.kind === "GROUP" && o.id === plan.group_id)) {
        const groups = st.occupants.filter((o) => o.kind === "GROUP").map((o) => o.name);
        const tagged = st.occupants.length - groups.length;
        if (tagged) groups.push(`${tagged} ${tagged === 1 ? "animal" : "animales"} con caravana`);
        warnings.push(`Hoy está ocupado por ${groups.join(", ")}`);
      }
      const end = addDays(plan.planned_start, plan.planned_days);
      const shared = pending.find(
        (o) => o.id !== plan.id && o.paddock_id === plan.paddock_id && o.planned_start < end && addDays(o.planned_start, o.planned_days) > plan.planned_start,
      );
      if (shared) warnings.push(`Coincide con ${shared.group_name} en las mismas fechas`);
      if (start + DAY <= now) warnings.push("La fecha de entrada ya pasó");
    }
    return { ...plan, planned_end: addDays(plan.planned_start, plan.planned_days), warnings };
  });
}

export async function createPlan(data, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertPlanRefs(conn, data.farmId, data.groupId, data.paddockId);
    await assertNoOverlap(conn, data);
    const [r] = await conn.query(
      `INSERT INTO grazing_plans (farm_id, group_id, paddock_id, planned_start, planned_days, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [data.farmId, data.groupId, data.paddockId, data.plannedStart, data.plannedDays, data.notes ?? null, userId],
    );
    await conn.commit();
    return r.insertId;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function lockPlan(conn, planId) {
  const [[plan]] = await conn.query("SELECT * FROM grazing_plans WHERE id = ? FOR UPDATE", [planId]);
  if (!plan) throw fail("Rotación no encontrada", 404);
  if (plan.status !== "PLANIFICADA") throw fail("La rotación ya está cumplida o cancelada", 409);
  return plan;
}

export async function updatePlan(planId, changes) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const plan = await lockPlan(conn, planId);
    const next = {
      groupId: plan.group_id,
      paddockId: changes.paddockId ?? plan.paddock_id,
      plannedStart: changes.plannedStart ?? plan.planned_start,
      plannedDays: changes.plannedDays ?? plan.planned_days,
    };
    await assertPlanRefs(conn, plan.farm_id, next.groupId, next.paddockId);
    await assertNoOverlap(conn, next, planId);
    await conn.query(
      "UPDATE grazing_plans SET paddock_id = ?, planned_start = ?, planned_days = ?, notes = ? WHERE id = ?",
      [next.paddockId, next.plannedStart, next.plannedDays, changes.notes !== undefined ? changes.notes : plan.notes, planId],
    );
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function cancelPlan(planId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await lockPlan(conn, planId);
    await conn.query("UPDATE grazing_plans SET status = 'CANCELADA' WHERE id = ?", [planId]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/** Cumple la rotación: registra el traslado del lote (evento CAMBIO_POTRERO) y lo vincula. */
export async function executePlan(planId, { occurredAt, notes }, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const plan = await lockPlan(conn, planId);
    const event = await createEvent(
      {
        farmId: plan.farm_id,
        eventType: "CAMBIO_POTRERO",
        occurredAt: occurredAt ?? new Date().toISOString(),
        groupId: plan.group_id,
        toPaddockId: plan.paddock_id,
        description: notes || `Rotación planificada #${plan.id}`,
      },
      { userId, connection: conn },
    );
    await conn.query("UPDATE grazing_plans SET status = 'CUMPLIDA', executed_event_id = ? WHERE id = ?", [event.id, planId]);
    await conn.commit();
    return { planId, eventId: event.id };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
