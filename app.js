/* ============================================================
   LocalHost Panel - Static Web Panel Application
   ============================================================ */

(function() {
  'use strict';

  // ============================================================
  //  State
  // ============================================================
  const state = {
    status: 'disconnected', // disconnected | connecting | connected | error
    serverUrl: localStorage.getItem('lh_server_url') || '',
    authToken: localStorage.getItem('lh_auth_token') || '',
    section: 'dashboard',
    demo: false,
    ws: null,
    stats: null,
    processes: [],
    logs: [],
    currentPath: '/',
    files: [],
    selectedFile: null,
    termHistory: [],
    termHistoryIdx: -1,
    logFilter: 'all',
    logAutoScroll: true,
    procPollTimer: null,
  };

  // ============================================================
  //  Helpers
  // ============================================================
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...children) => {
    const e = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'style') Object.entries(v).forEach(([sk, sv]) => e.style[sk] = sv);
      else e.setAttribute(k, v);
    });
    children.flat().forEach((c) => {
      if (c == null) return;
      if (typeof c === 'string') e.appendChild(document.createTextNode(c));
      else e.appendChild(c);
    });
    return e;
  };

  function formatBytes(b) {
    if (!b || b === 0) return '0 B';
    const k = 1024, sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(b) / Math.log(k));
    return (b / Math.pow(k, i)).toFixed(1) + ' ' + sizes[i];
  }

  function formatUptime(ms) {
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    const parts = [];
    if (d > 0) parts.push(d + 'd');
    if (h > 0) parts.push(h + 'h');
    parts.push(m + 'm');
    return parts.join(' ');
  }

  function formatTime(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString('en-US', { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
  }

  function formatRelative(ts) {
    const diff = Date.now() - ts;
    const s = Math.floor(diff / 1000);
    if (s < 60) return s + 's ago';
    const m = Math.floor(s / 60);
    if (m < 60) return m + 'm ago';
    const h = Math.floor(m / 60);
    if (h < 24) return h + 'h ago';
    return Math.floor(h / 24) + 'd ago';
  }

  function svgIcon(name) {
    const icons = {
      cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/>',
      memory: '<rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="14"/><line x1="10" y1="10" x2="10" y2="14"/><line x1="14" y1="10" x2="14" y2="14"/><line x1="18" y1="10" x2="18" y2="14"/>',
      disk: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
      clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
      server: '<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/>',
      globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
      activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
      zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
      play: '<polygon points="5 3 19 12 5 21 5 3"/>',
      stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
      restart: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
      trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
      folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
      file: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/>',
      fileCode: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/><polyline points="10 13 8 15 10 17"/><polyline points="14 13 16 15 14 17"/>',
      fileJson: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/><text x="12" y="18" font-size="6" text-anchor="middle" fill="currentColor" stroke="none" font-family="monospace">{}</text>',
      fileText: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/>',
      fileSettings: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/><circle cx="12" cy="15" r="2"/>',
      terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
      home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
      chevronRight: '<polyline points="9 18 15 12 9 6"/>',
      copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
      eyeOff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
      github: '<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/>',
      cloud: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
      save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
      filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
      folderOpen: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
      cornerDown: '<polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>',
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (icons[name] || icons.file) + '</svg>';
  }

  function toast(title, desc, type) {
    const t = el('div', { class: 'toast toast-' + (type || 'info') },
      el('div', { class: 'toast-title' }, title),
      desc ? el('div', { class: 'toast-desc' }, desc) : null
    );
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3000);
  }

  // ============================================================
  //  API calls
  // ============================================================
  async function apiCall(path, options = {}) {
    if (state.demo) throw new Error('Demo mode - لا يوجد اتصال حقيقي');
    const url = state.serverUrl.replace(/\/$/, '') + path;
    const headers = { 'Content-Type': 'application/json', 'X-Auth-Token': state.authToken, ...(options.headers || {}) };
    const res = await fetch(url, { ...options, headers });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || ('HTTP ' + res.status));
    }
    return res.json();
  }

  function connectWS() {
    if (state.demo) return;
    if (state.ws) { try { state.ws.close(); } catch (e) {} }
    const url = state.serverUrl.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws?token=' + encodeURIComponent(state.authToken);
    try {
      state.ws = new WebSocket(url);
    } catch (e) {
      setStatus('error', 'فشل الاتصال: ' + e.message);
      return;
    }
    state.ws.onopen = () => {
      console.log('WS connected');
    };
    state.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        handleWSMessage(msg);
      } catch (e) { console.error('WS msg error', e); }
    };
    state.ws.onclose = () => {
      console.log('WS closed');
      if (state.status === 'connected') {
        setStatus('disconnected', 'انقطع الاتصال');
        // Auto-reconnect could go here
      }
    };
    state.ws.onerror = (e) => {
      console.error('WS error', e);
    };
  }

  function handleWSMessage(msg) {
    switch (msg.type) {
      case 'welcome':
        state.logs = msg.data.logs || [];
        state.processes = msg.data.processes || [];
        renderSection();
        break;
      case 'stats':
        state.stats = { ...state.stats, ...msg.data };
        if (state.section === 'dashboard') updateDashboardLive();
        break;
      case 'log':
        state.logs.push(msg.data);
        if (state.logs.length > 500) state.logs.shift();
        if (state.section === 'logs') appendLogLine(msg.data);
        break;
      case 'process:output':
        if (state.section === 'processes' || state.section === 'terminal') {
          // could show output in process detail
        }
        break;
      case 'process:status':
        const p = state.processes.find((x) => x.id === msg.data.id);
        if (p) { p.status = msg.data.status; if (state.section === 'processes') renderProcesses(); }
        break;
      case 'terminal:output':
        if (state.section === 'terminal') appendTerminalOutput(msg.data);
        break;
      case 'pong':
        break;
    }
  }

  // ============================================================
  //  Connection management
  // ============================================================
  function setStatus(status, label) {
    state.status = status;
    const dot = $('status-dot');
    const lbl = $('status-label');
    dot.className = 'status-dot ' + status;
    const labels = { disconnected: 'غير متصل', connecting: 'جاري الاتصال...', connected: 'متصل', error: 'خطأ' };
    lbl.textContent = label || labels[status];
    $('conn-btn').classList.toggle('hidden', status === 'connected' || status === 'connecting');
    $('disc-btn').classList.toggle('hidden', status !== 'connected' && status !== 'connecting');
    $('conn-url').disabled = status === 'connected' || status === 'connecting';
    $('conn-token').disabled = status === 'connected' || status === 'connecting';
    updateSectionWarning();
  }

  async function doConnect(url, token) {
    if (!url || !token) { toast('خطأ', 'أدخل الرابط والرمز', 'error'); return; }
    state.serverUrl = url;
    state.authToken = token;
    localStorage.setItem('lh_server_url', url);
    localStorage.setItem('lh_auth_token', token);
    setStatus('connecting');

    try {
      // First check via health endpoint (no auth)
      const healthUrl = url.replace(/\/$/, '') + '/api/health';
      const healthRes = await fetch(healthUrl);
      if (!healthRes.ok) throw new Error('Server not reachable');
      const health = await healthRes.json();
      if (!health.ok) throw new Error('Health check failed');

      // Then verify auth by calling stats
      await apiCall('/api/stats');

      setStatus('connected');
      connectWS();
      toast('تم الاتصال', 'متصل بـ ' + url, 'success');
      loadDashboard();
    } catch (e) {
      setStatus('error', 'فشل: ' + e.message);
      toast('فشل الاتصال', e.message, 'error');
    }
  }

  function doDisconnect() {
    if (state.ws) { try { state.ws.close(); } catch (e) {} state.ws = null; }
    setStatus('disconnected');
    toast('تم القطع', 'انقطع الاتصال عن السيرفر', 'info');
  }

  // ============================================================
  //  Section navigation
  // ============================================================
  const sectionInfo = {
    dashboard: { ar: 'لوحة المعلومات', en: 'Dashboard', desc: 'نظرة عامة على السيرفر المحلي' },
    files: { ar: 'إدارة الملفات', en: 'Files', desc: 'تصفح ورفع وتحميل الملفات' },
    processes: { ar: 'إدارة العمليات', en: 'Processes', desc: 'تشغيل وإيقاف العمليات' },
    terminal: { ar: 'الطرفية', en: 'Terminal', desc: 'تنفيذ أوامر shell عن بُعد' },
    logs: { ar: 'السجلات', en: 'Logs', desc: 'عرض السجلات المباشرة' },
    settings: { ar: 'الإعدادات', en: 'Settings', desc: 'إعدادات الاتصال والنشر' },
  };

  function setSection(section) {
    state.section = section;
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.section === section);
    });
    const info = sectionInfo[section];
    $('section-title').textContent = info.ar;
    $('section-desc').innerHTML = info.desc + ' · <span dir="ltr">' + info.en + '</span>';
    renderSection();
  }

  function updateSectionWarning() {
    const warn = $('section-warning');
    if (state.status !== 'connected' && state.section !== 'settings') {
      warn.classList.remove('hidden');
      warn.textContent = state.demo ? '⚠ وضع تجريبي - البيانات وهمية' : '⚠ وضع المعاينة - أدخل بيانات الاتصال لعرض البيانات الحقيقية';
    } else {
      warn.classList.add('hidden');
    }
  }

  function renderSection() {
    const c = $('section-content');
    c.innerHTML = '';
    updateSectionWarning();
    switch (state.section) {
      case 'dashboard': renderDashboard(c); break;
      case 'files': renderFiles(c); break;
      case 'processes': renderProcesses(c); break;
      case 'terminal': renderTerminal(c); break;
      case 'logs': renderLogs(c); break;
      case 'settings': renderSettings(c); break;
    }
  }

  // ============================================================
  //  Dashboard
  // ============================================================
  function renderDashboard(c) {
    if (!state.stats) {
      if (state.status === 'connected') loadDashboard();
      else state.stats = mockStats();
    }
    const s = state.stats;

    const statsGrid = el('div', { class: 'stats-grid' });
    const memPct = s.memory ? (s.memory.used / s.memory.total) * 100 : 0;
    const diskPct = s.disk && s.disk.total ? (s.disk.used / s.disk.total) * 100 : 0;

    statsGrid.appendChild(statCard('cpu', 'استخدام المعالج', 'CPU Usage', s.cpu.toFixed(1) + '%', s.cpuCores + ' cores', s.cpu, 'var(--chart-1)'));
    statsGrid.appendChild(statCard('memory', 'الذاكرة', 'Memory', formatBytes(s.memory.used), 'من ' + formatBytes(s.memory.total), memPct, 'var(--chart-2)'));
    statsGrid.appendChild(statCard('disk', 'القرص', 'Disk', formatBytes(s.disk.used), 'من ' + formatBytes(s.disk.total), diskPct, 'var(--chart-3)'));
    statsGrid.appendChild(statCard('clock', 'مدة التشغيل', 'Uptime', formatUptime(s.uptime), 'منذ آخر إقلاع', null, 'var(--chart-4)'));
    c.appendChild(statsGrid);

    const grid2 = el('div', { class: 'grid-2' });
    const sysCard = el('div', { class: 'card' });
    sysCard.appendChild(el('div', { class: 'card-header' }, el('span', {}, svgIcon('server')), el('div', {}, el('div', { class: 'card-title' }, 'معلومات النظام'), el('div', { class: 'card-sub' }, 'تفاصيل السيرفر المحلي والبيئة'))));
    const infoGrid = el('div', { class: 'info-grid' });
    infoGrid.appendChild(infoRow('اسم المضيف', 'Hostname', s.hostname, true));
    infoGrid.appendChild(infoRow('المنصة', 'Platform', s.platform, true));
    infoGrid.appendChild(infoRow('Node.js', 'Node Version', s.nodeVersion, true));
    infoGrid.appendChild(infoRow('عدد الأنوية', 'CPU Cores', String(s.cpuCores)));
    infoGrid.appendChild(infoRow('إجمالي الذاكرة', 'Total Memory', formatBytes(s.memory.total)));
    infoGrid.appendChild(infoRow('إجمالي القرص', 'Total Disk', formatBytes(s.disk.total || 0)));
    sysCard.appendChild(infoGrid);
    grid2.appendChild(sysCard);

    const connCard = el('div', { class: 'card' });
    connCard.appendChild(el('div', { class: 'card-header' }, el('span', {}, svgIcon('globe')), el('div', {}, el('div', { class: 'card-title' }, 'حالة الاتصال'), el('div', { class: 'card-sub' }, 'جسر النفق'))));
    const sl = el('div', { class: 'status-list' });
    sl.appendChild(statusRow('النفق', state.status === 'connected' ? badge('default', svgIcon('activity') + ' نشط') : badge('secondary', 'غير نشط')));
    sl.appendChild(statusRow('WebSocket', state.ws && state.ws.readyState === 1 ? badge('default', svgIcon('zap') + ' متصل') : badge('secondary', 'غير متصل')));
    sl.appendChild(statusRow('الوضع', state.demo ? badge('outline', 'تجريبي') : badge('default', state.status === 'connected' ? 'حي' : 'معاينة')));
    connCard.appendChild(sl);
    grid2.appendChild(connCard);
    c.appendChild(grid2);

    const qaCard = el('div', { class: 'card', style: { marginTop: '0.75rem' } });
    qaCard.appendChild(el('div', { class: 'card-header' }, el('div', {}, el('div', { class: 'card-title' }, 'إجراءات سريعة'), el('div', { class: 'card-sub' }, 'تحكم سريع بالسيرفر'))));
    const qa = el('div', { class: 'quick-actions' });
    [['إعادة تشغيل', 'Restart', 'qa-yellow'], ['إيقاف', 'Stop', 'qa-red'], ['مسح السجلات', 'Clear Logs', 'qa-blue'], ['نسخ احتياطي', 'Backup', 'qa-green']].forEach(([ar, en, cls]) => {
      qa.appendChild(el('button', { class: 'quick-action ' + cls, onclick: () => toast(ar, 'سيتم تنفيذ الإجراء على السيرفر الفعلي', 'info') }, ar, el('small', {}, en)));
    });
    qaCard.appendChild(qa);
    c.appendChild(qaCard);
  }

  function statCard(icon, label, labelEn, value, sub, progress, color) {
    return el('div', { class: 'stat-card' },
      el('div', { class: 'stat-head' },
        el('div', {}, el('div', { class: 'stat-label' }, label), el('div', { class: 'stat-label-en' }, labelEn)),
        el('div', { class: 'stat-icon', style: { background: 'color-mix(in srgb, ' + color + ' 15%, transparent)', color } }, svgIcon(icon))
      ),
      el('div', { class: 'stat-value' }, value),
      sub ? el('div', { class: 'stat-sub' }, sub) : null,
      progress !== null ? el('div', { class: 'progress' }, el('div', { class: 'progress-bar', style: { width: Math.min(100, progress) + '%', background: color } })) : null
    );
  }

  function infoRow(label, labelEn, value, mono) {
    return el('div', { class: 'info-row' },
      el('div', { class: 'info-row-head' }, el('span', { class: 'info-row-label' }, label), el('span', { class: 'info-row-label-en' }, labelEn)),
      el('span', { class: 'info-row-value' + (mono ? ' mono' : ''), dir: 'ltr' }, value)
    );
  }

  function statusRow(label, badge) {
    return el('div', { class: 'status-row' }, el('span', {}, label), badge);
  }

  function badge(cls, content) {
    return el('span', { class: 'badge badge-' + cls, html: content });
  }

  function mockStats() {
    return {
      cpu: 23.5, cpuCores: navigator.hardwareConcurrency || 8,
      memory: { total: 16 * 1024 * 1024 * 1024, used: 7.2 * 1024 * 1024 * 1024, free: 8.8 * 1024 * 1024 * 1024 },
      disk: { total: 512 * 1024 * 1024 * 1024, used: 213 * 1024 * 1024 * 1024, free: 299 * 1024 * 1024 * 1024 },
      uptime: 4 * 24 * 60 * 60 * 1000,
      platform: navigator.platform, hostname: 'my-pc-local', nodeVersion: 'v20.11.0',
    };
  }

  async function loadDashboard() {
    if (state.status !== 'connected' || state.demo) return;
    try {
      const s = await apiCall('/api/stats');
      state.stats = s;
      renderSection();
    } catch (e) { console.error(e); }
  }

  function updateDashboardLive() {
    if (state.section !== 'dashboard') return;
    // Just re-render the dashboard (lightweight enough)
    renderSection();
  }

  // ============================================================
  //  Files
  // ============================================================
  async function loadFiles(path) {
    if (state.status !== 'connected' || state.demo) {
      state.files = mockFiles();
      state.currentPath = path || '/';
      renderFiles($('section-content'));
      return;
    }
    try {
      const data = await apiCall('/api/files?path=' + encodeURIComponent(path || '/'));
      state.files = data.entries;
      state.currentPath = data.path;
      renderFiles($('section-content'));
    } catch (e) { toast('خطأ', e.message, 'error'); }
  }

  function mockFiles() {
    return [
      { name: '..', path: '..', isDirectory: true, size: 0, modified: 0 },
      { name: 'projects', path: '/projects', isDirectory: true, size: 0, modified: Date.now() - 7200000 },
      { name: 'documents', path: '/documents', isDirectory: true, size: 0, modified: Date.now() - 86400000 },
      { name: 'server.js', path: '/server.js', isDirectory: false, size: 4392, modified: Date.now() - 1800000 },
      { name: 'package.json', path: '/package.json', isDirectory: false, size: 612, modified: Date.now() - 1800000 },
      { name: 'README.md', path: '/README.md', isDirectory: false, size: 1843, modified: Date.now() - 172800000 },
    ];
  }

  function fileIconClass(name, isDir) {
    if (isDir) return 'folder-icon';
    if (name.endsWith('.js') || name.endsWith('.ts')) return 'file-js';
    if (name.endsWith('.py')) return 'file-py';
    if (name.endsWith('.json')) return 'file-json';
    if (name.endsWith('.md') || name.endsWith('.txt')) return 'file-md';
    if (name.endsWith('.env') || name.endsWith('.config')) return 'file-env';
    return 'file-default';
  }

  function fileIconName(name, isDir) {
    if (isDir) return 'folder';
    if (name.endsWith('.js') || name.endsWith('.ts') || name.endsWith('.py')) return 'fileCode';
    if (name.endsWith('.json')) return 'fileJson';
    if (name.endsWith('.md') || name.endsWith('.txt')) return 'fileText';
    if (name.endsWith('.env') || name.endsWith('.config')) return 'fileSettings';
    return 'file';
  }

  function renderFiles(c) {
    // Toolbar
    const toolbar = el('div', { class: 'file-toolbar' });
    const breadcrumb = el('div', { class: 'breadcrumb' });
    breadcrumb.appendChild(el('span', { html: svgIcon('home') }));
    const parts = state.currentPath.split('/').filter(Boolean);
    breadcrumb.appendChild(el('button', { onclick: () => loadFiles('/') }, '/'));
    parts.forEach((part, i) => {
      breadcrumb.appendChild(el('span', { html: svgIcon('chevronRight') }));
      const p = '/' + parts.slice(0, i + 1).join('/');
      breadcrumb.appendChild(el('button', { onclick: () => loadFiles(p) }, part));
    });
    toolbar.appendChild(breadcrumb);
    toolbar.appendChild(el('button', { class: 'btn-outline btn-sm', onclick: () => toast('رفع', 'سيتم رفع الملف للسيرفر', 'info') }, svgIcon('upload'), ' رفع'));
    toolbar.appendChild(el('button', { class: 'btn-outline btn-sm btn-icon', onclick: () => loadFiles(state.currentPath) }, svgIcon('refresh')));
    c.appendChild(toolbar);

    c.appendChild(el('input', { type: 'text', placeholder: 'بحث في الملفات...', style: { width: '100%', padding: '0.5rem 0.75rem', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--fg)', marginBottom: '0.75rem' } }));

    // File list
    const list = el('div', { class: 'file-list' });
    list.appendChild(el('div', { class: 'file-header' }, el('span', {}, 'الاسم'), el('span', {}, 'الحجم'), el('span', {}, 'آخر تعديل')));
    state.files.forEach((f) => {
      const isParent = f.name === '..';
      const row = el('div', { class: 'file-row' + (state.selectedFile === f.path ? ' selected' : '') });
      const nameCell = el('div', { class: 'file-name' });
      nameCell.appendChild(el('span', { class: fileIconClass(f.name, f.isDirectory), html: svgIcon(fileIconName(f.name, f.isDirectory)) }));
      nameCell.appendChild(el('span', { dir: 'ltr' }, f.name));
      if (f.isDirectory && !isParent) nameCell.appendChild(el('span', { class: 'badge badge-secondary' }, 'مجلد'));
      row.appendChild(nameCell);
      row.appendChild(el('span', { class: 'file-size' }, isParent ? '' : (f.isDirectory ? '—' : formatBytes(f.size))));
      row.appendChild(el('span', { class: 'file-modified' }, isParent ? '' : formatRelative(f.modified)));
      row.addEventListener('click', () => {
        if (isParent) { loadFiles(state.currentPath.split('/').slice(0, -1).join('/') || '/'); return; }
        state.selectedFile = f.path;
        renderFiles(c);
      });
      row.addEventListener('dblclick', () => {
        if (f.isDirectory && !isParent) loadFiles(f.path);
      });
      list.appendChild(row);
    });
    c.appendChild(list);

    // Selected bar
    if (state.selectedFile) {
      const bar = el('div', { class: 'selected-bar' });
      bar.appendChild(el('span', { dir: 'ltr' }, state.selectedFile));
      const btns = el('div', { style: { display: 'flex', gap: '0.25rem' } });
      btns.appendChild(el('button', { class: 'btn-outline btn-sm', onclick: () => toast('تحميل', 'سيتم تحميل الملف', 'info') }, svgIcon('download'), ' تحميل'));
      btns.appendChild(el('button', { class: 'btn-danger btn-sm', onclick: async () => {
        if (state.demo || state.status !== 'connected') { toast('وضع تجريبي', 'لا يمكن الحذف في الوضع التجريبي', 'warn'); return; }
        try { await apiCall('/api/files?path=' + encodeURIComponent(state.selectedFile), { method: 'DELETE' }); toast('تم الحذف', state.selectedFile, 'success'); loadFiles(state.currentPath); } catch (e) { toast('خطأ', e.message, 'error'); }
      }}, svgIcon('trash'), ' حذف'));
      bar.appendChild(btns);
      c.appendChild(bar);
    }
  }

  // ============================================================
  //  Processes
  // ============================================================
  async function loadProcesses() {
    if (state.status !== 'connected' || state.demo) {
      state.processes = mockProcesses();
      renderProcesses();
      return;
    }
    try {
      const data = await apiCall('/api/processes');
      state.processes = data.processes;
      renderProcesses();
    } catch (e) { toast('خطأ', e.message, 'error'); }
  }

  function mockProcesses() {
    return [
      { id: 'p1', name: 'api-server', command: 'node server.js --port 3000', pid: 18432, status: 'running', startedAt: Date.now() - 10800000, cwd: '/projects/api' },
      { id: 'p2', name: 'db-worker', command: 'python worker.py', pid: 18501, status: 'running', startedAt: Date.now() - 5400000, cwd: '/projects/db' },
      { id: 'p3', name: 'build-task', command: 'npm run build', status: 'stopped', cwd: '/projects/web' },
      { id: 'p4', name: 'logs-tail', command: 'tail -f /var/log/syslog', pid: 18200, status: 'error', startedAt: Date.now() - 600000, cwd: '/var/log' },
    ];
  }

  function renderProcesses(c) {
    const container = c || $('section-content');
    if (!container) return;
    container.innerHTML = '';

    const running = state.processes.filter((p) => p.status === 'running').length;
    const errors = state.processes.filter((p) => p.status === 'error').length;

    const stats = el('div', { class: 'proc-stats' });
    stats.appendChild(procStat('إجمالي العمليات', String(state.processes.length), 'cpu', 'var(--fg)'));
    stats.appendChild(procStat('قيد التشغيل', String(running), 'play', 'var(--success)'));
    stats.appendChild(procStat('أخطاء', String(errors), 'stop', 'var(--danger)'));
    container.appendChild(stats);

    const header = el('div', { class: 'proc-header' },
      el('h3', { style: { fontSize: '0.875rem', fontWeight: '500' } }, 'قائمة العمليات'),
      el('button', { class: 'btn-primary btn-sm', onclick: () => showNewProcessModal() }, svgIcon('plus'), ' عملية جديدة')
    );
    container.appendChild(header);

    const list = el('div', { class: 'proc-list' });
    state.processes.forEach((p) => {
      const card = el('div', { class: 'proc-card' });
      const head = el('div', { class: 'proc-card-head' });
      const info = el('div', { style: { flex: '1', minWidth: '0' } });
      const nameRow = el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' } });
      nameRow.appendChild(el('span', { class: 'proc-name' }, p.name));
      const badgeCls = { running: 'default', stopped: 'secondary', error: 'destructive' }[p.status];
      const badgeLabel = { running: 'يعمل', stopped: 'متوقف', error: 'خطأ' }[p.status];
      nameRow.appendChild(badge(badgeCls, badgeLabel));
      if (p.pid) nameRow.appendChild(el('span', { class: 'badge badge-outline badge-mono' }, 'PID: ' + p.pid));
      info.appendChild(nameRow);
      info.appendChild(el('div', { class: 'proc-cmd', title: p.command }, svgIcon('terminal'), ' ' + p.command));
      const meta = el('div', { class: 'proc-meta' });
      meta.appendChild(el('span', {}, svgIcon('folderOpen'), ' ', p.cwd || '-'));
      if (p.startedAt) meta.appendChild(el('span', {}, svgIcon('clock'), ' ' + formatRelative(p.startedAt)));
      info.appendChild(meta);
      head.appendChild(info);

      const actions = el('div', { class: 'proc-actions' });
      if (p.status === 'running') {
        actions.appendChild(el('button', { class: 'btn-outline btn-icon', onclick: () => stopProcess(p.id) }, svgIcon('stop')));
      } else {
        actions.appendChild(el('button', { class: 'btn-outline btn-icon', onclick: () => startProcess(p) }, svgIcon('play')));
      }
      actions.appendChild(el('button', { class: 'btn-outline btn-icon', onclick: () => restartProcess(p) }, svgIcon('restart')));
      actions.appendChild(el('button', { class: 'btn-outline btn-icon', style: { color: 'var(--danger)' }, onclick: () => deleteProcess(p.id) }, svgIcon('trash')));
      head.appendChild(actions);
      card.appendChild(head);
      list.appendChild(card);
    });
    container.appendChild(list);
  }

  function procStat(label, value, icon, color) {
    return el('div', { class: 'proc-stat-card' },
      el('div', {}, el('span', { class: 'proc-stat-label' }, label), el('span', { class: 'proc-stat-value', style: { color } }, value)),
      el('span', { style: { color } }, svgIcon(icon))
    );
  }

  function showNewProcessModal() {
    const backdrop = el('div', { class: 'modal-backdrop' });
    const modal = el('div', { class: 'modal' });
    modal.appendChild(el('div', { class: 'modal-title' }, 'تشغيل عملية جديدة'));
    modal.appendChild(el('div', { class: 'modal-field' }, el('label', {}, 'اسم العملية'), el('input', { id: 'new-proc-name', placeholder: 'my-server', dir: 'ltr' })));
    modal.appendChild(el('div', { class: 'modal-field' }, el('label', {}, 'الأمر'), el('input', { id: 'new-proc-cmd', placeholder: 'node server.js --port 3000', dir: 'ltr', style: { fontFamily: 'var(--font-mono)' } })));
    modal.appendChild(el('div', { class: 'modal-field' }, el('label', {}, 'مجلد العمل (اختياري)'), el('input', { id: 'new-proc-cwd', placeholder: '/home/user/project', dir: 'ltr', style: { fontFamily: 'var(--font-mono)' } })));
    const actions = el('div', { class: 'modal-actions' });
    actions.appendChild(el('button', { class: 'btn-outline', onclick: () => backdrop.remove() }, 'إلغاء'));
    actions.appendChild(el('button', { class: 'btn-primary', onclick: async () => {
      const name = $('new-proc-name').value;
      const command = $('new-proc-cmd').value;
      const cwd = $('new-proc-cwd').value;
      if (!name || !command) { toast('خطأ', 'أدخل الاسم والأمر', 'error'); return; }
      if (state.demo || state.status !== 'connected') { toast('وضع تجريبي', 'لا يمكن تشغيل عمليات فعلية', 'warn'); backdrop.remove(); return; }
      try {
        await apiCall('/api/processes', { method: 'POST', body: JSON.stringify({ name, command, cwd }) });
        toast('تم التشغيل', name + ' بدأ', 'success');
        backdrop.remove();
        loadProcesses();
      } catch (e) { toast('خطأ', e.message, 'error'); }
    }}, svgIcon('play'), ' تشغيل'));
    modal.appendChild(actions);
    backdrop.appendChild(modal);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
    document.body.appendChild(backdrop);
    setTimeout(() => $('new-proc-name').focus(), 50);
  }

  async function stopProcess(id) {
    if (state.demo || state.status !== 'connected') { toast('وضع تجريبي', '', 'warn'); return; }
    try { await apiCall('/api/processes/' + id + '/stop', { method: 'POST' }); toast('تم الإيقاف', '', 'success'); loadProcesses(); } catch (e) { toast('خطأ', e.message, 'error'); }
  }

  async function startProcess(p) {
    if (state.demo || state.status !== 'connected') { toast('وضع تجريبي', '', 'warn'); return; }
    try { await apiCall('/api/processes', { method: 'POST', body: JSON.stringify({ name: p.name, command: p.command, cwd: p.cwd }) }); toast('تم التشغيل', p.name, 'success'); loadProcesses(); } catch (e) { toast('خطأ', e.message, 'error'); }
  }

  async function restartProcess(p) {
    if (state.demo || state.status !== 'connected') { toast('وضع تجريبي', '', 'warn'); return; }
    try {
      await apiCall('/api/processes/' + p.id + '/stop', { method: 'POST' });
      setTimeout(() => startProcess(p), 500);
    } catch (e) { toast('خطأ', e.message, 'error'); }
  }

  async function deleteProcess(id) {
    if (state.demo || state.status !== 'connected') { toast('وضع تجريبي', '', 'warn'); return; }
    try { await apiCall('/api/processes/' + id, { method: 'DELETE' }); toast('تم الحذف', '', 'success'); loadProcesses(); } catch (e) { toast('خطأ', e.message, 'error'); }
  }

  // ============================================================
  //  Terminal
  // ============================================================
  function renderTerminal(c) {
    const container = el('div', { class: 'term-container' });
    const header = el('div', { class: 'term-header' });
    header.appendChild(el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.5rem' } }, svgIcon('terminal'), el('span', { style: { fontSize: '0.875rem', fontWeight: '500' } }, 'الطرفية البعيدة'), el('span', { class: 'term-badge' }, state.demo ? 'demo' : 'bash')));
    header.appendChild(el('button', { class: 'btn-outline btn-sm', onclick: () => { $('term-body').innerHTML = ''; state.termHistory = []; } }, svgIcon('trash'), ' مسح'));
    container.appendChild(header);

    const body = el('div', { id: 'term-body', class: 'term-body' });
    body.appendChild(el('div', { class: 'term-line', style: { color: '#f59e0b' } }, state.demo ? '⚠ وضع تجريبي - السيرفر الفعلي سينفذ أوامر حقيقية' : 'متصل بالطرفية على ' + (state.stats?.hostname || 'server')));
    body.appendChild(el('div', { class: 'term-line', style: { color: '#9ca3af' } }, "اكتب 'help' لعرض الأوامر المتاحة"));
    container.appendChild(body);

    const info = el('div', { class: 'term-info' },
      el('span', { html: svgIcon('cornerDown') + ' Enter للتنفيذ · ↑↓ للسجل · Ctrl+L للمسح' }),
      el('span', {}, state.demo ? 'وضع تجريبي' : 'الطرفية تنفذ أوامر حقيقية على جهازك')
    );
    container.appendChild(info);
    c.appendChild(container);

    // Add input line
    setTimeout(() => addTermInputLine(), 0);
  }

  function addTermInputLine() {
    const body = $('term-body');
    if (!body) return;
    const inputRow = el('div', { class: 'term-line term-input-row' });
    inputRow.appendChild(el('span', { class: 'term-prompt-user' }, 'user@' + (state.stats?.hostname || 'my-pc')));
    inputRow.appendChild(el('span', { class: 'term-prompt-sep' }, ':'));
    inputRow.appendChild(el('span', { class: 'term-prompt-path' }, state.currentPath || '/home/user'));
    inputRow.appendChild(el('span', { class: 'term-prompt-sep' }, '$ '));
    const input = el('input', { class: 'term-input', autofocus: true, autocomplete: 'off', spellcheck: 'false' });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const cmd = input.value;
        input.disabled = true;
        inputRow.remove();
        execTerminal(cmd);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (state.termHistory.length === 0) return;
        state.termHistoryIdx = state.termHistoryIdx === -1 ? state.termHistory.length - 1 : Math.max(0, state.termHistoryIdx - 1);
        input.value = state.termHistory[state.termHistoryIdx];
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (state.termHistoryIdx === -1) return;
        state.termHistoryIdx++;
        if (state.termHistoryIdx >= state.termHistory.length) { state.termHistoryIdx = -1; input.value = ''; }
        else input.value = state.termHistory[state.termHistoryIdx];
      } else if (e.key === 'l' && e.ctrlKey) {
        e.preventDefault();
        body.innerHTML = '';
      }
    });
    inputRow.appendChild(input);
    body.appendChild(inputRow);
    body.scrollTop = body.scrollHeight;
    input.focus();
  }

  async function execTerminal(cmd) {
    const body = $('term-body');
    if (!body) return;
    if (cmd.trim()) {
      state.termHistory.push(cmd);
      state.termHistoryIdx = -1;
    }

    if (state.demo || state.status !== 'connected') {
      // Demo mode
      const line = el('div', { class: 'term-line' });
      line.appendChild(el('span', { class: 'term-prompt-user' }, 'user@my-pc'));
      line.appendChild(el('span', { class: 'term-prompt-sep' }, ':'));
      line.appendChild(el('span', { class: 'term-prompt-path' }, '/home/user'));
      line.appendChild(el('span', { class: 'term-prompt-sep' }, '$ '));
      line.appendChild(document.createTextNode(cmd));
      body.appendChild(line);

      const responses = {
        '': null,
        'help': 'Commands: ls, pwd, whoami, date, echo, help, clear',
        'ls': 'documents  downloads  projects  server.js  package.json',
        'pwd': '/home/user',
        'whoami': 'user',
        'date': new Date().toString(),
        'clear': '__CLEAR__',
      };
      if (cmd.trim() === 'clear') { body.innerHTML = ''; addTermInputLine(); return; }
      const out = responses[cmd.trim()];
      if (out) {
        body.appendChild(el('div', { class: 'term-line', style: { color: '#9ca3af' } }, out));
      } else if (cmd.startsWith('echo ')) {
        body.appendChild(el('div', { class: 'term-line', style: { color: '#9ca3af' } }, cmd.slice(5)));
      } else if (cmd.trim()) {
        body.appendChild(el('div', { class: 'term-line', style: { color: '#ef4444' } }, 'command not found: ' + cmd.split(' ')[0] + ' (وضع تجريبي)'));
      }
      addTermInputLine();
      return;
    }

    // Real call
    try {
      const res = await apiCall('/api/terminal/exec', { method: 'POST', body: JSON.stringify({ command: cmd, cwd: state.currentPath }) });
      // Show input
      const line = el('div', { class: 'term-line' });
      line.appendChild(el('span', { class: 'term-prompt-user' }, 'user@' + (state.stats?.hostname || 'my-pc')));
      line.appendChild(el('span', { class: 'term-prompt-sep' }, ':'));
      line.appendChild(el('span', { class: 'term-prompt-path' }, state.currentPath));
      line.appendChild(el('span', { class: 'term-prompt-sep' }, '$ '));
      line.appendChild(document.createTextNode(cmd));
      body.appendChild(line);
      if (res.stdout) body.appendChild(el('div', { class: 'term-line', style: { color: '#9ca3af' } }, res.stdout));
      if (res.stderr) body.appendChild(el('div', { class: 'term-line', style: { color: '#ef4444' } }, res.stderr));
      if (res.exitCode !== 0 && !res.stdout && !res.stderr) body.appendChild(el('div', { class: 'term-line', style: { color: '#ef4444' } }, 'Exit code: ' + res.exitCode));
    } catch (e) {
      body.appendChild(el('div', { class: 'term-line', style: { color: '#ef4444' } }, 'Error: ' + e.message));
    }
    addTermInputLine();
  }

  function appendTerminalOutput(data) {
    const body = $('term-body');
    if (!body) return;
    if (data.stdout) body.appendChild(el('div', { class: 'term-line', style: { color: '#9ca3af' } }, data.stdout));
    if (data.stderr) body.appendChild(el('div', { class: 'term-line', style: { color: '#ef4444' } }, data.stderr));
    body.scrollTop = body.scrollHeight;
  }

  // ============================================================
  //  Logs
  // ============================================================
  function renderLogs(c) {
    const toolbar = el('div', { class: 'logs-toolbar' });
    const filter = el('div', { class: 'logs-filter' });
    ['all', 'info', 'warn', 'error', 'debug'].forEach((lvl) => {
      const count = lvl === 'all' ? state.logs.length : state.logs.filter((l) => l.level === lvl).length;
      filter.appendChild(el('button', { class: 'btn-' + (state.logFilter === lvl ? 'primary' : 'outline') + ' btn-sm', onclick: () => { state.logFilter = lvl; renderLogs($('section-content')); } }, lvl.toUpperCase() + ' (' + count + ')'));
    });
    toolbar.appendChild(filter);
    const right = el('div', { style: { display: 'flex', gap: '0.25rem' } });
    right.appendChild(el('button', { class: 'btn-' + (state.logAutoScroll ? 'primary' : 'outline') + ' btn-sm', onclick: () => { state.logAutoScroll = !state.logAutoScroll; renderLogs($('section-content')); } }, 'تمرير تلقائي'));
    right.appendChild(el('button', { class: 'btn-outline btn-sm btn-icon', onclick: () => { state.logs = []; renderLogs($('section-content')); } }, svgIcon('trash')));
    toolbar.appendChild(right);
    c.appendChild(toolbar);

    const body = el('div', { class: 'logs-body', id: 'logs-body' });
    const filtered = state.logFilter === 'all' ? state.logs : state.logs.filter((l) => l.level === state.logFilter);
    if (filtered.length === 0) {
      body.appendChild(el('div', { style: { color: 'var(--fg-muted)', textAlign: 'center', padding: '2rem' } }, 'لا توجد سجلات لعرضها'));
    } else {
      filtered.forEach((log) => body.appendChild(logLine(log)));
    }
    c.appendChild(body);
    c.appendChild(el('div', { class: 'logs-footer' }, el('span', {}, filtered.length + ' سجل'), el('span', {}, state.demo ? 'وضع تجريبي' : 'السجلات تتدفق مباشرة عبر WebSocket')));
    if (state.logAutoScroll) body.scrollTop = body.scrollHeight;
  }

  function logLine(log) {
    const line = el('div', { class: 'log-line' });
    line.appendChild(el('span', { class: 'log-time' }, formatTime(log.timestamp)));
    line.appendChild(el('span', { class: 'log-level-' + log.level }, '[' + log.level.toUpperCase() + ']'));
    line.appendChild(el('span', { class: 'log-source' }, '[' + log.source + ']'));
    line.appendChild(el('span', { class: 'log-msg' }, log.message));
    return line;
  }

  function appendLogLine(log) {
    const body = $('logs-body');
    if (!body) return;
    if (state.logFilter !== 'all' && log.level !== state.logFilter) return;
    body.appendChild(logLine(log));
    if (state.logAutoScroll) body.scrollTop = body.scrollHeight;
    // Trim
    while (body.children.length > 500) body.removeChild(body.firstChild);
  }

  // ============================================================
  //  Settings
  // ============================================================
  function renderSettings(c) {
    c.appendChild(settingsCard('globe', 'إعدادات الاتصال', 'عنوان السيرفر الذي ستعمل الواجهة على الاتصال به', (card) => {
      card.appendChild(el('div', { class: 'settings-row' }, el('label', {}, 'عنوان السيرفر'),
        el('div', { class: 'settings-input-group' }, el('input', { id: 'set-url', value: state.serverUrl, dir: 'ltr', placeholder: 'https://my-tunnel.example.com' }),
        el('button', { class: 'btn-outline', onclick: () => { navigator.clipboard.writeText(state.serverUrl); toast('نسخ', 'تم النسخ', 'success'); } }, svgIcon('copy')))));
      card.appendChild(el('div', { class: 'settings-row' }, el('label', {}, 'رمز المصادقة (AUTH_TOKEN)'),
        el('div', { class: 'settings-input-group' }, el('input', { id: 'set-token', type: 'password', value: state.authToken, dir: 'ltr' }),
        el('button', { class: 'btn-outline', onclick: () => { const i = $('set-token'); i.type = i.type === 'password' ? 'text' : 'password'; } }, svgIcon('eye')),
        el('button', { class: 'btn-outline', onclick: () => { const t = 'sk-' + Array.from({length:24}, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random()*62)]).join(''); $('set-token').value = t; toast('رمز جديد', t, 'success'); } }, svgIcon('refresh')))));
      card.appendChild(el('div', { class: 'settings-row' }, el('div', { class: 'settings-toggle-row' },
        el('div', {}, el('div', { style: { fontSize: '0.8125rem', fontWeight: '500' } }, 'إعادة الاتصال التلقائي'), el('div', { style: { fontSize: '0.7rem', color: 'var(--fg-muted)' } }, 'إعادة الاتصال عند انقطاع النفق')),
        el('div', { class: 'toggle on', onclick: (e) => e.target.classList.toggle('on') }))));
    }));

    c.appendChild(settingsCard('github', 'دليل النشر على GitHub Pages', 'كيفية نشر الواجهة على GitHub Pages', (card) => {
      card.appendChild(el('div', { class: 'code-block' },
        '<span class="comment"># 1. انشئ مستودع جديد على GitHub</span>\n' +
        '<span class="comment"># 2. ارفع محتويات مجلد web-panel/ إلى المستودع</span>\n' +
        '<span class="comment"># 3. اذهب إلى: Settings → Pages</span>\n' +
        '<span class="comment"># 4. Source: Deploy from branch</span>\n' +
        '<span class="comment"># 5. Branch: main → / (root)</span>\n' +
        '<span class="comment"># 6. احفظ - ستحصل على رابط:</span>\n' +
        '<span class="ok">https://USERNAME.github.io/REPO-NAME/</span>'
      ));
    }));

    c.appendChild(settingsCard('cloud', 'إعداد النفق (Tunnel)', 'ربط السيرفر المحلي بالإنترنت', (card) => {
      const grid = el('div', { class: 'tunnel-grid' });
      grid.appendChild(tunnelCard('cloud', 'cloudflared', 'free', 'نفق مجاني من Cloudflare بدون حدود للبيانات',
        'cloudflared tunnel --url http://localhost:3001'));
      grid.appendChild(tunnelCard('shield', 'ngrok', 'limited', 'نفق سهل الاستخدام مع نسخة مجانية محدودة',
        'ngrok http 3001'));
      card.appendChild(grid);
    }));

    const actions = el('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.75rem' } });
    actions.appendChild(el('button', { class: 'btn-outline', onclick: () => { renderSection(); } }, 'إلغاء'));
    actions.appendChild(el('button', { class: 'btn-primary', onclick: () => {
      const newUrl = $('set-url').value;
      const newToken = $('set-token').value;
      state.serverUrl = newUrl;
      state.authToken = newToken;
      localStorage.setItem('lh_server_url', newUrl);
      localStorage.setItem('lh_auth_token', newToken);
      toast('تم الحفظ', 'تم حفظ الإعدادات', 'success');
    }}, svgIcon('save'), ' حفظ الإعدادات'));
    c.appendChild(actions);
  }

  function settingsCard(icon, title, sub, contentFn) {
    const card = el('div', { class: 'card settings-card' });
    card.appendChild(el('div', { class: 'card-header' }, el('span', {}, svgIcon(icon)), el('div', {}, el('div', { class: 'card-title' }, title), el('div', { class: 'card-sub' }, sub))));
    contentFn(card);
    return card;
  }

  function tunnelCard(icon, name, tag, desc, cmd) {
    return el('div', { class: 'tunnel-card' },
      el('div', { class: 'tunnel-card-head' }, el('span', {}, svgIcon(icon)), el('span', { class: 'name' }, name), el('span', { class: 'tunnel-tag tunnel-tag-' + tag }, tag === 'free' ? 'مجاني' : 'محدود')),
      el('p', {}, desc),
      el('div', { class: 'code-block' }, cmd)
    );
  }

  // ============================================================
  //  Initialization
  // ============================================================
  function init() {
    // Restore connection bar values
    $('conn-url').value = state.serverUrl;
    $('conn-token').value = state.authToken;

    // Setup event listeners
    $('conn-btn').addEventListener('click', () => doConnect($('conn-url').value, $('conn-token').value));
    $('disc-btn').addEventListener('click', doDisconnect);
    $('conn-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('conn-token').focus(); });
    $('conn-token').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('conn-btn').click(); });

    // Nav
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach((b) => {
      b.addEventListener('click', () => setSection(b.dataset.section));
    });

    // Splash
    if (!state.serverUrl || !state.authToken) {
      $('splash').classList.remove('hidden');
      $('app').classList.add('hidden');
      $('splash-connect').addEventListener('click', () => {
        const u = $('splash-url').value;
        const t = $('splash-token').value;
        if (!u || !t) { toast('خطأ', 'أدخل الرابط والرمز', 'error'); return; }
        $('splash').classList.add('hidden');
        $('app').classList.remove('hidden');
        $('conn-url').value = u;
        $('conn-token').value = t;
        doConnect(u, t);
      });
      $('demo-link').addEventListener('click', (e) => {
        e.preventDefault();
        state.demo = true;
        $('splash').classList.add('hidden');
        $('app').classList.remove('hidden');
        setStatus('disconnected');
        toast('وضع تجريبي', 'تتصفح الواجهة ببيانات وهمية', 'info');
      });
    } else {
      $('splash').classList.add('hidden');
      $('app').classList.remove('hidden');
      // Auto-connect
      doConnect(state.serverUrl, state.authToken);
    }

    // Initial section
    setSection('dashboard');
  }

  // Toast styles (added once)
  if (!document.getElementById('toast-styles')) {
    const style = document.createElement('style');
    style.id = 'toast-styles';
    style.textContent = `
      .toast {
        position: fixed; top: 1rem; left: 50%; transform: translateX(-50%) translateY(-100px);
        background: var(--bg-card); border: 1px solid var(--border);
        border-radius: var(--radius); padding: 0.75rem 1rem;
        min-width: 240px; max-width: 400px; z-index: 200;
        opacity: 0; transition: all 0.3s;
        box-shadow: 0 4px 12px rgba(0,0,0,0.4);
      }
      .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
      .toast-title { font-size: 0.875rem; font-weight: 500; }
      .toast-desc { font-size: 0.75rem; color: var(--fg-muted); margin-top: 0.25rem; }
      .toast-success { border-color: var(--success); }
      .toast-error { border-color: var(--danger); }
      .toast-warn { border-color: var(--warning); }
      .toast-info { border-color: var(--primary); }
    `;
    document.head.appendChild(style);
  }

  // Start
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
