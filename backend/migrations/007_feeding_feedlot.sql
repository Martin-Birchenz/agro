-- 007 · Alimentación, recría y feedlot
--
-- diets / diet_ingredients   dieta = mezcla de insumos del galpón en % tal cual
-- feed_loads                 carga de mixer: dieta, kilos totales, % MS y
--                            costo por kg calculados al momento de cargar
-- feed_load_items            kilos reales de cada ingrediente (se descuentan
--                            del galpón como movimiento MIXER)
-- feed_load_deliveries       reparto de la carga a los lotes (consumo por lote)
-- group_weighings            pesada de lote: cabezas pesadas y peso promedio
--
-- Los insumos usados en dietas se miden en kg o tn y pueden tener % de MS.

ALTER TABLE stock_items
  MODIFY category ENUM('SEMILLA','FERTILIZANTE','FITOSANITARIO','VETERINARIA','COMBUSTIBLE','RACION','GRANO','FORRAJE') NOT NULL,
  ADD COLUMN dry_matter_percent DECIMAL(5,2) NULL AFTER cost_per_unit_usd;

ALTER TABLE paddocks
  ADD COLUMN paddock_type ENUM('POTRERO','CORRAL') NOT NULL DEFAULT 'POTRERO' AFTER name;

CREATE TABLE diets (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_diets_name (farm_id, name),
  CONSTRAINT fk_diets_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_diets_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE diet_ingredients (
  id INT NOT NULL AUTO_INCREMENT,
  diet_id INT NOT NULL,
  stock_item_id INT NOT NULL,
  proportion_pct DECIMAL(5,2) NOT NULL,
  position INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_diet_ingredient (diet_id, stock_item_id),
  CONSTRAINT fk_diet_ingredients_diet FOREIGN KEY (diet_id) REFERENCES diets (id) ON DELETE CASCADE,
  CONSTRAINT fk_diet_ingredients_item FOREIGN KEY (stock_item_id) REFERENCES stock_items (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE feed_loads (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  diet_id INT NOT NULL,
  loaded_at DATETIME NOT NULL,
  total_kg DECIMAL(10,2) NOT NULL,
  dry_matter_percent DECIMAL(5,2) NULL,
  cost_per_kg_usd DECIMAL(10,4) NULL,
  notes VARCHAR(500) NULL,
  event_id INT NULL,
  is_voided TINYINT(1) NOT NULL DEFAULT 0,
  voided_reason VARCHAR(255) NULL,
  voided_at DATETIME NULL,
  voided_by INT NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_feed_loads_farm_date (farm_id, loaded_at),
  CONSTRAINT fk_feed_loads_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_feed_loads_diet FOREIGN KEY (diet_id) REFERENCES diets (id) ON DELETE RESTRICT,
  CONSTRAINT fk_feed_loads_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE SET NULL,
  CONSTRAINT fk_feed_loads_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_feed_loads_voided_by FOREIGN KEY (voided_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE feed_load_items (
  id INT NOT NULL AUTO_INCREMENT,
  feed_load_id INT NOT NULL,
  stock_item_id INT NOT NULL,
  planned_kg DECIMAL(10,2) NOT NULL,
  actual_kg DECIMAL(10,2) NOT NULL,
  dry_matter_percent DECIMAL(5,2) NULL,
  cost_per_kg_usd DECIMAL(10,4) NULL,
  PRIMARY KEY (id),
  KEY idx_feed_load_items_load (feed_load_id),
  CONSTRAINT fk_feed_load_items_load FOREIGN KEY (feed_load_id) REFERENCES feed_loads (id) ON DELETE CASCADE,
  CONSTRAINT fk_feed_load_items_item FOREIGN KEY (stock_item_id) REFERENCES stock_items (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE feed_load_deliveries (
  id INT NOT NULL AUTO_INCREMENT,
  feed_load_id INT NOT NULL,
  group_id INT NOT NULL,
  kg DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_deliveries_group (group_id),
  CONSTRAINT fk_deliveries_load FOREIGN KEY (feed_load_id) REFERENCES feed_loads (id) ON DELETE CASCADE,
  CONSTRAINT fk_deliveries_group FOREIGN KEY (group_id) REFERENCES herd_groups (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE group_weighings (
  id INT NOT NULL AUTO_INCREMENT,
  group_id INT NOT NULL,
  weighed_at DATETIME NOT NULL,
  heads_weighed INT NOT NULL,
  avg_weight_kg DECIMAL(7,2) NOT NULL,
  notes VARCHAR(500) NULL,
  event_id INT NULL,
  is_voided TINYINT(1) NOT NULL DEFAULT 0,
  voided_reason VARCHAR(255) NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_group_weighings (group_id, is_voided, weighed_at),
  CONSTRAINT fk_group_weighings_group FOREIGN KEY (group_id) REFERENCES herd_groups (id) ON DELETE RESTRICT,
  CONSTRAINT fk_group_weighings_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE SET NULL,
  CONSTRAINT fk_group_weighings_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Descuentos del galpón por cargas de mixer
ALTER TABLE stock_movements
  MODIFY movement_type ENUM('SALDO_INICIAL','INGRESO','CONSUMO','AJUSTE','LABOR','MIXER') NOT NULL,
  ADD COLUMN feed_load_id INT NULL AFTER labor_id,
  ADD CONSTRAINT fk_stock_movements_feed_load FOREIGN KEY (feed_load_id) REFERENCES feed_loads (id) ON DELETE SET NULL;
