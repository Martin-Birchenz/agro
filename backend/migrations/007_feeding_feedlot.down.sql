ALTER TABLE stock_movements DROP FOREIGN KEY fk_stock_movements_feed_load;
ALTER TABLE stock_movements DROP COLUMN feed_load_id;
UPDATE stock_movements SET movement_type = 'CONSUMO' WHERE movement_type = 'MIXER';
ALTER TABLE stock_movements
  MODIFY movement_type ENUM('SALDO_INICIAL','INGRESO','CONSUMO','AJUSTE','LABOR') NOT NULL;
DROP TABLE group_weighings;
DROP TABLE feed_load_deliveries;
DROP TABLE feed_load_items;
DROP TABLE feed_loads;
DROP TABLE diet_ingredients;
DROP TABLE diets;
ALTER TABLE paddocks DROP COLUMN paddock_type;
UPDATE stock_items SET category = 'RACION' WHERE category IN ('GRANO','FORRAJE');
ALTER TABLE stock_items
  DROP COLUMN dry_matter_percent,
  MODIFY category ENUM('SEMILLA','FERTILIZANTE','FITOSANITARIO','VETERINARIA','COMBUSTIBLE','RACION') NOT NULL;
