/**
 * Fragmentos SQL compartidos.
 *
 * Último pesaje VÁLIDO (no anulado) de cada animal. Se usa como tabla
 * derivada con LEFT JOIN para que la hacienda sin pesajes siga contando.
 */
export const LATEST_VALID_WEIGHING = `
  SELECT w1.animal_id, w1.weight, w1.gdpv_real, w1.days_to_target_real, w1.weighed_at
  FROM weighings w1
  WHERE w1.is_voided = 0
    AND w1.id = (
      SELECT w2.id FROM weighings w2
      WHERE w2.animal_id = w1.animal_id AND w2.is_voided = 0
      ORDER BY w2.weighed_at DESC, w2.id DESC
      LIMIT 1
    )
`;
