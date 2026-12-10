-- 000 · Esquema base (estado de producción al 10/12/2026)
-- Usa CREATE TABLE IF NOT EXISTS: en la base existente no cambia nada;
-- en una instalación nueva crea el esquema original completo.

CREATE TABLE IF NOT EXISTS `clients` (
  `id` int NOT NULL AUTO_INCREMENT,
  `business_name` varchar(120) NOT NULL,
  `cuit` varchar(20) NOT NULL,
  `email` varchar(100) DEFAULT NULL,
  `phone` varchar(50) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `cuit` (`cuit`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `farms` (
  `id` int NOT NULL AUTO_INCREMENT,
  `client_id` int NOT NULL,
  `name` varchar(120) NOT NULL,
  `location` varchar(150) DEFAULT NULL,
  `total_surface_ha` decimal(10,2) NOT NULL DEFAULT '0.00',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `client_id` (`client_id`),
  CONSTRAINT `farms_ibfk_1` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fields` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `surface_ha` decimal(10,2) NOT NULL DEFAULT '0.00',
  `location` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `animal_categories` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(60) NOT NULL,
  `ev_coefficient` decimal(4,2) NOT NULL,
  `category_factor` decimal(4,2) NOT NULL DEFAULT '1.00',
  `description` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `paddocks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `field_id` int NOT NULL,
  `name` varchar(100) NOT NULL,
  `surface_ha` decimal(10,2) NOT NULL,
  `available_forage_kg_ha` decimal(10,2) NOT NULL DEFAULT '3500.00',
  `grazing_efficiency_percent` decimal(5,2) NOT NULL DEFAULT '55.00',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `field_id` (`field_id`),
  CONSTRAINT `paddocks_ibfk_1` FOREIGN KEY (`field_id`) REFERENCES `fields` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `animals` (
  `id` int NOT NULL AUTO_INCREMENT,
  `rfid_tag` varchar(15) NOT NULL,
  `visual_tag` varchar(50) DEFAULT NULL,
  `category_id` int NOT NULL,
  `field_id` int DEFAULT NULL,
  `paddock_id` int DEFAULT NULL,
  `sex` enum('MACHO','HEMBRA') NOT NULL DEFAULT 'MACHO',
  `entry_date` date NOT NULL,
  `target_sale_weight` decimal(6,2) NOT NULL DEFAULT '340.00',
  `target_gdpv` decimal(5,3) NOT NULL DEFAULT '0.850',
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `rfid_tag` (`rfid_tag`),
  KEY `category_id` (`category_id`),
  KEY `field_id` (`field_id`),
  KEY `idx_animals_rfid` (`rfid_tag`),
  KEY `fk_animals_paddock` (`paddock_id`),
  CONSTRAINT `animals_ibfk_1` FOREIGN KEY (`category_id`) REFERENCES `animal_categories` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `animals_ibfk_2` FOREIGN KEY (`field_id`) REFERENCES `fields` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_animals_paddock` FOREIGN KEY (`paddock_id`) REFERENCES `paddocks` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `weighings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `client_transaction_id` varchar(64) NOT NULL,
  `animal_id` int NOT NULL,
  `weight` decimal(6,2) NOT NULL,
  `weighed_at` datetime NOT NULL,
  `device_id` varchar(50) DEFAULT NULL,
  `days_elapsed` int DEFAULT NULL,
  `weight_gain` decimal(6,2) DEFAULT NULL,
  `gdpv_real` decimal(7,2) DEFAULT NULL,
  `gdpv_gap` decimal(7,2) DEFAULT NULL,
  `days_to_target_real` decimal(6,1) DEFAULT NULL,
  `days_to_target_objective` decimal(6,1) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `client_transaction_id` (`client_transaction_id`),
  KEY `idx_animal_weighed` (`animal_id`,`weighed_at` DESC),
  CONSTRAINT `weighings_ibfk_1` FOREIGN KEY (`animal_id`) REFERENCES `animals` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `agricultural_plots` (
  `id` int NOT NULL AUTO_INCREMENT,
  `farm_id` int NOT NULL,
  `name` varchar(80) NOT NULL,
  `surface_ha` decimal(8,2) NOT NULL,
  `soil_type` varchar(60) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `farm_id` (`farm_id`),
  CONSTRAINT `agricultural_plots_ibfk_1` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `agricultural_campaigns` (
  `id` int NOT NULL AUTO_INCREMENT,
  `plot_id` int NOT NULL,
  `crop_type` enum('SOJA_1RA','SOJA_2DA','MAIZ','TRIGO','GIRASOL','SORGO','CEBADA') NOT NULL,
  `season_year` varchar(20) NOT NULL,
  `sowing_date` date DEFAULT NULL,
  `harvest_date` date DEFAULT NULL,
  `target_yield_tn_ha` decimal(6,2) DEFAULT NULL,
  `actual_yield_tn_ha` decimal(6,2) DEFAULT NULL,
  `status` enum('PLANIFICADO','SEMBRADO','EN_DESARROLLO','COSECHADO','CANCELADO') NOT NULL DEFAULT 'PLANIFICADO',
  PRIMARY KEY (`id`),
  KEY `plot_id` (`plot_id`),
  CONSTRAINT `agricultural_campaigns_ibfk_1` FOREIGN KEY (`plot_id`) REFERENCES `agricultural_plots` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `agricultural_labors` (
  `id` int NOT NULL AUTO_INCREMENT,
  `campaign_id` int NOT NULL,
  `labor_type` enum('BARBECHO','PULVERIZACION','SIEMBRA','FERTILIZACION','COSECHA') NOT NULL,
  `labor_date` date NOT NULL,
  `contractor_name` varchar(100) DEFAULT NULL,
  `labor_cost_usd_ha` decimal(10,2) DEFAULT '0.00',
  `notes` text,
  PRIMARY KEY (`id`),
  KEY `campaign_id` (`campaign_id`),
  CONSTRAINT `agricultural_labors_ibfk_1` FOREIGN KEY (`campaign_id`) REFERENCES `agricultural_campaigns` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stock_items` (
  `id` int NOT NULL AUTO_INCREMENT,
  `farm_id` int NOT NULL,
  `name` varchar(120) NOT NULL,
  `category` enum('SEMILLA','FERTILIZANTE','FITOSANITARIO','VETERINARIA','COMBUSTIBLE','RACION') NOT NULL,
  `unit_of_measure` varchar(20) NOT NULL,
  `current_quantity` decimal(12,2) NOT NULL DEFAULT '0.00',
  `min_quantity_alert` decimal(12,2) DEFAULT '0.00',
  `cost_per_unit_usd` decimal(10,2) DEFAULT '0.00',
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `farm_id` (`farm_id`),
  CONSTRAINT `stock_items_ibfk_1` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `labor_supplies` (
  `id` int NOT NULL AUTO_INCREMENT,
  `labor_id` int NOT NULL,
  `stock_item_id` int NOT NULL,
  `dose_per_ha` decimal(10,2) NOT NULL,
  `total_quantity` decimal(12,2) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `labor_id` (`labor_id`),
  KEY `stock_item_id` (`stock_item_id`),
  CONSTRAINT `labor_supplies_ibfk_1` FOREIGN KEY (`labor_id`) REFERENCES `agricultural_labors` (`id`) ON DELETE CASCADE,
  CONSTRAINT `labor_supplies_ibfk_2` FOREIGN KEY (`stock_item_id`) REFERENCES `stock_items` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Catálogo inicial de categorías (no pisa datos existentes)
INSERT IGNORE INTO `animal_categories` (id, name, ev_coefficient, category_factor, description) VALUES (1,'Ternero destetado',0.60,1.00,'Destete precoz o tradicional'),(2,'Novillito 1-2a',0.70,1.00,'Recría intermedia en pastoreo'),(3,'Novillo >2a',0.80,1.00,'Invernada y engorde'),(4,'Novillo pesado terminación',1.00,1.00,'Etapa final de terminación'),(5,'Vaquillona 1-2a',0.70,1.00,'Recría para reposición'),(6,'Vaquillona 2-3a',0.80,1.00,'Servicio y preñez'),(7,'Vaca seca',0.60,0.90,'Mantenimiento'),(8,'Vaca lactancia',1.40,1.20,'Cría con ternero al pie'),(9,'Toro',1.30,1.10,'Reproductores');
