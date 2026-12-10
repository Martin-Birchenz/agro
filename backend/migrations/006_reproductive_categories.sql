-- 006 · Categorías reproductivas para los indicadores del resumen
--   Vaca servida: en servicio o servida, sin diagnóstico de preñez.
--   Vaca vacía:   diagnóstico de preñez negativo.
-- El tacto se registra como "Cambio de categoría" de Vaca servida a
-- Vaca preñada o a Vaca vacía; de ahí sale el % de preñez del período.
INSERT IGNORE INTO animal_categories (name, ev_coefficient, category_factor, description, stock_group, sex, sort_order) VALUES
  ('Vaca servida', 1.00, 1.00, 'En servicio o servida, sin diagnóstico de preñez', 'VACA_MADRE', 'HEMBRA', 9),
  ('Vaca vacía', 0.80, 1.00, 'Diagnóstico de preñez negativo', 'VACA_MADRE', 'HEMBRA', 13);
