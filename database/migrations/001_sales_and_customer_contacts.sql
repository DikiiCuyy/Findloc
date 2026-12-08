-- Add Findloc customer contact and commerce data without replacing existing rows.
-- Run once against the existing `findloc` database after taking a backup.

ALTER TABLE users
  ADD COLUMN phone VARCHAR(20) NULL AFTER email;

CREATE TABLE sales (
  sale_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sale_code VARCHAR(32) NOT NULL,
  umkm_id INT UNSIGNED NOT NULL,
  customer_id INT UNSIGNED DEFAULT NULL,
  cashier_id INT UNSIGNED DEFAULT NULL,
  channel ENUM('online', 'pos') NOT NULL,
  status ENUM('pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled')
    NOT NULL DEFAULT 'pending',
  payment_method ENUM('cash', 'qris') NOT NULL DEFAULT 'cash',
  payment_status ENUM('unpaid', 'paid', 'refunded') NOT NULL DEFAULT 'unpaid',
  subtotal INT UNSIGNED NOT NULL,
  discount INT UNSIGNED NOT NULL DEFAULT '0',
  total INT UNSIGNED NOT NULL,
  notes VARCHAR(500) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (sale_id),
  UNIQUE KEY uq_sales_code (sale_code),
  KEY idx_sales_umkm_created (umkm_id, created_at),
  KEY idx_sales_customer_created (customer_id, created_at),
  KEY idx_sales_status_created (status, created_at),
  CONSTRAINT fk_sales_umkm FOREIGN KEY (umkm_id) REFERENCES umkm (umkm_id) ON DELETE CASCADE,
  CONSTRAINT fk_sales_customer FOREIGN KEY (customer_id) REFERENCES users (user_id) ON DELETE SET NULL,
  CONSTRAINT fk_sales_cashier FOREIGN KEY (cashier_id) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE sale_items (
  sale_item_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sale_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED DEFAULT NULL,
  item_name VARCHAR(120) NOT NULL,
  quantity SMALLINT UNSIGNED NOT NULL,
  unit_price INT UNSIGNED NOT NULL,
  line_total INT UNSIGNED NOT NULL,
  PRIMARY KEY (sale_item_id),
  KEY idx_sale_items_sale (sale_id),
  CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id) REFERENCES sales (sale_id) ON DELETE CASCADE,
  CONSTRAINT fk_sale_items_catalog FOREIGN KEY (item_id) REFERENCES catalog_items (item_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
