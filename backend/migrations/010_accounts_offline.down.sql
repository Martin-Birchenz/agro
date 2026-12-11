ALTER TABLE events DROP KEY uq_events_client_id, DROP COLUMN client_id;
DROP TABLE password_resets;
ALTER TABLE users DROP COLUMN must_change_password, DROP COLUMN password_changed_at;
