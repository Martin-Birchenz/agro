import { describe, it, expect } from "vitest";
import { computeGroupMetrics } from "../src/services/production.service.js";

const DAY = 86400000;
const t0 = Date.UTC(2026, 10, 1, 12);
const iso = (d) => new Date(t0 + d * DAY).toISOString();
const w = (d, kg, extra = {}) => ({ weighed_at: iso(d), avg_weight_kg: kg, heads_weighed: 100, is_voided: 0, ...extra });
const feed = (d, kg) => ({ loaded_at: iso(d), kg, dry_matter_percent: 70, cost_per_kg_usd: 0.2 });

describe("computeGroupMetrics", () => {
  it("no atribuye a la ración la ganancia previa al primer reparto (venía de pastoreo)", () => {
    // Pesada al día 0 a pasto, ración desde el día 20, pesadas el 21 y el 41
    const deliveries = Array.from({ length: 21 }, (_, i) => feed(20 + i, 800));
    const m = computeGroupMetrics({ heads: 100, weighings: [w(0, 180), w(21, 200), w(41, 230)], deliveries, now: t0 + 41 * DAY });
    expect(m.gdpvKg).toBeCloseTo(50 / 41, 3); // la ganancia diaria usa todo el período
    expect(m.feedWindow).toMatchObject({ days: 20, kgProduced: 3000 });
    // Ventana 21→41: 20 cargas de 800 kg (días 21..40) + la del 41 entra por el límite inclusivo → medida por sumFeed
    expect(m.conversion).toBeCloseTo(m.feedWindow.msKg / 3000, 2);
    expect(m.conversion).toBeGreaterThan(3);
  });

  it("sin pesada posterior al inicio de la ración no informa conversión", () => {
    const m = computeGroupMetrics({ heads: 100, weighings: [w(0, 180), w(21, 200)], deliveries: [feed(30, 800)], now: t0 + 31 * DAY });
    expect(m.gdpvKg).toBeCloseTo(20 / 21, 3);
    expect(m.conversion).toBeNull();
    expect(m.costPerKgProducedUsd).toBeNull();
    expect(m.feedWindow).toBeNull();
  });

  it("acepta la pesada de entrada hecha hasta 7 días antes de la primera carga", () => {
    const deliveries = Array.from({ length: 10 }, (_, i) => feed(6 + i, 500));
    const m = computeGroupMetrics({ heads: 50, weighings: [w(0, 300), w(16, 318)], deliveries, now: t0 + 16 * DAY });
    expect(m.feedWindow).toMatchObject({ days: 16, kgProduced: 900, asFedKg: 5000, msKg: 3500 });
    expect(m.conversion).toBeCloseTo(3.89, 2);
  });
});
