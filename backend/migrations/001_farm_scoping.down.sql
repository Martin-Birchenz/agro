-- Revierte 001 · Los establecimientos creados a partir de `fields` (si hubo) no se eliminan.
ALTER TABLE animals DROP FOREIGN KEY fk_animals_farm;
ALTER TABLE animals DROP KEY idx_animals_farm, DROP COLUMN farm_id;

ALTER TABLE paddocks DROP FOREIGN KEY fk_paddocks_farm;
ALTER TABLE paddocks DROP KEY idx_paddocks_farm, DROP COLUMN farm_id;

DROP TABLE field_farm_map;
