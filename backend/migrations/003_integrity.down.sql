ALTER TABLE agricultural_labors DROP COLUMN applied_surface_ha;
DROP TABLE stock_movements;
DROP TABLE animal_movements;
ALTER TABLE animals DROP COLUMN needs_review;
ALTER TABLE weighings DROP FOREIGN KEY fk_weighings_voided_by;
ALTER TABLE weighings DROP FOREIGN KEY fk_weighings_created_by;
ALTER TABLE weighings
  DROP KEY idx_weighings_valid,
  DROP COLUMN created_by,
  DROP COLUMN voided_by,
  DROP COLUMN voided_at,
  DROP COLUMN voided_reason,
  DROP COLUMN is_voided;
