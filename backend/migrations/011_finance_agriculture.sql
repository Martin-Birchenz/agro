-- 011 · Administración económica y cierre de campañas agrícolas
--
-- exchange_rates          tipo de cambio (pesos por dólar) cargado por la organización
-- counterparties          proveedores y clientes de la organización
-- financial_transactions  ingresos y egresos. Se guardan en la moneda original,
--                         con el tipo de cambio usado y el importe en USD. Pueden
--                         quedar pendientes (cuenta corriente) y vincularse a un
--                         evento de hacienda, una campaña o una compra de insumos.
-- crop_prices             precio por cultivo (USD/tn) de cada campo
-- livestock_valuations    valor por cabeza de cada categoría (para valuar el stock)
-- campaign_harvests       cosechas de una campaña (pueden ser parciales)
-- Labores anulables; costo de los insumos congelado al aplicarlos.

CREATE TABLE exchange_rates (
  id INT NOT NULL AUTO_INCREMENT,
  client_id INT NOT NULL,
  rate_date DATE NOT NULL,
  ars_per_usd DECIMAL(12,4) NOT NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_exchange_rates_day (client_id, rate_date),
  KEY fk_exchange_rates_user (created_by),
  CONSTRAINT fk_exchange_rates_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE,
  CONSTRAINT fk_exchange_rates_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE counterparties (
  id INT NOT NULL AUTO_INCREMENT,
  client_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  kind ENUM('CLIENTE','PROVEEDOR','AMBOS') NOT NULL DEFAULT 'PROVEEDOR',
  tax_id VARCHAR(20) NULL,
  phone VARCHAR(50) NULL,
  email VARCHAR(150) NULL,
  notes VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_counterparties_name (client_id, name),
  CONSTRAINT fk_counterparties_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE agricultural_campaigns
  MODIFY crop_type ENUM('SOJA_1RA','SOJA_2DA','MAIZ','TRIGO','GIRASOL','SORGO','CEBADA','MAIZ_SILO','SORGO_FORRAJERO','AVENA','PASTURA') NOT NULL,
  ADD COLUMN commercial_cost_pct DECIMAL(5,2) NULL AFTER actual_yield_tn_ha,
  ADD COLUMN notes VARCHAR(1000) NULL;

CREATE TABLE campaign_harvests (
  id INT NOT NULL AUTO_INCREMENT,
  campaign_id INT NOT NULL,
  harvest_date DATE NOT NULL,
  tn DECIMAL(12,2) NOT NULL,
  destination ENUM('VENTA','ACOPIO','GALPON','RESERVA_FORRAJERA') NOT NULL,
  stock_item_id INT NULL,
  moisture_pct DECIMAL(5,2) NULL,
  notes VARCHAR(500) NULL,
  is_voided TINYINT(1) NOT NULL DEFAULT 0,
  voided_reason VARCHAR(255) NULL,
  voided_at DATETIME NULL,
  voided_by INT NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_harvests_campaign (campaign_id),
  KEY fk_harvests_stock (stock_item_id),
  KEY fk_harvests_user (created_by),
  KEY fk_harvests_voided_by (voided_by),
  CONSTRAINT fk_harvests_campaign FOREIGN KEY (campaign_id) REFERENCES agricultural_campaigns (id) ON DELETE CASCADE,
  CONSTRAINT fk_harvests_stock FOREIGN KEY (stock_item_id) REFERENCES stock_items (id) ON DELETE SET NULL,
  CONSTRAINT fk_harvests_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_harvests_voided_by FOREIGN KEY (voided_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE financial_transactions (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  tx_date DATE NOT NULL,
  direction ENUM('INGRESO','EGRESO') NOT NULL,
  category VARCHAR(40) NOT NULL,
  activity ENUM('GANADERIA','AGRICULTURA','GENERAL') NOT NULL DEFAULT 'GENERAL',
  description VARCHAR(255) NULL,
  counterparty_id INT NULL,
  currency ENUM('ARS','USD') NOT NULL,
  amount DECIMAL(16,2) NOT NULL,
  exchange_rate DECIMAL(12,4) NULL,
  amount_usd DECIMAL(16,2) NOT NULL,
  status ENUM('PAGADO','PENDIENTE') NOT NULL DEFAULT 'PAGADO',
  due_date DATE NULL,
  paid_date DATE NULL,
  document_number VARCHAR(60) NULL,
  event_id INT NULL,
  campaign_id INT NULL,
  stock_item_id INT NULL,
  stock_quantity DECIMAL(12,2) NULL,
  is_voided TINYINT(1) NOT NULL DEFAULT 0,
  voided_reason VARCHAR(255) NULL,
  voided_at DATETIME NULL,
  voided_by INT NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_tx_farm_date (farm_id, is_voided, tx_date),
  KEY idx_tx_pending (farm_id, status, due_date),
  KEY idx_tx_counterparty (counterparty_id),
  KEY fk_tx_event (event_id),
  KEY fk_tx_campaign (campaign_id),
  KEY fk_tx_stock (stock_item_id),
  KEY fk_tx_user (created_by),
  KEY fk_tx_voided_by (voided_by),
  CONSTRAINT fk_tx_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_tx_counterparty FOREIGN KEY (counterparty_id) REFERENCES counterparties (id) ON DELETE SET NULL,
  CONSTRAINT fk_tx_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE SET NULL,
  CONSTRAINT fk_tx_campaign FOREIGN KEY (campaign_id) REFERENCES agricultural_campaigns (id) ON DELETE SET NULL,
  CONSTRAINT fk_tx_stock FOREIGN KEY (stock_item_id) REFERENCES stock_items (id) ON DELETE SET NULL,
  CONSTRAINT fk_tx_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_tx_voided_by FOREIGN KEY (voided_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE crop_prices (
  farm_id INT NOT NULL,
  crop_type VARCHAR(20) NOT NULL,
  usd_per_tn DECIMAL(10,2) NOT NULL,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (farm_id, crop_type),
  CONSTRAINT fk_crop_prices_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE livestock_valuations (
  farm_id INT NOT NULL,
  category_id INT NOT NULL,
  usd_per_head DECIMAL(10,2) NOT NULL,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (farm_id, category_id),
  CONSTRAINT fk_valuations_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE CASCADE,
  CONSTRAINT fk_valuations_category FOREIGN KEY (category_id) REFERENCES animal_categories (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE agricultural_labors
  ADD COLUMN is_voided TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN voided_reason VARCHAR(255) NULL,
  ADD COLUMN voided_at DATETIME NULL,
  ADD COLUMN voided_by INT NULL,
  ADD COLUMN created_by INT NULL,
  ADD CONSTRAINT fk_labors_voided_by FOREIGN KEY (voided_by) REFERENCES users (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_labors_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL;

-- Costo del insumo al momento de aplicarlo (las labores existentes toman el costo actual)
ALTER TABLE labor_supplies ADD COLUMN unit_cost_usd DECIMAL(12,4) NULL;
UPDATE labor_supplies ls JOIN stock_items s ON s.id = ls.stock_item_id
  SET ls.unit_cost_usd = s.cost_per_unit_usd
  WHERE ls.id > 0;

ALTER TABLE stock_movements
  MODIFY movement_type ENUM('SALDO_INICIAL','INGRESO','CONSUMO','AJUSTE','LABOR','MIXER','COMPRA','COSECHA') NOT NULL,
  ADD COLUMN transaction_id INT NULL,
  ADD COLUMN harvest_id INT NULL,
  ADD CONSTRAINT fk_stock_movements_tx FOREIGN KEY (transaction_id) REFERENCES financial_transactions (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_stock_movements_harvest FOREIGN KEY (harvest_id) REFERENCES campaign_harvests (id) ON DELETE SET NULL;
