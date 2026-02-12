// ═══════════════════════════════════════════════════════════════
//  TimeFlow — Dashboard App
// ═══════════════════════════════════════════════════════════════

const STORAGE_KEY = 'timeflow_entries';
const CATEGORIES = ['work', 'learning', 'health', 'personal', 'sleep', 'break'];
const CAT_COLORS = {
    work: '#6366f1', learning: '#f59e0b', health: '#10b981',
    personal: '#ec4899', sleep: '#8b5cf6', break: '#64748b',
};

// ─── State ───────────────────────────────────────────────────
let timerInterval = null;
let startTime = null;
let selectedCategory = 'work';
let calYear, calMonth, selectedCalDay = null;
let currentPeriod = 'daily';
let reviewWeekOffset = 0;
let notificationsEnabled = false;
let notifCheckInterval = null;

// ─── Helpers ─────────────────────────────────────────────────
const pad = n => String(n).padStart(2, '0');
const $ = id => document.getElementById(id);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function formatDuration(ms) {
    const s = Math.floor(ms / 1000);
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function formatShort(ms) {
    const m = Math.floor(ms / 60000);
    const h = Math.floor(m / 60);
    return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
}

function formatTime(d) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function todayKey() { return new Date().toISOString().slice(0, 10); }

function dateLabel(key) {
    const t = todayKey();
    if (key === t) return 'Today';
    const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    if (key === y) return 'Yesterday';
    return new Date(key + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function escapeHtml(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

function getWeekDates(offset) {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((dayOfWeek + 6) % 7) + (offset * 7));
    monday.setHours(0, 0, 0, 0);
    const days = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        days.push(d.toISOString().slice(0, 10));
    }
    return days;
}

// ─── Storage ─────────────────────────────────────────────────
function loadEntries() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
    catch { return []; }
}

function saveEntries(entries) { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); }

function addEntry(entry) {
    const entries = loadEntries();
    entries.unshift(entry);
    saveEntries(entries);
    localStorage.setItem('timeflow_last_entry', String(Date.now()));
}

function deleteEntry(id) {
    saveEntries(loadEntries().filter(e => e.id !== id));
    renderAll();
}

window.deleteEntry = deleteEntry;

function entriesForDate(dateKey) {
    return loadEntries().filter(e => e.date === dateKey);
}

function entriesForDates(dateKeys) {
    const set = new Set(dateKeys);
    return loadEntries().filter(e => set.has(e.date));
}

function getTotals(entries) {
    const totals = {};
    let grand = 0;
    entries.forEach(e => {
        totals[e.category] = (totals[e.category] || 0) + e.duration;
        grand += e.duration;
    });
    return { totals, grand };
}

function getTagTotals(entries) {
    const tags = {};
    entries.forEach(e => {
        if (e.tag) {
            const key = `${e.category}::${e.tag}`;
            tags[key] = (tags[key] || 0) + e.duration;
        }
    });
    return tags;
}

// ═══════════════════════════════════════════════════════════════
//  THEME TOGGLE
// ═══════════════════════════════════════════════════════════════
function getTheme() { return localStorage.getItem('timeflow_theme') || 'dark'; }

function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('timeflow_theme', theme);
    $('themeIconDark').style.display = theme === 'dark' ? 'block' : 'none';
    $('themeIconLight').style.display = theme === 'light' ? 'block' : 'none';
}

$('themeToggle').addEventListener('click', () => {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
});

setTheme(getTheme());

// ═══════════════════════════════════════════════════════════════
//  NOTIFICATIONS
// ═══════════════════════════════════════════════════════════════
function getNotifPref() { return localStorage.getItem('timeflow_notif') === 'true'; }

function updateNotifUI() {
    $('notifIconOff').style.display = notificationsEnabled ? 'none' : 'block';
    $('notifIconOn').style.display = notificationsEnabled ? 'block' : 'none';
    $('notifToggle').classList.toggle('active', notificationsEnabled);
}

function startNotifCheck() {
    if (notifCheckInterval) clearInterval(notifCheckInterval);
    notifCheckInterval = setInterval(() => {
        if (!notificationsEnabled) return;
        const last = parseInt(localStorage.getItem('timeflow_last_entry') || '0');
        const elapsed = Date.now() - last;
        // Remind after 2 hours of no tracking
        if (elapsed > 2 * 3600000 && last > 0) {
            const hours = Math.floor(elapsed / 3600000);
            new Notification('TimeFlow Reminder', {
                body: `You haven't tracked anything in ${hours}h. What are you up to?`,
                icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">TF</text></svg>',
            });
            // Reset so we don't spam — set to now
            localStorage.setItem('timeflow_last_entry', String(Date.now()));
        }
    }, 10 * 60000); // Check every 10 minutes
}

async function toggleNotifications() {
    if (notificationsEnabled) {
        notificationsEnabled = false;
        localStorage.setItem('timeflow_notif', 'false');
        if (notifCheckInterval) clearInterval(notifCheckInterval);
    } else {
        if (!('Notification' in window)) {
            alert('Your browser doesn\'t support notifications');
            return;
        }
        let perm = Notification.permission;
        if (perm === 'default') {
            perm = await Notification.requestPermission();
        }
        if (perm === 'granted') {
            notificationsEnabled = true;
            localStorage.setItem('timeflow_notif', 'true');
            if (!localStorage.getItem('timeflow_last_entry')) {
                localStorage.setItem('timeflow_last_entry', String(Date.now()));
            }
            startNotifCheck();
        } else {
            alert('Notification permission denied. Enable it in your browser settings.');
        }
    }
    updateNotifUI();
}

$('notifToggle').addEventListener('click', toggleNotifications);

// Restore notif state
if (getNotifPref() && Notification.permission === 'granted') {
    notificationsEnabled = true;
    startNotifCheck();
}
updateNotifUI();

// ─── Analog Clock ────────────────────────────────────────────
const clockCanvas = $('clockCanvas');
const clockCtx = clockCanvas.getContext('2d');

function getThemeColors() {
    const s = getComputedStyle(document.documentElement);
    return {
        face: s.getPropertyValue('--clock-face').trim(),
        border: s.getPropertyValue('--clock-border').trim(),
        marker: s.getPropertyValue('--clock-marker').trim(),
        markerMinor: s.getPropertyValue('--clock-marker-minor').trim(),
        hand: s.getPropertyValue('--clock-hand').trim(),
        accent: s.getPropertyValue('--accent').trim(),
    };
}

function drawClock() {
    const now = new Date();
    const w = clockCanvas.width, h = clockCanvas.height;
    const cx = w / 2, cy = h / 2, r = Math.min(cx, cy) - 10;
    const c = getThemeColors();

    clockCtx.clearRect(0, 0, w, h);

    clockCtx.beginPath();
    clockCtx.arc(cx, cy, r, 0, Math.PI * 2);
    clockCtx.fillStyle = c.face;
    clockCtx.fill();
    clockCtx.strokeStyle = c.border;
    clockCtx.lineWidth = 2;
    clockCtx.stroke();

    for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI) / 6 - Math.PI / 2;
        const isMain = i % 3 === 0;
        const len = isMain ? 12 : 6;
        const start = r - len - 4;
        clockCtx.beginPath();
        clockCtx.moveTo(cx + Math.cos(angle) * start, cy + Math.sin(angle) * start);
        clockCtx.lineTo(cx + Math.cos(angle) * (r - 4), cy + Math.sin(angle) * (r - 4));
        clockCtx.strokeStyle = isMain ? c.marker : c.markerMinor;
        clockCtx.lineWidth = isMain ? 2.5 : 1.5;
        clockCtx.stroke();
    }

    const hr = now.getHours() % 12 + now.getMinutes() / 60;
    const hAngle = (hr * Math.PI) / 6 - Math.PI / 2;
    clockCtx.beginPath();
    clockCtx.moveTo(cx, cy);
    clockCtx.lineTo(cx + Math.cos(hAngle) * (r * 0.5), cy + Math.sin(hAngle) * (r * 0.5));
    clockCtx.strokeStyle = c.hand;
    clockCtx.lineWidth = 4;
    clockCtx.lineCap = 'round';
    clockCtx.stroke();

    const mAngle = (now.getMinutes() * Math.PI) / 30 - Math.PI / 2;
    clockCtx.beginPath();
    clockCtx.moveTo(cx, cy);
    clockCtx.lineTo(cx + Math.cos(mAngle) * (r * 0.72), cy + Math.sin(mAngle) * (r * 0.72));
    clockCtx.strokeStyle = c.hand;
    clockCtx.lineWidth = 2.5;
    clockCtx.stroke();

    const sAngle = (now.getSeconds() * Math.PI) / 30 - Math.PI / 2;
    clockCtx.beginPath();
    clockCtx.moveTo(cx, cy);
    clockCtx.lineTo(cx + Math.cos(sAngle) * (r * 0.78), cy + Math.sin(sAngle) * (r * 0.78));
    clockCtx.strokeStyle = c.accent;
    clockCtx.lineWidth = 1.5;
    clockCtx.stroke();

    clockCtx.beginPath();
    clockCtx.arc(cx, cy, 4, 0, Math.PI * 2);
    clockCtx.fillStyle = c.accent;
    clockCtx.fill();

    $('digitalTime').textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('dashboardDate').textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

// ─── Timer ───────────────────────────────────────────────────
const timerDisplay = $('timerDisplay');
const taskInput = $('taskInput');
const tagInput = $('tagInput');
const startBtn = $('startBtn');
const stopBtn = $('stopBtn');
const categoryBtns = document.querySelectorAll('#mainCategoryPicker .category-btn');

function startTimer() {
    startTime = Date.now();
    timerDisplay.classList.add('running');
    startBtn.disabled = true;
    stopBtn.disabled = false;
    taskInput.disabled = true;
    tagInput.disabled = true;
    categoryBtns.forEach(b => b.disabled = true);
    timerInterval = setInterval(() => {
        timerDisplay.textContent = formatDuration(Date.now() - startTime);
    }, 1000);
}

function stopTimer() {
    clearInterval(timerInterval);
    timerInterval = null;
    const end = Date.now();
    const dur = end - startTime;
    if (dur >= 5000) {
        const tag = tagInput.value.trim() || '';
        addEntry({
            id: crypto.randomUUID(),
            task: taskInput.value.trim() || 'Untitled task',
            category: selectedCategory,
            tag,
            start: startTime, end, duration: dur,
            date: new Date(startTime).toISOString().slice(0, 10),
        });
    }
    timerDisplay.textContent = '00:00:00';
    timerDisplay.classList.remove('running');
    startBtn.disabled = false;
    stopBtn.disabled = true;
    taskInput.disabled = false;
    tagInput.disabled = false;
    taskInput.value = '';
    tagInput.value = '';
    taskInput.focus();
    categoryBtns.forEach(b => b.disabled = false);
    startTime = null;
    renderAll();
}

startBtn.addEventListener('click', startTimer);
stopBtn.addEventListener('click', stopTimer);
taskInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !startBtn.disabled) startTimer(); });

categoryBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        categoryBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedCategory = btn.dataset.category;
    });
});

// ─── Navigation ──────────────────────────────────────────────
document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        $(btn.dataset.view + 'View').classList.add('active');
        renderAll();
    });
});

// ─── Manual Entry Modal ──────────────────────────────────────
const manualModal = $('manualModal');
const manualTask = $('manualTask');
const manualTag = $('manualTag');
const manualDate = $('manualDate');
const manualStart = $('manualStart');
const manualEnd = $('manualEnd');
const modalDurationHint = $('modalDurationHint');
const modalCategoryBtns = document.querySelectorAll('#modalCategoryPicker .category-btn');
let modalCategory = 'sleep';

function openManualModal() {
    manualDate.value = todayKey();
    manualTask.value = '';
    manualTag.value = '';
    manualStart.value = '23:00';
    manualEnd.value = '07:00';
    modalCategory = 'sleep';
    modalCategoryBtns.forEach(b => b.classList.toggle('active', b.dataset.category === 'sleep'));
    updateDurationHint();
    manualModal.classList.add('open');
    manualTask.focus();
}

function closeManualModal() { manualModal.classList.remove('open'); }

function updateDurationHint() {
    if (!manualStart.value || !manualEnd.value) { modalDurationHint.textContent = ''; return; }
    const [sh, sm] = manualStart.value.split(':').map(Number);
    const [eh, em] = manualEnd.value.split(':').map(Number);
    let startMin = sh * 60 + sm, endMin = eh * 60 + em;
    const nextDay = endMin <= startMin;
    if (nextDay) endMin += 1440;
    const dur = (endMin - startMin) * 60000;
    modalDurationHint.textContent = `Duration: ${formatShort(dur)}${nextDay ? ' (ends next day)' : ''}`;
}

function saveManualEntry() {
    const task = manualTask.value.trim() || 'Untitled task';
    const tag = manualTag.value.trim() || '';
    const dateStr = manualDate.value;
    if (!dateStr || !manualStart.value || !manualEnd.value) return;
    const [sh, sm] = manualStart.value.split(':').map(Number);
    const [eh, em] = manualEnd.value.split(':').map(Number);
    const s = new Date(`${dateStr}T${pad(sh)}:${pad(sm)}:00`);
    let e = new Date(`${dateStr}T${pad(eh)}:${pad(em)}:00`);
    if (e <= s) e = new Date(e.getTime() + 86400000);
    const dur = e.getTime() - s.getTime();
    if (dur < 60000) return;
    addEntry({ id: crypto.randomUUID(), task, category: modalCategory, tag, start: s.getTime(), end: e.getTime(), duration: dur, date: dateStr });
    closeManualModal();
    renderAll();
}

$('addManualBtn').addEventListener('click', openManualModal);
$('modalCancelBtn').addEventListener('click', closeManualModal);
$('modalSaveBtn').addEventListener('click', saveManualEntry);
manualModal.addEventListener('click', e => { if (e.target === manualModal) closeManualModal(); });
manualTask.addEventListener('keydown', e => { if (e.key === 'Enter') saveManualEntry(); });
manualStart.addEventListener('input', updateDurationHint);
manualEnd.addEventListener('input', updateDurationHint);
modalCategoryBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        modalCategoryBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        modalCategory = btn.dataset.category;
    });
});

// ─── Clear Day ───────────────────────────────────────────────
$('clearDayBtn').addEventListener('click', () => {
    if (confirm('Clear all entries for today?')) {
        saveEntries(loadEntries().filter(e => e.date !== todayKey()));
        renderAll();
    }
});

// ═══════════════════════════════════════════════════════════════
//  RENDER HELPERS
// ═══════════════════════════════════════════════════════════════
function renderEntryHtml(e, showDelete) {
    const tagChip = e.tag ? `<span class="entry-tag">${escapeHtml(e.tag)}</span>` : '';
    const delBtn = showDelete ? `<button class="delete-btn" onclick="deleteEntry('${e.id}')" title="Delete">&times;</button>` : '';
    return `<div class="log-entry">
        <div class="cat-dot" data-category="${e.category}"></div>
        <div class="entry-info">
            <div class="entry-task">${escapeHtml(e.task)}${tagChip}</div>
            <div class="entry-time-range">${formatTime(new Date(e.start))} — ${formatTime(new Date(e.end))}</div>
        </div>
        <div class="entry-duration">${formatShort(e.duration)}</div>
        ${delBtn}
    </div>`;
}

// ═══════════════════════════════════════════════════════════════
//  RENDER: Dashboard
// ═══════════════════════════════════════════════════════════════
function renderDashboard() {
    const entries = entriesForDate(todayKey());
    const { totals, grand } = getTotals(entries);

    $('qsTotalTime').textContent = formatShort(grand);
    $('qsEntries').textContent = entries.length;
    const top = Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
    $('qsTopCategory').textContent = top ? cap(top[0]) : '—';

    const bar = $('breakdownBar');
    bar.innerHTML = grand === 0 ? '' : Object.entries(totals).sort((a, b) => b[1] - a[1])
        .map(([c, d]) => `<div class="segment" data-category="${c}" style="width:${(d/grand*100).toFixed(1)}%"></div>`).join('');

    const list = $('breakdownList');
    if (grand === 0) {
        list.innerHTML = '<p class="empty-state" style="padding:0.5rem">No data yet today</p>';
    } else {
        list.innerHTML = Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([c, d]) => `
            <div class="breakdown-item">
                <div class="b-dot" style="background:${CAT_COLORS[c]}"></div>
                <div class="b-name">${c}</div>
                <div class="b-time">${formatShort(d)}</div>
                <div class="b-pct">${(d/grand*100).toFixed(0)}%</div>
            </div>`).join('');
    }

    const log = $('logEntries');
    log.innerHTML = entries.length === 0
        ? '<p class="empty-state">No entries yet. Start the timer!</p>'
        : entries.map(e => renderEntryHtml(e, true)).join('');

    renderStreak();
}

function renderStreak() {
    let streak = 0;
    const d = new Date();
    while (true) {
        const key = d.toISOString().slice(0, 10);
        if (entriesForDate(key).length > 0) { streak++; d.setDate(d.getDate() - 1); }
        else break;
    }
    $('streakBadge').textContent = `${streak} day streak`;
}

// ═══════════════════════════════════════════════════════════════
//  RENDER: Calendar
// ═══════════════════════════════════════════════════════════════
const calCells = $('calCells');

function initCalendar() {
    const now = new Date();
    calYear = now.getFullYear();
    calMonth = now.getMonth();
}

function renderCalendar() {
    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    $('calMonth').textContent = `${monthNames[calMonth]} ${calYear}`;

    const first = new Date(calYear, calMonth, 1);
    const startDay = first.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const prevDays = new Date(calYear, calMonth, 0).getDate();
    const allEntries = loadEntries();
    const today = todayKey();
    let html = '';

    for (let i = startDay - 1; i >= 0; i--) {
        const day = prevDays - i;
        const m = calMonth === 0 ? 11 : calMonth - 1;
        const y = calMonth === 0 ? calYear - 1 : calYear;
        html += buildCalCell(`${y}-${pad(m + 1)}-${pad(day)}`, day, true, allEntries, today);
    }

    for (let d = 1; d <= daysInMonth; d++) {
        html += buildCalCell(`${calYear}-${pad(calMonth + 1)}-${pad(d)}`, d, false, allEntries, today);
    }

    const totalCells = startDay + daysInMonth;
    const remaining = (7 - (totalCells % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
        const m = calMonth === 11 ? 0 : calMonth + 1;
        const y = calMonth === 11 ? calYear + 1 : calYear;
        html += buildCalCell(`${y}-${pad(m + 1)}-${pad(d)}`, d, true, allEntries, today);
    }

    calCells.innerHTML = html;

    calCells.querySelectorAll('.cal-cell').forEach(cell => {
        cell.addEventListener('click', () => {
            calCells.querySelectorAll('.cal-cell').forEach(c => c.classList.remove('selected'));
            cell.classList.add('selected');
            selectedCalDay = cell.dataset.date;
            renderDayDetail(selectedCalDay);
        });
    });
}

function buildCalCell(dateKey, day, isOther, allEntries, today) {
    const dayEntries = allEntries.filter(e => e.date === dateKey);
    const { totals, grand } = getTotals(dayEntries);
    let bars = '';
    if (grand > 0) {
        bars = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 4)
            .map(([c]) => `<div class="cal-mini-bar" style="background:${CAT_COLORS[c]}; width:${Math.max(20, (totals[c]/grand*100))}%"></div>`).join('');
    }
    return `<div class="cal-cell${isOther ? ' other-month' : ''}${dateKey === today ? ' today' : ''}${dateKey === selectedCalDay ? ' selected' : ''}" data-date="${dateKey}">
        <div class="cal-day">${day}</div><div class="cal-bars">${bars}</div></div>`;
}

function renderDayDetail(dateKey) {
    const panel = $('dayDetail');
    const entries = entriesForDate(dateKey);
    const { totals, grand } = getTotals(entries);

    const lbl = dateLabel(dateKey);
    $('dayDetailTitle').textContent = (lbl === 'Today' || lbl === 'Yesterday') ? lbl
        : new Date(dateKey + 'T12:00:00').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

    if (entries.length === 0) {
        $('dayDetailBar').innerHTML = '';
        $('dayDetailStats').innerHTML = '<p class="empty-state" style="padding:0.5rem">No entries this day</p>';
        $('dayDetailEntries').innerHTML = '';
        panel.classList.add('open');
        return;
    }

    $('dayDetailBar').innerHTML = Object.entries(totals).sort((a, b) => b[1] - a[1])
        .map(([c, d]) => `<div class="segment" data-category="${c}" style="width:${(d/grand*100).toFixed(1)}%"></div>`).join('');

    $('dayDetailStats').innerHTML = Object.entries(totals).sort((a, b) => b[1] - a[1])
        .map(([c, d]) => `<div class="day-detail-stat"><div class="ds-dot" style="background:${CAT_COLORS[c]}"></div>${c}: ${formatShort(d)}</div>`).join('') +
        `<div class="day-detail-stat" style="font-weight:600">Total: ${formatShort(grand)}</div>`;

    $('dayDetailEntries').innerHTML = entries.map(e => renderEntryHtml(e, false)).join('');
    panel.classList.add('open');
}

$('calPrev').addEventListener('click', () => { calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCalendar(); });
$('calNext').addEventListener('click', () => { calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCalendar(); });

// ═══════════════════════════════════════════════════════════════
//  RENDER: Insights
// ═══════════════════════════════════════════════════════════════
function renderInsights() {
    const all = loadEntries();
    const period = currentPeriod;
    const today = new Date();
    let buckets = [];
    let periodLabel = '';

    if (period === 'daily') {
        for (let i = 13; i >= 0; i--) {
            const d = new Date(today); d.setDate(d.getDate() - i);
            const key = d.toISOString().slice(0, 10);
            buckets.push({ label: d.toLocaleDateString([], { weekday: 'short' }), dateKeys: [key] });
        }
        periodLabel = 'Last 14 Days';
    } else if (period === 'weekly') {
        for (let w = 7; w >= 0; w--) {
            const weekEnd = new Date(today); weekEnd.setDate(weekEnd.getDate() - w * 7);
            const weekStart = new Date(weekEnd); weekStart.setDate(weekStart.getDate() - 6);
            const keys = [];
            for (let d = new Date(weekStart); d <= weekEnd; d.setDate(d.getDate() + 1)) {
                keys.push(d.toISOString().slice(0, 10));
            }
            buckets.push({ label: weekStart.toLocaleDateString([], { month: 'short', day: 'numeric' }), dateKeys: keys });
        }
        periodLabel = 'Last 8 Weeks';
    } else {
        for (let m = 5; m >= 0; m--) {
            const d = new Date(today.getFullYear(), today.getMonth() - m, 1);
            const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
            const keys = [];
            for (let day = 1; day <= dim; day++) keys.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(day)}`);
            buckets.push({ label: d.toLocaleDateString([], { month: 'short' }), dateKeys: keys });
        }
        periodLabel = 'Last 6 Months';
    }

    const bucketData = buckets.map(b => {
        const entries = all.filter(e => b.dateKeys.includes(e.date));
        return { ...b, ...getTotals(entries) };
    });

    const totalAll = bucketData.reduce((s, b) => s + b.grand, 0);
    const daysTracked = new Set(all.map(e => e.date)).size;
    const avgPerDay = daysTracked > 0 ? totalAll / daysTracked : 0;
    const allTotals = {};
    all.forEach(e => { allTotals[e.category] = (allTotals[e.category] || 0) + e.duration; });
    const topCat = Object.entries(allTotals).sort((a, b) => b[1] - a[1])[0];

    $('insightsSummary').innerHTML = `
        <div class="summary-card"><div class="sc-value">${formatShort(totalAll)}</div><div class="sc-label">${periodLabel}</div></div>
        <div class="summary-card"><div class="sc-value">${daysTracked}</div><div class="sc-label">Days Tracked</div></div>
        <div class="summary-card"><div class="sc-value">${formatShort(avgPerDay)}</div><div class="sc-label">Avg / Day</div></div>
        <div class="summary-card"><div class="sc-value">${topCat ? cap(topCat[0]) : '—'}</div><div class="sc-label">Top Category</div></div>`;

    $('chartTitle').textContent = period === 'daily' ? 'Daily Breakdown' : period === 'weekly' ? 'Weekly Breakdown' : 'Monthly Breakdown';

    const maxHours = Math.max(...bucketData.map(b => b.grand / 3600000), 1);
    const chartHeight = 170;
    $('chartContainer').innerHTML = bucketData.map(b => {
        const h = b.grand > 0 ? (b.grand / 3600000 / maxHours * chartHeight) : 0;
        const segments = Object.entries(b.totals).sort((a, bb) => bb[1] - a[1])
            .map(([c, d]) => `<div class="cs-segment" style="height:${(d/b.grand*h).toFixed(1)}px; background:${CAT_COLORS[c]}"></div>`).join('');
        return `<div class="chart-bar-group">
            <div class="chart-hours">${b.grand > 0 ? (b.grand/3600000).toFixed(1) + 'h' : ''}</div>
            <div class="chart-stack" style="height:${h}px">${segments}</div>
            <div class="chart-label">${b.label}</div></div>`;
    }).join('');

    $('avgTitle').textContent = period === 'daily' ? 'Daily Averages' : period === 'weekly' ? 'Weekly Averages' : 'Monthly Averages';
    const numBuckets = bucketData.filter(b => b.grand > 0).length || 1;
    const catAvgs = {};
    bucketData.forEach(b => { Object.entries(b.totals).forEach(([c, d]) => { catAvgs[c] = (catAvgs[c] || 0) + d; }); });
    const maxAvg = Math.max(...Object.values(catAvgs).map(v => v / numBuckets), 1);

    $('averagesList').innerHTML = Object.entries(catAvgs).sort((a, b) => b[1] - a[1]).map(([c, d]) => {
        const avg = d / numBuckets;
        return `<div class="avg-item">
            <div class="avg-dot" style="background:${CAT_COLORS[c]}"></div>
            <div class="avg-name">${c}</div>
            <div class="avg-bar-bg"><div class="avg-bar-fill" style="width:${(avg/maxAvg*100).toFixed(0)}%; background:${CAT_COLORS[c]}"></div></div>
            <div class="avg-val">${formatShort(avg)}</div></div>`;
    }).join('') || '<p class="empty-state">No data yet</p>';

    renderAccountability(all);
}

function renderAccountability(all) {
    const grid = $('accountabilityGrid');
    const today = new Date();
    const weeks = 12;
    const dayLabels = ['', 'M', '', 'W', '', 'F', ''];
    const dayTotals = {};
    all.forEach(e => { dayTotals[e.date] = (dayTotals[e.date] || 0) + e.duration; });
    const start = new Date(today);
    start.setDate(start.getDate() - (weeks * 7) - start.getDay());
    let rows = '';
    for (let dow = 0; dow < 7; dow++) {
        let cells = '';
        for (let w = 0; w <= weeks; w++) {
            const d = new Date(start); d.setDate(d.getDate() + w * 7 + dow);
            if (d > today) { cells += '<div class="acc-cell"></div>'; continue; }
            const key = d.toISOString().slice(0, 10);
            const hours = (dayTotals[key] || 0) / 3600000;
            let level = '';
            if (hours > 0 && hours < 2) level = 'level-1';
            else if (hours >= 2 && hours < 5) level = 'level-2';
            else if (hours >= 5 && hours < 10) level = 'level-3';
            else if (hours >= 10) level = 'level-4';
            cells += `<div class="acc-cell ${level}" title="${key}: ${hours.toFixed(1)}h"></div>`;
        }
        rows += `<div class="acc-row"><div class="acc-label">${dayLabels[dow]}</div><div class="acc-cells">${cells}</div></div>`;
    }
    grid.innerHTML = rows + `<div class="acc-legend">Less <div class="acc-cell"></div><div class="acc-cell level-1"></div><div class="acc-cell level-2"></div><div class="acc-cell level-3"></div><div class="acc-cell level-4"></div> More</div>`;
}

document.querySelectorAll('.period-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentPeriod = btn.dataset.period;
        renderInsights();
    });
});

// ═══════════════════════════════════════════════════════════════
//  RENDER: Weekly Review
// ═══════════════════════════════════════════════════════════════
function renderReview() {
    const weekDays = getWeekDates(reviewWeekOffset);
    const prevWeekDays = getWeekDates(reviewWeekOffset - 1);
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const today = todayKey();

    // Week label
    const wStart = new Date(weekDays[0] + 'T12:00:00');
    const wEnd = new Date(weekDays[6] + 'T12:00:00');
    $('reviewWeekLabel').textContent = `${wStart.toLocaleDateString([], { month: 'short', day: 'numeric' })} — ${wEnd.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
    $('reviewSubtitle').textContent = reviewWeekOffset === 0 ? 'This week' : reviewWeekOffset === -1 ? 'Last week' : '';

    // Gather data
    const weekEntries = entriesForDates(weekDays);
    const prevEntries = entriesForDates(prevWeekDays);
    const { totals: weekTotals, grand: weekGrand } = getTotals(weekEntries);
    const { totals: prevTotals, grand: prevGrand } = getTotals(prevEntries);

    // Per-day data
    const perDay = weekDays.map(dk => ({ key: dk, entries: entriesForDate(dk), ...getTotals(entriesForDate(dk)) }));
    const maxDay = Math.max(...perDay.map(d => d.grand / 3600000), 1);
    const barHeight = 150;

    // Week bars
    $('weekBars').innerHTML = perDay.map((d, i) => {
        const h = d.grand > 0 ? (d.grand / 3600000 / maxDay * barHeight) : 0;
        const segs = Object.entries(d.totals).sort((a, b) => b[1] - a[1])
            .map(([c, dur]) => `<div class="wb-seg" style="height:${(dur/d.grand*h).toFixed(1)}px; background:${CAT_COLORS[c]}"></div>`).join('');
        const isToday = d.key === today;
        return `<div class="week-bar-col${isToday ? ' is-today' : ''}">
            <div class="week-bar-hours">${d.grand > 0 ? (d.grand/3600000).toFixed(1)+'h' : ''}</div>
            <div class="week-bar-stack" style="height:${h}px">${segs}</div>
            <div class="week-bar-label">${dayNames[i]}</div></div>`;
    }).join('');

    // Comparison
    const allCats = [...new Set([...Object.keys(weekTotals), ...Object.keys(prevTotals)])];
    if (allCats.length === 0) {
        $('comparisonList').innerHTML = '<p class="empty-state" style="padding:0.5rem">No data to compare</p>';
    } else {
        let compHtml = `<div class="comp-item"><div class="comp-dot" style="background:var(--accent)"></div><div class="comp-name" style="font-weight:600">Total</div>
            <div class="comp-val">${formatShort(weekGrand)}</div>${deltaHtml(weekGrand, prevGrand)}</div>`;
        compHtml += allCats.sort((a, b) => (weekTotals[b] || 0) - (weekTotals[a] || 0)).map(c => {
            const curr = weekTotals[c] || 0;
            const prev = prevTotals[c] || 0;
            return `<div class="comp-item"><div class="comp-dot" style="background:${CAT_COLORS[c]}"></div><div class="comp-name">${c}</div>
                <div class="comp-val">${formatShort(curr)}</div>${deltaHtml(curr, prev)}</div>`;
        }).join('');
        $('comparisonList').innerHTML = compHtml;
    }

    // Patterns
    const patterns = [];
    if (perDay.length > 0) {
        const best = perDay.reduce((a, b) => a.grand > b.grand ? a : b);
        if (best.grand > 0) {
            const bestName = new Date(best.key + 'T12:00:00').toLocaleDateString([], { weekday: 'long' });
            patterns.push({ icon: '1', text: `<strong>${bestName}</strong> was your most productive day with <strong>${formatShort(best.grand)}</strong> tracked` });
        }
        const topCat = Object.entries(weekTotals).sort((a, b) => b[1] - a[1])[0];
        if (topCat) {
            const pct = weekGrand > 0 ? (topCat[1] / weekGrand * 100).toFixed(0) : 0;
            patterns.push({ icon: '2', text: `<strong>${cap(topCat[0])}</strong> dominated your week at <strong>${pct}%</strong> of total time` });
        }
        const weekdayTotal = perDay.slice(0, 5).reduce((s, d) => s + d.grand, 0);
        const weekendTotal = perDay.slice(5).reduce((s, d) => s + d.grand, 0);
        if (weekGrand > 0) {
            const wwRatio = weekendTotal > 0 ? (weekdayTotal / weekendTotal).toFixed(1) : 'N/A';
            patterns.push({ icon: '3', text: `Weekday vs weekend ratio: <strong>${wwRatio}x</strong> (${formatShort(weekdayTotal)} vs ${formatShort(weekendTotal)})` });
        }
        const activeDays = perDay.filter(d => d.grand > 0).length;
        patterns.push({ icon: '4', text: `You tracked on <strong>${activeDays} of 7</strong> days this week` });
    }
    $('patternsList').innerHTML = patterns.length > 0
        ? patterns.map(p => `<div class="pattern-item"><div class="pattern-icon">${p.icon}.</div><div class="pattern-text">${p.text}</div></div>`).join('')
        : '<p class="empty-state">Track some time to see patterns</p>';

    // Tags breakdown
    const tagTotals = getTagTotals(weekEntries);
    if (Object.keys(tagTotals).length === 0) {
        $('tagsBreakdown').innerHTML = '<p class="empty-state" style="padding:0.5rem">No tagged entries this week. Add tags to see breakdown.</p>';
    } else {
        $('tagsBreakdown').innerHTML = Object.entries(tagTotals).sort((a, b) => b[1] - a[1]).map(([key, dur]) => {
            const [cat, tag] = key.split('::');
            return `<div class="tag-row">
                <div class="tag-cat-dot" style="background:${CAT_COLORS[cat]}"></div>
                <div class="tag-label">${escapeHtml(tag)} <span class="tag-cat-name">${cap(cat)}</span></div>
                <div class="tag-val">${formatShort(dur)}</div></div>`;
        }).join('');
    }
}

function deltaHtml(curr, prev) {
    if (prev === 0 && curr === 0) return '<div class="comp-delta same">—</div>';
    if (prev === 0) return '<div class="comp-delta up">+new</div>';
    const pct = ((curr - prev) / prev * 100).toFixed(0);
    if (pct > 0) return `<div class="comp-delta up">+${pct}%</div>`;
    if (pct < 0) return `<div class="comp-delta down">${pct}%</div>`;
    return '<div class="comp-delta same">0%</div>';
}

$('reviewPrev').addEventListener('click', () => { reviewWeekOffset--; renderReview(); });
$('reviewNext').addEventListener('click', () => { if (reviewWeekOffset < 0) { reviewWeekOffset++; renderReview(); } });

// ═══════════════════════════════════════════════════════════════
//  Master Render
// ═══════════════════════════════════════════════════════════════
function renderAll() {
    renderDashboard();
    renderCalendar();
    renderInsights();
    renderReview();
}

// ─── Init ────────────────────────────────────────────────────
initCalendar();
renderAll();
taskInput.focus();
setInterval(drawClock, 1000);
drawClock();
