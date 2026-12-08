ALTER TABLE premium_payments
  ADD COLUMN starts_at DATETIME NULL AFTER reviewed_at,
  ADD COLUMN expires_at DATETIME NULL AFTER starts_at,
  ADD COLUMN promotions_used SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER expires_at,
  ADD KEY idx_premium_entitlement (umkm_id, status, starts_at, expires_at);

UPDATE premium_payments
SET starts_at = COALESCE(reviewed_at, created_at),
    expires_at = CASE plan_code
      WHEN '1_month' THEN DATE_ADD(COALESCE(reviewed_at, created_at), INTERVAL 1 MONTH)
      ELSE DATE_ADD(COALESCE(reviewed_at, created_at), INTERVAL 3 MONTH)
    END
WHERE status = 'approved';

ALTER TABLE promotions
  ADD COLUMN promotion_type ENUM('discount', 'bundle', 'buy_x_get_y', 'happy_hour')
    NOT NULL DEFAULT 'discount' AFTER description,
  ADD COLUMN image VARCHAR(64) NULL AFTER promotion_type,
  ADD COLUMN premium_payment_id INT UNSIGNED NULL AFTER image,
  ADD KEY idx_promo_premium_payment (premium_payment_id),
  ADD CONSTRAINT fk_promo_premium_payment
    FOREIGN KEY (premium_payment_id) REFERENCES premium_payments(payment_id)
    ON DELETE SET NULL;
