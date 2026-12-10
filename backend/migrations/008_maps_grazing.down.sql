DROP TABLE grazing_plans;
DROP TABLE map_features;
ALTER TABLE agricultural_plots DROP COLUMN geometry;
-- Las parcelas pasan a potreros comunes (sin padre) antes de quitar el tipo
UPDATE paddocks SET paddock_type = 'POTRERO' WHERE paddock_type = 'PARCELA';
ALTER TABLE paddocks DROP FOREIGN KEY fk_paddocks_parent;
ALTER TABLE paddocks
  DROP KEY idx_paddocks_parent,
  DROP COLUMN parent_paddock_id,
  DROP COLUMN resource_type,
  DROP COLUMN resource_detail,
  DROP COLUMN target_rest_days,
  DROP COLUMN geometry,
  DROP COLUMN is_active,
  MODIFY paddock_type ENUM('POTRERO','CORRAL') NOT NULL DEFAULT 'POTRERO';
ALTER TABLE farms
  DROP COLUMN map_center_lat,
  DROP COLUMN map_center_lng,
  DROP COLUMN map_zoom;
