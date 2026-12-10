-- 008 · Mapas, potreros y pastoreo
--
-- Las formas se guardan como GeoJSON (coordenadas WGS84, [longitud, latitud]):
-- es el formato que usan los mapas web, los SIG y los servicios satelitales.
--
-- farms              vista inicial del mapa (centro y zoom)
-- paddocks           forma, parcela dentro de un potrero (parent_paddock_id),
--                    recurso forrajero, descanso objetivo, baja lógica
-- agricultural_plots forma del lote agrícola
-- map_features       aguadas, instalaciones, caminos, alambrados
-- grazing_plans      rotación planificada: qué lote entra a qué potrero y cuándo

ALTER TABLE farms
  ADD COLUMN map_center_lat DECIMAL(9,6) NULL,
  ADD COLUMN map_center_lng DECIMAL(9,6) NULL,
  ADD COLUMN map_zoom TINYINT NULL;

ALTER TABLE paddocks
  MODIFY paddock_type ENUM('POTRERO','CORRAL','PARCELA') NOT NULL DEFAULT 'POTRERO',
  ADD COLUMN parent_paddock_id INT NULL AFTER farm_id,
  ADD COLUMN resource_type ENUM('PASTURA','VERDEO','CAMPO_NATURAL','MONTE','CANADA','RASTROJO','OTRO') NULL AFTER surface_ha,
  ADD COLUMN resource_detail VARCHAR(100) NULL AFTER resource_type,
  ADD COLUMN target_rest_days SMALLINT NULL AFTER grazing_efficiency_percent,
  ADD COLUMN geometry JSON NULL,
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1,
  ADD KEY idx_paddocks_parent (parent_paddock_id),
  ADD CONSTRAINT fk_paddocks_parent FOREIGN KEY (parent_paddock_id) REFERENCES paddocks (id) ON DELETE RESTRICT;

ALTER TABLE agricultural_plots
  ADD COLUMN geometry JSON NULL;

CREATE TABLE map_features (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  feature_type ENUM('AGUADA','INSTALACION','CAMINO','ALAMBRADO','OTRO') NOT NULL,
  name VARCHAR(120) NOT NULL,
  notes VARCHAR(500) NULL,
  geometry JSON NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_map_features_farm (farm_id, is_active),
  CONSTRAINT fk_map_features_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_map_features_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE grazing_plans (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  group_id INT NOT NULL,
  paddock_id INT NOT NULL,
  planned_start DATE NOT NULL,
  planned_days SMALLINT NOT NULL,
  status ENUM('PLANIFICADA','CUMPLIDA','CANCELADA') NOT NULL DEFAULT 'PLANIFICADA',
  notes VARCHAR(500) NULL,
  executed_event_id INT NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_grazing_plans_farm (farm_id, status, planned_start),
  KEY idx_grazing_plans_group (group_id, planned_start),
  KEY fk_grazing_plans_paddock (paddock_id),
  KEY fk_grazing_plans_event (executed_event_id),
  KEY fk_grazing_plans_user (created_by),
  CONSTRAINT fk_grazing_plans_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_grazing_plans_group FOREIGN KEY (group_id) REFERENCES herd_groups (id) ON DELETE RESTRICT,
  CONSTRAINT fk_grazing_plans_paddock FOREIGN KEY (paddock_id) REFERENCES paddocks (id) ON DELETE RESTRICT,
  CONSTRAINT fk_grazing_plans_event FOREIGN KEY (executed_event_id) REFERENCES events (id) ON DELETE SET NULL,
  CONSTRAINT fk_grazing_plans_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
