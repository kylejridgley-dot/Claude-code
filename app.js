// ─── State ───────────────────────────────────────────────────
let timerInterval = null;
let startTime = null;
let selectedCategory = 'work';

const STORAGE_KEY = 'timeflow_entries';

// ─── DOM ─────────────────────────────────────────────────────
const timerDisplay = document.getElementById('timerDisplay');
const taskInput = document.getElementById('taskInput');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const clearBtn = document.getElementById('clearBtn');
const logEntries = document.getElementById('logEntries');
const summaryBar = document.getElementById('summaryBar');
const summaryStats = document.getElementById('summaryStats');
const dateFilter = document.getElementById('dateFilter');
const categoryBtns = document.querySelectorAll('.category-btn');

// ─── Helpers ─────────────────────────────────────────────────
function pad(n) {
    return String(n).padStart(2, '0');
}

function formatDuration(ms) {
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function formatShortDuration(ms) {
    const totalMin = Math.floor(ms / 60000);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
}

function formatTime(date) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function todayKey() {
    return new Date().toISOString().slice(0, 10);
}

function dateLabel(key) {
    const today = todayKey();
    if (key === today) return 'Today';
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    if (key === yesterday) return 'Yesterday';
    return new Date(key + 'T12:00:00').toLocaleDateString([], {
        weekday: 'short', month: 'short', day: 'numeric'
    });
}

// ─── Storage ─────────────────────────────────────────────────
function loadEntries() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
        return [];
    }
}

function saveEntries(entries) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

function addEntry(entry) {
    const entries = loadEntries();
    entries.unshift(entry);
    saveEntries(entries);
}

function deleteEntry(id) {
    const entries = loadEntries().filter(e => e.id !== id);
    saveEntries(entries);
    render();
}

function clearDay(dateKey) {
    const entries = loadEntries().filter(e => e.date !== dateKey);
    saveEntries(entries);
    render();
}

// ─── Timer ───────────────────────────────────────────────────
function startTimer() {
    const task = taskInput.value.trim() || 'Untitled task';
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

    const endTime = Date.now();
    const duration = endTime - startTime;

    // Only save if at least 5 seconds
    if (duration >= 5000) {
        const entry = {
            id: crypto.randomUUID(),
            task: taskInput.value.trim() || 'Untitled task',
            category: selectedCategory,
            start: startTime,
            end: endTime,
            duration: duration,
            date: new Date(startTime).toISOString().slice(0, 10),
        };
        addEntry(entry);
    }

    // Reset UI
    timerDisplay.textContent = '00:00:00';
    timerDisplay.classList.remove('running');
    startBtn.disabled = false;
    stopBtn.disabled = true;
    taskInput.disabled = false;
    taskInput.value = '';
    taskInput.focus();
    categoryBtns.forEach(b => b.disabled = false);
    startTime = null;

    render();
}

// ─── Rendering ───────────────────────────────────────────────
function getUniqueDates(entries) {
    const dates = [...new Set(entries.map(e => e.date))];
    dates.sort((a, b) => b.localeCompare(a));
    return dates;
}

function renderDateFilter(entries) {
    const dates = getUniqueDates(entries);
    const current = dateFilter.value || todayKey();

    dateFilter.innerHTML = '';

    // Always include today
    if (!dates.includes(todayKey())) {
        dates.unshift(todayKey());
    }

    dates.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d;
        opt.textContent = dateLabel(d);
        dateFilter.appendChild(opt);
    });

    if (dates.includes(current)) {
        dateFilter.value = current;
    } else {
        dateFilter.value = dates[0];
    }
}

function renderSummary(entries) {
    const filtered = entries.filter(e => e.date === dateFilter.value);
    const totals = {};
    let grandTotal = 0;

    filtered.forEach(e => {
        totals[e.category] = (totals[e.category] || 0) + e.duration;
        grandTotal += e.duration;
    });

    // Summary bar
    if (grandTotal === 0) {
        summaryBar.innerHTML = '';
        summaryStats.innerHTML = '<p class="empty-state" style="padding:0.5rem">No data for this day</p>';
        return;
    }

    summaryBar.innerHTML = Object.entries(totals)
        .sort((a, b) => b[1] - a[1])
        .map(([cat, dur]) => {
            const pct = (dur / grandTotal * 100).toFixed(1);
            return `<div class="segment" data-category="${cat}" style="width:${pct}%" title="${cat}: ${formatShortDuration(dur)}"></div>`;
        })
        .join('');

    summaryStats.innerHTML = Object.entries(totals)
        .sort((a, b) => b[1] - a[1])
        .map(([cat, dur]) => `
            <div class="stat-card">
                <div class="label"><span class="dot" style="background:var(--cat-${cat})"></span>${cat}</div>
                <div class="time">${formatShortDuration(dur)}</div>
            </div>
        `)
        .join('') +
        `<div class="stat-card">
            <div class="label">Total</div>
            <div class="time">${formatShortDuration(grandTotal)}</div>
        </div>`;
}

function renderLog(entries) {
    const filtered = entries.filter(e => e.date === dateFilter.value);

    if (filtered.length === 0) {
        logEntries.innerHTML = '<p class="empty-state">No entries yet. Start the timer to track your first task!</p>';
        return;
    }

    logEntries.innerHTML = filtered.map(e => `
        <div class="log-entry">
            <div class="cat-dot" data-category="${e.category}"></div>
            <div class="entry-info">
                <div class="entry-task">${escapeHtml(e.task)}</div>
                <div class="entry-time-range">${formatTime(new Date(e.start))} — ${formatTime(new Date(e.end))}</div>
            </div>
            <div class="entry-duration">${formatShortDuration(e.duration)}</div>
            <button class="delete-btn" onclick="deleteEntry('${e.id}')" title="Delete">&times;</button>
        </div>
    `).join('');
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function render() {
    const entries = loadEntries();
    renderDateFilter(entries);
    renderSummary(entries);
    renderLog(entries);
}

// ─── Manual Entry Modal ──────────────────────────────────────
const addManualBtn = document.getElementById('addManualBtn');
const manualModal = document.getElementById('manualModal');
const manualTask = document.getElementById('manualTask');
const manualDate = document.getElementById('manualDate');
const manualStart = document.getElementById('manualStart');
const manualEnd = document.getElementById('manualEnd');
const modalCancelBtn = document.getElementById('modalCancelBtn');
const modalSaveBtn = document.getElementById('modalSaveBtn');
const modalDurationHint = document.getElementById('modalDurationHint');
const modalCategoryBtns = document.querySelectorAll('#modalCategoryPicker .category-btn');

let modalCategory = 'sleep';

function openManualModal() {
    manualDate.value = todayKey();
    manualTask.value = '';
    manualStart.value = '23:00';
    manualEnd.value = '07:00';
    modalCategory = 'sleep';
    modalCategoryBtns.forEach(b => {
        b.classList.toggle('active', b.dataset.category === 'sleep');
    });
    updateDurationHint();
    manualModal.classList.add('open');
    manualTask.focus();
}

function closeManualModal() {
    manualModal.classList.remove('open');
}

function getManualDuration() {
    const [sh, sm] = manualStart.value.split(':').map(Number);
    const [eh, em] = manualEnd.value.split(':').map(Number);
    let startMin = sh * 60 + sm;
    let endMin = eh * 60 + em;
    // If end is before start, it wraps to next day
    if (endMin <= startMin) endMin += 24 * 60;
    return (endMin - startMin) * 60 * 1000;
}

function updateDurationHint() {
    if (!manualStart.value || !manualEnd.value) {
        modalDurationHint.textContent = '';
        return;
    }
    const dur = getManualDuration();
    const endNextDay = (() => {
        const [sh, sm] = manualStart.value.split(':').map(Number);
        const [eh, em] = manualEnd.value.split(':').map(Number);
        return (eh * 60 + em) <= (sh * 60 + sm);
    })();
    modalDurationHint.textContent = `Duration: ${formatShortDuration(dur)}${endNextDay ? ' (ends next day)' : ''}`;
}

function saveManualEntry() {
    const task = manualTask.value.trim() || 'Untitled task';
    const dateStr = manualDate.value;
    if (!dateStr || !manualStart.value || !manualEnd.value) return;

    const [sh, sm] = manualStart.value.split(':').map(Number);
    const [eh, em] = manualEnd.value.split(':').map(Number);

    const startDate = new Date(`${dateStr}T${pad(sh)}:${pad(sm)}:00`);
    let endDate = new Date(`${dateStr}T${pad(eh)}:${pad(em)}:00`);

    // If end <= start, it wraps to next day
    if (endDate <= startDate) {
        endDate = new Date(endDate.getTime() + 24 * 60 * 60 * 1000);
    }

    const duration = endDate.getTime() - startDate.getTime();
    if (duration < 60000) return; // at least 1 minute

    const entry = {
        id: crypto.randomUUID(),
        task: task,
        category: modalCategory,
        start: startDate.getTime(),
        end: endDate.getTime(),
        duration: duration,
        date: dateStr,
    };
    addEntry(entry);
    closeManualModal();
    render();
}

modalCategoryBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        modalCategoryBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        modalCategory = btn.dataset.category;
    });
});

manualStart.addEventListener('input', updateDurationHint);
manualEnd.addEventListener('input', updateDurationHint);

addManualBtn.addEventListener('click', openManualModal);
modalCancelBtn.addEventListener('click', closeManualModal);
modalSaveBtn.addEventListener('click', saveManualEntry);

manualModal.addEventListener('click', (e) => {
    if (e.target === manualModal) closeManualModal();
});

manualTask.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveManualEntry();
});

// ─── Events ──────────────────────────────────────────────────
startBtn.addEventListener('click', startTimer);
stopBtn.addEventListener('click', stopTimer);

categoryBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        categoryBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedCategory = btn.dataset.category;
    });
});

taskInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !startBtn.disabled) {
        startTimer();
    }
});

dateFilter.addEventListener('change', () => {
    const entries = loadEntries();
    renderSummary(entries);
    renderLog(entries);
});

clearBtn.addEventListener('click', () => {
    const day = dateFilter.value;
    const label = dateLabel(day);
    if (confirm(`Clear all entries for ${label}?`)) {
        clearDay(day);
    }
});

// ─── Init ────────────────────────────────────────────────────
render();
taskInput.focus();
