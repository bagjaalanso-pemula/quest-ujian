-- Jalankan di phpMyAdmin / HeidiSQL pada database `quest_ujian`
CREATE DATABASE IF NOT EXISTS quest_ujian
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE quest_ujian;

CREATE TABLE IF NOT EXISTS accounts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  avatar VARCHAR(32) DEFAULT '🦊',
  theme VARCHAR(20) DEFAULT 'default',
  tier ENUM('SD', 'SMP', 'SMA', 'UMUM') DEFAULT 'SD',
  unlocked_level INT DEFAULT 1,
  rpg_level INT DEFAULT 1,
  xp INT DEFAULT 0,
  coins INT DEFAULT 60,
  streak INT DEFAULT 0,
  last_active_date VARCHAR(20) NULL,
  inventory_json TEXT NULL,
  alumni_badges_json TEXT NULL,
  level_stars_json LONGTEXT NULL,
  unlocked_avatars_json TEXT NULL,
  unlocked_themes_json TEXT NULL,
  daily_quests_json LONGTEXT NULL,
  mistakes_json LONGTEXT NULL,
  active_exam_json LONGTEXT NULL,
  stats_json TEXT NULL,
  is_banned TINYINT(1) NOT NULL DEFAULT 0,
  ban_reason VARCHAR(200) NULL,
  banned_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(50) PRIMARY KEY,
  setting_value TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO app_settings (setting_key, setting_value)
VALUES ('admin_pin', '2026');

-- Jika tabel `accounts` sudah ada dari versi sebelumnya, kolom stats_json (data leaderboard)
-- akan ditambahkan otomatis oleh api.php. Atau jalankan manual:
-- ALTER TABLE accounts ADD COLUMN stats_json TEXT NULL AFTER active_exam_json;
-- Fitur ban akun: kolom is_banned, ban_reason, banned_at juga ditambahkan otomatis oleh api.php.
-- Atau jalankan manual:
-- ALTER TABLE accounts ADD COLUMN is_banned TINYINT(1) NOT NULL DEFAULT 0 AFTER stats_json,
--   ADD COLUMN ban_reason VARCHAR(200) NULL AFTER is_banned,
--   ADD COLUMN banned_at DATETIME NULL AFTER ban_reason;
