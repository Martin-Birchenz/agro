-- 010 · Cuentas (recuperación de contraseña) y carga sin conexión
--
-- users.must_change_password   el usuario debe elegir su contraseña al entrar
--                              (alta hecha por el propietario)
-- users.password_changed_at    las sesiones emitidas antes de esta fecha dejan
--                              de valer (cambio o recuperación de contraseña)
-- password_resets              enlaces de un solo uso para elegir contraseña;
--                              se guarda solo el hash del token
-- events.client_id             identificador generado en el celular: si un
--                              registro hecho sin conexión se envía dos veces,
--                              se guarda una sola vez

ALTER TABLE users
  ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active,
  ADD COLUMN password_changed_at DATETIME NULL AFTER must_change_password;

CREATE TABLE password_resets (
  id INT NOT NULL AUTO_INCREMENT,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL,
  purpose ENUM('RECUPERACION','ACTIVACION') NOT NULL DEFAULT 'RECUPERACION',
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_by INT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_password_resets_token (token_hash),
  KEY idx_password_resets_user (user_id, created_at),
  KEY fk_password_resets_creator (created_by),
  CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_password_resets_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE events
  ADD COLUMN client_id VARCHAR(64) NULL AFTER source,
  ADD UNIQUE KEY uq_events_client_id (farm_id, client_id);
