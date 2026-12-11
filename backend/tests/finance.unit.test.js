import { describe, it, expect } from "vitest";
import { toUsd, tradeAmount } from "../src/services/finance.service.js";
import { livestockMargin } from "../src/services/results.service.js";
import { campaignMargin } from "../src/services/agriculture.service.js";

describe("importes", () => {
  it("pasa pesos a dólares con el tipo de cambio y exige el tipo de cambio", () => {
    expect(toUsd("ARS", 1_250_000, 1250)).toBe(1000);
    expect(toUsd("USD", 99.999, null)).toBe(100);
    expect(() => toUsd("ARS", 1000, null)).toThrow(/tipo de cambio/);
  });

  it("calcula el importe de una venta por kilo, por cabeza o total", () => {
    expect(tradeAmount({ pricing: "POR_KG", heads: 30, avgWeightKg: 400, unitPrice: 2.1 })).toBe(25200);
    expect(tradeAmount({ pricing: "POR_CABEZA", heads: 30, unitPrice: 650 })).toBe(19500);
    expect(tradeAmount({ pricing: "TOTAL", amount: 1234.567 })).toBe(1234.57);
  });
});

describe("margen ganadero", () => {
  it("suma la diferencia de inventario valuada y avisa las categorías sin valor", () => {
    const m = livestockMargin({
      salesUsd: 50000,
      purchasesUsd: 10000,
      expensesUsd: 8000,
      stockStart: new Map([[1, 100], [2, 40], [3, 5]]),
      stockEnd: new Map([[1, 110], [2, 30], [3, 5]]),
      valuation: new Map([[1, 700], [2, 450]]),
    });
    // Inventario: (110×700 + 30×450) − (100×700 + 40×450) = 90.500 − 88.000 = 2.500
    expect(m).toMatchObject({ inventoryStartUsd: 88000, inventoryEndUsd: 90500, inventoryChangeUsd: 2500, marginUsd: 34500 });
    expect(m.missingValuations).toEqual([3]);
  });
});

describe("margen agrícola", () => {
  const base = { surfaceHa: 100, price: 300, targetYieldTnHa: 3.5, laborUsd: 15000, suppliesUsd: 20000, otherCostsUsd: 5000, commercialCostPct: 10 };

  it("proyecta con el rinde esperado y descuenta los gastos comerciales", () => {
    const m = campaignMargin({ ...base, harvestedTn: 0, harvestedTnNotSold: 0, salesUsd: 0 });
    // 3,5 × 100 × 300 = 105.000; −10 % = 94.500; − 40.000 = 54.500
    expect(m.projected).toEqual({ incomeUsd: 105000, marginUsd: 54500, marginHa: 545 });
    expect(m.real).toBeNull();
    // Rinde de indiferencia: 400 USD/ha / (300 × 0,9) = 1,48 tn/ha
    expect(m.breakEvenTnHa).toBe(1.48);
  });

  it("con cosecha y ventas: ventas + lo que quedó en el campo valuado a precio", () => {
    const m = campaignMargin({ ...base, harvestedTn: 320, harvestedTnNotSold: 20, salesUsd: 91000 });
    // 91.000 + 20 × 300 = 97.000; −9.700; −40.000 = 47.300
    expect(m.real).toMatchObject({ yieldTnHa: 3.2, incomeUsd: 97000, commercialUsd: 9700, marginUsd: 47300, marginHa: 473 });
  });
});
