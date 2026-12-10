import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { applyStockMovement } from "./admin.service.js";
import {
  REFERENCE_PRICES_USD_TN,
  DEFAULT_PRICE_USD_TN,
} from "../config/marketPrices.js";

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
     (plot_id, crop_type, season_year, status, sowing_date, target_yield_tn_ha)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      data.plotId,
      data.cropType,
      data.seasonYear,
      data.status,
      data.sowingDate || null,
      data.targetYieldTnHa ?? null,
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
       (campaign_id, labor_type, labor_date, applied_surface_ha, contractor_name, labor_cost_usd_ha, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        data.campaignId,
        data.laborType,
        data.laborDate || new Date().toISOString().slice(0, 10),
        appliedSurfaceHa,
        data.contractorName || null,
        data.laborCostUsdHa,
        data.notes || null,
      ],
    );
    const laborId = laborResult.insertId;

    for (const item of data.supplies) {
      const [owner] = await connection.query(
        "SELECT farm_id FROM stock_items WHERE id = ?",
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
        `INSERT INTO labor_supplies (labor_id, stock_item_id, dose_per_ha, total_quantity)
         VALUES (?, ?, ?, ?)`,
        [laborId, item.stockItemId, item.dosePerHa, totalQty],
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

/**
 * Margen bruto proyectado por campaña.
 * Labores e insumos se agregan en subconsultas separadas: unirlos en un
 * solo JOIN multiplicaba el costo de cada labor por su cantidad de insumos.
 */
export async function getGrossMargins(farmId) {
  const [rows] = await pool.query(
    `SELECT
       p.id AS plot_id, p.name AS plot_name, p.surface_ha,
       c.id AS campaign_id, c.crop_type, c.season_year, c.target_yield_tn_ha,
       COALESCE(lc.total_labor_cost_usd, 0) AS total_labor_cost_usd,
       COALESCE(sc.total_supplies_cost_usd, 0) AS total_supplies_cost_usd
     FROM agricultural_plots p
     INNER JOIN agricultural_campaigns c ON p.id = c.plot_id
     LEFT JOIN (
       SELECT l.campaign_id,
              SUM(l.labor_cost_usd_ha * COALESCE(l.applied_surface_ha, p2.surface_ha)) AS total_labor_cost_usd
       FROM agricultural_labors l
       JOIN agricultural_campaigns c2 ON c2.id = l.campaign_id
       JOIN agricultural_plots p2 ON p2.id = c2.plot_id
       GROUP BY l.campaign_id
     ) lc ON lc.campaign_id = c.id
     LEFT JOIN (
       SELECT l.campaign_id, SUM(ls.total_quantity * s.cost_per_unit_usd) AS total_supplies_cost_usd
       FROM agricultural_labors l
       JOIN labor_supplies ls ON ls.labor_id = l.id
       JOIN stock_items s ON s.id = ls.stock_item_id
       GROUP BY l.campaign_id
     ) sc ON sc.campaign_id = c.id
     WHERE p.farm_id = ?
     ORDER BY p.id ASC`,
    [farmId],
  );

  return rows.map((r) => {
    const surface = Number(r.surface_ha) || 1;
    const totalCostUsd =
      Number(r.total_labor_cost_usd) + Number(r.total_supplies_cost_usd);
    const costPerHa = totalCostUsd / surface;
    const pricePerTn = REFERENCE_PRICES_USD_TN[r.crop_type] ?? DEFAULT_PRICE_USD_TN;
    const projectedIncomeHa = (Number(r.target_yield_tn_ha) || 0) * pricePerTn;
    const grossMarginHa = projectedIncomeHa - costPerHa;

    return {
      ...r,
      referencePriceUsdTn: pricePerTn,
      costPerHa: Number(costPerHa.toFixed(2)),
      projectedIncomeHa: Number(projectedIncomeHa.toFixed(2)),
      grossMarginHa: Number(grossMarginHa.toFixed(2)),
      totalGrossMarginUsd: Number((grossMarginHa * surface).toFixed(2)),
    };
  });
}
