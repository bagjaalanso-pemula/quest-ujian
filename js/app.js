// Logika utama QuestUjian (Multi-Akun + Panel Admin)

(function () {
  const { SUBJECTS, TIER_CONFIG, getLevelConfig, buildLocalLevelQuestions } = window.QuestBank;
  const { testApiKey, generateLevelWithAI } = window.QuestAI;
  const {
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
    createAccount,
    createDefaultDb,
    getActiveAccount,
    getLeaderboardEntries,
    setBanRemote,
    clearAdminSession,
    xpNeededForLevel,
    grantXp,
    recordDailyActivity,
    incrementQuestProgress,
    getTodayStr,
  } = window.QuestStorage;

  let db = loadDb();
  let timerInterval = null;
  let freezeRemainingSec = 0;
  let toastTimeout = null;
  let pendingPromotionFromResult = false;
  let isAdminUnlocked = false;

  const SHOP_POWERUPS = [
    { id: 'p5050', icon: '✂️', name: '50:50 Hint', desc: 'Menghapus 2 pilihan jawaban salah pada soal aktif.', price: 30 },
    { id: 'freeze', icon: '❄️', name: 'Bekukan Waktu', desc: 'Menghentikan timer ujian selama 30 detik.', price: 40 },
    { id: 'skip', icon: '⚡', name: 'Skip Aman', desc: 'Melewati 1 soal sulit dan otomatis dianggap benar.', price: 55 },
    { id: 'doublexp', icon: '🧪', name: '2x XP Potion', desc: 'Menggandakan seluruh perolehan XP dalam 1 sesi level.', price: 50 },
    { id: 'shield', icon: '🛡️', name: 'Perisai Streak', desc: 'Melindungi daily streak jika kamu absen 1 hari.', price: 60 },
  ];

  const SHOP_COSMETICS = [
    { type: 'avatar', value: '🧑‍🚀', icon: '🧑‍🚀', name: 'Avatar Astronaut', desc: 'Jelajahi angkasa ilmu pengetahuan.', price: 80 },
    { type: 'avatar', value: '🧙‍♂️', icon: '🧙‍♂️', name: 'Avatar Penyihir Sains', desc: 'Ahli rumus dan eksperimen.', price: 100 },
    { type: 'avatar', value: '🤖', icon: '🤖', name: 'Avatar Robot Pintar', desc: 'Presisi tinggi dan cepat.', price: 120 },
    { type: 'avatar', value: '👑', icon: '👑', name: 'Avatar Raja Kuis', desc: 'Simbol penakluk ujian sejati.', price: 180 },
    { type: 'theme', value: 'cyber', icon: '💠', name: 'Tema Cyber Neon', desc: 'Tampilan futuristik biru neon.', price: 130 },
    { type: 'theme', value: 'emerald', icon: '🌿', name: 'Tema Emerald Forest', desc: 'Nuansa hijau fokus dan sejuk.', price: 130 },
    { type: 'theme', value: 'sakura', icon: '🌸', name: 'Tema Sakura Study', desc: 'Nuansa merah muda lembut.', price: 130 },
  ];

  const $ = (id) => document.getElementById(id);

  function activeAcc() {
    return getActiveAccount(db);
  }

  function persist(accountToSync = null) {
    saveDb(db);
    const target = accountToSync || activeAcc();
    if (target) {
      syncAccountRemote(target);
    }
  }

  function updateDbStatusUI() {
    const pill = $('db-status-pill');
    const notice = $('admin-db-notice');
    const mysqlOn = isMysqlMode();
    if (pill) {
      pill.textContent = mysqlOn ? '🗄️ MySQL Aktif' : '💾 Mode Lokal';
      pill.className = `badge-pill ${mysqlOn ? 'badge-ai' : 'badge-soft'}`;
    }
    if (notice) {
      notice.innerHTML = mysqlOn
        ? '<strong>✅ Terhubung ke MySQL Laragon (<code>quest_ujian</code>):</strong> Semua perubahan akun di sini langsung tersimpan ke database MySQL dan bisa dilihat di phpMyAdmin.'
        : '<strong>ℹ️ Catatan Mode Lokal:</strong> Saat ini web berjalan di mode <code>localStorage</code>. Pindahkan ke folder Laragon (<code>C:\\laragon\\www\\quest-ujian</code>) dan buka lewat <code>http://localhost/quest-ujian</code> agar tersambung ke MySQL.';
    }
  }

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => el.classList.add('hidden'), 3200);
  }

  function applyTheme() {
    const acc = activeAcc();
    document.documentElement.setAttribute('data-theme', (acc && acc.theme) || 'default');
  }

  function switchView(viewName) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = $(`view-${viewName}`);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    if (viewName === 'dashboard') renderDashboard();
    if (viewName === 'shop') renderShop();
    if (viewName === 'mistakes') renderMistakes();
    if (viewName === 'leaderboard') renderLeaderboard();
    if (viewName === 'settings') renderSettings();
    if (viewName === 'admin') renderAdminView();
  }

  function renderHud() {
    const state = activeAcc();
    if (!state) {
      $('hud-avatar').textContent = '👤';
      $('hud-name').textContent = 'Belum Ada Akun';
      $('hud-tier').textContent = 'Buat profil dulu';
      $('hud-rpg-level').textContent = 'Player Lv. 1';
      $('hud-xp-text').textContent = '0 / 100 XP';
      $('hud-xp-bar').style.width = '0%';
      $('hud-coins').textContent = '0';
      $('hud-streak').textContent = '0';
      $('mistake-badge').classList.add('hidden');
      return;
    }

    $('hud-avatar').textContent = state.avatar;
    $('hud-name').textContent = state.name;
    const tierInfo = TIER_CONFIG[state.tier];
    const lvLabel =
      state.tier === 'UMUM'
        ? `${tierInfo.label} • Lv. ${state.unlockedLevel} (∞)`
        : `${tierInfo.label} • Lv. ${Math.min(state.unlockedLevel, tierInfo.targetLevel)}/${tierInfo.targetLevel}`;
    $('hud-tier').textContent = lvLabel;

    $('hud-rpg-level').textContent = `Player Lv. ${state.rpgLevel}`;
    const needed = xpNeededForLevel(state.rpgLevel);
    $('hud-xp-text').textContent = `${state.xp} / ${needed} XP`;
    $('hud-xp-bar').style.width = `${Math.min(100, Math.round((state.xp / needed) * 100))}%`;
    $('hud-coins').textContent = state.coins;
    $('hud-streak').textContent = state.streak;

    const mCount = state.mistakes.length;
    const badge = $('mistake-badge');
    badge.textContent = mCount;
    badge.classList.toggle('hidden', mCount === 0);
  }

  function renderDashboard() {
    const state = activeAcc();
    if (!state) {
      openOnboardingModal();
      return;
    }

    if (state.banned) openBanModal();

    const tierInfo = TIER_CONFIG[state.tier];
    const isUmum = state.tier === 'UMUM';
    const isEligiblePromote = !isUmum && state.unlockedLevel > tierInfo.targetLevel;

    $('tier-badge').textContent = `Jenjang ${tierInfo.label}`;
    $('endless-badge').classList.toggle('hidden', !isUmum);

    if (isUmum) {
      $('hero-title').textContent = 'Mode Umum Abadi (Level Tak Terbatas)';
      $('hero-subtitle').textContent =
        'Selamat datang di arena tanpa batas! Taklukkan level 10, 100, hingga 1000+ dengan 30 soal lintas mapel yang terus meningkat kesulitannya.';
      $('target-label').textContent = 'Pencapaian Saat Ini';
      $('target-progress').textContent = `Level ${state.unlockedLevel} / ∞`;
      $('btn-ascend-ready').classList.add('hidden');
    } else {
      $('hero-title').textContent = `Perjalanan Jenjang ${tierInfo.label}`;
      $('hero-subtitle').textContent = `Setiap level berisi 30 soal dari 6 mapel umum. Selesaikan sampai Level ${tierInfo.targetLevel} untuk membuka pilihan naik ke ${TIER_CONFIG[tierInfo.nextTier].label}!`;
      $('target-label').textContent = `Target Kelulusan ${tierInfo.label}`;
      const shownLv = Math.min(state.unlockedLevel, tierInfo.targetLevel);
      $('target-progress').textContent = isEligiblePromote
        ? `Tuntas (${tierInfo.targetLevel} / ${tierInfo.targetLevel}) ✅`
        : `Level ${shownLv} / ${tierInfo.targetLevel}`;
      $('btn-ascend-ready').textContent = `🎓 Naik ke ${TIER_CONFIG[tierInfo.nextTier].label}!`;
      $('btn-ascend-ready').classList.toggle('hidden', !isEligiblePromote);
    }

    const alumniEl = $('alumni-badges');
    alumniEl.innerHTML = '';
    for (const b of state.alumniBadges) {
      const span = document.createElement('span');
      span.className = 'alumni-badge';
      span.textContent = b;
      alumniEl.appendChild(span);
    }

    $('daily-date').textContent = `Tanggal: ${getTodayStr()}`;
    const qList = $('daily-quests-list');
    qList.innerHTML = '';
    for (const q of state.dailyQuests.items) {
      const item = document.createElement('div');
      item.className = `quest-item ${q.claimed ? 'done' : ''}`;
      item.innerHTML = `
        <div>
          <strong>${q.title}</strong>
          <div class="muted-small">Progres: ${q.progress} / ${q.target}</div>
        </div>
        <span class="badge-pill ${q.claimed ? 'badge-ai' : 'badge-gold'}">
          ${q.claimed ? '✅ Klaim' : `+${q.rewardCoins} 🪙`}
        </span>
      `;
      qList.appendChild(item);
    }

    const invEl = $('inventory-summary');
    invEl.innerHTML = `
      <span class="inv-chip">✂️ 50:50: <strong>${state.inventory.p5050}</strong></span>
      <span class="inv-chip">❄️ Freeze: <strong>${state.inventory.freeze}</strong></span>
      <span class="inv-chip">⚡ Skip: <strong>${state.inventory.skip}</strong></span>
      <span class="inv-chip">🧪 2x XP: <strong>${state.inventory.doublexp}</strong></span>
      <span class="inv-chip">🛡️ Perisai: <strong>${state.inventory.shield}</strong></span>
    `;

    const resumeBox = $('resume-banner');
    if (state.activeExam) {
      resumeBox.classList.remove('hidden');
      const answeredCount = state.activeExam.answers.filter((a) => a !== null).length;
      $('resume-info').textContent = `${TIER_CONFIG[state.activeExam.tier].label} Lv.${state.activeExam.level} • Terjawab ${answeredCount}/30 soal`;
    } else {
      resumeBox.classList.add('hidden');
    }

    renderLevelsGrid();
  }

  function renderLevelsGrid() {
    const state = activeAcc();
    if (!state) return;
    const grid = $('levels-grid');
    grid.innerHTML = '';
    const isUmum = state.tier === 'UMUM';
    const jumpBox = $('umum-jump-box');

    let levelsToRender = [];
    if (!isUmum) {
      jumpBox.classList.add('hidden');
      levelsToRender = [1, 2, 3, 4, 5];
    } else {
      jumpBox.classList.remove('hidden');
      $('umum-max-lbl').textContent = state.unlockedLevel;
      const inputEl = $('umum-level-input');
      inputEl.max = state.unlockedLevel;
      if (Number(inputEl.value) > state.unlockedLevel || Number(inputEl.value) < 1) {
        inputEl.value = state.unlockedLevel;
      }
      const startLv = Math.max(1, state.unlockedLevel - 6);
      const endLv = state.unlockedLevel + 4;
      for (let lv = startLv; lv <= endLv; lv++) {
        levelsToRender.push(lv);
      }
    }

    for (const lv of levelsToRender) {
      const unlocked = lv <= state.unlockedLevel;
      const cfg = getLevelConfig(state.tier, lv);
      const starCount = state.levelStars[`${state.tier}_${lv}`] || 0;
      const starsStr = starCount > 0 ? '⭐'.repeat(starCount) + '☆'.repeat(3 - starCount) : '☆☆☆';
      const mins = Math.round(cfg.durationSec / 60);

      const card = document.createElement('div');
      card.className = `level-card ${unlocked ? 'unlocked' : 'locked'} ${cfg.isBoss ? 'boss' : ''}`;
      card.innerHTML = `
        <div class="level-top">
          <span class="level-num">Level ${lv}</span>
          <span class="diff-pill ${cfg.cls}">${cfg.name}</span>
        </div>
        <div class="level-meta">
          <div>📝 30 Soal • ⏱️ ${mins} mnt</div>
          <div>🎁 ${cfg.xpMult}x XP • ${cfg.coinMult}x Coin</div>
          <div style="margin-top:4px;">${starsStr}</div>
        </div>
        <button class="btn ${unlocked ? (cfg.isBoss ? 'btn-gold' : 'btn-primary') : 'btn-ghost'}" ${unlocked ? '' : 'disabled'}>
          ${unlocked ? (starCount > 0 ? 'Mainkan Ulang' : 'Mulai Level') : '🔒 Terkunci'}
        </button>
      `;

      if (unlocked) {
        card.querySelector('button').addEventListener('click', () => startLevel(state.tier, lv));
      }
      grid.appendChild(card);
    }
  }

  async function startLevel(tier, level) {
    const state = activeAcc();
    if (!state) return;
    if (state.banned) {
      openBanModal();
      return;
    }

    if (state.activeExam) {
      const ok = confirm(
        `Kamu masih punya ujian yang tersimpan (${TIER_CONFIG[state.activeExam.tier].label} Lv.${state.activeExam.level}). Timpa dan mulai level baru?`
      );
      if (!ok) return;
    }

    const cfg = getLevelConfig(tier, level);
    let questions = null;
    let usedAi = false;

    if (db.aiSettings.useAi && db.aiSettings.apiKey.trim()) {
      $('loading-title').textContent = `AI Sedang Membuat 30 Soal (${TIER_CONFIG[tier].label} Lv.${level})...`;
      $('loading-desc').textContent = 'Menyesuaikan tingkat kesulitan lintas 6 mata pelajaran umum.';
      $('loading-overlay').classList.remove('hidden');

      questions = await generateLevelWithAI(db.aiSettings.apiKey, tier, level, cfg.name);
      $('loading-overlay').classList.add('hidden');

      if (questions && questions.length === 30) {
        usedAi = true;
      } else {
        showToast('AI gagal/lambat merespons — memakai bank soal lokal otomatis.');
      }
    }

    if (!questions) {
      questions = buildLocalLevelQuestions(tier, level);
    }

    state.activeExam = {
      tier,
      level,
      usedAi,
      questions,
      currentIndex: 0,
      answers: new Array(30).fill(null),
      flagged: new Array(30).fill(false),
      eliminated: {},
      skippedCorrect: {},
      timeLeftSec: cfg.durationSec,
      combo: 0,
      maxCombo: 0,
      earnedXp: 0,
      earnedCoins: 0,
      doubleXpActive: false,
    };

    recordDailyActivity(state);
    persist();
    renderHud();
    openExamArena();
  }

  function openExamArena() {
    const state = activeAcc();
    if (!state || !state.activeExam) return;
    if (state.banned) {
      openBanModal();
      return;
    }
    switchView('exam');
    renderExamQuestion();
    startExamTimer();
  }

  function startExamTimer() {
    clearInterval(timerInterval);
    freezeRemainingSec = 0;
    updateTimerDisplay();

    timerInterval = setInterval(() => {
      const state = activeAcc();
      if (!state || !state.activeExam) {
        clearInterval(timerInterval);
        return;
      }
      if (freezeRemainingSec > 0) {
        freezeRemainingSec -= 1;
        updateTimerDisplay();
        return;
      }
      state.activeExam.timeLeftSec -= 1;
      if (state.activeExam.timeLeftSec <= 0) {
        state.activeExam.timeLeftSec = 0;
        clearInterval(timerInterval);
        persist();
        showToast('⏰ Waktu habis! Ujian diselesaikan otomatis.');
        finishExam(true);
        return;
      }
      if (state.activeExam.timeLeftSec % 5 === 0) {
        persist();
      }
      updateTimerDisplay();
    }, 1000);
  }

  function updateTimerDisplay() {
    const state = activeAcc();
    if (!state || !state.activeExam) return;
    const sec = state.activeExam.timeLeftSec;
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    const el = $('exam-timer');

    if (freezeRemainingSec > 0) {
      el.textContent = `❄️ Beku ${freezeRemainingSec}d (${m}:${s})`;
      el.className = 'timer-pill frozen';
    } else {
      el.textContent = `⏱️ ${m}:${s}`;
      el.className = sec <= 60 ? 'timer-pill danger' : 'timer-pill';
    }
  }

  function renderExamQuestion() {
    const state = activeAcc();
    if (!state || !state.activeExam) return;
    const exam = state.activeExam;
    const idx = exam.currentIndex;
    const q = exam.questions[idx];
    const cfg = getLevelConfig(exam.tier, exam.level);
    const subjObj = SUBJECTS.find((s) => s.id === q.subject) || { label: `📘 ${q.subject}` };

    $('exam-tier-tag').textContent = `${TIER_CONFIG[exam.tier].label} • Level ${exam.level}`;
    $('exam-diff-tag').textContent = cfg.name;
    $('exam-ai-tag').classList.toggle('hidden', !exam.usedAi);

    const comboMult = exam.combo >= 5 ? 'x2' : exam.combo >= 3 ? 'x1.5' : 'x1';
    $('exam-combo').textContent = `🔥 Combo ${exam.combo} (${comboMult})`;

    $('exam-subject-label').textContent = subjObj.label;
    $('exam-question-counter').textContent = `Soal ${idx + 1} dari 30`;
    $('exam-progress-bar').style.width = `${Math.round(((idx + 1) / 30) * 100)}%`;

    $('question-text').textContent = q.q;

    const userAns = exam.answers[idx];
    const isAnswered = userAns !== null;
    const eliminatedList = exam.eliminated[idx] || [];
    const optList = $('options-list');
    optList.innerHTML = '';

    const letters = ['A', 'B', 'C', 'D'];
    q.options.forEach((optText, optIdx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';

      if (eliminatedList.includes(optIdx)) btn.classList.add('eliminated');

      if (isAnswered) {
        btn.disabled = true;
        if (optIdx === q.answer) btn.classList.add('correct');
        else if (optIdx === userAns) btn.classList.add('wrong');
      }

      btn.innerHTML = `<span class="opt-letter">${letters[optIdx]}</span><span>${optText}</span>`;
      if (!isAnswered && !eliminatedList.includes(optIdx)) {
        btn.addEventListener('click', () => handleAnswerSelect(optIdx));
      }
      optList.appendChild(btn);
    });

    const fb = $('answer-feedback');
    if (isAnswered) {
      const isCorrect = userAns === q.answer || exam.skippedCorrect[idx];
      fb.className = `feedback-box ${isCorrect ? 'correct' : 'wrong'}`;
      fb.innerHTML = `
        <strong>${isCorrect ? '✅ Jawaban Benar!' : '❌ Kurang Tepat.'}</strong>
        <p style="margin-top:4px;">${q.explanation}</p>
      `;
      fb.classList.remove('hidden');
    } else {
      fb.classList.add('hidden');
    }

    $('qty-5050').textContent = state.inventory.p5050;
    $('qty-freeze').textContent = state.inventory.freeze;
    $('qty-skip').textContent = state.inventory.skip;

    $('use-5050').disabled = isAnswered || state.inventory.p5050 <= 0 || eliminatedList.length > 0;
    $('use-freeze').disabled = state.inventory.freeze <= 0 || freezeRemainingSec > 0;
    $('use-skip').disabled = isAnswered || state.inventory.skip <= 0;
    $('use-doublexp').disabled = exam.doubleXpActive || state.inventory.doublexp <= 0;
    if (exam.doubleXpActive) {
      $('use-doublexp').innerHTML = '🧪 2x XP Aktif! <span id="qty-doublexp" class="hidden">0</span>';
    } else {
      $('use-doublexp').innerHTML = `🧪 2x XP (<span id="qty-doublexp">${state.inventory.doublexp}</span>)`;
    }

    $('btn-prev-q').disabled = idx === 0;
    $('btn-next-q').classList.toggle('hidden', idx === 29);
    const allAnswered = exam.answers.every((a) => a !== null);
    $('btn-finish-exam').classList.toggle('hidden', idx !== 29 && !allAnswered);
    $('btn-flag-q').textContent = exam.flagged[idx] ? '🚩 Hapus Tanda' : '🚩 Ragu-ragu';

    const navGrid = $('question-nav-grid');
    navGrid.innerHTML = '';
    for (let i = 0; i < 30; i++) {
      const numBtn = document.createElement('button');
      numBtn.type = 'button';
      numBtn.textContent = i + 1;
      numBtn.className = 'q-num-btn';
      if (i === idx) numBtn.classList.add('current');
      if (exam.flagged[i]) {
        numBtn.classList.add('flagged');
      } else if (exam.answers[i] !== null) {
        const right = exam.answers[i] === exam.questions[i].answer;
        numBtn.classList.add(right ? 'answered' : 'wrong-ans');
      }
      numBtn.addEventListener('click', () => {
        exam.currentIndex = i;
        persist();
        renderExamQuestion();
      });
      navGrid.appendChild(numBtn);
    }
  }

  function handleAnswerSelect(optIdx) {
    const state = activeAcc();
    if (!state || !state.activeExam) return;
    const exam = state.activeExam;
    const idx = exam.currentIndex;
    if (exam.answers[idx] !== null) return;

    const q = exam.questions[idx];
    const cfg = getLevelConfig(exam.tier, exam.level);
    exam.answers[idx] = optIdx;
    const isCorrect = optIdx === q.answer;

    ensureStats(state);
    state.stats.totalAnswered += 1;
    if (isCorrect) state.stats.totalCorrect += 1;

    if (isCorrect) {
      exam.combo += 1;
      if (exam.combo > exam.maxCombo) exam.maxCombo = exam.combo;
      const comboMult = exam.combo >= 5 ? 2 : exam.combo >= 3 ? 1.5 : 1;
      const xpBoost = exam.doubleXpActive ? 2 : 1;

      const gainXp = Math.round(10 * cfg.xpMult * comboMult * xpBoost);
      const gainCoins = Math.round(5 * cfg.coinMult * comboMult);

      exam.earnedXp += gainXp;
      exam.earnedCoins += gainCoins;
      state.coins += gainCoins;
      const leveled = grantXp(state, gainXp);
      if (leveled) showToast(`🎉 Naik ke Player Level ${state.rpgLevel}!`);

      const completedQ = incrementQuestProgress(state, 'q_answer10', 1);
      if (exam.combo >= 3) {
        completedQ.push(...incrementQuestProgress(state, 'q_combo3', 1));
      }
      completedQ.forEach((cq) => showToast(`🎯 Misi Selesai: ${cq.title} (+${cq.rewardCoins}🪙)`));
    } else {
      exam.combo = 0;
      const exists = state.mistakes.some((m) => m.q === q.q);
      if (!exists) {
        state.mistakes.unshift({
          id: Date.now() + Math.random(),
          tier: exam.tier,
          subject: q.subject,
          q: q.q,
          options: q.options,
          answer: q.answer,
          explanation: q.explanation,
        });
        if (state.mistakes.length > 50) state.mistakes.pop();
      }
    }

    persist();
    renderHud();
    renderExamQuestion();
  }

  function finishExam(forceAuto = false) {
    const state = activeAcc();
    if (!state || !state.activeExam) return;
    const exam = state.activeExam;

    const unanswered = exam.answers.filter((a) => a === null).length;
    if (!forceAuto && unanswered > 0) {
      const ok = confirm(`Masih ada ${unanswered} soal belum dijawab. Tetap selesaikan level ini?`);
      if (!ok) return;
    }

    clearInterval(timerInterval);
    freezeRemainingSec = 0;

    let correctTotal = 0;
    const perSubject = {};
    for (const s of SUBJECTS) {
      perSubject[s.id] = { label: s.label, correct: 0, total: 0 };
    }

    exam.questions.forEach((q, idx) => {
      if (!perSubject[q.subject]) {
        perSubject[q.subject] = { label: q.subject, correct: 0, total: 0 };
      }
      perSubject[q.subject].total += 1;
      if (exam.answers[idx] === q.answer) {
        correctTotal += 1;
        perSubject[q.subject].correct += 1;
      }
    });

    const accuracy = Math.round((correctTotal / 30) * 100);
    let stars = 0;
    if (accuracy >= 90) stars = 3;
    else if (accuracy >= 75) stars = 2;
    else if (accuracy >= 60) stars = 1;

    const cfg = getLevelConfig(exam.tier, exam.level);
    let bonusCoins = 0;
    if (stars > 0) {
      bonusCoins = Math.round((stars * 15 + (cfg.isBoss ? 40 : 0)) * cfg.coinMult);
      state.coins += bonusCoins;
    }

    const totalCoinsEarned = exam.earnedCoins + bonusCoins;
    const passed = stars >= 1;

    // Rekor pengerjaan tercepat: hanya level yang lulus DAN semua 30 soal terjawab
    if (passed && unanswered === 0) {
      ensureStats(state);
      const timeUsed = Math.max(1, cfg.durationSec - exam.timeLeftSec);
      if (state.stats.fastestSec == null || timeUsed < state.stats.fastestSec) {
        state.stats.fastestSec = timeUsed;
        state.stats.fastestLabel = `${TIER_CONFIG[exam.tier].label} Lv.${exam.level}`;
        showToast(`⚡ Rekor tercepat baru: ${formatDuration(timeUsed)} (${state.stats.fastestLabel})!`);
      }
    }

    const starKey = `${exam.tier}_${exam.level}`;
    if (stars > (state.levelStars[starKey] || 0)) {
      state.levelStars[starKey] = stars;
    }

    const tierInfo = TIER_CONFIG[exam.tier];
    let unlockedNext = false;
    pendingPromotionFromResult = false;

    if (passed && exam.level >= state.unlockedLevel) {
      if (exam.tier === 'UMUM' || exam.level < tierInfo.targetLevel) {
        state.unlockedLevel = exam.level + 1;
        unlockedNext = true;
      } else if (exam.level === tierInfo.targetLevel) {
        state.unlockedLevel = tierInfo.targetLevel + 1;
        pendingPromotionFromResult = true;
      }
    }

    const questRewards = incrementQuestProgress(state, 'q_finish1', 1);
    questRewards.forEach((cq) => showToast(`🎯 Misi Selesai: ${cq.title} (+${cq.rewardCoins}🪙)`));

    const finishedInfo = {
      tier: exam.tier,
      level: exam.level,
      correctTotal,
      accuracy,
      stars,
      passed,
      earnedXp: exam.earnedXp,
      totalCoinsEarned,
      perSubject,
      unlockedNext,
    };

    state.activeExam = null;
    persist();
    renderHud();
    showResultView(finishedInfo);
  }

  function showResultView(info) {
    const state = activeAcc();
    switchView('result');
    $('result-stars').textContent = info.stars > 0 ? '⭐'.repeat(info.stars) + '☆'.repeat(3 - info.stars) : '💔';
    $('result-title').textContent = info.passed
      ? `Level ${info.level} (${TIER_CONFIG[info.tier].label}) Berhasil!`
      : `Level ${info.level} Belum Lulus`;
    $('result-subtitle').textContent = info.passed
      ? 'Mantap! Progres dan hadiah sudah disimpan ke akunmu.'
      : 'Minimal butuh 60% (18/30 benar) untuk lulus dan membuka level berikutnya.';

    $('res-score').textContent = `${info.correctTotal} / 30`;
    $('res-accuracy').textContent = `${info.accuracy}%`;
    $('res-xp').textContent = `+${info.earnedXp} XP`;
    $('res-coins').textContent = `+${info.totalCoinsEarned} 🪙`;

    const bd = $('subject-breakdown');
    bd.innerHTML = '';
    Object.values(info.perSubject).forEach((s) => {
      if (s.total === 0) return;
      const pct = Math.round((s.correct / s.total) * 100);
      const card = document.createElement('div');
      card.className = 'breakdown-item';
      card.innerHTML = `
        <div class="breakdown-top">
          <span>${s.label}</span>
          <span>${s.correct} / ${s.total} (${pct}%)</span>
        </div>
        <div class="progress-bar small">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
      `;
      bd.appendChild(card);
    });

    const nextBtn = $('btn-result-next');
    const tierInfo = TIER_CONFIG[info.tier];
    const canGoNextSameTier =
      info.passed && (info.tier === 'UMUM' || info.level < tierInfo.targetLevel);
    nextBtn.classList.toggle('hidden', !canGoNextSameTier);
    nextBtn.onclick = () => startLevel(info.tier, info.level + 1);

    $('btn-result-retry').onclick = () => startLevel(info.tier, info.level);

    if (pendingPromotionFromResult && state && state.tier !== 'UMUM') {
      openPromotionModal();
    }
  }

  function openPromotionModal() {
    const state = activeAcc();
    if (!state) return;
    const currentInfo = TIER_CONFIG[state.tier];
    if (!currentInfo.nextTier) return;
    const nextInfo = TIER_CONFIG[currentInfo.nextTier];

    $('promo-title').textContent = `Selamat! Kamu Lulus Jenjang ${currentInfo.label}!`;
    $('promo-desc').textContent =
      nextInfo.label === 'Umum'
        ? 'Kamu telah menuntaskan seluruh level sekolah! Gerbang Mode Umum Abadi (Level 1 hingga 1000+) kini terbuka!'
        : `Kamu sudah memenuhi target level ${currentInfo.label}. Mau langsung lanjut ke jenjang ${nextInfo.label}?`;

    $('promo-details').innerHTML = `
      <div><strong>Jika Lanjut ke ${nextInfo.label}:</strong></div>
      <ul style="margin:8px 0 0 18px; line-height:1.6;">
        <li>Level jenjang diulang kembali ke <strong>Level 1</strong> dengan soal baru jenjang ${nextInfo.label}.</li>
        <li>Mendapat Badge <strong>${currentInfo.alumniBadge}</strong> & bonus <strong>+100 🪙</strong>.</li>
        <li>Koin, Player Level RPG, Power-Up, Avatar & Tema tetap aman terbawa!</li>
      </ul>
    `;

    $('promotion-modal').classList.remove('hidden');
  }

  function promoteToNextTier() {
    const state = activeAcc();
    if (!state) return;
    const currentInfo = TIER_CONFIG[state.tier];
    if (!currentInfo.nextTier) return;

    if (!state.alumniBadges.includes(currentInfo.alumniBadge)) {
      state.alumniBadges.push(currentInfo.alumniBadge);
    }
    state.tier = currentInfo.nextTier;
    state.unlockedLevel = 1;
    state.coins += 100;
    state.activeExam = null;

    persist();
    $('promotion-modal').classList.add('hidden');
    renderHud();
    switchView('dashboard');
    showToast(`🎓 Resmi naik ke jenjang ${TIER_CONFIG[state.tier].label}! Level dimulai dari 1 (+100 🪙)`);
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function openBanModal() {
    const acc = activeAcc();
    if (!acc) return;
    clearInterval(timerInterval);
    $('ban-modal-desc').textContent = `Akun "${acc.name}" diblokir oleh admin. Alasan: ${acc.banReason || 'Melanggar aturan'}. Hubungi admin/guru jika merasa ini keliru.`;
    $('ban-modal').classList.remove('hidden');
  }

  function ensureStats(account) {
    if (!account.stats) {
      account.stats = { totalAnswered: 0, totalCorrect: 0, fastestSec: null, fastestLabel: '' };
    }
  }

  function formatDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  // ===== Leaderboard =====
  let leaderboardCategory = 'streak';
  let leaderboardRequestId = 0;

  function getYesterdayStrLocal() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // Streak yang sudah putus (tidak aktif sejak kemarin & tanpa Perisai) tidak dihitung
  function effectiveStreak(e) {
    if (!e.streak) return 0;
    if (!e.lastActiveDate) return e.streak;
    if (e.lastActiveDate === getTodayStr() || e.lastActiveDate === getYesterdayStrLocal()) return e.streak;
    return e.hasShield ? e.streak : 0;
  }

  function tierLevelLabel(e) {
    const info = TIER_CONFIG[e.tier];
    if (!info) return e.tier;
    if (e.tier === 'UMUM') return `${info.label} • Lv. ${e.unlockedLevel}`;
    return `${info.label} • Lv. ${Math.min(e.unlockedLevel, info.targetLevel)}/${info.targetLevel}`;
  }

  const LB_CATEGORIES = {
    streak: {
      desc: 'Siapa yang paling rajin belajar setiap hari tanpa putus. Streak yang sudah putus tidak dihitung.',
      empty: 'Belum ada yang punya streak aktif. Kerjakan soal hari ini untuk memulai!',
      include: (e) => effectiveStreak(e) > 0,
      compare: (a, b) => effectiveStreak(b) - effectiveStreak(a) || b.rpgLevel - a.rpgLevel,
      value: (e) => `🔥 ${effectiveStreak(e)} hari`,
      sub: (e) => tierLevelLabel(e),
    },
    answered: {
      desc: 'Total soal yang pernah dijawab (benar maupun salah) sejak akun dibuat.',
      empty: 'Belum ada soal yang dikerjakan. Mulai level pertamamu!',
      include: (e) => e.totalAnswered > 0,
      compare: (a, b) => b.totalAnswered - a.totalAnswered || b.totalCorrect - a.totalCorrect,
      value: (e) => `📝 ${e.totalAnswered} soal`,
      sub: (e) => `${Math.round((e.totalCorrect / e.totalAnswered) * 100)}% benar (${e.totalCorrect}/${e.totalAnswered})`,
    },
    fastest: {
      desc: 'Waktu tercepat menyelesaikan 1 level (30 soal) sampai lulus, dengan semua soal terjawab.',
      empty: 'Belum ada rekor. Selesaikan 1 level sampai lulus dan jawab semua 30 soal!',
      include: (e) => e.fastestSec != null,
      compare: (a, b) => a.fastestSec - b.fastestSec,
      value: (e) => `⚡ ${formatDuration(e.fastestSec)}`,
      sub: (e) => (e.fastestLabel ? `Rekor di ${e.fastestLabel}` : 'Rekor level'),
    },
    level: {
      desc: 'Peringkat berdasarkan Player Level RPG (lalu total XP). Jenjang & level peta ditampilkan di bawah nama.',
      empty: 'Belum ada pemain.',
      include: () => true,
      compare: (a, b) => b.rpgLevel - a.rpgLevel || b.xp - a.xp,
      value: (e) => `👑 Lv. ${e.rpgLevel}`,
      sub: (e) => `${tierLevelLabel(e)} • ${e.xp} XP`,
    },
  };

  function buildLbRow(entry, rank, cat, isMe) {
    const row = document.createElement('div');
    row.className = `lb-row ${rank <= 3 ? `lb-top lb-rank-${rank}` : ''} ${isMe ? 'lb-me' : ''}`;

    const rankEl = document.createElement('div');
    rankEl.className = 'lb-rank';
    rankEl.textContent = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;

    const avatarEl = document.createElement('div');
    avatarEl.className = 'lb-avatar';
    avatarEl.textContent = entry.avatar;

    const info = document.createElement('div');
    info.className = 'lb-info';
    const nameEl = document.createElement('div');
    nameEl.className = 'lb-name';
    nameEl.textContent = entry.name;
    if (isMe) {
      const you = document.createElement('span');
      you.className = 'badge-pill badge-ai';
      you.textContent = 'Kamu';
      nameEl.appendChild(you);
    }
    const subEl = document.createElement('div');
    subEl.className = 'muted-small';
    subEl.textContent = cat.sub(entry);
    info.append(nameEl, subEl);

    const valueEl = document.createElement('div');
    valueEl.className = 'lb-value';
    valueEl.textContent = cat.value(entry);

    row.append(rankEl, avatarEl, info, valueEl);
    return row;
  }

  async function renderLeaderboard() {
    const requestId = ++leaderboardRequestId;
    const cat = LB_CATEGORIES[leaderboardCategory];
    document.querySelectorAll('.lb-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.lb === leaderboardCategory);
    });
    $('lb-desc').textContent = cat.desc;

    const listEl = $('lb-list');
    listEl.innerHTML = '<p class="muted">Memuat peringkat...</p>';

    const { entries, source } = await getLeaderboardEntries(db);
    if (requestId !== leaderboardRequestId) return; // ada permintaan yang lebih baru

    $('lb-source').textContent =
      source === 'mysql'
        ? `🗄️ Menampilkan seluruh siswa dari database MySQL (${entries.length} akun).`
        : `💾 Mode lokal: hanya akun yang ada di browser ini (${entries.length} akun). Hubungkan ke MySQL agar semua siswa masuk satu papan.`;

    const ranked = entries.filter(cat.include).sort(cat.compare);
    listEl.innerHTML = '';

    if (ranked.length === 0) {
      listEl.innerHTML = `<p class="muted">${cat.empty}</p>`;
      return;
    }

    const meId = db.activeAccountId;
    const TOP_N = 20;
    ranked.slice(0, TOP_N).forEach((entry, i) => {
      listEl.appendChild(buildLbRow(entry, i + 1, cat, entry.id === meId));
    });

    const myIdx = ranked.findIndex((e) => e.id === meId);
    if (myIdx >= TOP_N) {
      const sep = document.createElement('div');
      sep.className = 'lb-sep muted-small';
      sep.textContent = '• • •';
      listEl.appendChild(sep);
      listEl.appendChild(buildLbRow(ranked[myIdx], myIdx + 1, cat, true));
    } else if (myIdx === -1 && meId) {
      const hint = document.createElement('p');
      hint.className = 'muted-small lb-hint';
      hint.textContent = 'Kamu belum masuk papan ini. Kerjakan soal untuk naik ke peringkat!';
      listEl.appendChild(hint);
    }
  }

  // Shop Rendering
  function renderShop() {
    const state = activeAcc();
    if (!state) return;
    $('shop-coins').textContent = state.coins;
    const pGrid = $('shop-powerups');
    pGrid.innerHTML = '';

    for (const item of SHOP_POWERUPS) {
      const owned = state.inventory[item.id] || 0;
      const el = document.createElement('div');
      el.className = 'shop-item';
      el.innerHTML = `
        <div>
          <div class="shop-icon">${item.icon}</div>
          <h4 style="margin:6px 0 4px;">${item.name}</h4>
          <p class="muted-small">${item.desc}</p>
        </div>
        <div class="shop-foot">
          <span class="muted-small">Dimiliki: <strong>${owned}</strong></span>
          <button class="btn btn-gold" ${state.coins < item.price ? 'disabled' : ''}>Beli ${item.price} 🪙</button>
        </div>
      `;
      el.querySelector('button').addEventListener('click', () => {
        if (state.coins < item.price) return;
        state.coins -= item.price;
        state.inventory[item.id] = (state.inventory[item.id] || 0) + 1;
        persist();
        renderHud();
        renderShop();
        showToast(`Berhasil membeli ${item.name}!`);
      });
      pGrid.appendChild(el);
    }

    const cGrid = $('shop-cosmetics');
    cGrid.innerHTML = '';
    for (const item of SHOP_COSMETICS) {
      const isAvatar = item.type === 'avatar';
      const unlocked = isAvatar
        ? state.unlockedAvatars.includes(item.value)
        : state.unlockedThemes.includes(item.value);
      const equipped = isAvatar ? state.avatar === item.value : state.theme === item.value;

      const el = document.createElement('div');
      el.className = 'shop-item';
      el.innerHTML = `
        <div>
          <div class="shop-icon">${item.icon}</div>
          <h4 style="margin:6px 0 4px;">${item.name}</h4>
          <p class="muted-small">${item.desc}</p>
        </div>
        <div class="shop-foot">
          <span class="muted-small">${equipped ? '✅ Dipakai' : unlocked ? 'Sudah dimiliki' : `${item.price} 🪙`}</span>
          <button class="btn ${equipped ? 'btn-ghost' : unlocked ? 'btn-primary' : 'btn-gold'}" ${
        equipped || (!unlocked && state.coins < item.price) ? 'disabled' : ''
      }>
            ${equipped ? 'Aktif' : unlocked ? 'Pakai' : `Beli ${item.price} 🪙`}
          </button>
        </div>
      `;

      el.querySelector('button').addEventListener('click', () => {
        if (!unlocked) {
          if (state.coins < item.price) return;
          state.coins -= item.price;
          if (isAvatar) state.unlockedAvatars.push(item.value);
          else state.unlockedThemes.push(item.value);
          showToast(`Membuka ${item.name}!`);
        }
        if (isAvatar) state.avatar = item.value;
        else {
          state.theme = item.value;
          applyTheme();
        }
        persist();
        renderHud();
        renderShop();
      });
      cGrid.appendChild(el);
    }
  }

  // Mistakes Notebook
  function renderMistakes() {
    const state = activeAcc();
    if (!state) return;
    const list = $('mistakes-list');
    list.innerHTML = '';
    if (state.mistakes.length === 0) {
      list.innerHTML = `<p class="muted">Belum ada catatan soal salah. Pertahankan ketelitianmu! 🎯</p>`;
      return;
    }

    state.mistakes.forEach((m, mIdx) => {
      const card = document.createElement('div');
      card.className = 'mistake-card';
      card.innerHTML = `
        <div class="mistake-head">
          <div>
            <span class="badge-pill">${m.tier}</span>
            <span class="badge-pill badge-soft">${m.subject}</span>
          </div>
          <button class="btn btn-primary btn-practice">Latihan Ulang (+10 🪙)</button>
        </div>
        <p style="font-weight:700; margin-bottom:8px;">${m.q}</p>
        <div class="practice-area hidden"></div>
        <p class="muted-small"><strong>Pembahasan:</strong> ${m.explanation}</p>
      `;

      const practiceBtn = card.querySelector('.btn-practice');
      const practiceArea = card.querySelector('.practice-area');
      practiceBtn.addEventListener('click', () => {
        practiceArea.classList.toggle('hidden');
        if (practiceArea.innerHTML === '') {
          m.options.forEach((opt, optIdx) => {
            const optBtn = document.createElement('button');
            optBtn.className = 'option-btn';
            optBtn.style.marginBottom = '6px';
            optBtn.textContent = opt;
            optBtn.addEventListener('click', () => {
              if (optIdx === m.answer) {
                state.coins += 10;
                state.mistakes.splice(mIdx, 1);
                persist();
                renderHud();
                renderMistakes();
                showToast('✅ Soal berhasil diperbaiki! +10 🪙');
              } else {
                optBtn.classList.add('wrong');
                showToast('❌ Masih salah, cek lagi pembahasannya!');
              }
            });
            practiceArea.appendChild(optBtn);
          });
        }
      });
      list.appendChild(card);
    });
  }

  // Settings
  function renderSettings() {
    const state = activeAcc();
    $('input-gemini-key').value = db.aiSettings.apiKey || '';
    $('chk-use-ai').checked = Boolean(db.aiSettings.useAi);
    $('edit-player-name').value = (state && state.name) || '';
  }

  // Onboarding & Account Switcher
  function openOnboardingModal() {
    const hasExisting = Object.keys(db.accounts).length > 0;
    $('btn-cancel-onboarding').classList.toggle('hidden', !hasExisting);
    $('input-player-name').value = '';
    $('onboarding-modal').classList.remove('hidden');
  }

  function switchActiveAccount(accountId) {
    if (!db.accounts[accountId]) return;
    clearInterval(timerInterval);
    db.activeAccountId = accountId;
    const acc = activeAcc();
    recordDailyActivity(acc);
    persist();
    applyTheme();
    renderHud();
    switchView('dashboard');
    showToast(`Masuk sebagai ${acc.name} (${TIER_CONFIG[acc.tier].label})`);
  }

  function openAccountSwitcher() {
    const listEl = $('switcher-accounts-list');
    listEl.innerHTML = '';
    const accounts = Object.values(db.accounts);

    if (accounts.length === 0) {
      listEl.innerHTML = '<p class="muted-small">Belum ada akun tersimpan.</p>';
    } else {
      accounts.forEach((acc) => {
        const isActive = acc.id === db.activeAccountId;
        const row = document.createElement('div');
        row.className = `switcher-row ${isActive ? 'active-acc' : ''}`;
        row.innerHTML = `
          <div class="admin-acc-info">
            <span class="admin-acc-avatar">${acc.avatar}</span>
            <div>
              <strong>${acc.name}</strong> ${isActive ? '<span class="badge-pill badge-ai">Aktif</span>' : ''} ${acc.banned ? '<span class="badge-pill badge-danger">🚫 Diban</span>' : ''}
              <div class="admin-acc-meta">${TIER_CONFIG[acc.tier].label} Lv.${acc.unlockedLevel} • Player Lv.${acc.rpgLevel} • ${acc.coins} 🪙</div>
            </div>
          </div>
          <button type="button" class="btn ${isActive ? 'btn-ghost' : 'btn-primary'}" ${isActive ? 'disabled' : ''}>
            ${isActive ? 'Sedang Dipakai' : 'Pilih Akun'}
          </button>
        `;
        if (!isActive) {
          row.querySelector('button').addEventListener('click', () => {
            $('account-switcher-modal').classList.add('hidden');
            switchActiveAccount(acc.id);
          });
        }
        listEl.appendChild(row);
      });
    }

    $('account-switcher-modal').classList.remove('hidden');
  }

  // Admin Panel
  function renderAdminView() {
    $('admin-lock-screen').classList.toggle('hidden', isAdminUnlocked);
    $('admin-dashboard').classList.toggle('hidden', !isAdminUnlocked);
    if (!isAdminUnlocked) {
      $('input-admin-pin').value = '';
      $('admin-pin-error').textContent = '';
      return;
    }

    const accounts = Object.values(db.accounts);
    const totalCoins = accounts.reduce((sum, a) => sum + (a.coins || 0), 0);
    const umumCount = accounts.filter((a) => a.tier === 'UMUM').length;

    $('admin-stat-total').textContent = accounts.length;
    $('admin-stat-umum').textContent = umumCount;
    $('admin-stat-coins').textContent = `${totalCoins} 🪙`;
    $('admin-stat-banned').textContent = accounts.filter((a) => a.banned).length;

    const keyword = ($('admin-search').value || '').trim().toLowerCase();
    const tierFilter = $('admin-filter-tier').value || 'ALL';

    const filtered = accounts.filter((a) => {
      const matchName = a.name.toLowerCase().includes(keyword);
      const matchTier =
        tierFilter === 'ALL' || (tierFilter === 'BANNED' ? Boolean(a.banned) : a.tier === tierFilter);
      return matchName && matchTier;
    });

    const listEl = $('admin-accounts-list');
    listEl.innerHTML = '';

    if (filtered.length === 0) {
      listEl.innerHTML = '<p class="muted">Tidak ada akun yang cocok dengan filter.</p>';
      return;
    }

    filtered.forEach((acc) => {
      const isActive = acc.id === db.activeAccountId;
      const row = document.createElement('div');
      row.className = `admin-account-row ${isActive ? 'active-acc' : ''} ${acc.banned ? 'banned-acc' : ''}`;
      row.innerHTML = `
        <div class="admin-acc-info">
          <span class="admin-acc-avatar">${acc.avatar}</span>
          <div>
            <div>
              <strong>${acc.name}</strong>
              ${isActive ? '<span class="badge-pill badge-ai">Aktif</span>' : ''}
              ${acc.banned ? '<span class="badge-pill badge-danger">🚫 Diban</span>' : ''}
              <span class="badge-pill">${TIER_CONFIG[acc.tier].label} • Lv.${acc.unlockedLevel}</span>
            </div>
            <div class="admin-acc-meta">
              Player Lv.${acc.rpgLevel} (${acc.xp} XP) • 🪙 ${acc.coins} • 🔥 ${acc.streak} hari • Power-Up: ✂️${acc.inventory.p5050} ❄️${acc.inventory.freeze} ⚡${acc.inventory.skip} 🧪${acc.inventory.doublexp} 🛡️${acc.inventory.shield}
            </div>
            <div class="admin-acc-meta">📝 ${acc.stats.totalAnswered} soal • ⚡ ${acc.stats.fastestSec ? formatDuration(acc.stats.fastestSec) : '-'}</div>
            ${acc.banned ? `<div class="admin-acc-meta ban-reason">Alasan ban: ${escapeHtml(acc.banReason || '-')}</div>` : ''}
          </div>
        </div>
        <div class="admin-acc-actions">
          <button type="button" class="btn btn-primary btn-edit-acc">✏️ Edit</button>
          <button type="button" class="btn btn-ghost btn-use-acc" ${isActive ? 'disabled' : ''}>👤 Pakai</button>
          <button type="button" class="btn ${acc.banned ? 'btn-ghost' : 'btn-danger'} btn-ban-acc">${acc.banned ? '✅ Buka Ban' : '🚫 Ban'}</button>
          <button type="button" class="btn btn-warning-soft btn-reset-acc">🔄 Reset</button>
          <button type="button" class="btn btn-danger btn-del-acc">🗑️ Hapus</button>
        </div>
      `;

      row.querySelector('.btn-edit-acc').addEventListener('click', () => openAdminEditModal(acc.id));
      row.querySelector('.btn-use-acc').addEventListener('click', () => switchActiveAccount(acc.id));
      row.querySelector('.btn-ban-acc').addEventListener('click', async () => {
        try {
          if (acc.banned) {
            if (!confirm(`Buka ban akun "${acc.name}"?`)) return;
            await setBanRemote(db, acc.id, false, '');
            showToast(`✅ Ban akun "${acc.name}" dibuka.`);
          } else {
            const reason = prompt(`Alasan ban untuk "${acc.name}"?`, 'Kecurangan');
            if (reason === null) return;
            await setBanRemote(db, acc.id, true, reason.trim() || 'Melanggar aturan');
            showToast(`🚫 Akun "${acc.name}" diban dan disembunyikan dari leaderboard.`);
          }
          if (acc.id === db.activeAccountId) clearInterval(timerInterval);
          renderHud();
          renderAdminView();
        } catch (err) {
          alert('Gagal mengubah status ban: ' + err.message);
        }
      });
      row.querySelector('.btn-reset-acc').addEventListener('click', () => {
        if (acc.banned) {
          showToast('Buka ban dulu sebelum mereset akun ini.');
          return;
        }
        if (!confirm(`Reset progres akun "${acc.name}" ke Level 1?`)) return;
        const resetAcc = createAccount({
          id: acc.id,
          createdAt: acc.createdAt,
          name: acc.name,
          avatar: acc.avatar,
          tier: acc.tier === 'UMUM' ? 'SD' : acc.tier,
        });
        db.accounts[acc.id] = resetAcc;
        persist(resetAcc);
        if (isActive) {
          applyTheme();
          renderHud();
        }
        renderAdminView();
        showToast(`Progres akun "${acc.name}" telah direset.`);
      });
      row.querySelector('.btn-del-acc').addEventListener('click', async () => {
        if (!confirm(`Hapus permanen akun "${acc.name}"?`)) return;
        delete db.accounts[acc.id];
        await deleteAccountRemote(acc.id);
        if (db.activeAccountId === acc.id) {
          const nextId = Object.keys(db.accounts)[0] || null;
          db.activeAccountId = nextId;
          clearInterval(timerInterval);
        }
        saveDb(db);
        applyTheme();
        renderHud();
        renderAdminView();
        showToast(`Akun "${acc.name}" dihapus.`);
      });

      listEl.appendChild(row);
    });
  }

  function openAdminEditModal(accountId) {
    const acc = db.accounts[accountId];
    if (!acc) return;
    if (acc.banned) {
      showToast('Buka ban dulu sebelum mengedit akun ini.');
      return;
    }
    $('edit-acc-reset-stats').checked = false;
    $('edit-acc-id').value = acc.id;
    $('edit-acc-name').value = acc.name;
    $('edit-acc-tier').value = acc.tier;
    $('edit-acc-level').value = acc.unlockedLevel;
    $('edit-acc-rpg').value = acc.rpgLevel;
    $('edit-acc-xp').value = acc.xp;
    $('edit-acc-coins').value = acc.coins;
    $('edit-acc-streak').value = acc.streak;
    $('edit-acc-p5050').value = acc.inventory.p5050;
    $('edit-acc-freeze').value = acc.inventory.freeze;
    $('edit-acc-skip').value = acc.inventory.skip;
    $('edit-acc-doublexp').value = acc.inventory.doublexp;
    $('edit-acc-shield').value = acc.inventory.shield;
    $('edit-account-modal').classList.remove('hidden');
  }

  function initEventListeners() {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const acc = activeAcc();
        if (acc && acc.activeExam && $('view-exam').classList.contains('active')) {
          clearInterval(timerInterval);
          persist();
        }
        switchView(btn.dataset.view);
      });
    });

    $('lb-tabs').addEventListener('click', (e) => {
      const tab = e.target.closest('[data-lb]');
      if (!tab) return;
      leaderboardCategory = tab.dataset.lb;
      renderLeaderboard();
    });
    $('btn-lb-refresh').addEventListener('click', renderLeaderboard);
    $('btn-ban-switch').addEventListener('click', () => {
      $('ban-modal').classList.add('hidden');
      openAccountSwitcher();
    });

    document.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.jump));
    });

    // Account Switcher triggers
    $('btn-open-accounts').addEventListener('click', openAccountSwitcher);
    $('btn-switch-account-settings').addEventListener('click', openAccountSwitcher);
    $('btn-close-switcher').addEventListener('click', () => $('account-switcher-modal').classList.add('hidden'));
    $('btn-switcher-new').addEventListener('click', () => {
      $('account-switcher-modal').classList.add('hidden');
      openOnboardingModal();
    });

    // Onboarding
    $('btn-cancel-onboarding').addEventListener('click', () => {
      if (Object.keys(db.accounts).length > 0) {
        $('onboarding-modal').classList.add('hidden');
      }
    });

    document.querySelectorAll('#avatar-picker .avatar-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#avatar-picker .avatar-option').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.querySelectorAll('#tier-picker .tier-card').forEach((card) => {
      card.addEventListener('click', () => {
        document.querySelectorAll('#tier-picker .tier-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');
        card.querySelector('input').checked = true;
      });
    });

    $('onboarding-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('input-player-name').value.trim() || 'Pelajar';
      const activeAv = document.querySelector('#avatar-picker .avatar-option.active');
      const avatar = activeAv ? activeAv.dataset.avatar : '🦊';
      const tierInput = document.querySelector('input[name="starting-tier"]:checked');
      const tier = tierInput ? tierInput.value : 'SD';

      const draft = createAccount({ name, avatar, tier });
      recordDailyActivity(draft);
      await createAccountRemote(db, draft);

      $('onboarding-modal').classList.add('hidden');
      applyTheme();
      renderHud();
      if ($('view-admin').classList.contains('active')) {
        renderAdminView();
      } else {
        switchView('dashboard');
      }
      showToast(`Akun "${name}" dibuat! Memulai di jenjang ${tier}.`);
    });

    // Resume / Discard
    $('btn-resume-exam').addEventListener('click', openExamArena);
    $('btn-discard-exam').addEventListener('click', () => {
      const state = activeAcc();
      if (!state || !confirm('Hapus ujian yang sedang tersimpan?')) return;
      state.activeExam = null;
      persist();
      renderDashboard();
    });

    // Jump Level Mode Umum
    $('btn-play-umum-custom').addEventListener('click', () => {
      const state = activeAcc();
      if (!state) return;
      const val = Math.max(1, Math.min(state.unlockedLevel, Number($('umum-level-input').value) || 1));
      startLevel('UMUM', val);
    });

    // Exam Navigation & Power-ups
    $('btn-prev-q').addEventListener('click', () => {
      const state = activeAcc();
      if (!state || !state.activeExam || state.activeExam.currentIndex <= 0) return;
      state.activeExam.currentIndex -= 1;
      persist();
      renderExamQuestion();
    });

    $('btn-next-q').addEventListener('click', () => {
      const state = activeAcc();
      if (!state || !state.activeExam || state.activeExam.currentIndex >= 29) return;
      state.activeExam.currentIndex += 1;
      persist();
      renderExamQuestion();
    });

    $('btn-flag-q').addEventListener('click', () => {
      const state = activeAcc();
      if (!state || !state.activeExam) return;
      const idx = state.activeExam.currentIndex;
      state.activeExam.flagged[idx] = !state.activeExam.flagged[idx];
      persist();
      renderExamQuestion();
    });

    $('btn-save-exit').addEventListener('click', () => {
      clearInterval(timerInterval);
      persist();
      switchView('dashboard');
      showToast('💾 Progres soal disimpan! Kamu bisa lanjutkan kapan saja.');
    });

    $('btn-finish-exam').addEventListener('click', () => finishExam(false));

    $('use-5050').addEventListener('click', () => {
      const state = activeAcc();
      const exam = state && state.activeExam;
      if (!exam || state.inventory.p5050 <= 0) return;
      const idx = exam.currentIndex;
      if (exam.answers[idx] !== null || exam.eliminated[idx]) return;
      const correctIdx = exam.questions[idx].answer;
      const wrongIndices = [0, 1, 2, 3].filter((i) => i !== correctIdx);
      exam.eliminated[idx] = wrongIndices.slice(0, 2);
      state.inventory.p5050 -= 1;
      persist();
      renderExamQuestion();
      showToast('✂️ 2 pilihan salah dihilangkan!');
    });

    $('use-freeze').addEventListener('click', () => {
      const state = activeAcc();
      if (!state || !state.activeExam || state.inventory.freeze <= 0 || freezeRemainingSec > 0) return;
      state.inventory.freeze -= 1;
      freezeRemainingSec = 30;
      persist();
      updateTimerDisplay();
      renderExamQuestion();
      showToast('❄️ Timer dibekukan selama 30 detik!');
    });

    $('use-skip').addEventListener('click', () => {
      const state = activeAcc();
      const exam = state && state.activeExam;
      if (!exam || state.inventory.skip <= 0) return;
      const idx = exam.currentIndex;
      if (exam.answers[idx] !== null) return;
      state.inventory.skip -= 1;
      exam.skippedCorrect[idx] = true;
      handleAnswerSelect(exam.questions[idx].answer);
      showToast('⚡ Soal dilewati dan dianggap benar!');
    });

    $('use-doublexp').addEventListener('click', () => {
      const state = activeAcc();
      const exam = state && state.activeExam;
      if (!exam || exam.doubleXpActive || state.inventory.doublexp <= 0) return;
      state.inventory.doublexp -= 1;
      exam.doubleXpActive = true;
      persist();
      renderExamQuestion();
      showToast('🧪 2x XP aktif hingga level ini selesai!');
    });

    // Result & Promotion
    $('btn-result-dashboard').addEventListener('click', () => switchView('dashboard'));
    $('btn-ascend-ready').addEventListener('click', openPromotionModal);
    $('btn-promo-stay').addEventListener('click', () => {
      $('promotion-modal').classList.add('hidden');
      showToast('Kamu tetap di jenjang ini. Kapan saja siap naik, klik tombol di Dashboard!');
    });
    $('btn-promo-advance').addEventListener('click', promoteToNextTier);

    // Mistakes clear
    $('btn-clear-mistakes').addEventListener('click', () => {
      const state = activeAcc();
      if (!state || state.mistakes.length === 0) return;
      if (!confirm('Hapus semua catatan soal salah?')) return;
      state.mistakes = [];
      persist();
      renderHud();
      renderMistakes();
    });

    // Settings
    $('btn-toggle-key').addEventListener('click', () => {
      const inp = $('input-gemini-key');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    $('btn-save-ai').addEventListener('click', () => {
      db.aiSettings.apiKey = $('input-gemini-key').value.trim();
      db.aiSettings.useAi = $('chk-use-ai').checked;
      persist();
      $('ai-status-msg').textContent = 'Pengaturan AI tersimpan di localStorage browser.';
      showToast('Pengaturan AI disimpan!');
    });

    $('btn-test-ai').addEventListener('click', async () => {
      const key = $('input-gemini-key').value.trim();
      $('ai-status-msg').textContent = 'Menguji koneksi ke Gemini API...';
      const result = await testApiKey(key);
      $('ai-status-msg').textContent = result.message;
      showToast(result.ok ? '✅ Koneksi Gemini OK!' : '❌ Koneksi Gemini gagal');
    });

    $('btn-save-name').addEventListener('click', () => {
      const state = activeAcc();
      const n = $('edit-player-name').value.trim();
      if (!state || !n) return;
      state.name = n;
      persist();
      renderHud();
      showToast('Nama profil diperbarui!');
    });

    $('btn-export-save').addEventListener('click', () => {
      const state = activeAcc();
      if (!state) return;
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `questujian-akun-${state.name.toLowerCase().replace(/\s+/g, '-')}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    $('input-import-save').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const imported = JSON.parse(reader.result);
          if (!imported || typeof imported !== 'object' || !imported.tier) {
            throw new Error('Format file save akun tidak valid.');
          }
          const acc = await createAccountRemote(db, imported);
          applyTheme();
          renderHud();
          renderDashboard();
          showToast(`✅ Akun "${acc.name}" berhasil diimpor!`);
        } catch (err) {
          alert('Gagal import: ' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('btn-reset-account').addEventListener('click', async () => {
      const state = activeAcc();
      if (!state) return;
      if (!confirm(`Yakin ingin mereset progres akun "${state.name}" dan pilih ulang jenjang?`)) return;
      clearInterval(timerInterval);
      delete db.accounts[state.id];
      await deleteAccountRemote(state.id);
      const nextId = Object.keys(db.accounts)[0] || null;
      db.activeAccountId = nextId;
      saveDb(db);
      applyTheme();
      renderHud();
      openOnboardingModal();
      switchView('dashboard');
    });

    // Admin Events
    $('admin-pin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const entered = $('input-admin-pin').value.trim();
      const ok = await verifyAdminPinRemote(db, entered);
      if (ok) {
        isAdminUnlocked = true;
        renderAdminView();
        showToast('🛡️ Panel Admin terbuka.');
      } else {
        $('admin-pin-error').textContent = 'PIN salah. Coba lagi (bawaan: 1234).';
      }
    });

    $('btn-admin-lock').addEventListener('click', () => {
      isAdminUnlocked = false;
      clearAdminSession();
      renderAdminView();
      showToast('🔒 Panel Admin dikunci.');
    });

    $('admin-search').addEventListener('input', renderAdminView);
    $('admin-filter-tier').addEventListener('change', renderAdminView);
    $('btn-admin-add-acc').addEventListener('click', openOnboardingModal);

    $('btn-admin-export-all').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `questujian-semua-akun-${getTodayStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    $('input-admin-import-all').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const importedDb = JSON.parse(reader.result);
          if (!importedDb || typeof importedDb !== 'object' || !importedDb.accounts) {
            throw new Error('Format backup semua akun tidak valid.');
          }
          const list = Array.isArray(importedDb.accounts)
            ? importedDb.accounts
            : Object.values(importedDb.accounts);
          db = await importAllRemote(db, list, importedDb.adminPin);
          applyTheme();
          renderHud();
          renderAdminView();
          showToast('✅ Semua data akun berhasil direstore!');
        } catch (err) {
          alert('Gagal restore: ' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('btn-save-admin-pin').addEventListener('click', async () => {
      const newPin = $('input-new-admin-pin').value.trim();
      if (newPin.length < 4) {
        showToast('PIN minimal 4 karakter.');
        return;
      }
      await changeAdminPinRemote(db, newPin);
      $('input-new-admin-pin').value = '';
      showToast('🔑 PIN Admin berhasil diubah!');
    });

    $('btn-close-edit-acc').addEventListener('click', () => $('edit-account-modal').classList.add('hidden'));
    $('btn-cancel-edit-acc').addEventListener('click', () => $('edit-account-modal').classList.add('hidden'));

    $('admin-edit-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('edit-acc-id').value;
      const acc = db.accounts[id];
      if (!acc) return;

      const newTier = $('edit-acc-tier').value;
      const maxTierLv = newTier === 'UMUM' ? 1000000 : TIER_CONFIG[newTier].targetLevel + 1;
      const rawLv = Math.max(1, Number($('edit-acc-level').value) || 1);

      acc.name = $('edit-acc-name').value.trim() || acc.name;
      acc.tier = newTier;
      acc.unlockedLevel = Math.min(rawLv, maxTierLv);
      acc.rpgLevel = Math.max(1, Number($('edit-acc-rpg').value) || 1);
      acc.xp = Math.max(0, Number($('edit-acc-xp').value) || 0);
      acc.coins = Math.max(0, Number($('edit-acc-coins').value) || 0);
      acc.streak = Math.max(0, Number($('edit-acc-streak').value) || 0);
      acc.inventory.p5050 = Math.max(0, Number($('edit-acc-p5050').value) || 0);
      acc.inventory.freeze = Math.max(0, Number($('edit-acc-freeze').value) || 0);
      acc.inventory.skip = Math.max(0, Number($('edit-acc-skip').value) || 0);
      acc.inventory.doublexp = Math.max(0, Number($('edit-acc-doublexp').value) || 0);
      acc.inventory.shield = Math.max(0, Number($('edit-acc-shield').value) || 0);
      acc.activeExam = null;
      if ($('edit-acc-reset-stats').checked) {
        acc.stats = { totalAnswered: 0, totalCorrect: 0, fastestSec: null, fastestLabel: '' };
      }

      persist(acc);
      $('edit-account-modal').classList.add('hidden');
      if (id === db.activeAccountId) {
        renderHud();
      }
      renderAdminView();
      showToast(`✅ Akun "${acc.name}" berhasil diperbarui!`);
    });
  }

  async function bootstrap() {
    initEventListeners();
    const backendRes = await initBackend(db);
    db = backendRes.db;
    updateDbStatusUI();
    applyTheme();

    const acc = activeAcc();
    if (!acc) {
      renderHud();
      openOnboardingModal();
    } else {
      recordDailyActivity(acc);
      persist(acc);
      renderHud();
      renderDashboard();
    }
  }

  bootstrap();
})();
