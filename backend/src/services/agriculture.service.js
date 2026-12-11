import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { applyStockMovement } from "./admin.service.js";
import {
  REFERENCE_PRICES_USD_TN,
  DEFAULT_PRICE_USD_TN,
} from "../config/marketPrices.js";
import { kgPerUnit } from "./feeding.service.js";

const fail = (message, status = 422) => new DomainError(message, status);
const r2 = (n) => Math.round(n * 100) / 100;
const FORAGE_CROPS = new Set(["MAIZ_SILO", "SORGO_FORRAJERO", "AVENA", "PASTURA"]);

export async function getPlotsByFarm(farmId) {
  const [rows] = await pool.query(
    `SELECT
       p.id AS plot_id, p.name AS plot_name, p.surface_ha, p.soil_type,
       c.id AS campaign_id, c.crop_type, c.season_year, c.status AS campaign_status,
       c.sowing_date, c.target_yield_tn_ha, c.actual_yield_tn_ha
     FROM agricultural_plots p
     LEFT JOIN agricultural_campaigns c ON p.id = c.plot_id
     WHERE p.farm_id = ?
     ORDER BY p.id ASC, c.id DESC`,
    [farmId],
  );
  return rows;
}

export async function createPlot(data) {
  const [result] = await pool.query(
    "INSERT INTO agricultural_plots (farm_id, name, surface_ha, soil_type) VALUES (?, ?, ?, ?)",
    [data.farmId, data.name, data.surfaceHa, data.soilType || null],
  );
  return { id: result.insertId, ...data };
}

export async function createCampaign(data) {
  const [result] = await pool.query(
    `INSERT INTO agricultural_campaigns
     (plot_id, crop_type, season_year, status, sowing_date, target_yield_tn_ha, commercial_cost_pct)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      data.plotId,
      data.cropType,
      data.seasonYear,
      data.status,
      data.sowingDate || null,
      data.targetYieldTnHa ?? null,
      data.commercialCostPct ?? null,
    ],
  );
  return { id: result.insertId, ...data };
}

/**
 * Registra una labor y descuenta del galpón cada insumo aplicado
 * (dosis/ha × superficie aplicada), todo en una única transacción.
 */
export async function registerLabor(data, userId = null) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [campaigns] = await connection.query(
      `SELECT c.id, p.surface_ha, p.farm_id FROM agricultural_campaigns c
       JOIN agricultural_plots p ON p.id = c.plot_id WHERE c.id = ?`,
      [data.campaignId],
    );
    const campaign = campaigns[0];
    if (!campaign) throw new DomainError("Campaña no encontrada", 404);

    const plotSurface = Number(campaign.surface_ha);
    const appliedSurfaceHa = data.appliedSurfaceHa ?? plotSurface;
    if (appliedSurfaceHa > plotSurface) {
      throw new DomainError(
        `La superficie aplicada (${appliedSurfaceHa} ha) supera la del lote (${plotSurface} ha)`,
        422,
      );
    }

    const [laborResult] = await connection.query(
      `INSERT INTO agricultural_labors
       (campaign_id, labor_type, labor_date, applied_surface_ha, contractor_name, labor_cost_usd_ha, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.campaignId,
        data.laborType,
        data.laborDate || new Date().toISOString().slice(0, 10),
        appliedSurfaceHa,
        data.contractorName || null,
        data.laborCostUsdHa,
        data.notes || null,
        userId,
      ],
    );
    const laborId = laborResult.insertId;

    for (const item of data.supplies) {
      const [owner] = await connection.query(
        "SELECT farm_id, cost_per_unit_usd FROM stock_items WHERE id = ?",
        [item.stockItemId],
      );
      if (!owner[0] || owner[0].farm_id !== campaign.farm_id) {
        throw new DomainError(
          `El insumo ID ${item.stockItemId} no pertenece a este establecimiento`,
          422,
        );
      }

      const totalQty = Number((item.dosePerHa * appliedSurfaceHa).toFixed(2));
      await connection.query(
        `INSERT INTO labor_supplies (labor_id, stock_item_id, dose_per_ha, total_quantity, unit_cost_usd)
         VALUES (?, ?, ?, ?, ?)`,
        [laborId, item.stockItemId, item.dosePerHa, totalQty, owner[0].cost_per_unit_usd],
      );
      await applyStockMovement(connection, {
        stockItemId: item.stockItemId,
        delta: -totalQty,
        movementType: "LABOR",
        reason: `Labor ${data.laborType} #${laborId}`,
        laborId,
        userId,
      });
    }

    await connection.commit();
    return {
      laborId,
      campaignId: data.campaignId,
      appliedSurfaceHa,
      suppliesCount: data.supplies.length,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// ---------------------------------------------------------------------------
// Precios por cultivo
// ---------------------------------------------------------------------------

export async function getCropPrices(farmId) {
  const [rows] = await pool.query("SELECT crop_type, usd_per_tn, updated_at FROM crop_prices WHERE farm_id = ?", [farmId]);
  const own = new Map(rows.map((r) => [r.crop_type, r]));
  const crops = [...new Set([...Object.keys(REFERENCE_PRICES_USD_TN), "MAIZ_SILO", "SORGO_FORRAJERO", "AVENA", "PASTURA"])];
  return crops.map((c) => ({
    cropType: c,
    usdPerTn: own.has(c) ? Number(own.get(c).usd_per_tn) : (REFERENCE_PRICES_USD_TN[c] ?? null),
    isReference: !own.has(c),
    updatedAt: own.get(c)?.updated_at ?? null,
  }));
}

export async function saveCropPrices(farmId, prices) {
  for (const p of prices) {
    await pool.query(
      `INSERT INTO crop_prices (farm_id, crop_type, usd_per_tn) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE usd_per_tn = VALUES(usd_per_tn)`,
      [farmId, p.cropType, p.usdPerTn],
    );
  }
}

async function priceMap(farmId) {
  const list = await getCropPrices(farmId);
  return new Map(list.map((p) => [p.cropType, p.usdPerTn ?? DEFAULT_PRICE_USD_TN]));
}

// ---------------------------------------------------------------------------
// Margen por campaña: proyectado (rinde esperado) y real (cosecha y ventas)
// ---------------------------------------------------------------------------

/** Margen de una campaña a partir de sus totales. Función pura. */
export function campaignMargin({ surfaceHa, price, targetYieldTnHa, harvestedTn, harvestedTnNotSold, salesUsd, laborUsd, suppliesUsd, otherCostsUsd, commercialCostPct }) {
  const surface = surfaceHa || 1;
  const directCosts = laborUsd + suppliesUsd + otherCostsUsd;
  const commercial = (commercialCostPct ?? 0) / 100;

  const projectedIncome = (targetYieldTnHa ?? 0) * surface * price;
  const projectedTotal = projectedIncome - projectedIncome * commercial - directCosts;

  let real = null;
  if (harvestedTn > 0 || salesUsd > 0) {
    // Con ventas cargadas: ventas + lo que quedó en el campo valuado a precio.
    // Sin ventas: toda la producción valuada a precio.
    const income = salesUsd > 0 ? salesUsd + harvestedTnNotSold * price : harvestedTn * price;
    const total = income - income * commercial - directCosts;
    real = {
      yieldTnHa: r2(harvestedTn / surface),
      incomeUsd: r2(income),
      commercialUsd: r2(income * commercial),
      marginUsd: r2(total),
      marginHa: r2(total / surface),
      costPerTnUsd: harvestedTn > 0 ? r2((directCosts + income * commercial) / harvestedTn) : null,
    };
  }
  return {
    costUsd: r2(directCosts),
    costPerHa: r2(directCosts / surface),
    projected: { incomeUsd: r2(projectedIncome), marginUsd: r2(projectedTotal), marginHa: r2(projectedTotal / surface) },
    real,
    // Rinde de indiferencia: tn/ha que cubren los costos al precio actual
    breakEvenTnHa: price > 0 ? r2(directCosts / surface / (price * (1 - commercial))) : null,
  };
}

async function campaignTotals(campaignIds) {
  if (campaignIds.length === 0) return new Map();
  const [labor] = await pool.query(
    `SELECT l.campaign_id, SUM(l.labor_cost_usd_ha * COALESCE(l.applied_surface_ha, p.surface_ha)) AS usd
     FROM agricultural_labors l JOIN agricultural_campaigns c ON c.id = l.campaign_id JOIN agricultural_plots p ON p.id = c.plot_id
     WHERE l.campaign_id IN (?) AND l.is_voided = 0 GROUP BY l.campaign_id`,
    [campaignIds],
  );
  const [supplies] = await pool.query(
    `SELECT l.campaign_id, SUM(ls.total_quantity * COALESCE(ls.unit_cost_usd, s.cost_per_unit_usd)) AS usd
     FROM agricultural_labors l JOIN labor_supplies ls ON ls.labor_id = l.id JOIN stock_items s ON s.id = ls.stock_item_id
     WHERE l.campaign_id IN (?) AND l.is_voided = 0 GROUP BY l.campaign_id`,
    [campaignIds],
  );
  const [harvests] = await pool.query(
    `SELECT campaign_id, SUM(tn) AS tn, SUM(CASE WHEN destination <> 'VENTA' THEN tn ELSE 0 END) AS tn_kept
     FROM campaign_harvests WHERE campaign_id IN (?) AND is_voided = 0 GROUP BY campaign_id`,
    [campaignIds],
  );
  const [txs] = await pool.query(
    `SELECT campaign_id,
            SUM(CASE WHEN direction = 'INGRESO' THEN amount_usd ELSE 0 END) AS sales,
            SUM(CASE WHEN direction = 'EGRESO' THEN amount_usd ELSE 0 END) AS costs
     FROM financial_transactions WHERE campaign_id IN (?) AND is_voided = 0 AND stock_item_id IS NULL GROUP BY campaign_id`,
    [campaignIds],
  );
  const out = new Map(campaignIds.map((id) => [id, { laborUsd: 0, suppliesUsd: 0, harvestedTn: 0, harvestedTnNotSold: 0, salesUsd: 0, otherCostsUsd: 0 }]));
  for (const r of labor) out.get(r.campaign_id).laborUsd = Number(r.usd);
  for (const r of supplies) out.get(r.campaign_id).suppliesUsd = Number(r.usd);
  for (const r of harvests) Object.assign(out.get(r.campaign_id), { harvestedTn: Number(r.tn), harvestedTnNotSold: Number(r.tn_kept) });
  for (const r of txs) Object.assign(out.get(r.campaign_id), { salesUsd: Number(r.sales), otherCostsUsd: Number(r.costs) });
  return out;
}

export async function getGrossMargins(farmId) {
  const [rows] = await pool.query(
    `SELECT p.id AS plot_id, p.name AS plot_name, p.surface_ha,
            c.id AS campaign_id, c.crop_type, c.season_year, c.status AS campaign_status, c.target_yield_tn_ha,
            c.actual_yield_tn_ha, c.commercial_cost_pct, c.sowing_date, c.harvest_date
     FROM agricultural_plots p
     INNER JOIN agricultural_campaigns c ON p.id = c.plot_id
     WHERE p.farm_id = ? AND c.status <> 'CANCELADO'
     ORDER BY c.season_year DESC, p.name`,
    [farmId],
  );
  const prices = await priceMap(farmId);
  const totals = await campaignTotals(rows.map((r) => r.campaign_id));
  return rows.map((r) => {
    const t = totals.get(r.campaign_id);
    const price = prices.get(r.crop_type) ?? DEFAULT_PRICE_USD_TN;
    const m = campaignMargin({
      surfaceHa: Number(r.surface_ha),
      price,
      targetYieldTnHa: r.target_yield_tn_ha === null ? null : Number(r.target_yield_tn_ha),
      commercialCostPct: r.commercial_cost_pct === null ? null : Number(r.commercial_cost_pct),
      ...t,
    });
    return {
      ...r,
      priceUsdTn: price,
      harvestedTn: r2(t.harvestedTn),
      salesUsd: r2(t.salesUsd),
      laborUsd: r2(t.laborUsd),
      suppliesUsd: r2(t.suppliesUsd),
      otherCostsUsd: r2(t.otherCostsUsd),
      ...m,
      // Compatibilidad con la pantalla y la API anteriores
      total_labor_cost_usd: r2(t.laborUsd),
      total_supplies_cost_usd: r2(t.suppliesUsd),
      referencePriceUsdTn: price,
      projectedIncomeHa: r2(m.projected.incomeUsd / (Number(r.surface_ha) || 1)),
      grossMarginHa: m.projected.marginHa,
      totalGrossMarginUsd: m.projected.marginUsd,
    };
  });
}

// ---------------------------------------------------------------------------
// Campaña: detalle, edición, labores y cosechas
// ---------------------------------------------------------------------------

export async function getCampaignDetail(campaignId) {
  const [[c]] = await pool.query(
    `SELECT c.*, p.name AS plot_name, p.surface_ha, p.farm_id
     FROM agricultural_campaigns c JOIN agricultural_plots p ON p.id = c.plot_id WHERE c.id = ?`,
    [campaignId],
  );
  const [labors] = await pool.query(
    `SELECT l.*, u.full_name AS created_by_name FROM agricultural_labors l LEFT JOIN users u ON u.id = l.created_by
     WHERE l.campaign_id = ? ORDER BY l.labor_date DESC, l.id DESC`,
    [campaignId],
  );
  const [supplies] = labors.length
    ? await pool.query(
        `SELECT ls.labor_id, ls.stock_item_id, s.name, s.unit_of_measure, ls.dose_per_ha, ls.total_quantity,
                COALESCE(ls.unit_cost_usd, s.cost_per_unit_usd) AS unit_cost_usd
         FROM labor_supplies ls JOIN stock_items s ON s.id = ls.stock_item_id WHERE ls.labor_id IN (?)`,
        [labors.map((l) => l.id)],
      )
    : [[]];
  const [harvests] = await pool.query(
    `SELECT h.*, s.name AS stock_item_name, u.full_name AS created_by_name
     FROM campaign_harvests h LEFT JOIN stock_items s ON s.id = h.stock_item_id LEFT JOIN users u ON u.id = h.created_by
     WHERE h.campaign_id = ? ORDER BY h.harvest_date DESC, h.id DESC`,
    [campaignId],
  );
  const [txs] = await pool.query(
    `SELECT t.id, t.tx_date, t.direction, t.category, t.description, t.currency, t.amount, t.amount_usd, t.status, cp.name AS counterparty_name
     FROM financial_transactions t LEFT JOIN counterparties cp ON cp.id = t.counterparty_id
     WHERE t.campaign_id = ? AND t.is_voided = 0 ORDER BY t.tx_date DESC`,
    [campaignId],
  );
  const margin = (await getGrossMargins(c.farm_id)).find((m) => m.campaign_id === campaignId) ?? null;
  return {
    campaign: c,
    labors: labors.map((l) => {
      const its = supplies.filter((s) => s.labor_id === l.id);
      const surface = Number(l.applied_surface_ha ?? c.surface_ha);
      return {
        ...l,
        is_voided: Boolean(l.is_voided),
        supplies: its,
        laborUsd: r2(Number(l.labor_cost_usd_ha) * surface),
        suppliesUsd: r2(its.reduce((a, s) => a + Number(s.total_quantity) * Number(s.unit_cost_usd), 0)),
      };
    }),
    harvests: harvests.map((h) => ({ ...h, is_voided: Boolean(h.is_voided) })),
    transactions: txs,
    margin,
  };
}

export async function updateCampaign(campaignId, changes) {
  const map = {
    cropType: "crop_type",
    seasonYear: "season_year",
    status: "status",
    sowingDate: "sowing_date",
    harvestDate: "harvest_date",
    targetYieldTnHa: "target_yield_tn_ha",
    commercialCostPct: "commercial_cost_pct",
    notes: "notes",
  };
  const sets = [];
  const params = [];
  for (const [k, col] of Object.entries(map)) {
    if (changes[k] === undefined) continue;
    sets.push(`${col} = ?`);
    params.push(changes[k]);
  }
  if (sets.length) await pool.query(`UPDATE agricultural_campaigns SET ${sets.join(", ")} WHERE id = ?`, [...params, campaignId]);
}

/** Anula una labor: los insumos vuelven al galpón y deja de contar en el margen. */
export async function voidLabor(laborId, reason, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[l]] = await conn.query("SELECT * FROM agricultural_labors WHERE id = ? FOR UPDATE", [laborId]);
    if (!l) throw fail("Labor no encontrada", 404);
    if (l.is_voided) throw fail("La labor ya estaba anulada", 409);
    const [supplies] = await conn.query("SELECT stock_item_id, total_quantity FROM labor_supplies WHERE labor_id = ?", [laborId]);
    for (const s of supplies) {
      await applyStockMovement(conn, {
        stockItemId: s.stock_item_id,
        delta: Number(s.total_quantity),
        movementType: "AJUSTE",
        reason: `Anulación de la labor #${laborId}`,
        laborId,
        userId,
      });
    }
    await conn.query("UPDATE agricultural_labors SET is_voided = 1, voided_reason = ?, voided_at = UTC_TIMESTAMP(), voided_by = ? WHERE id = ?", [reason, userId, laborId]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function refreshHarvestTotals(conn, campaignId) {
  const [[c]] = await conn.query(
    `SELECT c.status, p.surface_ha FROM agricultural_campaigns c JOIN agricultural_plots p ON p.id = c.plot_id WHERE c.id = ?`,
    [campaignId],
  );
  const [[h]] = await conn.query(
    "SELECT COALESCE(SUM(tn), 0) AS tn, MAX(harvest_date) AS last FROM campaign_harvests WHERE campaign_id = ? AND is_voided = 0",
    [campaignId],
  );
  const tn = Number(h.tn);
  await conn.query(
    "UPDATE agricultural_campaigns SET actual_yield_tn_ha = ?, harvest_date = ?, status = ? WHERE id = ?",
    [tn > 0 ? r2(tn / Number(c.surface_ha)) : null, h.last, tn > 0 && c.status !== "CANCELADO" ? "COSECHADO" : c.status === "COSECHADO" ? "EN_DESARROLLO" : c.status, campaignId],
  );
}

/**
 * Cosecha (puede ser parcial). Si queda en el campo (galpón o reserva
 * forrajera) entra al stock: a un insumo existente o a uno nuevo, valuado
 * al precio del cultivo.
 */
export async function registerHarvest(campaignId, data, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[c]] = await conn.query(
      `SELECT c.*, p.name AS plot_name, p.farm_id FROM agricultural_campaigns c JOIN agricultural_plots p ON p.id = c.plot_id WHERE c.id = ? FOR UPDATE`,
      [campaignId],
    );
    if (c.status === "CANCELADO") throw fail("La campaña está cancelada");
    let stockItemId = null;
    const toStock = data.destination === "GALPON" || data.destination === "RESERVA_FORRAJERA";
    if (toStock) {
      if (data.stockItemId) {
        const [[item]] = await conn.query("SELECT farm_id, unit_of_measure, category FROM stock_items WHERE id = ?", [data.stockItemId]);
        if (!item || item.farm_id !== c.farm_id) throw fail("El insumo no es de este establecimiento");
        if (!["GRANO", "FORRAJE", "RACION"].includes(item.category)) throw fail("La cosecha solo puede entrar a un insumo de grano, forraje o ración");
        if (kgPerUnit(item.unit_of_measure) === null) throw fail("El insumo tiene que medirse en kg o tn");
        stockItemId = data.stockItemId;
      } else {
        const forage = data.destination === "RESERVA_FORRAJERA" || FORAGE_CROPS.has(c.crop_type);
        const price = (await priceMap(c.farm_id)).get(c.crop_type) ?? DEFAULT_PRICE_USD_TN;
        const [r] = await conn.query(
          `INSERT INTO stock_items (farm_id, name, category, unit_of_measure, current_quantity, cost_per_unit_usd, dry_matter_percent)
           VALUES (?, ?, ?, 'tn', 0, ?, ?)`,
          [c.farm_id, `${forage ? "Reserva" : "Grano"} ${c.crop_type.replaceAll("_", " ").toLowerCase()} ${c.plot_name} ${c.season_year}`.slice(0, 120), forage ? "FORRAJE" : "GRANO", price, data.dryMatterPercent ?? (forage ? 35 : 88)],
        );
        stockItemId = r.insertId;
      }
    }
    const [hr] = await conn.query(
      `INSERT INTO campaign_harvests (campaign_id, harvest_date, tn, destination, stock_item_id, moisture_pct, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [campaignId, data.harvestDate, data.tn, data.destination, stockItemId, data.moisturePct ?? null, data.notes ?? null, userId],
    );
    if (stockItemId) {
      const [[item]] = await conn.query("SELECT unit_of_measure FROM stock_items WHERE id = ?", [stockItemId]);
      const qty = r2((data.tn * 1000) / kgPerUnit(item.unit_of_measure));
      await applyStockMovement(conn, {
        stockItemId,
        delta: qty,
        movementType: "COSECHA",
        reason: `Cosecha ${c.plot_name} ${c.season_year}`,
        harvestId: hr.insertId,
        userId,
      });
    }
    await refreshHarvestTotals(conn, campaignId);
    await conn.commit();
    return { id: hr.insertId, stockItemId };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function voidHarvest(harvestId, reason, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[h]] = await conn.query("SELECT * FROM campaign_harvests WHERE id = ? FOR UPDATE", [harvestId]);
    if (!h) throw fail("Cosecha no encontrada", 404);
    if (h.is_voided) throw fail("La cosecha ya estaba anulada", 409);
    if (h.stock_item_id) {
      const [[item]] = await conn.query("SELECT unit_of_measure FROM stock_items WHERE id = ?", [h.stock_item_id]);
      // Si ya se usó parte, el galpón no alcanza y se avisa (no queda negativo)
      await applyStockMovement(conn, {
        stockItemId: h.stock_item_id,
        delta: -r2((Number(h.tn) * 1000) / kgPerUnit(item.unit_of_measure)),
        movementType: "AJUSTE",
        reason: `Anulación de la cosecha #${harvestId}`,
        harvestId,
        userId,
      });
    }
    await conn.query("UPDATE campaign_harvests SET is_voided = 1, voided_reason = ?, voided_at = UTC_TIMESTAMP(), voided_by = ? WHERE id = ?", [reason, userId, harvestId]);
    await refreshHarvestTotals(conn, h.campaign_id);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
