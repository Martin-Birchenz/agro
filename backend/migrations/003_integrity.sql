-- 003 · Trazabilidad e integridad de datos

-- 1. Pesajes anulables: un pesaje erróneo no se borra, se anula con motivo
--    y deja de participar en los cálculos.
ALTER TABLE weighings
  ADD COLUMN is_voided TINYINT(1) NOT NULL DEFAULT 0 AFTER days_to_target_objective,
  ADD COLUMN voided_reason VARCHAR(255) NULL AFTER is_voided,
  ADD COLUMN voided_at DATETIME NULL AFTER voided_reason,
  ADD COLUMN voided_by INT NULL AFTER voided_at,
  ADD COLUMN created_by INT NULL AFTER voided_by,
  ADD KEY idx_weighings_valid (animal_id, is_voided, weighed_at),
  ADD CONSTRAINT fk_weighings_voided_by FOREIGN KEY (voided_by) REFERENCES users (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_weighings_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL;

-- 2. Animales creados automáticamente por un dispositivo quedan marcados para revisar
ALTER TABLE animals
  ADD COLUMN needs_review TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active;

-- 3. Historial de traslados entre potreros
CREATE TABLE animal_movements (
  id INT NOT NULL AUTO_INCREMENT,
  animal_id INT NOT NULL,
  farm_id INT NOT NULL,
  from_paddock_id INT NULL,
  to_paddock_id INT NULL,
  moved_at DATETIME NOT NULL,
  notes VARCHAR(255) NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_movements_animal (animal_id, moved_at),
  KEY idx_movements_to (to_paddock_id, moved_at),
  KEY idx_movements_from (from_paddock_id, moved_at),
  CONSTRAINT fk_movements_animal FOREIGN KEY (animal_id) REFERENCES animals (id) ON DELETE CASCADE,
  CONSTRAINT fk_movements_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_movements_from FOREIGN KEY (from_paddock_id) REFERENCES paddocks (id) ON DELETE SET NULL,
  CONSTRAINT fk_movements_to FOREIGN KEY (to_paddock_id) REFERENCES paddocks (id) ON DELETE SET NULL,
  CONSTRAINT fk_movements_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ubicación actual de cada animal como punto de partida del historial
INSERT INTO animal_movements (animal_id, farm_id, from_paddock_id, to_paddock_id, moved_at, notes)
SELECT id, farm_id, NULL, paddock_id, COALESCE(updated_at, created_at, UTC_TIMESTAMP()), 'Ubicación inicial (migración 003)'
FROM animals
WHERE paddock_id IS NOT NULL;

-- 4. Libro de movimientos de insumos
CREATE TABLE stock_movements (
  id INT NOT NULL AUTO_INCREMENT,
  stock_item_id INT NOT NULL,
  movement_type ENUM('SALDO_INICIAL','INGRESO','CONSUMO','AJUSTE','LABOR') NOT NULL,
  quantity_delta DECIMAL(12,2) NOT NULL,
  quantity_after DECIMAL(12,2) NOT NULL,
  reason VARCHAR(255) NULL,
  labor_id INT NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_stock_movements_item (stock_item_id, created_at),
  CONSTRAINT fk_stock_movements_item FOREIGN KEY (stock_item_id) REFERENCES stock_items (id) ON DELETE CASCADE,
  CONSTRAINT fk_stock_movements_labor FOREIGN KEY (labor_id) REFERENCES agricultural_labors (id) ON DELETE SET NULL,
  CONSTRAINT fk_stock_movements_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO stock_movements (stock_item_id, movement_type, quantity_delta, quantity_after, reason)
SELECT id, 'SALDO_INICIAL', current_quantity, current_quantity, 'Saldo al crear el libro de movimientos (migración 003)'
FROM stock_items;

-- 5. Superficie efectivamente trabajada en cada labor (antes se perdía)
ALTER TABLE agricultural_labors
  ADD COLUMN applied_surface_ha DECIMAL(8,2) NULL AFTER labor_date;
