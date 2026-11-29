// Manajemen penyimpanan Hybrid: MySQL (Laragon api.php) + cadangan localStorage

(function (global) {
  const LEGACY_STORAGE_KEY = 'quest_ujian_save_v1';
  const DB_STORAGE_KEY = 'quest_ujian_multi_v2';
  let mysqlConnected = false;
  let adminSessionPin = ''; // PIN admin hanya di memori selama sesi admin terbuka

  function getTodayStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getYesterdayStr() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function createDailyQuests(today) {
    return {
      date: today,
      items: [
        { id: 'q_answer10', title: 'Jawab 10 soal dengan benar hari ini', progress: 0, target: 10, rewardCoins: 35, claimed: false },
        { id: 'q_finish1', title: 'Selesaikan 1 level ujian (30 soal)', progress: 0, target: 1, rewardCoins: 50, claimed: false },
        { id: 'q_combo3', title: 'Capai Combo minimal x3 dalam ujian', progress: 0, target: 1, rewardCoins: 30, claimed: false },
      ],
    };
  }

  function generateAccountId() {
    return `acc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function createAccount(overrides = {}) {
    const today = getTodayStr();
    const base = {
      id: overrides.id ? String(overrides.id) : generateAccountId(),
      createdAt: overrides.createdAt || new Date().toISOString(),
      name: 'Pelajar',
      avatar: '🦊',
      theme: 'default',
      tier: 'SD',
      unlockedLevel: 1,
      levelStars: {},
      alumniBadges: [],
      rpgLevel: 1,
      xp: 0,
      coins: 60,
      streak: 0,
      lastActiveDate: null,
      inventory: {
        p5050: 2,
        freeze: 1,
        skip: 1,
        doublexp: 1,
        shield: 0,
      },
      unlockedAvatars: ['🦊', '🦉', '🦁', '🐼', '🚀'],
      unlockedThemes: ['default'],
      dailyQuests: createDailyQuests(today),
      mistakes: [],
      activeExam: null,
      banned: false,
      banReason: '',
      bannedAt: null,
      stats: {
        totalAnswered: 0,
        totalCorrect: 0,
        fastestSec: null,
        fastestLabel: '',
      },
    };

    const merged = {
      ...base,
      ...overrides,
      id: overrides.id ? String(overrides.id) : base.id,
      inventory: { ...base.inventory, ...(overrides.inventory || {}) },
      stats: { ...base.stats, ...(overrides.stats || {}) },
    };

    if (!merged.dailyQuests || merged.dailyQuests.date !== today) {
      merged.dailyQuests = createDailyQuests(today);
    }
    return merged;
  }

  function createDefaultDb() {
    return {
      version: 2,
      activeAccountId: null,
      adminPin: '1234',
      aiSettings: {
        apiKey: '',
        useAi: false,
      },
      accounts: {},
    };
  }

  function loadDb() {
    try {
      const rawDb = localStorage.getItem(DB_STORAGE_KEY);
      if (rawDb) {
        const parsed = JSON.parse(rawDb);
        const db = {
          ...createDefaultDb(),
          ...parsed,
          aiSettings: { apiKey: '', useAi: false, ...(parsed.aiSettings || {}) },
          accounts: {},
        };

        const rawAccounts = parsed.accounts || {};
        for (const [id, acc] of Object.entries(rawAccounts)) {
          db.accounts[id] = createAccount({ ...acc, id });
        }

        if (db.activeAccountId && !db.accounts[db.activeAccountId]) {
          const ids = Object.keys(db.accounts);
          db.activeAccountId = ids[0] || null;
        }
        return db;
      }

      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        const db = createDefaultDb();
        if (legacy.aiSettings) {
          db.aiSettings = { ...db.aiSettings, ...legacy.aiSettings };
        }
        if (legacy.onboarded) {
          const acc = createAccount(legacy);
          db.accounts[acc.id] = acc;
          db.activeAccountId = acc.id;
        }
        saveDb(db);
        return db;
      }

      return createDefaultDb();
    } catch (_err) {
      return createDefaultDb();
    }
  }

  function saveDb(db) {
    try {
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
    } catch (err) {
      console.error('Gagal menyimpan ke localStorage:', err);
    }
  }

  async function apiRequest(action, payload = null) {
    const options = payload
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          keepalive: true,
        }
      : { method: 'GET' };

    const res = await fetch(`api.php?action=${encodeURIComponent(action)}`, options);
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('PHP backend tidak aktif');
    }
    const data = await res.json();
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  async function initBackend(db) {
    if (!global.location || !global.location.protocol.startsWith('http')) {
      mysqlConnected = false;
      return { connected: false, db };
    }
    try {
      const data = await apiRequest('bootstrap');
      mysqlConnected = true;
      const remoteAccounts = {};
      for (const rawAcc of data.accounts || []) {
        const acc = createAccount(rawAcc);
        remoteAccounts[acc.id] = acc;
      }
      db.accounts = remoteAccounts;
      if (!db.activeAccountId || !db.accounts[db.activeAccountId]) {
        const ids = Object.keys(db.accounts);
        db.activeAccountId = ids[0] || null;
      }
      saveDb(db);
      return { connected: true, db };
    } catch (_err) {
      mysqlConnected = false;
      return { connected: false, db };
    }
  }

  function isMysqlMode() {
    return mysqlConnected;
  }

  async function createAccountRemote(db, overrides) {
    const localDraft = createAccount(overrides);
    if (mysqlConnected) {
      try {
        const data = await apiRequest('create_account', localDraft);
        const savedAcc = createAccount(data.account);
        db.accounts[savedAcc.id] = savedAcc;
        db.activeAccountId = savedAcc.id;
        saveDb(db);
        return savedAcc;
      } catch (err) {
        console.warn('Gagal simpan ke MySQL, fallback lokal:', err.message);
      }
    }
    db.accounts[localDraft.id] = localDraft;
    db.activeAccountId = localDraft.id;
    saveDb(db);
    return localDraft;
  }

  function syncAccountRemote(account) {
    if (!mysqlConnected || !account) return;
    apiRequest('save_account', account).catch((err) => {
      console.warn('Sinkronisasi MySQL tertunda:', err.message);
    });
  }

  async function deleteAccountRemote(accountId) {
    if (!mysqlConnected) return;
    try {
      await apiRequest('delete_account', { id: accountId });
    } catch (err) {
      console.warn('Gagal hapus akun di MySQL:', err.message);
    }
  }

  async function verifyAdminPinRemote(db, pin) {
    let ok;
    if (mysqlConnected) {
      try {
        const res = await fetch('api.php?action=verify_admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin }),
        });
        const data = await res.json();
        ok = Boolean(data.ok);
      } catch (_err) {
        ok = pin === db.adminPin;
      }
    } else {
      ok = pin === db.adminPin;
    }
    adminSessionPin = ok ? pin : '';
    return ok;
  }

  function clearAdminSession() {
    adminSessionPin = '';
  }

  // Ban / buka ban. Mode MySQL: diputuskan server (butuh PIN admin). Mode lokal: flag di localStorage.
  async function setBanRemote(db, accountId, banned, reason) {
    const acc = db.accounts[accountId];
    if (!acc) throw new Error('Akun tidak ditemukan.');
    if (mysqlConnected) {
      await apiRequest('set_ban', { id: accountId, banned, reason, pin: adminSessionPin });
    }
    acc.banned = Boolean(banned);
    acc.banReason = banned ? reason || 'Melanggar aturan' : '';
    acc.bannedAt = banned ? new Date().toISOString() : null;
    if (banned) acc.activeExam = null;
    saveDb(db);
  }

  async function changeAdminPinRemote(db, newPin) {
    db.adminPin = newPin;
    saveDb(db);
    if (mysqlConnected) {
      await apiRequest('change_admin_pin', { newPin, pin: adminSessionPin });
      adminSessionPin = newPin;
    }
  }

  async function importAllRemote(db, accountsList, adminPin) {
    if (mysqlConnected) {
      const data = await apiRequest('import_all', { accounts: accountsList, adminPin, pin: adminSessionPin });
      const nextAccounts = {};
      for (const rawAcc of data.accounts || []) {
        const acc = createAccount(rawAcc);
        nextAccounts[acc.id] = acc;
      }
      db.accounts = nextAccounts;
      db.activeAccountId = Object.keys(nextAccounts)[0] || null;
      saveDb(db);
      return db;
    }

    const nextAccounts = {};
    for (const rawAcc of accountsList) {
      const acc = createAccount(rawAcc);
      nextAccounts[acc.id] = acc;
    }
    db.accounts = nextAccounts;
    if (adminPin) db.adminPin = adminPin;
    db.activeAccountId = Object.keys(nextAccounts)[0] || null;
    saveDb(db);
    return db;
  }

  // ===== Leaderboard =====
  function toLeaderboardEntry(raw) {
    const stats = raw.stats || {};
    const fastest = stats.fastestSec == null ? null : Number(stats.fastestSec);
    return {
      id: String(raw.id),
      name: String(raw.name || 'Pelajar'),
      avatar: raw.avatar || '🦊',
      tier: raw.tier || 'SD',
      unlockedLevel: Number(raw.unlockedLevel) || 1,
      rpgLevel: Number(raw.rpgLevel) || 1,
      xp: Number(raw.xp) || 0,
      streak: Number(raw.streak) || 0,
      lastActiveDate: raw.lastActiveDate || null,
      hasShield: Boolean(raw.inventory && raw.inventory.shield > 0),
      totalAnswered: Number(stats.totalAnswered) || 0,
      totalCorrect: Number(stats.totalCorrect) || 0,
      fastestSec: fastest && fastest > 0 ? fastest : null,
      fastestLabel: String(stats.fastestLabel || ''),
      banned: Boolean(raw.banned),
    };
  }

  // Mode MySQL: ambil semua siswa dari server. Mode lokal: hanya akun di browser ini.
  async function getLeaderboardEntries(db) {
    const active = getActiveAccount(db);
    if (mysqlConnected) {
      try {
        const data = await apiRequest('leaderboard');
        const entries = (data.accounts || []).map(toLeaderboardEntry);
        // Data akun aktif di browser selalu paling baru (sinkronisasi ke server bersifat async)
        if (active) {
          const idx = entries.findIndex((e) => e.id === active.id);
          if (idx >= 0) entries[idx] = toLeaderboardEntry(active);
        }
        return { entries, source: 'mysql' };
      } catch (err) {
        console.warn('Gagal memuat leaderboard dari MySQL, pakai data lokal:', err.message);
      }
    }
    return {
      entries: Object.values(db.accounts).map(toLeaderboardEntry).filter((e) => !e.banned),
      source: 'local',
    };
  }

  function getActiveAccount(db) {
    if (!db || !db.activeAccountId) return null;
    return db.accounts[db.activeAccountId] || null;
  }

  function xpNeededForLevel(rpgLevel) {
    return 100 + (rpgLevel - 1) * 45;
  }

  function grantXp(account, amount) {
    account.xp += amount;
    let leveledUp = false;
    while (account.xp >= xpNeededForLevel(account.rpgLevel)) {
      account.xp -= xpNeededForLevel(account.rpgLevel);
      account.rpgLevel += 1;
      leveledUp = true;
    }
    return leveledUp;
  }

  function recordDailyActivity(account) {
    const today = getTodayStr();
    if (account.lastActiveDate === today) return { status: 'same' };

    const yesterday = getYesterdayStr();
    if (!account.lastActiveDate || account.lastActiveDate === yesterday) {
      account.streak += 1;
      account.lastActiveDate = today;
      return { status: 'incremented', streak: account.streak };
    }

    if (account.inventory.shield > 0) {
      account.inventory.shield -= 1;
      account.lastActiveDate = today;
      return { status: 'shielded', streak: account.streak };
    }

    account.streak = 1;
    account.lastActiveDate = today;
    return { status: 'reset', streak: 1 };
  }

  function incrementQuestProgress(account, questId, delta) {
    if (!account.dailyQuests || !Array.isArray(account.dailyQuests.items)) return [];
    const newlyCompleted = [];
    for (const q of account.dailyQuests.items) {
      if (q.id === questId && !q.claimed) {
        q.progress = Math.min(q.target, q.progress + delta);
        if (q.progress >= q.target) {
          q.claimed = true;
          account.coins += q.rewardCoins;
          newlyCompleted.push(q);
        }
      }
    }
    return newlyCompleted;
  }

  global.QuestStorage = {
    getTodayStr,
    createDailyQuests,
    createAccount,
    createDefaultDb,
    loadDb,
    saveDb,
    initBackend,
    isMysqlMode,
    createAccountRemote,
    syncAccountRemote,
    deleteAccountRemote,
    verifyAdminPinRemote,
    changeAdminPinRemote,
    importAllRemote,
    getActiveAccount,
    getLeaderboardEntries,
    setBanRemote,
    clearAdminSession,
    xpNeededForLevel,
    grantXp,
    recordDailyActivity,
    incrementQuestProgress,
  };
})(window);
