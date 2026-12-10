/**
 * Mapa del establecimiento: potreros, parcelas, lotes agrícolas y elementos
 * (aguadas, instalaciones, caminos, alambrados) en GeoJSON, más el estado de
 * pastoreo de cada potrero para colorearlo.
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { areaHa, lengthM, parseGeometry } from "../utils/geo.js";
import { getGrazingStatus } from "./grazing.service.js";

const round2 = (n) => Math.round(n * 100) / 100;

export async function getFarmMap(farmId) {
  const [[farm]] = await pool.query(
    "SELECT id, name, location, total_surface_ha, map_center_lat, map_center_lng, map_zoom FROM farms WHERE id = ?",
    [farmId],
  );
  const [paddockRows] = await pool.query(
    "SELECT id, geometry FROM paddocks WHERE farm_id = ? AND is_active = 1",
    [farmId],
  );
  const geometries = new Map(paddockRows.map((p) => [p.id, parseGeometry(p.geometry)]));
  const status = await getGrazingStatus(farmId);

  const [plots] = await pool.query(
    `SELECT p.id, p.name, p.surface_ha, p.soil_type, p.geometry,
            c.crop_type, c.season_year, c.status AS campaign_status
     FROM agricultural_plots p
     LEFT JOIN agricultural_campaigns c ON c.id = (
       SELECT c2.id FROM agricultural_campaigns c2
       WHERE c2.plot_id = p.id AND c2.status <> 'CANCELADO'
       ORDER BY c2.season_year DESC, c2.id DESC LIMIT 1)
     WHERE p.farm_id = ? ORDER BY p.name`,
    [farmId],
  );
  const [features] = await pool.query(
    `SELECT id, feature_type, name, notes, geometry FROM map_features
     WHERE farm_id = ? AND is_active = 1 ORDER BY feature_type, name`,
    [farmId],
  );

  return {
    farm: {
      id: farm.id,
      name: farm.name,
      location: farm.location,
      totalSurfaceHa: Number(farm.total_surface_ha),
      view:
        farm.map_center_lat !== null
          ? { lat: Number(farm.map_center_lat), lng: Number(farm.map_center_lng), zoom: farm.map_zoom }
          : null,
    },
    paddocks: status.map((s) => ({ ...s, geometry: geometries.get(s.id) ?? null })),
    plots: plots.map((p) => ({
      id: p.id,
      name: p.name,
      surfaceHa: Number(p.surface_ha),
      soilType: p.soil_type,
      crop: p.crop_type ? { cropType: p.crop_type, seasonYear: p.season_year, status: p.campaign_status } : null,
      geometry: parseGeometry(p.geometry),
    })),
    features: features.map((f) => ({ ...f, geometry: parseGeometry(f.geometry), ...measure(parseGeometry(f.geometry)) })),
  };
}

function measure(geometry) {
  if (geometry.type === "LineString") return { lengthM: Math.round(lengthM(geometry)) };
  if (geometry.type === "Polygon" || geometry.type === "MultiPolygon") return { surfaceHa: round2(areaHa(geometry)) };
  return {};
}

export async function saveFarmView(farmId, { lat, lng, zoom }) {
  await pool.query("UPDATE farms SET map_center_lat = ?, map_center_lng = ?, map_zoom = ? WHERE id = ?", [lat, lng, zoom, farmId]);
}

/** Forma de un lote agrícola. Por defecto también actualiza su superficie. */
export async function setPlotGeometry(plotId, { geometry, updateSurface }) {
  if (geometry && updateSurface) {
    const ha = round2(areaHa(geometry));
    if (!(ha > 0)) throw new DomainError("El dibujo no tiene superficie: revisá la forma", 422);
    await pool.query("UPDATE agricultural_plots SET geometry = ?, surface_ha = ? WHERE id = ?", [JSON.stringify(geometry), ha, plotId]);
  } else {
    await pool.query("UPDATE agricultural_plots SET geometry = ? WHERE id = ?", [geometry ? JSON.stringify(geometry) : null, plotId]);
  }
}

export async function createFeature(data, userId) {
  const [r] = await pool.query(
    `INSERT INTO map_features (farm_id, feature_type, name, notes, geometry, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
    [data.farmId, data.featureType, data.name, data.notes ?? null, JSON.stringify(data.geometry), userId],
  );
  return r.insertId;
}

export async function updateFeature(featureId, changes) {
  const [[current]] = await pool.query("SELECT feature_type, geometry FROM map_features WHERE id = ? AND is_active = 1", [featureId]);
  if (!current) throw new DomainError("Elemento no encontrado", 404);
  const type = changes.featureType ?? current.feature_type;
  const geometry = changes.geometry ?? parseGeometry(current.geometry);
  if (["CAMINO", "ALAMBRADO"].includes(type) && geometry.type !== "LineString") {
    throw new DomainError("Caminos y alambrados se dibujan como línea", 422);
  }
  const sets = [];
  const params = [];
  if (changes.featureType) sets.push("feature_type = ?") && params.push(changes.featureType);
  if (changes.name) sets.push("name = ?") && params.push(changes.name);
  if (changes.notes !== undefined) sets.push("notes = ?") && params.push(changes.notes);
  if (changes.geometry) sets.push("geometry = ?") && params.push(JSON.stringify(changes.geometry));
  if (sets.length) await pool.query(`UPDATE map_features SET ${sets.join(", ")} WHERE id = ?`, [...params, featureId]);
}

export async function deleteFeature(featureId) {
  await pool.query("UPDATE map_features SET is_active = 0 WHERE id = ?", [featureId]);
}
