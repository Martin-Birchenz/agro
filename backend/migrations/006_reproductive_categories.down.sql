DELETE FROM animal_categories
WHERE name IN ('Vaca servida', 'Vaca vacía')
  AND id NOT IN (SELECT category_id FROM animals)
  AND id NOT IN (SELECT category_id FROM herd_movements)
  AND id NOT IN (SELECT category_id FROM visit_items WHERE category_id IS NOT NULL);
