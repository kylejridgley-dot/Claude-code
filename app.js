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

// ─── Helpers ─────────────────────────────────────────────────
const pad = n => String(n).padStart(2, '0');
const $ = id => document.getElementById(id);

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
}

function deleteEntry(id) {
    saveEntries(loadEntries().filter(e => e.id !== id));
    renderAll();
}

// Make deleteEntry accessible from inline onclick
window.deleteEntry = deleteEntry;

function entriesForDate(dateKey) {
    return loadEntries().filter(e => e.date === dateKey);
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

// ─── Analog Clock ────────────────────────────────────────────
const clockCanvas = $('clockCanvas');
const clockCtx = clockCanvas.getContext('2d');

function drawClock() {
    const now = new Date();
    const w = clockCanvas.width, h = clockCanvas.height;
    const cx = w / 2, cy = h / 2, r = Math.min(cx, cy) - 10;

    clockCtx.clearRect(0, 0, w, h);

    // Face
    clockCtx.beginPath();
    clockCtx.arc(cx, cy, r, 0, Math.PI * 2);
    clockCtx.fillStyle = '#12141d';
    clockCtx.fill();
    clockCtx.strokeStyle = '#252a3a';
    clockCtx.lineWidth = 2;
    clockCtx.stroke();

    // Hour markers
    for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI) / 6 - Math.PI / 2;
        const isMain = i % 3 === 0;
        const len = isMain ? 12 : 6;
        const start = r - len - 4;
        clockCtx.beginPath();
        clockCtx.moveTo(cx + Math.cos(angle) * start, cy + Math.sin(angle) * start);
        clockCtx.lineTo(cx + Math.cos(angle) * (r - 4), cy + Math.sin(angle) * (r - 4));
        clockCtx.strokeStyle = isMain ? '#e4e4e7' : '#6b7080';
        clockCtx.lineWidth = isMain ? 2.5 : 1.5;
        clockCtx.stroke();
    }

    // Hour hand
    const hr = now.getHours() % 12 + now.getMinutes() / 60;
    const hAngle = (hr * Math.PI) / 6 - Math.PI / 2;
    clockCtx.beginPath();
    clockCtx.moveTo(cx, cy);
    clockCtx.lineTo(cx + Math.cos(hAngle) * (r * 0.5), cy + Math.sin(hAngle) * (r * 0.5));
    clockCtx.strokeStyle = '#e4e4e7';
    clockCtx.lineWidth = 4;
    clockCtx.lineCap = 'round';
    clockCtx.stroke();

    // Minute hand
    const mAngle = (now.getMinutes() * Math.PI) / 30 - Math.PI / 2;
    clockCtx.beginPath();
    clockCtx.moveTo(cx, cy);
    clockCtx.lineTo(cx + Math.cos(mAngle) * (r * 0.72), cy + Math.sin(mAngle) * (r * 0.72));
    clockCtx.strokeStyle = '#e4e4e7';
    clockCtx.lineWidth = 2.5;
    clockCtx.stroke();

    // Second hand
    const sAngle = (now.getSeconds() * Math.PI) / 30 - Math.PI / 2;
    clockCtx.beginPath();
    clockCtx.moveTo(cx, cy);
    clockCtx.lineTo(cx + Math.cos(sAngle) * (r * 0.78), cy + Math.sin(sAngle) * (r * 0.78));
    clockCtx.strokeStyle = '#6366f1';
    clockCtx.lineWidth = 1.5;
    clockCtx.stroke();

    // Center dot
    clockCtx.beginPath();
    clockCtx.arc(cx, cy, 4, 0, Math.PI * 2);
    clockCtx.fillStyle = '#6366f1';
    clockCtx.fill();

    // Digital time
    $('digitalTime').textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    // Dashboard date
    $('dashboardDate').textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

// ─── Timer ───────────────────────────────────────────────────
const timerDisplay = $('timerDisplay');
const taskInput = $('taskInput');
const startBtn = $('startBtn');
const stopBtn = $('stopBtn');
const categoryBtns = document.querySelectorAll('#mainCategoryPicker .category-btn');

function startTimer() {
    startTime = Date.now();
    timerDisplay.classList.add('running');
    startBtn.disabled = true;
    stopBtn.disabled = false;
    taskInput.disabled = true;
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
        addEntry({
            id: crypto.randomUUID(),
            task: taskInput.value.trim() || 'Untitled task',
            category: selectedCategory,
            start: startTime, end, duration: dur,
            date: new Date(startTime).toISOString().slice(0, 10),
        });
    }
    timerDisplay.textContent = '00:00:00';
    timerDisplay.classList.remove('running');
    startBtn.disabled = false;
    stopBtn.disabled = true;
    taskInput.disabled = false;
    taskInput.value = '';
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
const manualDate = $('manualDate');
const manualStart = $('manualStart');
const manualEnd = $('manualEnd');
const modalDurationHint = $('modalDurationHint');
const modalCategoryBtns = document.querySelectorAll('#modalCategoryPicker .category-btn');
let modalCategory = 'sleep';

function openManualModal() {
    manualDate.value = todayKey();
    manualTask.value = '';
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
    const dateStr = manualDate.value;
    if (!dateStr || !manualStart.value || !manualEnd.value) return;
    const [sh, sm] = manualStart.value.split(':').map(Number);
    const [eh, em] = manualEnd.value.split(':').map(Number);
    const s = new Date(`${dateStr}T${pad(sh)}:${pad(sm)}:00`);
    let e = new Date(`${dateStr}T${pad(eh)}:${pad(em)}:00`);
    if (e <= s) e = new Date(e.getTime() + 86400000);
    const dur = e.getTime() - s.getTime();
    if (dur < 60000) return;
    addEntry({ id: crypto.randomUUID(), task, category: modalCategory, start: s.getTime(), end: e.getTime(), duration: dur, date: dateStr });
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
//  RENDER: Dashboard
// ═══════════════════════════════════════════════════════════════
function renderDashboard() {
    const entries = entriesForDate(todayKey());
    const { totals, grand } = getTotals(entries);

    // Quick stats
    $('qsTotalTime').textContent = formatShort(grand);
    $('qsEntries').textContent = entries.length;
    const top = Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
    $('qsTopCategory').textContent = top ? top[0].charAt(0).toUpperCase() + top[0].slice(1) : '—';

    // Breakdown bar
    const bar = $('breakdownBar');
    if (grand === 0) {
        bar.innerHTML = '';
    } else {
        bar.innerHTML = Object.entries(totals).sort((a, b) => b[1] - a[1])
            .map(([c, d]) => `<div class="segment" data-category="${c}" style="width:${(d/grand*100).toFixed(1)}%"></div>`).join('');
    }

    // Breakdown list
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

    // Log entries
    const log = $('logEntries');
    if (entries.length === 0) {
        log.innerHTML = '<p class="empty-state">No entries yet. Start the timer!</p>';
    } else {
        log.innerHTML = entries.map(e => `
            <div class="log-entry">
                <div class="cat-dot" data-category="${e.category}"></div>
                <div class="entry-info">
                    <div class="entry-task">${escapeHtml(e.task)}</div>
                    <div class="entry-time-range">${formatTime(new Date(e.start))} — ${formatTime(new Date(e.end))}</div>
                </div>
                <div class="entry-duration">${formatShort(e.duration)}</div>
                <button class="delete-btn" onclick="deleteEntry('${e.id}')" title="Delete">&times;</button>
            </div>`).join('');
    }

    // Streak
    renderStreak();
}

function renderStreak() {
    let streak = 0;
    const d = new Date();
    while (true) {
        const key = d.toISOString().slice(0, 10);
        if (entriesForDate(key).length > 0) {
            streak++;
            d.setDate(d.getDate() - 1);
        } else {
            break;
        }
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

    // Previous month fill
    for (let i = startDay - 1; i >= 0; i--) {
        const day = prevDays - i;
        const m = calMonth === 0 ? 11 : calMonth - 1;
        const y = calMonth === 0 ? calYear - 1 : calYear;
        const key = `${y}-${pad(m + 1)}-${pad(day)}`;
        html += buildCalCell(key, day, true, allEntries, today);
    }

    // Current month
    for (let d = 1; d <= daysInMonth; d++) {
        const key = `${calYear}-${pad(calMonth + 1)}-${pad(d)}`;
        html += buildCalCell(key, d, false, allEntries, today);
    }

    // Next month fill
    const totalCells = startDay + daysInMonth;
    const remaining = (7 - (totalCells % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
        const m = calMonth === 11 ? 0 : calMonth + 1;
        const y = calMonth === 11 ? calYear + 1 : calYear;
        const key = `${y}-${pad(m + 1)}-${pad(d)}`;
        html += buildCalCell(key, d, true, allEntries, today);
    }

    calCells.innerHTML = html;

    // Click handlers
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
    const isToday = dateKey === today;
    const isSelected = dateKey === selectedCalDay;

    let bars = '';
    if (grand > 0) {
        bars = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 4)
            .map(([c]) => `<div class="cal-mini-bar" style="background:${CAT_COLORS[c]}; width:${Math.max(20, (totals[c]/grand*100))}%"></div>`).join('');
    }

    return `<div class="cal-cell${isOther ? ' other-month' : ''}${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}" data-date="${dateKey}">
        <div class="cal-day">${day}</div>
        <div class="cal-bars">${bars}</div>
    </div>`;
}

function renderDayDetail(dateKey) {
    const panel = $('dayDetail');
    const entries = entriesForDate(dateKey);
    const { totals, grand } = getTotals(entries);

    $('dayDetailTitle').textContent = dateLabel(dateKey) === 'Today' || dateLabel(dateKey) === 'Yesterday'
        ? dateLabel(dateKey)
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

    $('dayDetailEntries').innerHTML = entries.map(e => `
        <div class="log-entry">
            <div class="cat-dot" data-category="${e.category}"></div>
            <div class="entry-info">
                <div class="entry-task">${escapeHtml(e.task)}</div>
                <div class="entry-time-range">${formatTime(new Date(e.start))} — ${formatTime(new Date(e.end))}</div>
            </div>
            <div class="entry-duration">${formatShort(e.duration)}</div>
        </div>`).join('');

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

    // Get date ranges
    const today = new Date();
    let buckets = [];
    let periodLabel = '';

    if (period === 'daily') {
        // Last 14 days
        for (let i = 13; i >= 0; i--) {
            const d = new Date(today); d.setDate(d.getDate() - i);
            const key = d.toISOString().slice(0, 10);
            buckets.push({ label: d.toLocaleDateString([], { weekday: 'short' }), dateKeys: [key] });
        }
        periodLabel = 'Last 14 Days';
    } else if (period === 'weekly') {
        // Last 8 weeks
        for (let w = 7; w >= 0; w--) {
            const weekEnd = new Date(today); weekEnd.setDate(weekEnd.getDate() - w * 7);
            const weekStart = new Date(weekEnd); weekStart.setDate(weekStart.getDate() - 6);
            const keys = [];
            for (let d = new Date(weekStart); d <= weekEnd; d.setDate(d.getDate() + 1)) {
                keys.push(d.toISOString().slice(0, 10));
            }
            buckets.push({
                label: `${weekStart.toLocaleDateString([], {month:'short',day:'numeric'})}`,
                dateKeys: keys
            });
        }
        periodLabel = 'Last 8 Weeks';
    } else {
        // Last 6 months
        for (let m = 5; m >= 0; m--) {
            const d = new Date(today.getFullYear(), today.getMonth() - m, 1);
            const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
            const keys = [];
            for (let day = 1; day <= daysInMonth; day++) {
                keys.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(day)}`);
            }
            buckets.push({
                label: d.toLocaleDateString([], { month: 'short' }),
                dateKeys: keys
            });
        }
        periodLabel = 'Last 6 Months';
    }

    // Compute per-bucket data
    const bucketData = buckets.map(b => {
        const entries = all.filter(e => b.dateKeys.includes(e.date));
        return { ...b, ...getTotals(entries) };
    });

    // Summary cards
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
        <div class="summary-card"><div class="sc-value">${topCat ? topCat[0].charAt(0).toUpperCase() + topCat[0].slice(1) : '—'}</div><div class="sc-label">Top Category</div></div>
    `;

    // Chart title
    $('chartTitle').textContent = period === 'daily' ? 'Daily Breakdown' : period === 'weekly' ? 'Weekly Breakdown' : 'Monthly Breakdown';

    // Bar chart
    const maxHours = Math.max(...bucketData.map(b => b.grand / 3600000), 1);
    const chartHeight = 170;

    $('chartContainer').innerHTML = bucketData.map(b => {
        const h = b.grand > 0 ? (b.grand / 3600000 / maxHours * chartHeight) : 0;
        const segments = Object.entries(b.totals).sort((a, bb) => bb[1] - a[1])
            .map(([c, d]) => `<div class="cs-segment" data-category="${c}" style="height:${(d / b.grand * h).toFixed(1)}px; background:${CAT_COLORS[c]}"></div>`).join('');
        return `<div class="chart-bar-group">
            <div class="chart-hours">${b.grand > 0 ? (b.grand/3600000).toFixed(1) + 'h' : ''}</div>
            <div class="chart-stack" style="height:${h}px">${segments}</div>
            <div class="chart-label">${b.label}</div>
        </div>`;
    }).join('');

    // Averages
    $('avgTitle').textContent = period === 'daily' ? 'Daily Averages' : period === 'weekly' ? 'Weekly Averages' : 'Monthly Averages';
    const numBuckets = bucketData.filter(b => b.grand > 0).length || 1;
    const catAvgs = {};
    bucketData.forEach(b => {
        Object.entries(b.totals).forEach(([c, d]) => { catAvgs[c] = (catAvgs[c] || 0) + d; });
    });
    const maxAvg = Math.max(...Object.values(catAvgs).map(v => v / numBuckets), 1);

    $('averagesList').innerHTML = Object.entries(catAvgs).sort((a, b) => b[1] - a[1]).map(([c, d]) => {
        const avg = d / numBuckets;
        return `<div class="avg-item">
            <div class="avg-dot" style="background:${CAT_COLORS[c]}"></div>
            <div class="avg-name">${c}</div>
            <div class="avg-bar-bg"><div class="avg-bar-fill" style="width:${(avg/maxAvg*100).toFixed(0)}%; background:${CAT_COLORS[c]}"></div></div>
            <div class="avg-val">${formatShort(avg)}</div>
        </div>`;
    }).join('') || '<p class="empty-state">No data yet</p>';

    // Accountability heatmap (last 12 weeks)
    renderAccountability(all);
}

function renderAccountability(all) {
    const grid = $('accountabilityGrid');
    const today = new Date();
    const weeks = 12;
    const dayLabels = ['', 'M', '', 'W', '', 'F', ''];

    // Build a map of date -> total hours
    const dayTotals = {};
    all.forEach(e => { dayTotals[e.date] = (dayTotals[e.date] || 0) + e.duration; });

    // Find start (12 weeks ago, on a Sunday)
    const start = new Date(today);
    start.setDate(start.getDate() - (weeks * 7) - start.getDay());

    let rows = '';
    for (let dow = 0; dow < 7; dow++) {
        let cells = '';
        for (let w = 0; w <= weeks; w++) {
            const d = new Date(start);
            d.setDate(d.getDate() + w * 7 + dow);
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

    grid.innerHTML = rows + `
        <div class="acc-legend">
            Less <div class="acc-cell"></div><div class="acc-cell level-1"></div><div class="acc-cell level-2"></div><div class="acc-cell level-3"></div><div class="acc-cell level-4"></div> More
        </div>`;
}

// Period toggle
document.querySelectorAll('.period-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentPeriod = btn.dataset.period;
        renderInsights();
    });
});

// ═══════════════════════════════════════════════════════════════
//  Master Render
// ═══════════════════════════════════════════════════════════════
function renderAll() {
    renderDashboard();
    renderCalendar();
    renderInsights();
}

// ─── Init ────────────────────────────────────────────────────
initCalendar();
renderAll();
taskInput.focus();

// Update clock every second
setInterval(drawClock, 1000);
drawClock();
