/**
 * Control de acceso multi-establecimiento.
 *
 * Un usuario tiene membresías por cliente (organización). Una membresía con
 * farm_id NULL alcanza a todos los establecimientos del cliente; con farm_id
 * alcanza solo a ese establecimiento. El rol efectivo en un establecimiento
 * es el más alto entre las membresías que lo alcanzan.
 */
import pool from "../config/db.js";
import { ROLE_RANK } from "../config/auth.js";
import { DomainError } from "../middlewares/error.middleware.js";

/**
 * Membresías vigentes del usuario. Las de organizaciones suspendidas no
 * cuentan. Un administrador de la plataforma recibe además acceso de
 * propietario a todas las organizaciones (marcado como `platform`, no figura
 * en el equipo de ninguna).
 */
export async function loadMemberships(userId, { isPlatformAdmin = false } = {}) {
  const [rows] = await pool.query(
    `SELECT m.client_id, m.farm_id, m.role FROM memberships m
     JOIN clients c ON c.id = m.client_id
     WHERE m.user_id = ? ${isPlatformAdmin ? "" : "AND c.is_active = 1"}`,
    [userId],
  );
  if (!isPlatformAdmin) return rows;
  const [clients] = await pool.query("SELECT id FROM clients");
  return [
    ...rows,
    ...clients.map((c) => ({ client_id: c.id, farm_id: null, role: "OWNER", platform: true })),
  ];
}

export function roleForFarm(memberships, farm) {
  let best = null;
  for (const m of memberships) {
    if (m.client_id !== farm.client_id) continue;
    if (m.farm_id !== null && m.farm_id !== farm.id) continue;
    if (!best || ROLE_RANK[m.role] > ROLE_RANK[best]) best = m.role;
  }
  return best;
}

export function roleForClient(memberships, clientId) {
  let best = null;
  for (const m of memberships) {
    if (m.client_id !== clientId || m.farm_id !== null) continue;
    if (!best || ROLE_RANK[m.role] > ROLE_RANK[best]) best = m.role;
  }
  return best;
}

/** Establecimientos visibles para el usuario, con su rol en cada uno. */
export async function listAccessibleFarms(memberships) {
  const clientIds = [...new Set(memberships.map((m) => m.client_id))];
  if (clientIds.length === 0) return [];
  const [farms] = await pool.query(
    `SELECT f.id, f.client_id, c.business_name AS client_name, c.is_active AS client_active,
            f.name, f.location, f.total_surface_ha, f.created_at
     FROM farms f JOIN clients c ON c.id = f.client_id
     WHERE f.client_id IN (?) ORDER BY c.business_name ASC, f.name ASC`,
    [clientIds],
  );
  return farms
    .map((f) => ({ ...f, client_active: Boolean(f.client_active), role: roleForFarm(memberships, f) }))
    .filter((f) => f.role !== null);
}

/**
 * Verifica que el usuario tenga al menos `minRole` en el establecimiento.
 * Responde 404 (no 403) si no tiene acceso, para no revelar qué ids existen.
 */
export async function assertFarmAccess(req, farmId, minRole) {
  const id = Number(farmId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new DomainError("Se requiere un establecimiento válido (farmId)", 400);
  }
  const [rows] = await pool.query(
    "SELECT id, client_id FROM farms WHERE id = ?",
    [id],
  );
  const farm = rows[0];
  const role = farm ? roleForFarm(req.user.memberships, farm) : null;
  if (!role) throw new DomainError("Establecimiento no encontrado", 404);
  if (ROLE_RANK[role] < ROLE_RANK[minRole]) {
    throw new DomainError(
      "Tu rol no tiene permiso para realizar esta acción en este establecimiento",
      403,
    );
  }
  return { farmId: id, clientId: farm.client_id, role };
}

const OWNER_LOOKUPS = {
  paddock: "SELECT farm_id FROM paddocks WHERE id = ?",
  animal: "SELECT farm_id FROM animals WHERE id = ?",
  animalByRfid: "SELECT farm_id FROM animals WHERE rfid_tag = ?",
  stockItem: "SELECT farm_id FROM stock_items WHERE id = ?",
  plot: "SELECT farm_id FROM agricultural_plots WHERE id = ?",
  campaign: `SELECT p.farm_id FROM agricultural_campaigns c
             JOIN agricultural_plots p ON p.id = c.plot_id WHERE c.id = ?`,
  weighing: `SELECT a.farm_id FROM weighings w
             JOIN animals a ON a.id = w.animal_id WHERE w.id = ?`,
  herdGroup: "SELECT farm_id FROM herd_groups WHERE id = ?",
  event: "SELECT farm_id FROM events WHERE id = ?",
  attachment: "SELECT farm_id FROM event_attachments WHERE id = ?",
  visit: "SELECT farm_id FROM visits WHERE id = ?",
  task: "SELECT farm_id FROM tasks WHERE id = ?",
  diet: "SELECT farm_id FROM diets WHERE id = ?",
  feedLoad: "SELECT farm_id FROM feed_loads WHERE id = ?",
  groupWeighing: `SELECT g.farm_id FROM group_weighings w
                  JOIN herd_groups g ON g.id = w.group_id WHERE w.id = ?`,
  mapFeature: "SELECT farm_id FROM map_features WHERE id = ? AND is_active = 1",
  grazingPlan: "SELECT farm_id FROM grazing_plans WHERE id = ?",
  reservePlan: "SELECT farm_id FROM forage_reserve_plans WHERE id = ? AND is_active = 1",
  herdScenario: "SELECT farm_id FROM herd_scenarios WHERE id = ?",
  transaction: "SELECT farm_id FROM financial_transactions WHERE id = ?",
  labor: `SELECT p.farm_id FROM agricultural_labors l
          JOIN agricultural_campaigns c ON c.id = l.campaign_id
          JOIN agricultural_plots p ON p.id = c.plot_id WHERE l.id = ?`,
  harvest: `SELECT p.farm_id FROM campaign_harvests h
            JOIN agricultural_campaigns c ON c.id = h.campaign_id
            JOIN agricultural_plots p ON p.id = c.plot_id WHERE h.id = ?`,
};

const ENTITY_LABEL = {
  paddock: "Potrero",
  animal: "Animal",
  animalByRfid: "Animal",
  stockItem: "Insumo",
  plot: "Lote",
  campaign: "Campaña",
  weighing: "Pesaje",
  herdGroup: "Lote",
  event: "Evento",
  attachment: "Adjunto",
  visit: "Recorrida",
  task: "Tarea",
  diet: "Dieta",
  feedLoad: "Carga de mixer",
  groupWeighing: "Pesada",
  mapFeature: "Elemento del mapa",
  grazingPlan: "Rotación",
  reservePlan: "Reserva planificada",
  herdScenario: "Escenario",
  transaction: "Movimiento",
  labor: "Labor",
  harvest: "Cosecha",
};

/** Resuelve el establecimiento dueño de una entidad y verifica acceso. */
export async function assertEntityAccess(req, entity, id, minRole) {
  const [rows] = await pool.query(OWNER_LOOKUPS[entity], [id]);
  if (rows.length === 0) {
    throw new DomainError(`${ENTITY_LABEL[entity]} no encontrado`, 404);
  }
  try {
    return await assertFarmAccess(req, rows[0].farm_id, minRole);
  } catch (error) {
    if (error.statusCode === 404) {
      throw new DomainError(`${ENTITY_LABEL[entity]} no encontrado`, 404);
    }
    throw error;
  }
}
