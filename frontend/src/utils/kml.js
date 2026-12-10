/**
 * Lectura de archivos de Google Earth (KML y KMZ) en el navegador.
 * Devuelve los polígonos con su nombre, en GeoJSON. Los puntos y líneas
 * se cuentan pero no se importan como potreros.
 */
import { unzipSync, strFromU8 } from "fflate";

const parseCoords = (text) =>
  text
    .trim()
    .split(/\s+/)
    .map((tuple) => tuple.split(",").map(Number))
    .filter((c) => c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]))
    .map(([lng, lat]) => [lng, lat]);

const closeRing = (ring) => {
  if (ring.length === 0) return ring;
  const [a, b] = [ring[0], ring[ring.length - 1]];
  return a[0] === b[0] && a[1] === b[1] ? ring : [...ring, a];
};

const byTag = (el, tag) => [...el.getElementsByTagNameNS("*", tag)];
const firstText = (el, tag) => byTag(el, tag)[0]?.textContent?.trim() ?? "";

function polygonFrom(el) {
  const outer = byTag(el, "outerBoundaryIs")[0];
  if (!outer) return null;
  const rings = [closeRing(parseCoords(firstText(outer, "coordinates")))];
  for (const inner of byTag(el, "innerBoundaryIs")) rings.push(closeRing(parseCoords(firstText(inner, "coordinates"))));
  return rings[0].length >= 4 ? rings.filter((r) => r.length >= 4) : null;
}

export function parseKml(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) throw new Error("El archivo no es un KML válido");
  const shapes = [];
  let skipped = 0;
  byTag(doc, "Placemark").forEach((pm, i) => {
    const name = firstText(pm, "name") || `Forma ${i + 1}`;
    const polygons = byTag(pm, "Polygon").map(polygonFrom).filter(Boolean);
    if (polygons.length === 0) {
      skipped += 1;
      return;
    }
    shapes.push({
      name: name.slice(0, 100),
      geometry: polygons.length === 1 ? { type: "Polygon", coordinates: polygons[0] } : { type: "MultiPolygon", coordinates: polygons },
    });
  });
  return { shapes, skipped };
}

/** Lee un File (.kml o .kmz). */
export async function readGoogleEarthFile(file) {
  const buffer = new Uint8Array(await file.arrayBuffer());
  const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b; // "PK"
  if (!isZip) return parseKml(new TextDecoder().decode(buffer));
  const files = unzipSync(buffer);
  const kmlName = Object.keys(files).find((n) => n.toLowerCase().endsWith(".kml"));
  if (!kmlName) throw new Error("El KMZ no contiene un archivo KML");
  return parseKml(strFromU8(files[kmlName]));
}

/** Nombre normalizado para encontrar el potrero que ya existe. */
export const normalizeName = (s) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
