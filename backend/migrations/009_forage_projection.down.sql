DROP TABLE herd_scenarios;
DROP TABLE forage_reserve_plans;
ALTER TABLE paddocks DROP FOREIGN KEY fk_paddocks_forage_curve;
ALTER TABLE paddocks DROP KEY fk_paddocks_forage_curve, DROP COLUMN forage_curve_id;
DROP TABLE forage_curves;
