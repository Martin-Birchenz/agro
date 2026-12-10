import { describe, it, expect } from "vitest";
import { areaHa, lengthM } from "../src/utils/geo.js";
import { buildStays, paddockStatus } from "../src/services/grazing.service.js";

const DAY = 86400000;
const M_PER_DEG = 111319.49; // 1° sobre la esfera de radio 6.378.137 m

/** Cuadrado de lado `side` metros con vértice sudoeste en (lat, lng). */
function square(lat, lng, side) {
  const dLat = side / M_PER_DEG;
  const dLng = side / (M_PER_DEG * Math.cos((lat * Math.PI) / 180));
  return {
    type: "Polygon",
    coordinates: [[[lng, lat], [lng + dLng, lat], [lng + dLng, lat + dLat], [lng, lat + dLat], [lng, lat]]],
  };
}

describe("geo", () => {
  it("calcula la superficie de un potrero de 1 km × 1 km en Entre Ríos (100 ha ± 0,5 %)", () => {
    expect(areaHa(square(-32.39, -59.79, 1000))).toBeGreaterThan(99.5);
    expect(areaHa(square(-32.39, -59.79, 1000))).toBeLessThan(100.5);
  });

  it("descuenta los huecos y suma los multipolígonos", () => {
    const outer = square(-32.39, -59.79, 1000);
    const hole = square(-32.389, -59.789, 200).coordinates[0];
    expect(areaHa({ type: "Polygon", coordinates: [outer.coordinates[0], hole] })).toBeCloseTo(96, 0);
    expect(areaHa({ type: "MultiPolygon", coordinates: [outer.coordinates, square(-32.3, -59.7, 500).coordinates] })).toBeCloseTo(125, 0);
  });

  it("mide el largo de un camino", () => {
    const line = { type: "LineString", coordinates: [[-59.79, -32.39], [-59.79, -32.39 + 1000 / M_PER_DEG]] };
    expect(lengthM(line)).toBeCloseTo(1000, -1);
  });
});

describe("estadías", () => {
  const now = Date.UTC(2026, 11, 10);
  const t = (daysAgo) => new Date(now - daysAgo * DAY);
  const group = { kind: "GROUP", id: 1, name: "Rodeo", paddock_id: 2, is_active: true, created_at: t(90), updated_at: t(1) };
  const move = (id, daysAgo, from, to, type = "CAMBIO_POTRERO") => ({
    id, event_type: type, occurred_at: t(daysAgo), paddock_id: from, to_paddock_id: to, entity_kind: "GROUP", entity_id: 1,
  });

  it("arma las estadías desde los traslados, incluida la ubicación al crear el lote", () => {
    const stays = buildStays({ entities: [group], moves: [move(1, 60, 3, 1), move(2, 30, 1, 2)], now });
    expect(stays.map((s) => [s.paddockId, (now - s.start) / DAY, s.end === null ? null : (now - s.end) / DAY])).toEqual([
      [3, 90, 60],
      [1, 60, 30],
      [2, 30, null],
    ]);
  });

  it("cierra la estadía si el lote ya no está en el potrero (baja del lote)", () => {
    const stays = buildStays({ entities: [{ ...group, is_active: false }], moves: [move(1, 20, null, 2)], now });
    expect(stays).toHaveLength(1);
    expect((now - stays[0].end) / DAY).toBe(1);
  });

  it("califica el potrero como ocupado, en descanso o listo según el descanso objetivo", () => {
    const occupied = paddockStatus({ surface_ha: 40 }, [{ start: now - 5 * DAY, end: null, heads: 80, ev: 64, kind: "GROUP", entityId: 1, name: "R" }], now);
    expect(occupied).toMatchObject({ status: "OCUPADO", occupiedDays: 5, heads: 80, evPerHa: 1.6 });
    const resting = { start: now - 40 * DAY, end: now - 20 * DAY, heads: 80, ev: 64 };
    expect(paddockStatus({ surface_ha: 40, target_rest_days: 35 }, [resting], now)).toMatchObject({ status: "DESCANSO", restDays: 20 });
    expect(paddockStatus({ surface_ha: 40, target_rest_days: 15 }, [resting], now)).toMatchObject({ status: "LISTO", restDays: 20 });
    expect(paddockStatus({ surface_ha: 40 }, [], now).status).toBe("SIN_REGISTRO");
  });
});
