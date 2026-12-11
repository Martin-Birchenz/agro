ALTER TABLE stock_movements DROP FOREIGN KEY fk_stock_movements_tx;
ALTER TABLE stock_movements DROP FOREIGN KEY fk_stock_movements_harvest;
ALTER TABLE stock_movements DROP COLUMN transaction_id, DROP COLUMN harvest_id;
UPDATE stock_movements SET movement_type = 'INGRESO' WHERE movement_type IN ('COMPRA','COSECHA');
ALTER TABLE stock_movements
  MODIFY movement_type ENUM('SALDO_INICIAL','INGRESO','CONSUMO','AJUSTE','LABOR','MIXER') NOT NULL;
ALTER TABLE labor_supplies DROP COLUMN unit_cost_usd;
ALTER TABLE agricultural_labors DROP FOREIGN KEY fk_labors_voided_by;
ALTER TABLE agricultural_labors DROP FOREIGN KEY fk_labors_created_by;
ALTER TABLE agricultural_labors
  DROP COLUMN is_voided, DROP COLUMN voided_reason, DROP COLUMN voided_at, DROP COLUMN voided_by, DROP COLUMN created_by;
DROP TABLE livestock_valuations;
DROP TABLE crop_prices;
DROP TABLE financial_transactions;
DROP TABLE campaign_harvests;
UPDATE agricultural_campaigns SET crop_type = 'MAIZ' WHERE crop_type = 'MAIZ_SILO';
UPDATE agricultural_campaigns SET crop_type = 'SORGO' WHERE crop_type = 'SORGO_FORRAJERO';
UPDATE agricultural_campaigns SET crop_type = 'CEBADA' WHERE crop_type IN ('AVENA','PASTURA');
ALTER TABLE agricultural_campaigns
  DROP COLUMN commercial_cost_pct, DROP COLUMN notes,
  MODIFY crop_type ENUM('SOJA_1RA','SOJA_2DA','MAIZ','TRIGO','GIRASOL','SORGO','CEBADA') NOT NULL;
DROP TABLE counterparties;
DROP TABLE exchange_rates;
