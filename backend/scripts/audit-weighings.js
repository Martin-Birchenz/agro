/**
 * Auditoría de pesajes históricos.
 *
 * Recorre la serie de cada animal en orden cronológico y detecta:
 *   - lecturas repetidas (mismo instante y mismo peso que una anterior)
 *   - pesajes biológicamente implausibles respecto del anterior válido
 *
 *   npm run weighings:audit              solo informa (no modifica nada)
 *   npm run weighings:audit -- --apply   anula los detectados (no borra) y
 *                                        recalcula GDPV de toda la serie
 */
import { parseArgs } from "node:util";
import pool from "../src/config/db.js";
import {
  calculateGdpvMetrics,
  assessWeighingPlausibility,
} from "../src/services/zootechnics.service.js";

const { values } = parseArgs({ options: { apply: { type: "boolean", default: false } } });

async function main() {
  const [animals] = await pool.query(
    "SELECT id, rfid_tag, target_sale_weight, target_gdpv FROM animals ORDER BY id",
  );
  const findings = [];
  let recomputed = 0;

  for (const animal of animals) {
    const [series] = await pool.query(
      `SELECT id, weight, weighed_at FROM weighings
       WHERE animal_id = ? AND is_voided = 0 ORDER BY weighed_at ASC, id ASC`,
      [animal.id],
    );

    let previous = null;
    for (const w of series) {
      let reason = null;
      if (
        previous &&
        new Date(previous.weighed_at).getTime() === new Date(w.weighed_at).getTime() &&
        Number(previous.weight) === Number(w.weight)
      ) {
        reason = `Lectura repetida del pesaje #${previous.id}`;
      } else {
        const metrics = previous
          ? calculateGdpvMetrics({
              initialWeight: Number(previous.weight),
              finalWeight: Number(w.weight),
              initialDate: previous.weighed_at,
              finalDate: w.weighed_at,
              targetSaleWeight: Number(animal.target_sale_weight),
              targetGdpvKgDay: Number(animal.target_gdpv),
            })
          : null;
        reason = assessWeighingPlausibility({
          weight: Number(w.weight),
          previousWeight: previous ? Number(previous.weight) : null,
          daysElapsed: metrics?.daysElapsed ?? null,
        });
      }

      if (reason) {
        findings.push({ weighingId: w.id, rfid: animal.rfid_tag, weight: Number(w.weight), reason });
        continue; // el siguiente se compara contra el último válido
      }

      if (values.apply) {
        const m = previous
          ? calculateGdpvMetrics({
              initialWeight: Number(previous.weight),
              finalWeight: Number(w.weight),
              initialDate: previous.weighed_at,
              finalDate: w.weighed_at,
              targetSaleWeight: Number(animal.target_sale_weight),
              targetGdpvKgDay: Number(animal.target_gdpv),
            })
          : {};
        await pool.query(
          `UPDATE weighings SET days_elapsed = ?, weight_gain = ?, gdpv_real = ?, gdpv_gap = ?,
             days_to_target_real = ?, days_to_target_objective = ? WHERE id = ?`,
          [
            m.daysElapsed ?? null,
            m.weightGain ?? null,
            m.gdpvReal ?? null,
            m.gdpvGap ?? null,
            m.daysToTargetReal ?? null,
            m.daysToTargetObjective ?? null,
            w.id,
          ],
        );
        recomputed += 1;
      }
      previous = w;
    }
  }

  if (findings.length === 0) {
    console.log("✓ No se encontraron pesajes problemáticos");
  } else {
    console.log(`${findings.length} pesaje(s) problemático(s):`);
    for (const f of findings) {
      console.log(`  #${f.weighingId}  ${f.rfid}  ${f.weight} kg  → ${f.reason}`);
    }
  }

  if (values.apply) {
    for (const f of findings) {
      await pool.query(
        `UPDATE weighings SET is_voided = 1, voided_reason = ?, voided_at = UTC_TIMESTAMP()
         WHERE id = ?`,
        [`Auditoría: ${f.reason}`.slice(0, 255), f.weighingId],
      );
    }
    console.log(`✓ ${findings.length} anulado(s), ${recomputed} pesaje(s) válidos recalculados`);
  } else if (findings.length > 0) {
    console.log("\nNo se modificó nada. Para anularlos: npm run weighings:audit -- --apply");
  }
}

main()
  .catch((error) => {
    console.error("✗", error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
