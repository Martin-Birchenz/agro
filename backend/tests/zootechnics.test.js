import { describe, it, expect } from "vitest";
import {
  calculateGdpvMetrics,
  assessWeighingPlausibility,
  calculatePearsonRation,
  calculateGrazingStrip,
  calculateStockingRate,
} from "../src/services/zootechnics.service.js";
import { roleForFarm } from "../src/services/access.service.js";

describe("calculateGdpvMetrics (Módulo 06)", () => {
  it("calcula ganancia diaria, brecha y días a faena", () => {
    const m = calculateGdpvMetrics({
      initialWeight: 200,
      finalWeight: 236,
      initialDate: "2026-08-01T08:00:00Z",
      finalDate: "2026-09-15T08:00:00Z",
      targetSaleWeight: 340,
      targetGdpvKgDay: 0.85,
    });
    expect(m.daysElapsed).toBe(45);
    expect(m.weightGain).toBe(36);
    expect(m.gdpvReal).toBe(800);
    expect(m.gdpvGap).toBe(-50);
    expect(m.daysToTargetReal).toBe(130);
    expect(m.daysToTargetObjective).toBe(122.4);
  });

  it("no proyecta días a faena con ganancia nula o negativa", () => {
    const m = calculateGdpvMetrics({
      initialWeight: 250,
      finalWeight: 245,
      initialDate: "2026-08-01",
      finalDate: "2026-08-11",
      targetSaleWeight: 340,
    });
    expect(m.gdpvReal).toBe(-500);
    expect(m.daysToTargetReal).toBeNull();
  });
});

describe("assessWeighingPlausibility", () => {
  it("acepta un primer pesaje dentro de rango", () => {
    expect(assessWeighingPlausibility({ weight: 180 })).toBeNull();
  });

  it("rechaza pesos fuera de rango biológico", () => {
    expect(assessWeighingPlausibility({ weight: 0.01 })).toMatch(/fuera de rango/);
    expect(assessWeighingPlausibility({ weight: 1600 })).toMatch(/fuera de rango/);
  });

  it("detecta ganancias imposibles (caso real del pesaje #8: 2.798 g/día)", () => {
    expect(
      assessWeighingPlausibility({ weight: 395.5, previousWeight: 236, daysElapsed: 57 }),
    ).toMatch(/Ganancia implausible/);
  });

  it("detecta pérdidas imposibles", () => {
    expect(
      assessWeighingPlausibility({ weight: 200, previousWeight: 300, daysElapsed: 30 }),
    ).toMatch(/Pérdida implausible/);
  });

  it("acepta un feedlot con 1,8 kg/día", () => {
    expect(
      assessWeighingPlausibility({ weight: 354, previousWeight: 300, daysElapsed: 30 }),
    ).toBeNull();
  });

  it("en pesajes muy próximos tolera el llenado digestivo pero no un salto grande", () => {
    expect(
      assessWeighingPlausibility({ weight: 306, previousWeight: 300, daysElapsed: 1 }),
    ).toBeNull();
    expect(
      assessWeighingPlausibility({ weight: 340, previousWeight: 300, daysElapsed: 2 }),
    ).toMatch(/Diferencia implausible/);
  });
});

describe("calculadoras de alimentación y pastoreo", () => {
  it("Pearson: reparte forraje y concentrado según la PB objetivo", () => {
    const r = calculatePearsonRation({
      targetCmsKgDay: 10,
      forageCpPercent: 8,
      concentrateCpPercent: 40,
      targetCpPercent: 12,
      concentrateDmPercent: 90,
      headCount: 100,
    });
    expect(r.concentrateMsKgDay).toBe(1.25);
    expect(r.forageMsKgDay).toBe(8.75);
    expect(r.concentrateTcKgDay).toBe(1.39);
    expect(r.concentrateBatchTcKgDay).toBe(139);
  });

  it("Pearson: rechaza una PB objetivo fuera del rango de los alimentos", () => {
    expect(() =>
      calculatePearsonRation({
        targetCmsKgDay: 10,
        forageCpPercent: 8,
        concentrateCpPercent: 40,
        targetCpPercent: 45,
      }),
    ).toThrow(/comprendida/);
  });

  it("franja diaria: superficie según demanda y forraje aprovechable", () => {
    const r = calculateGrazingStrip({
      availableForageKgHa: 2000,
      grazingEfficiencyPercent: 50,
      totalEv: 100,
      evIntakeKgDay: 10,
      occupationDays: 1,
      headCount: 100,
    });
    expect(r.usableForageKgHa).toBe(1000);
    expect(r.stripSurfaceHa).toBe(1);
    expect(r.stripSurfaceM2).toBe(10000);
  });

  it("carga animal en EV/ha", () => {
    expect(calculateStockingRate({ headCount: 50, evCoefficient: 0.8, surfaceHa: 40 })).toEqual({
      totalEv: 40,
      stockingRateEvHa: 1,
    });
  });
});

describe("roleForFarm", () => {
  const farm = { id: 2, client_id: 1 };

  it("una membresía de cliente alcanza a todos sus establecimientos", () => {
    expect(roleForFarm([{ client_id: 1, farm_id: null, role: "MANAGER" }], farm)).toBe("MANAGER");
  });

  it("una membresía de establecimiento no alcanza a otro", () => {
    expect(roleForFarm([{ client_id: 1, farm_id: 3, role: "OWNER" }], farm)).toBeNull();
  });

  it("no cruza clientes", () => {
    expect(roleForFarm([{ client_id: 9, farm_id: null, role: "OWNER" }], farm)).toBeNull();
  });

  it("toma el rol más alto", () => {
    expect(
      roleForFarm(
        [
          { client_id: 1, farm_id: null, role: "VIEWER" },
          { client_id: 1, farm_id: 2, role: "OWNER" },
        ],
        farm,
      ),
    ).toBe("OWNER");
  });
});
