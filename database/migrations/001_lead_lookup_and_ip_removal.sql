-- Run once on an existing database, BEFORE deploying the matching backend version:
--   mysql -u leadhive -p leadhive_db < database/migrations/001_lead_lookup_and_ip_removal.sql

-- Phone numbers as digits only, indexed, so duplicate checks no longer read every lead
ALTER TABLE leads
  ADD COLUMN phone_digits VARCHAR(32) GENERATED ALWAYS AS (LEFT(REGEXP_REPLACE(phone, '[^0-9]', ''), 32)) STORED AFTER phone,
  ADD KEY idx_leads_email (email),
  ADD KEY idx_leads_phone_digits (phone_digits);

-- Restore the codes of the built-in statuses: editing a label in Settings used to change them
UPDATE lead_statuses
SET value = CASE id
  WHEN 1 THEN 'new'
  WHEN 10 THEN 'registered'
  WHEN 11 THEN 'converted'
  WHEN 12 THEN 'retired'
  WHEN 13 THEN 'assigned'
END
WHERE id IN (1, 10, 11, 12, 13);

-- The office IP feature was removed
DROP TABLE IF EXISTS office_ips;
