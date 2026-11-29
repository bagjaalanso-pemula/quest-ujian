// Integrasi opsional Google Gemini API (BYOK - Bring Your Own Key di localStorage)

(function (global) {
  const GEMINI_ENDPOINT =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

  function cleanJsonText(rawText) {
    return rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
  }

  function validateQuestionItem(item) {
    if (!item || typeof item.q !== 'string' || !Array.isArray(item.options) || item.options.length !== 4) {
      return null;
    }
    const ans = Number(item.answer);
    if (!Number.isInteger(ans) || ans < 0 || ans > 3) return null;
    return {
      subject: String(item.subject || 'Pengetahuan Umum'),
      q: item.q.trim(),
      options: item.options.map((o) => String(o).trim()),
      answer: ans,
      explanation: String(item.explanation || 'Pelajari kembali konsep pada materi terkait.').trim(),
    };
  }

  async function testApiKey(apiKey) {
    const trimmed = (apiKey || '').trim();
    if (!trimmed) {
      return { ok: false, message: 'API Key masih kosong.' };
    }
    try {
      const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(trimmed)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Balas hanya dengan kata: OK' }] }],
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData?.error?.message || `HTTP ${res.status}`;
        return { ok: false, message: `Gagal terhubung: ${msg}` };
      }
      return { ok: true, message: 'Koneksi Gemini API berhasil! Soal AI siap digunakan.' };
    } catch (err) {
      return { ok: false, message: `Error jaringan: ${err.message}` };
    }
  }

  async function generateLevelWithAI(apiKey, tier, level, diffName) {
    const trimmed = (apiKey || '').trim();
    if (!trimmed) return null;

    const subjectNames = global.QuestBank.SUBJECTS.map((s) => s.id);
    const tierDesc =
      tier === 'UMUM'
        ? `Umum Abadi Level ${level} (lintas jenjang hingga HOTS/penalaran tinggi sesuai angka level ${level})`
        : `Sekolah jenjang ${tier} Level ${level} dari 5 (tingkat kesulitan: ${diffName})`;

    const prompt = `Buat TEPAT 30 soal pilihan ganda berbahasa Indonesia (kecuali mapel Bahasa Inggris gunakan bahasa Inggris yang sesuai) untuk ${tierDesc}.
Bagi rata menjadi 5 soal untuk masing-masing 6 mata pelajaran berikut secara berurutan:
${subjectNames.map((s, idx) => `${idx + 1}. "${s}"`).join('\n')}

Aturan wajib:
- Kembalikan HANYA JSON array berisi 30 objek tanpa teks tambahan.
- Setiap objek memiliki format persis:
  {
    "subject": "nama mapel persis dari daftar di atas",
    "q": "teks pertanyaan",
    "options": ["opsi A", "opsi B", "opsi C", "opsi D"],
    "answer": 0,
    "explanation": "penjelasan singkat jawaban benar"
  }
- "answer" adalah indeks angka 0, 1, 2, atau 3, dan acak posisinya agar tidak selalu 0.
- Pastikan fakta, hitungan, dan kunci jawaban 100% akurat serta sesuai tingkat kesulitan ${diffName}.`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35000);

    try {
      const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(trimmed)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.9,
            responseMimeType: 'application/json',
          },
        }),
      });
      clearTimeout(timeoutId);

      if (!res.ok) return null;
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) return null;

      const parsed = JSON.parse(cleanJsonText(rawText));
      if (!Array.isArray(parsed)) return null;

      const valid = parsed.map(validateQuestionItem).filter(Boolean);
      if (valid.length < 15) return null;

      // Pastikan tepat 30 soal; jika kurang dari 30, lengkapi dengan soal lokal
      if (valid.length < 30) {
        const localFallback = global.QuestBank.buildLocalLevelQuestions(tier, level);
        while (valid.length < 30 && localFallback.length > 0) {
          valid.push(localFallback[valid.length % localFallback.length]);
        }
      }

      return valid.slice(0, 30);
    } catch (_err) {
      clearTimeout(timeoutId);
      return null;
    }
  }

  global.QuestAI = {
    testApiKey,
    generateLevelWithAI,
  };
})(window);
