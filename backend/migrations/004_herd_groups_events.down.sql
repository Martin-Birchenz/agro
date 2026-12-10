-- Restaura animal_movements a partir de los traslados individuales de la bitácora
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

INSERT INTO animal_movements (animal_id, farm_id, from_paddock_id, to_paddock_id, moved_at, notes, created_by)
SELECT animal_id, farm_id, paddock_id, to_paddock_id, occurred_at, LEFT(description, 255), created_by
FROM events
WHERE event_type = 'CAMBIO_POTRERO' AND animal_id IS NOT NULL AND is_voided = 0;

DROP TABLE event_attachments;
DROP TABLE herd_movements;
DROP TABLE events;
DROP TABLE herd_groups;
DELETE FROM animal_categories
WHERE name IN ('Vaca preñada', 'Vaca CUT', 'Ternero al pie', 'Ternera al pie', 'Ternera destetada')
  AND id NOT IN (SELECT category_id FROM animals);
ALTER TABLE animal_categories
  DROP COLUMN is_active,
  DROP COLUMN sort_order,
  DROP COLUMN sex,
  DROP COLUMN stock_group;
