// Bank soal lokal multi-mapel + generator soal otomatis untuk level 1 s.d. 1000+

(function (global) {
  const SUBJECTS = [
    { id: 'Matematika', label: '📐 Matematika' },
    { id: 'IPA', label: '🔬 IPA / Sains' },
    { id: 'IPS', label: '🌍 IPS' },
    { id: 'Bahasa Indonesia', label: '📖 B. Indonesia' },
    { id: 'Bahasa Inggris', label: '🗣️ B. Inggris' },
    { id: 'Pengetahuan Umum', label: '🏛️ PPKn & Umum' },
  ];

  const TIER_CONFIG = {
    SD: { label: 'SD', targetLevel: 5, nextTier: 'SMP', alumniBadge: '🎒 Alumni SD' },
    SMP: { label: 'SMP', targetLevel: 5, nextTier: 'SMA', alumniBadge: '📘 Alumni SMP' },
    SMA: { label: 'SMA', targetLevel: 5, nextTier: 'UMUM', alumniBadge: '🎓 Alumni SMA' },
    UMUM: { label: 'Umum', targetLevel: Infinity, nextTier: null, alumniBadge: '♾️ Abadi' },
  };

  function getLevelConfig(tier, level) {
    if (tier !== 'UMUM') {
      const configs = {
        1: { name: 'Mudah', cls: 'diff-easy', durationSec: 30 * 60, xpMult: 1.0, coinMult: 1.0, isBoss: false },
        2: { name: 'Dasar+', cls: 'diff-easy', durationSec: 26 * 60, xpMult: 1.2, coinMult: 1.2, isBoss: false },
        3: { name: 'Menengah', cls: 'diff-medium', durationSec: 23 * 60, xpMult: 1.5, coinMult: 1.5, isBoss: false },
        4: { name: 'Sulit (HOTS)', cls: 'diff-hard', durationSec: 20 * 60, xpMult: 1.8, coinMult: 1.8, isBoss: false },
        5: { name: 'Boss Kelulusan', cls: 'diff-boss', durationSec: 18 * 60, xpMult: 2.3, coinMult: 2.4, isBoss: true },
      };
      return configs[level] || configs[5];
    }

    // Mode Umum Abadi: scaling sampai level 100, 1000+
    const isBoss = level % 10 === 0 || level % 5 === 0;
    const durationSec = Math.max(10 * 60, (22 - Math.floor(level / 8)) * 60);
    const scaleBoost = Number((1.8 + Math.min(level, 1000) * 0.04).toFixed(2));
    let name = 'Umum Menengah';
    let cls = 'diff-medium';

    if (isBoss) {
      name = level % 10 === 0 ? `Mega Boss Lv.${level}` : `Boss Stage Lv.${level}`;
      cls = 'diff-boss';
    } else if (level >= 50) {
      name = 'Grandmaster';
      cls = 'diff-hard';
    } else if (level >= 15) {
      name = 'Sulit (HOTS)';
      cls = 'diff-hard';
    }

    return {
      name,
      cls,
      durationSec,
      xpMult: scaleBoost,
      coinMult: Number((scaleBoost * 1.1).toFixed(2)),
      isBoss,
    };
  }

  // PRNG deterministik ringan per seed + helper acak
  function createRng(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function randInt(rng, min, max) {
    return Math.floor(rng() * (max - min + 1)) + min;
  }

  function pickUniqueOptions(rng, correctNum, offsets) {
    const set = new Set([correctNum]);
    let guard = 0;
    while (set.size < 4 && guard < 40) {
      guard++;
      const off = offsets[guard % offsets.length] + (guard > offsets.length ? randInt(rng, -9, 9) : 0);
      const candidate = correctNum + off;
      if (candidate !== correctNum) set.add(candidate);
    }
    while (set.size < 4) {
      set.add(correctNum + set.size * 3 + 1);
    }
    const arr = Array.from(set);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return {
      options: arr.map(String),
      answer: arr.indexOf(correctNum),
    };
  }

  // Generator Matematika & Logika yang skalanya mengikuti jenjang + level (termasuk Lv 1..1000+)
  function generateMathQuestion(tier, level, variantIdx, rng) {
    const effLevel = tier === 'UMUM' ? level + 6 : level;
    const type = variantIdx % 5;

    if (tier === 'SD') {
      if (type === 0) {
        const max = 15 + level * 18;
        const a = randInt(rng, 10, max);
        const b = randInt(rng, 5, max);
        const c = level >= 3 ? randInt(rng, 2, 20) : 0;
        const ans = level >= 3 ? a + b - c : a + b;
        const prompt = level >= 3 ? `Hasil dari ${a} + ${b} - ${c} adalah ...` : `Hasil dari ${a} + ${b} adalah ...`;
        const { options, answer } = pickUniqueOptions(rng, ans, [-10, -2, 2, 10]);
        return {
          subject: 'Matematika',
          q: prompt,
          options,
          answer,
          explanation: level >= 3 ? `Hitung berurutan: ${a} + ${b} = ${a + b}, lalu dikurangi ${c} = ${ans}.` : `${a} + ${b} = ${ans}.`,
        };
      }
      if (type === 1) {
        const a = randInt(rng, 3, 6 + level * 3);
        const b = randInt(rng, 3, 8 + level * 2);
        const ans = a * b;
        const { options, answer } = pickUniqueOptions(rng, ans, [-a, -2, 2, a]);
        return {
          subject: 'Matematika',
          q: `Berapa hasil perkalian dari ${a} × ${b}?`,
          options,
          answer,
          explanation: `${a} dikalikan ${b} menghasilkan ${ans}.`,
        };
      }
      if (type === 2) {
        const p = randInt(rng, 4, 10 + level * 4);
        const l = randInt(rng, 3, 8 + level * 3);
        const askArea = level >= 2;
        const ans = askArea ? p * l : 2 * (p + l);
        const { options, answer } = pickUniqueOptions(rng, ans, [-4, -2, 4, 6]);
        return {
          subject: 'Matematika',
          q: askArea
            ? `Sebuah persegi panjang memiliki panjang ${p} cm dan lebar ${l} cm. Berapa luasnya (cm²)?`
            : `Sebuah persegi panjang memiliki panjang ${p} cm dan lebar ${l} cm. Berapa kelilingnya (cm)?`,
          options,
          answer,
          explanation: askArea ? `Luas = p × l = ${p} × ${l} = ${ans} cm².` : `Keliling = 2 × (p + l) = 2 × (${p} + ${l}) = ${ans} cm.`,
        };
      }
      if (type === 3) {
        const divisor = randInt(rng, 2, 5 + level * 2);
        const quotient = randInt(rng, 4, 12 + level * 3);
        const total = divisor * quotient;
        const { options, answer } = pickUniqueOptions(rng, quotient, [-3, -1, 1, 3]);
        return {
          subject: 'Matematika',
          q: `Ibu memiliki ${total} permen yang dibagikan rata ke ${divisor} anak. Tiap anak mendapat ... permen.`,
          options,
          answer,
          explanation: `${total} ÷ ${divisor} = ${quotient} permen per anak.`,
        };
      }
      const harga = randInt(rng, 2, 9) * 1000;
      const jumlah = randInt(rng, 2, 4 + level);
      const ans = harga * jumlah;
      const { options, answer } = pickUniqueOptions(rng, ans, [-2000, -1000, 1000, 2000]);
      return {
        subject: 'Matematika',
        q: `Harga 1 buku tulis Rp${harga}. Jika Rina membeli ${jumlah} buku, total yang harus dibayar adalah Rp...`,
        options,
        answer,
        explanation: `${jumlah} × Rp${harga} = Rp${ans}.`,
      };
    }

    if (tier === 'SMP') {
      if (type === 0) {
        const x = randInt(rng, 2, 6 + level * 2);
        const a = randInt(rng, 2, 5 + level);
        const b = randInt(rng, 3, 15);
        const c = a * x + b;
        const { options, answer } = pickUniqueOptions(rng, x, [-2, -1, 1, 2]);
        return {
          subject: 'Matematika',
          q: `Jika ${a}x + ${b} = ${c}, maka nilai x adalah ...`,
          options,
          answer,
          explanation: `${a}x = ${c} - ${b} = ${c - b}, sehingga x = ${c - b} ÷ ${a} = ${x}.`,
        };
      }
      if (type === 1) {
        const harga = randInt(rng, 4, 12) * 10000;
        const diskon = [10, 15, 20, 25, 30][Math.min(level - 1, 4)];
        const ans = harga - (harga * diskon) / 100;
        const { options, answer } = pickUniqueOptions(rng, ans, [-10000, -5000, 5000, 10000]);
        return {
          subject: 'Matematika',
          q: `Harga sebuah tas Rp${harga} mendapat diskon ${diskon}%. Harga setelah diskon adalah Rp...`,
          options,
          answer,
          explanation: `Diskon = ${diskon}% × ${harga} = ${(harga * diskon) / 100}. Harga akhir = ${harga} - ${(harga * diskon) / 100} = Rp${ans}.`,
        };
      }
      if (type === 2) {
        const a1 = randInt(rng, 2, 10);
        const diff = randInt(rng, 3, 4 + level * 2);
        const n = 5 + level;
        const s1 = a1;
        const s2 = a1 + diff;
        const s3 = a1 + diff * 2;
        const ans = a1 + (n - 1) * diff;
        const { options, answer } = pickUniqueOptions(rng, ans, [-diff, -2, 2, diff]);
        return {
          subject: 'Matematika',
          q: `Diketahui barisan aritmetika: ${s1}, ${s2}, ${s3}, ... Suku ke-${n} adalah ...`,
          options,
          answer,
          explanation: `Beda (b) = ${diff}. Un = a + (n-1)b = ${a1} + ${n - 1}×${diff} = ${ans}.`,
        };
      }
      if (type === 3) {
        const k = randInt(rng, 1, 3 + level);
        const a = 3 * k;
        const b = 4 * k;
        const c = 5 * k;
        const { options, answer } = pickUniqueOptions(rng, c, [-3, -1, 2, 4]);
        return {
          subject: 'Matematika',
          q: `Segitiga siku-siku memiliki sisi penyiku ${a} cm dan ${b} cm. Panjang sisi miringnya (hipotenusa) adalah ... cm.`,
          options,
          answer,
          explanation: `Teorema Pythagoras: √(${a}² + ${b}²) = √(${a * a + b * b}) = ${c} cm.`,
        };
      }
      const x1 = randInt(rng, 60, 80);
      const x2 = randInt(rng, 70, 95);
      const x3 = randInt(rng, 75, 98);
      const sum = x1 + x2 + x3;
      const rem = sum % 3;
      const adjX3 = x3 + (3 - rem) % 3;
      const avg = (x1 + x2 + adjX3) / 3;
      const { options, answer } = pickUniqueOptions(rng, avg, [-4, -2, 2, 4]);
      return {
        subject: 'Matematika',
        q: `Nilai ulangan Budi berturut-turut adalah ${x1}, ${x2}, dan ${adjX3}. Berapa rata-rata nilainya?`,
        options,
        answer,
        explanation: `Rata-rata = (${x1} + ${x2} + ${adjX3}) ÷ 3 = ${x1 + x2 + adjX3} ÷ 3 = ${avg}.`,
      };
    }

    // SMA & UMUM (skala dinamis sampai level 1000+)
    const scale = Math.min(effLevel, 200);
    if (type === 0) {
      // Sistem persamaan / fungsi f(x) = ax^2 + bx + c
      const a = randInt(rng, 1, 2 + Math.floor(scale / 12));
      const b = randInt(rng, 2, 6 + Math.floor(scale / 8));
      const c = randInt(rng, 1, 10 + Math.floor(scale / 5));
      const x = randInt(rng, 2, 5 + Math.floor(scale / 25));
      const ans = a * x * x + b * x + c;
      const { options, answer } = pickUniqueOptions(rng, ans, [-6, -2, 2, 8]);
      return {
        subject: 'Matematika',
        q: `Diketahui f(x) = ${a}x² + ${b}x + ${c}. Nilai dari f(${x}) adalah ...`,
        options,
        answer,
        explanation: `f(${x}) = ${a}(${x}²) + ${b}(${x}) + ${c} = ${a * x * x} + ${b * x} + ${c} = ${ans}.`,
      };
    }
    if (type === 1) {
      // Barisan geometri / eksponensial / aritmetika besar
      const a = randInt(rng, 2, 6 + Math.floor(scale / 10));
      const d = randInt(rng, 4, 9 + Math.floor(scale / 4));
      const n = randInt(rng, 10, 20 + Math.floor(scale / 3));
      const ans = Math.floor((n * (2 * a + (n - 1) * d)) / 2);
      const { options, answer } = pickUniqueOptions(rng, ans, [-d * 2, -d, d, d * 2]);
      return {
        subject: 'Matematika',
        q: `Jumlah ${n} suku pertama dari deret aritmetika ${a} + ${a + d} + ${a + 2 * d} + ... adalah ...`,
        options,
        answer,
        explanation: `Sn = n/2 × (2a + (n-1)b) = ${n}/2 × (${2 * a} + ${(n - 1) * d}) = ${ans}.`,
      };
    }
    if (type === 2) {
      // Logaritma / pangkat
      const base = randInt(rng, 2, 5);
      const exp = randInt(rng, 2, 4 + Math.min(2, Math.floor(scale / 30)));
      const val = Math.pow(base, exp);
      const extra = randInt(rng, 1, 5 + Math.floor(scale / 15));
      const ans = exp + extra;
      const { options, answer } = pickUniqueOptions(rng, ans, [-2, -1, 1, 2]);
      return {
        subject: 'Matematika',
        q: `Nilai dari ^${base}log(${val}) + ${extra} adalah ...`,
        options,
        answer,
        explanation: `Karena ${base}^${exp} = ${val}, maka ^${base}log(${val}) = ${exp}. Ditambah ${extra} = ${ans}.`,
      };
    }
    if (type === 3) {
      // Peluang / Kombinatorika sederhana
      const merah = randInt(rng, 3, 6 + Math.floor(scale / 25));
      const biru = randInt(rng, 2, 5 + Math.floor(scale / 25));
      const total = merah + biru;
      // Persentase peluang terambil merah (%) dibulatkan / kelipatan pas
      const ans = merah * biru;
      const { options, answer } = pickUniqueOptions(rng, ans, [-3, -1, 2, 4]);
      return {
        subject: 'Matematika',
        q: `Dari ${merah} baju dan ${biru} celana yang berbeda, berapa banyak pasangan setelan baju-celana yang bisa dibentuk?`,
        options,
        answer,
        explanation: `Aturan perkalian: ${merah} × ${biru} = ${ans} pasangan setelan.`,
      };
    }
    // Kecepatan, jarak, waktu bertingkat
    const v = randInt(rng, 40, 70 + Math.floor(scale / 4));
    const t = randInt(rng, 2, 5);
    const bonus = randInt(rng, 10, 25 + Math.floor(scale / 3));
    const ans = v * t + bonus;
    const { options, answer } = pickUniqueOptions(rng, ans, [-20, -10, 10, 20]);
    return {
      subject: 'Matematika',
      q: `Sebuah kereta melaju dengan kecepatan ${v} km/jam selama ${t} jam, lalu menempuh ${bonus} km lagi dengan kecepatan lambat. Total jarak tempuh adalah ... km.`,
      options,
      answer,
      explanation: `Jarak awal = ${v} × ${t} = ${v * t} km. Total = ${v * t} + ${bonus} = ${ans} km.`,
    };
  }

  // Bank soal lokal terstruktur per jenjang & tingkat kesulitan (d: 1 mudah -> 3 sulit)
  const LOCAL_BANK = {
    SD: {
      IPA: [
        { d: 1, q: 'Bagian tumbuhan yang berfungsi menyerap air dan mineral dari dalam tanah adalah ...', options: ['Akar', 'Daun', 'Bunga', 'Buah'], answer: 0, explanation: 'Akar menyerap air dan zat hara dari tanah.' },
        { d: 1, q: 'Proses tumbuhan hijau membuat makanan sendiri dengan bantuan sinar matahari disebut ...', options: ['Fotosintesis', 'Respirasi', 'Evaporasi', 'Adaptasi'], answer: 0, explanation: 'Fotosintesis mengubah air dan CO2 menjadi glukosa dengan cahaya matahari.' },
        { d: 1, q: 'Hewan yang hanya memakan tumbuhan disebut ...', options: ['Herbivora', 'Karnivora', 'Omnivora', 'Insektivora'], answer: 0, explanation: 'Herbivora adalah pemakan tumbuhan, seperti sapi dan kambing.' },
        { d: 1, q: 'Perubahan wujud benda dari cair menjadi gas disebut ...', options: ['Menguap', 'Membeku', 'Mencair', 'Menyublim'], answer: 0, explanation: 'Contoh menguap adalah air mendidih menjadi uap air.' },
        { d: 2, q: 'Planet terdekat dari Matahari dalam tata surya kita adalah ...', options: ['Merkurius', 'Venus', 'Mars', 'Bumi'], answer: 0, explanation: 'Urutan dari Matahari: Merkurius, Venus, Bumi, Mars, ...' },
        { d: 2, q: 'Alat pernapasan utama pada ikan adalah ...', options: ['Insang', 'Paru-paru', 'Trakea', 'Kulit'], answer: 0, explanation: 'Ikan bernapas mengambil oksigen terlarut menggunakan insang.' },
        { d: 2, q: 'Gaya yang menyebabkan benda yang dilempar ke atas selalu jatuh kembali ke bumi adalah gaya ...', options: ['Gravitasi', 'Magnet', 'Gesek', 'Pegas'], answer: 0, explanation: 'Gaya gravitasi bumi menarik benda menuju pusat bumi.' },
        { d: 3, q: 'Tahapan metamorfosis kupu-kupu setelah ulat (larva) adalah ...', options: ['Kepompong (pupa)', 'Telur', 'Kupu-kupu dewasa', 'Nimfa'], answer: 0, explanation: 'Urutan kupu-kupu: Telur → Ulat → Kepompong (pupa) → Kupu-kupu.' },
        { d: 3, q: 'Sumber energi utama di bumi yang memengaruhi siklus air adalah ...', options: ['Matahari', 'Bulan', 'Angin', 'Batu bara'], answer: 0, explanation: 'Panas matahari menyebabkan air laut menguap membentuk awan.' },
        { d: 3, q: 'Penyakit tulang akibat kekurangan vitamin D adalah ...', options: ['Rakitis', 'Skorbut', 'Anemia', 'Rabun senja'], answer: 0, explanation: 'Vitamin D membantu penyerapan kalsium untuk pertumbuhan tulang.' },
      ],
      IPS: [
        { d: 1, q: 'Ibu kota negara Indonesia saat proses pemindahan resmi dari Jakarta menuju Kalimantan Timur bernama ...', options: ['Nusantara', 'Balikpapan', 'Samarinda', 'Pontianak'], answer: 0, explanation: 'Ibu Kota Nusantara (IKN) terletak di Kalimantan Timur.' },
        { d: 1, q: 'Batas wilayah daratan yang menjorok ke laut disebut ...', options: ['Tanjung', 'Teluk', 'Selat', 'Palung'], answer: 0, explanation: 'Tanjung menjorok ke laut, sedangkan teluk menjorok ke darat.' },
        { d: 1, q: 'Mata pencaharian utama masyarakat di daerah pesisir pantai adalah ...', options: ['Nelayan', 'Petani teh', 'Penambang batu bara', 'Peternak sapi perah'], answer: 0, explanation: 'Wilayah pantai kaya hasil laut sehingga banyak warganya menjadi nelayan.' },
        { d: 2, q: 'Kerajaan Hindu tertua di Indonesia yang terletak di Kalimantan Timur adalah ...', options: ['Kutai', 'Majapahit', 'Sriwijaya', 'Tarumanegara'], answer: 0, explanation: 'Kerajaan Kutai berdiri sekitar abad ke-4 M dengan raja terkenal Mulawarman.' },
        { d: 2, q: 'Pulau terbesar di Indonesia adalah ...', options: ['Kalimantan', 'Jawa', 'Sumatra', 'Sulawesi'], answer: 0, explanation: 'Secara luas wilayah daratan bagian Indonesia, Kalimantan (atau Papua/Kalimantan) termasuk pulau terbesar; di antara 4 opsi ini Kalimantan paling luas.' },
        { d: 2, q: 'Proklamasi Kemerdekaan Indonesia dibacakan pada tanggal ...', options: ['17 Agustus 1945', '28 Oktober 1928', '10 November 1945', '1 Juni 1945'], answer: 0, explanation: 'Soekarno-Hatta memproklamasikan kemerdekaan pada 17 Agustus 1945.' },
        { d: 3, q: 'Organisasi kerja sama negara-negara di Asia Tenggara adalah ...', options: ['ASEAN', 'PBB', 'OPEC', 'NATO'], answer: 0, explanation: 'ASEAN didirikan pada 8 Agustus 1967 di Bangkok.' },
        { d: 3, q: 'Anggun membeli buku di toko alat tulis. Kegiatan yang dilakukan Anggun disebut ...', options: ['Konsumsi', 'Produksi', 'Distribusi', 'Ekspor'], answer: 0, explanation: 'Menggunakan atau membeli barang/jasa untuk kebutuhan adalah kegiatan konsumsi.' },
      ],
      'Bahasa Indonesia': [
        { d: 1, q: 'Sinonim (persamaan kata) dari kata "rajin" adalah ...', options: ['Giat', 'Malas', 'Lambat', 'Lalai'], answer: 0, explanation: 'Rajin bermakna sama dengan giat atau tekun.' },
        { d: 1, q: 'Antonim (lawan kata) dari kata "hemat" adalah ...', options: ['Boros', 'Cermat', 'Teliti', 'Irit'], answer: 0, explanation: 'Lawan kata hemat adalah boros.' },
        { d: 1, q: 'Tanda baca yang digunakan di akhir kalimat tanya adalah ...', options: ['Tanda tanya (?)', 'Tanda seru (!)', 'Tanda titik (.)', 'Tanda koma (,)'], answer: 0, explanation: 'Kalimat tanya diakhiri tanda tanya (?).' },
        { d: 2, q: 'Kalimat utama yang terletak di awal paragraf disebut paragraf ...', options: ['Deduktif', 'Induktif', 'Campuran', 'Naratif'], answer: 0, explanation: 'Deduktif = ide pokok di awal paragraf; Induktif = di akhir.' },
        { d: 2, q: 'Kata baku yang benar menurut KBBI adalah ...', options: ['Apotek', 'Apotik', 'Praktek', 'Resiko'], answer: 0, explanation: 'Bentuk bakunya adalah apotek, praktik, dan risiko.' },
        { d: 3, q: 'Makna ungkapan "buah tangan" adalah ...', options: ['Oleh-oleh', 'Anak kesayangan', 'Hasil kerja keras', 'Kabar gembira'], answer: 0, explanation: 'Buah tangan berarti oleh-oleh atau cenderamata.' },
        { d: 3, q: '"Angin malam berbisik lembut di telingaku." Kalimat tersebut menggunakan majas ...', options: ['Personifikasi', 'Hiperbola', 'Metafora', 'Simile'], answer: 0, explanation: 'Personifikasi mengumpamakan benda mati (angin) bertingkah seperti manusia (berbisik).' },
      ],
      'Bahasa Inggris': [
        { d: 1, q: 'What is the English word for "Perpustakaan"?', options: ['Library', 'Laboratory', 'Canteen', 'Classroom'], answer: 0, explanation: 'Library = perpustakaan.' },
        { d: 1, q: 'Today is Monday. Tomorrow is ...', options: ['Tuesday', 'Sunday', 'Wednesday', 'Friday'], answer: 0, explanation: 'Setelah Monday (Senin) adalah Tuesday (Selasa).' },
        { d: 1, q: '"Good morning" means ...', options: ['Selamat pagi', 'Selamat siang', 'Selamat malam', 'Sampai jumpa'], answer: 0, explanation: 'Good morning diucapkan pada pagi hari.' },
        { d: 2, q: 'She ... to school by bicycle every day.', options: ['goes', 'go', 'going', 'went'], answer: 0, explanation: 'Subjek "She" pada Simple Present Tense memakai kata kerja + es: goes.' },
        { d: 2, q: 'There ... five apples on the table.', options: ['are', 'is', 'am', 'was'], answer: 0, explanation: 'Five apples berbentuk jamak (plural), sehingga memakai "are".' },
        { d: 3, q: 'Opposite (lawan kata) of "Expensive" is ...', options: ['Cheap', 'Big', 'Fast', 'Heavy'], answer: 0, explanation: 'Expensive (mahal) berlawanan dengan Cheap (murah).' },
        { d: 3, q: '"Yesterday, Riko ... football with his friends."', options: ['played', 'plays', 'play', 'playing'], answer: 0, explanation: '"Yesterday" menandakan Simple Past Tense, menggunakan V2: played.' },
      ],
      'Pengetahuan Umum': [
        { d: 1, q: 'Lambang sila pertama Pancasila "Ketuhanan Yang Maha Esa" adalah ...', options: ['Bintang', 'Rantai', 'Pohon Beringin', 'Kepala Banteng'], answer: 0, explanation: 'Sila ke-1 dilambangkan oleh Bintang emas.' },
        { d: 1, q: 'Warna bendera negara Indonesia adalah ...', options: ['Merah Putih', 'Putih Merah', 'Merah Biru', 'Hijau Putih'], answer: 0, explanation: 'Sang Saka Merah Putih.' },
        { d: 2, q: 'Semboyan bangsa Indonesia yang tertulis pada pita Garuda Pancasila adalah ...', options: ['Bhinneka Tunggal Ika', 'Tut Wuri Handayani', 'Ing Ngarsa Sung Tuladha', 'Merdeka atau Mati'], answer: 0, explanation: 'Bhinneka Tunggal Ika berarti berbeda-beda tetapi tetap satu.' },
        { d: 2, q: 'Hari Pendidikan Nasional diperingati setiap tanggal ...', options: ['2 Mei', '21 April', '20 Mei', '17 Agustus'], answer: 0, explanation: '2 Mei adalah hari kelahiran Ki Hadjar Dewantara.' },
        { d: 3, q: 'Jumlah helai bulu pada sayap burung Garuda Pancasila melambangkan tanggal kemerdekaan, yaitu ...', options: ['17 helai', '8 helai', '45 helai', '19 helai'], answer: 0, explanation: '17 helai bulu sayap = tanggal 17; 8 bulu ekor = bulan 8; 45 bulu leher = tahun 45.' },
        { d: 3, q: 'Lagu kebangsaan Indonesia Raya diciptakan oleh ...', options: ['W.R. Supratman', 'Ismail Marzuki', 'Ibu Sud', 'H. Mutahar'], answer: 0, explanation: 'Wage Rudolf Supratman menciptakan Indonesia Raya pada 1928.' },
      ],
    },
    SMP: {
      IPA: [
        { d: 1, q: 'Satuan Internasional (SI) untuk besaran gaya adalah ...', options: ['Newton (N)', 'Joule (J)', 'Watt (W)', 'Pascal (Pa)'], answer: 0, explanation: 'Gaya diukur dalam Newton (kg·m/s²).' },
        { d: 1, q: 'Organel sel yang berfungsi sebagai tempat respirasi seluler penghasil energi (ATP) adalah ...', options: ['Mitokondria', 'Ribosom', 'Lisosom', 'Vakuola'], answer: 0, explanation: 'Mitokondria sering disebut "powerhouse of the cell".' },
        { d: 2, q: 'Jika massa benda 4 kg diberi percepatan 3 m/s², besar gaya yang bekerja adalah ...', options: ['12 N', '7 N', '1,3 N', '24 N'], answer: 0, explanation: 'Hukum II Newton: F = m × a = 4 × 3 = 12 N.' },
        { d: 2, q: 'Gas yang paling banyak kandungannya di atmosfer bumi (sekitar 78%) adalah ...', options: ['Nitrogen', 'Oksigen', 'Karbon dioksida', 'Argon'], answer: 0, explanation: 'Atmosfer tersusun atas ~78% Nitrogen dan ~21% Oksigen.' },
        { d: 2, q: 'Pembuluh darah yang mengalirkan darah keluar dari jantung disebut ...', options: ['Arteri (Nadi)', 'Vena (Balik)', 'Kapiler', 'Aorta saja'], answer: 0, explanation: 'Arteri membawa darah meninggalkan jantung.' },
        { d: 3, q: 'Sebuah benda bermassa 200 gram memiliki volume 50 cm³. Massa jenisnya adalah ... g/cm³.', options: ['4', '0,25', '150', '10'], answer: 0, explanation: 'ρ = m / V = 200 / 50 = 4 g/cm³.' },
        { d: 3, q: 'Kelainan mata di mana bayangan benda jauh jatuh di depan retina sehingga perlu lensa cekung disebut ...', options: ['Miopi (Rabun jauh)', 'Hipermetropi', 'Presbiopi', 'Astigmatisma'], answer: 0, explanation: 'Miopi ditolong menggunakan kacamata berlensa cekung (negatif).' },
      ],
      IPS: [
        { d: 1, q: 'Garis khayal yang membelah bumi menjadi belahan utara dan selatan adalah garis ...', options: ['Khatulistiwa (Ekuator)', 'Bujur 0°', 'Balik Utara', 'Lingkar Kutub'], answer: 0, explanation: 'Khatulistiwa berada pada 0° lintang.' },
        { d: 1, q: 'Benua terluas di dunia adalah benua ...', options: ['Asia', 'Afrika', 'Amerika', 'Eropa'], answer: 0, explanation: 'Asia merupakan benua terluas dan berpenduduk terbanyak.' },
        { d: 2, q: 'Peristiwa Rengasdengklok bertujuan untuk ...', options: ['Mendesak Soekarno-Hatta segera memproklamasikan kemerdekaan', 'Menyerah kepada Sekutu', 'Membentuk BPUPKI', 'Memindahkan ibu kota ke Yogyakarta'], answer: 0, explanation: 'Golongan muda mengamankan Soekarno-Hatta agar bebas dari pengaruh Jepang.' },
        { d: 2, q: 'Apabila harga barang naik, jumlah barang yang diminta konsumen cenderung turun. Pernyataan ini merupakan ...', options: ['Hukum Permintaan', 'Hukum Penawaran', 'Prinsip Ekonomi', 'Motif Ekonomi'], answer: 0, explanation: 'Hukum permintaan menyatakan hubungan berbanding terbalik antara harga dan jumlah yang diminta.' },
        { d: 3, q: 'Kongres Pemuda II yang melahirkan Sumpah Pemuda berlangsung pada tanggal ...', options: ['28 Oktober 1928', '20 Mei 1908', '17 Agustus 1945', '10 November 1945'], answer: 0, explanation: 'Sumpah Pemuda diikrarkan pada 28 Oktober 1928.' },
        { d: 3, q: 'Perpindahan penduduk dari desa ke kota disebut ...', options: ['Urbanisasi', 'Transmigrasi', 'Imigrasi', 'Emigrasi'], answer: 0, explanation: 'Urbanisasi adalah perpindahan penduduk dari perdesaan ke perkotaan.' },
      ],
      'Bahasa Indonesia': [
        { d: 1, q: 'Teks yang berisi langkah-langkah membuat atau melakukan sesuatu secara urut disebut teks ...', options: ['Prosedur', 'Deskripsi', 'Eksposisi', 'Persuasi'], answer: 0, explanation: 'Teks prosedur menjelaskan langkah kerja berurutan.' },
        { d: 2, q: 'Imbuhan meN- pada kata "sapu" yang benar adalah ...', options: ['Menyapu', 'Mensapu', 'Mesapu', 'Mengsapu'], answer: 0, explanation: 'Konsonan K, T, S, P luluh saat bertemu awalan meN-, sehingga meN- + sapu = menyapu.' },
        { d: 2, q: 'Kalimat berikut yang merupakan kalimat efektif adalah ...', options: ['Para siswa sedang belajar di kelas.', 'Para siswa-siswa sedang belajar di kelas.', 'Semua para siswa belajar di kelas.', 'Para siswa sedang belajar di dalam ruangan kelas itu.'], answer: 0, explanation: 'Kata "para" sudah bermakna jamak sehingga tidak perlu diulang dengan "siswa-siswa".' },
        { d: 3, q: 'Unsur intrinsik cerita yang menggambarkan watak tokoh disebut ...', options: ['Penokohan', 'Alur', 'Latar', 'Amanat'], answer: 0, explanation: 'Penokohan/perwatakan menggambarkan karakter setiap tokoh.' },
        { d: 3, q: 'Penulisan huruf kapital yang tepat sesuai EYD V terdapat pada kalimat ...', options: ['Adik membeli jeruk bali di toko buah.', 'Adik membeli Jeruk Bali di toko buah.', 'adik membeli jeruk bali di Toko Buah.', 'Adik membeli jeruk Bali di Toko buah.'], answer: 0, explanation: 'Nama jenis (jeruk bali) ditulis dengan huruf kecil karena tidak merujuk langsung wilayah geografisnya.' },
        { d: 3, q: 'Konjungsi yang menyatakan hubungan sebab akibat adalah ...', options: ['Oleh karena itu', 'Meskipun demikian', 'Sedangkan', 'Kemudian'], answer: 0, explanation: '"Oleh karena itu" menyatakan akibat dari kalimat sebelumnya.' },
      ],
      'Bahasa Inggris': [
        { d: 1, q: 'Which sentence is in Present Continuous Tense?', options: ['They are studying English now.', 'They study English every day.', 'They studied English yesterday.', 'They will study English tomorrow.'], answer: 0, explanation: 'Present Continuous menggunakan to be + V-ing (are studying).' },
        { d: 2, q: '"The book is ... the table." (Di atas permukaan meja)', options: ['on', 'in', 'under', 'between'], answer: 0, explanation: 'Preposisi "on" dipakai untuk benda di atas permukaan.' },
        { d: 2, q: 'Mount Everest is the ... mountain in the world.', options: ['highest', 'higher', 'high', 'most high'], answer: 0, explanation: 'Superlative untuk 1 suku kata (high) adalah highest.' },
        { d: 3, q: '"If it rains tomorrow, I ... stay at home."', options: ['will', 'would', 'did', 'am'], answer: 0, explanation: 'Conditional Type 1 menggunakan Simple Present + will + V1.' },
        { d: 3, q: 'Passive voice of "Budi writes a letter" is ...', options: ['A letter is written by Budi.', 'A letter was written by Budi.', 'A letter is writing by Budi.', 'Budi is written a letter.'], answer: 0, explanation: 'Simple Present Passive: is/are + V3 (written).' },
        { d: 3, q: 'The word "enormous" is closest in meaning to ...', options: ['Huge', 'Tiny', 'Weak', 'Silent'], answer: 0, explanation: 'Enormous berarti sangat besar (huge).' },
      ],
      'Pengetahuan Umum': [
        { d: 1, q: 'Konstitusi tertulis yang menjadi hukum dasar tertinggi di Indonesia adalah ...', options: ['UUD NRI Tahun 1945', 'Pancasila', 'Undang-Undang', 'Peraturan Pemerintah'], answer: 0, explanation: 'UUD 1945 adalah hukum dasar tertulis tertinggi di Indonesia.' },
        { d: 2, q: 'Lembaga tinggi negara yang berwenang menguji undang-undang terhadap UUD 1945 adalah ...', options: ['Mahkamah Konstitusi (MK)', 'Mahkamah Agung (MA)', 'DPR', 'BPK'], answer: 0, explanation: 'MK berwenang melakukan judicial review UU terhadap UUD 1945.' },
        { d: 2, q: 'BPUPKI diketuai oleh ...', options: ['dr. Radjiman Wedyodiningrat', 'Ir. Soekarno', 'Drs. Moh. Hatta', 'Soepomo'], answer: 0, explanation: 'Ketua BPUPKI adalah dr. Radjiman Wedyodiningrat.' },
        { d: 3, q: 'Asas pemilu di Indonesia yang disingkat LUBER JURDIL berarti ...', options: ['Langsung, Umum, Bebas, Rahasia, Jujur, dan Adil', 'Lancar, Umum, Bebas, Resmi, Jujur, Adil', 'Langsung, Utama, Bersama, Rahasia, Jujur, Adil', 'Langsung, Umum, Berani, Rahasia, Jelas, Adil'], answer: 0, explanation: 'LUBER JURDIL = Langsung, Umum, Bebas, Rahasia, Jujur, dan Adil.' },
        { d: 3, q: 'Negara yang terkenal dengan julukan "Negeri Tirai Bambu" adalah ...', options: ['Tiongkok (Cina)', 'Jepang', 'Korea Selatan', 'Thailand'], answer: 0, explanation: 'Tiongkok dikenal sebagai Negeri Tirai Bambu, sedangkan Jepang Negeri Matahari Terbit.' },
        { d: 3, q: 'Tanggal 1 Juni diperingati sebagai hari ...', options: ['Lahirnya Pancasila', 'Kesaktian Pancasila', 'Kebangkitan Nasional', 'Pahlawan'], answer: 0, explanation: 'Soekarno berpidato tentang Pancasila pada 1 Juni 1945.' },
      ],
    },
    SMA: {
      IPA: [
        { d: 1, q: 'Partikel penyusun atom yang bermuatan negatif adalah ...', options: ['Elektron', 'Proton', 'Neutron', 'Nukleon'], answer: 0, explanation: 'Elektron bermuatan negatif, proton positif, neutron netral.' },
        { d: 2, q: 'Hukum kekekalan energi mekanik berlaku apabila tidak ada gaya luar non-konservatif seperti ...', options: ['Gaya gesek', 'Gaya gravitasi', 'Gaya pegas', 'Gaya listrik statis'], answer: 0, explanation: 'Gaya gesek mengubah energi mekanik menjadi panas.' },
        { d: 2, q: 'Proses pembelahan sel yang menghasilkan 4 sel anakan dengan jumlah kromosom setengah induk (haploid) disebut ...', options: ['Meiosis', 'Mitosis', 'Amitosis', 'Sitokinesis'], answer: 0, explanation: 'Meiosis terjadi pada pembentukan sel kelamin (gamet).' },
        { d: 3, q: 'Larutan dengan nilai pH = 2 bersifat ...', options: ['Asam kuat', 'Basa kuat', 'Netral', 'Asam sangat lemah'], answer: 0, explanation: 'Skala pH < 7 bersifat asam; semakin mendekati 0 semakin kuat keasamannya.' },
        { d: 3, q: 'Sebuah resistor 10 Ω dialiri arus 2 A. Daya listrik yang diserap resistor adalah ... Watt.', options: ['40', '20', '5', '100'], answer: 0, explanation: 'P = I² × R = 2² × 10 = 40 Watt.' },
        { d: 3, q: 'Basa nitrogen yang hanya dimiliki RNA (menggantikan Timin pada DNA) adalah ...', options: ['Urasil', 'Adenin', 'Guanin', 'Sitosin'], answer: 0, explanation: 'RNA memiliki A, U, G, C; sedangkan DNA memiliki A, T, G, C.' },
      ],
      IPS: [
        { d: 1, q: 'Perang Dunia II di kawasan Asia Pasifik dimulai ketika Jepang menyerang pangkalan AS di ...', options: ['Pearl Harbor', 'Midway', 'Okinawa', 'Guam'], answer: 0, explanation: 'Serangan Pearl Harbor terjadi pada 7 Desember 1941.' },
        { d: 2, q: 'Kondisi ketika tingkat harga barang secara umum mengalami kenaikan terus-menerus disebut ...', options: ['Inflasi', 'Deflasi', 'Resesi', 'Devaluasi'], answer: 0, explanation: 'Inflasi menurunkan daya beli mata uang.' },
        { d: 2, q: 'Lembaga yang bertugas menjaga stabilitas nilai rupiah melalui kebijakan moneter adalah ...', options: ['Bank Indonesia (BI)', 'OJK', 'Kementerian Keuangan', 'LPS'], answer: 0, explanation: 'Bank Indonesia berperan sebagai bank sentral.' },
        { d: 3, q: 'Pertemuan tiga tokoh dunia (Roosevelt, Churchill, Stalin) menjelang berakhirnya PD II di Krimea dikenal sebagai Konferensi ...', options: ['Yalta', 'Potsdam', 'Bandung', 'Jenewa'], answer: 0, explanation: 'Konferensi Yalta diadakan pada Februari 1945.' },
        { d: 3, q: 'Lapisan atmosfer tempat terjadinya fenomena cuaca seperti hujan dan awan adalah ...', options: ['Troposfer', 'Stratosfer', 'Mesosfer', 'Termosfer'], answer: 0, explanation: 'Troposfer adalah lapisan terbawah tempat berlangsungnya cuaca.' },
        { d: 3, q: 'Kebijakan ekonomi pemerintah dengan cara mengatur pajak dan pengeluaran negara disebut kebijakan ...', options: ['Fiskal', 'Moneter', 'Proteksi', 'Subsidi silang'], answer: 0, explanation: 'Kebijakan fiskal berkaitan dengan APBN (pajak & belanja negara).' },
      ],
      'Bahasa Indonesia': [
        { d: 1, q: 'Paragraf yang bertujuan memengaruhi pembaca agar mengikuti ajakan penulis disebut paragraf ...', options: ['Persuasi', 'Eksposisi', 'Narasi', 'Deskripsi'], answer: 0, explanation: 'Persuasi bersifat membujuk/mengajak.' },
        { d: 2, q: 'Bagian struktur teks negosiasi di mana kedua belah pihak saling mengajukan tuntutan dan solusi disebut ...', options: ['Penawaran', 'Orientasi', 'Persetujuan', 'Penutup'], answer: 0, explanation: 'Tahap penawaran menjadi inti proses tawar-menawar.' },
        { d: 2, q: 'Penulisan daftar pustaka yang benar untuk buku karya "Andi Pratama" tahun 2023 berjudul "Logika Dasar" oleh "Penerbit Erlangga" di "Jakarta" adalah ...', options: ['Pratama, Andi. 2023. Logika Dasar. Jakarta: Penerbit Erlangga.', 'Andi Pratama. 2023. Logika Dasar. Jakarta: Penerbit Erlangga.', 'Pratama, Andi, 2023, Logika Dasar, Penerbit Erlangga: Jakarta.', 'Pratama Andi. (2023). Logika Dasar. Erlangga, Jakarta.'], answer: 0, explanation: 'Nama belakang diletakkan di depan diikuti koma, tahun, judul, kota: penerbit.' },
        { d: 3, q: 'Kalimat berikut yang mengandung makna denotatif (makna sebenarnya) adalah ...', options: ['Tangannya terluka terkena pisau dapur.', 'Ia menjadi tangan kanan direktur perusahaan.', 'Wajahnya gelap gulita menahan amarah.', 'Berita itu menjadi buah bibir warga.'], answer: 0, explanation: 'Terluka pisau adalah makna sebenarnya (denotatif), yang lain kiasan (konotatif).' },
        { d: 3, q: 'Dalam karya ilmiah, ringkasan singkat seluruh isi penelitian di bagian awal disebut ...', options: ['Abstrak', 'Kata Pengantar', 'Latar Belakang', 'Daftar Isi'], answer: 0, explanation: 'Abstrak merangkum tujuan, metode, dan hasil utama penelitian.' },
        { d: 3, q: 'Kesalahan ejaan terdapat pada kata ...', options: ['Analisa', 'Analisis', 'Hipotesis', 'Sintesis'], answer: 0, explanation: 'Bentuk baku dalam KBBI adalah "analisis", bukan "analisa".' },
      ],
      'Bahasa Inggris': [
        { d: 1, q: '"By the time we arrived at the station, the train ... already left."', options: ['had', 'has', 'have', 'was'], answer: 0, explanation: 'Past Perfect Tense (had + V3) untuk kejadian yang selesai sebelum kejadian lampau lain.' },
        { d: 2, q: 'Choose the correct reported speech: He said, "I am tired."', options: ['He said that he was tired.', 'He said that he is tired.', 'He said that I was tired.', 'He says that he was tired.'], answer: 0, explanation: 'Dalam kalimat tak langsung lampau, "am" berubah menjadi "was".' },
        { d: 2, q: '"Despite ... hard, he did not pass the audition."', options: ['practicing', 'practiced', 'to practice', 'practice'], answer: 0, explanation: '"Despite" diikuti kata benda atau gerund (V-ing).' },
        { d: 3, q: 'Conditional Type 3: "If she had studied harder, she ... the scholarship."', options: ['would have won', 'will win', 'would win', 'won'], answer: 0, explanation: 'Type 3: If + Past Perfect, S + would have + V3.' },
        { d: 3, q: 'What is the synonym of "mitigate"?', options: ['Alleviate (mengurangi)', 'Worsen', 'Ignore', 'Postpone'], answer: 0, explanation: 'Mitigate berarti meringankan atau mengurangi dampak buruk.' },
        { d: 3, q: '"Not only ... smart, but she is also very humble."', options: ['is she', 'she is', 'does she', 'was she'], answer: 0, explanation: 'Inversi setelah "Not only" di awal kalimat menukar posisi auxiliary dan subjek: "is she".' },
      ],
      'Pengetahuan Umum': [
        { d: 1, q: 'Sistem pemerintahan Indonesia menurut UUD 1945 adalah sistem ...', options: ['Presidensial', 'Parlementer', 'Monarki konstitusional', 'Federal'], answer: 0, explanation: 'Presiden berkedudukan sebagai kepala negara sekaligus kepala pemerintahan.' },
        { d: 2, q: 'Organisasi internasional PBB yang mengurusi pendidikan, keilmuan, dan kebudayaan adalah ...', options: ['UNESCO', 'WHO', 'UNICEF', 'ILO'], answer: 0, explanation: 'UNESCO = United Nations Educational, Scientific and Cultural Organization.' },
        { d: 2, q: 'Hak DPR untuk meminta keterangan kepada pemerintah mengenai kebijakan penting yang berdampak luas disebut hak ...', options: ['Interpelasi', 'Angket', 'Menyatakan pendapat', 'Imunitas'], answer: 0, explanation: 'Interpelasi = meminta keterangan; Angket = menyelidiki.' },
        { d: 3, q: 'Perjanjian yang mengakui kedaulatan Indonesia secara penuh oleh Belanda (RIS) adalah ...', options: ['Konferensi Meja Bundar (KMB)', 'Perjanjian Linggarjati', 'Perjanjian Renville', 'Perjanjian Roem-Royen'], answer: 0, explanation: 'KMB ditandatangani pada tahun 1949 di Den Haag.' },
        { d: 3, q: 'Negara dengan jumlah zona waktu paling banyak di dunia (termasuk wilayah seberang lautnya) adalah ...', options: ['Prancis', 'Rusia', 'Amerika Serikat', 'Kanada'], answer: 0, explanation: 'Prancis memiliki 12 zona waktu karena wilayah teritori seberang lautnya tersebar di seluruh dunia.' },
        { d: 3, q: 'Istilah untuk kemampuan komputer meniru kecerdasan manusia dalam belajar dan mengambil keputusan disebut ...', options: ['Artificial Intelligence', 'Cloud Computing', 'Blockchain', 'Internet of Things'], answer: 0, explanation: 'AI (Artificial Intelligence) = Kecerdasan Buatan.' },
      ],
    },
  };

  // Soal Mode Umum memanfaatkan gabungan lintas jenjang + bank ekstra tingkat tinggi
  const UMUM_EXTRA = {
    IPA: [
      { d: 2, q: 'Kecepatan cahaya di ruang hampa mendekati nilai ... km/detik.', options: ['300.000', '30.000', '150.000', '3.000.000'], answer: 0, explanation: 'Kecepatan cahaya c ≈ 299.792 km/s atau sekitar 300.000 km/detik.' },
      { d: 3, q: 'Fenomena bergesernya panjang gelombang cahaya bintang menjauh ke arah spektrum merah disebut ...', options: ['Redshift (Pergeseran Merah)', 'Efek Fotoelistrik', 'Dispersi', 'Polarisasi'], answer: 0, explanation: 'Redshift menjadi bukti alam semesta terus mengembang.' },
      { d: 3, q: 'Logam yang berwujud cair pada suhu ruang (sekitar 25°C) adalah ...', options: ['Raksa (Merkuri / Hg)', 'Galium', 'Timbal', 'Natrium'], answer: 0, explanation: 'Raksa (Hg) mencair pada -38,8°C sehingga cair di suhu ruang.' },
      { d: 3, q: 'Dalam bioteknologi, teknik menyisipkan gen tertentu ke dalam plasmid bakteri menggunakan enzim restriksi disebut ...', options: ['DNA Rekombinan', 'Kloning Embrio', 'Kultur Jaringan', 'Fermentasi'], answer: 0, explanation: 'DNA rekombinan menggabungkan fragmen DNA dari sumber berbeda.' },
      { d: 2, q: 'Tekanan udara standar di permukaan laut setara dengan ... cmHg.', options: ['76', '100', '32', '50'], answer: 0, explanation: '1 atm = 76 cmHg.' },
    ],
    IPS: [
      { d: 2, q: 'Terusan buatan yang menghubungkan Laut Mediterania dengan Laut Merah adalah Terusan ...', options: ['Suez', 'Panama', 'Kiel', 'Korintus'], answer: 0, explanation: 'Terusan Suez berada di Mesir dan mempersingkat rute Eropa-Asia.' },
      { d: 3, q: 'Konsep ekonomi tentang biaya peluang yang hilang karena memilih alternatif lain disebut ...', options: ['Opportunity Cost', 'Marginal Cost', 'Fixed Cost', 'Sunk Cost'], answer: 0, explanation: 'Opportunity cost adalah nilai alternatif terbaik yang dikorbankan.' },
      { d: 3, q: 'Peristiwa jatuhnya Tembok Berlin yang menandai berakhirnya Perang Dingin terjadi pada tahun ...', options: ['1989', '1991', '1975', '1961'], answer: 0, explanation: 'Tembok Berlin runtuh pada 9 November 1989.' },
      { d: 2, q: 'Garis lintang dan bujur yang menjadi acuan waktu internasional (GMT/UTC) melewati kota ...', options: ['Greenwich', 'Paris', 'Jenewa', 'New York'], answer: 0, explanation: 'Meridian utama 0° melewati Greenwich, London.' },
      { d: 3, q: 'Indeks yang dipakai untuk mengukur tingkat ketimpangan distribusi pendapatan suatu negara adalah ...', options: ['Rasio Gini (Gini Index)', 'Indeks Pembangunan Manusia', 'Produk Domestik Bruto', 'Indeks Harga Konsumen'], answer: 0, explanation: 'Rasio Gini berkisar 0 (merata sempurna) hingga 1 (ketimpangan sempurna).' },
    ],
    'Bahasa Indonesia': [
      { d: 2, q: 'Penulisan kata serapan yang benar sesuai EYD V adalah ...', options: ['Kompleks', 'Komplek', 'Sistim', 'Jadual'], answer: 0, explanation: 'Yang baku adalah kompleks, sistem, dan jadwal.' },
      { d: 3, q: 'Silogisme: "Semua ilmuwan teliti. Sebagian dosen adalah ilmuwan." Kesimpulan yang sah adalah ...', options: ['Sebagian dosen teliti.', 'Semua dosen teliti.', 'Semua orang teliti adalah dosen.', 'Tidak ada dosen yang teliti.'], answer: 0, explanation: 'Karena hanya sebagian dosen yang merupakan ilmuwan, maka hanya sebagian dosen yang pasti teliti.' },
      { d: 3, q: 'Kalimat yang menggunakan kata berimbuhan dengan makna "saling" terdapat pada ...', options: ['Mereka bersalaman setelah pertandingan usai.', 'Adik berlarian di halaman rumah.', 'Ibu membelikan baju baru.', 'Ayah menuliskan pesan singkat.'], answer: 0, explanation: 'Bersalaman bermakna saling berjabat tangan (resiprokal).' },
      { d: 2, q: 'Makna istilah "empiris" dalam teks ilmiah adalah ...', options: ['Berdasarkan pengalaman atau pengamatan nyata', 'Hanya berdasarkan dugaan', 'Bersifat khayalan sastra', 'Tidak dapat dibuktikan'], answer: 0, explanation: 'Empiris merujuk pada data hasil observasi/percobaan nyata.' },
      { d: 3, q: 'Antonim dari kata "sporadis" (jarang/tidak tentu) adalah ...', options: ['Kerap / Teratur', 'Langka', 'Acak', 'Sesaat'], answer: 0, explanation: 'Sporadis berarti terjadi kadang-kadang; lawannya kerap atau teratur.' },
    ],
    'Bahasa Inggris': [
      { d: 2, q: 'What does the idiom "once in a blue moon" mean?', options: ['Very rarely', 'Every night', 'Extremely angry', 'Without preparation'], answer: 0, explanation: 'Once in a blue moon berarti sangat jarang terjadi.' },
      { d: 3, q: '"Hardly ... the room when the phone rang."', options: ['had I entered', 'I had entered', 'did I entered', 'have I enter'], answer: 0, explanation: 'Inversi dengan "Hardly ... when" menggunakan had + S + V3.' },
      { d: 3, q: 'The word "ubiquitous" means ...', options: ['Present everywhere', 'Very dangerous', 'Extremely old', 'Hard to understand'], answer: 0, explanation: 'Ubiquitous = ada di mana-mana.' },
      { d: 2, q: 'Choose the grammatically correct sentence:', options: ['Neither the teacher nor the students were ready.', 'Neither the teacher nor the students was ready.', 'Either you or I are wrong.', 'Everyone know the answer.'], answer: 0, explanation: 'Dengan neither..nor, verb mengikuti subjek terdekat (the students -> were).' },
      { d: 3, q: 'What is the opposite of "ambiguous"?', options: ['Explicit (Jelas)', 'Vague', 'Uncertain', 'Complex'], answer: 0, explanation: 'Ambiguous (bermakna ganda/kabur) berlawanan dengan Explicit (tegas/jelas).' },
    ],
    'Pengetahuan Umum': [
      { d: 2, q: 'Dalam jaringan komputer, protokol aman untuk mengakses situs web terenkripsi adalah ...', options: ['HTTPS', 'HTTP', 'FTP', 'Telnet'], answer: 0, explanation: 'HTTPS menambahkan enkripsi TLS/SSL di atas HTTP.' },
      { d: 3, q: 'Penemu konsep World Wide Web (WWW) pada tahun 1989 di CERN adalah ...', options: ['Tim Berners-Lee', 'Alan Turing', 'Vint Cerf', 'Linus Torvalds'], answer: 0, explanation: 'Sir Tim Berners-Lee merancang HTTP, HTML, dan browser web pertama.' },
      { d: 3, q: 'Mata uang resmi negara Swiss adalah ...', options: ['Franc Swiss (CHF)', 'Euro (EUR)', 'Pound Sterling (GBP)', 'Krona (SEK)'], answer: 0, explanation: 'Swiss tidak memakai Euro melainkan Swiss Franc (CHF).' },
      { d: 2, q: 'Lapisan ozon (O₃) di atmosfer bermanfaat untuk ...', options: ['Menyerap sebagian besar radiasi ultraviolet (UV) berbahaya', 'Menghasilkan oksigen untuk bernapas langsung', 'Mempercepat rotasi bumi', 'Menghentikan gempa bumi'], answer: 0, explanation: 'Lapisan ozon di stratosfer melindungi makhluk hidup dari sinar UV-B.' },
      { d: 3, q: 'Dalam logika matematika, pernyataan "Jika p maka q" hanya bernilai SALAH apabila ...', options: ['p benar dan q salah', 'p salah dan q benar', 'p salah dan q salah', 'p benar dan q benar'], answer: 0, explanation: 'Implikasi p → q hanya bernilai salah ketika hipotesis benar tetapi kesimpulan salah.' },
    ],
  };

  function shuffleOptions(questionObj, rng) {
    const indexed = questionObj.options.map((opt, idx) => ({
      text: opt,
      isCorrect: idx === questionObj.answer,
    }));
    for (let i = indexed.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
    }
    return {
      subject: questionObj.subject,
      q: questionObj.q,
      options: indexed.map((x) => x.text),
      answer: indexed.findIndex((x) => x.isCorrect),
      explanation: questionObj.explanation,
    };
  }

  function getPoolForTierSubject(tier, subjectId) {
    if (tier !== 'UMUM') {
      return (LOCAL_BANK[tier] && LOCAL_BANK[tier][subjectId]) || [];
    }
    // Mode Umum menggabungkan SMA + SMP + ekstra Umum
    const smaPool = (LOCAL_BANK.SMA && LOCAL_BANK.SMA[subjectId]) || [];
    const smpPool = (LOCAL_BANK.SMP && LOCAL_BANK.SMP[subjectId]) || [];
    const extraPool = UMUM_EXTRA[subjectId] || [];
    return [...extraPool, ...smaPool, ...smpPool];
  }

  // Menghasilkan tepat 30 soal (5 soal x 6 mapel) sesuai jenjang & level
  function buildLocalLevelQuestions(tier, level) {
    const seed = Date.now() + level * 997 + tier.charCodeAt(0) * 31;
    const rng = createRng(seed);
    const desiredDiff = tier === 'UMUM' ? 3 : level <= 2 ? 1 : level <= 4 ? 2 : 3;

    const allQuestions = [];

    for (const subj of SUBJECTS) {
      if (subj.id === 'Matematika') {
        for (let i = 0; i < 5; i++) {
          const mathQ = generateMathQuestion(tier, level, i + level, rng);
          allQuestions.push(shuffleOptions(mathQ, rng));
        }
        continue;
      }

      const pool = getPoolForTierSubject(tier, subj.id);
      // Urutkan agar soal yang tingkat kesulitannya paling dekat dengan level diprioritaskan
      const sorted = [...pool]
        .map((item) => ({
          ...item,
          subject: subj.id,
          score: Math.abs((item.d || 2) - desiredDiff) + rng() * 0.85,
        }))
        .sort((a, b) => a.score - b.score);

      for (let i = 0; i < 5; i++) {
        const picked = sorted[i % sorted.length];
        allQuestions.push(shuffleOptions(picked, rng));
      }
    }

    return allQuestions;
  }

  global.QuestBank = {
    SUBJECTS,
    TIER_CONFIG,
    getLevelConfig,
    buildLocalLevelQuestions,
  };
})(window);
