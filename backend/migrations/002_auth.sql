-- 002 · Usuarios, roles y dispositivos
-- Roles (de menor a mayor permiso):
--   VIEWER   solo lectura
--   MANAGER  encargado: carga datos operativos
--   ADVISOR  veterinario / asesor: carga datos operativos y técnicos
--   OWNER    propietario: además administra establecimientos y usuarios
-- Una membresía con farm_id NULL alcanza a todos los establecimientos del cliente.

CREATE TABLE users (
  id INT NOT NULL AUTO_INCREMENT,
  email VARCHAR(150) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE memberships (
  id INT NOT NULL AUTO_INCREMENT,
  user_id INT NOT NULL,
  client_id INT NOT NULL,
  farm_id INT NULL,
  role ENUM('VIEWER','MANAGER','ADVISOR','OWNER') NOT NULL DEFAULT 'VIEWER',
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_membership (user_id, client_id, farm_id),
  KEY idx_memberships_client (client_id),
  KEY idx_memberships_farm (farm_id),
  CONSTRAINT fk_memberships_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_memberships_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE,
  CONSTRAINT fk_memberships_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dispositivos de campo (balanzas, lectores RFID, sensores).
-- device_code es el `deviceId` que envía el firmware; la clave se guarda hasheada.
CREATE TABLE devices (
  id INT NOT NULL AUTO_INCREMENT,
  farm_id INT NOT NULL,
  device_code VARCHAR(50) NOT NULL,
  name VARCHAR(120) NOT NULL,
  device_type ENUM('BALANZA','LECTOR_RFID','SENSOR','OTRO') NOT NULL DEFAULT 'BALANZA',
  api_key_hash VARCHAR(100) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_seen_at DATETIME NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_devices_code (device_code),
  KEY idx_devices_farm (farm_id),
  CONSTRAINT fk_devices_farm FOREIGN KEY (farm_id) REFERENCES farms (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
