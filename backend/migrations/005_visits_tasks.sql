-- 005 · Recorridas veterinarias y gestión de tareas
--
-- visits        una recorrida por establecimiento y fecha, editable.
-- visit_items   filas de cada sección de la recorrida. Columnas comunes; qué
--               columnas usa cada sección lo valida la API (visit.schema.js):
--                 STOCK            categoría, lote, cantidad
--                 PASTOREO         recurso (kind), potrero/descripción, ha, cabezas
--                 FEEDLOT          corral (label), categoría, cabezas
--                 RESERVAS         tipo (kind), descripción, cantidad + unidad
--                 TRABAJO_GANADERO tipo (kind), detalle, lote/categoría, fecha prevista
--                 TRABAJO_AGRICOLA tipo (kind), cultivo/variedad, lote agrícola o potrero, ha, fecha
--                 VENTAS           categoría, cantidad, período (kind), fecha estimada
--                 NOVEDADES        área (kind), detalle
-- tasks         tareas pendientes y planificadas; pueden nacer de un
--               "próximo trabajo" de una recorrida y cerrarse con un evento.

CREATE TABLE visits (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  visited_at DATETIME NOT NULL,
  visitor_name VARCHAR(120) NULL,
  status ENUM('BORRADOR','FINALIZADA') NOT NULL DEFAULT 'BORRADOR',
  general_notes TEXT NULL,
  stock_applied_at DATETIME NULL,
  created_by INT NULL,
  updated_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_visits_farm_date (farm_id, visited_at),
  CONSTRAINT fk_visits_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_visits_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE visit_items (
  id INT NOT NULL AUTO_INCREMENT,
  visit_id INT NOT NULL,
  section ENUM('STOCK','PASTOREO','FEEDLOT','RESERVAS','TRABAJO_GANADERO','TRABAJO_AGRICOLA','VENTAS','NOVEDADES') NOT NULL,
  position INT NOT NULL DEFAULT 0,
  kind VARCHAR(30) NULL,
  category_id INT NULL,
  group_id INT NULL,
  paddock_id INT NULL,
  plot_id INT NULL,
  label VARCHAR(150) NULL,
  quantity DECIMAL(12,2) NULL,
  unit VARCHAR(20) NULL,
  surface_ha DECIMAL(10,2) NULL,
  planned_date DATE NULL,
  notes VARCHAR(1000) NULL,
  PRIMARY KEY (id),
  KEY idx_visit_items_visit (visit_id, section, position),
  CONSTRAINT fk_visit_items_visit FOREIGN KEY (visit_id) REFERENCES visits (id) ON DELETE CASCADE,
  CONSTRAINT fk_visit_items_category FOREIGN KEY (category_id) REFERENCES animal_categories (id) ON DELETE RESTRICT,
  CONSTRAINT fk_visit_items_group FOREIGN KEY (group_id) REFERENCES herd_groups (id) ON DELETE SET NULL,
  CONSTRAINT fk_visit_items_paddock FOREIGN KEY (paddock_id) REFERENCES paddocks (id) ON DELETE SET NULL,
  CONSTRAINT fk_visit_items_plot FOREIGN KEY (plot_id) REFERENCES agricultural_plots (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tasks (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  title VARCHAR(150) NOT NULL,
  description TEXT NULL,
  task_type ENUM('GANADERA','AGRICOLA','SANIDAD','INFRAESTRUCTURA','PASTURAS','SIEMBRA','RECRIA','MIXER','CAMBIO_PARCELA','CONSULTA','OTRO') NOT NULL DEFAULT 'OTRO',
  priority ENUM('BAJA','MEDIA','ALTA','URGENTE') NOT NULL DEFAULT 'MEDIA',
  status ENUM('PENDIENTE','EN_CURSO','COMPLETADA','CANCELADA') NOT NULL DEFAULT 'PENDIENTE',
  due_date DATE NULL,
  assignee_user_id INT NULL,
  assignee_name VARCHAR(120) NULL,
  group_id INT NULL,
  paddock_id INT NULL,
  visit_id INT NULL,
  visit_item_id INT NULL,
  completion_event_id INT NULL,
  completion_notes VARCHAR(1000) NULL,
  completed_at DATETIME NULL,
  completed_by INT NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tasks_visit_item (visit_item_id),
  KEY idx_tasks_farm_status (farm_id, status, due_date),
  KEY idx_tasks_assignee (assignee_user_id, status),
  CONSTRAINT fk_tasks_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT,
  CONSTRAINT fk_tasks_assignee FOREIGN KEY (assignee_user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_group FOREIGN KEY (group_id) REFERENCES herd_groups (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_paddock FOREIGN KEY (paddock_id) REFERENCES paddocks (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_visit FOREIGN KEY (visit_id) REFERENCES visits (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_visit_item FOREIGN KEY (visit_item_id) REFERENCES visit_items (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_event FOREIGN KEY (completion_event_id) REFERENCES events (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_completed_by FOREIGN KEY (completed_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
