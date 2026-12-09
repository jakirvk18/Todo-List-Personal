const STORAGE_KEY = "focusTrackerV3";
const HISTORY_KEY = "focusTrackerHistoryV1";

/* ---------- COMPLETION SOUND (put sound.mp3 next to index.html) ---------- */
const doneSound = new Audio("./sound.mp3");
doneSound.preload = "auto";

function playDoneSound() {
    try {
        doneSound.currentTime = 0;
        const p = doneSound.play();
        if (p && p.catch) p.catch(() => {});
    } catch (e) {}
}

function unlockSound() {
    doneSound.muted = true;
    const restore = () => { doneSound.pause(); doneSound.currentTime = 0; doneSound.muted = false; };
    try {
        const p = doneSound.play();
        if (p && p.then) p.then(restore).catch(() => { doneSound.muted = false; });
        else restore();
    } catch (e) { doneSound.muted = false; }
}
["pointerdown", "keydown"].forEach(evt =>
    document.addEventListener(evt, unlockSound, { once: true }));

/* ---------- WEEKLY SCHEDULE (0 = Sunday ... 6 = Saturday) ---------- */
const DEFAULT_MINUTES = 120;

const SUBJECTS = {
    CO: "Calculus and Optimization", PYDSA: "Python & DSA", LA: "Linear Algebra",
    AI: "Artificial Intelligence", ML: "Machine Learning", PS: "Probability and Statistics",
    DBMS: "DBMS", DW: "Data Warehousing", TEST: "Test"
};

const WEEKLY_SCHEDULE = {
    0: [{ subject: "TEST", duration: 180 }],
    1: [{ subject: "CO" },  { subject: "PYDSA" }],
    2: [{ subject: "LA" },  { subject: "AI" }],
    3: [{ subject: "LA" },  { subject: "ML" }],
    4: [{ subject: "PS" },  { subject: "ML" }],
    5: [{ subject: "PS" },  { subject: "DBMS" }],
    6: [{ subject: "PS" },  { subject: "DW" }]
};

/* Every day except Sunday */
const DAILY_TASKS = [
    { name: "Aptitude", duration: 60 },
    { name: "PYQs", duration: 120 }
];

function getDefaults() { return getDefaultsForDay(new Date().getDay()); }

function getDefaultsForDay(day) {
    const subjects = (WEEKLY_SCHEDULE[day] || []).map(item => ({
        name: SUBJECTS[item.subject],
        duration: item.duration || DEFAULT_MINUTES
    }));
    if (day === 0) return subjects;
    return subjects.concat(DAILY_TASKS.map(t => ({ ...t })));
}

function dateKey(d) {
    return [d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0")].join("-");
}
function today() { return dateKey(new Date()); }

/* ---------- STATE ---------- */
function newState() {
    return { date: today(), seeded: false, tasks: [], activeId: null,
             lastTick: null, focusSeconds: 0, completedCount: 0 };
}

function loadState() {
    try {
        const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
        if (data && data.date === today() && Array.isArray(data.tasks)) {
            data.focusSeconds = data.focusSeconds || 0;
            data.completedCount = data.completedCount || 0;
            return data;
        }
    } catch (e) {}
    return newState();
}

let state = loadState();

function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
    recordHistory();
}

/* ---------- STUDY HISTORY ----------
   habitLog = { start, days: { "YYYY-MM-DD": { done, total, focus (min), sec } } } */
function loadHistory() {
    try {
        const h = JSON.parse(localStorage.getItem(HISTORY_KEY));
        if (h && h.days && typeof h.days === "object") {
            if (!h.start) h.start = today();
            return h;
        }
    } catch (e) {}
    return { start: today(), days: {} };
}

let habitLog = loadHistory();

function recordHistory() {
    if (state.date !== today()) return;

    const planned = getDefaults().map(d => d.name.toLowerCase());
    const doneSet = new Set(
        state.tasks
            .filter(t => t.completed && isDefaultTask(t))
            .map(t => t.name.toLowerCase())
            .filter(n => planned.includes(n))
    );

    const entry = {
        done: doneSet.size,
        total: planned.length,
        focus: Math.floor(state.focusSeconds / 60),
        sec: state.focusSeconds
    };

    const old = habitLog.days[state.date];
    const calendarChanged = !old || old.done !== entry.done ||
        old.total !== entry.total || old.focus !== entry.focus;

    if (old && !calendarChanged && old.sec === entry.sec) return;

    habitLog.days[state.date] = entry;
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(habitLog)); } catch (e) {}

    if (calendarChanged) renderStreak();
    else updateMonthStats();
}

function isFullDay(key) {
    const e = habitLog.days[key];
    return !!e && e.total > 0 && e.done >= e.total;
}

function entrySeconds(key, entry) {
    if (key === today() && state.date === key) return state.focusSeconds;
    if (!entry) return 0;
    return typeof entry.sec === "number" ? entry.sec : (entry.focus || 0) * 60;
}

function formatStudy(minutes) {
    if (!minutes || minutes <= 0) return "";
    const h = Math.floor(minutes / 60), m = minutes % 60;
    if (h && m) return h + "h" + m + "m";
    if (h) return h + "h";
    return m + "m";
}

/* ---------- STREAK CALENDAR ---------- */
const MONTH_NAMES = ["JANUARY","FEBRUARY","MARCH","APRIL","MAY","JUNE","JULY",
    "AUGUST","SEPTEMBER","OCTOBER","NOVEMBER","DECEMBER"];
const DOW = ["MON","TUE","WED","THU","FRI","SAT","SUN"];

let viewYear = new Date().getFullYear();
let viewMonth = new Date().getMonth();

function changeMonth(delta) {
    const now = new Date();
    const target = new Date(viewYear, viewMonth + delta, 1);
    if (target > new Date(now.getFullYear(), now.getMonth(), 1)) return;
    viewYear = target.getFullYear();
    viewMonth = target.getMonth();
    renderStreak();
}

/* live "studied this month" + "this month" numbers */
function updateMonthStats() {
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    let seconds = 0, complete = 0;

    for (let day = 1; day <= daysInMonth; day++) {
        const key = dateKey(new Date(viewYear, viewMonth, day));
        seconds += entrySeconds(key, habitLog.days[key]);
        if (isFullDay(key)) complete++;
    }

    const hrs = document.getElementById("monthHours");
    const done = document.getElementById("monthDone");
    if (hrs) hrs.textContent = formatStudy(Math.floor(seconds / 60)) || "0m";
    if (done) done.textContent = complete;
}

function renderStreak() {
    const grid = document.getElementById("calGrid");
    if (!grid) return;
    grid.innerHTML = "";

    DOW.forEach(label => {
        const h = document.createElement("div");
        h.className = "cal-dow";
        h.textContent = label;
        grid.appendChild(h);
    });

    const todayKey = today();
    const first = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const offset = (first.getDay() + 6) % 7;

    for (let i = 0; i < offset; i++) {
        const blank = document.createElement("div");
        blank.className = "cal-cell blank";
        grid.appendChild(blank);
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const key = dateKey(new Date(viewYear, viewMonth, day));
        const entry = habitLog.days[key];

        const cell = document.createElement("div");
        cell.className = "cal-cell";

        const num = document.createElement("span");
        num.className = "cal-num";
        num.textContent = day;
        cell.appendChild(num);

        const studied = formatStudy(Math.floor(entrySeconds(key, entry) / 60));
        if (studied) {
            const time = document.createElement("span");
            time.className = "cal-time";
            time.textContent = studied;
            cell.appendChild(time);
        }

        if (isFullDay(key)) cell.classList.add("done");
        else if (entry && entry.done > 0) cell.classList.add("partial");
        else if (key < todayKey && key >= habitLog.start) cell.classList.add("missed");

        if (key === todayKey) cell.classList.add("today");

        if (entry) {
            cell.title = entry.done + " / " + entry.total + " default tasks" +
                (studied ? " · studied " + studied : "");
        }
        grid.appendChild(cell);
    }

    document.getElementById("calTitle").textContent =
        MONTH_NAMES[viewMonth] + " " + viewYear;

    const now = new Date();
    document.getElementById("calNext").disabled =
        viewYear === now.getFullYear() && viewMonth === now.getMonth();

    updateMonthStats();
}

/* ---------- HELPERS ---------- */
function formatTime(seconds) {
    seconds = Math.max(0, Math.ceil(seconds));
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return [h, m, s].map(v => String(v).padStart(2, "0")).join(":");
}

function newId() { return Date.now() + Math.floor(Math.random() * 100000); }

function isDefaultTask(task) {
    if (typeof task.isDefault === "boolean") return task.isDefault;
    return getDefaults().map(d => d.name.toLowerCase()).includes(task.name.toLowerCase());
}

function createTask(name, duration) {
    state.tasks.push({ id: newId(), name, duration, remaining: duration * 60,
                       completed: false, isDefault: false });
    save();
    renderTasks();
}

function seedDefaults() {
    const existing = state.tasks.map(t => t.name.toLowerCase());
    getDefaults().forEach(item => {
        if (!existing.includes(item.name.toLowerCase())) {
            state.tasks.push({ id: newId(), name: item.name, duration: item.duration,
                               remaining: item.duration * 60, completed: false, isDefault: true });
        }
    });
    state.seeded = true;
    save();
    renderTasks();
}

/* ---------- TIMER ENGINE ---------- */
function updateTimer() {
    if (!state.activeId || !state.lastTick) return;

    const elapsed = Math.floor((Date.now() - state.lastTick) / 1000);
    if (elapsed <= 0) return;

    const task = state.tasks.find(t => t.id === state.activeId);

    if (!task || task.completed) {
        state.activeId = null;
        state.lastTick = null;
        return;
    }

    const used = Math.min(elapsed, task.remaining);
    task.remaining -= used;
    state.focusSeconds += used;
    state.lastTick += used * 1000;

    if (task.remaining <= 0) {
        task.remaining = 0;
        task.completed = true;
        state.completedCount++;
        state.activeId = null;
        state.lastTick = null;

        save();
        removeCompletedCard(task.id);
        playDoneSound();
    }
}

/* ---------- RENDER TASKS ---------- */
function emptyCard() {
    const empty = document.createElement("div");
    empty.className = "empty";

    const icon = document.createElement("i");
    icon.className = "fa-solid fa-trophy";
    const title = document.createElement("h3");
    title.textContent = "RACE COMPLETED";
    const text = document.createElement("p");
    text.textContent = "All tasks finished. Add another task to continue.";

    empty.append(icon, title, text);
    return empty;
}

function renderTasks() {
    const list = document.getElementById("taskList");
    list.innerHTML = "";

    const visible = state.tasks.filter(t => !t.completed);

    visible.forEach(task => {
        const active = state.activeId === task.id;

        const card = document.createElement("div");
        card.className = "task" + (active ? " active" : "");
        card.id = "task-" + task.id;
        card.style.setProperty("--tp", progressOf(task));

        const heading = document.createElement("div");
        heading.className = "task-head";

        const info = document.createElement("div");
        const name = document.createElement("div");
        name.className = "task-name";
        name.textContent = task.name;
        const duration = document.createElement("div");
        duration.className = "task-duration";
        duration.textContent = "PLANNED DURATION · " + task.duration + " MIN";
        info.append(name, duration);

        const status = document.createElement("div");
        status.className = "task-status";
        status.id = "status-" + task.id;
        status.textContent = active ? "RUNNING" : "READY";
        heading.append(info, status);

        const timer = document.createElement("div");
        timer.className = "timer";
        timer.id = "timer-" + task.id;
        timer.textContent = formatTime(task.remaining);

        const actions = document.createElement("div");
        actions.className = "actions";

        const start = document.createElement("button");
        start.className = "start-btn";
        start.innerHTML = active
            ? '<i class="fa-solid fa-play"></i> RUNNING'
            : task.remaining < task.duration * 60
                ? '<i class="fa-solid fa-play"></i> RESUME'
                : '<i class="fa-solid fa-play"></i> START';
        start.disabled = active;
        start.onclick = () => startTask(task.id);
        actions.appendChild(start);

        if (active) {
            const pause = document.createElement("button");
            pause.className = "pause-btn";
            pause.innerHTML = '<i class="fa-solid fa-pause"></i> PAUSE';
            pause.onclick = pauseTask;
            actions.appendChild(pause);
        }

        if (!isDefaultTask(task)) {
            const end = document.createElement("button");
            end.className = "end-btn";
            end.innerHTML = '<i class="fa-solid fa-flag-checkered"></i> END';
            end.onclick = () => endTask(task.id);
            actions.appendChild(end);

            const del = document.createElement("button");
            del.className = "delete-btn";
            del.innerHTML = '<i class="fa-solid fa-trash"></i>';
            del.title = "Delete task";
            del.onclick = () => deleteTask(task.id);
            actions.appendChild(del);
        }

        card.append(heading, timer, actions);
        list.appendChild(card);
    });

    if (visible.length === 0) list.appendChild(emptyCard());

    updateDashboard();
}

function progressOf(task) {
    const total = task.duration * 60;
    return total ? Math.min(1, Math.max(0, (total - task.remaining) / total)) : 0;
}

function removeCompletedCard(id) {
    const card = document.getElementById("task-" + id);
    if (card) {
        card.classList.add("removing");
        setTimeout(() => { card.remove(); updateEmptyState(); }, 300);
    }
    updateDashboard();
}

function updateEmptyState() {
    if (state.tasks.some(t => !t.completed)) return;
    const list = document.getElementById("taskList");
    if (!list.querySelector(".empty")) list.appendChild(emptyCard());
}

/* ---------- DASHBOARD ---------- */
function updateDashboard() {
    const total = state.tasks.length;
    const completed = state.completedCount;
    const remaining = state.tasks.filter(t => !t.completed).length;
    const percent = total ? Math.min(100, Math.round(completed / total * 100)) : 0;

    document.getElementById("completed").textContent = completed;
    document.getElementById("remaining").textContent = remaining;
    document.getElementById("percentage").textContent = percent + "%";
    document.getElementById("progress").style.width = percent + "%";
    document.getElementById("taskCount").textContent =
        String(remaining).padStart(2, "0") + " TASKS";

    const mins = Math.floor(state.focusSeconds / 60);
    const hours = Math.floor(mins / 60);
    document.getElementById("focusTime").textContent =
        hours ? hours + "h " + (mins % 60) + "m" : mins + "m";
}

/* update the running clock in place (no card rebuild) */
function updateVisibleTimer() {
    if (!state.activeId) return;
    const task = state.tasks.find(t => t.id === state.activeId);
    if (!task) return;

    const timer = document.getElementById("timer-" + task.id);
    if (timer) {
        const text = formatTime(task.remaining);
        if (timer.textContent !== text) timer.textContent = text;
    }

    const card = document.getElementById("task-" + task.id);
    if (card) card.style.setProperty("--tp", progressOf(task));
}

/* ---------- CONTROLS ---------- */
function startTask(id) {
    updateTimer();
    if (state.activeId) { state.activeId = null; state.lastTick = null; }

    const task = state.tasks.find(t => t.id === id);
    if (!task || task.completed || task.remaining <= 0) return;

    state.activeId = id;
    state.lastTick = Date.now();
    save();
    renderTasks();
}

function pauseTask() {
    updateTimer();
    state.activeId = null;
    state.lastTick = null;
    save();
    renderTasks();
}

function endTask(id) {
    updateTimer();
    const task = state.tasks.find(t => t.id === id);
    if (!task || task.completed || isDefaultTask(task)) return;

    task.completed = true;
    task.remaining = 0;
    state.completedCount++;

    if (state.activeId === id) { state.activeId = null; state.lastTick = null; }

    save();
    removeCompletedCard(id);
    playDoneSound();
}

function deleteTask(id) {
    const target = state.tasks.find(t => t.id === id);
    if (!target || isDefaultTask(target)) return;
    if (!confirm("Delete this task?")) return;

    if (state.activeId === id) { state.activeId = null; state.lastTick = null; }
    state.tasks = state.tasks.filter(t => t.id !== id);
    save();
    renderTasks();
}

function addTask() {
    const nameInput = document.getElementById("taskName");
    const durationInput = document.getElementById("taskDuration");
    const name = nameInput.value.trim();
    const duration = Number(durationInput.value);

    if (!name) { alert("Enter a task name."); return; }
    if (!Number.isInteger(duration) || duration < 1 || duration > 1440) {
        alert("Enter a duration between 1 and 1440 minutes.");
        return;
    }

    createTask(name, duration);
    nameInput.value = "";
    durationInput.value = "";
}

function resetDay() {
    if (!confirm("Reset all tasks and today's progress?")) return;
    state = newState();
    delete habitLog.days[today()];
    seedDefaults();
    renderStreak();
}

/* ---------- DAILY ROLLOVER + DATE ---------- */
function checkNewDay() {
    if (state.date !== today()) {
        state = newState();
        seedDefaults();
        viewYear = new Date().getFullYear();
        viewMonth = new Date().getMonth();
        renderStreak();
    }
}

function updateDate() {
    document.getElementById("date").textContent =
        new Date().toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" })
            .toUpperCase();
}

["taskName", "taskDuration"].forEach(id =>
    document.getElementById(id).addEventListener("keydown", e => {
        if (e.key === "Enter") addTask();
    }));

/* ---------- INIT ---------- */
checkNewDay();
updateDate();
if (!state.seeded) seedDefaults(); else renderTasks();
recordHistory();
renderStreak();

/* ---------- MAIN LOOP ----------
   Runs 4x/second so the clock never looks stuck; saves once per second. */
let lastSave = 0;

function tick() {
    checkNewDay();
    updateTimer();
    updateVisibleTimer();
    updateDashboard();
    updateMonthStats();

    const now = Date.now();
    if (now - lastSave >= 1000) { lastSave = now; save(); }
}

setInterval(tick, 250);

/* catch up immediately when the tab becomes visible again */
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
