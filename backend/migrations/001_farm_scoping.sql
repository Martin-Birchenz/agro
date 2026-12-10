-- 001 · Unificación de establecimientos
-- La ganadería colgaba de `fields`, una tabla paralela a `farms` sin cliente.
-- Desde ahora potreros y animales pertenecen a un establecimiento (`farms`).
-- `fields` se conserva sin uso para poder revertir; se eliminará más adelante.

-- 1. Tabla de correspondencia campo → establecimiento (queda como registro)
CREATE TABLE field_farm_map (
  field_id INT NOT NULL PRIMARY KEY,
  farm_id INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Coincidencia por nombre ("Establecimiento El Ombú" contiene "El Ombú") o por localidad
INSERT INTO field_farm_map (field_id, farm_id)
SELECT x.field_id, x.farm_id FROM (
  SELECT f.id AS field_id,
    (SELECT fa.id FROM farms fa
      WHERE f.name LIKE CONCAT('%', fa.name, '%') OR fa.location = f.location
      ORDER BY (f.name LIKE CONCAT('%', fa.name, '%')) DESC, fa.id
      LIMIT 1) AS farm_id
  FROM fields f
) x
WHERE x.farm_id IS NOT NULL;

-- Campos sin establecimiento equivalente: se crean como establecimientos del primer cliente
INSERT INTO farms (client_id, name, location, total_surface_ha)
SELECT (SELECT MIN(id) FROM clients), f.name, f.location, f.surface_ha
FROM fields f
WHERE f.id NOT IN (SELECT field_id FROM field_farm_map)
  AND EXISTS (SELECT 1 FROM clients);

INSERT INTO field_farm_map (field_id, farm_id)
SELECT f.id, (SELECT MAX(fa.id) FROM farms fa WHERE fa.name = f.name)
FROM fields f
WHERE f.id NOT IN (SELECT field_id FROM field_farm_map)
  AND EXISTS (SELECT 1 FROM farms fa WHERE fa.name = f.name);

-- 2. Potreros → establecimiento
ALTER TABLE paddocks ADD COLUMN farm_id INT NULL AFTER id;

UPDATE paddocks p
JOIN field_farm_map m ON m.field_id = p.field_id
SET p.farm_id = m.farm_id;

UPDATE paddocks SET farm_id = (SELECT MIN(id) FROM farms) WHERE farm_id IS NULL;

ALTER TABLE paddocks
  MODIFY farm_id INT NOT NULL,
  MODIFY field_id INT NULL,
  ADD KEY idx_paddocks_farm (farm_id),
  ADD CONSTRAINT fk_paddocks_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT;

-- 3. Animales → establecimiento (por potrero, luego por campo, luego el primero del cliente)
ALTER TABLE animals ADD COLUMN farm_id INT NULL AFTER id;

UPDATE animals a
JOIN paddocks p ON p.id = a.paddock_id
SET a.farm_id = p.farm_id, a.updated_at = a.updated_at;

UPDATE animals a
JOIN field_farm_map m ON m.field_id = a.field_id
SET a.farm_id = m.farm_id, a.updated_at = a.updated_at
WHERE a.farm_id IS NULL;

-- (updated_at = updated_at preserva la fecha real de última modificación)
UPDATE animals SET farm_id = (SELECT MIN(id) FROM farms), updated_at = updated_at WHERE farm_id IS NULL;

ALTER TABLE animals
  MODIFY farm_id INT NOT NULL,
  ADD KEY idx_animals_farm (farm_id),
  ADD CONSTRAINT fk_animals_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT;
