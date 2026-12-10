import { z } from "zod";

const MAX_POSITIONS = 5000;

const position = z
  .tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
  .rest(z.number()); // admite altitud

const samePosition = (a, b) => a[0] === b[0] && a[1] === b[1];

const ring = z
  .array(position)
  .min(4, "Un polígono necesita al menos 3 vértices")
  .max(MAX_POSITIONS, "La forma tiene demasiados vértices")
  .refine((r) => samePosition(r[0], r[r.length - 1]), "El polígono debe estar cerrado");

export const pointSchema = z.object({ type: z.literal("Point"), coordinates: position });
export const lineSchema = z.object({
  type: z.literal("LineString"),
  coordinates: z.array(position).min(2, "Una línea necesita al menos 2 puntos").max(MAX_POSITIONS),
});
export const polygonSchema = z.object({
  type: z.literal("Polygon"),
  coordinates: z.array(ring).min(1).max(50),
});
export const areaGeometrySchema = z.union([
  polygonSchema,
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(ring).min(1)).min(1).max(50) }),
]);
export const anyGeometrySchema = z.union([pointSchema, lineSchema, areaGeometrySchema]);

export const FEATURE_TYPES = ["AGUADA", "INSTALACION", "CAMINO", "ALAMBRADO", "OTRO"];

export const featureSchema = z
  .object({
    farmId: z.number().int().positive(),
    featureType: z.enum(FEATURE_TYPES),
    name: z.string().trim().min(2, "Poné un nombre").max(120),
    notes: z.string().trim().max(500).nullish(),
    geometry: anyGeometrySchema,
  })
  .refine(
    (f) => !["CAMINO", "ALAMBRADO"].includes(f.featureType) || f.geometry.type === "LineString",
    { message: "Caminos y alambrados se dibujan como línea", path: ["geometry"] },
  );

export const featureUpdateSchema = z.object({
  featureType: z.enum(FEATURE_TYPES).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  notes: z.string().trim().max(500).nullish(),
  geometry: anyGeometrySchema.optional(),
});

export const shapeSchema = z.object({
  geometry: areaGeometrySchema.nullable(),
  updateSurface: z.boolean().default(true),
});

export const mapViewSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  zoom: z.number().int().min(1).max(20),
});
