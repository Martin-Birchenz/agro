-- 009 · Cadena forrajera y proyección del rodeo
--
-- forage_curves          tasa de crecimiento de cada recurso forrajero, en kg MS/ha/día
--                        para cada mes (enero a diciembre). Las de farm_id NULL son
--                        valores de referencia del sistema (solo lectura); cada campo
--                        puede crear las suyas.
-- paddocks.forage_curve_id  curva usada para estimar la oferta del potrero
-- forage_reserve_plans   reservas planificadas (silo, rollos, grano), opcionalmente
--                        ligadas a un lote agrícola: entran a la oferta en su mes
-- herd_scenarios         escenarios de proyección del rodeo (parámetros en JSON)

CREATE TABLE forage_curves (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NULL,
  name VARCHAR(100) NOT NULL,
  resource_type ENUM('PASTURA','VERDEO','CAMPO_NATURAL','MONTE','CANADA','RASTROJO','OTRO') NOT NULL,
  monthly_growth JSON NOT NULL,
  notes VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_forage_curves_farm (farm_id, is_active),
  CONSTRAINT fk_forage_curves_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_forage_curves_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Valores orientativos para la región pampeana húmeda (Entre Ríos, sur de Santa Fe,
-- norte de Buenos Aires). Cada productor debe ajustarlos a su zona y manejo.
INSERT INTO forage_curves (farm_id, name, resource_type, monthly_growth, notes) VALUES
  (NULL, 'Pastura base alfalfa', 'PASTURA', '[45,40,32,20,10,6,6,12,30,48,55,50]', 'Referencia: alfalfa en producción, sin limitación hídrica severa'),
  (NULL, 'Pastura base gramíneas (festuca)', 'PASTURA', '[18,18,25,28,18,10,10,18,35,40,30,22]', 'Referencia: festuca-trébol, pico de otoño y primavera'),
  (NULL, 'Verdeo de invierno (avena, raigrás)', 'VERDEO', '[0,0,8,25,28,18,16,25,35,22,0,0]', 'Referencia: siembra en marzo, uso de abril a octubre'),
  (NULL, 'Verdeo de verano (sorgo, moha)', 'VERDEO', '[75,70,40,10,0,0,0,0,0,0,20,60]', 'Referencia: siembra en octubre-noviembre, uso de diciembre a abril'),
  (NULL, 'Campo natural', 'CAMPO_NATURAL', '[22,20,16,10,5,3,3,6,12,20,24,24]', 'Referencia: pastizal natural, crecimiento estival'),
  (NULL, 'Monte', 'MONTE', '[10,9,7,5,3,2,2,3,6,9,11,11]', 'Referencia: aprovechamiento bajo monte'),
  (NULL, 'Cañada / bajo', 'CANADA', '[28,26,20,12,6,4,4,8,15,24,30,30]', 'Referencia: bajos con mayor humedad'),
  (NULL, 'Rastrojo', 'RASTROJO', '[0,0,0,12,12,8,4,0,0,0,0,0]', 'Referencia: rastrojo de cosecha gruesa, uso de abril a julio');

ALTER TABLE paddocks
  ADD COLUMN forage_curve_id INT NULL AFTER resource_detail,
  ADD KEY fk_paddocks_forage_curve (forage_curve_id),
  ADD CONSTRAINT fk_paddocks_forage_curve FOREIGN KEY (forage_curve_id) REFERENCES forage_curves (id) ON DELETE SET NULL;

CREATE TABLE forage_reserve_plans (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  name VARCHAR(120) NOT NULL,
  reserve_type ENUM('SILO','ROLLO','GRANO','HENO','OTRO') NOT NULL,
  available_month CHAR(7) NOT NULL,
  dm_kg DECIMAL(12,0) NOT NULL,
  plot_id INT NULL,
  notes VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_reserve_plans_farm (farm_id, is_active, available_month),
  KEY fk_reserve_plans_plot (plot_id),
  KEY fk_reserve_plans_user (created_by),
  CONSTRAINT fk_reserve_plans_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_reserve_plans_plot FOREIGN KEY (plot_id) REFERENCES agricultural_plots (id) ON DELETE SET NULL,
  CONSTRAINT fk_reserve_plans_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE herd_scenarios (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  params JSON NOT NULL,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_herd_scenarios_name (farm_id, name),
  KEY fk_herd_scenarios_user (created_by),
  CONSTRAINT fk_herd_scenarios_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_herd_scenarios_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
