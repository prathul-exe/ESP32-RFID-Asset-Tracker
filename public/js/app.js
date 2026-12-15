(function () {
  'use strict';

  const ROOM_BADGE_MAP = {
    ROOM_1: 'bg-room-1-bg text-room-1-text border-room-1-border',
    ROOM_2: 'bg-room-2-bg text-room-2-text border-room-2-border',
    ROOM_3: 'bg-room-3-bg text-room-3-text border-room-3-border',
    ROOM_4: 'bg-room-4-bg text-room-4-text border-room-4-border',
    ROOM_5: 'bg-room-5-bg text-room-5-text border-room-5-border',
  };

  const STATUS_DOT_MAP = {
    'In Use': 'bg-info',
    Available: 'bg-success',
    Maintenance: 'bg-warning',
  };

  const STATUS_BADGE_MAP = {
    'In Use': 'bg-info-container text-on-info-container',
    Available: 'bg-success-container text-on-success-container',
    Maintenance: 'bg-warning-container text-on-warning-container',
  };

  const VIEW_TITLES = {
    'live-rooms': 'Live Rooms',
    'equipment-locator': 'Equipment Locator',
    'esp32-nodes': 'ESP32 Nodes',
    'movement-logs': 'Movement Logs',
    settings: 'Settings',
  };

  const PREF_KEY = 'medtrack_rfid_prefs';
  const defaultPrefs = {
    toastOnScan: true,
    flashRoomOnScan: true,
    alertOnUnknown: true,
  };

  const state = {
    dashboard: null,
    logs: [],
    currentView: 'live-rooms',
    focusRoomId: null,
    roomFilterTab: 'all',
    roomFilterText: '',
    listeningForScanUid: false,
    drawerEquipmentId: null,
    prefs: loadPrefs(),
  };

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      return raw ? { ...defaultPrefs, ...JSON.parse(raw) } : { ...defaultPrefs };
    } catch {
      return { ...defaultPrefs };
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(state.prefs));
    } catch {
      // ignore storage errors
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function timeAgo(iso) {
    if (!iso) return '—';
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 45) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
  }

  function formatTimestamp(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function getRoomName(roomId) {
    const room = state.dashboard?.rooms?.find((r) => r.id === roomId);
    return room ? room.name : roomId;
  }

  function getRoomBadgeClass(roomId) {
    return ROOM_BADGE_MAP[roomId] || 'bg-surface-subtle text-on-surface border-border-subtle';
  }

  // ==================== API CALLS ====================
  async function apiFetch(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  async function loadDashboard() {
    const data = await apiFetch('/api/dashboard');
    state.dashboard = data;
    renderAll();
  }

  async function loadLogs() {
    const q = document.getElementById('logs-search').value.trim();
    const roomId = document.getElementById('logs-room-filter').value;
    const eventType = document.getElementById('logs-type-filter').value;
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (roomId && roomId !== 'ALL') params.set('room_id', roomId);
    if (eventType && eventType !== 'ALL') params.set('event_type', eventType);

    const data = await apiFetch(`/api/logs?${params.toString()}`);
    state.logs = data.logs || [];
    renderLogsTable();
  }

  // ==================== ROUTING ====================
  function parseHash() {
    const raw = (window.location.hash || '#live-rooms').replace(/^#/, '');
    const [view, sub] = raw.split('/');
    if (VIEW_TITLES[view]) {
      state.currentView = view;
      state.focusRoomId = sub || null;
    } else {
      state.currentView = 'live-rooms';
      state.focusRoomId = null;
    }
  }

  function navigateTo(view, sub = null) {
    const nextHash = sub ? `#${view}/${sub}` : `#${view}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      applyRoute();
    }
  }

  function applyRoute() {
    parseHash();
    document.getElementById('page-title').textContent = VIEW_TITLES[state.currentView] || 'Live Rooms';

    document.querySelectorAll('.app-view').forEach((sec) => {
      sec.hidden = sec.id !== `view-${state.currentView}`;
    });

    document.querySelectorAll('.nav-link').forEach((link) => {
      const isActive = link.dataset.nav === state.currentView;
      link.className = isActive
        ? 'nav-link bg-primary-container text-on-primary-container font-body text-body-strong rounded-md px-md py-sm flex items-center gap-md'
        : 'nav-link text-on-surface-muted hover:text-on-surface hover:bg-surface-subtle font-body text-body-md rounded-md px-md py-sm flex items-center gap-md transition-colors duration-state-change';
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });

    closeMobileMenu();

    if (state.currentView === 'movement-logs') {
      loadLogs();
    } else if (state.currentView === 'esp32-nodes' && state.focusRoomId) {
      setTimeout(() => {
        const el = document.getElementById(`node-card-${state.focusRoomId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('room-flash');
          setTimeout(() => el.classList.remove('room-flash'), 1700);
        }
      }, 60);
    }
  }

  // ==================== RENDERING ====================
  function renderAll() {
    if (!state.dashboard) return;
    populateRoomSelects();
    renderHeaderAndSidebar();
    renderKpis();
    renderLiveRooms();
    renderLiveScanFeed();
    renderEquipmentLocator();
    renderEsp32Nodes();
    renderSettings();
    if (state.currentView === 'movement-logs') {
      loadLogs();
    }
  }

  function populateRoomSelects() {
    const rooms = state.dashboard.rooms || [];
    const targets = [
      { id: 'locator-room-filter', includeAll: true, allLabel: 'All Rooms' },
      { id: 'logs-room-filter', includeAll: true, allLabel: 'All Rooms' },
      { id: 'sim-room-select', includeAll: true, allLabel: 'Random Room' },
      { id: 'modal-room', includeAll: false },
    ];

    targets.forEach(({ id, includeAll, allLabel }) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const prev = sel.value;
      const opts = [];
      if (includeAll) {
        opts.push(`<option value="${id === 'sim-room-select' ? '' : 'ALL'}">${escapeHtml(allLabel)}</option>`);
      }
      rooms.forEach((r) => {
        opts.push(`<option value="${escapeHtml(r.id)}">${escapeHtml(r.id)} — ${escapeHtml(r.name)}</option>`);
      });
      sel.innerHTML = opts.join('');
      if (prev && [...sel.options].some((o) => o.value === prev)) {
        sel.value = prev;
      }
    });
  }

  function renderHeaderAndSidebar() {
    const { kpis } = state.dashboard;
    const allOnline = kpis.nodes_online === kpis.nodes_total;

    const card = document.getElementById('sidebar-node-card');
    const dot = document.getElementById('sidebar-node-dot');
    const txt = document.getElementById('sidebar-node-text');
    const badge = document.getElementById('sidebar-node-badge');

    card.className = allOnline
      ? 'bg-success-container border border-border-subtle rounded-md p-md flex items-center justify-between hover:opacity-90 transition-opacity'
      : 'bg-error-container border border-error-border rounded-md p-md flex items-center justify-between hover:opacity-90 transition-opacity';
    dot.className = allOnline
      ? 'w-2 h-2 rounded-full bg-success animate-pulse shrink-0'
      : 'w-2 h-2 rounded-full bg-error shrink-0';
    txt.className = allOnline
      ? 'font-label text-label-md text-on-success-container tabular-nums'
      : 'font-label text-label-md text-on-error-container tabular-nums';
    txt.textContent = `${kpis.nodes_online} / ${kpis.nodes_total} ESP32 Online`;
    badge.className = allOnline
      ? 'font-mono text-mono-sm text-on-success-container'
      : 'font-mono text-mono-sm text-on-error-container';
    badge.textContent = allOnline ? 'OK' : 'WARN';

    const bellBadge = document.getElementById('alert-bell-badge');
    if (kpis.unknown_alerts > 0) {
      bellBadge.hidden = false;
      bellBadge.textContent = String(kpis.unknown_alerts);
    } else {
      bellBadge.hidden = true;
    }

    const latestTs = [kpis.last_scan_at, kpis.last_heartbeat_at]
      .filter(Boolean)
      .sort()
      .pop();
    const sseText = document.getElementById('sse-status-text');
    if (sseText && sseText.textContent !== 'Reconnecting...') {
      sseText.textContent = latestTs ? `Live • Synced (${timeAgo(latestTs)})` : 'Live • Synced';
    }
  }

  function renderKpis() {
    const { kpis } = state.dashboard;
    document.getElementById('kpi-tracked').textContent = String(kpis.tracked_equipment);
    document.getElementById('kpi-nodes').textContent = `${kpis.nodes_online} / ${kpis.nodes_total}`;

    const allOnline = kpis.nodes_online === kpis.nodes_total;
    document.getElementById('kpi-nodes-dot').className = allOnline
      ? 'w-2.5 h-2.5 rounded-full bg-success'
      : 'w-2.5 h-2.5 rounded-full bg-error';
    const nodesSub = document.getElementById('kpi-nodes-sub');
    nodesSub.className = allOnline
      ? 'font-label text-label-md text-on-success-container'
      : 'font-label text-label-md text-on-error-container';
    nodesSub.textContent = allOnline
      ? 'All readers active'
      : `${kpis.nodes_total - kpis.nodes_online} reader(s) offline`;

    document.getElementById('kpi-scans').textContent = String(kpis.scans_today);
    document.getElementById('kpi-scans-sub').textContent = kpis.last_scan_at
      ? `Last tap ${timeAgo(kpis.last_scan_at)}`
      : 'No scans yet';

    document.getElementById('kpi-alerts').textContent = String(kpis.unknown_alerts);
    const alertsPill = document.getElementById('kpi-alerts-pill');
    const alertsSub = document.getElementById('kpi-alerts-sub');
    if (kpis.unknown_alerts > 0) {
      alertsPill.className = 'inline-flex items-center px-sm py-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-md';
      alertsPill.textContent = 'Action';
      alertsSub.className = 'font-label text-label-md text-on-warning-container';
      alertsSub.textContent = `${kpis.unknown_alerts} unregistered UID${kpis.unknown_alerts > 1 ? 's' : ''} tapped`;
    } else {
      alertsPill.className = 'inline-flex items-center px-sm py-xs rounded-full bg-success-container text-on-success-container font-label text-label-md';
      alertsPill.textContent = 'Clear';
      alertsSub.className = 'font-label text-label-md text-on-success-container';
      alertsSub.textContent = 'All tapped tags registered';
    }

    document.getElementById('view-all-logs-link').textContent = `View All ${kpis.total_logs} Scan Logs →`;
  }

  function renderLiveRooms() {
    const grid = document.getElementById('rooms-grid');
    const rooms = state.dashboard.rooms || [];
    const text = state.roomFilterText.toLowerCase();

    const html = rooms
      .map((room, idx) => {
        const isOnline = room.node?.status === 'online';
        const hasAlert = room.unknown_alert_count > 0 || !isOnline;
        const matchesTab = state.roomFilterTab === 'all' || (state.roomFilterTab === 'alerts' && hasAlert);
        const searchable = `${room.id} ${room.name} ${room.equipment.map((e) => `${e.name} ${e.asset_code} ${e.tag_uid}`).join(' ')}`.toLowerCase();
        const matchesText = !text || searchable.includes(text);
        const hiddenAttr = matchesTab && matchesText ? '' : 'hidden';

        const isLastWide = idx === 4;
        const badgeCls = getRoomBadgeClass(room.id);
        const topItems = room.equipment.slice(0, 3);
        const extraCount = Math.max(0, room.equipment.length - 3);

        let listHtml = '';
        if (isLastWide) {
          listHtml = `
            <ul class="grid grid-cols-1 sm:grid-cols-3 gap-md border-t border-border-subtle pt-md">
              ${
                topItems.length
                  ? topItems
                      .map(
                        (eq) => `
                  <li data-equipment-id="${escapeHtml(eq.id)}" class="eq-quick-item cursor-pointer flex items-center justify-between gap-sm bg-canvas px-md py-sm rounded-md border border-border-subtle hover:border-primary transition-colors">
                    <div class="flex items-center gap-sm min-w-0">
                      <span class="w-1.5 h-1.5 rounded-full ${STATUS_DOT_MAP[eq.status] || 'bg-info'} shrink-0" aria-hidden="true"></span>
                      <span class="font-body text-body-md text-on-surface truncate">${escapeHtml(eq.name)}</span>
                    </div>
                    <span class="font-label text-label-md text-on-surface-muted tabular-nums shrink-0">${escapeHtml(timeAgo(eq.last_scanned_at))}</span>
                  </li>`
                      )
                      .join('')
                  : '<li class="font-label text-label-md text-on-surface-muted col-span-3">No equipment currently in this room.</li>'
              }
            </ul>
            ${extraCount > 0 ? `<p class="font-label text-label-md text-on-surface-muted pt-sm">+${extraCount} more item${extraCount > 1 ? 's' : ''} in room</p>` : ''}
          `;
        } else {
          listHtml = `
            <ul class="flex flex-col gap-sm border-t border-border-subtle pt-md">
              ${
                topItems.length
                  ? topItems
                      .map(
                        (eq) => `
                  <li data-equipment-id="${escapeHtml(eq.id)}" class="eq-quick-item cursor-pointer flex items-center justify-between gap-sm hover:bg-canvas rounded-sm px-xs py-xs -mx-xs transition-colors">
                    <div class="flex items-center gap-sm min-w-0">
                      <span class="w-1.5 h-1.5 rounded-full ${STATUS_DOT_MAP[eq.status] || 'bg-info'} shrink-0" aria-hidden="true"></span>
                      <span class="font-body text-body-md text-on-surface truncate">${escapeHtml(eq.name)}</span>
                    </div>
                    <span class="font-label text-label-md ${timeAgo(eq.last_scanned_at) === 'Just now' ? 'text-primary' : 'text-on-surface-muted'} tabular-nums shrink-0">${escapeHtml(timeAgo(eq.last_scanned_at))}</span>
                  </li>`
                      )
                      .join('')
                  : '<li class="font-label text-label-md text-on-surface-muted">No equipment currently in room.</li>'
              }
              ${extraCount > 0 ? `<li class="font-label text-label-md text-on-surface-muted pt-xs">+${extraCount} more item${extraCount > 1 ? 's' : ''} in room</li>` : ''}
            </ul>
          `;
        }

        const alertPill =
          room.unknown_alert_count > 0
            ? `<span class="inline-flex items-center px-sm py-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-md">${room.unknown_alert_count} Unknown Tap</span>`
            : !isOnline
            ? `<span class="inline-flex items-center px-sm py-xs rounded-full bg-error-container text-on-error-container font-label text-label-md">Node Offline</span>`
            : '';

        return `
          <article id="card-${escapeHtml(room.id)}" ${hiddenAttr} data-room-id="${escapeHtml(room.id)}" class="room-card ${isLastWide ? 'md:col-span-2' : ''} bg-surface border border-border-subtle rounded-lg p-lg flex flex-col justify-between gap-base h-full transition-colors duration-surface-enter">
            <div>
              <header class="flex items-start justify-between gap-sm mb-md">
                <div class="flex flex-col gap-xs">
                  <div class="flex items-center gap-sm">
                    <span class="w-2 h-2 rounded-full ${isOnline ? 'bg-success' : 'bg-error'}" title="${isOnline ? 'ESP32 Online' : 'ESP32 Offline'}" aria-hidden="true"></span>
                    <h3 class="font-headline text-headline-md text-on-surface">${escapeHtml(room.shortName)} — ${escapeHtml(room.name)}</h3>
                  </div>
                  <div class="flex items-center gap-sm flex-wrap">
                    <span class="font-mono text-mono-sm text-on-surface-muted">${escapeHtml(room.id)}</span>
                    ${alertPill}
                  </div>
                </div>
                <span class="inline-flex items-center px-md py-xs rounded-full border ${badgeCls} font-label text-label-md tabular-nums shrink-0">${room.equipment_count} Item${room.equipment_count === 1 ? '' : 's'}</span>
              </header>
              ${listHtml}
            </div>
            <footer class="flex items-center justify-between pt-sm border-t border-border-subtle">
              <span class="font-label text-label-md text-on-surface-muted tabular-nums">Last scan ${escapeHtml(timeAgo(room.last_scan_at))}</span>
              <a href="#esp32-nodes/${escapeHtml(room.id)}" class="font-body text-body-strong text-primary hover:text-primary-hover inline-flex items-center gap-xs">
                <span>Open Room</span>
                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
              </a>
            </footer>
          </article>
        `;
      })
      .join('');

    grid.innerHTML = html;

    grid.querySelectorAll('.eq-quick-item').forEach((el) => {
      el.addEventListener('click', () => openDrawer(el.dataset.equipmentId));
    });
  }

  function renderLiveScanFeed() {
    const feed = document.getElementById('live-scan-feed');
    const logs = (state.dashboard.recent_logs || []).slice(0, 8);

    if (!logs.length) {
      feed.innerHTML = '<li class="p-md text-body-md text-on-surface-muted">No scan events recorded yet.</li>';
      return;
    }

    feed.innerHTML = logs
      .map((log, i) => {
        if (log.event_type === 'unregistered' && !log.resolved) {
          return `
            <li class="p-md rounded-md border border-warning bg-warning-container flex flex-col gap-sm">
              <div class="flex items-center justify-between gap-sm">
                <span class="font-body text-body-strong text-on-warning-container">Unknown Tag</span>
                <span class="font-label text-label-md text-on-warning-container tabular-nums shrink-0">${escapeHtml(timeAgo(log.timestamp))}</span>
              </div>
              <div class="flex items-center justify-between gap-sm">
                <span class="font-mono text-mono-sm text-on-warning-container">${escapeHtml(log.tag_uid)}</span>
                <span class="font-mono text-mono-sm text-on-warning-container">Tapped at ${escapeHtml(log.room_id)}</span>
              </div>
              <button type="button" data-register-uid="${escapeHtml(log.tag_uid)}" data-register-room="${escapeHtml(log.room_id)}" class="register-unknown-btn w-full py-xs px-md rounded-md bg-surface border border-warning text-on-warning-container hover:bg-canvas font-body text-body-strong transition-colors duration-state-change">
                Register Tag
              </button>
            </li>
          `;
        }

        const badgeCls = getRoomBadgeClass(log.room_id);
        const routeLabel =
          log.event_type === 'transfer' && log.previous_room_id && log.previous_room_id !== log.room_id
            ? `${log.previous_room_id} → ${log.room_id}`
            : log.event_type === 'registered'
            ? `Registered • ${log.room_id}`
            : `Checked in • ${log.room_id}`;

        return `
          <li class="p-md rounded-md border border-border-subtle ${i === 0 ? 'bg-canvas' : 'bg-surface'} flex flex-col gap-xs">
            <div class="flex items-center justify-between gap-sm">
              <span class="font-body text-body-strong text-on-surface truncate">${escapeHtml(log.equipment_name || 'Unknown Tag')}</span>
              <span class="font-label text-label-md text-on-surface-muted tabular-nums shrink-0">${escapeHtml(timeAgo(log.timestamp))}</span>
            </div>
            <div class="flex items-center justify-between gap-sm">
              <span class="font-mono text-mono-sm text-on-surface-muted">${escapeHtml(log.tag_uid)}</span>
              <span class="inline-flex items-center gap-xs px-sm py-xs rounded-full border ${badgeCls} font-mono text-mono-sm">${escapeHtml(routeLabel)}</span>
            </div>
          </li>
        `;
      })
      .join('');

    feed.querySelectorAll('.register-unknown-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openModal({ prefillUid: btn.dataset.registerUid, prefillRoom: btn.dataset.registerRoom });
      });
    });
  }

  function renderEquipmentLocator() {
    const tbody = document.getElementById('locator-table-body');
    const q = document.getElementById('locator-search').value.trim().toLowerCase();
    const roomFilter = document.getElementById('locator-room-filter').value;
    const catFilter = document.getElementById('locator-category-filter').value;
    const statusFilter = document.getElementById('locator-status-filter').value;

    const items = (state.dashboard.equipment || []).filter((eq) => {
      const matchesQ =
        !q ||
        eq.name.toLowerCase().includes(q) ||
        eq.asset_code.toLowerCase().includes(q) ||
        eq.tag_uid.toLowerCase().includes(q) ||
        eq.tag_uid.replace(/:/g, '').toLowerCase().includes(q.replace(/:/g, ''));
      const matchesRoom = roomFilter === 'ALL' || eq.current_room_id === roomFilter;
      const matchesCat = catFilter === 'ALL' || eq.category === catFilter;
      const matchesStatus = statusFilter === 'ALL' || eq.status === statusFilter;
      return matchesQ && matchesRoom && matchesCat && matchesStatus;
    });

    document.getElementById('locator-count').textContent = `${items.length} item${items.length === 1 ? '' : 's'}`;

    if (!items.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="px-lg py-xl text-center text-body-md text-on-surface-muted">No equipment matches the selected filters.</td></tr>';
      return;
    }

    tbody.innerHTML = items
      .map((eq) => {
        const roomCls = getRoomBadgeClass(eq.current_room_id);
        const statusCls = STATUS_BADGE_MAP[eq.status] || 'bg-surface-subtle text-on-surface';
        return `
          <tr data-id="${escapeHtml(eq.id)}" class="locator-row hover:bg-canvas cursor-pointer transition-colors">
            <td class="px-lg py-md font-body text-body-strong text-on-surface">${escapeHtml(eq.name)}</td>
            <td class="px-lg py-md font-mono text-mono-sm text-on-surface-muted">${escapeHtml(eq.asset_code)}</td>
            <td class="px-lg py-md font-mono text-mono-sm text-on-surface">${escapeHtml(eq.tag_uid)}</td>
            <td class="px-lg py-md font-body text-body-md text-on-surface-muted">${escapeHtml(eq.category)}</td>
            <td class="px-lg py-md">
              <span class="inline-flex items-center px-sm py-xs rounded-full border ${roomCls} font-label text-label-md">${escapeHtml(eq.current_room_id)} (${escapeHtml(getRoomName(eq.current_room_id))})</span>
            </td>
            <td class="px-lg py-md">
              <span class="inline-flex items-center px-sm py-xs rounded-full ${statusCls} font-label text-label-md">${escapeHtml(eq.status)}</span>
            </td>
            <td class="px-lg py-md font-label text-label-md text-on-surface-muted tabular-nums">${escapeHtml(timeAgo(eq.last_scanned_at))}</td>
            <td class="px-lg py-md text-right">
              <button type="button" data-edit-id="${escapeHtml(eq.id)}" class="edit-eq-btn font-label text-label-md text-primary hover:underline mr-md">Edit</button>
              <button type="button" data-view-id="${escapeHtml(eq.id)}" class="view-eq-btn font-label text-label-md text-on-surface-muted hover:text-on-surface">Details</button>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.locator-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.edit-eq-btn')) {
          e.stopPropagation();
          const eq = state.dashboard.equipment.find((x) => x.id === e.target.closest('.edit-eq-btn').dataset.editId);
          if (eq) openModal({ editItem: eq });
          return;
        }
        openDrawer(row.dataset.id);
      });
    });
  }

  function renderEsp32Nodes() {
    const rooms = state.dashboard.rooms || [];
    const offlineRooms = rooms.filter((r) => r.node?.status !== 'online');
    const banner = document.getElementById('nodes-offline-banner');
    if (offlineRooms.length > 0) {
      banner.hidden = false;
      document.getElementById('nodes-offline-text').textContent = `Offline node(s): ${offlineRooms.map((r) => `${r.id} (${r.name})`).join(', ')} — no heartbeat for > 2 minutes.`;
    } else {
      banner.hidden = true;
    }

    const grid = document.getElementById('nodes-grid');
    grid.innerHTML = rooms
      .map((room) => {
        const node = room.node || {};
        const isOnline = node.status === 'online';
        const badgeCls = getRoomBadgeClass(room.id);
        return `
          <article id="node-card-${escapeHtml(room.id)}" class="bg-surface border ${isOnline ? 'border-border-subtle' : 'border-error-border'} rounded-lg p-xl flex flex-col gap-base transition-colors">
            <header class="flex items-start justify-between gap-md border-b border-border-subtle pb-md">
              <div>
                <div class="flex items-center gap-sm">
                  <span class="w-2.5 h-2.5 rounded-full ${isOnline ? 'bg-success' : 'bg-error'}" aria-hidden="true"></span>
                  <h3 class="font-headline text-headline-md text-on-surface">${escapeHtml(room.shortName)} — ${escapeHtml(room.name)}</h3>
                </div>
                <span class="font-mono text-mono-sm text-on-surface-muted">${escapeHtml(room.id)} • RC522 13.56 MHz</span>
              </div>
              <span class="inline-flex items-center px-md py-xs rounded-full font-label text-label-md ${isOnline ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container'}">
                ${isOnline ? 'Online' : 'Offline'}
              </span>
            </header>

            <dl class="grid grid-cols-2 sm:grid-cols-4 gap-md bg-canvas p-md rounded-md border border-border-subtle">
              <div>
                <dt class="font-label text-label-sm text-on-surface-muted">IP Address</dt>
                <dd class="font-mono text-mono-sm text-on-surface mt-xs">${escapeHtml(node.ip || '—')}</dd>
              </div>
              <div>
                <dt class="font-label text-label-sm text-on-surface-muted">Wi-Fi RSSI</dt>
                <dd class="font-mono text-mono-sm text-on-surface mt-xs">${node.rssi != null ? `${node.rssi} dBm` : '—'}</dd>
              </div>
              <div>
                <dt class="font-label text-label-sm text-on-surface-muted">RC522 FW</dt>
                <dd class="font-mono text-mono-sm text-on-surface mt-xs">${escapeHtml(node.rc522_fw || '—')}</dd>
              </div>
              <div>
                <dt class="font-label text-label-sm text-on-surface-muted">Heartbeat</dt>
                <dd class="font-label text-label-md text-on-surface mt-xs tabular-nums">${escapeHtml(timeAgo(node.last_heartbeat))}</dd>
              </div>
            </dl>

            <div class="flex flex-col gap-sm">
              <div class="flex items-center justify-between">
                <span class="font-label text-label-md text-on-surface-muted">Equipment Currently in Room</span>
                <span class="inline-flex items-center px-sm py-xs rounded-full border ${badgeCls} font-label text-label-sm tabular-nums">${room.equipment_count} Items</span>
              </div>
              <ul class="divide-y divide-border-subtle border border-border-subtle rounded-md max-h-56 overflow-y-auto">
                ${
                  room.equipment.length
                    ? room.equipment
                        .map(
                          (eq) => `
                    <li data-equipment-id="${escapeHtml(eq.id)}" class="node-eq-item cursor-pointer px-md py-sm flex items-center justify-between gap-sm hover:bg-canvas">
                      <div class="min-w-0">
                        <div class="font-body text-body-md text-on-surface truncate">${escapeHtml(eq.name)}</div>
                        <div class="font-mono text-mono-sm text-on-surface-muted">${escapeHtml(eq.asset_code)} • ${escapeHtml(eq.tag_uid)}</div>
                      </div>
                      <span class="font-label text-label-md text-on-surface-muted shrink-0">${escapeHtml(timeAgo(eq.last_scanned_at))}</span>
                    </li>`
                        )
                        .join('')
                    : '<li class="px-md py-md text-body-md text-on-surface-muted">No equipment assigned to this room.</li>'
                }
              </ul>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('.node-eq-item').forEach((el) => {
      el.addEventListener('click', () => openDrawer(el.dataset.equipmentId));
    });
  }

  function renderLogsTable() {
    const tbody = document.getElementById('logs-table-body');
    const logs = state.logs || [];
    if (!logs.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="px-lg py-xl text-center text-body-md text-on-surface-muted">No movement logs match the current filters.</td></tr>';
      return;
    }

    tbody.innerHTML = logs
      .map((l) => {
        const typeBadge =
          l.event_type === 'unregistered'
            ? 'bg-warning-container text-on-warning-container'
            : l.event_type === 'transfer'
            ? 'bg-info-container text-on-info-container'
            : l.event_type === 'registered'
            ? 'bg-primary-container text-on-primary-container'
            : 'bg-success-container text-on-success-container';

        const movementText =
          l.event_type === 'transfer' && l.previous_room_id && l.previous_room_id !== l.room_id
            ? `${l.previous_room_id} → ${l.room_id}`
            : l.event_type === 'unregistered'
            ? `Tapped at ${l.room_id}`
            : `Checked in • ${l.room_id}`;

        const actionHtml =
          l.event_type === 'unregistered' && !l.resolved
            ? `<button type="button" data-register-uid="${escapeHtml(l.tag_uid)}" data-register-room="${escapeHtml(l.room_id)}" class="log-register-btn px-sm py-xs rounded-md border border-warning bg-warning-container text-on-warning-container font-label text-label-md">Register Tag</button>`
            : l.equipment_id
            ? `<button type="button" data-eq-id="${escapeHtml(l.equipment_id)}" class="log-view-btn font-label text-label-md text-primary hover:underline">View Asset</button>`
            : '<span class="font-label text-label-md text-on-surface-muted">—</span>';

        return `
          <tr class="hover:bg-canvas">
            <td class="px-lg py-md font-label text-label-md text-on-surface-muted tabular-nums whitespace-nowrap">${escapeHtml(formatTimestamp(l.timestamp))}</td>
            <td class="px-lg py-md font-body text-body-strong text-on-surface">${escapeHtml(l.equipment_name || 'Unregistered Tag')}</td>
            <td class="px-lg py-md font-mono text-mono-sm text-on-surface">${escapeHtml(l.tag_uid)}</td>
            <td class="px-lg py-md font-mono text-mono-sm text-on-surface">${escapeHtml(movementText)}</td>
            <td class="px-lg py-md"><span class="inline-flex items-center px-sm py-xs rounded-full ${typeBadge} font-label text-label-md capitalize">${escapeHtml(l.event_type)}</span></td>
            <td class="px-lg py-md text-right">${actionHtml}</td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.log-register-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openModal({ prefillUid: btn.dataset.registerUid, prefillRoom: btn.dataset.registerRoom });
      });
    });
    tbody.querySelectorAll('.log-view-btn').forEach((btn) => {
      btn.addEventListener('click', () => openDrawer(btn.dataset.eqId));
    });
  }

  function renderSettings() {
    const fields = document.getElementById('rooms-settings-fields');
    const rooms = state.dashboard.rooms || [];
    fields.innerHTML = rooms
      .map(
        (r) => `
      <label class="flex items-center gap-md">
        <span class="font-mono text-mono-sm text-on-surface-muted w-20 shrink-0">${escapeHtml(r.id)}</span>
        <input type="text" data-room-input="${escapeHtml(r.id)}" value="${escapeHtml(r.name)}" required class="flex-1 rounded-md border border-border-subtle bg-surface px-md py-sm text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary">
      </label>`
      )
      .join('');

    document.getElementById('pref-toast-scan').checked = state.prefs.toastOnScan;
    document.getElementById('pref-flash-room').checked = state.prefs.flashRoomOnScan;
    document.getElementById('pref-unknown-alert').checked = state.prefs.alertOnUnknown;
    document.getElementById('api-url-display').value = `${window.location.origin}/api/scan`;
  }

  // ==================== DRAWER & MODAL ====================
  async function openDrawer(equipmentId) {
    try {
      const { equipment: eq, timeline } = await apiFetch(`/api/equipment/${equipmentId}`);
      state.drawerEquipmentId = eq.id;
      document.getElementById('drawer-asset-code').textContent = eq.asset_code;
      document.getElementById('drawer-asset-name').textContent = eq.name;
      document.getElementById('drawer-uid').textContent = eq.tag_uid;
      document.getElementById('drawer-status').textContent = eq.status;
      document.getElementById('drawer-room').textContent = `${eq.current_room_id} (${getRoomName(eq.current_room_id)})`;
      document.getElementById('drawer-category').textContent = eq.category;

      const list = document.getElementById('drawer-timeline');
      list.innerHTML = timeline.length
        ? timeline
            .slice(0, 15)
            .map((t) => {
              const label =
                t.event_type === 'transfer' && t.previous_room_id !== t.room_id
                  ? `Moved ${t.previous_room_id} → ${t.room_id}`
                  : t.event_type === 'registered'
                  ? `Registered in ${t.room_id}`
                  : `Scanned at ${t.room_id}`;
              return `
                <li class="p-md rounded-md border border-border-subtle bg-canvas flex items-center justify-between gap-sm">
                  <span class="font-body text-body-md text-on-surface">${escapeHtml(label)}</span>
                  <span class="font-label text-label-md text-on-surface-muted tabular-nums">${escapeHtml(timeAgo(t.timestamp))}</span>
                </li>
              `;
            })
            .join('')
        : '<li class="text-body-md text-on-surface-muted">No movement history recorded.</li>';

      document.getElementById('asset-drawer-backdrop').hidden = false;
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function closeDrawer() {
    document.getElementById('asset-drawer-backdrop').hidden = true;
    state.drawerEquipmentId = null;
  }

  function openModal({ prefillUid = '', prefillRoom = '', editItem = null } = {}) {
    const modal = document.getElementById('register-modal');
    const errBox = document.getElementById('modal-error');
    errBox.hidden = true;
    errBox.textContent = '';

    if (editItem) {
      document.getElementById('register-modal-title').textContent = 'Edit Equipment';
      document.getElementById('modal-submit-btn').textContent = 'Update Equipment';
      document.getElementById('modal-edit-id').value = editItem.id;
      document.getElementById('modal-eq-name').value = editItem.name;
      document.getElementById('modal-asset-code').value = editItem.asset_code;
      document.getElementById('modal-category').value = editItem.category;
      document.getElementById('modal-status').value = editItem.status;
      document.getElementById('modal-room').value = editItem.current_room_id;
      document.getElementById('modal-rfid-uid').value = editItem.tag_uid;
    } else {
      document.getElementById('register-modal-title').textContent = 'Register Equipment & RFID Tag';
      document.getElementById('modal-submit-btn').textContent = 'Save Equipment';
      document.getElementById('modal-edit-id').value = '';
      document.getElementById('register-form').reset();
      if (prefillUid) document.getElementById('modal-rfid-uid').value = prefillUid;
      if (prefillRoom) document.getElementById('modal-room').value = prefillRoom;
    }

    stopEsp32ScanListen();
    modal.hidden = false;
  }

  function closeModal() {
    document.getElementById('register-modal').hidden = true;
    stopEsp32ScanListen();
  }

  function stopEsp32ScanListen() {
    state.listeningForScanUid = false;
    document.getElementById('esp32-scan-hint').hidden = true;
    document.getElementById('esp32-scan-label').textContent = 'Scan from ESP32';
  }

  // ==================== TOASTS ====================
  function showToast(message, variant = 'info', action = null) {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    const styleMap = {
      info: 'bg-surface border-primary text-on-surface',
      warning: 'bg-warning-container border-warning text-on-warning-container',
      error: 'bg-error-container border-error-border text-on-error-container',
      success: 'bg-success-container border-success text-on-success-container',
    };
    el.className = `pointer-events-auto p-md rounded-lg border shadow-lg flex items-center justify-between gap-md ${styleMap[variant] || styleMap.info}`;
    el.innerHTML = `
      <span class="font-body text-body-md">${escapeHtml(message)}</span>
      ${action ? `<button type="button" class="toast-action shrink-0 px-sm py-xs rounded-md bg-surface border border-current font-label text-label-md">${escapeHtml(action.label)}</button>` : ''}
    `;
    if (action) {
      el.querySelector('.toast-action').addEventListener('click', () => {
        action.onClick();
        el.remove();
      });
    }
    container.appendChild(el);
    setTimeout(() => el.remove(), 5000);
  }

  function flashRoomCard(roomId) {
    if (!state.prefs.flashRoomOnScan) return;
    const card = document.getElementById(`card-${roomId}`);
    if (!card) return;
    card.classList.remove('room-flash');
    void card.offsetWidth;
    card.classList.add('room-flash');
  }

  // ==================== SSE LIVE STREAM ====================
  function connectSse() {
    const pill = document.getElementById('sse-status-pill');
    const dot = document.getElementById('sse-status-dot');
    const txt = document.getElementById('sse-status-text');

    const es = new EventSource('/api/events');

    es.addEventListener('connected', () => {
      pill.className = 'hidden sm:inline-flex items-center gap-xs px-md py-xs rounded-full bg-success-container text-on-success-container font-label text-label-md';
      dot.className = 'w-1.5 h-1.5 rounded-full bg-success';
      txt.textContent = 'Live • Synced';
    });

    es.onerror = () => {
      pill.className = 'hidden sm:inline-flex items-center gap-xs px-md py-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-md';
      dot.className = 'w-1.5 h-1.5 rounded-full bg-warning';
      txt.textContent = 'Reconnecting...';
    };

    es.addEventListener('scan', async (e) => {
      const payload = JSON.parse(e.data);
      const scannedUid = payload.log?.tag_uid || payload.tag_uid;

      if (state.listeningForScanUid && scannedUid) {
        document.getElementById('modal-rfid-uid').value = scannedUid;
        stopEsp32ScanListen();
        showToast(`Captured RFID UID ${scannedUid} from ${payload.room?.id || 'ESP32'}`, 'success');
      }

      await loadDashboard();
      if (payload.room?.id) {
        flashRoomCard(payload.room.id);
      }

      if (payload.kind === 'unregistered') {
        if (state.prefs.alertOnUnknown) {
          showToast(`Unknown RFID tag ${scannedUid} tapped at ${payload.room?.id}`, 'warning', {
            label: 'Register',
            onClick: () => openModal({ prefillUid: scannedUid, prefillRoom: payload.room?.id }),
          });
        }
      } else if (state.prefs.toastOnScan && payload.equipment) {
        const prev = payload.log?.previous_room_id;
        const curr = payload.room?.id;
        const msg =
          prev && prev !== curr
            ? `${payload.equipment.name} moved ${prev} → ${curr}`
            : `${payload.equipment.name} scanned in ${curr}`;
        showToast(msg, 'info');
      }
    });

    es.addEventListener('heartbeat', () => {
      loadDashboard();
    });

    es.addEventListener('equipment_updated', () => {
      loadDashboard();
    });

    es.addEventListener('room_updated', () => {
      loadDashboard();
    });
  }

  // ==================== EVENT LISTENERS ====================
  function openMobileMenu() {
    document.getElementById('app-sidebar').classList.remove('-translate-x-full');
    document.getElementById('mobile-sidebar-backdrop').hidden = false;
  }
  function closeMobileMenu() {
    document.getElementById('app-sidebar').classList.add('-translate-x-full');
    document.getElementById('mobile-sidebar-backdrop').hidden = true;
  }

  function bindEvents() {
    window.addEventListener('hashchange', applyRoute);
    document.getElementById('mobile-menu-btn').addEventListener('click', openMobileMenu);
    document.getElementById('close-mobile-menu-btn').addEventListener('click', closeMobileMenu);
    document.getElementById('mobile-sidebar-backdrop').addEventListener('click', closeMobileMenu);

    // Global Quick-Locate Search
    const searchInput = document.getElementById('global-search-input');
    const searchResults = document.getElementById('global-search-results');
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      if (!q || !state.dashboard) {
        searchResults.hidden = true;
        return;
      }
      const matches = state.dashboard.equipment.filter(
        (eq) =>
          eq.name.toLowerCase().includes(q) ||
          eq.asset_code.toLowerCase().includes(q) ||
          eq.tag_uid.toLowerCase().includes(q) ||
          eq.tag_uid.replace(/:/g, '').toLowerCase().includes(q.replace(/:/g, ''))
      );
      if (!matches.length) {
        searchResults.innerHTML = '<div class="p-md text-body-md text-on-surface-muted">No matching equipment found.</div>';
      } else {
        searchResults.innerHTML = matches
          .slice(0, 8)
          .map(
            (m) => `
          <button type="button" data-eq-id="${escapeHtml(m.id)}" class="search-match-btn w-full text-left flex items-center justify-between gap-md p-md hover:bg-surface-subtle transition-colors duration-state-change">
            <div class="min-w-0">
              <div class="font-body text-body-strong text-on-surface truncate">${escapeHtml(m.name)}</div>
              <div class="font-mono text-mono-sm text-on-surface-muted">${escapeHtml(m.asset_code)} • ${escapeHtml(m.tag_uid)} • ${escapeHtml(timeAgo(m.last_scanned_at))}</div>
            </div>
            <span class="inline-flex items-center px-md py-xs rounded-full border ${getRoomBadgeClass(m.current_room_id)} font-label text-label-md shrink-0">${escapeHtml(m.current_room_id)} (${escapeHtml(getRoomName(m.current_room_id))})</span>
          </button>`
          )
          .join('');
        searchResults.querySelectorAll('.search-match-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            searchResults.hidden = true;
            openDrawer(btn.dataset.eqId);
          });
        });
      }
      searchResults.hidden = false;
    });
    document.addEventListener('click', (e) => {
      if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
        searchResults.hidden = true;
      }
    });

    // Bell button -> Movement Logs filtered to unregistered or Live Rooms Alerts
    document.getElementById('alert-bell-btn').addEventListener('click', () => {
      document.getElementById('logs-type-filter').value = 'unregistered';
      navigateTo('movement-logs');
    });

    // Live Rooms filters
    document.querySelectorAll('.room-filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.roomFilterTab = btn.dataset.roomFilter;
        document.querySelectorAll('.room-filter-btn').forEach((b) => {
          b.className =
            b === btn
              ? 'room-filter-btn px-md py-xs rounded-full bg-primary text-on-primary font-label text-label-md transition-colors duration-state-change'
              : 'room-filter-btn px-md py-xs rounded-full bg-surface border border-border-subtle text-on-surface-muted hover:text-on-surface font-label text-label-md transition-colors duration-state-change';
        });
        renderLiveRooms();
      });
    });
    document.getElementById('room-filter-input').addEventListener('input', (e) => {
      state.roomFilterText = e.target.value.trim();
      renderLiveRooms();
    });

    // Equipment Locator filters
    ['locator-search', 'locator-room-filter', 'locator-category-filter', 'locator-status-filter'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderEquipmentLocator);
      document.getElementById(id).addEventListener('change', renderEquipmentLocator);
    });

    // Movement Logs filters & CSV export
    ['logs-search', 'logs-room-filter', 'logs-type-filter'].forEach((id) => {
      document.getElementById(id).addEventListener('input', loadLogs);
      document.getElementById(id).addEventListener('change', loadLogs);
    });
    document.getElementById('export-csv-btn').addEventListener('click', () => {
      const q = document.getElementById('logs-search').value.trim();
      const roomId = document.getElementById('logs-room-filter').value;
      const eventType = document.getElementById('logs-type-filter').value;
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (roomId && roomId !== 'ALL') params.set('room_id', roomId);
      if (eventType && eventType !== 'ALL') params.set('event_type', eventType);
      window.location.href = `/api/logs/export?${params.toString()}`;
    });

    // Drawer events
    document.getElementById('close-drawer-btn').addEventListener('click', closeDrawer);
    document.getElementById('asset-drawer-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'asset-drawer-backdrop') closeDrawer();
    });
    document.getElementById('drawer-edit-btn').addEventListener('click', () => {
      const eq = state.dashboard?.equipment?.find((x) => x.id === state.drawerEquipmentId);
      closeDrawer();
      if (eq) openModal({ editItem: eq });
    });
    document.getElementById('drawer-delete-btn').addEventListener('click', async () => {
      if (!state.drawerEquipmentId) return;
      try {
        await apiFetch(`/api/equipment/${state.drawerEquipmentId}`, { method: 'DELETE' });
        closeDrawer();
        showToast('Equipment deleted.', 'success');
        await loadDashboard();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Modal events
    document.getElementById('open-register-btn').addEventListener('click', () => openModal());
    document.getElementById('close-register-btn').addEventListener('click', closeModal);
    document.getElementById('cancel-register-btn').addEventListener('click', closeModal);
    document.getElementById('esp32-scan-toggle').addEventListener('click', () => {
      if (state.listeningForScanUid) {
        stopEsp32ScanListen();
      } else {
        state.listeningForScanUid = true;
        document.getElementById('esp32-scan-hint').hidden = false;
        document.getElementById('esp32-scan-label').textContent = 'Listening...';
      }
    });

    document.getElementById('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('modal-error');
      errBox.hidden = true;
      const editId = document.getElementById('modal-edit-id').value;
      const payload = {
        name: document.getElementById('modal-eq-name').value.trim(),
        asset_code: document.getElementById('modal-asset-code').value.trim(),
        category: document.getElementById('modal-category').value,
        status: document.getElementById('modal-status').value,
        current_room_id: document.getElementById('modal-room').value,
        tag_uid: document.getElementById('modal-rfid-uid').value.trim(),
      };

      try {
        if (editId) {
          await apiFetch(`/api/equipment/${editId}`, { method: 'PUT', body: JSON.stringify(payload) });
          showToast(`Updated ${payload.name}`, 'success');
        } else {
          await apiFetch('/api/equipment', { method: 'POST', body: JSON.stringify(payload) });
          showToast(`Registered ${payload.name}`, 'success');
        }
        closeModal();
        await loadDashboard();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.hidden = false;
      }
    });

    // Settings events
    document.getElementById('rooms-settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inputs = document.querySelectorAll('[data-room-input]');
      const rooms = [...inputs].map((inp) => ({ id: inp.dataset.roomInput, name: inp.value.trim() }));
      try {
        await apiFetch('/api/rooms', { method: 'PUT', body: JSON.stringify({ rooms }) });
        showToast('Room names updated.', 'success');
        await loadDashboard();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('simulate-tap-btn').addEventListener('click', async () => {
      const roomId = document.getElementById('sim-room-select').value || undefined;
      const unknown = document.getElementById('sim-type-select').value === 'unknown';
      try {
        await apiFetch('/api/simulate-scan', {
          method: 'POST',
          body: JSON.stringify({ room_id: roomId, unknown }),
        });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('pref-toast-scan').addEventListener('change', (e) => {
      state.prefs.toastOnScan = e.target.checked;
      savePrefs();
    });
    document.getElementById('pref-flash-room').addEventListener('change', (e) => {
      state.prefs.flashRoomOnScan = e.target.checked;
      savePrefs();
    });
    document.getElementById('pref-unknown-alert').addEventListener('change', (e) => {
      state.prefs.alertOnUnknown = e.target.checked;
      savePrefs();
    });

    document.getElementById('copy-api-url-btn').addEventListener('click', async () => {
      const val = document.getElementById('api-url-display').value;
      try {
        await navigator.clipboard.writeText(val);
        showToast('API endpoint copied to clipboard.', 'success');
      } catch {
        showToast('Could not copy automatically.', 'warning');
      }
    });
  }

  // ==================== INIT ====================
  bindEvents();
  applyRoute();
  loadDashboard().then(() => {
    connectSse();
  });
})();
