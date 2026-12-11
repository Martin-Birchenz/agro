-- 012 · Administración de la plataforma (super admin)
--
-- users.is_platform_admin   cuenta que administra toda la plataforma: ve y
--                           gestiona todas las organizaciones y usuarios
-- clients.is_active         organización suspendida: sus usuarios no ven sus
--                           campos (los datos se conservan)
-- clients.cuit              pasa a ser opcional (una organización nueva puede
--                           darse de alta antes de tener el dato)
-- platform_audit            registro de lo que hace un administrador de la
--                           plataforma (altas, suspensiones, permisos)

ALTER TABLE users
  ADD COLUMN is_platform_admin TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active;

ALTER TABLE clients
  MODIFY COLUMN cuit VARCHAR(20) NULL,
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER phone,
  ADD COLUMN suspended_at DATETIME NULL AFTER is_active,
  ADD COLUMN suspension_reason VARCHAR(255) NULL AFTER suspended_at,
  ADD COLUMN notes TEXT NULL AFTER suspension_reason;

CREATE TABLE platform_audit (
  id INT NOT NULL AUTO_INCREMENT,
  admin_user_id INT NULL,
  action VARCHAR(40) NOT NULL,
  target_type ENUM('ORGANIZACION','USUARIO','ESTABLECIMIENTO') NOT NULL,
  target_id INT NOT NULL,
  details JSON NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_platform_audit_created (created_at),
  KEY idx_platform_audit_target (target_type, target_id),
  KEY fk_platform_audit_admin (admin_user_id),
  CONSTRAINT fk_platform_audit_admin FOREIGN KEY (admin_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
