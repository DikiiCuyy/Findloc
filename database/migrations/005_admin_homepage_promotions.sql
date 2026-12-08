ALTER TABLE promotions
  ADD COLUMN show_on_homepage TINYINT(1) NOT NULL DEFAULT 0 AFTER is_sponsored;

UPDATE promotions
SET show_on_homepage = 1;
