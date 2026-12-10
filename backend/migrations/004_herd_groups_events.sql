-- 004 · Lotes de hacienda, bitácora de eventos y libro de hacienda
--
-- Modelo:
--   herd_groups      lote/rodeo de un establecimiento (p. ej. "Rodeo de cría"),
--                    ubicado en un potrero.
--   events           todo lo que pasa en el campo, fechado e inmutable
--                    (se anula, no se borra).
--   herd_movements   líneas del libro de hacienda que genera cada evento:
--                    +/- cabezas por lote y categoría. El stock es la suma de
--                    las líneas de eventos no anulados.
--   event_attachments fotos y archivos de un evento.
--
-- La hacienda caravaneada (tabla animals) se sigue individualmente y NO se
-- suma al stock de los lotes.

-- 1. Categorías: agrupación para resúmenes, sexo y orden
ALTER TABLE animal_categories
  ADD COLUMN stock_group ENUM('VACA_MADRE','REPOSICION','CUT','CRIA_AL_PIE','RECRIA','ENGORDE','TORO','OTRO')
    NOT NULL DEFAULT 'OTRO' AFTER category_factor,
  ADD COLUMN sex ENUM('MACHO','HEMBRA','MIXTO') NOT NULL DEFAULT 'MIXTO' AFTER stock_group,
  ADD COLUMN sort_order INT NOT NULL DEFAULT 100 AFTER sex,
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER sort_order;

UPDATE animal_categories SET stock_group = 'RECRIA',     sex = 'MACHO',  sort_order = 60 WHERE name = 'Ternero destetado';
UPDATE animal_categories SET stock_group = 'RECRIA',     sex = 'MACHO',  sort_order = 70 WHERE name = 'Novillito 1-2a';
UPDATE animal_categories SET stock_group = 'ENGORDE',    sex = 'MACHO',  sort_order = 80 WHERE name = 'Novillo >2a';
UPDATE animal_categories SET stock_group = 'ENGORDE',    sex = 'MACHO',  sort_order = 85 WHERE name = 'Novillo pesado terminación';
UPDATE animal_categories SET stock_group = 'REPOSICION', sex = 'HEMBRA', sort_order = 40 WHERE name = 'Vaquillona 1-2a';
UPDATE animal_categories SET stock_group = 'REPOSICION', sex = 'HEMBRA', sort_order = 45 WHERE name = 'Vaquillona 2-3a';
UPDATE animal_categories SET stock_group = 'VACA_MADRE', sex = 'HEMBRA', sort_order = 12 WHERE name = 'Vaca seca';
UPDATE animal_categories SET stock_group = 'VACA_MADRE', sex = 'HEMBRA', sort_order = 11 WHERE name = 'Vaca lactancia';
UPDATE animal_categories SET stock_group = 'TORO',       sex = 'MACHO',  sort_order = 90 WHERE name = 'Toro';

-- EV de las crías al pie = 0: su consumo está incluido en el coeficiente de
-- la vaca en lactancia (1,40). Valores editables por el usuario más adelante.
INSERT IGNORE INTO animal_categories (name, ev_coefficient, category_factor, description, stock_group, sex, sort_order) VALUES
  ('Vaca preñada', 1.00, 1.00, 'Preñez confirmada por tacto o ecografía', 'VACA_MADRE', 'HEMBRA', 10),
  ('Vaca CUT', 0.85, 1.00, 'Cría último ternero / refugo', 'CUT', 'HEMBRA', 20),
  ('Ternero al pie', 0.00, 1.00, 'Macho sin destetar; EV incluida en la vaca en lactancia', 'CRIA_AL_PIE', 'MACHO', 30),
  ('Ternera al pie', 0.00, 1.00, 'Hembra sin destetar; EV incluida en la vaca en lactancia', 'CRIA_AL_PIE', 'HEMBRA', 31),
  ('Ternera destetada', 0.60, 1.00, 'Recría de hembras', 'RECRIA', 'HEMBRA', 61);

-- 2. Lotes de hacienda
CREATE TABLE herd_groups (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  purpose ENUM('CRIA','RECRIA','ENGORDE','FEEDLOT','REPRODUCTORES','OTRO') NOT NULL DEFAULT 'OTRO',
  paddock_id INT NULL,
  notes VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_herd_groups_name (farm_id, name),
  KEY idx_herd_groups_paddock (paddock_id),
  CONSTRAINT fk_herd_groups_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_herd_groups_paddock FOREIGN KEY (paddock_id) REFERENCES paddocks (id) ON DELETE SET NULL,
  CONSTRAINT fk_herd_groups_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Bitácora de eventos
CREATE TABLE events (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  event_type ENUM(
    'NACIMIENTO','MUERTE','INGRESO','EGRESO','CAMBIO_LOTE','DESTETE','CAMBIO_CATEGORIA',
    'RECUENTO','CAMBIO_POTRERO','TRATAMIENTO','MIXER','LLUVIA','APERTURA_PARCELA',
    'CIERRE_PARCELA','NUEVO_POTRERO','PESAJE','NOVEDAD'
  ) NOT NULL,
  occurred_at DATETIME NOT NULL,
  group_id INT NULL,
  to_group_id INT NULL,
  paddock_id INT NULL,
  to_paddock_id INT NULL,
  category_id INT NULL,
  to_category_id INT NULL,
  animal_id INT NULL,
  quantity INT NULL,
  value_numeric DECIMAL(12,2) NULL,
  value_unit VARCHAR(20) NULL,
  stock_item_id INT NULL,
  description TEXT NULL,
  details JSON NULL,
  source ENUM('WEB','BALANZA','SISTEMA','IMPORTACION') NOT NULL DEFAULT 'WEB',
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  is_voided TINYINT(1) NOT NULL DEFAULT 0,
  voided_reason VARCHAR(255) NULL,
  voided_at DATETIME NULL,
  voided_by INT NULL,
  PRIMARY KEY (id),
  KEY idx_events_farm_date (farm_id, occurred_at),
  KEY idx_events_type (farm_id, event_type, occurred_at),
  KEY idx_events_group (group_id, occurred_at),
  KEY idx_events_paddock (paddock_id, occurred_at),
  KEY idx_events_to_paddock (to_paddock_id, occurred_at),
  KEY idx_events_animal (animal_id),
  CONSTRAINT fk_events_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_group FOREIGN KEY (group_id) REFERENCES herd_groups (id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_to_group FOREIGN KEY (to_group_id) REFERENCES herd_groups (id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_paddock FOREIGN KEY (paddock_id) REFERENCES paddocks (id) ON DELETE SET NULL,
  CONSTRAINT fk_events_to_paddock FOREIGN KEY (to_paddock_id) REFERENCES paddocks (id) ON DELETE SET NULL,
  CONSTRAINT fk_events_category FOREIGN KEY (category_id) REFERENCES animal_categories (id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_to_category FOREIGN KEY (to_category_id) REFERENCES animal_categories (id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_animal FOREIGN KEY (animal_id) REFERENCES animals (id) ON DELETE SET NULL,
  CONSTRAINT fk_events_stock_item FOREIGN KEY (stock_item_id) REFERENCES stock_items (id) ON DELETE SET NULL,
  CONSTRAINT fk_events_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_events_voided_by FOREIGN KEY (voided_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Libro de hacienda (líneas generadas por los eventos)
CREATE TABLE herd_movements (
  id INT NOT NULL AUTO_INCREMENT,
  event_id INT NOT NULL,
  group_id INT NOT NULL,
  category_id INT NOT NULL,
  quantity_delta INT NOT NULL,
  PRIMARY KEY (id),
  KEY idx_herd_movements_stock (group_id, category_id),
  KEY idx_herd_movements_event (event_id),
  CONSTRAINT fk_herd_movements_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_herd_movements_group FOREIGN KEY (group_id) REFERENCES herd_groups (id) ON DELETE RESTRICT,
  CONSTRAINT fk_herd_movements_category FOREIGN KEY (category_id) REFERENCES animal_categories (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Adjuntos (fotos, documentos)
CREATE TABLE event_attachments (
  id INT NOT NULL AUTO_INCREMENT,
  event_id INT NOT NULL,
  farm_id INT NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attachments_key (storage_key),
  KEY idx_attachments_event (event_id),
  CONSTRAINT fk_attachments_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_attachments_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_attachments_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Historial: los traslados individuales ya registrados pasan a la bitácora
INSERT INTO events (farm_id, event_type, occurred_at, animal_id, paddock_id, to_paddock_id, quantity, description, source, created_by)
SELECT m.farm_id, 'CAMBIO_POTRERO', m.moved_at, m.animal_id, m.from_paddock_id, m.to_paddock_id, 1,
       COALESCE(m.notes, 'Traslado de animal'), IF(m.created_by IS NULL, 'SISTEMA', 'WEB'), m.created_by
FROM animal_movements m;

-- La bitácora pasa a ser la única fuente de los traslados
DROP TABLE animal_movements;
