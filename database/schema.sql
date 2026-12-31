-- ===================================================
-- LeadHive CRM Database Schema
--
-- For a new, empty database:
--   mysql -u leadhive -p leadhive_db < database/schema.sql
--
-- An existing database is updated with the files in database/migrations.
-- This file never drops anything: on a database that already has tables it stops at the first one.
-- ===================================================

-- ===================================================
-- Roles
-- ===================================================

CREATE TABLE roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  value VARCHAR(40) NOT NULL UNIQUE,
  label VARCHAR(80) NOT NULL
);

-- ===================================================
-- Lead Statuses
-- ===================================================

CREATE TABLE lead_statuses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  value VARCHAR(40) NOT NULL UNIQUE,
  label VARCHAR(80) NOT NULL
);

-- ===================================================
-- Lead Sources
-- ===================================================

CREATE TABLE lead_sources (
  id INT AUTO_INCREMENT PRIMARY KEY,
  value VARCHAR(40) NOT NULL UNIQUE,
  label VARCHAR(80) NOT NULL
);

-- ===================================================
-- Campaigns
-- ===================================================

CREATE TABLE campaigns (
  id INT AUTO_INCREMENT PRIMARY KEY,
  value VARCHAR(80) NOT NULL UNIQUE,
  label VARCHAR(120) NOT NULL
);

-- ===================================================
-- Users
-- ===================================================

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  role_id INT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(40),
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id)
    REFERENCES roles (id)
);

-- ===================================================
-- Teams
-- ===================================================

CREATE TABLE teams (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE
);

-- ===================================================
-- Team Managers
-- ===================================================

CREATE TABLE team_managers (
  team_id INT NOT NULL,
  manager_id INT NOT NULL,
  PRIMARY KEY (team_id, manager_id),
  CONSTRAINT fk_team_managers_team FOREIGN KEY (team_id)
    REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT fk_team_managers_manager FOREIGN KEY (manager_id)
    REFERENCES users (id) ON DELETE CASCADE
);

-- ===================================================
-- Team Members
-- ===================================================

CREATE TABLE team_members (
  team_id INT NOT NULL,
  user_id INT NOT NULL,
  PRIMARY KEY (team_id, user_id),
  CONSTRAINT fk_team_members_team FOREIGN KEY (team_id)
    REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT fk_team_members_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
);

-- ===================================================
-- Leads
-- ===================================================

CREATE TABLE leads (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  first_name VARCHAR(100),
  last_name VARCHAR(100),
  company VARCHAR(160),
  email VARCHAR(160),
  phone VARCHAR(40),
  phone_digits VARCHAR(32) GENERATED ALWAYS AS (LEFT(REGEXP_REPLACE(phone, '[^0-9]', ''), 32)) STORED,
  country VARCHAR(80),
  status_id INT NOT NULL,
  source_id INT,
  campaign_id INT NULL,
  created_by INT NOT NULL,
  updated_by INT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  CONSTRAINT fk_leads_status FOREIGN KEY (status_id)
    REFERENCES lead_statuses (id),
  CONSTRAINT fk_leads_source FOREIGN KEY (source_id)
    REFERENCES lead_sources (id),
  CONSTRAINT fk_leads_campaign FOREIGN KEY (campaign_id)
    REFERENCES campaigns (id) ON DELETE SET NULL,
  CONSTRAINT fk_leads_created_by FOREIGN KEY (created_by)
    REFERENCES users (id),
  CONSTRAINT fk_leads_updated_by FOREIGN KEY (updated_by)
    REFERENCES users (id),

  KEY idx_leads_status_id (status_id),
  KEY idx_leads_source_id (source_id),
  KEY idx_leads_campaign_id (campaign_id),
  KEY idx_leads_created_by (created_by),
  KEY idx_leads_created_at (created_at),
  KEY idx_leads_email (email),
  KEY idx_leads_phone_digits (phone_digits)
);

-- ===================================================
-- Lead Notes
-- ===================================================

CREATE TABLE lead_notes (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  lead_id BIGINT NOT NULL,
  author_id INT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_lead_notes_lead FOREIGN KEY (lead_id)
    REFERENCES leads (id) ON DELETE CASCADE,
  CONSTRAINT fk_lead_notes_author FOREIGN KEY (author_id)
    REFERENCES users (id) ON DELETE SET NULL,
  KEY idx_lead_notes_lead_created (lead_id, created_at)
);

-- ===================================================
-- Lead Assignments
-- ===================================================

CREATE TABLE lead_assignments (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  lead_id BIGINT NOT NULL,
  assignee_id INT NOT NULL,
  assigned_by INT NOT NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_assignments_lead FOREIGN KEY (lead_id)
    REFERENCES leads (id) ON DELETE CASCADE,
  CONSTRAINT fk_assignments_assignee FOREIGN KEY (assignee_id)
    REFERENCES users (id),
  CONSTRAINT fk_assignments_assigned_by FOREIGN KEY (assigned_by)
    REFERENCES users (id),

  KEY idx_assignments_lead_id (lead_id),
  KEY idx_assignments_assignee_id (assignee_id),
  KEY idx_assignments_assigned_by (assigned_by),
  KEY idx_assignments_assigned_at (assigned_at),
  KEY idx_assignments_latest_lookup (lead_id, id)
);

-- ===================================================
-- Notifications
-- ===================================================

CREATE TABLE notifications (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,

  KEY idx_notifications_user_id (user_id),
  KEY idx_notifications_is_read (is_read),
  KEY idx_notifications_created_at (created_at),
  KEY idx_notifications_user_read_created (user_id, is_read, created_at)
);

-- ===================================================
-- Seed Data
-- ===================================================

INSERT IGNORE INTO roles (id, value, label) VALUES
  (1, 'admin', 'Admin'),
  (2, 'manager', 'Manager'),
  (3, 'sales_rep', 'Sales Rep'),
  (4, 'retention', 'Retention Agent');

INSERT IGNORE INTO lead_statuses (id, value, label) VALUES
  (1, 'new', 'New'),
  (2, 'call_back', 'Call Back'),
  (3, 'follow_up', 'Follow-up'),
  (4, 'language_barrier', 'Language barrier'),
  (5, 'no_answer', 'No Answer'),
  (6, 'not_interested', 'Not Interested'),
  (7, 'wrong_number', 'Wrong Number'),
  (8, 'user_busy', 'User Busy'),
  (9, 'not_reachable', 'Not Reachable'),
  (10, 'registered', 'Registered'),
  (11, 'converted', 'Sales Done'),
  (12, 'retired', 'Retired'),
  (13, 'assigned', 'Assigned');

-- ===================================================
-- Reset AUTO_INCREMENT Counters
-- ===================================================

ALTER TABLE roles AUTO_INCREMENT = 1000;
ALTER TABLE lead_statuses AUTO_INCREMENT = 1000;
ALTER TABLE campaigns AUTO_INCREMENT = 1000;
