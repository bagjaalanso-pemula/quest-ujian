<?php
// Backend PHP penghubung QuestUjian ke MySQL (Laragon)
header('Content-Type: application/json; charset=utf-8');

$DB_HOST = '127.0.0.1';
$DB_PORT = '3306';
$DB_NAME = 'quest_ujian';
$DB_USER = 'root';
$DB_PASS = '';

function jsonResponse(array $payload, int $status = 200): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function decodeJsonField(?string $raw, $default) {
    if ($raw === null || $raw === '') return $default;
    $decoded = json_decode($raw, true);
    return json_last_error() === JSON_ERROR_NONE ? $decoded : $default;
}

function requireAdminPin(PDO $pdo, array $body): void {
    $stmt = $pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'admin_pin'");
    $stmt->execute();
    $realPin = (string)($stmt->fetchColumn() ?: '2026');
    if (!hash_equals($realPin, (string)($body['pin'] ?? ''))) {
        jsonResponse(['ok' => false, 'error' => 'PIN admin salah atau sesi admin sudah dikunci.'], 403);
    }
}

// Validasi dasar statistik leaderboard agar tidak bisa dipalsukan dengan mudah dari browser.
function sanitizeStats($incoming, ?string $existingJson): array {
    $minLevelSec = 60; // mustahil menyelesaikan 30 soal kurang dari 60 detik
    $old = decodeJsonField($existingJson, []);
    $in = is_array($incoming) ? $incoming : [];

    $oldAnswered = (int)($old['totalAnswered'] ?? 0);
    $answered = max(0, (int)($in['totalAnswered'] ?? 0));
    $answered = min($answered, $oldAnswered + 60); // lonjakan wajar per sinkronisasi
    $correct = min(max(0, (int)($in['totalCorrect'] ?? 0)), $answered);

    $fastest = (int)($in['fastestSec'] ?? 0);
    $label = mb_substr((string)($in['fastestLabel'] ?? ''), 0, 30);
    if ($fastest > 0 && $fastest < $minLevelSec) {
        // Rekor tidak masuk akal: pertahankan rekor lama yang valid
        $oldFastest = (int)($old['fastestSec'] ?? 0);
        $fastest = $oldFastest >= $minLevelSec ? $oldFastest : 0;
        $label = $fastest > 0 ? mb_substr((string)($old['fastestLabel'] ?? ''), 0, 30) : '';
    }
    if ($fastest <= 0) {
        $fastest = 0;
        $label = '';
    }

    return [
        'totalAnswered' => $answered,
        'totalCorrect' => $correct,
        'fastestSec' => $fastest > 0 ? $fastest : null,
        'fastestLabel' => $label,
    ];
}

function rowToAccount(array $row): array {
    return [
        'id' => (string)$row['id'],
        'createdAt' => $row['created_at'] ?? date('c'),
        'name' => (string)$row['name'],
        'avatar' => (string)($row['avatar'] ?: '🦊'),
        'theme' => (string)($row['theme'] ?: 'default'),
        'tier' => (string)($row['tier'] ?: 'SD'),
        'unlockedLevel' => (int)($row['unlocked_level'] ?? 1),
        'rpgLevel' => (int)($row['rpg_level'] ?? 1),
        'xp' => (int)($row['xp'] ?? 0),
        'coins' => (int)($row['coins'] ?? 60),
        'streak' => (int)($row['streak'] ?? 0),
        'lastActiveDate' => $row['last_active_date'] ?: null,
        'inventory' => decodeJsonField($row['inventory_json'] ?? null, [
            'p5050' => 2,
            'freeze' => 1,
            'skip' => 1,
            'doublexp' => 1,
            'shield' => 0,
        ]),
        'alumniBadges' => decodeJsonField($row['alumni_badges_json'] ?? null, []),
        'levelStars' => decodeJsonField($row['level_stars_json'] ?? null, new stdClass()),
        'unlockedAvatars' => decodeJsonField($row['unlocked_avatars_json'] ?? null, ['🦊', '🦉', '🦁', '🐼', '🚀']),
        'unlockedThemes' => decodeJsonField($row['unlocked_themes_json'] ?? null, ['default']),
        'dailyQuests' => decodeJsonField($row['daily_quests_json'] ?? null, null),
        'mistakes' => decodeJsonField($row['mistakes_json'] ?? null, []),
        'activeExam' => decodeJsonField($row['active_exam_json'] ?? null, null),
        'stats' => decodeJsonField($row['stats_json'] ?? null, new stdClass()),
        'banned' => !empty($row['is_banned']),
        'banReason' => (string)($row['ban_reason'] ?? ''),
        'bannedAt' => $row['banned_at'] ?? null,
    ];
}

function ensureSchema(PDO $pdo): void {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS app_settings (
            setting_key VARCHAR(50) PRIMARY KEY,
            setting_value TEXT NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES ('admin_pin', '2026')");

    // Migrasi otomatis satu kali jika tabel `accounts` dibuat dari SQL versi awal
    $stmt = $pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'schema_v2'");
    $stmt->execute();
    if (!$stmt->fetchColumn()) {
        $colsStmt = $pdo->query("SHOW COLUMNS FROM accounts");
        $existingCols = $colsStmt->fetchAll(PDO::FETCH_COLUMN, 0);

        $needed = [
            'last_active_date' => "ALTER TABLE accounts ADD COLUMN last_active_date VARCHAR(20) NULL AFTER streak",
            'level_stars_json' => "ALTER TABLE accounts ADD COLUMN level_stars_json LONGTEXT NULL AFTER alumni_badges_json",
            'unlocked_avatars_json' => "ALTER TABLE accounts ADD COLUMN unlocked_avatars_json TEXT NULL AFTER level_stars_json",
            'unlocked_themes_json' => "ALTER TABLE accounts ADD COLUMN unlocked_themes_json TEXT NULL AFTER unlocked_avatars_json",
            'daily_quests_json' => "ALTER TABLE accounts ADD COLUMN daily_quests_json LONGTEXT NULL AFTER unlocked_themes_json",
            'mistakes_json' => "ALTER TABLE accounts ADD COLUMN mistakes_json LONGTEXT NULL AFTER daily_quests_json",
            'active_exam_json' => "ALTER TABLE accounts ADD COLUMN active_exam_json LONGTEXT NULL AFTER mistakes_json",
        ];

        foreach ($needed as $colName => $alterSql) {
            if (!in_array($colName, $existingCols, true)) {
                $pdo->exec($alterSql);
            }
        }

        $pdo->exec("ALTER TABLE accounts CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        $pdo->exec("INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES ('schema_v2', '1')");
    }

    // Migrasi v3: kolom stats_json untuk data leaderboard (soal dikerjakan, rekor tercepat)
    $stmt = $pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'schema_v3'");
    $stmt->execute();
    if (!$stmt->fetchColumn()) {
        $colsStmt = $pdo->query("SHOW COLUMNS FROM accounts");
        $existingCols = $colsStmt->fetchAll(PDO::FETCH_COLUMN, 0);
        if (!in_array('stats_json', $existingCols, true)) {
            $pdo->exec("ALTER TABLE accounts ADD COLUMN stats_json TEXT NULL AFTER active_exam_json");
        }
        $pdo->exec("INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES ('schema_v3', '1')");
    }

    // Migrasi v4: kolom untuk fitur ban akun
    $stmt = $pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'schema_v4'");
    $stmt->execute();
    if (!$stmt->fetchColumn()) {
        $colsStmt = $pdo->query("SHOW COLUMNS FROM accounts");
        $existingCols = $colsStmt->fetchAll(PDO::FETCH_COLUMN, 0);
        $banCols = [
            'is_banned' => "ALTER TABLE accounts ADD COLUMN is_banned TINYINT(1) NOT NULL DEFAULT 0",
            'ban_reason' => "ALTER TABLE accounts ADD COLUMN ban_reason VARCHAR(200) NULL",
            'banned_at' => "ALTER TABLE accounts ADD COLUMN banned_at DATETIME NULL",
        ];
        foreach ($banCols as $colName => $alterSql) {
            if (!in_array($colName, $existingCols, true)) {
                $pdo->exec($alterSql);
            }
        }
        $pdo->exec("INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES ('schema_v4', '1')");
    }
}

try {
    $dsn = "mysql:host={$DB_HOST};port={$DB_PORT};dbname={$DB_NAME};charset=utf8mb4";
    $pdo = new PDO($dsn, $DB_USER, $DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    ensureSchema($pdo);
} catch (Throwable $e) {
    jsonResponse([
        'ok' => false,
        'error' => 'Koneksi MySQL gagal: ' . $e->getMessage(),
    ], 500);
}

$action = $_GET['action'] ?? '';

if ($action === 'ping') {
    jsonResponse(['ok' => true, 'message' => 'MySQL quest_ujian terhubung.']);
}

if ($action === 'bootstrap') {
    $rows = $pdo->query("SELECT * FROM accounts ORDER BY id ASC")->fetchAll();
    $accounts = array_map('rowToAccount', $rows);
    jsonResponse([
        'ok' => true,
        'accounts' => $accounts,
    ]);
}

if ($action === 'leaderboard') {
    // Hanya kolom ringan yang dibutuhkan papan peringkat (tanpa data ujian/soal)
    $rows = $pdo->query("
        SELECT id, name, avatar, tier, unlocked_level, rpg_level, xp, streak,
               last_active_date, inventory_json, stats_json
        FROM accounts
        WHERE is_banned = 0
    ")->fetchAll();

    $list = array_map(function (array $row): array {
        return [
            'id' => (string)$row['id'],
            'name' => (string)$row['name'],
            'avatar' => (string)($row['avatar'] ?: '🦊'),
            'tier' => (string)($row['tier'] ?: 'SD'),
            'unlockedLevel' => (int)($row['unlocked_level'] ?? 1),
            'rpgLevel' => (int)($row['rpg_level'] ?? 1),
            'xp' => (int)($row['xp'] ?? 0),
            'streak' => (int)($row['streak'] ?? 0),
            'lastActiveDate' => $row['last_active_date'] ?: null,
            'inventory' => decodeJsonField($row['inventory_json'] ?? null, new stdClass()),
            'stats' => decodeJsonField($row['stats_json'] ?? null, new stdClass()),
        ];
    }, $rows);

    jsonResponse(['ok' => true, 'accounts' => $list]);
}

if ($action === 'create_account') {
    $body = getJsonBody();
    $tier = in_array($body['tier'] ?? '', ['SD', 'SMP', 'SMA', 'UMUM'], true) ? $body['tier'] : 'SD';
    $name = trim((string)($body['name'] ?? 'Pelajar'));
    if ($name === '') $name = 'Pelajar';

    $stmt = $pdo->prepare("
        INSERT INTO accounts (
            name, avatar, theme, tier, unlocked_level, rpg_level, xp, coins, streak,
            last_active_date, inventory_json, alumni_badges_json, level_stars_json,
            unlocked_avatars_json, unlocked_themes_json, daily_quests_json, mistakes_json, active_exam_json, stats_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");

    $stmt->execute([
        mb_substr($name, 0, 50),
        (string)($body['avatar'] ?? '🦊'),
        (string)($body['theme'] ?? 'default'),
        $tier,
        max(1, (int)($body['unlockedLevel'] ?? 1)),
        max(1, (int)($body['rpgLevel'] ?? 1)),
        max(0, (int)($body['xp'] ?? 0)),
        max(0, (int)($body['coins'] ?? 60)),
        max(0, (int)($body['streak'] ?? 0)),
        $body['lastActiveDate'] ?? null,
        json_encode($body['inventory'] ?? ['p5050' => 2, 'freeze' => 1, 'skip' => 1, 'doublexp' => 1, 'shield' => 0], JSON_UNESCAPED_UNICODE),
        json_encode($body['alumniBadges'] ?? [], JSON_UNESCAPED_UNICODE),
        json_encode($body['levelStars'] ?? new stdClass(), JSON_UNESCAPED_UNICODE),
        json_encode($body['unlockedAvatars'] ?? ['🦊', '🦉', '🦁', '🐼', '🚀'], JSON_UNESCAPED_UNICODE),
        json_encode($body['unlockedThemes'] ?? ['default'], JSON_UNESCAPED_UNICODE),
        json_encode($body['dailyQuests'] ?? null, JSON_UNESCAPED_UNICODE),
        json_encode($body['mistakes'] ?? [], JSON_UNESCAPED_UNICODE),
        json_encode($body['activeExam'] ?? null, JSON_UNESCAPED_UNICODE),
        json_encode($body['stats'] ?? new stdClass(), JSON_UNESCAPED_UNICODE),
    ]);

    $newId = (int)$pdo->lastInsertId();
    $sel = $pdo->prepare("SELECT * FROM accounts WHERE id = ?");
    $sel->execute([$newId]);
    $row = $sel->fetch();

    jsonResponse(['ok' => true, 'account' => rowToAccount($row)]);
}

if ($action === 'save_account') {
    $body = getJsonBody();
    $id = (int)($body['id'] ?? 0);
    if ($id <= 0) {
        jsonResponse(['ok' => false, 'error' => 'ID akun tidak valid.'], 400);
    }

    $tier = in_array($body['tier'] ?? '', ['SD', 'SMP', 'SMA', 'UMUM'], true) ? $body['tier'] : 'SD';
    $name = trim((string)($body['name'] ?? 'Pelajar'));
    if ($name === '') $name = 'Pelajar';

    $curStmt = $pdo->prepare("SELECT is_banned, stats_json FROM accounts WHERE id = ?");
    $curStmt->execute([$id]);
    $curRow = $curStmt->fetch();
    if (!$curRow) {
        jsonResponse(['ok' => false, 'error' => 'Akun tidak ditemukan.'], 404);
    }
    if (!empty($curRow['is_banned'])) {
        jsonResponse(['ok' => false, 'error' => 'Akun ini diblokir oleh admin.', 'banned' => true], 403);
    }
    $safeStats = sanitizeStats($body['stats'] ?? null, $curRow['stats_json']);

    $stmt = $pdo->prepare("
        UPDATE accounts SET
            name = ?,
            avatar = ?,
            theme = ?,
            tier = ?,
            unlocked_level = ?,
            rpg_level = ?,
            xp = ?,
            coins = ?,
            streak = ?,
            last_active_date = ?,
            inventory_json = ?,
            alumni_badges_json = ?,
            level_stars_json = ?,
            unlocked_avatars_json = ?,
            unlocked_themes_json = ?,
            daily_quests_json = ?,
            mistakes_json = ?,
            active_exam_json = ?,
            stats_json = ?
        WHERE id = ?
    ");

    $stmt->execute([
        mb_substr($name, 0, 50),
        (string)($body['avatar'] ?? '🦊'),
        (string)($body['theme'] ?? 'default'),
        $tier,
        max(1, (int)($body['unlockedLevel'] ?? 1)),
        max(1, (int)($body['rpgLevel'] ?? 1)),
        max(0, (int)($body['xp'] ?? 0)),
        max(0, (int)($body['coins'] ?? 0)),
        max(0, (int)($body['streak'] ?? 0)),
        $body['lastActiveDate'] ?? null,
        json_encode($body['inventory'] ?? [], JSON_UNESCAPED_UNICODE),
        json_encode($body['alumniBadges'] ?? [], JSON_UNESCAPED_UNICODE),
        json_encode($body['levelStars'] ?? new stdClass(), JSON_UNESCAPED_UNICODE),
        json_encode($body['unlockedAvatars'] ?? ['🦊'], JSON_UNESCAPED_UNICODE),
        json_encode($body['unlockedThemes'] ?? ['default'], JSON_UNESCAPED_UNICODE),
        json_encode($body['dailyQuests'] ?? null, JSON_UNESCAPED_UNICODE),
        json_encode($body['mistakes'] ?? [], JSON_UNESCAPED_UNICODE),
        json_encode($body['activeExam'] ?? null, JSON_UNESCAPED_UNICODE),
        json_encode($safeStats, JSON_UNESCAPED_UNICODE),
        $id,
    ]);

    jsonResponse(['ok' => true]);
}

if ($action === 'delete_account') {
    $body = getJsonBody();
    $id = (int)($body['id'] ?? 0);
    if ($id <= 0) {
        jsonResponse(['ok' => false, 'error' => 'ID akun tidak valid.'], 400);
    }
    $stmt = $pdo->prepare("DELETE FROM accounts WHERE id = ?");
    $stmt->execute([$id]);
    jsonResponse(['ok' => true]);
}

if ($action === 'set_ban') {
    $body = getJsonBody();
    requireAdminPin($pdo, $body);

    $id = (int)($body['id'] ?? 0);
    if ($id <= 0) {
        jsonResponse(['ok' => false, 'error' => 'ID akun tidak valid.'], 400);
    }

    if (!empty($body['banned'])) {
        $reason = mb_substr(trim((string)($body['reason'] ?? '')), 0, 200);
        $stmt = $pdo->prepare("
            UPDATE accounts
            SET is_banned = 1, ban_reason = ?, banned_at = NOW(), active_exam_json = NULL
            WHERE id = ?
        ");
        $stmt->execute([$reason !== '' ? $reason : 'Melanggar aturan', $id]);
    } else {
        $stmt = $pdo->prepare("
            UPDATE accounts SET is_banned = 0, ban_reason = NULL, banned_at = NULL WHERE id = ?
        ");
        $stmt->execute([$id]);
    }
    jsonResponse(['ok' => true]);
}

if ($action === 'verify_admin') {
    $body = getJsonBody();
    $pin = (string)($body['pin'] ?? '');
    $stmt = $pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'admin_pin'");
    $stmt->execute();
    $realPin = (string)($stmt->fetchColumn() ?: '2026');
    jsonResponse(['ok' => hash_equals($realPin, $pin)]);
}

if ($action === 'change_admin_pin') {
    $body = getJsonBody();
    requireAdminPin($pdo, $body);
    $newPin = trim((string)($body['newPin'] ?? ''));
    if (strlen($newPin) < 4) {
        jsonResponse(['ok' => false, 'error' => 'PIN minimal 4 karakter.'], 400);
    }
    $stmt = $pdo->prepare("
        INSERT INTO app_settings (setting_key, setting_value) VALUES ('admin_pin', ?)
        ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
    ");
    $stmt->execute([$newPin]);
    jsonResponse(['ok' => true]);
}

if ($action === 'import_all') {
    $body = getJsonBody();
    requireAdminPin($pdo, $body);
    $accounts = $body['accounts'] ?? [];
    if (!is_array($accounts)) {
        jsonResponse(['ok' => false, 'error' => 'Format akun tidak valid.'], 400);
    }

    $pdo->beginTransaction();
    try {
        $pdo->exec("DELETE FROM accounts");
        $ins = $pdo->prepare("
            INSERT INTO accounts (
                name, avatar, theme, tier, unlocked_level, rpg_level, xp, coins, streak,
                last_active_date, inventory_json, alumni_badges_json, level_stars_json,
                unlocked_avatars_json, unlocked_themes_json, daily_quests_json, mistakes_json, active_exam_json, stats_json, is_banned, ban_reason
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ");

        foreach ($accounts as $acc) {
            if (!is_array($acc)) continue;
            $tier = in_array($acc['tier'] ?? '', ['SD', 'SMP', 'SMA', 'UMUM'], true) ? $acc['tier'] : 'SD';
            $name = trim((string)($acc['name'] ?? 'Pelajar')) ?: 'Pelajar';
            $ins->execute([
                mb_substr($name, 0, 50),
                (string)($acc['avatar'] ?? '🦊'),
                (string)($acc['theme'] ?? 'default'),
                $tier,
                max(1, (int)($acc['unlockedLevel'] ?? 1)),
                max(1, (int)($acc['rpgLevel'] ?? 1)),
                max(0, (int)($acc['xp'] ?? 0)),
                max(0, (int)($acc['coins'] ?? 60)),
                max(0, (int)($acc['streak'] ?? 0)),
                $acc['lastActiveDate'] ?? null,
                json_encode($acc['inventory'] ?? [], JSON_UNESCAPED_UNICODE),
                json_encode($acc['alumniBadges'] ?? [], JSON_UNESCAPED_UNICODE),
                json_encode($acc['levelStars'] ?? new stdClass(), JSON_UNESCAPED_UNICODE),
                json_encode($acc['unlockedAvatars'] ?? ['🦊'], JSON_UNESCAPED_UNICODE),
                json_encode($acc['unlockedThemes'] ?? ['default'], JSON_UNESCAPED_UNICODE),
                json_encode($acc['dailyQuests'] ?? null, JSON_UNESCAPED_UNICODE),
                json_encode($acc['mistakes'] ?? [], JSON_UNESCAPED_UNICODE),
                json_encode($acc['activeExam'] ?? null, JSON_UNESCAPED_UNICODE),
                json_encode($acc['stats'] ?? new stdClass(), JSON_UNESCAPED_UNICODE),
                !empty($acc['banned']) ? 1 : 0,
                !empty($acc['banned']) ? mb_substr((string)($acc['banReason'] ?? ''), 0, 200) : null,
            ]);
        }

        if (!empty($body['adminPin']) && strlen((string)$body['adminPin']) >= 4) {
            $pinStmt = $pdo->prepare("
                INSERT INTO app_settings (setting_key, setting_value) VALUES ('admin_pin', ?)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
            ");
            $pinStmt->execute([(string)$body['adminPin']]);
        }

        $pdo->commit();
        $rows = $pdo->query("SELECT * FROM accounts ORDER BY id ASC")->fetchAll();
        jsonResponse(['ok' => true, 'accounts' => array_map('rowToAccount', $rows)]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['ok' => false, 'error' => $e->getMessage()], 500);
    }
}

jsonResponse(['ok' => false, 'error' => 'Aksi tidak dikenali.'], 404);
