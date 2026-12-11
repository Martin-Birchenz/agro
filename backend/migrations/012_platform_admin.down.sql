DROP TABLE platform_audit;
ALTER TABLE clients
  DROP COLUMN is_active, DROP COLUMN suspended_at, DROP COLUMN suspension_reason, DROP COLUMN notes;
ALTER TABLE users DROP COLUMN is_platform_admin;
