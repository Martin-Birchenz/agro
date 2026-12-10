import { describe, it, expect } from "vitest";
import { initialCohorts, projectHerd, DEFAULT_PARAMS } from "../src/services/projection.service.js";
import { computeBudget } from "../src/services/forage.service.js";

// Escenario calculado a mano: sin mortandad ni pérdidas para seguir las cuentas
const SIMPLE = {
  ...DEFAULT_PARAMS,
  horizonMonths: 18,
  serviceStartMonth: 11,
  serviceMonths: 1,
  pregnancyRate: 80,
  gestationLoss: 0,
  calfMortality: 0,
  adultMortality: 0,
  youngMortality: 0,
  cowCullRate: 0,
  sellEmptyCows: true,
  emptySaleDelayMonths: 2,
  replacementRate: 20,
  weaningAgeMonths: 6,
  maleSaleAgeMonths: 7,
  heiferSaleAgeMonths: 7,
  bullRatio: 3,
};
const stock = [{ categoryName: "Vaca seca", stockGroup: "VACA_MADRE", sex: "HEMBRA", heads: 100 }];
const byMonth = (res) => new Map(res.months.map((m) => [m.month, m]));

describe("proyección del rodeo", () => {
  const res = projectHerd(initialCohorts(stock, SIMPLE, "2026-10"), SIMPLE, "2026-10");
  const m = byMonth(res);

  it("compra toros al iniciar el servicio y diagnostica preñez al terminarlo", () => {
    expect(m.get("2026-11").events).toMatchObject({ purchases: 3, pregnant: 80, empty: 20, toCut: 20 });
    expect(m.get("2026-11").groups).toMatchObject({ VACA_MADRE: 80, CUT: 20, TORO: 3 });
  });

  it("vende las vacías a los 2 meses y pare 9 meses después del servicio", () => {
    expect(m.get("2027-01").events.sales).toBe(20);
    expect(m.get("2027-07").events.births).toBe(0);
    expect(m.get("2027-08").events.births).toBe(80);
    expect(m.get("2027-08").groups.CRIA_AL_PIE).toBe(80);
  });

  it("al destete retiene el cupo de reposición y vende la recría a la edad indicada", () => {
    // Servicio 2027: 80 vacas → cupo 16 vaquillonas; 64 preñadas, 16 vacías
    expect(m.get("2027-11").events).toMatchObject({ pregnant: 64, empty: 16 });
    expect(m.get("2028-02").events).toMatchObject({ weaned: 80, toReplacement: 16 });
    expect(m.get("2028-02").groups).toMatchObject({ REPOSICION: 16, RECRIA: 64 });
    expect(m.get("2028-03").salesByGroup).toEqual({ RECRIA: 64 });
    expect(m.get("2028-04").groups).toMatchObject({ VACA_MADRE: 64, REPOSICION: 16, TORO: 3, RECRIA: 0 });
    expect(res.totals).toMatchObject({ births: 80, weaned: 80, sales: 100, purchases: 3 });
  });

  it("calcula los EV del rodeo proyectado", () => {
    expect(res.start).toMatchObject({ total: 100, ev: 100 });
    expect(m.get("2026-11").ev).toBeCloseTo(80 + 20 * 0.85 + 3 * 1.3, 1);
  });

  it("aplica la mortandad anual como tasa mensual", () => {
    const p = { ...SIMPLE, adultMortality: 12, horizonMonths: 12, serviceStartMonth: 6 };
    const r = projectHerd(initialCohorts([{ categoryName: "Toro", stockGroup: "TORO", sex: "MACHO", heads: 100 }], p, "2026-10"), p, "2026-10");
    expect(r.months.at(-1).groups.TORO).toBeCloseTo(88, 0);
  });

  it("registra compras y ventas adicionales del escenario", () => {
    const p = { ...SIMPLE, horizonMonths: 3, purchases: [{ month: "2026-11", group: "RECRIA", sex: "MACHO", ageMonths: 2, heads: 50 }], extraSales: [{ month: "2026-12", group: "VACA_MADRE", heads: 10 }] };
    const r = byMonth(projectHerd(initialCohorts(stock, p, "2026-10"), p, "2026-10"));
    expect(r.get("2026-11").groups.RECRIA).toBe(50);
    expect(r.get("2026-12").salesByGroup.VACA_MADRE).toBe(10);
  });
});

describe("balance forrajero", () => {
  const curve = { name: "Test", resourceType: "PASTURA", growth: [30, 30, 30, 10, 10, 10, 10, 10, 10, 30, 30, 30] };
  it("descuenta el déficit de las reservas y deja el resto sin cubrir", () => {
    const out = computeBudget({
      startYm: "2027-03",
      months: 3,
      paddocks: [{ surfaceHa: 100, efficiency: 50, curve }],
      demandByMonth: new Map([["2027-03", { ev: 100 }], ["2027-04", { ev: 100 }], ["2027-05", { ev: 100 }]]),
      reservesNowKg: 10000,
      plannedReserves: [{ available_month: "2027-05", dm_kg: 5000 }],
    });
    // Marzo: 30 × 31 × 100 × 0,5 = 46.500 oferta; 100 EV × 10 × 31 = 31.000 demanda
    expect(out[0]).toMatchObject({ supply: 46500, demand: 31000, balance: 15500, reservesUsed: 0, reservesLeft: 10000 });
    // Abril: 10 × 30 × 50 = 15.000; demanda 30.000; usa las 10.000 de reserva, quedan 5.000 sin cubrir
    expect(out[1]).toMatchObject({ supply: 15000, demand: 30000, balance: -15000, reservesUsed: 10000, reservesLeft: 0, uncovered: 5000 });
    // Mayo: entran 5.000 planificadas; déficit 31.000 − 15.500
    expect(out[2]).toMatchObject({ supply: 15500, plannedReserves: 5000, reservesUsed: 5000, uncovered: 10500 });
  });
});
