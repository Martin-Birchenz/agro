/**
 * Utilidades geográficas sobre GeoJSON (WGS84, posiciones [longitud, latitud]).
 *
 * La superficie se calcula sobre la esfera (mismo método que Turf.js y
 * Leaflet.draw); para potreros y lotes el error es menor al 0,5 %.
 */
const EARTH_RADIUS_M = 6378137;
const rad = (deg) => (deg * Math.PI) / 180;

/** Superficie de un anillo en m² (sin signo). */
export function ringAreaM2(ring) {
  const n = ring.length;
  if (n < 4) return 0;
  let total = 0;
  for (let i = 0; i < n - 1; i += 1) {
    const [lng1, lat1] = ring[i];
    const [lng2, lat2] = ring[i + 1];
    total += rad(lng2 - lng1) * (2 + Math.sin(rad(lat1)) + Math.sin(rad(lat2)));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

/** Superficie de un Polygon o MultiPolygon en hectáreas (los huecos se descuentan). */
export function areaHa(geometry) {
  if (!geometry) return 0;
  const polygonM2 = (rings) => rings.reduce((acc, ring, i) => acc + (i === 0 ? 1 : -1) * ringAreaM2(ring), 0);
  if (geometry.type === "Polygon") return polygonM2(geometry.coordinates) / 10000;
  if (geometry.type === "MultiPolygon") return geometry.coordinates.reduce((acc, p) => acc + polygonM2(p), 0) / 10000;
  return 0;
}

/** Distancia entre dos posiciones en metros (haversine). */
export function distanceM([lng1, lat1], [lng2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

/** Largo de un LineString en metros. */
export function lengthM(geometry) {
  if (geometry?.type !== "LineString") return 0;
  let total = 0;
  for (let i = 1; i < geometry.coordinates.length; i += 1) {
    total += distanceM(geometry.coordinates[i - 1], geometry.coordinates[i]);
  }
  return total;
}

/** mysql2 devuelve JSON parseado en MySQL y como texto en MariaDB. */
export function parseGeometry(value) {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? JSON.parse(value) : value;
}
