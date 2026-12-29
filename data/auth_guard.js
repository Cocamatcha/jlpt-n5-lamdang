/* ============================================================================
 * JLPT N2 LÂM ĐẶNG — AUTH GUARD, LEGACY LINKING, 10-MIN TRIAL & 4-LAYER PROTECTION
 * Phase A + B Module (Standby until SUPABASE_URL & SUPABASE_ANON_KEY are configured)
 * ============================================================================ */
(function () {
  if (window.LamDangAuthGuard) return;

  // 1. CẤU HÌNH SUPABASE (Điền 2 thông số này từ Supabase Dashboard -> Project Settings -> API)
  const CONFIG = {
    COURSE_ID: 'N5',
    SUPABASE_URL: 'https://cegggiwhkumtoriqkkzu.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_PYvYKoh2I2pkgQQ9OAvCFg_8vTk0lH7',
    TRIAL_MINUTES: 10,
    ENABLE_COPY_GUARD: true,
    ENABLE_WATERMARK: true
  };

  const DEVICE_KEY = 'lamdang_device_uid_v1';
  const TRIAL_START_KEY = 'lamdang_trial_start_v1';
  const LEGACY_LINKED_KEY = 'lamdang_legacy_linked_v1';

  const state = {
    enabled: Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY),
    ready: false,
    sb: null,
    user: null,
    profile: null,
    trialTimer: null,
    trialExpired: false,
    cloudSaveTimer: null
  };

  function getDeviceId() {
    try {
      let id = localStorage.getItem(DEVICE_KEY);
      if (!id) {
        id = 'dev_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    } catch (_) {
      return 'dev_ephemeral';
    }
  }

  function getDeviceLabel() {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad/i.test(ua)) return 'iOS';
    if (/Android/i.test(ua)) return 'Android';
    if (/Macintosh/i.test(ua)) return 'macOS';
    if (/Windows/i.test(ua)) return 'Windows';
    return 'Web';
  }

  function isAdmin() {
    return Boolean(state.enabled && state.user && state.profile && state.profile.role === 'admin' && !state.profile.is_banned);
  }

  // VIP từ 6 tháng trở lên (6T / 1 năm / Trọn đời) hoặc Admin: tự động bỏ qua mật khẩu chế độ đối kháng
  function canBypassBattlePass() {
    if (!state.enabled || !state.user || !state.profile || state.profile.is_banned) return false;
    const p = state.profile;
    if (p.role === 'admin') return true;
    if (p.role === 'vip') {
      if (!p.vip_until) return true; // VIP Trọn đời
      const remainingDays = (new Date(p.vip_until).getTime() - Date.now()) / 86400000;
      return remainingDays >= 120; // VIP 6 tháng (180 ngày) / 1 năm (365 ngày)
    }
    return false;
  }

  function isVipOrAdmin() {
    if (!state.enabled) return true; // Standby mode: không khóa lớp đang học
    const p = state.profile;
    if (!p || p.is_banned) return false;
    if (p.role === 'admin') return true;
    if (p.role === 'vip') {
      const levels = Array.isArray(p.allowed_levels) ? p.allowed_levels : [];
      const notExpired = !p.vip_until || new Date(p.vip_until).getTime() > Date.now();
      return notExpired && levels.includes(CONFIG.COURSE_ID);
    }
    return false;
  }

  // ---------- 2. 4-LAYER FRONTEND PROTECTION (WATERMARK + ANTI-COPY/PRINT) ----------
  function injectProtectionStyles() {
    if (document.getElementById('lamdang-guard-styles')) return;
    const st = document.createElement('style');
    st.id = 'lamdang-guard-styles';
    st.textContent = `
      .ld-copy-protected #app-viewport {
        -webkit-user-select: none;
        user-select: none;
      }
      .ld-copy-protected #app-viewport input,
      .ld-copy-protected #app-viewport textarea,
      .ld-copy-protected #app-viewport [data-allow-copy="1"] {
        -webkit-user-select: text;
        user-select: text;
      }
      @media print {
        body.ld-copy-protected { display: none !important; }
      }
      #ld-watermark-overlay {
        position: fixed;
        inset: 0;
        z-index: 35;
        pointer-events: none;
        overflow: hidden;
        opacity: 0.06;
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        grid-template-rows: repeat(4, 1fr);
        align-items: center;
        justify-items: center;
      }
      #ld-watermark-overlay span {
        transform: rotate(-28deg);
        font-size: 13px;
        font-weight: 800;
        color: currentColor;
        white-space: nowrap;
        letter-spacing: 0.04em;
      }
      .ld-modal-card { background: #F9FAF2; color: #1F261A; border: 1.5px solid rgba(68,94,39,0.28); }
      .ld-modal-box { background: #EEF1DC; border: 1px solid rgba(68,94,39,0.20); }
      .ld-modal-row { background: #FFFFFF; border: 1px solid rgba(68,94,39,0.18); }
      .ld-modal-muted { color: #525E48; }
      .ld-google-btn { background: #FFFFFF; color: #1F261A; border: 1.5px solid rgba(68,94,39,0.28); }
      .ld-google-btn:hover { background: #EEF1DC; }
      body.dark-mode .ld-modal-card { background: #162114; color: #EFF4E8; border: 1.5px solid rgba(203,227,174,0.22); }
      body.dark-mode .ld-modal-box { background: #1E2C1B; border: 1px solid rgba(203,227,174,0.16); }
      body.dark-mode .ld-modal-row { background: #1B2818; border: 1px solid rgba(203,227,174,0.16); }
      body.dark-mode .ld-modal-muted { color: #B4C4A4; }
      body.dark-mode .ld-google-btn { background: #233320; color: #F9FAF2; border: 1.5px solid rgba(229,184,75,0.45); }
      body.dark-mode .ld-google-btn:hover { background: #2C4028; }
      .ld-gold-btn { background: #E5B84B !important; color: #1A2416 !important; border: none !important; }
      .ld-gold-btn:hover { background: #F0C75E !important; color: #1A2416 !important; }
    `;
    document.head.appendChild(st);
  }

  function applyCopyGuard() {
    if (!CONFIG.ENABLE_COPY_GUARD) return;
    if (state.profile && state.profile.role === 'admin') {
      document.body.classList.remove('ld-copy-protected');
      return;
    }
    document.body.classList.add('ld-copy-protected');
    if (window._ldCopyGuardBound) return;
    window._ldCopyGuardBound = true;

    document.addEventListener('copy', (e) => {
      if (!document.body.classList.contains('ld-copy-protected')) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || (t.closest && t.closest('#quick-memo-drawer, [data-allow-copy="1"]')))) return;
      e.preventDefault();
      if (typeof showToast === 'function') showToast('🔒 Tài liệu học tập được bảo vệ bản quyền — không hỗ trợ sao chép.', 'info');
    });

    document.addEventListener('contextmenu', (e) => {
      if (!document.body.classList.contains('ld-copy-protected')) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || (t.closest && t.closest('#quick-memo-drawer')))) return;
      if (t && t.closest && t.closest('#app-viewport')) e.preventDefault();
    });

    document.addEventListener('keydown', (e) => {
      if (!document.body.classList.contains('ld-copy-protected')) return;
      const key = String(e.key || '').toLowerCase();
      if ((e.metaKey || e.ctrlKey) && (key === 's' || key === 'p' || key === 'u')) {
        e.preventDefault();
      }
    });
  }

  function renderDynamicWatermark() {
    const old = document.getElementById('ld-watermark-overlay');
    if (old) old.remove();
    if (!CONFIG.ENABLE_WATERMARK || !state.enabled) return;
    if (state.profile && state.profile.role === 'admin') return;

    const label = state.user?.email
      ? `${state.user.email} • ${String(state.user.id || '').slice(0, 6)} • ${new Date().toISOString().slice(0, 10)}`
      : `JLPT N2 LÂM ĐẶNG • TRIAL • ${getDeviceId().slice(0, 10)}`;

    const el = document.createElement('div');
    el.id = 'ld-watermark-overlay';
    el.setAttribute('aria-hidden', 'true');
    let html = '';
    for (let i = 0; i < 12; i++) html += `<span>${label}</span>`;
    el.innerHTML = html;
    document.body.appendChild(el);
  }

  // ---------- 3. 10-MINUTE FREE TRIAL TIMER ----------
  function startTrialCountdown() {
    if (!state.enabled || state.user) {
      const badge = document.getElementById('ld-trial-pill');
      if (badge) badge.remove();
      if (state.trialTimer) clearInterval(state.trialTimer);
      return;
    }
    let startedAt = 0;
    try {
      startedAt = Number(localStorage.getItem(TRIAL_START_KEY) || 0);
      if (!startedAt) {
        startedAt = Date.now();
        localStorage.setItem(TRIAL_START_KEY, String(startedAt));
      }
    } catch (_) {
      startedAt = Date.now();
    }

    const limitMs = CONFIG.TRIAL_MINUTES * 60 * 1000;
    let pill = document.getElementById('ld-trial-pill');
    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'ld-trial-pill';
      pill.type = 'button';
      pill.onclick = () => openAuthModal('trial');
      pill.className = 'fixed bottom-20 lg:bottom-5 left-4 z-[60] px-3.5 py-2 rounded-full bg-[#172318] text-amber-300 border border-amber-400/45 shadow-lg text-xs font-extrabold flex items-center gap-2 hover:scale-105 transition';
      document.body.appendChild(pill);
    }

    const tick = () => {
      const leftMs = Math.max(0, limitMs - (Date.now() - startedAt));
      const mm = String(Math.floor(leftMs / 60000)).padStart(2, '0');
      const ss = String(Math.floor((leftMs % 60000) / 1000)).padStart(2, '0');
      pill.innerHTML = leftMs > 0
        ? `<span>⏱ Dùng thử: <b>${mm}:${ss}</b></span><span class="px-2 py-0.5 rounded-full bg-amber-400 text-[#1A2416] text-[10px] font-black">Đăng nhập Gmail</span>`
        : `<span>🔒 Hết 10p dùng thử</span><span class="px-2 py-0.5 rounded-full bg-amber-400 text-[#1A2416] text-[10px] font-black">Mở khóa ngay</span>`;
      if (leftMs <= 0 && !state.trialExpired) {
        state.trialExpired = true;
        openAuthModal('expired');
      }
    };
    tick();
    if (state.trialTimer) clearInterval(state.trialTimer);
    state.trialTimer = setInterval(tick, 1000);
  }

  // ---------- 4. LEGACY ACCOUNT LINKING (GIỮ NGUYÊN 100% DỮ LIỆU HỌC VIÊN CŨ) ----------
  function extractLocalProgressSnapshot() {
    if (typeof store === 'undefined') return {};
    return {
      srs: store.srs || {},
      mistakes: store.mistakes || {},
      bookmarks: store.bookmarks || {},
      notes: store.notes || {},
      studyLog: store.studyLog || {},
      quizStats: store.quizStats || {},
      skillStats: store.skillStats || {},
      dailyProgress: store.dailyProgress || {},
      writingProgress: store.writingProgress || (() => { try { return JSON.parse(localStorage.getItem('lamdang_writing_progress_v1') || 'null'); } catch (_) { return null; } })(),
      shinobiStats: store.shinobiStats || null,
      quickMemo: (() => { try { return JSON.parse(localStorage.getItem('lamdang_quick_memo_v1') || '[]'); } catch (_) { return []; } })()
    };
  }

  function mergeCloudProgressIntoLocal(cloud) {
    if (!cloud || typeof cloud !== 'object' || typeof store === 'undefined') return;
    if (cloud.srs && typeof cloud.srs === 'object') {
      const mergedSrs = { ...(store.srs || {}) };
      Object.entries(cloud.srs).forEach(([k, cRec]) => {
        const lRec = mergedSrs[k];
        if (!lRec) {
          mergedSrs[k] = cRec;
        } else {
          const cDate = String(cRec?.lastReviewed || '');
          const lDate = String(lRec?.lastReviewed || '');
          if (cDate > lDate || (cDate === lDate && (cRec?.reps || 0) > (lRec?.reps || 0))) {
            mergedSrs[k] = cRec;
          }
        }
      });
      store.srs = mergedSrs;
    }
    if (cloud.mistakes) store.mistakes = { ...(store.mistakes || {}), ...cloud.mistakes };
    if (cloud.bookmarks) store.bookmarks = { ...(store.bookmarks || {}), ...cloud.bookmarks };
    if (cloud.notes) store.notes = { ...(store.notes || {}), ...cloud.notes };
    if (cloud.studyLog && typeof cloud.studyLog === 'object') {
      const mergedDays = { ...(store.studyLog?.days || {}) };
      Object.entries(cloud.studyLog.days || {}).forEach(([dayKey, cDay]) => {
        const lDay = mergedDays[dayKey] || { answered: 0, correct: 0 };
        mergedDays[dayKey] = {
          answered: Math.max(Number(lDay.answered) || 0, Number(cDay?.answered) || 0),
          correct: Math.max(Number(lDay.correct) || 0, Number(cDay?.correct) || 0)
        };
      });
      store.studyLog = {
        ...(store.studyLog || {}),
        ...cloud.studyLog,
        days: mergedDays,
        streak: Math.max(Number(store.studyLog?.streak) || 0, Number(cloud.studyLog.streak) || 0),
        bestStreak: Math.max(Number(store.studyLog?.bestStreak) || 0, Number(cloud.studyLog.bestStreak) || 0)
      };
    }
    if (cloud.quizStats && typeof cloud.quizStats === 'object') {
      const lq = store.quizStats || {};
      const cq = cloud.quizStats || {};
      const today = typeof getTodayStr === 'function' ? getTodayStr() : new Date().toISOString().slice(0, 10);
      const lTodayAns = lq.todayDate === today ? (Number(lq.todayAnswered) || 0) : 0;
      const cTodayAns = cq.todayDate === today ? (Number(cq.todayAnswered) || 0) : 0;
      const lTodayCor = lq.todayDate === today ? (Number(lq.todayCorrect) || 0) : 0;
      const cTodayCor = cq.todayDate === today ? (Number(cq.todayCorrect) || 0) : 0;
      store.quizStats = {
        ...cq,
        ...lq,
        totalAnswered: Math.max(Number(lq.totalAnswered) || 0, Number(cq.totalAnswered) || 0),
        totalCorrect: Math.max(Number(lq.totalCorrect) || 0, Number(cq.totalCorrect) || 0),
        todayDate: today,
        todayAnswered: Math.max(lTodayAns, cTodayAns),
        todayCorrect: Math.max(lTodayCor, cTodayCor),
        recentLogs: Array.isArray(lq.recentLogs) && lq.recentLogs.length ? lq.recentLogs : (Array.isArray(cq.recentLogs) ? cq.recentLogs : [])
      };
    }
    if (cloud.skillStats) store.skillStats = { ...(store.skillStats || {}), ...cloud.skillStats };
    if (cloud.dailyProgress) store.dailyProgress = { ...(store.dailyProgress || {}), ...cloud.dailyProgress };
    if (cloud.writingProgress && typeof cloud.writingProgress === 'object') {
      const lwp = store.writingProgress || (() => { try { return JSON.parse(localStorage.getItem('lamdang_writing_progress_v1') || '{}'); } catch (_) { return {}; } })();
      const mergedWp = {
        ...lwp,
        ...cloud.writingProgress,
        completed: { ...(lwp.completed || {}), ...(cloud.writingProgress.completed || {}) },
        cursors: { ...(lwp.cursors || {}), ...(cloud.writingProgress.cursors || {}) }
      };
      store.writingProgress = mergedWp;
      try { localStorage.setItem('lamdang_writing_progress_v1', JSON.stringify(mergedWp)); } catch (_) {}
    }
    if (cloud.shinobiStats && (!store.shinobiStats || (cloud.shinobiStats.points || 0) >= (store.shinobiStats.points || 0))) {
      store.shinobiStats = cloud.shinobiStats;
    }
    if (typeof saveStore === 'function') saveStore();
    if (typeof refreshSrsSidebarWidget === 'function') refreshSrsSidebarWidget();
  }

  async function syncProgressWithSupabase(forceLegacyLink) {
    if (!state.sb || !state.user) return;
    const uid = state.user.id;
    const { data: existing } = await state.sb
      .from('user_progress')
      .select('progress_json')
      .eq('user_id', uid)
      .eq('course_id', CONFIG.COURSE_ID)
      .maybeSingle();

    if (existing && existing.progress_json) {
      mergeCloudProgressIntoLocal(existing.progress_json);
    }

    const mergedSnap = extractLocalProgressSnapshot();
    await state.sb.from('user_progress').upsert({
      user_id: uid,
      course_id: CONFIG.COURSE_ID,
      progress_json: mergedSnap,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id,course_id' });

    const legacyName = (typeof getMemberName === 'function' && getMemberName()) ? getMemberName() : '';
    if (legacyName && !state.profile?.legacy_name) {
      await claimUniqueMemberName(legacyName, true);
    }
    try { localStorage.setItem(LEGACY_LINKED_KEY, uid); } catch (_) {}
  }

  async function claimUniqueMemberName(rawName, silent = false) {
    const clean = String(rawName || '').trim();
    if (!clean) return { ok: false, reason: 'empty' };
    const cleanLower = clean.toLowerCase();

    if (state.sb && state.user) {
      if (state.profile?.legacy_name && String(state.profile.legacy_name).trim().toLowerCase() === cleanLower) {
        return { ok: true, legacy_name: clean };
      }
      try {
        const { data, error } = await state.sb.rpc('claim_unique_legacy_name', { p_name: clean });
        if (!error && data) {
          if (data.ok) {
            if (state.profile) state.profile.legacy_name = clean;
            return { ok: true, legacy_name: clean };
          }
          if (data.reason === 'duplicate') {
            if (!silent && typeof showToast === 'function') {
              showToast(`⛔ Tên "${clean}" đã được tài khoản Gmail khác sử dụng! Vui lòng đặt tên khác.`, 'error');
            }
            return { ok: false, reason: 'duplicate' };
          }
        }
      } catch (_) {}
    }

    const knownMembers = [];
    try {
      if (typeof getCachedHomeLeaderboard === 'function') {
        (getCachedHomeLeaderboard() || []).forEach((m) => { if (m && m.name) knownMembers.push(String(m.name).trim().toLowerCase()); });
      }
    } catch (_) {}
    const currentOwned = String(state.profile?.legacy_name || '').trim().toLowerCase();
    const isAdminOwn = isAdmin() && cleanLower === 'lâm đặng';
    if (!isAdminOwn && currentOwned !== cleanLower && knownMembers.includes(cleanLower)) {
      if (!silent && typeof showToast === 'function') {
        showToast(`⛔ Tên "${clean}" đã có học viên khác đăng ký trên hệ thống! Vui lòng chọn tên khác.`, 'error');
      }
      return { ok: false, reason: 'duplicate' };
    }

    if (state.sb && state.user) {
      const { error: updErr } = await state.sb
        .from('profiles')
        .update({ legacy_name: clean, updated_at: new Date().toISOString() })
        .eq('id', state.user.id);
      if (updErr) {
        if (/duplicate|unique/i.test(updErr.message || '')) {
          if (!silent && typeof showToast === 'function') {
            showToast(`⛔ Tên "${clean}" đã được tài khoản Gmail khác đăng ký!`, 'error');
          }
          return { ok: false, reason: 'duplicate' };
        }
      } else if (state.profile) {
        state.profile.legacy_name = clean;
      }
    }
    return { ok: true, legacy_name: clean };
  }

  // ---------- 5. AUTH & LEGACY LINKING MODAL UI ----------
  function openAuthModal(mode) {
    let modal = document.getElementById('ld-auth-modal');
    if (modal) modal.remove();

    const legacyName = (typeof getMemberName === 'function' && getMemberName()) ? getMemberName() : '';
    const isExpired = mode === 'expired';
    const isLoggedIn = Boolean(state.user);

    modal = document.createElement('div');
    modal.id = 'ld-auth-modal';
    modal.className = 'fixed inset-0 z-[95] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="ld-modal-card w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold uppercase">
              ${isLoggedIn ? 'TÀI KHOẢN GMAIL ĐÃ KẾT NỐI' : (isExpired ? 'HẾT 10 PHÚT DÙNG THỬ' : 'ĐĂNG NHẬP & BẢO TOÀN TIẾN ĐỘ')}
            </span>
            <h2 class="text-xl font-black mt-1">
              ${isLoggedIn ? (state.profile?.display_name || state.user.email) : 'Đăng nhập bằng Gmail để mở khóa'}
            </h2>
          </div>
          ${!isExpired ? `<button type="button" onclick="document.getElementById('ld-auth-modal')?.remove()" class="w-8 h-8 rounded-full bg-white border border-[#445E27]/20 font-bold text-sm">✕</button>` : ''}
        </div>

        ${isLoggedIn ? `
          <div class="ld-modal-box p-3.5 rounded-2xl text-xs space-y-1.5">
            <div>📧 Email: <b>${state.user.email}</b></div>
            ${state.profile?.legacy_name ? `<div>👤 Tên cũ trong lớp: <b>${state.profile.legacy_name}</b> (Đã liên kết an toàn)</div>` : ''}
            <div>🎖️ Quyền hiện tại: <b class="uppercase text-emerald-800">${state.profile?.role || 'free'}</b> • Cấp được mở: <b>${(state.profile?.allowed_levels || ['N2']).join(', ')}</b></div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" onclick="LamDangAuthGuard.syncNow()" class="flex-1 py-2.5 px-4 rounded-2xl forest-pill-btn text-xs font-extrabold">☁️ Đồng bộ ngay</button>
            ${state.profile?.role === 'admin' ? `<button type="button" onclick="LamDangAuthGuard.openAdmin()" class="ld-gold-btn py-2.5 px-4 rounded-2xl text-xs font-black">👑 Quản lý cấp quyền</button>` : ''}
            <button type="button" onclick="LamDangAuthGuard.signOut()" class="py-2.5 px-4 rounded-2xl bg-white border border-rose-300 text-rose-700 text-xs font-extrabold">Đăng xuất</button>
          </div>
        ` : `
          ${legacyName ? `
            <div class="p-3 rounded-2xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 leading-relaxed">
              ✅ Phát hiện bạn đang học với tài khoản lớp cũ <b>"${legacyName}"</b>. Khi bấm <b>Đăng nhập bằng Gmail</b> bên dưới, toàn bộ tiến độ SRS, sổ câu sai &amp; ghi chú của bạn sẽ được <b>tự động gộp sang Gmail, không mất 1 chữ nào!</b>
            </div>
          ` : `
            <p class="text-xs text-[#525E48] leading-relaxed">
              Đăng nhập 1 chạm bằng Gmail để lưu tiến độ học SRS SM-2 trên mọi thiết bị và mở khóa đầy đủ kho <b>930 từ Junbi, 12 bài Đọc hiểu, 450 bẫy &amp; Võ Đài 1-1</b>.
            </p>
          `}
          <button type="button" onclick="LamDangAuthGuard.signInWithGoogle()" class="ld-google-btn w-full py-3 px-4 rounded-2xl shadow-sm text-sm font-black flex items-center justify-center gap-2.5 transition">
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.2 14.2c-.2-.7-.4-1.4-.4-2.2s.1-1.5.4-2.2V6.7H1.2C.4 8.3 0 10.1 0 12s.4 3.7 1.2 5.3l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.7l4 3.1c1-2.9 3.7-5 6.8-5z"/></svg><span>Tiếp tục bằng Gmail (Google)</span>
          </button>
          <div class="text-[11px] text-center text-[#525E48]">
            Học viên lớp cũ sau khi liên kết Gmail sẽ được Admin duyệt mở khóa VIP cấp bậc tương ứng ngay trong ngày.
          </div>
        `}
      </div>
    `;
    document.body.appendChild(modal);
  }

  // ---------- 6. ADMIN PANEL: PHÂN QUYỀN GÓI VIP, THỜI HẠN, THIẾT BỊ & CẤP BẬC ----------
  function formatVipStatusBadge(r) {
    if (r.role === 'admin') {
      return '<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-400/40 text-[10px] font-black">👑 ADMIN</span>';
    }
    if (r.role !== 'vip') {
      return '<span class="px-2 py-0.5 rounded-full bg-slate-500/15 text-[#525E48] text-[10px] font-bold">Free</span>';
    }
    if (!r.vip_until) {
      return '<span class="px-2 py-0.5 rounded-full bg-emerald-600/20 text-emerald-500 border border-emerald-500/35 text-[10px] font-black">★ VIP Trọn đời</span>';
    }
    const exp = new Date(r.vip_until);
    const diffDays = Math.ceil((exp.getTime() - Date.now()) / 86400000);
    const dateStr = exp.toLocaleDateString('vi-VN');
    if (diffDays <= 0) {
      return `<span class="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-400/40 text-[10px] font-black">⏰ VIP Hết hạn (${dateStr})</span>`;
    }
    return `<span class="px-2 py-0.5 rounded-full bg-emerald-600/20 text-emerald-500 border border-emerald-500/35 text-[10px] font-black">★ VIP còn ${diffDays} ngày (${dateStr})</span>`;
  }

  async function openAdminModal() {
    if (!state.sb || state.profile?.role !== 'admin') {
      alert('Chỉ tài khoản Admin mới được truy cập bảng phân quyền này.');
      return;
    }
    const { data: rows, error } = await state.sb
      .from('profiles')
      .select('id, email, display_name, legacy_name, role, allowed_levels, vip_until, max_devices, is_banned, active_devices, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) { alert('Lỗi tải danh sách: ' + error.message); return; }

    window._ldAdminRowsMap = {};
    (rows || []).forEach((r) => { window._ldAdminRowsMap[r.id] = r; });

    let modal = document.getElementById('ld-admin-modal');
    if (modal) modal.remove();
    modal = document.createElement('div');
    modal.id = 'ld-admin-modal';
    modal.className = 'fixed inset-0 z-[98] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3';

    const ALL_LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1', 'BJT'];
    modal.innerHTML = `
      <div class="ld-modal-card w-full max-w-4xl max-h-[88vh] overflow-y-auto rounded-3xl p-5 sm:p-6 space-y-4">
        <div class="flex items-center justify-between gap-2 pb-3 border-b border-[#445E27]/15">
          <div>
            <h2 class="text-lg sm:text-xl font-black">👑 Quản Lý Học Viên &amp; Phân Quyền (Supabase)</h2>
            <p class="text-xs ld-modal-muted">Tổng cộng ${(rows || []).length} tài khoản Gmail • Chọn gói Free / VIP (1T, 3T, 6T, 1N, Trọn đời), giới hạn thiết bị &amp; mở cấp học.</p>
          </div>
          <button type="button" onclick="document.getElementById('ld-admin-modal')?.remove()" class="w-8 h-8 rounded-full bg-white border border-[#445E27]/20 font-bold text-[#1F261A]">✕</button>
        </div>
        <div class="space-y-3">
          ${(rows || []).map((r) => {
            const devCount = Array.isArray(r.active_devices) ? r.active_devices.length : 0;
            const maxDev = Number(r.max_devices) || 2;
            const hasTimedVip = r.role === 'vip' && !!r.vip_until;
            const defaultPlan = r.role === 'admin'
              ? 'admin'
              : (r.role === 'free' ? 'free' : (hasTimedVip ? 'vip_keep' : 'vip_lifetime'));
            return `
            <div class="ld-modal-row p-4 rounded-2xl space-y-3 text-xs">
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div class="space-y-1 min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-black text-sm truncate">${r.email}</span>
                    ${formatVipStatusBadge(r)}
                    ${r.is_banned ? '<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[10px] font-black">ĐÃ KHÓA</span>' : ''}
                  </div>
                  <div class="ld-modal-muted">
                    Tên: <b>${r.display_name || '-'}</b>
                    ${r.legacy_name ? ` • Tên lớp cũ: <b class="text-emerald-500">${r.legacy_name}</b>` : ''}
                    • Thiết bị đang dùng: <b>${devCount}/${maxDev >= 99 ? '∞' : maxDev}</b>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button type="button" onclick="LamDangAuthGuard.saveMemberRole('${r.id}', ${r.is_banned ? 'true' : 'false'})" class="ld-gold-btn px-3.5 py-1.5 rounded-xl font-black">Lưu thay đổi</button>
                  <button type="button" onclick="LamDangAuthGuard.saveMemberRole('${r.id}', ${r.is_banned ? 'false' : 'true'})" class="px-2.5 py-1.5 rounded-xl border ${r.is_banned ? 'border-emerald-400 text-emerald-500' : 'border-rose-400/70 text-rose-400'} font-extrabold">${r.is_banned ? 'Mở khóa' : 'Khóa'}</button>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[#445E27]/15">
                <label class="inline-flex items-center gap-1.5 font-bold">
                  <span class="ld-modal-muted text-[11px]">Gói:</span>
                  <select id="ld-plan-${r.id}" class="px-2.5 py-1.5 rounded-xl border border-[#445E27]/25 font-bold bg-[#F9FAF2]">
                    <option value="free" ${defaultPlan === 'free' ? 'selected' : ''}>Free (Miễn phí)</option>
                    ${hasTimedVip ? `<option value="vip_keep" selected>VIP — Giữ nguyên hạn (${new Date(r.vip_until).toLocaleDateString('vi-VN')})</option>` : ''}
                    <option value="vip_30">VIP 1 tháng (+30 ngày)</option>
                    <option value="vip_90">VIP 3 tháng (+90 ngày)</option>
                    <option value="vip_180">VIP 6 tháng (+180 ngày)</option>
                    <option value="vip_365">VIP 1 năm (+365 ngày)</option>
                    <option value="vip_lifetime" ${defaultPlan === 'vip_lifetime' ? 'selected' : ''}>VIP Trọn đời</option>
                    <option value="admin" ${defaultPlan === 'admin' ? 'selected' : ''}>Admin (Toàn quyền)</option>
                  </select>
                </label>

                <label class="inline-flex items-center gap-1.5 font-bold">
                  <span class="ld-modal-muted text-[11px]">Thiết bị:</span>
                  <select id="ld-dev-${r.id}" class="px-2.5 py-1.5 rounded-xl border border-[#445E27]/25 font-bold bg-[#F9FAF2]">
                    <option value="1" ${maxDev === 1 ? 'selected' : ''}>1 thiết bị</option>
                    <option value="2" ${maxDev === 2 ? 'selected' : ''}>2 thiết bị</option>
                    <option value="3" ${maxDev === 3 ? 'selected' : ''}>3 thiết bị</option>
                    <option value="5" ${maxDev === 5 ? 'selected' : ''}>5 thiết bị</option>
                    <option value="99" ${maxDev >= 99 ? 'selected' : ''}>Không giới hạn</option>
                  </select>
                </label>

                <div class="flex flex-wrap items-center gap-1 ml-auto">
                  ${ALL_LEVELS.map((lv) => `
                    <label class="px-2 py-1 rounded-lg border border-[#445E27]/20 bg-[#EEF1DC]/60 cursor-pointer inline-flex items-center gap-1 font-bold">
                      <input type="checkbox" class="ld-lv-${r.id}" value="${lv}" ${(r.allowed_levels || []).includes(lv) ? 'checked' : ''} />${lv}
                    </label>
                  `).join('')}
                </div>
              </div>
            </div>
          `;
          }).join('')}
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  async function saveMemberRole(targetId, banFlag) {
    if (!state.sb) return;
    const planEl = document.getElementById('ld-plan-' + targetId);
    const devEl = document.getElementById('ld-dev-' + targetId);
    const lvEls = Array.from(document.querySelectorAll('.ld-lv-' + targetId + ':checked'));
    const plan = planEl ? planEl.value : 'free';
    const maxDevices = Math.max(1, parseInt(devEl ? devEl.value : '2', 10) || 2);
    const levels = lvEls.map((el) => el.value);
    const prevRow = (window._ldAdminRowsMap && window._ldAdminRowsMap[targetId]) || {};

    let role = 'free';
    let vipUntil = null;
    if (plan === 'admin') {
      role = 'admin';
      vipUntil = null;
    } else if (plan === 'vip_lifetime') {
      role = 'vip';
      vipUntil = null;
    } else if (plan === 'vip_keep') {
      role = 'vip';
      vipUntil = prevRow.vip_until || null;
    } else if (plan.startsWith('vip_')) {
      role = 'vip';
      const days = parseInt(plan.replace('vip_', ''), 10) || 90;
      vipUntil = new Date(Date.now() + days * 86400000).toISOString();
    } else {
      role = 'free';
      vipUntil = null;
    }

    const { data, error } = await state.sb.rpc('admin_update_member', {
      p_target_id: targetId,
      p_role: role,
      p_allowed_levels: levels.length ? levels : ['N2'],
      p_vip_until: vipUntil,
      p_is_banned: Boolean(banFlag),
      p_ban_reason: banFlag ? 'Khóa bởi Admin' : ''
    });
    if (error || !data?.ok) {
      alert('Lỗi cập nhật quyền: ' + (error?.message || data?.error || 'unknown'));
      return;
    }
    const { error: devErr } = await state.sb
      .from('profiles')
      .update({ max_devices: maxDevices })
      .eq('id', targetId);
    if (devErr) {
      alert('Đã lưu gói nhưng lỗi cập nhật số thiết bị: ' + devErr.message);
      return;
    }
    if (typeof showToast === 'function') showToast('✅ Đã cập nhật gói, hạn VIP & giới hạn thiết bị!', 'success');
    openAdminModal();
  }

  // ---------- 7. BOOTSTRAP SUPABASE SDK ----------
  function loadSupabaseSdk(cb) {
    if (window.supabase && window.supabase.createClient) { cb(); return; }
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
    sc.onload = cb;
    sc.onerror = () => console.warn('Supabase SDK failed to load');
    document.head.appendChild(sc);
  }

  async function init() {
    injectProtectionStyles();
    if (!state.enabled) return; // Standby mode: an toàn tuyệt đối khi chưa điền key Supabase

    loadSupabaseSdk(async () => {
      state.sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
      const { data: { session } } = await state.sb.auth.getSession();
      await handleSession(session);
      state.sb.auth.onAuthStateChange((_ev, sess) => { handleSession(sess); });
      state.ready = true;
    });
  }

  async function handleSession(session) {
    state.user = session?.user || null;
    state.profile = null;
    const LAST_UID_KEY = 'lamdang_last_gmail_uid_v1';
    if (state.user) {
      const prevUid = (() => { try { return localStorage.getItem(LAST_UID_KEY) || ''; } catch (_) { return ''; } })();
      const isSwitchedAccount = Boolean(prevUid && prevUid !== state.user.id);
      try { localStorage.setItem(LAST_UID_KEY, state.user.id); } catch (_) {}

      const { data: prof } = await state.sb.from('profiles').select('*').eq('id', state.user.id).maybeSingle();
      state.profile = prof || null;

      if (isSwitchedAccount) {
        try {
          if (typeof MEMBER_NAME_KEY !== 'undefined') localStorage.removeItem(MEMBER_NAME_KEY);
          if (typeof MEMBER_PIN_KEY !== 'undefined') localStorage.removeItem(MEMBER_PIN_KEY);
          localStorage.removeItem('jlpt_n2_member_name_v1');
          localStorage.removeItem('jlpt_n2_member_pin_v1');
        } catch (_) {}
      }
      if (state.profile && state.profile.legacy_name) {
        try {
          if (typeof MEMBER_NAME_KEY !== 'undefined') localStorage.setItem(MEMBER_NAME_KEY, state.profile.legacy_name);
          localStorage.setItem('jlpt_n2_member_name_v1', state.profile.legacy_name);
        } catch (_) {}
      } else if (state.profile && !state.profile.legacy_name) {
        const curLocalName = (typeof getMemberName === 'function' ? String(getMemberName() || '').trim() : '');
        if (curLocalName && !isAdmin() && curLocalName.toLowerCase() === 'lâm đặng') {
          try {
            if (typeof MEMBER_NAME_KEY !== 'undefined') localStorage.removeItem(MEMBER_NAME_KEY);
            localStorage.removeItem('jlpt_n2_member_name_v1');
          } catch (_) {}
        }
      }
      if (typeof updateMemberAndAdminUI === 'function') updateMemberAndAdminUI();
      const devRes = await state.sb.rpc('register_device_session', { p_device_id: getDeviceId(), p_device_label: getDeviceLabel() });
      if (devRes?.data && devRes.data.ok === false && devRes.data.reason === 'banned') {
        alert('⛔ Tài khoản của bạn đã bị khóa bởi Quản trị viên.');
        await state.sb.auth.signOut();
        return;
      }
      await syncProgressWithSupabase(true);
      if (isAdmin()) {
        try {
          sessionStorage.setItem('jlpt_n2_shinobi_beta', '1');
          sessionStorage.setItem('bjt_gate_pass', '1');
          localStorage.setItem('jlpt_admin_unlocked', '1');
        } catch (_) {}
      } else {
        try { localStorage.removeItem('jlpt_admin_unlocked'); } catch (_) {}
        if (canBypassBattlePass()) {
          try { sessionStorage.setItem('jlpt_n2_shinobi_beta', '1'); } catch (_) {}
        }
      }
    }
    applyCopyGuard();
    renderDynamicWatermark();
    startTrialCountdown();
    renderTopbarAuthButton();
    if (typeof window.refreshAdminOnlyUiVisibility === 'function') window.refreshAdminOnlyUiVisibility();
  }

  function renderIntoMemberModal() {
    const box = document.getElementById('member-gmail-auth-box');
    if (!box) return;
    if (!state.enabled) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    if (state.user) {
      const role = (state.profile?.role || 'free').toUpperCase();
      const levels = (state.profile?.allowed_levels || ['N2']).join(', ');
      box.innerHTML = `
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-extrabold uppercase text-emerald-700">✅ Đã liên kết Gmail</span>
            <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-black">${role}</span>
          </div>
          <div class="text-xs font-bold">📧 ${state.user.email}</div>
          <div class="text-[11px] opacity-80">Cấp học được mở: <b>${levels}</b></div>
          <div class="flex flex-wrap gap-1.5 pt-1">
            <button type="button" onclick="LamDangAuthGuard.syncNow()" class="pill-btn px-3 py-1.5 text-[11px] font-extrabold forest-pill-btn">☁️ Đồng bộ Gmail</button>
            ${state.profile?.role === 'admin' ? '<button type="button" onclick="closeModal(\'modal-member-login\'); LamDangAuthGuard.openAdmin();" class="ld-gold-btn pill-btn px-3 py-1.5 text-[11px] font-black">👑 Phân quyền Gmail</button>' : ''}
            <button type="button" onclick="LamDangAuthGuard.signOut()" class="pill-btn px-3 py-1.5 text-[11px] font-extrabold bg-white border border-rose-300 text-rose-700">Đăng xuất</button>
          </div>
        </div>`;
    } else {
      box.innerHTML = `
        <div class="space-y-2">
          <div class="text-xs font-extrabold">🔵 Liên kết tài khoản Gmail (Giữ nguyên 100% tiến độ cũ)</div>
          <button type="button" onclick="LamDangAuthGuard.signInWithGoogle()" class="ld-google-btn w-full py-2.5 px-3.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition">
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.2 14.2c-.2-.7-.4-1.4-.4-2.2s.1-1.5.4-2.2V6.7H1.2C.4 8.3 0 10.1 0 12s.4 3.7 1.2 5.3l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.7l4 3.1c1-2.9 3.7-5 6.8-5z"/></svg>
            <span>Đăng nhập / Liên kết bằng Gmail</span>
          </button>
        </div>`;
    }
  }

  function renderTopbarAuthButton() {
    renderIntoMemberModal();
    let btn = document.getElementById('ld-topbar-auth-btn');
    if (!state.enabled || state.user) {
      // Khi đã đăng nhập Gmail, ẩn nút phụ trên Header để thanh bar gọn đẹp (quản lý chung trong nút Tài khoản!)
      if (btn) btn.remove();
      return;
    }
    const host = document.querySelector('.top-bar');
    if (!host) return;
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'ld-topbar-auth-btn';
      btn.type = 'button';
      btn.onclick = () => openAuthModal('manual');
      const rightGroup = host.lastElementChild || host;
      rightGroup.insertBefore(btn, rightGroup.firstChild);
    }
    btn.className = 'ld-gold-btn pill-btn px-3 py-1.5 text-xs font-black flex items-center gap-1.5 shadow-xs';
    btn.innerHTML = '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.2 14.2c-.2-.7-.4-1.4-.4-2.2s.1-1.5.4-2.2V6.7H1.2C.4 8.3 0 10.1 0 12s.4 3.7 1.2 5.3l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.7l4 3.1c1-2.9 3.7-5 6.8-5z"/></svg><span>Đăng nhập Gmail</span>';
  }

  function scheduleSupabaseSave() {
    if (!state.enabled || !state.user || !state.sb) return;
    clearTimeout(state.cloudSaveTimer);
    state.cloudSaveTimer = setTimeout(() => { syncProgressWithSupabase(false); }, 4000);
  }

  window.LamDangAuthGuard = {
    CONFIG,
    init,
    isEnabled: () => state.enabled,
    isAdmin,
    isVipOrAdmin,
    scheduleSave: scheduleSupabaseSave,
    checkLessonAccess(lessonNum) {
      if (!state.enabled || isVipOrAdmin()) return true;
      if (Number(lessonNum) <= 2 && !state.trialExpired) return true;
      openAuthModal(state.trialExpired ? 'expired' : 'vip');
      return false;
    },
    openAuth: () => openAuthModal('manual'),
    openAdmin: () => openAdminModal(),
    canBypassBattlePass,
    claimUniqueMemberName,
    renderIntoMemberModal,
    saveMemberRole,
    async signInWithGoogle() {
      if (!state.sb) { alert('Chưa cấu hình Supabase URL / Anon Key.'); return; }
      await state.sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + window.location.pathname }
      });
    },
    async signOut() {
      try {
        localStorage.removeItem('lamdang_last_gmail_uid_v1');
        if (typeof MEMBER_NAME_KEY !== 'undefined') localStorage.removeItem(MEMBER_NAME_KEY);
        if (typeof MEMBER_PIN_KEY !== 'undefined') localStorage.removeItem(MEMBER_PIN_KEY);
        localStorage.removeItem('jlpt_n2_member_name_v1');
        localStorage.removeItem('jlpt_n2_member_pin_v1');
      } catch (_) {}
      if (state.sb) await state.sb.auth.signOut();
      if (typeof updateMemberAndAdminUI === 'function') updateMemberAndAdminUI();
      if (typeof window.refreshAdminOnlyUiVisibility === 'function') window.refreshAdminOnlyUiVisibility();
      document.getElementById('ld-auth-modal')?.remove();
    },
    async syncNow() {
      await syncProgressWithSupabase(true);
      if (typeof showToast === 'function') showToast('✅ Đã đồng bộ dữ liệu học tập lên tài khoản Gmail!', 'success');
    },
    async fetchProtectedLesson(moduleName, lessonNo) {
      if (!state.sb) return { ok: false, error: 'standby' };
      const { data, error } = await state.sb.rpc('fetch_protected_lesson', {
        p_course: CONFIG.COURSE_ID,
        p_module: moduleName,
        p_lesson_no: Number(lessonNo) || 1
      });
      if (error) return { ok: false, error: error.message };
      if (data && data.error === 'vip_required') openAuthModal('vip');
      return data;
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
