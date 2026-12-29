/* ============================================================================
 * PHÒNG LUYỆN VIẾT KANJI & TỪ VỰNG CHO IPAD (KANJI WRITING STUDIO v2)
 * - 100% Admin-Gmail-Only Private Mode (lamdanglam@gmail.com)
 * - Isolated writing progress (store.writingProgress + lamdang_writing_progress_v1),
 *   completely independent from general SRS / QuizStats
 * - Auto-resumes from next uncompleted character per source & lesson
 * - Search any word in corpus OR type any custom Japanese text to practice immediately
 * - Smooth 60fps brush for regular stylus, Apple Pencil, finger & mouse + KanjiVG stroke order
 * ============================================================================ */
(function () {
  'use strict';

  const KANJIVG_CDN = 'https://cdn.jsdelivr.net/gh/KanjiVG/kanjivg@master/kanji/';
  const SVG_MEM_CACHE = {};
  const SVG_LS_PREFIX = 'ld_kvg_v1_';
  const WRITING_PROGRESS_KEY = 'lamdang_writing_progress_v1';

  const esc = (s) => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
  const sq = (s) => (typeof jsSingleQuote === 'function' ? jsSingleQuote(s) : `'${String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`);

  const state = {
    source: 'kanji31',
    lesson: '1',
    filterMode: 'all',    // 'all' | 'todo'
    scriptMode: 'kanji',  // 'kanji' | 'kana'
    guideLevel: 0,        // 0 = full guide + dot, 1 = dot only, 2 = hidden (recall)
    compareOn: false,
    penOnly: false,
    autoSpeak: true,
    soundFx: true,
    searchQuery: '',
    customItem: null,     // when user types any arbitrary Japanese word to practice
    items: [],
    index: 0,
    boxes: []
  };

  function isAdminAuthorized() {
    if (window.LamDangAuthGuard && typeof window.LamDangAuthGuard.isAdmin === 'function' && window.LamDangAuthGuard.isAdmin()) {
      return true;
    }
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (isLocal && typeof isAdminUnlocked === 'function' && isAdminUnlocked()) return true;
    return false;
  }

  // ---------- ISOLATED WRITING PROGRESS STORAGE ----------
  function getWritingProgress() {
    let wp = null;
    if (typeof store !== 'undefined' && store.writingProgress && typeof store.writingProgress === 'object') {
      wp = store.writingProgress;
    } else {
      try {
        const raw = localStorage.getItem(WRITING_PROGRESS_KEY);
        if (raw) wp = JSON.parse(raw);
      } catch (_) {}
    }
    if (!wp || typeof wp !== 'object') {
      wp = { completed: {}, cursors: {}, lastSource: 'kanji31', lastLesson: '1', totalSessions: 0 };
    }
    if (!wp.completed || typeof wp.completed !== 'object') wp.completed = {};
    if (!wp.cursors || typeof wp.cursors !== 'object') wp.cursors = {};
    if (typeof store !== 'undefined') store.writingProgress = wp;
    return wp;
  }

  function saveWritingProgress(wp) {
    if (typeof store !== 'undefined') store.writingProgress = wp;
    try { localStorage.setItem(WRITING_PROGRESS_KEY, JSON.stringify(wp)); } catch (_) {}
    if (typeof saveStore === 'function') saveStore();
    if (typeof window.refreshAdminOnlyUiVisibility === 'function') window.refreshAdminOnlyUiVisibility();
  }

  function getScopeKey() {
    return `${state.source}_${state.lesson}`;
  }

  function isWrittenDone(itemId) {
    if (!itemId) return false;
    const wp = getWritingProgress();
    return Boolean(wp.completed[itemId]);
  }

  function countWrittenInList(list) {
    const wp = getWritingProgress();
    let done = 0;
    (list || []).forEach((it) => { if (it && it.id && wp.completed[it.id]) done++; });
    return done;
  }

  function findNextResumeIndex(list, scopeKey) {
    if (!list || !list.length) return 0;
    const wp = getWritingProgress();
    const savedIdx = Number(wp.cursors[scopeKey]);
    if (!isNaN(savedIdx) && savedIdx >= 0 && savedIdx < list.length && !wp.completed[list[savedIdx]?.id]) {
      return savedIdx;
    }
    // Find first uncompleted item starting from savedIdx
    const start = (!isNaN(savedIdx) && savedIdx >= 0 && savedIdx < list.length) ? savedIdx : 0;
    for (let offset = 0; offset < list.length; offset++) {
      const i = (start + offset) % list.length;
      if (!wp.completed[list[i]?.id]) return i;
    }
    return start;
  }

  // ---------- SUBTLE WEB AUDIO FEEDBACK ----------
  let audioCtx = null;
  function playTone(freq, dur, vol) {
    if (!state.soundFx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(vol || 0.04, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (dur || 0.12));
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (dur || 0.12));
    } catch (_) {}
  }

  // ---------- VISUAL MNEMONIC CARD ----------
  function getVisualTheme(item) {
    const text = ` ${item.meaning || ''} ${item.hv || ''} ${item.jp || ''} `.toLowerCase();
    const hasWord = (words) => words.some((w) => text.includes(` ${w} `) || text.includes(` ${w},`) || text.includes(` ${w};`) || text.includes(` ${w}.`));
    const themes = [
      { words: ['nước', 'mưa', 'biển', 'sông', 'suối', 'lạnh', 'băng', 'hồ', 'ẩm'], icon: '🌊', grad: 'from-sky-500/25 via-cyan-500/15 to-blue-600/20', tag: 'Thiên nhiên • Thủy' },
      { words: ['lửa', 'nóng', 'cháy', 'nhiệt', 'đốt', 'mặt trời', 'ánh sáng'], icon: '🔥', grad: 'from-orange-500/25 via-amber-500/15 to-rose-500/20', tag: 'Năng lượng • Hỏa' },
      { words: ['cây', 'hoa', 'rừng', 'lá', 'trồng', 'quả', 'thực vật', 'núi', 'đất'], icon: '🌿', grad: 'from-emerald-500/25 via-lime-500/15 to-green-600/20', tag: 'Tự nhiên • Mộc' },
      { words: ['tâm', 'cảm', 'yêu', 'buồn', 'vui', 'giận', 'lo', 'sợ', 'hy vọng', 'tinh thần', 'nghĩ'], icon: '💫', grad: 'from-pink-500/25 via-rose-500/15 to-fuchsia-500/20', tag: 'Cảm xúc • Tâm trí' },
      { words: ['người', 'bạn', 'gia đình', 'mẹ', 'cha', 'con', 'xã hội', 'đồng nghiệp', 'khách'], icon: '🤝', grad: 'from-amber-500/25 via-yellow-500/15 to-orange-500/20', tag: 'Con người • Xã hội' },
      { words: ['học', 'thi', 'sách', 'viết', 'đọc', 'ngôn ngữ', 'nghiên cứu', 'kiến thức', 'trường'], icon: '📖', grad: 'from-indigo-500/25 via-violet-500/15 to-blue-500/20', tag: 'Học tập • Tri thức' },
      { words: ['tiền', 'kinh tế', 'công ty', 'công việc', 'kinh doanh', 'mua', 'bán', 'lương', 'hợp đồng', 'năng lực', 'khả năng'], icon: '💼', grad: 'from-teal-500/25 via-emerald-500/15 to-cyan-500/20', tag: 'Công việc • Năng lực' },
      { words: ['thời gian', 'ngày', 'tháng', 'năm', 'giờ', 'sớm', 'muộn', 'lịch', 'tương lai', 'quá khứ'], icon: '⏳', grad: 'from-purple-500/25 via-indigo-500/15 to-violet-500/20', tag: 'Thời gian • Lịch trình' },
      { words: ['chạy', 'xe', 'tàu', 'đường', 'bay', 'du lịch', 'giao thông', 'di chuyển'], icon: '🚄', grad: 'from-cyan-500/25 via-sky-500/15 to-teal-500/20', tag: 'Di chuyển • Hành động' },
      { words: ['ăn', 'uống', 'món', 'nấu', 'bữa', 'thực phẩm', 'nhà hàng', 'đồ ăn'], icon: '🍱', grad: 'from-rose-500/25 via-orange-500/15 to-amber-500/20', tag: 'Ẩm thực • Đời sống' },
      { words: ['cơ thể', 'mắt', 'tay', 'chân', 'bệnh', 'khỏe', 'thuốc', 'ngủ', 'mệt'], icon: '🩺', grad: 'from-red-500/25 via-rose-500/15 to-pink-500/20', tag: 'Sức khỏe • Cơ thể' }
    ];
    for (let i = 0; i < themes.length; i++) {
      if (hasWord(themes[i].words)) return themes[i];
    }
    return { icon: '✍️', grad: 'from-amber-500/20 via-emerald-500/15 to-teal-500/20', tag: 'Chế độ Luyện viết riêng' };
  }

  function isBjtApp() {
    return typeof BJT_J3_VOCAB !== 'undefined';
  }

  function getAvailableSources() {
    if (isBjtApp()) {
      return [
        { val: 'bjt_j3', label: '1. Từ vựng BJT J3 (550 từ)' },
        { val: 'bjt_ext', label: '2. Từ vựng BJT Mở rộng' },
        { val: 'bjt_keigo', label: '3. Kính ngữ & Đệm thoại BJT' }
      ];
    }
    const list = [
      { val: 'kanji31', label: '1. Chữ Hán (31 bài)' },
      { val: 'vocab31', label: '2. Từ vựng (31 bài)' }
    ];
    if (typeof getN3ReviewData === 'function') list.push({ val: 'n3rev', label: '3. Tổng ôn N3 (Kanji & Từ vựng)' });
    if (typeof ensureSec2ClassData === 'function' || (window.sec2ClassCache && window.sec2ClassCache.junbi_vocab)) {
      list.push({ val: 'junbi_vocab', label: '4. 2.1 Junbi Từ vựng (930 từ)' });
    }
    if (typeof store !== 'undefined' && Array.isArray(store.tuJlpt) && store.tuJlpt.length) list.push({ val: 'tuJlpt', label: '5. Tủ JLPT Từ loại' });
    list.push({ val: 'due', label: '6. Thẻ đến hạn FSRS-6' });
    list.push({ val: 'mistakes', label: '7. Sổ tay Câu Hay Sai' });
    return list;
  }

  // ---------- DATA SOURCES (5 SOURCES + SEARCH) ----------
  function getLessonsForSource(src) {
    if (src === 'kanji31' || src === 'vocab31') {
      const list = [{ val: 'ALL', label: 'Tất cả 31 bài' }];
      for (let i = 1; i <= 31; i++) list.push({ val: String(i), label: `Bài ${i}` });
      return list;
    }
    if (src === 'n3rev') {
      return [
        { val: 'ALL', label: 'Tất cả Tổng ôn N3' },
        { val: 'kanji', label: 'Kanji N3 (66)' },
        { val: 'vocab', label: 'Từ vựng N3 (159)' }
      ];
    }
    return [{ val: 'ALL', label: 'Tất cả mục' }];
  }

  function loadAllItemsForSource(src, les) {
    const out = [];
    if (src === 'kanji31' && typeof store !== 'undefined' && store.kanji31) {
      const keys = les === 'ALL' ? Object.keys(store.kanji31) : [les];
      keys.forEach((k) => {
        (store.kanji31[k] || []).forEach((it) => {
          const c0 = it.compounds && it.compounds[0];
          const c0Vi = c0 ? (c0.meaning || c0.vi || '') : '';
          const ex = c0 ? `${c0.jp}（${c0.reading || ''}）${c0Vi ? '：' + c0Vi : ''}` : '';
          out.push({
            id: it.id,
            jp: it.kanji || it.jp || '',
            reading: [it.onyomi, it.kunyomi].filter(Boolean).join(' / ') || it.reading || '',
            kanaOnly: (it.kunyomi || it.onyomi || '').split(/[・、,\/\s]+/)[0] || '',
            hv: it.hv || '',
            meaning: it.meaning || it.vi || '',
            example: ex,
            extra: (it.compounds || []).slice(0, 3).map((c) => {
              const mv = c.meaning || c.vi || '';
              return `${c.jp} (${c.reading || ''})${mv ? ': ' + mv : ''}`;
            }).join(' • '),
            tag: `Chữ Hán • Bài ${k}`
          });
        });
      });
    } else if (src === 'vocab31' && typeof store !== 'undefined' && store.vocab31) {
      const keys = les === 'ALL' ? Object.keys(store.vocab31) : [les];
      keys.forEach((k) => {
        (store.vocab31[k] || []).forEach((it) => {
          out.push({
            id: it.id,
            jp: it.jp || '',
            reading: it.reading || '',
            kanaOnly: it.reading || '',
            hv: it.hv || '',
            meaning: it.meaning || '',
            example: it.example || it.context || '',
            extra: '',
            tag: `Từ vựng N2 • Bài ${k}`
          });
        });
      });
    } else if (src === 'n3rev' && typeof getN3ReviewData === 'function') {
      const n3 = getN3ReviewData();
      if (les === 'ALL' || les === 'kanji') {
        (n3?.kanji || []).forEach((it) => {
          out.push({
            id: it.id,
            jp: it.kanji || it.jp || '',
            reading: it.reading || [it.on, it.kun].filter(Boolean).join(' / '),
            kanaOnly: (it.reading || it.kun || it.on || '').split(/[・、,\/\s]+/)[0] || '',
            hv: it.hv || '',
            meaning: it.meaning || '',
            example: it.example || '',
            extra: '',
            tag: '1.1 Tổng ôn N3 • Kanji'
          });
        });
      }
      if (les === 'ALL' || les === 'vocab') {
        (n3?.vocab || []).forEach((it) => {
          out.push({
            id: it.id,
            jp: it.jp || '',
            reading: it.reading || '',
            kanaOnly: it.reading || '',
            hv: it.hv || '',
            meaning: it.meaning || '',
            example: it.example || '',
            extra: '',
            tag: '1.1 Tổng ôn N3 • Từ vựng'
          });
        });
      }
    } else if (src === 'junbi_vocab' && window.sec2ClassCache && window.sec2ClassCache.junbi_vocab) {
      (window.sec2ClassCache.junbi_vocab.items || []).forEach((it) => {
        out.push({
          id: it.id,
          jp: it.jp || '',
          reading: it.reading || '',
          kanaOnly: it.reading || '',
          hv: '',
          meaning: it.meaning || it.meaningJp || '',
          example: it.example || '',
          extra: it.exampleVi || '',
          tag: `2.1 Junbi Từ vựng • Bài ${it.lesson || ''}`
        });
      });
    } else if (src === 'tuJlpt' && typeof store !== 'undefined' && Array.isArray(store.tuJlpt)) {
      store.tuJlpt.forEach((it) => {
        out.push({
          id: it.id,
          jp: it.jp || '',
          reading: it.reading || '',
          kanaOnly: it.reading || '',
          hv: it.hv || '',
          meaning: it.meaning || '',
          example: it.example || '',
          extra: '',
          tag: 'Tủ JLPT Từ loại'
        });
      });
    } else if (src === 'bjt_j3' && typeof BJT_J3_VOCAB !== 'undefined') {
      (BJT_J3_VOCAB || []).forEach((it) => {
        out.push({ id: it.id, jp: it.jp || '', reading: it.reading || '', kanaOnly: it.reading || '', hv: it.hv || '', meaning: it.vi || it.meaning || '', example: it.exJp || '', extra: it.exVi || '', tag: 'BJT J3 Từ vựng' });
      });
    } else if (src === 'bjt_ext' && typeof BJT_EXT_VOCAB !== 'undefined') {
      (BJT_EXT_VOCAB || []).forEach((it) => {
        out.push({ id: it.id, jp: it.jp || '', reading: it.reading || '', kanaOnly: it.reading || '', hv: it.hv || '', meaning: it.vi || it.meaning || '', example: it.exJp || '', extra: it.exVi || '', tag: 'BJT Từ vựng Mở rộng' });
      });
    } else if (src === 'bjt_keigo' && typeof store !== 'undefined') {
      [...(store.keigo || []), ...(store.cushions || [])].forEach((it) => {
        out.push({ id: it.id, jp: it.jp || it.keigo || '', reading: it.reading || '', kanaOnly: it.reading || '', hv: '', meaning: it.vi || it.meaning || '', example: it.exJp || '', extra: '', tag: 'Kính ngữ & Đệm thoại BJT' });
      });
    } else if (src === 'due' && typeof getDueTodayItems === 'function') {
      getDueTodayItems().forEach((it) => {
        out.push({
          id: it.id,
          jp: it.jp || it.kanji || '',
          reading: it.reading || '',
          kanaOnly: it.reading || '',
          hv: it.hv || '',
          meaning: it.meaning || '',
          example: it.example || '',
          extra: '',
          tag: 'FSRS-6 • Đến hạn hôm nay'
        });
      });
    } else if (src === 'mistakes' && typeof store !== 'undefined' && store.mistakes) {
      Object.values(store.mistakes).forEach((m) => {
        const w = (typeof getMistakeSpeakText === 'function' ? getMistakeSpeakText(m) : (m.underlineWord || '')).slice(0, 12);
        if (!w || !/[\u3040-\u30ff\u4e00-\u9faf]/.test(w)) return;
        out.push({
          id: m.id || m.key,
          jp: w,
          reading: '',
          kanaOnly: '',
          hv: '',
          meaning: (m.options && m.options[m.answerIndex]) ? `${m.options[m.answerIndex]}` : (m.explanation || ''),
          example: m.fullSentence || m.contextSentence || '',
          extra: m.source || 'Sổ câu sai',
          tag: 'Sổ tay Câu Hay Sai'
        });
      });
    }
    return out.filter((x) => x.jp && /[\u3040-\u30ff\u4e00-\u9faf]/.test(x.jp));
  }

  function loadItemsForCurrentSelection(resume = true) {
    const raw = loadAllItemsForSource(state.source, state.lesson);
    const wp = getWritingProgress();
    state.allScopeItems = raw;
    state.items = state.filterMode === 'todo'
      ? raw.filter((it) => !wp.completed[it.id])
      : raw;
    if (resume) {
      state.index = findNextResumeIndex(state.items, getScopeKey());
    } else if (state.index >= state.items.length) {
      state.index = 0;
    }
  }

  function searchAllWritingPool(q) {
    const query = String(q || '').trim().toLowerCase();
    if (!query) return [];
    const pool = [
      ...loadAllItemsForSource('kanji31', 'ALL'),
      ...loadAllItemsForSource('vocab31', 'ALL'),
      ...loadAllItemsForSource('n3rev', 'ALL')
    ];
    const seen = new Set();
    const hits = [];
    for (let i = 0; i < pool.length; i++) {
      const it = pool[i];
      if (seen.has(it.id)) continue;
      const hay = `${it.jp} ${it.reading} ${it.hv} ${it.meaning}`.toLowerCase();
      if (hay.includes(query)) {
        seen.add(it.id);
        hits.push(it);
        if (hits.length >= 8) break;
      }
    }
    return hits;
  }

  // ---------- KANJIVG STROKE ORDER SVG LOADER ----------
  function charToKvgHex(ch) {
    const cp = ch.codePointAt(0);
    return cp ? cp.toString(16).padStart(5, '0') : '';
  }

  function parseKvgPaths(svgText) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgText, 'image/svg+xml');
      const pathEls = Array.from(doc.querySelectorAll('path[d]'));
      const paths = [];
      pathEls.forEach((el) => {
        const d = el.getAttribute('d');
        if (!d) return;
        const m = d.match(/^[Mm]\s*([0-9.\-]+)[,\s]+([0-9.\-]+)/);
        const start = m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : null;
        paths.push({ d, start });
      });
      return paths.length ? paths : null;
    } catch (_) {
      return null;
    }
  }

  async function fetchKvgPaths(ch) {
    const hex = charToKvgHex(ch);
    if (!hex) return null;
    if (SVG_MEM_CACHE[hex] !== undefined) return SVG_MEM_CACHE[hex];
    try {
      const cached = localStorage.getItem(SVG_LS_PREFIX + hex);
      if (cached) {
        const parsed = JSON.parse(cached);
        SVG_MEM_CACHE[hex] = parsed;
        return parsed;
      }
    } catch (_) {}

    try {
      const resp = await fetch(`${KANJIVG_CDN}${hex}.svg`, { mode: 'cors' });
      if (!resp.ok) { SVG_MEM_CACHE[hex] = null; return null; }
      const txt = await resp.text();
      const paths = parseKvgPaths(txt);
      SVG_MEM_CACHE[hex] = paths;
      if (paths) {
        try { localStorage.setItem(SVG_LS_PREFIX + hex, JSON.stringify(paths)); } catch (_) {}
      }
      return paths;
    } catch (_) {
      SVG_MEM_CACHE[hex] = null;
      return null;
    }
  }

  function getCharsForItem(item) {
    if (!item) return [];
    const clean = (s) => String(s || '').replace(/[\s・、。〜～（）()【】「」『』.,!?0-9a-zA-Z\-_\/]/g, '');
    if (state.scriptMode === 'kana') {
      const rawKana = clean(item.kanaOnly || item.reading || item.jp);
      const kanaChars = Array.from(rawKana).filter((c) => /[\u3040-\u30ffー]/.test(c));
      if (kanaChars.length) return kanaChars.slice(0, 6);
    }
    const rawJp = clean(item.jp);
    const jpChars = Array.from(rawJp).filter((c) => /[\u3040-\u30ff\u4e00-\u9fafー]/.test(c));
    return jpChars.slice(0, 5);
  }

  function isDark() {
    return document.body.classList.contains('dark-mode');
  }

  function redrawBoxCanvas(boxIdx) {
    const box = state.boxes[boxIdx];
    if (!box || !box.canvas) return;
    const canvas = box.canvas;
    const ctx = canvas.getContext('2d');
    const size = box.cssSize || 240;
    const dpr = box.dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const dark = isDark();
    const completedColor = dark ? '#F5A97F' : '#2B4218';
    const activeColor = dark ? '#FFFFFF' : '#D97706';

    const drawStroke = (pts, color) => {
      if (!pts || pts.length === 0) return;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;

      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, pts[0].w / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const midX = (p0.x + p1.x) / 2;
        const midY = (p0.y + p1.y) / 2;
        ctx.beginPath();
        ctx.lineWidth = (p0.w + p1.w) / 2;
        if (i === 1) {
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(midX, midY);
        } else {
          const prevMidX = (pts[i - 2].x + p0.x) / 2;
          const prevMidY = (pts[i - 2].y + p0.y) / 2;
          ctx.moveTo(prevMidX, prevMidY);
          ctx.quadraticCurveTo(p0.x, p0.y, midX, midY);
        }
        ctx.stroke();
      }
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      ctx.beginPath();
      ctx.lineWidth = last.w;
      ctx.moveTo((prev.x + last.x) / 2, (prev.y + last.y) / 2);
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    };

    box.strokes.forEach((s) => drawStroke(s, completedColor));
    if (box.activeStroke) drawStroke(box.activeStroke, activeColor);
  }

  function updateGuideSvgOverlay(boxIdx) {
    const box = state.boxes[boxIdx];
    if (!box || !box.guideEl) return;
    const paths = box.kvgPaths;
    const strokeIdx = box.strokes.length;
    const dark = isDark();

    if (!paths || !paths.length) {
      const showFont = state.guideLevel === 0 || state.compareOn;
      const color = state.compareOn
        ? (dark ? 'rgba(52, 211, 153, 0.48)' : 'rgba(217, 119, 6, 0.42)')
        : (dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(68, 94, 39, 0.16)');
      box.guideEl.innerHTML = showFont
        ? `<div class="w-full h-full flex items-center justify-center jp-font select-none pointer-events-none" style="font-size:${Math.round((box.cssSize || 220) * 0.72)}px;line-height:1;font-weight:500;color:${color};">${box.ch}</div>`
        : '';
      return;
    }

    const baseStrokeColor = state.compareOn
      ? (dark ? 'rgba(52, 211, 153, 0.52)' : 'rgba(217, 119, 6, 0.45)')
      : (dark ? 'rgba(255, 255, 255, 0.17)' : 'rgba(68, 94, 39, 0.17)');
    const nextStrokeHighlight = dark ? 'rgba(255, 255, 255, 0.34)' : 'rgba(68, 94, 39, 0.32)';
    const showAllPaths = state.guideLevel === 0 || state.compareOn;
    const showNextDot = state.guideLevel <= 1 && !state.compareOn && strokeIdx < paths.length;
    const nextStart = showNextDot ? paths[strokeIdx]?.start : null;

    const pathsHtml = showAllPaths
      ? paths.map((p, idx) => `<path d="${p.d}" fill="none" stroke="${idx === strokeIdx && !state.compareOn ? nextStrokeHighlight : baseStrokeColor}" stroke-width="${idx === strokeIdx && !state.compareOn ? '4.2' : '3.6'}" stroke-linecap="round" stroke-linejoin="round" />`).join('')
      : '';

    const dotHtml = nextStart
      ? `<circle cx="${nextStart.x}" cy="${nextStart.y}" r="4.6" fill="${dark ? '#FFFFFF' : '#D97706'}" opacity="0.95"><animate attributeName="r" values="3.6;5.6;3.6" dur="1.3s" repeatCount="indefinite" /></circle>`
      : '';

    box.guideEl.innerHTML = `<svg viewBox="0 0 109 109" class="w-full h-full pointer-events-none select-none">${pathsHtml}${dotHtml}</svg>`;
    if (box.countBadge) {
      box.countBadge.textContent = `${Math.min(strokeIdx, paths.length)}/${paths.length} nét`;
    }
  }

  function replayBoxStrokes(boxIdx) {
    const box = state.boxes[boxIdx];
    if (!box || !box.guideEl) return;
    if (box.replayTimer) { clearInterval(box.replayTimer); box.replayTimer = null; }
    const paths = box.kvgPaths;
    if (!paths || !paths.length) {
      if (typeof showToast === 'function') showToast('Đang tải dữ liệu nét chuẩn cho ký tự này...', 'info');
      return;
    }
    const dark = isDark();
    let step = 0;
    const renderStep = () => {
      const donePaths = paths.slice(0, step + 1).map((p, idx) => {
        const isCurrent = idx === step;
        return `<path d="${p.d}" fill="none" stroke="${isCurrent ? (dark ? '#F5A97F' : '#D97706') : (dark ? 'rgba(255,255,255,0.45)' : 'rgba(68,94,39,0.42)')}" stroke-width="${isCurrent ? '5.2' : '3.8'}" stroke-linecap="round" stroke-linejoin="round" />`;
      }).join('');
      const st = paths[step]?.start;
      const dot = st ? `<circle cx="${st.x}" cy="${st.y}" r="4.8" fill="${dark ? '#FFFFFF' : '#B45309'}" />` : '';
      box.guideEl.innerHTML = `<svg viewBox="0 0 109 109" class="w-full h-full pointer-events-none select-none">${donePaths}${dot}</svg>`;
      playTone(460 + step * 28, 0.08, 0.025);
      step++;
      if (step >= paths.length) {
        clearInterval(box.replayTimer);
        box.replayTimer = null;
        setTimeout(() => updateGuideSvgOverlay(boxIdx), 900);
      }
    };
    renderStep();
    if (paths.length > 1) {
      box.replayTimer = setInterval(renderStep, 480);
    }
  }

  function bindCanvasEvents(boxIdx) {
    const box = state.boxes[boxIdx];
    if (!box || !box.canvas) return;
    const canvas = box.canvas;

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const calcWidth = (e, prevPt, nowMs) => {
      const baseW = Math.max(7, Math.min(13, (box.cssSize || 220) * 0.048));
      if (e.pointerType === 'pen' && typeof e.pressure === 'number' && e.pressure > 0 && e.pressure !== 0.5) {
        return Math.max(3.5, Math.min(baseW * 1.45, baseW * (0.45 + e.pressure * 1.15)));
      }
      if (!prevPt) return baseW;
      const dt = Math.max(4, nowMs - (prevPt.t || nowMs));
      const dist = Math.hypot((e.clientX - prevPt.cx), (e.clientY - prevPt.cy));
      const vel = dist / dt;
      const factor = Math.max(0.58, Math.min(1.18, 1.15 - vel * 0.28));
      return prevPt.w * 0.65 + (baseW * factor) * 0.35;
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (state.penOnly && e.pointerType !== 'pen') return;
      if (e.button && e.button !== 0) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      const pos = getPos(e);
      const now = performance.now();
      const w = calcWidth(e, null, now);
      box.pointerId = e.pointerId;
      box.activeStroke = [{ x: pos.x, y: pos.y, w, t: now, cx: e.clientX, cy: e.clientY }];
      redrawBoxCanvas(boxIdx);
    }, { passive: false });

    canvas.addEventListener('pointermove', (e) => {
      if (!box.activeStroke || box.pointerId !== e.pointerId) return;
      e.preventDefault();
      const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
      const list = events && events.length ? events : [e];
      for (let i = 0; i < list.length; i++) {
        const ev = list[i];
        const pos = getPos(ev);
        const prev = box.activeStroke[box.activeStroke.length - 1];
        if (Math.hypot(pos.x - prev.x, pos.y - prev.y) < 1.5) continue;
        const now = performance.now();
        const w = calcWidth(ev, prev, now);
        box.activeStroke.push({ x: pos.x, y: pos.y, w, t: now, cx: ev.clientX, cy: ev.clientY });
      }
      redrawBoxCanvas(boxIdx);
    }, { passive: false });

    const finishStroke = (e) => {
      if (!box.activeStroke || (e && box.pointerId !== e.pointerId)) return;
      box.strokes.push(box.activeStroke);
      box.activeStroke = null;
      box.pointerId = null;
      redrawBoxCanvas(boxIdx);
      updateGuideSvgOverlay(boxIdx);
      playTone(540 + Math.min(box.strokes.length, 12) * 18, 0.07, 0.02);
    };

    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);
    // Prevent iPad Safari rubber-band scrolling & text selection loupe while writing
    canvas.addEventListener('touchstart', (e) => { if (!state.penOnly) e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchmove', (e) => { if (!state.penOnly) e.preventDefault(); }, { passive: false });
  }

  function initCanvasesForItem(item) {
    state.boxes.forEach((b) => { if (b.replayTimer) clearInterval(b.replayTimer); });
    const chars = getCharsForItem(item);
    const wrap = document.getElementById('kws-canvas-grid');
    if (!wrap) return;

    const count = chars.length || 1;
    const isNarrow = window.innerWidth < 640;
    const boxSize = count === 1
      ? (isNarrow ? 270 : 320)
      : (count === 2 ? (isNarrow ? 156 : 230) : (isNarrow ? 132 : 175));

    state.boxes = chars.map((ch) => ({
      ch,
      cssSize: boxSize,
      dpr: Math.min(window.devicePixelRatio || 1, 2),
      strokes: [],
      activeStroke: null,
      pointerId: null,
      kvgPaths: null,
      replayTimer: null,
      canvas: null,
      guideEl: null,
      countBadge: null
    }));

    const dark = isDark();
    wrap.innerHTML = state.boxes.map((b, idx) => `
      <div class="flex flex-col items-center gap-1.5">
        <div class="relative rounded-2xl overflow-hidden select-none shadow-sm ${dark ? 'bg-[#131E15] border-2 border-[#CBE3AE]/25' : 'bg-[#FFFDF7] border-2 border-[#445E27]/25'}" style="width:${b.cssSize}px;height:${b.cssSize}px;">
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <line x1="50" y1="0" x2="50" y2="100" stroke="${dark ? 'rgba(203,227,174,0.16)' : 'rgba(68,94,39,0.16)'}" stroke-width="0.6" stroke-dasharray="2.5,2.5" />
            <line x1="0" y1="50" x2="100" y2="50" stroke="${dark ? 'rgba(203,227,174,0.16)' : 'rgba(68,94,39,0.16)'}" stroke-width="0.6" stroke-dasharray="2.5,2.5" />
          </svg>
          <div id="kws-guide-${idx}" class="absolute inset-0 pointer-events-none"></div>
          <canvas id="kws-canvas-${idx}" width="${b.cssSize * b.dpr}" height="${b.cssSize * b.dpr}" style="width:${b.cssSize}px;height:${b.cssSize}px;touch-action:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:crosshair;" class="relative z-10 block"></canvas>
          <button type="button" onclick="KanjiWritingStudio.replayBox(${idx})" title="Xem hoạt ảnh thứ tự nét" class="absolute top-1.5 left-1.5 z-20 w-7 h-7 rounded-lg ${dark ? 'bg-amber-500/25 hover:bg-amber-500/40 text-amber-200 border border-amber-400/35' : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'} text-xs font-black flex items-center justify-center">▶</button>
          <span id="kws-count-${idx}" class="absolute bottom-1.5 right-2 z-20 text-[10px] font-extrabold pointer-events-none ${dark ? 'text-[#A6B89A]' : 'text-[#525E48]'}"></span>
        </div>
      </div>
    `).join('');

    state.boxes.forEach((b, idx) => {
      b.canvas = document.getElementById(`kws-canvas-${idx}`);
      b.guideEl = document.getElementById(`kws-guide-${idx}`);
      b.countBadge = document.getElementById(`kws-count-${idx}`);
      bindCanvasEvents(idx);
      updateGuideSvgOverlay(idx);
      fetchKvgPaths(b.ch).then((paths) => {
        if (state.boxes[idx] && state.boxes[idx].ch === b.ch) {
          state.boxes[idx].kvgPaths = paths;
          updateGuideSvgOverlay(idx);
        }
      });
    });
  }

  function renderSearchDropdownHtml() {
    const q = String(state.searchQuery || '').trim();
    if (!q) return '';
    const hits = searchAllWritingPool(q);
    const hasJp = /[\u3040-\u30ff\u4e00-\u9faf]/.test(q);
    return `
      <div class="mt-2 p-2 rounded-2xl ${isDark() ? 'bg-[#192618] border border-[#CBE3AE]/25' : 'bg-[#F9FAF2] border border-[#445E27]/25'} shadow-md space-y-1.5">
        ${hasJp ? `
          <button type="button" onclick="KanjiWritingStudio.practiceCustomText(${sq(q)})" class="w-full px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-extrabold text-left flex items-center justify-between gap-2">
            <span>✍️ Viết tự do ngay: <b class="jp-font text-sm">${esc(q)}</b></span>
            <span class="text-[10px] uppercase">Enter ↵</span>
          </button>
        ` : ''}
        ${hits.length ? hits.map((h) => `
          <button type="button" onclick="KanjiWritingStudio.openSearchHit(${sq(encodeURIComponent(JSON.stringify(h)))})" class="w-full px-3 py-1.5 rounded-xl bg-white hover:bg-[#EEF1DC] border border-[#445E27]/15 text-xs text-left flex items-center justify-between gap-2">
            <span class="truncate"><b class="jp-font text-sm text-[#1F261A]">${esc(h.jp)}</b> ${h.reading ? `<span class="text-[#445E27] jp-font">(${esc(h.reading)})</span>` : ''} — <span class="text-[#525E48]">${esc(h.meaning)}</span></span>
            <span class="text-[10px] font-bold text-[#445E27] shrink-0">${isWrittenDone(h.id) ? '✓ Đã viết' : 'Viết →'}</span>
          </button>
        `).join('') : (!hasJp ? `<div class="text-[11px] text-[#525E48] px-2 py-1">Không tìm thấy từ khớp "${esc(q)}". Bạn có thể gõ trực tiếp chữ Kanji/Kana (vd: 感覚, 挑戦) để luyện viết tự do!</div>` : '')}
      </div>
    `;
  }

  // ---------- RENDER STUDIO SHELL ----------
  function renderStudio() {
    const container = document.getElementById('app-viewport');
    if (!container) return;
    if (!isAdminAuthorized()) {
      if (typeof navigateTo === 'function') navigateTo('home', false);
      return;
    }

    const wp = getWritingProgress();
    const allScope = state.allScopeItems || [];
    const scopeDone = countWrittenInList(allScope);
    const scopeTotal = allScope.length;
    const scopePct = scopeTotal > 0 ? Math.min(100, Math.round((scopeDone / scopeTotal) * 100)) : 0;
    const totalWrittenAll = Object.keys(wp.completed || {}).length;

    const item = state.customItem || state.items[state.index] || null;
    const isItemDone = item && item.id ? isWrittenDone(item.id) : false;
    const lessons = getLessonsForSource(state.source);
    const theme = item ? getVisualTheme(item) : { icon: '✍️', grad: 'from-emerald-500/20 to-amber-500/20', tag: 'Phòng Luyện Viết' };
    const guideLabels = ['👁 Hiện nét mẫu', '• Chỉ chấm đầu nét', '🙈 Ẩn sạch mẫu'];

    container.innerHTML = `
      <div class="space-y-4">
        <!-- Top Control Bar + Independent Progress Bar + Search/Custom Input -->
        <div class="bento-card p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-2.5 py-1 rounded-full ${isDark() ? 'bg-purple-500/25 text-purple-200 border-purple-400/40' : 'bg-purple-500/20 text-purple-900 border-purple-400/40'} border text-[11px] font-black">✍️ LUYỆN VIẾT RIÊNG (ADMIN)</span>
              <select onchange="KanjiWritingStudio.setSource(this.value)" class="px-3 py-1.5 rounded-full bg-white border border-[#445E27]/25 text-xs font-extrabold text-[#1F261A]">
                ${getAvailableSources().map((s) => `<option value="${s.val}" ${state.source === s.val ? 'selected' : ''}>${s.label}</option>`).join('')}
              </select>
              ${lessons.length > 1 ? `
                <select onchange="KanjiWritingStudio.setLesson(this.value)" class="px-3 py-1.5 rounded-full bg-white border border-[#445E27]/25 text-xs font-extrabold text-[#1F261A]">
                  ${lessons.map((l) => `<option value="${l.val}" ${state.lesson === l.val ? 'selected' : ''}>${l.label}</option>`).join('')}
                </select>
              ` : ''}
              <button type="button" onclick="KanjiWritingStudio.toggleFilterTodo()" class="pill-btn px-2.5 py-1 text-[11px] font-extrabold ${state.filterMode === 'todo' ? 'bg-amber-500 text-[#1A2416]' : 'bg-white border border-[#445E27]/25 text-[#1F261A]'}">${state.filterMode === 'todo' ? 'Đang lọc: Chưa viết' : 'Lọc: Tất cả'}</button>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" onclick="KanjiWritingStudio.setScriptMode('kanji')" class="pill-btn px-3 py-1.5 text-xs font-extrabold ${state.scriptMode === 'kanji' ? 'forest-pill-btn' : 'bg-white border border-[#445E27]/25 text-[#1F261A]'}">漢字 Kanji</button>
              <button type="button" onclick="KanjiWritingStudio.setScriptMode('kana')" class="pill-btn px-3 py-1.5 text-xs font-extrabold ${state.scriptMode === 'kana' ? 'forest-pill-btn' : 'bg-white border border-[#445E27]/25 text-[#1F261A]'}">かな Kana</button>
              <button type="button" onclick="KanjiWritingStudio.cycleGuide()" class="pill-btn px-3 py-1.5 text-xs font-extrabold bg-white border border-[#445E27]/25 text-[#1F261A]">${guideLabels[state.guideLevel]}</button>
              <button type="button" onclick="KanjiWritingStudio.toggleCompare()" class="pill-btn px-3 py-1.5 text-xs font-extrabold ${state.compareOn ? 'bg-amber-500 text-[#1A2416]' : 'bg-white border border-[#445E27]/25 text-[#1F261A]'}">⚖️ So sánh</button>
              <button type="button" onclick="KanjiWritingStudio.togglePenOnly()" class="pill-btn px-3 py-1.5 text-xs font-extrabold ${state.penOnly ? 'bg-indigo-600 text-white' : 'bg-white border border-[#445E27]/25 text-[#1F261A]'}">✋ ${state.penOnly ? 'Chỉ Apple Pencil' : 'Mọi bút & cảm ứng'}</button>
              <button type="button" onclick="KanjiWritingStudio.toggleAutoSpeak()" class="pill-btn px-2.5 py-1.5 text-xs font-extrabold ${state.autoSpeak ? 'bg-emerald-600 text-white' : 'bg-white border border-[#445E27]/25 text-[#1F261A]'}">🔊 ${state.autoSpeak ? 'Tự đọc' : 'Tắt'}</button>
            </div>
          </div>

          <!-- Progress Bar (Independent Writing Progress) + Search / Custom Word Input -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-[#445E27]/12 items-center">
            <div class="lg:col-span-6 space-y-1.5">
              <div class="flex items-center justify-between text-xs font-extrabold text-[#1F261A]">
                <span>Tiến độ bài đang chọn: <b class="text-emerald-700">${scopeDone}/${scopeTotal} chữ (${scopePct}%)</b></span>
                <span class="text-[11px] text-[#525E48]">Tổng đã luyện viết: <b>${totalWrittenAll} chữ</b> ${scopeDone > 0 ? `<button type="button" onclick="KanjiWritingStudio.resetCurrentScope()" class="ml-1.5 text-rose-600 hover:underline font-bold">↺ Reset bài</button>` : ''}</span>
              </div>
              <div class="w-full h-2.5 rounded-full bg-slate-200/80 overflow-hidden">
                <div class="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300" style="width:${scopePct}%"></div>
              </div>
            </div>

            <div class="lg:col-span-6 relative">
              <div class="flex items-center gap-1.5">
                <input id="kws-search-input" type="text" autocomplete="one-time-code" value="${escapeHtml(state.searchQuery)}" oninput="KanjiWritingStudio.onSearchInput(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault(); KanjiWritingStudio.practiceCustomText(this.value);}" placeholder="Tìm chữ muốn luyện hoặc gõ trực tiếp Kanji/Kana (vd: 感覚, 挑戦)..." class="flex-1 px-3.5 py-2 rounded-full bg-white border border-[#445E27]/25 text-xs font-semibold text-[#1F261A] focus:outline-none focus:border-[#445E27]" />
                ${state.searchQuery ? `<button type="button" onclick="KanjiWritingStudio.clearSearch()" class="px-2.5 py-2 rounded-full bg-white border border-[#445E27]/20 text-xs font-extrabold text-[#525E48]">✕</button>` : ''}
                <button type="button" onclick="KanjiWritingStudio.practiceCustomText(document.getElementById('kws-search-input')?.value || '')" class="pill-btn px-3.5 py-2 text-xs font-extrabold forest-pill-btn shrink-0">✍️ Viết chữ này</button>
              </div>
              <div id="kws-search-results">${renderSearchDropdownHtml()}</div>
            </div>
          </div>
        </div>

        ${state.customItem ? `
          <div class="p-3 rounded-2xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2 text-xs">
            <span class="font-extrabold text-amber-950">✍️ Đang luyện viết chữ bạn tự chọn: <b class="jp-font text-sm">${escapeHtml(state.customItem.jp)}</b></span>
            <button type="button" onclick="KanjiWritingStudio.exitCustomItem()" class="pill-btn px-3 py-1 text-xs font-extrabold bg-white border border-amber-400 text-amber-950">← Quay lại danh sách bài đang học</button>
          </div>
        ` : ''}

        ${!item ? `
          <div class="bento-card p-10 text-center space-y-3">
            <div class="text-4xl">🏆</div>
            <div class="text-base font-extrabold text-emerald-800">${scopeTotal > 0 ? `Bạn đã viết xong 100% (${scopeDone}/${scopeTotal} chữ) của bộ này!` : 'Không có mục nào trong bộ lọc này'}</div>
            ${scopeTotal > 0 ? `<div class="flex justify-center gap-2"><button type="button" onclick="KanjiWritingStudio.toggleFilterTodo()" class="pill-btn px-4 py-2 text-xs font-extrabold forest-pill-btn">Xem lại tất cả chữ</button><button type="button" onclick="KanjiWritingStudio.resetCurrentScope()" class="pill-btn px-4 py-2 text-xs font-extrabold bg-white border border-[#445E27]/25">↺ Luyện lại từ đầu</button></div>` : ''}
          </div>
        ` : `
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <!-- LEFT: Visual Mnemonic Card -->
            <div class="lg:col-span-5 bento-card p-5 flex flex-col justify-between gap-4">
              <div class="space-y-3.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2.5 py-0.5 rounded-full pill-tag-sage text-[10px] font-extrabold">${escapeHtml(item.tag)}</span>
                    ${!state.customItem ? `<span class="text-[11px] font-extrabold text-[#525E48]">Chữ ${state.index + 1}/${state.items.length}</span>` : ''}
                    ${isItemDone ? `<span class="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold">✓ Đã luyện viết</span>` : ''}
                  </div>
                  <button type="button" onclick="KanjiWritingStudio.speakCurrent()" class="tts-btn px-3 py-1.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-black text-[#1F261A]">🔊 Nghe từ</button>
                </div>

                <div class="relative rounded-2xl p-5 bg-gradient-to-br ${theme.grad} border border-[#445E27]/15 overflow-hidden text-center space-y-1.5">
                  <div class="text-4xl sm:text-5xl leading-none select-none">${theme.icon}</div>
                  <div class="text-[10px] font-extrabold uppercase tracking-wider text-[#525E48]">${theme.tag}</div>
                  <div class="text-3xl sm:text-4xl font-black jp-font text-[#1F261A] pt-1">${escapeHtml(item.jp)}</div>
                  ${item.reading ? `<div class="text-sm sm:text-base font-bold jp-font text-[#445E27]">${escapeHtml(item.reading)}</div>` : ''}
                  ${item.hv ? `<div class="inline-block px-3 py-0.5 rounded-full bg-amber-400/25 text-amber-950 text-xs font-black tracking-wide">${escapeHtml(item.hv)}</div>` : ''}
                </div>

                <div class="p-3.5 rounded-2xl bg-[#EEF1DC]/70 border border-[#445E27]/15 space-y-1">
                  <div class="text-[10px] font-extrabold uppercase text-[#525E48]">Nghĩa tiếng Việt</div>
                  <div class="text-sm sm:text-base font-extrabold text-[#1F261A] leading-snug">${escapeHtml(item.meaning || 'Chữ tự nhập luyện viết')}</div>
                </div>

                ${item.example ? `
                  <div class="p-3.5 rounded-2xl bg-[#EEF1DC]/45 border border-[#445E27]/12 space-y-1.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[10px] font-extrabold uppercase text-[#525E48]">Câu ví dụ / Từ ghép</span>
                      <button type="button" onclick="if(typeof speakJapanese==='function') speakJapanese(${jsSingleQuote(item.example)})" class="text-[11px] font-extrabold text-[#445E27] hover:underline">🔊 Nghe ví dụ</button>
                    </div>
                    <div class="text-xs sm:text-sm font-semibold jp-font text-[#1F261A] leading-relaxed">${escapeHtml(item.example)}</div>
                  </div>
                ` : ''}

                ${item.extra ? `<div class="text-[11px] text-[#525E48] leading-relaxed">${escapeHtml(item.extra)}</div>` : ''}
              </div>

              ${!state.customItem ? `
                <div class="flex items-center justify-between gap-2 pt-3 border-t border-[#445E27]/15">
                  <button type="button" onclick="KanjiWritingStudio.prev()" class="pill-btn px-4 py-2 text-xs font-extrabold bg-white hover:bg-[#EEF1DC] border border-[#445E27]/25 text-[#1F261A]">← Chữ trước</button>
                  <button type="button" onclick="KanjiWritingStudio.shuffle()" class="pill-btn px-3 py-2 text-xs font-bold bg-white hover:bg-[#EEF1DC] border border-[#445E27]/20 text-[#525E48]">🔀 Trộn</button>
                  <button type="button" onclick="KanjiWritingStudio.next()" class="pill-btn px-4 py-2 text-xs font-extrabold bg-white hover:bg-[#EEF1DC] border border-[#445E27]/25 text-[#1F261A]">Bỏ qua →</button>
                </div>
              ` : ''}
            </div>

            <!-- RIGHT: iPad Writing Canvas Grid + Isolated Writing Completion Bar -->
            <div class="lg:col-span-7 bento-card p-5 flex flex-col justify-between gap-4">
              <div class="space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="text-xs font-extrabold text-[#525E48]">
                    Viết trực tiếp vào ô bên dưới (tách biệt hoàn toàn với tiến độ SRS chung):
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button type="button" onclick="KanjiWritingStudio.replayAll()" class="pill-btn px-3 py-1.5 text-xs font-extrabold bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300">▶ Xem mẫu nét</button>
                    <button type="button" onclick="KanjiWritingStudio.undoLast()" class="pill-btn px-3 py-1.5 text-xs font-extrabold bg-white hover:bg-[#EEF1DC] border border-[#445E27]/25 text-[#1F261A]">↩ Hoàn tác</button>
                    <button type="button" onclick="KanjiWritingStudio.clearAll()" class="pill-btn px-3 py-1.5 text-xs font-extrabold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200">🧹 Xóa hết</button>
                  </div>
                </div>

                <div id="kws-canvas-grid" class="flex flex-wrap items-center justify-center gap-3.5 py-3 min-h-[260px]"></div>
              </div>

              <!-- Isolated Writing Completion Controls -->
              <div class="pt-3 border-t border-[#445E27]/15 flex flex-wrap items-center justify-between gap-2.5">
                <button type="button" onclick="KanjiWritingStudio.clearAll(); KanjiWritingStudio.replayAll();" class="pill-btn px-4 py-2.5 text-xs font-extrabold bg-white hover:bg-[#EEF1DC] border border-[#445E27]/25 text-[#1F261A]">
                  ↻ Chưa nhớ — Viết lại chữ này
                </button>
                <button type="button" onclick="KanjiWritingStudio.markDoneAndNext()" class="pill-btn flex-1 sm:flex-none px-6 py-2.5 text-xs sm:text-sm font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm">
                  ${state.customItem ? '✓ Đánh dấu đã luyện chữ này' : '✓ Hoàn thành & Sang chữ tiếp theo →'}
                </button>
              </div>
            </div>
          </div>
        `}
      </div>
    `;

    if (item) {
      initCanvasesForItem(item);
      if (state.autoSpeak) {
        setTimeout(() => speakCurrent(), 180);
      }
    }
  }

  function speakCurrent() {
    const item = state.customItem || state.items[state.index];
    if (item && typeof speakJapanese === 'function') {
      speakJapanese(item.jp);
    }
  }

  window.KanjiWritingStudio = {
    getStatsSummary() {
      const wp = getWritingProgress();
      const doneCount = Object.keys(wp.completed || {}).length;
      const kanjiTotal = (typeof store !== 'undefined' && store.kanji31)
        ? Object.values(store.kanji31).reduce((s, a) => s + (a ? a.length : 0), 0)
        : 558;
      return { doneCount, kanjiTotal, lastSource: wp.lastSource || 'kanji31', lastLesson: wp.lastLesson || '1' };
    },
    mount() {
      if (!isAdminAuthorized()) {
        if (typeof showToast === 'function') showToast('Tính năng này hiện chỉ mở riêng cho tài khoản Gmail Admin.', 'info');
        if (typeof navigateTo === 'function') navigateTo('home', false);
        return;
      }
      const wp = getWritingProgress();
      const avail = getAvailableSources();
      const defaultSrc = avail[0] ? avail[0].val : 'kanji31';
      state.source = avail.some((s) => s.val === wp.lastSource) ? wp.lastSource : defaultSrc;
      state.lesson = wp.lastLesson || ((state.source === 'kanji31' || state.source === 'vocab31') ? '1' : 'ALL');
      state.customItem = null;
      loadItemsForCurrentSelection(true);
      renderStudio();
    },
    unmount() {
      state.boxes.forEach((b) => { if (b.replayTimer) clearInterval(b.replayTimer); });
    },
    setSource(src) {
      state.source = src;
      state.lesson = (src === 'kanji31' || src === 'vocab31') ? '1' : 'ALL';
      state.customItem = null;
      const wp = getWritingProgress();
      wp.lastSource = state.source;
      wp.lastLesson = state.lesson;
      saveWritingProgress(wp);
      if (src === 'junbi_vocab' && !(window.sec2ClassCache && window.sec2ClassCache.junbi_vocab) && typeof ensureSec2ClassData === 'function') {
        ensureSec2ClassData('junbi_vocab').then(() => { loadItemsForCurrentSelection(true); renderStudio(); }).catch(() => {});
      }
      loadItemsForCurrentSelection(true);
      renderStudio();
    },
    setLesson(les) {
      state.lesson = les;
      state.customItem = null;
      const wp = getWritingProgress();
      wp.lastSource = state.source;
      wp.lastLesson = state.lesson;
      saveWritingProgress(wp);
      loadItemsForCurrentSelection(true);
      renderStudio();
    },
    toggleFilterTodo() {
      state.filterMode = state.filterMode === 'todo' ? 'all' : 'todo';
      state.customItem = null;
      loadItemsForCurrentSelection(true);
      renderStudio();
    },
    resetCurrentScope() {
      const all = state.allScopeItems || [];
      if (!all.length) return;
      const wp = getWritingProgress();
      all.forEach((it) => { if (it && it.id) delete wp.completed[it.id]; });
      wp.cursors[getScopeKey()] = 0;
      saveWritingProgress(wp);
      state.filterMode = 'all';
      state.customItem = null;
      loadItemsForCurrentSelection(true);
      renderStudio();
      if (typeof showToast === 'function') showToast('↺ Đã đặt lại tiến độ luyện viết cho bài này.', 'info');
    },
    onSearchInput(val) {
      state.searchQuery = val;
      const box = document.getElementById('kws-search-results');
      if (box) box.innerHTML = renderSearchDropdownHtml();
    },
    clearSearch() {
      state.searchQuery = '';
      renderStudio();
    },
    openSearchHit(encoded) {
      try {
        const hit = JSON.parse(decodeURIComponent(encoded));
        state.customItem = hit;
        state.searchQuery = '';
        renderStudio();
      } catch (_) {}
    },
    practiceCustomText(raw) {
      const txt = String(raw || '').trim();
      if (!txt) return;
      const hits = searchAllWritingPool(txt);
      const exact = hits.find((h) => h.jp === txt);
      if (exact) {
        state.customItem = exact;
      } else if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(txt)) {
        state.customItem = {
          id: 'custom_' + txt,
          jp: txt,
          reading: '',
          kanaOnly: '',
          hv: '',
          meaning: 'Chữ bạn tự nhập để luyện viết',
          example: '',
          extra: '',
          tag: 'Luyện viết tự do'
        };
      } else if (hits.length) {
        state.customItem = hits[0];
      } else {
        if (typeof showToast === 'function') showToast('Hãy nhập chữ Kanji/Kana (vd: 感覚, 挑戦) hoặc từ có trong kho N2.', 'info');
        return;
      }
      state.searchQuery = '';
      renderStudio();
    },
    exitCustomItem() {
      state.customItem = null;
      renderStudio();
    },
    setScriptMode(mode) {
      state.scriptMode = mode === 'kana' ? 'kana' : 'kanji';
      renderStudio();
    },
    cycleGuide() {
      state.guideLevel = (state.guideLevel + 1) % 3;
      state.compareOn = false;
      renderStudio();
    },
    toggleCompare() {
      state.compareOn = !state.compareOn;
      state.boxes.forEach((_, idx) => updateGuideSvgOverlay(idx));
      renderStudio();
    },
    togglePenOnly() {
      state.penOnly = !state.penOnly;
      renderStudio();
    },
    toggleAutoSpeak() {
      state.autoSpeak = !state.autoSpeak;
      renderStudio();
    },
    replayBox(idx) {
      replayBoxStrokes(idx);
    },
    replayAll() {
      state.boxes.forEach((_, idx) => {
        setTimeout(() => replayBoxStrokes(idx), idx * 450);
      });
    },
    undoLast() {
      for (let i = state.boxes.length - 1; i >= 0; i--) {
        if (state.boxes[i].strokes.length > 0) {
          state.boxes[i].strokes.pop();
          redrawBoxCanvas(i);
          updateGuideSvgOverlay(i);
          return;
        }
      }
    },
    clearAll() {
      state.boxes.forEach((b, idx) => {
        b.strokes = [];
        b.activeStroke = null;
        redrawBoxCanvas(idx);
        updateGuideSvgOverlay(idx);
      });
    },
    speakCurrent,
    prev() {
      if (!state.items.length) return;
      state.index = (state.index - 1 + state.items.length) % state.items.length;
      const wp = getWritingProgress();
      wp.cursors[getScopeKey()] = state.index;
      saveWritingProgress(wp);
      renderStudio();
    },
    next() {
      if (!state.items.length) return;
      state.index = (state.index + 1) % state.items.length;
      const wp = getWritingProgress();
      wp.cursors[getScopeKey()] = state.index;
      saveWritingProgress(wp);
      renderStudio();
    },
    shuffle() {
      state.items.sort(() => Math.random() - 0.5);
      state.index = 0;
      renderStudio();
    },
    markDoneAndNext() {
      const item = state.customItem || state.items[state.index];
      const wp = getWritingProgress();
      if (item && item.id) {
        const prev = wp.completed[item.id] || { count: 0 };
        wp.completed[item.id] = {
          count: (prev.count || 0) + 1,
          jp: item.jp,
          source: state.source,
          lastAt: new Date().toISOString()
        };
        wp.totalSessions = (wp.totalSessions || 0) + 1;
      }
      playTone(680, 0.13, 0.035);
      if (state.customItem) {
        saveWritingProgress(wp);
        if (typeof showToast === 'function') showToast(`✓ Đã ghi nhận luyện viết "${item.jp}"!`, 'success');
        renderStudio();
        return;
      }
      if (state.items.length > 0) {
        if (state.filterMode === 'todo') {
          saveWritingProgress(wp);
          loadItemsForCurrentSelection(true);
          renderStudio();
          return;
        }
        // Advance to next uncompleted item (or next item sequentially)
        let nextIdx = (state.index + 1) % state.items.length;
        for (let off = 1; off <= state.items.length; off++) {
          const cand = (state.index + off) % state.items.length;
          if (!wp.completed[state.items[cand]?.id]) { nextIdx = cand; break; }
        }
        state.index = nextIdx;
        wp.cursors[getScopeKey()] = nextIdx;
        saveWritingProgress(wp);
        renderStudio();
      }
    }
  };
})();
