/**
 * Расписание колледжа для Telegram Mini App.
 * Данные: schedule_theory.json и schedule_practice.json рядом со страницей.
 * Практика, обычная теория и теория с подгруппами показываются вместе
 * и различаются цветом карточки и точкой в календаре.
 */

const STORAGE_KEY = "college-schedule-filters";
const NOTES_KEY = "college-schedule-notes";
const DEVICE_KEY = "college-schedule-device";
const SEEN_KEY = "college-schedule-seen";
const FEEDBACK_AT_KEY = "college-schedule-feedback-at";
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const FEEDBACK_GAP_MS = 10 * 60 * 1000;
const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const KIND_ORDER = ["practice", "theory", "split"];
const KIND_LABEL = { practice: "Практика", theory: "Теория", split: "Теория" };
const KIND_WORD = { practice: "практика", theory: "теория", split: "теория с подгруппами" };
const PAIR_TIMES = {
  1: "08:00–09:40",
  2: "09:50–11:30",
  3: "11:50–13:30",
  4: "13:40–15:20",
  5: "15:40–17:20",
  6: "17:30–19:10",
  7: "19:20–21:00"
};
const SHIFT_TIMES = {
  1: "08:00–11:30",
  2: "12:15–15:45",
  3: "16:30–20:00"
};
const SHORT_DAY = "2026-11-06";
const SHORT_PAIR_TIMES = {
  1: "08:00–09:20",
  2: "09:30–10:50",
  3: "11:10–12:30",
  4: "12:40–14:00",
  5: "14:20–15:40",
  6: "15:50–17:10",
  7: "17:20–18:40"
};
const SHORT_SHIFT_TIMES = {
  1: "08:00–10:50",
  2: "11:35–14:25",
  3: "15:10–18:00"
};

const tg = window.Telegram?.WebApp ?? null;

const DEFAULT_COLORS = { practice: "#48d484", theory: "#3b8bfd", split: "#d93b3b" };

const state = {
  group: "",
  subgroup: "all",
  heldSubgroup: "",
  teacher: "all",
  theme: "system",
  look: "standard",
  colors: { practice: "", theory: "", split: "" },
  showGroup: false,
  showTeacher: false,
  showSubgroup: false,
  showKind: true,
  motion: {
    lesson: true,
    day: true,
    calendar: true,
    days: true,
    windows: true
  },
  blockOrder: "schedule",
  weekView: false,
  warnOnOpen: true,
  year: 0,
  month: 0,
  selected: ""
};

/** Уже отсортированные занятия: группа -> массив записей. */
const theoryByGroup = new Map();
const practiceByGroup = new Map();
const theoryByTeacher = new Map();
const practiceByTeacher = new Map();
let groups = [];
let teachers = [];
let awaitingGroup = false;
let linkGate = false;
let entryReady = null;
let pickerRole = "student";
let pickedGroup = "";

const loader = document.querySelector("#loader");
const errorBox = document.querySelector("#error");
const appContent = document.querySelector("#appContent");
const groupField = document.querySelector("#groupField");
const teacherField = document.querySelector("#teacherField");
const subgroupField = document.querySelector("#subgroupField");
const groupSelect = document.querySelector("#groupSelect");
const teacherSelect = document.querySelector("#teacherSelect");
const subgroupSelect = document.querySelector("#subgroupSelect");
const todayButton = document.querySelector("#todayButton");
const prevMonth = document.querySelector("#prevMonth");
const nextMonth = document.querySelector("#nextMonth");
const monthLabel = document.querySelector("#monthLabel");
const calendar = document.querySelector(".calendar");
const calendarViewport = document.querySelector("#calendarViewport");
const calendarTrack = document.querySelector("#calendarTrack");
let calendarPrev = document.querySelector("#calendarPrev");
let calendarGrid = document.querySelector("#calendarGrid");
let calendarNext = document.querySelector("#calendarNext");
const dayTitle = document.querySelector("#dayTitle");
const shortMark = document.querySelector("#shortMark");
const dayCount = document.querySelector("#dayCount");
const weekButton = document.querySelector("#weekButton");
const dayTools = document.querySelector(".day-tools");
const WEEK_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const lessonsBox = document.querySelector("#lessons");
const emptyBox = document.querySelector("#empty");
const countdown = document.querySelector("#countdown");
const countdownText = document.querySelector("#countdownText");
const timeTrack = document.querySelector("#timeTrack");
const timeFill = document.querySelector("#timeFill");
const weekLabel = document.querySelector("#weekLabel");
const dayBody = document.querySelector("#dayBody");
const results = document.querySelector(".results");
const feedbackButton = document.querySelector("#feedbackButton");
const feedbackDialog = document.querySelector("#feedbackDialog");
const feedbackClose = document.querySelector("#feedbackClose");
const feedbackForm = document.querySelector("#feedbackForm");
const feedbackText = document.querySelector("#feedbackText");
const feedbackStatus = document.querySelector("#feedbackStatus");
const notice = document.querySelector("#notice");
const noticeButton = document.querySelector("#noticeButton");
const groupPicker = document.querySelector("#groupPicker");
const groupSearch = document.querySelector("#groupSearch");
const groupList = document.querySelector("#groupList");
const groupEmpty = document.querySelector("#groupEmpty");
const groupPickerTitle = document.querySelector("#groupPickerTitle");
const groupPickerHint = document.querySelector("#groupPickerHint");
const roleStudent = document.querySelector("#roleStudent");
const roleTeacher = document.querySelector("#roleTeacher");
const subgroupPick = document.querySelector("#subgroupPick");
const subgroupPickList = document.querySelector("#subgroupPickList");
const settings = document.querySelector("#settings");
const settingsButton = document.querySelector("#settingsButton");
const settingsClose = document.querySelector("#settingsClose");
const installButton = document.querySelector("#installButton");
const installDialog = document.querySelector("#installDialog");
const editDialog = document.querySelector("#editDialog");
const editForm = document.querySelector("#editForm");
const editTitle = document.querySelector("#editTitle");
const editNumberLabel = document.querySelector("#editNumberLabel");
const editNumber = document.querySelector("#editNumber");
const editTime = document.querySelector("#editTime");
const editSubject = document.querySelector("#editSubject");
const editSubjectField = document.querySelector("#editSubjectField");
const editSubjectTextField = document.querySelector("#editSubjectTextField");
const editSubjectText = document.querySelector("#editSubjectText");
const editOther = document.querySelector("#editOther");
const editSubgroup = document.querySelector("#editSubgroup");
const editRoom = document.querySelector("#editRoom");
const editError = document.querySelector("#editError");
const editClose = document.querySelector("#editClose");
const editCancel = document.querySelector("#editCancel");
const editReset = document.querySelector("#editReset");
const deleteDialog = document.querySelector("#deleteDialog");
const deleteTitle = document.querySelector("#deleteTitle");
const deleteText = document.querySelector("#deleteText");
const deleteClose = document.querySelector("#deleteClose");
const deleteCancel = document.querySelector("#deleteCancel");
const deleteConfirm = document.querySelector("#deleteConfirm");
const conflictDialog = document.querySelector("#conflictDialog");
const conflictText = document.querySelector("#conflictText");
const conflictClose = document.querySelector("#conflictClose");
const conflictCancel = document.querySelector("#conflictCancel");
const conflictConfirm = document.querySelector("#conflictConfirm");
const deletedDialog = document.querySelector("#deletedDialog");
const deletedList = document.querySelector("#deletedList");
const deletedClose = document.querySelector("#deletedClose");
const purgeDialog = document.querySelector("#purgeDialog");
const purgeText = document.querySelector("#purgeText");
const purgeClose = document.querySelector("#purgeClose");
const purgeCancel = document.querySelector("#purgeCancel");
const purgeConfirm = document.querySelector("#purgeConfirm");
const deletedButton = document.querySelector("#deletedButton");
const addButton = document.querySelector("#addButton");
const addDialog = document.querySelector("#addDialog");
const addForm = document.querySelector("#addForm");
const addClose = document.querySelector("#addClose");
const addCancel = document.querySelector("#addCancel");
const addKind = document.querySelector("#addKind");
const addSubgroupField = document.querySelector("#addSubgroupField");
const addSubgroup = document.querySelector("#addSubgroup");
const addTime = document.querySelector("#addTime");
const addNumberField = document.querySelector("#addNumberField");
const addNumberLabel = document.querySelector("#addNumberLabel");
const addNumber = document.querySelector("#addNumber");
const addSlotHint = document.querySelector("#addSlotHint");
const addTimeTextField = document.querySelector("#addTimeTextField");
const addTimeText = document.querySelector("#addTimeText");
const addSubjectField = document.querySelector("#addSubjectField");
const addSubject = document.querySelector("#addSubject");
const addSubjectTextField = document.querySelector("#addSubjectTextField");
const addSubjectText = document.querySelector("#addSubjectText");
const addOther = document.querySelector("#addOther");
const addRoom = document.querySelector("#addRoom");
const addError = document.querySelector("#addError");
const resetDayButton = document.querySelector("#resetDayButton");
const resetDayDialog = document.querySelector("#resetDayDialog");
const resetDayClose = document.querySelector("#resetDayClose");
const resetDayCancel = document.querySelector("#resetDayCancel");
const resetDayConfirm = document.querySelector("#resetDayConfirm");
const installClose = document.querySelector("#installClose");
const installSite = document.querySelector("#installSite");
const themeChoices = document.querySelector("#themeChoices");
const lookChoices = document.querySelector("#lookChoices");
const colorPractice = document.querySelector("#colorPractice");
const colorTheory = document.querySelector("#colorTheory");
const colorSplit = document.querySelector("#colorSplit");
const colorReset = document.querySelector("#colorReset");
const currentPick = document.querySelector("#currentPick");
const currentPickMain = document.querySelector("#currentPickMain");
const currentPickSub = document.querySelector("#currentPickSub");
const pickMenu = document.querySelector("#pickMenu");
const pickMenuClose = document.querySelector("#pickMenuClose");
const pickGroup = document.querySelector("#pickGroup");
const pickSubgroup = document.querySelector("#pickSubgroup");
const pickTeacher = document.querySelector("#pickTeacher");
const pickGroupField = document.querySelector("#pickGroupField");
const pickSubgroupField = document.querySelector("#pickSubgroupField");
const settingsGroup = document.querySelector("#settingsGroup");
const settingsSubgroup = document.querySelector("#settingsSubgroup");
const settingsTeacher = document.querySelector("#settingsTeacher");
const settingsGroupField = document.querySelector("#settingsGroupField");
const settingsSubgroupField = document.querySelector("#settingsSubgroupField");
const showGroup = document.querySelector("#showGroup");
const orderChoices = document.querySelector("#orderChoices");
const showTeacher = document.querySelector("#showTeacher");
const showSubgroup = document.querySelector("#showSubgroup");
const showKind = document.querySelector("#showKind");
const MOTION_KEYS = ["lesson", "day", "calendar", "days", "windows"];
const warnOnOpen = document.querySelector("#warnOnOpen");
const syncStatus = document.querySelector("#syncStatus");
const syncCodeButton = document.querySelector("#syncCodeButton");
const syncCode = document.querySelector("#syncCode");
const copyCodeButton = document.querySelector("#copyCodeButton");
const installCodeStatus = document.querySelector("#installCodeStatus");
const linkDialog = document.querySelector("#linkDialog");
const linkForm = document.querySelector("#linkForm");
const linkCodeInput = document.querySelector("#linkCodeInput");
const linkStatus = document.querySelector("#linkStatus");
const linkSkip = document.querySelector("#linkSkip");
const settingsLink = document.querySelector("#settingsLink");
const saveSettings = document.querySelector("#saveSettings");

function historyCutoff() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit"
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year").value);
  const month = Number(parts.find((part) => part.type === "month").value);
  const previous = new Date(Date.UTC(year, month - 2, 1));
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function historyLocked(iso) {
  return Boolean(iso) && iso < historyCutoff();
}

function formatISO(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseISO(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function plural(count, one, few, many) {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

/** Родительный падеж после «до начала» и «до конца»: 1 минуты, 2 минут, 21 минуты. */
function genitiveMinutes(count) {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  return last === 1 && abs !== 11 ? "минуты" : "минут";
}

/** «1 п/гр» и «1» приводятся к одному номеру. Пустое значение — занятие всей группы. */
function subgroupNumber(value) {
  if (value == null) return null;
  const match = String(value).match(/(\d+)/);
  return match ? match[1] : null;
}

function shiftNumber(value) {
  if (value == null) return 99;
  const match = String(value).match(/(\d+)/);
  return match ? Number(match[1]) : 99;
}

function formatTime(value) {
  return String(value).replace(/\s*-\s*/, "–");
}

function timeTable(lesson) {
  const practice = lesson && lesson.kind === "practice";
  const short = lesson && lesson.date === SHORT_DAY;
  if (practice) return short ? SHORT_SHIFT_TIMES : SHIFT_TIMES;
  return short ? SHORT_PAIR_TIMES : PAIR_TIMES;
}

function officialTime(lesson) {
  if (!lesson || lesson.added || lesson.date !== SHORT_DAY) return lesson && lesson.time ? formatTime(lesson.time) : "";
  const key = lesson.kind === "practice" ? String(shiftNumber(lesson.shift)) : String(Number(lesson.pair));
  return timeTable(lesson)[key] || (lesson.time ? formatTime(lesson.time) : "");
}

function displayText(value, fallback) {
  if (value == null || String(value).trim() === "") return fallback;
  return String(value).trim();
}

/**
 * Общий порядок: дата, номер пары, смена, подгруппа.
 * Номер занятия по предмету считается уже в этом порядке.
 */
function compareLessons(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const pairA = a.pair == null || a.pair === "" ? 99 : Number(a.pair);
  const pairB = b.pair == null || b.pair === "" ? 99 : Number(b.pair);
  if (pairA !== pairB) return pairA - pairB;
  const shiftDiff = shiftNumber(a.shift) - shiftNumber(b.shift);
  if (shiftDiff !== 0) return shiftDiff;
  return (subgroupNumber(a.subgroup) || "").localeCompare(subgroupNumber(b.subgroup) || "", "ru", { numeric: true });
}

function indexByGroup(list) {
  const byGroup = new Map();
  for (const item of list) {
    if (!item || typeof item.group !== "string" || !DATE_RE.test(item.date || "")) continue;
    const group = item.group.trim();
    if (!group) continue;
    let bucket = byGroup.get(group);
    if (!bucket) {
      bucket = [];
      byGroup.set(group, bucket);
    }
    bucket.push(item);
  }
  for (const bucket of byGroup.values()) bucket.sort(compareLessons);
  return byGroup;
}

/**
 * Цвет и номер занятия считаются один раз на исходной записи.
 * Теория с номером подгруппы красится отдельно от общей теории.
 * Счётчик предмета — это занятия той же группы, того же типа и той же подгруппы.
 */
function stampLessons(byGroup, type) {
  for (const [group, lessons] of byGroup) {
    const buckets = new Map();
    for (const lesson of lessons) {
      const subgroup = subgroupNumber(lesson.subgroup);
      lesson.kind = type === "practice" ? "practice" : (subgroup ? "split" : "theory");
      lesson.id = noteKey(lesson);
      const subject = displayText(lesson.subject, "Без названия");
      const key = `${group}|${type}|${subject}|${subgroup || ""}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = [];
        buckets.set(key, bucket);
      }
      bucket.push(lesson);
    }
    for (const bucket of buckets.values()) {
      const total = bucket.length;
      bucket.forEach((lesson, index) => {
        lesson.progress = { index: index + 1, total, left: total - index - 1 };
      });
    }
  }
}

function systemScheme() {
  if (tg?.colorScheme === "dark" || tg?.colorScheme === "light") return tg.colorScheme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function resolvedScheme() {
  return state.theme === "light" || state.theme === "dark" ? state.theme : systemScheme();
}

function themeBackground(scheme) {
  const dark = scheme === "dark";
  const simple = state.look === "simple";
  if (dark) return simple ? "#141820" : "#05060a";
  return simple ? "#f8fafd" : "#f4f6fb";
}

function applyTheme(scheme) {
  const dark = scheme === "dark";
  document.documentElement.classList.toggle("theme-dark", dark);
  document.documentElement.classList.toggle("theme-light", !dark);
  document.body.classList.toggle("theme-dark", dark);
  document.body.classList.toggle("theme-light", !dark);
  const background = themeBackground(scheme);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.content = background;
  if (!tg) return;
  try { tg.setHeaderColor(background); } catch (error) { /* старые клиенты */ }
  try { tg.setBackgroundColor(background); } catch (error) { /* старые клиенты */ }
  try { tg.setBottomBarColor(background); } catch (error) { /* старые клиенты */ }
}

/* Прозрачная шапка Telegram, чтобы неоновый фон доходил до надписи мини-приложения. */
function openFullscreen() {
  if (!tg || typeof tg.requestFullscreen !== "function") return;
  try {
    if (typeof tg.isVersionAtLeast === "function" && !tg.isVersionAtLeast("8.0")) return;
    if (tg.isFullscreen) return;
    tg.requestFullscreen();
  } catch (error) { /* клиент без полноэкранного режима */ }
}

function applyLook() {
  const simple = state.look === "simple";
  document.documentElement.classList.toggle("look-simple", simple);
  document.documentElement.classList.toggle("look-standard", !simple);
  document.body.classList.toggle("look-simple", simple);
  document.body.classList.toggle("look-standard", !simple);
}

function applyColors() {
  const map = { practice: "--c-practice", theory: "--c-theory", split: "--c-split" };
  for (const node of [document.documentElement, document.body]) {
    if (!node) continue;
    for (const [key, variable] of Object.entries(map)) {
      if (state.colors[key]) node.style.setProperty(variable, state.colors[key]);
      else node.style.removeProperty(variable);
    }
  }
}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (error) {
    return {};
  }
}

function parseNotesPayload(raw) {
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (parsed.items && typeof parsed.items === "object") {
    return { savedAt: Number(parsed.savedAt) || 0, items: parsed.items };
  }
  return { savedAt: 0, items: parsed };
}

function loadNotes() {
  try {
    const payload = parseNotesPayload(localStorage.getItem(NOTES_KEY));
    if (!payload) return { savedAt: 0, items: {} };
    return payload;
  } catch (error) {
    return { savedAt: 0, items: {} };
  }
}

/** Заметка привязана к конкретной паре и остаётся только на этом устройстве. */
function noteKey(lesson) {
  return [
    lesson.date || "",
    lesson.group || "",
    lesson.kind || "",
    displayText(lesson.subject, ""),
    lesson.time || "",
    subgroupNumber(lesson.subgroup) || "",
    lesson.pair == null ? "" : String(lesson.pair),
    lesson.shift || "",
    displayText(lesson.teacher, "")
  ].join("|");
}

const loadedNotes = loadNotes();
const notes = loadedNotes.items;
let notesSavedAt = loadedNotes.savedAt;
let filtersSavedAt = Number(loadPrefs().savedAt) || 0;
let remoteTimer = 0;

/** DeviceStorage переживает закрытие Telegram. CloudStorage — запасной вариант. */
function noteBackend() {
  if (tg?.DeviceStorage && typeof tg.DeviceStorage.setItem === "function") return tg.DeviceStorage;
  if (tg?.CloudStorage && typeof tg.CloudStorage.setItem === "function") return tg.CloudStorage;
  return null;
}

function storageGet(store, key) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value == null ? null : String(value));
    };
    try {
      const result = store.getItem(key, (error, value) => finish(error ? null : value));
      if (result && typeof result.then === "function") {
        result.then((value) => finish(value)).catch(() => finish(null));
      }
    } catch (error) {
      finish(null);
    }
  });
}

function storageSet(store, key, value) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    try {
      const result = store.setItem(key, value, (error) => finish(!error));
      if (result && typeof result.then === "function") {
        result.then(() => finish(true)).catch(() => finish(false));
      }
    } catch (error) {
      finish(false);
    }
  });
}

function notesPayload() {
  return JSON.stringify({ savedAt: notesSavedAt, items: notes });
}

function replaceNotes(items) {
  for (const key of Object.keys(notes)) delete notes[key];
  Object.assign(notes, items || {});
}

let remoteChain = Promise.resolve();

function writeRemote(prefix, payload, savedAt) {
  remoteChain = remoteChain.then(() => writeRemoteNow(prefix, payload, savedAt)).catch(() => {});
}

async function writeRemoteNow(prefix, payload, savedAt) {
  const store = noteBackend();
  if (!store) return;
  const chunks = [];
  for (let index = 0; index < payload.length; index += 3500) {
    chunks.push(payload.slice(index, index + 3500));
  }
  if (!chunks.length) chunks.push("");
  const saved = await storageSet(store, prefix, JSON.stringify({ n: chunks.length, savedAt }));
  if (!saved) return;
  for (let index = 0; index < chunks.length; index += 1) {
    await storageSet(store, `${prefix}-${index}`, chunks[index]);
  }
}

async function readRemote(prefix, parse) {
  const store = noteBackend();
  if (!store) return null;
  const metaRaw = await storageGet(store, prefix);
  if (!metaRaw) return null;
  try {
    const meta = JSON.parse(metaRaw);
    const count = Number(meta.n) || 0;
    let payload = "";
    for (let index = 0; index < count; index += 1) {
      const part = await storageGet(store, `${prefix}-${index}`);
      if (part == null) return null;
      payload += part;
    }
    return (parse || parseNotesPayload)(payload);
  } catch (error) {
    return null;
  }
}

/** Подтягивает заметки, записанные до закрытия, и не затирает более свежую копию. */
async function restoreNotes() {
  const remote = await readRemote("cs-notes");
  if (!remote) {
    if (Object.keys(notes).length) writeRemote("cs-notes", notesPayload(), notesSavedAt);
    return;
  }
  if (remote.savedAt > notesSavedAt) {
    replaceNotes(remote.items);
    notesSavedAt = remote.savedAt;
    try {
      localStorage.setItem(NOTES_KEY, notesPayload());
    } catch (error) {
      /* Локальная копия необязательна, если есть хранилище Telegram. */
    }
    if (!appContent.hidden) render();
    return;
  }
  if (notesSavedAt > remote.savedAt || Object.keys(notes).length) writeRemote("cs-notes", notesPayload(), notesSavedAt);
}

function saveNotes() {
  notesSavedAt = Date.now();
  const payload = notesPayload();
  try {
    localStorage.setItem(NOTES_KEY, payload);
  } catch (error) {
    /* В приватном режиме браузер может запретить localStorage. */
  }
  window.clearTimeout(remoteTimer);
  remoteTimer = window.setTimeout(() => writeRemote("cs-notes", payload, notesSavedAt), 200);
  scheduleCloudPush();
}

function flushNotes() {
  window.clearTimeout(remoteTimer);
  if (!notesSavedAt && !Object.keys(notes).length) return;
  if (!notesSavedAt) notesSavedAt = Date.now();
  const payload = notesPayload();
  try {
    localStorage.setItem(NOTES_KEY, payload);
  } catch (error) {
    /* Локальная копия необязательна, если есть хранилище Telegram. */
  }
  writeRemote("cs-notes", payload, notesSavedAt);
  pushCloud();
}

function normalizeAdded(item) {
  if (!item || typeof item !== "object" || !item.id || !DATE_RE.test(String(item.date || ""))) return null;
  const kind = item.kind === "practice" || item.kind === "split" || item.kind === "theory" ? item.kind : "theory";
  return {
    id: String(item.id),
    added: true,
    date: String(item.date),
    group: item.group ? String(item.group) : "",
    teacher: item.teacher ? String(item.teacher) : "",
    kind,
    subject: item.subject ? String(item.subject).trim() : "",
    time: item.time ? formatTime(item.time) : "",
    pair: item.pair == null || item.pair === "" ? "" : String(item.pair),
    shift: item.shift ? String(item.shift) : "",
    subgroup: subgroupNumber(item.subgroup) || "",
    room: item.room ? String(item.room).trim() : ""
  };
}

function parseEditsPayload(raw) {
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const added = Array.isArray(parsed.added) ? parsed.added.map(normalizeAdded).filter(Boolean) : [];
  if (parsed.items && typeof parsed.items === "object" && !Array.isArray(parsed.items)) {
    return { savedAt: Number(parsed.savedAt) || 0, items: parsed.items, added };
  }
  return { savedAt: 0, items: parsed, added };
}

function loadEditsStore() {
  try {
    return parseEditsPayload(localStorage.getItem(EDITS_KEY)) || { savedAt: 0, items: {}, added: [] };
  } catch (error) {
    return { savedAt: 0, items: {}, added: [] };
  }
}

const loadedEdits = loadEditsStore();
const edits = loadedEdits.items;
const addedLessons = loadedEdits.added;
let editsSavedAt = loadedEdits.savedAt;
let addCustomSubject = false;
let editCustomSubject = false;
let editsTimer = 0;
let editingId = "";
let purgingId = "";
let pendingConflict = null;

function editsPayload() {
  return JSON.stringify({ savedAt: editsSavedAt, items: edits, added: addedLessons });
}

function replaceEdits(items, added) {
  invalidateLessons();
  for (const key of Object.keys(edits)) delete edits[key];
  Object.assign(edits, items || {});
  addedLessons.splice(0, addedLessons.length, ...(added || []));
}

async function restoreEdits() {
  const remote = await readRemote("cs-edits", parseEditsPayload);
  if (!remote) {
    if (Object.keys(edits).length || addedLessons.length) writeRemote("cs-edits", editsPayload(), editsSavedAt);
    return;
  }
  if (remote.savedAt > editsSavedAt) {
    replaceEdits(remote.items, remote.added);
    editsSavedAt = remote.savedAt;
    try { localStorage.setItem(EDITS_KEY, editsPayload()); } catch (error) { /* локальная копия необязательна */ }
    if (!appContent.hidden) render();
    return;
  }
  if (editsSavedAt > remote.savedAt || Object.keys(edits).length || addedLessons.length) writeRemote("cs-edits", editsPayload(), editsSavedAt);
}

function saveEdits() {
  invalidateLessons();
  editsSavedAt = Date.now();
  const payload = editsPayload();
  try { localStorage.setItem(EDITS_KEY, payload); } catch (error) { /* хранилище может быть запрещено */ }
  window.clearTimeout(editsTimer);
  editsTimer = window.setTimeout(() => writeRemote("cs-edits", payload, editsSavedAt), 200);
  scheduleCloudPush();
}

function flushEdits() {
  window.clearTimeout(editsTimer);
  if (!editsSavedAt && !Object.keys(edits).length && !addedLessons.length) return;
  if (!editsSavedAt) editsSavedAt = Date.now();
  const payload = editsPayload();
  try { localStorage.setItem(EDITS_KEY, payload); } catch (error) { /* локальная копия необязательна */ }
  writeRemote("cs-edits", payload, editsSavedAt);
  pushCloud();
}

/** Личная правка не меняет общий файл: в карточке показывается копия. */
function viewLesson(lesson) {
  const edit = edits[lesson.id];
  const scheduled = officialTime(lesson);
  if (!edit) {
    if (!scheduled || scheduled === formatTime(lesson.time || "")) return lesson;
    return { ...lesson, time: scheduled };
  }
  if (edit.deleted) return null;
  const copy = { ...lesson, personal: true };
  if (edit.time != null) copy.time = edit.time;
  else if (scheduled) copy.time = scheduled;
  if (edit.subject != null) copy.subject = edit.subject;
  if (edit.subgroup != null) copy.subgroup = edit.subgroup;
  if (edit.room != null) copy.room = edit.room;
  if (edit.pair != null && edit.pair !== "") copy.pair = edit.pair;
  if (edit.shift != null && edit.shift !== "") copy.shift = edit.shift;
  if (edit.teacher != null) copy.teacher = edit.teacher;
  if (lesson.kind !== "practice") copy.kind = subgroupNumber(copy.subgroup) ? "split" : "theory";
  return copy;
}

function saveState() {
  const next = {
    group: state.group,
    subgroup: state.subgroup,
    heldSubgroup: state.heldSubgroup,
    teacher: state.teacher,
    theme: state.theme,
    look: state.look,
    colors: state.colors,
    showGroup: state.showGroup,
    showTeacher: state.showTeacher,
    showSubgroup: state.showSubgroup,
    showKind: state.showKind,
    motion: { ...state.motion },
    animations: MOTION_KEYS.every((key) => state.motion[key] !== false),
    blockOrder: state.blockOrder,
    warnOnOpen: state.warnOnOpen,
    subgroupMenu: 3,
    listsDefault: 5,
    pickerReset: 2
  };
  const previous = loadPrefs();
  const same = ["group", "subgroup", "teacher", "theme", "look", "showGroup", "showTeacher", "showSubgroup", "blockOrder", "warnOnOpen", "subgroupMenu", "listsDefault", "pickerReset"]
    .every((key) => JSON.stringify(previous[key]) === JSON.stringify(next[key]))
    && (previous.heldSubgroup || "") === (next.heldSubgroup || "")
    && (previous.showKind !== false) === next.showKind
    && MOTION_KEYS.every((key) => motionEnabled(previous, key) === (next.motion[key] !== false))
    && JSON.stringify(previous.colors || {}) === JSON.stringify(next.colors);
  if (!same) filtersSavedAt = Date.now();
  next.savedAt = filtersSavedAt;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (error) {
    /* В приватном режиме браузер может запретить localStorage. */
  }
  if (!same) scheduleCloudPush();
}

const SYNC_DEVICE = DEVICE_KEY;
let cloudTimer = 0;
let applyingCloud = false;

function syncUrl() {
  const meta = document.querySelector('meta[name="sync-url"]');
  return (meta && meta.content || "").trim().replace(/\/$/, "");
}

/** 1 декабря — 4 февраля по дате сервера. 5 февраля зимнее оформление уже выключено. */
function winterSeason(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!match) return false;
  const month = Number(match[2]);
  const day = Number(match[3]);
  return month === 12 || month === 1 || (month === 2 && day < 5);
}

function moscowISO(instant) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(instant);
}

/** День с сервера. Часы телефона не используются: смена даты на устройстве зиму не включает. */
async function serverDay() {
  const url = syncUrl();
  if (url) {
    try {
      const response = await fetch(`${url}/v1/now`, { cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        if (/^\d{4}-\d{2}-\d{2}$/.test(data && data.date || "")) return data.date;
      }
    } catch (error) { /* запасной заголовок Date ниже */ }
  }
  try {
    const response = await fetch(new URL(".", location.href), { method: "HEAD", cache: "no-store" });
    const header = response.headers.get("date");
    const instant = header ? new Date(header) : new Date(NaN);
    if (!Number.isNaN(instant.getTime())) return moscowISO(instant);
  } catch (error) { /* без даты сервера зимний вид не включается */ }
  return "";
}

async function applySeason() {
  const day = await serverDay();
  document.documentElement.classList.toggle("winter", winterSeason(day));
}

function deviceToken() {
  try { return localStorage.getItem(SYNC_DEVICE) || ""; } catch (error) { return ""; }
}

function cloudAuthHeaders() {
  const headers = { "content-type": "application/json" };
  const initData = tg?.initData || "";
  if (initData) headers["x-telegram-init-data"] = initData;
  else if (deviceToken()) headers.authorization = `Bearer ${deviceToken()}`;
  else return null;
  return headers;
}

function cloudSnapshot() {
  return {
    filters: {
      savedAt: filtersSavedAt,
      group: state.group,
      subgroup: state.subgroup,
      heldSubgroup: state.heldSubgroup,
      teacher: state.teacher,
      theme: state.theme,
      look: state.look,
      colors: state.colors,
      showGroup: state.showGroup,
      showTeacher: state.showTeacher,
      showSubgroup: state.showSubgroup,
      showKind: state.showKind,
      motion: { ...state.motion },
      animations: MOTION_KEYS.every((key) => state.motion[key] !== false),
      blockOrder: state.blockOrder,
      warnOnOpen: state.warnOnOpen,
      subgroupMenu: 3,
      listsDefault: 5,
      pickerReset: 2
    },
    notes: { savedAt: notesSavedAt, items: notes },
    edits: { savedAt: editsSavedAt, items: edits, added: addedLessons }
  };
}

function scheduleCloudPush() {
  if (applyingCloud || !syncUrl() || !cloudAuthHeaders()) return;
  window.clearTimeout(cloudTimer);
  cloudTimer = window.setTimeout(() => pushCloud(), 400);
}

async function pushCloud() {
  const url = syncUrl();
  const headers = cloudAuthHeaders();
  if (!url || !headers || applyingCloud) return;
  try {
    await fetch(`${url}/v1/state`, { method: "PUT", headers, body: JSON.stringify(cloudSnapshot()), keepalive: true });
  } catch (error) { /* без сети остаётся местная копия */ }
}

function hasNotes() {
  return notesSavedAt > 0 || Object.keys(notes).length > 0;
}

function hasEdits() {
  return editsSavedAt > 0 || Object.keys(edits).length > 0 || addedLessons.length > 0;
}

function hasFilters() {
  return filtersSavedAt > 0 || Boolean(state.group) || state.teacher !== "all";
}

function applyCloudNotes(remote) {
  if (!remote || !(remote.savedAt > notesSavedAt)) return false;
  replaceNotes(remote.items);
  notesSavedAt = remote.savedAt;
  try { localStorage.setItem(NOTES_KEY, notesPayload()); } catch (error) { /* местная копия необязательна */ }
  return true;
}

function applyCloudEdits(remote) {
  if (!remote || !(remote.savedAt > editsSavedAt)) return false;
  replaceEdits(remote.items, remote.added);
  editsSavedAt = remote.savedAt;
  try { localStorage.setItem(EDITS_KEY, editsPayload()); } catch (error) { /* местная копия необязательна */ }
  return true;
}

function applyCloudFilters(remote) {
  if (!remote || !(remote.savedAt > filtersSavedAt)) return false;
  applyingCloud = true;
  if (groups.includes(remote.group)) state.group = remote.group;
  if (remote.teacher === "all" || teachers.includes(remote.teacher)) state.teacher = remote.teacher;
  readPrefs(remote);
  if (state.teacher !== "all") state.subgroup = "all";
  filtersSavedAt = Number(remote.savedAt) || 0;
  if (state.group) groupSelect.value = state.group;
  teacherSelect.value = teachers.includes(state.teacher) ? state.teacher : "all";
  if (!teachers.includes(state.teacher)) state.teacher = "all";
  applyTheme(resolvedScheme());
  applyLook();
  applyColors();
  syncFilterVisibility();
  document.documentElement.classList.toggle("no-entry-warn", !state.warnOnOpen);
  applyMotion();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...remote, savedAt: filtersSavedAt, group: state.group, teacher: state.teacher }));
  } catch (error) { /* местная копия необязательна */ }
  applyingCloud = false;
  return true;
}

/** Забирает более свежие личные данные и отправляет то, что новее на этом телефоне. */
async function pullCloud() {
  const url = syncUrl();
  const headers = cloudAuthHeaders();
  if (!url || !headers) {
    dropOldHistory();
    return;
  }
  let remote = null;
  try {
    const response = await fetch(`${url}/v1/state`, { headers });
    if (!response.ok) {
      if (response.status === 401 && seenIsStale()) forgetPersonal();
      return;
    }
    remote = await response.json();
  } catch (error) {
    dropOldHistory();
    return;
  }
  if (remote.expired || (seenIsStale() && !(Number(remote.lastSeen) > Date.now() - MONTH_MS))) {
    forgetPersonal();
    return;
  }
  rememberSeen(remote.lastSeen || (tg?.initData ? Date.now() : 0));
  const changedNotes = applyCloudNotes(remote.notes);
  const changedEdits = applyCloudEdits(remote.edits);
  const changedFilters = applyCloudFilters(remote.filters);
  const upload = (!remote.notes && hasNotes()) || (!remote.edits && hasEdits()) || (!remote.filters && hasFilters())
    || (remote.notes && notesSavedAt > sectionTime(remote.notes))
    || (remote.edits && editsSavedAt > sectionTime(remote.edits))
    || (remote.filters && filtersSavedAt > sectionTime(remote.filters));
  dropOldHistory();
  if (upload) await pushCloud();
  if ((changedNotes || changedEdits || changedFilters) && !appContent.hidden) render();
}

function sectionTime(section) {
  return Number(section && section.savedAt) || 0;
}

function isHomeShortcut() {
  if (document.documentElement.classList.contains("in-telegram") || tg?.initData) return false;
  const standalone = window.matchMedia("(display-mode: standalone)").matches
    || window.matchMedia("(display-mode: fullscreen)").matches
    || window.matchMedia("(display-mode: minimal-ui)").matches
    || window.navigator.standalone === true;
  return standalone;
}

function needsLinkCode() {
  return Boolean(syncUrl()) && isHomeShortcut() && !deviceToken();
}

function seenIsStale() {
  const seen = Number(localStorage.getItem(SEEN_KEY)) || 0;
  return seen > 0 && Date.now() - seen > MONTH_MS;
}

function rememberSeen(value) {
  const seen = Number(value) || 0;
  if (seen > 0) localStorage.setItem(SEEN_KEY, String(seen));
}

function forgetPersonal() {
  replaceNotes({});
  notesSavedAt = Date.now();
  replaceEdits({}, []);
  editsSavedAt = Date.now();
  filtersSavedAt = 0;
  state.group = "";
  state.teacher = "all";
  state.subgroup = "all";
  try {
    localStorage.setItem(NOTES_KEY, notesPayload());
    localStorage.setItem(EDITS_KEY, editsPayload());
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(SYNC_DEVICE);
    localStorage.removeItem(SEEN_KEY);
  } catch (error) { /* хранилище может быть запрещено */ }
}

function dropOldHistory() {
  const cutoff = historyCutoff();
  let notesChanged = false;
  for (const key of Object.keys(notes)) {
    const date = key.slice(0, 10);
    if (DATE_RE.test(date) && date < cutoff) {
      delete notes[key];
      notesChanged = true;
    }
  }
  let editsChanged = false;
  for (let index = addedLessons.length - 1; index >= 0; index -= 1) {
    if (addedLessons[index].date < cutoff) {
      delete edits[addedLessons[index].id];
      addedLessons.splice(index, 1);
      editsChanged = true;
    }
  }
  for (const key of Object.keys(edits)) {
    const date = key.slice(0, 10);
    if (DATE_RE.test(date) && date < cutoff) {
      delete edits[key];
      editsChanged = true;
    }
  }
  if (notesChanged) saveNotes();
  if (editsChanged) saveEdits();
}

function syncCloudPanel() {
  const url = syncUrl();
  const linked = Boolean(deviceToken());
  saveSettings.hidden = false;
  settingsLink.hidden = !url || linked || !isHomeShortcut();
  if (!url) {
    syncStatus.hidden = false;
    syncStatus.textContent = "Облако ещё не подключено.";
    return;
  }
  if (isHomeShortcut() && !linked) {
    syncStatus.hidden = false;
    syncStatus.textContent = "Код для ярлыка смотрите в пункте 3 окна «Скачать приложение».";
    return;
  }
  syncStatus.hidden = true;
  syncStatus.textContent = "";
}

function copyWithCommand(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "0";
  area.style.fontSize = "16px";
  document.body.appendChild(area);
  const selection = document.getSelection();
  const range = document.createRange();
  range.selectNodeContents(area);
  selection.removeAllRanges();
  selection.addRange(range);
  area.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (error) { ok = false; }
  selection.removeAllRanges();
  area.remove();
  return ok;
}

function copyText(text) {
  if (copyWithCommand(text)) return Promise.resolve(true);
  if (!navigator.clipboard || !navigator.clipboard.writeText) return Promise.resolve(false);
  return navigator.clipboard.writeText(text).then(() => true, () => false);
}

let copyCodeTimer = 0;

async function copySyncCode() {
  const code = syncCode.textContent.replace(/\D/g, "");
  if (code.length !== 6) return;
  const ok = await copyText(code);
  copyCodeButton.textContent = ok ? "Скопировано" : "Не удалось скопировать";
  clearTimeout(copyCodeTimer);
  copyCodeTimer = setTimeout(() => {
    copyCodeButton.textContent = "Скопировать код";
  }, 2000);
}

async function requestSyncCode() {
  const url = syncUrl();
  const headers = cloudAuthHeaders();
  syncCode.hidden = true;
  copyCodeButton.hidden = true;
  copyCodeButton.textContent = "Скопировать код";
  if (!url || !headers) {
    installCodeStatus.textContent = "Код можно получить только внутри Telegram.";
    return;
  }
  try {
    const response = await fetch(`${url}/v1/code`, { method: "POST", headers });
    if (!response.ok) {
      installCodeStatus.textContent = "Не удалось получить код. Откройте мини-приложение заново.";
      return;
    }
    const data = await response.json();
    syncCode.textContent = String(data.code || "");
    syncCode.hidden = !syncCode.textContent;
    copyCodeButton.hidden = syncCode.hidden;
    installCodeStatus.textContent = "Введите этот код в ярлыке. Он действует 10 минут.";
  } catch (error) {
    installCodeStatus.textContent = "Нет связи с облаком.";
  }
}

async function linkSyncDevice(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = form.querySelector(".link-result");
  const input = form.querySelector("input");
  const url = syncUrl();
  const code = input.value.replace(/\D/g, "");
  if (!url || code.length !== 6) {
    status.textContent = "Нужен код из шести цифр.";
    return;
  }
  try {
    const response = await fetch(`${url}/v1/link`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code })
    });
    if (!response.ok) {
      status.textContent = "Код не подошёл или уже истёк. Возьмите новый в Telegram.";
      return;
    }
    const data = await response.json();
    localStorage.setItem(SYNC_DEVICE, data.token);
    location.reload();
  } catch (error) {
    status.textContent = "Нет связи с облаком.";
  }
}

function skipLink() {
  linkGate = false;
  document.documentElement.classList.remove("need-link");
  hideOverlay(linkDialog, () => {
    if (state.warnOnOpen) {
      showOverlay(notice);
      noticeButton.focus({ preventScroll: true });
    }
    if (entryReady) entryReady();
  });
}

/**
 * Фильтр списка.
 * Если преподаватель не выбран, список ограничен группой и включает оба типа занятий.
 * Если выбран, показываются его занятия во всех группах: так преподаватель
 * видит свой день, а студент — у какой группы он сейчас.
 * Подгруппа скрывает чужие подгруппы. Занятие без подгруппы остаётся: оно общее.
 */
function addedForView() {
  if (state.teacher !== "all") return addedLessons.filter((lesson) => !lesson.group && teacherNames(lesson.teacher).includes(state.teacher));
  return addedLessons.filter((lesson) => lesson.group === state.group);
}

/* Преподаватель предмета в расписании этой группы. При нескольких — тот, у кого таких занятий больше. */
function teacherForSubject(subject, kind, subgroup, group) {
  const wanted = displayText(subject, "");
  if (!wanted) return "";
  const lists = group
    ? [...(theoryByGroup.get(group) || []), ...(practiceByGroup.get(group) || [])]
    : sourceLessons().filter((lesson) => !lesson.added);
  let matches = [];
  for (const lesson of lists) {
    if (lesson.added) continue;
    if (displayText(lesson.subject, "") !== wanted) continue;
    if (!displayText(lesson.teacher, "")) continue;
    matches.push(lesson);
  }
  if (kind === "practice") {
    const practice = matches.filter((lesson) => lesson.kind === "practice");
    if (practice.length) matches = practice;
  } else if (kind) {
    const exact = matches.filter((lesson) => lesson.kind === kind);
    const theory = exact.length ? exact : matches.filter((lesson) => lesson.kind !== "practice");
    if (theory.length) matches = theory;
  }
  if (subgroup) {
    const same = matches.filter((lesson) => subgroupNumber(lesson.subgroup) === subgroup);
    if (same.length) matches = same;
  }
  const counts = new Map();
  for (const lesson of matches) {
    const name = displayText(lesson.teacher, "");
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  if (!counts.size) return "";
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"))[0][0];
}

function sourceLessons() {
  const own = addedForView();
  if (state.teacher !== "all") {
    return [
      ...(practiceByTeacher.get(state.teacher) || []),
      ...(theoryByTeacher.get(state.teacher) || []),
      ...own
    ];
  }
  if (!state.group) return own;
  return [
    ...(practiceByGroup.get(state.group) || []),
    ...(theoryByGroup.get(state.group) || []),
    ...own
  ];
}

/**
 * Подгруппа скрывает чужие занятия. Занятие без номера остаётся: оно на всю группу.
 * Теория делится только на две подгруппы, поэтому третья учится со второй.
 */
function lessonMatchesSubgroup(lesson) {
  if (state.subgroup === "all") return true;
  const number = subgroupNumber(lesson.subgroup);
  if (!number) return true;
  if (number === state.subgroup) return true;
  return lesson.kind === "split" && state.subgroup === "3" && number === "2";
}

let lessonStamp = 0;
let lessonCache = null;
let lessonCacheKey = "";

function invalidateLessons() {
  lessonStamp += 1;
}

function filteredLessons() {
  const key = `${state.group}\0${state.teacher}\0${state.subgroup}\0${lessonStamp}`;
  if (lessonCache && lessonCacheKey === key) return lessonCache;
  lessonCache = sourceLessons().map(viewLesson).filter(Boolean).filter(lessonMatchesSubgroup).sort(compareLessons);
  lessonCacheKey = key;
  return lessonCache;
}

/** Неделя считается от понедельника той недели, в которую попадает 1 сентября. */
function academicWeekNumber(iso) {
  const date = parseISO(iso);
  const startYear = date.getMonth() >= 8 ? date.getFullYear() : date.getFullYear() - 1;
  const mondayOf = (value) => {
    const copy = new Date(value.getFullYear(), value.getMonth(), value.getDate());
    copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
    return copy;
  };
  const weeks = Math.round((mondayOf(date) - mondayOf(new Date(startYear, 8, 1))) / 86400000 / 7);
  return weeks + 1;
}

function lessonIsPast(lesson, today, nowMinutes) {
  if (lesson.date < today) return true;
  if (lesson.date > today) return false;
  const span = lessonMinutes(lesson);
  return Boolean(span) && nowMinutes >= span[1];
}

/* «А/Б» — два преподавателя на одном занятии. В карточке строка остаётся целиком. */
function teacherNames(value) {
  const text = value == null ? "" : String(value).trim();
  if (!text) return [];
  return text.split("/").map((part) => part.trim()).filter(Boolean);
}

function indexByTeacher(byGroup) {
  const byTeacher = new Map();
  for (const lessons of byGroup.values()) {
    for (const lesson of lessons) {
      const seen = new Set();
      for (const name of teacherNames(lesson.teacher)) {
        if (seen.has(name)) continue;
        seen.add(name);
        let bucket = byTeacher.get(name);
        if (!bucket) {
          bucket = [];
          byTeacher.set(name, bucket);
        }
        bucket.push(lesson);
      }
    }
  }
  for (const bucket of byTeacher.values()) bucket.sort(compareLessons);
  return byTeacher;
}

function syncSubgroupOptions() {
  const numbers = new Set();
  for (const lesson of sourceLessons()) {
    const number = subgroupNumber(lesson.subgroup);
    if (number) numbers.add(number);
  }
  const sorted = [...numbers].sort((a, b) => Number(a) - Number(b));
  subgroupSelect.replaceChildren();
  subgroupSelect.add(new Option("Все", "all"));
  for (const number of sorted) subgroupSelect.add(new Option(number, number));
  if (state.subgroup !== "all" && !sorted.includes(state.subgroup)) state.subgroup = "all";
  subgroupSelect.value = state.subgroup;
  settingsSubgroup.replaceChildren();
  pickSubgroup.replaceChildren();
  for (const option of subgroupSelect.options) {
    settingsSubgroup.add(new Option(option.text, option.value));
    pickSubgroup.add(new Option(option.text, option.value));
  }
  settingsSubgroup.value = state.subgroup;
  pickSubgroup.value = state.subgroup;
}

function syncCurrentPick() {
  let main = "";
  let sub = "";
  if (state.teacher !== "all") {
    if (!state.showTeacher) main = state.teacher;
  } else {
    if (!state.showGroup && state.group) main = state.group;
    if (!state.showSubgroup) sub = state.subgroup === "all" ? "вся группа" : `${state.subgroup} подгруппа`;
    if (!main) {
      main = sub;
      sub = "";
    }
  }
  const label = [main, sub].filter(Boolean).join(", ");
  currentPick.hidden = !main;
  currentPickMain.textContent = main;
  currentPickSub.hidden = !sub;
  currentPickSub.textContent = sub;
  currentPick.title = label;
  currentPick.setAttribute("aria-label", label ? `${label}. Изменить` : "Изменить");
  if ([...settingsGroup.options].some((option) => option.value === state.group)) settingsGroup.value = state.group;
  if ([...pickGroup.options].some((option) => option.value === state.group)) pickGroup.value = state.group;
  if ([...pickSubgroup.options].some((option) => option.value === state.subgroup)) pickSubgroup.value = state.subgroup;
}

function syncFilters() {
  const byTeacher = state.teacher !== "all";
  groupSelect.disabled = byTeacher;
  subgroupSelect.disabled = byTeacher;
  settingsGroup.disabled = byTeacher;
  settingsSubgroup.disabled = byTeacher;
  pickGroup.disabled = byTeacher;
  pickSubgroup.disabled = byTeacher;
  groupField.classList.toggle("is-disabled", byTeacher);
  subgroupField.classList.toggle("is-disabled", byTeacher);
  settingsGroupField.classList.toggle("is-disabled", byTeacher);
  settingsSubgroupField.classList.toggle("is-disabled", byTeacher);
  pickGroupField.classList.toggle("is-disabled", byTeacher);
  pickSubgroupField.classList.toggle("is-disabled", byTeacher);
  if ([...settingsTeacher.options].some((option) => option.value === state.teacher)) settingsTeacher.value = state.teacher;
  if ([...pickTeacher.options].some((option) => option.value === state.teacher)) pickTeacher.value = state.teacher;
}

function lessonMinutes(lesson) {
  if (!lesson.time) return null;
  const match = String(lesson.time).match(/(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return [Number(match[1]) * 60 + Number(match[2]), Number(match[3]) * 60 + Number(match[4])];
}

function minutesFromNow(iso, minuteOfDay, today, nowMinutes) {
  const days = Math.round((parseISO(iso).getTime() - parseISO(today).getTime()) / 86400000);
  return days * 1440 + minuteOfDay - nowMinutes;
}

function formatAhead(mins) {
  if (mins < 60) return `${mins} ${genitiveMinutes(mins)}`;
  if (mins < 1440) {
    const hours = Math.floor(mins / 60);
    const rest = mins % 60;
    const hoursText = `${hours} ${plural(hours, "час", "часа", "часов")}`;
    return rest ? `${hoursText} ${rest} ${genitiveMinutes(rest)}` : hoursText;
  }
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const daysText = `${days} ${plural(days, "день", "дня", "дней")}`;
  return hours ? `${daysText} ${hours} ${plural(hours, "час", "часа", "часов")}` : daysText;
}

/**
 * Ближайшее занятие с часами.
 * Если до него больше 15 часов, строка скрыта.
 * Красный — до начала 30 минут и меньше. Зелёный — до конца 10 минут и меньше.
 */
let pastStamp = "";

function refreshPastLessons() {
  const now = new Date();
  const today = formatISO(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const stamp = `${today}:${nowMinutes}`;
  if (stamp === pastStamp) return;
  pastStamp = stamp;
  for (const article of lessonsBox.querySelectorAll(".lesson")) {
    const hasTime = article.dataset.start != null && article.dataset.end != null;
    const start = Number(article.dataset.start);
    const end = Number(article.dataset.end);
    const date = article.dataset.date || "";
    const current = hasTime && date === today && nowMinutes >= start && nowMinutes < end;
    const past = date < today || (hasTime && date === today && nowMinutes >= end);
    article.classList.toggle("is-now", current);
    article.classList.toggle("is-past", past && !current);
  }
}

/**
 * Ближайшее занятие с часами.
 * Если до него больше 15 часов, строка скрыта.
 * Красный — до начала 30 минут и меньше. Зелёный — до конца 10 минут и меньше.
 * Ползунок есть только у текущей пары: к концу он доходит до правого края.
 */
function renderCountdown() {
  const now = new Date();
  const today = formatISO(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowSeconds = nowMinutes * 60 + now.getSeconds();
  let current = null;
  let next = null;

  for (const lesson of filteredLessons()) {
    const span = lessonMinutes(lesson);
    if (!span) continue;
    const brief = lessonBrief(lesson);
    if (lesson.date === today && nowMinutes >= span[0] && nowMinutes < span[1]) {
      const left = span[1] - nowMinutes;
      if (!current || left < current.left) current = { left, start: span[0], end: span[1], briefs: [brief] };
      else if (left === current.left && !current.briefs.includes(brief)) current.briefs.push(brief);
    } else {
      const until = minutesFromNow(lesson.date, span[0], today, nowMinutes);
      if (until <= 0) continue;
      if (!next || until < next.until) next = { until, briefs: [brief] };
      else if (until === next.until && !next.briefs.includes(brief)) next.briefs.push(brief);
    }
  }

  refreshPastLessons();

  if (current) {
    countdown.hidden = false;
    countdown.className = `countdown${current.left <= 10 ? " is-ending" : ""}`;
    fillCountdown(`До конца занятия ${formatAhead(current.left)}`, current.briefs);
    const progress = (nowSeconds - current.start * 60) / ((current.end - current.start) * 60);
    timeTrack.hidden = false;
    timeFill.style.width = `${Math.min(100, Math.max(0, progress * 100))}%`;
    return;
  }
  timeTrack.hidden = true;
  timeFill.style.width = "0%";
  if (next && next.until <= 15 * 60) {
    countdown.hidden = false;
    countdown.className = `countdown${next.until <= 30 ? " is-soon" : ""}`;
    fillCountdown(`До начала занятия ${formatAhead(next.until)}`, next.briefs);
    return;
  }
  countdown.hidden = true;
  countdownText.replaceChildren();
  countdown.className = "countdown";
}

function lessonBrief(lesson) {
  const subject = displayText(lesson.subject, "Занятие");
  const time = lesson.time ? formatTime(lesson.time) : "";
  return time ? `${subject}, ${time}` : subject;
}

function fillCountdown(title, briefs) {
  const detailText = briefs.join(" · ");
  const line = countdownText.firstElementChild;
  const detail = line && line.nextElementSibling;
  if (line && detail && line.textContent === title && detail.textContent === detailText) return;
  countdownText.replaceChildren();
  const nextLine = document.createElement("span");
  nextLine.textContent = title;
  const nextDetail = document.createElement("span");
  nextDetail.className = "countdown-lesson";
  nextDetail.textContent = detailText;
  countdownText.append(nextLine, nextDetail);
}

function setToday() {
  const now = new Date();
  state.year = now.getFullYear();
  state.month = now.getMonth();
  state.selected = formatISO(now);
}

/** Если сегодняшние занятия уже закончились, открывает следующий учебный день. */
function openNearestDay() {
  const now = new Date();
  const today = formatISO(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const lessons = filteredLessons();
  const todayOpen = lessons.some((lesson) => {
    if (lesson.date !== today) return false;
    const span = lessonMinutes(lesson);
    return !span || nowMinutes < span[1];
  });
  const next = todayOpen ? null : lessons.find((lesson) => lesson.date > today);
  const iso = next ? next.date : today;
  const date = parseISO(iso);
  state.year = date.getFullYear();
  state.month = date.getMonth();
  state.selected = iso;
}

function mondayOf(iso) {
  const date = parseISO(iso);
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return copy;
}

function formatDaySpan(start, end) {
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()}–${end.getDate()} ${MONTHS_GEN[end.getMonth()]}`;
  }
  return `${start.getDate()} ${MONTHS_GEN[start.getMonth()]} – ${end.getDate()} ${MONTHS_GEN[end.getMonth()]}`;
}

function syncWeekButton() {
  weekButton.textContent = state.weekView ? "Один день" : "На неделю";
  weekButton.classList.toggle("is-on", state.weekView);
  weekButton.setAttribute("aria-pressed", state.weekView ? "true" : "false");
}

/**
 * Календарь: шесть недель, неделя начинается с понедельника.
 * Точки — по одной на занятие после фильтра группы и подгруппы, цвет как у типа.
 * Один тип дополнительно закрашивает клетку. Дни соседних месяцев видны в сетке
 * текущего месяца бледными. Слева и справа заранее собраны соседние месяцы:
 * при свайпе они въезжают на место, а всё, что вышло за край календаря, обрезается.
 */
function kindsForMonth(lessons, year, month) {
  const kindsByDate = new Map();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  for (const lesson of lessons) {
    if (!lesson.date.startsWith(monthPrefix)) continue;
    let day = kindsByDate.get(lesson.date);
    if (!day) {
      day = { kinds: new Set(), dots: [] };
      kindsByDate.set(lesson.date, day);
    }
    const kind = lesson.kind === "practice" || lesson.kind === "split" || lesson.kind === "theory" ? lesson.kind : "theory";
    day.kinds.add(kind);
    day.dots.push(kind);
  }
  return kindsByDate;
}

function fillMonth(target, year, month, kindsByDate) {
  const firstWeekday = new Date(year, month, 1).getDay();
  const offset = (firstWeekday + 6) % 7;
  const today = formatISO(new Date());
  const fragment = document.createDocumentFragment();

  for (let cell = 0; cell < 42; cell += 1) {
    const date = new Date(year, month, 1 - offset + cell);
    const iso = formatISO(date);
    const inMonth = date.getMonth() === month;
    const day = inMonth ? kindsByDate.get(iso) : null;
    const kinds = day ? day.kinds : null;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day";
    button.dataset.date = iso;
    if (!inMonth) button.classList.add("is-outside");
    if (date.getDay() === 0 || date.getDay() === 6) button.classList.add("is-weekend");
    if (iso === today) {
      button.classList.add("is-today");
      button.setAttribute("aria-current", "date");
    }
    if (iso === state.selected) button.classList.add("is-selected");
    if (kinds && kinds.has("theory") && kinds.has("split")) button.classList.add("tone-theory");
    else if (kinds && kinds.size === 1) button.classList.add(`tone-${[...kinds][0]}`);
    button.setAttribute("aria-pressed", iso === state.selected ? "true" : "false");
    const kindWords = kinds ? KIND_ORDER.filter((kind) => kinds.has(kind)).map((kind) => KIND_WORD[kind]) : [];
    button.setAttribute(
      "aria-label",
      `${date.getDate()} ${MONTHS_GEN[date.getMonth()]}${kindWords.length ? `, ${kindWords.join(", ")}` : ""}`
    );

    const number = document.createElement("span");
    number.textContent = String(date.getDate());
    const dots = document.createElement("span");
    dots.className = "dots";
    dots.setAttribute("aria-hidden", "true");
    if (day) {
      for (const kind of day.dots) {
        const dot = document.createElement("span");
        dot.className = `dot dot-${kind}`;
        dots.append(dot);
      }
    }
    button.append(number, dots);
    fragment.append(button);
  }

  target.replaceChildren(fragment);
}

/** Кнопка тускнеет, только когда на экране уже открыт сегодняшний день. */
function syncTodayButton() {
  const now = new Date();
  const showingToday = state.selected === formatISO(now)
    && state.year === now.getFullYear()
    && state.month === now.getMonth();
  todayButton.classList.toggle("is-quiet", showingToday);
  todayButton.disabled = showingToday;
}

function syncTrackAccess() {
  calendarPrev.inert = true;
  calendarNext.inert = true;
  calendarGrid.inert = false;
  calendarPrev.classList.add("is-side");
  calendarNext.classList.add("is-side");
  calendarGrid.classList.remove("is-side");
  calendarPrev.setAttribute("aria-hidden", "true");
  calendarNext.setAttribute("aria-hidden", "true");
  calendarGrid.removeAttribute("aria-hidden");
}

function renderCalendar() {
  monthLabel.textContent = `${MONTHS[state.month]} ${state.year}`;
  const lessons = filteredLessons();
  const prev = new Date(state.year, state.month - 1, 1);
  const next = new Date(state.year, state.month + 1, 1);
  fillMonth(calendarPrev, prev.getFullYear(), prev.getMonth(), kindsForMonth(lessons, prev.getFullYear(), prev.getMonth()));
  fillMonth(calendarGrid, state.year, state.month, kindsForMonth(lessons, state.year, state.month));
  fillMonth(calendarNext, next.getFullYear(), next.getMonth(), kindsForMonth(lessons, next.getFullYear(), next.getMonth()));
  syncTrackAccess();
  syncTodayButton();
}

const TRACK_CENTER = -100 / 3;

function placeTrack(percent, animate) {
  calendarTrack.classList.toggle("is-dragging", !animate);
  calendarTrack.style.transition = animate ? "transform 0.28s ease" : "none";
  calendarTrack.style.transform = `translateX(${percent}%)`;
}

function resetCalendarMotion() {
  placeTrack(TRACK_CENTER, false);
}

function changeMonth(delta) {
  const next = new Date(state.year, state.month + delta, 1);
  state.year = next.getFullYear();
  state.month = next.getMonth();
  renderCalendar();
}

function shiftMonth(delta) {
  slideToMonth(delta);
}

let slideTimer = 0;
let slideHandler = null;

function clearSlide() {
  window.clearTimeout(slideTimer);
  if (slideHandler) calendarTrack.removeEventListener("transitionend", slideHandler);
  slideTimer = 0;
  slideHandler = null;
}

/**
 * Соседний месяц уже на экране. Переставляем его в центр без скачка
 * и дорисовываем новый месяц с другого края.
 */
function adoptIncomingMonth(direction) {
  if (direction > 0) {
    const recycled = calendarPrev;
    calendarPrev = calendarGrid;
    calendarGrid = calendarNext;
    calendarNext = recycled;
  } else {
    const recycled = calendarNext;
    calendarNext = calendarGrid;
    calendarGrid = calendarPrev;
    calendarPrev = recycled;
  }
  calendarTrack.replaceChildren(calendarPrev, calendarGrid, calendarNext);
  const shown = new Date(state.year, state.month + direction, 1);
  state.year = shown.getFullYear();
  state.month = shown.getMonth();
  monthLabel.textContent = `${MONTHS[state.month]} ${state.year}`;
  const edge = new Date(state.year, state.month + direction, 1);
  fillMonth(
    direction > 0 ? calendarNext : calendarPrev,
    edge.getFullYear(),
    edge.getMonth(),
    kindsForMonth(filteredLessons(), edge.getFullYear(), edge.getMonth())
  );
  syncTodayButton();
  syncTrackAccess();
  placeTrack(TRACK_CENTER, false);
}

/** Доводит уже видимый соседний месяц до конца и оставляет его на месте. */
function slideToMonth(direction) {
  const reduce = !motionOn("calendar");
  clearSlide();
  if (reduce) {
    changeMonth(direction);
    resetCalendarMotion();
    return;
  }
  const page = 100 / 3;
  placeTrack(direction > 0 ? TRACK_CENTER - page : TRACK_CENTER + page, true);
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    clearSlide();
    adoptIncomingMonth(direction);
  };
  slideHandler = (event) => {
    if (event.propertyName !== "transform") return;
    settle();
  };
  calendarTrack.addEventListener("transitionend", slideHandler);
  slideTimer = window.setTimeout(settle, 360);
}

function isShift(lesson) {
  return lesson.kind === "practice";
}

function unitAccusative(lesson) {
  return isShift(lesson) ? "смену" : "пару";
}

function lessonActions(lesson) {
  if (historyLocked(lesson.date)) return null;
  const row = document.createElement("div");
  row.className = "lesson-actions";
  const name = unitAccusative(lesson);
  row.append(
    actionButton(`Изменить ${name}`, "edit", lesson.id, "M12.2 3.6l4.2 4.2M3 17l1-4.2L13.4 3.4a1.5 1.5 0 0 1 2.1 0l1.1 1.1a1.5 1.5 0 0 1 0 2.1L7.2 16 3 17z"),
    actionButton(`Удалить ${name}`, "delete", lesson.id, "M4.5 6.5h11M8 6.5V4.8h4v1.7M6.2 6.5l.6 9h6.4l.6-9")
  );
  return row;
}

function actionButton(label, action, id, path) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-btn";
  button.setAttribute("aria-label", label);
  button.dataset[action] = id;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  line.setAttribute("d", path);
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", "currentColor");
  line.setAttribute("stroke-width", "1.6");
  line.setAttribute("stroke-linecap", "round");
  line.setAttribute("stroke-linejoin", "round");
  svg.append(line);
  button.append(svg);
  return button;
}

function sourceById(id) {
  const added = addedLessons.find((item) => item.id === id);
  if (added) return added;
  for (const map of [theoryByGroup, practiceByGroup]) {
    for (const list of map.values()) {
      const found = list.find((item) => item.id === id);
      if (found) return found;
    }
  }
  return null;
}

function fieldsOf(lesson) {
  const shift = shiftNumber(lesson.shift);
  return {
    time: lesson.time ? formatTime(lesson.time) : "",
    subject: displayText(lesson.subject, ""),
    subgroup: subgroupNumber(lesson.subgroup) || "",
    room: lesson.room ? String(lesson.room).trim() : "",
    pair: lesson.pair == null || lesson.pair === "" ? "" : String(Number(lesson.pair) || lesson.pair),
    shift: shift === 99 ? "" : String(shift)
  };
}

function slotNumber(table, time) {
  const range = lessonMinutes({ time });
  if (!range) return "";
  for (const [number, slot] of Object.entries(table)) {
    const other = lessonMinutes({ time: slot });
    if (other && other[0] === range[0] && other[1] === range[1]) return number;
  }
  return "";
}

function syncNumberFromTime() {
  const source = sourceById(editingId);
  if (!source) return;
  const number = slotNumber(timeTable(source), editTime.value);
  if (number) editNumber.value = number;
}

function fillNumberOptions(lesson) {
  const shift = isShift(lesson);
  editNumberLabel.textContent = shift ? "Смена" : "Номер пары";
  const current = shift ? fieldsOf(lesson).shift : fieldsOf(lesson).pair;
  const max = shift ? 3 : 7;
  editNumber.replaceChildren();
  if (!current) editNumber.add(new Option("—", ""));
  for (let number = 1; number <= max; number += 1) editNumber.add(new Option(String(number), String(number)));
  if (current && Number(current) > max) editNumber.add(new Option(current, current));
  editNumber.value = current;
}

function syncEditSubjectMode() {
  editSubjectField.hidden = editCustomSubject;
  editSubjectTextField.hidden = !editCustomSubject;
  editOther.textContent = editCustomSubject ? "Из списка" : "Другое";
}

function fillEditSubjects(lesson) {
  const names = groupSubjects(lesson.kind === "practice" ? "practice" : "");
  const current = displayText(lesson.subject, "");
  editSubject.replaceChildren();
  for (const name of names) editSubject.add(new Option(name, name));
  editCustomSubject = !names.includes(current);
  if (!names.length) editCustomSubject = true;
  if (editCustomSubject) editSubjectText.value = current;
  else {
    editSubject.value = current;
    editSubjectText.value = "";
  }
  syncEditSubjectMode();
}

function editSubjectValue() {
  return (editCustomSubject ? editSubjectText.value : editSubject.value).trim();
}

function openEdit(id) {
  const source = sourceById(id);
  if (!source || historyLocked(source.date)) return;
  const view = viewLesson(source) || source;
  editingId = id;
  editTitle.textContent = `Изменить ${unitAccusative(view)}`;
  fillNumberOptions(view);
  editTime.value = view.time ? formatTime(view.time) : "";
  fillEditSubjects(view);
  editSubgroup.value = subgroupNumber(view.subgroup) || "";
  editRoom.value = view.room ? String(view.room).trim() : "";
  editReset.hidden = !edits[id] || edits[id].deleted;
  editError.hidden = true;
  showOverlay(editDialog);
}

function closeEdit() {
  hideOverlay(editDialog);
  editingId = "";
}

function draftFromForm(source) {
  const practice = isShift(source);
  const number = editNumber.value;
  const next = {
    time: editTime.value.trim() ? formatTime(editTime.value.trim()) : "",
    subject: editSubjectValue(),
    subgroup: editSubgroup.value,
    room: editRoom.value.trim(),
    pair: practice ? fieldsOf(source).pair : number,
    shift: practice && number ? `${number} смена` : ""
  };
  if (next.subject !== displayText(source.subject, "")) {
    const kind = source.kind === "practice" ? "practice" : (subgroupNumber(next.subgroup) ? "split" : "theory");
    next.teacher = teacherForSubject(next.subject, kind, subgroupNumber(next.subgroup), source.group || state.group);
  }
  return next;
}

function sameAsSource(next, source) {
  const base = fieldsOf(source);
  base.time = officialTime(source) || base.time;
  const shiftSame = isShift(source)
    ? (next.shift ? String(shiftNumber(next.shift)) : "") === base.shift
    : true;
  const pairSame = isShift(source) || String(next.pair || "") === base.pair;
  return shiftSame && pairSame && next.time === base.time && next.subject === base.subject && next.subgroup === base.subgroup && next.room === base.room;
}

function candidateFrom(source, next) {
  const copy = {
    ...source,
    time: next.time,
    subject: next.subject,
    subgroup: next.subgroup,
    room: next.room,
    pair: next.pair,
    shift: next.shift || source.shift
  };
  if (source.kind !== "practice") copy.kind = subgroupNumber(copy.subgroup) ? "split" : "theory";
  return copy;
}

/**
 * Практика занята только внутри своей подгруппы: смена другой подгруппы не мешает.
 * У теории пустая подгруппа — занятие всей группы, оно пересекается со всеми.
 * Третья подгруппа на теории учится вместе со второй.
 */
function audiencesOverlap(a, b) {
  const left = subgroupNumber(a.subgroup);
  const right = subgroupNumber(b.subgroup);
  if (a.kind === "practice" && b.kind === "practice") return Boolean(left) && left === right;
  if (!left || !right) return true;
  if (left === right) return true;
  return a.kind !== "practice" && b.kind !== "practice" && ((left === "2" && right === "3") || (left === "3" && right === "2"));
}

function rangesOverlap(left, right) {
  if (!left || !right) return false;
  return left[0] < right[1] && right[0] < left[1];
}

function conflictsWith(candidate, exceptId) {
  return sourceLessons().filter((lesson) => {
    if (lesson.date !== candidate.date || lesson.id === exceptId) return false;
    const edit = edits[lesson.id];
    if (edit && edit.deleted) return false;
    const other = viewLesson(lesson);
    if (!other || !audiencesOverlap(candidate, other)) return false;
    const sameSlot = isShift(candidate)
      ? shiftNumber(candidate.shift) !== 99 && shiftNumber(candidate.shift) === shiftNumber(other.shift)
      : candidate.pair != null && candidate.pair !== "" && String(Number(candidate.pair) || candidate.pair) === String(Number(other.pair) || other.pair);
    return sameSlot || rangesOverlap(lessonMinutes(candidate), lessonMinutes(other));
  }).map((lesson) => viewLesson(lesson));
}

function conflictMessage(victims) {
  const quoted = victims.map((lesson) => `«${displayText(lesson.subject, "занятие")}»`).join(", ");
  const kinds = new Set(victims.map((lesson) => lesson.kind === "practice" ? "shift" : "pair"));
  if (victims.length === 1) {
    const word = kinds.has("shift") ? "смена" : "пара";
    return `На это время уже поставлена ${word} ${quoted}. Если продолжить, она будет удалена.`;
  }
  const word = kinds.size === 1 ? (kinds.has("shift") ? "смены" : "пары") : "занятия";
  return `На это время уже поставлены ${word} ${quoted}. Если продолжить, они будут удалены.`;
}

function askConflict(victims, action) {
  pendingConflict = { victims: victims.map((lesson) => lesson.id), action };
  conflictText.textContent = conflictMessage(victims);
  showOverlay(conflictDialog);
  conflictCancel.focus({ preventScroll: true });
}

function closeConflict() {
  pendingConflict = null;
  hideOverlay(conflictDialog);
}

function confirmConflict() {
  if (!pendingConflict) return;
  for (const id of pendingConflict.victims) edits[id] = { deleted: true };
  pendingConflict.action();
  pendingConflict = null;
  hideOverlay(conflictDialog);
  saveEdits();
  closeEdit();
  closeAdd();
  closeDeleted();
  syncModal();
  render();
}

function commitEdit(event) {
  event.preventDefault();
  const source = sourceById(editingId);
  if (!source) return;
  const time = editTime.value.trim();
  const subject = editSubjectValue();
  if (time && !lessonMinutes({ time })) {
    editError.hidden = false;
    editError.textContent = "Время укажите как 08:00–09:40";
    return;
  }
  if (!subject) {
    editError.hidden = false;
    editError.textContent = "Напишите название предмета";
    return;
  }
  const next = draftFromForm(source);
  if (sameAsSource(next, source)) {
    delete edits[editingId];
    saveEdits();
    closeEdit();
    render();
    return;
  }
  const base = fieldsOf(source);
  const slotChanged = next.time !== base.time || next.subgroup !== base.subgroup || (isShift(source)
    ? String(shiftNumber(next.shift)) !== base.shift
    : String(next.pair || "") !== base.pair);
  const victims = slotChanged ? conflictsWith(candidateFrom(source, next), source.id) : [];
  const apply = () => { edits[source.id] = next; };
  if (victims.length) {
    askConflict(victims, apply);
    return;
  }
  apply();
  saveEdits();
  closeEdit();
  render();
}

function resetEdit() {
  if (!editingId) return;
  delete edits[editingId];
  saveEdits();
  closeEdit();
  render();
}

function openDelete(id) {
  const source = sourceById(id);
  if (!source || historyLocked(source.date)) return;
  const view = viewLesson(source) || source;
  editingId = id;
  deleteTitle.textContent = `Удалить ${unitAccusative(view)}`;
  deleteText.textContent = `Убрать ${unitAccusative(view)} «${displayText(view.subject, "это занятие")}» из вашего расписания?`;
  showOverlay(deleteDialog);
  deleteCancel.focus({ preventScroll: true });
}

function closeDelete() {
  hideOverlay(deleteDialog);
  editingId = "";
}

function confirmDelete() {
  if (!editingId || !sourceById(editingId)) return;
  edits[editingId] = { deleted: true };
  saveEdits();
  closeDelete();
  render();
}

function lessonsOfDay() {
  return sourceLessons().filter((lesson) => lesson.date === state.selected);
}

function deletedOfDay() {
  return lessonsOfDay().filter((lesson) => {
    const edit = edits[lesson.id];
    return edit && edit.deleted && !edit.purged && lessonMatchesSubgroup(lesson);
  });
}

function dayIsChanged() {
  return lessonsOfDay().some((lesson) => {
    if (lesson.added) {
      const view = viewLesson(lesson);
      return lessonMatchesSubgroup(view || lesson);
    }
    const edit = edits[lesson.id];
    if (!edit || edit.purged) return false;
    if (edit.deleted) return lessonMatchesSubgroup(lesson);
    const view = viewLesson(lesson);
    return view && lessonMatchesSubgroup(view);
  });
}

function syncDayTools() {
  if (historyLocked(state.selected)) {
    addButton.hidden = true;
    deletedButton.hidden = true;
    resetDayButton.hidden = true;
    return;
  }
  addButton.hidden = false;
  const removed = deletedOfDay();
  deletedButton.hidden = removed.length === 0;
  deletedButton.textContent = removed.length ? `Удалённые · ${removed.length}` : "Удалённые";
  resetDayButton.hidden = !dayIsChanged();
}

function openDeleted() {
  deletedList.replaceChildren();
  for (const lesson of deletedOfDay()) {
    const row = document.createElement("div");
    row.className = "deleted-row";
    const text = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = displayText(lesson.subject, "Без названия");
    const meta = document.createElement("p");
    const parts = [];
    if (isShift(lesson) && shiftNumber(lesson.shift) !== 99) parts.push(`${shiftNumber(lesson.shift)} смена`);
    else if (lesson.pair != null && lesson.pair !== "") parts.push(`${lesson.pair} пара`);
    if (lesson.time) parts.push(formatTime(lesson.time));
    meta.textContent = parts.join(" · ");
    text.append(title, meta);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    button.textContent = "Вернуть";
    button.dataset.restore = lesson.id;
    const actions = document.createElement("div");
    actions.className = "deleted-actions";
    actions.append(
      button,
      actionButton("Удалить безвозвратно", "purge", lesson.id, "M4.5 6.5h11M8 6.5V4.8h4v1.7M6.2 6.5l.6 9h6.4l.6-9")
    );
    row.append(text, actions);
    deletedList.append(row);
  }
  showOverlay(deletedDialog);
}

function closeDeleted() {
  hideOverlay(deletedDialog);
}

function openPurge(id) {
  const source = sourceById(id);
  if (!source || !edits[id] || !edits[id].deleted || edits[id].purged) return;
  purgingId = id;
  const name = displayText(source.subject, "Занятие");
  purgeText.textContent = `«${name}» будет удалено безвозвратно.`;
  showOverlay(purgeDialog);
  purgeCancel.focus({ preventScroll: true });
}

function closePurge() {
  purgingId = "";
  hideOverlay(purgeDialog);
}

function confirmPurge() {
  const id = purgingId;
  const source = sourceById(id);
  if (!source) {
    closePurge();
    return;
  }
  if (source.added) {
    const index = addedLessons.findIndex((lesson) => lesson.id === id);
    if (index >= 0) addedLessons.splice(index, 1);
    delete edits[id];
  } else {
    edits[id] = { deleted: true, purged: true };
  }
  saveEdits();
  closePurge();
  if (!deletedOfDay().length) closeDeleted();
  else openDeleted();
  render();
}

function restoreLesson(id) {
  const source = sourceById(id);
  if (!source || !edits[id] || !edits[id].deleted) return;
  const victims = conflictsWith(source, id);
  const apply = () => { delete edits[id]; };
  if (victims.length) {
    askConflict(victims, apply);
    return;
  }
  apply();
  saveEdits();
  if (!deletedOfDay().length) closeDeleted();
  else openDeleted();
  render();
}

function openResetDay() {
  showOverlay(resetDayDialog);
  resetDayCancel.focus({ preventScroll: true });
}

function closeResetDay() {
  hideOverlay(resetDayDialog);
}

function confirmResetDay() {
  const ids = new Set(lessonsOfDay().map((lesson) => lesson.id));
  for (const id of ids) {
    if (edits[id] && edits[id].purged) continue;
    delete edits[id];
  }
  for (let index = addedLessons.length - 1; index >= 0; index -= 1) {
    if (ids.has(addedLessons[index].id)) addedLessons.splice(index, 1);
  }
  saveEdits();
  closeResetDay();
  closeDeleted();
  render();
}

function groupSubjects(kind) {
  const lists = state.group
    ? [...(theoryByGroup.get(state.group) || []), ...(practiceByGroup.get(state.group) || [])]
    : sourceLessons().filter((lesson) => !lesson.added);
  const names = new Set();
  for (const lesson of lists) {
    if (lesson.added) continue;
    if (kind && lesson.kind !== kind) continue;
    const name = displayText(lesson.subject, "");
    if (name) names.add(name);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "ru"));
}

function addTimeTable() {
  const practice = addKind.value === "practice";
  if (state.selected === SHORT_DAY) return practice ? SHORT_SHIFT_TIMES : SHORT_PAIR_TIMES;
  return practice ? SHIFT_TIMES : PAIR_TIMES;
}

function fillAddNumber() {
  const practice = addKind.value === "practice";
  addNumberLabel.textContent = practice ? "Смена" : "Номер пары";
  const max = practice ? 3 : 7;
  const current = addNumber.value;
  addNumber.replaceChildren();
  addNumber.add(new Option("Пропустить", "skip"));
  for (let number = 1; number <= max; number += 1) addNumber.add(new Option(String(number), String(number)));
  if (current === "skip" || (current && Number(current) <= max)) addNumber.value = current;
  else addNumber.value = "1";
}

function fillAddTimeOptions() {
  const table = addTimeTable();
  const current = addTime.value;
  addTime.replaceChildren();
  for (const [number, slot] of Object.entries(table)) addTime.add(new Option(slot, number));
  addTime.add(new Option("Своё время", "custom"));
  addTime.value = [...addTime.options].some((option) => option.value === current) ? current : "1";
}

function occupiedSlotNumbers(practice) {
  const used = new Set();
  for (const lesson of filteredLessons()) {
    if (lesson.date !== state.selected) continue;
    if (practice) {
      if (lesson.kind !== "practice") continue;
      const number = shiftNumber(lesson.shift);
      if (number !== 99) used.add(String(number));
    } else if (lesson.kind !== "practice" && lesson.pair != null && lesson.pair !== "") {
      used.add(String(lesson.pair));
    }
  }
  return used;
}

function nearestFreeNumber(practice) {
  const max = practice ? 3 : 7;
  const used = occupiedSlotNumbers(practice);
  for (let number = 1; number <= max; number += 1) {
    if (!used.has(String(number))) return String(number);
  }
  return "1";
}

function applyNearestFreeSlot() {
  const number = nearestFreeNumber(addKind.value === "practice");
  addNumber.value = number;
  if (addTimeTable()[number]) addTime.value = number;
  syncAddTimeFields();
}

function syncAddTimeFields() {
  addNumberField.hidden = false;
  addTimeTextField.hidden = addTime.value !== "custom";
  addSlotHint.hidden = true;
}

function syncAddKind() {
  addSubgroupField.hidden = addKind.value !== "split";
  fillAddTimeOptions();
  fillAddNumber();
  applyNearestFreeSlot();
  fillAddSubjects();
  syncAddSubjectMode();
}

function syncAddSubjectMode() {
  addSubjectField.hidden = addCustomSubject;
  addSubjectTextField.hidden = !addCustomSubject;
  addOther.textContent = addCustomSubject ? "Из списка" : "Другое";
}

function fillAddSubjects() {
  const current = addSubject.value;
  const names = groupSubjects(addKind.value === "practice" ? "practice" : "");
  addSubject.replaceChildren();
  for (const name of names) addSubject.add(new Option(name, name));
  if (names.includes(current)) addSubject.value = current;
  if (!names.length) addCustomSubject = true;
}

function openAdd() {
  if (!state.selected || historyLocked(state.selected) || (!state.group && state.teacher === "all")) return;
  addCustomSubject = false;
  const practiceDay = sourceLessons().some((lesson) => {
    if (lesson.date !== state.selected) return false;
    const view = viewLesson(lesson);
    return Boolean(view && view.kind === "practice");
  });
  addKind.value = practiceDay ? "practice" : "theory";
  addSubgroup.value = state.subgroup === "1" || state.subgroup === "2" || state.subgroup === "3" ? state.subgroup : "1";
  addRoom.value = "";
  addSubjectText.value = "";
  addTimeText.value = "";
  syncAddKind();
  addError.hidden = true;
  showOverlay(addDialog);
}

function closeAdd() {
  hideOverlay(addDialog);
}

function draftAddedLesson() {
  const kind = addKind.value === "practice" || addKind.value === "split" ? addKind.value : "theory";
  const practice = kind === "practice";
  const table = addTimeTable();
  const number = addNumber.value === "skip" ? "" : (addNumber.value || "");
  const time = addTime.value === "custom"
    ? (addTimeText.value.trim() ? formatTime(addTimeText.value.trim()) : "")
    : (table[addTime.value] || "");
  const subject = (addCustomSubject ? addSubjectText.value : addSubject.value).trim();
  const subgroup = kind === "split"
    ? (addSubgroup.value || "1")
    : practice
      ? (state.subgroup === "1" || state.subgroup === "2" || state.subgroup === "3" ? state.subgroup : "1")
      : "";
  const group = state.teacher === "all" ? state.group : "";
  const teacher = teacherForSubject(subject, kind, subgroup, group || state.group) || (state.teacher !== "all" ? state.teacher : "");
  return {
    id: `added-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    added: true,
    date: state.selected,
    group,
    teacher,
    kind,
    subject,
    time,
    pair: practice ? "" : number,
    shift: practice && number ? `${number} смена` : "",
    subgroup,
    room: addRoom.value.trim()
  };
}

function commitAdd(event) {
  event.preventDefault();
  const lesson = draftAddedLesson();
  if (!lesson.subject) {
    addError.hidden = false;
    addError.textContent = "Выберите предмет или напишите своё название";
    return;
  }
  if (!lesson.time || !lessonMinutes(lesson)) {
    addError.hidden = false;
    addError.textContent = "Время укажите как 08:00–09:40";
    return;
  }
  const victims = conflictsWith(lesson, lesson.id);
  const apply = () => { addedLessons.push(lesson); };
  if (victims.length) {
    askConflict(victims, apply);
    return;
  }
  apply();
  saveEdits();
  closeAdd();
  render();
}

function roomRow(lesson) {
  const row = document.createElement("div");
  const term = document.createElement("dt");
  term.textContent = "Аудитория";
  const description = document.createElement("dd");
  const room = document.createElement("span");
  room.textContent = displayText(lesson.room, "Не указана");
  description.append(room);
  if (!lesson.added && displayText(lesson.room, "")) {
    const note = document.createElement("span");
    note.className = "room-note";
    note.textContent = "Кабинет может не соответствовать расписанию";
    description.append(note);
  }
  row.append(term, description);
  return row;
}

function detailRow(label, value) {
  const row = document.createElement("div");
  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  description.textContent = value;
  row.append(term, description);
  return row;
}

function doneMark() {
  const mark = document.createElement("span");
  mark.className = "lesson-done";
  mark.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M4.5 10.4 8 13.8 15.5 6.2");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  mark.append(svg);
  return mark;
}

function badge(text, className) {
  const chip = document.createElement("span");
  chip.className = className ? `badge ${className}` : "badge";
  chip.textContent = text;
  return chip;
}

function progressLine(progress) {
  const line = document.createElement("p");
  line.className = "progress";
  const index = document.createElement("strong");
  index.textContent = `${progress.index}-е`;
  const total = document.createElement("strong");
  total.textContent = String(progress.total);
  const left = document.createElement("strong");
  left.textContent = String(progress.left);
  line.append(
    "Это ",
    index,
    " занятие из ",
    total,
    ". Осталось ",
    left,
    ` ${plural(progress.left, "занятие", "занятия", "занятий")}.`
  );
  return line;
}

function noteField(lesson, chips) {
  if (historyLocked(lesson.date)) return null;
  const key = lesson.id || noteKey(lesson);
  const wrap = document.createElement("label");
  wrap.className = "note";
  const caption = document.createElement("span");
  caption.textContent = "Заметка для себя";
  const field = document.createElement("textarea");
  field.rows = 3;
  field.maxLength = 500;
  field.placeholder = "Например, домашнее задание";
  field.value = notes[key] || "";
  const mark = () => {
    let badgeNode = chips.querySelector(".badge-note");
    const text = field.value.trim();
    if (!text) {
      if (badgeNode) badgeNode.remove();
      if (!chips.childElementCount) chips.remove();
      return;
    }
    if (!badgeNode) {
      badgeNode = badge("Заметка", "badge-note");
      chips.append(badgeNode);
    }
  };
  field.addEventListener("input", () => {
    const text = field.value.trim();
    if (text) notes[key] = field.value;
    else delete notes[key];
    saveNotes();
    mark();
  });
  mark();
  wrap.append(caption, field);
  return wrap;
}

/**
 * Аккордеон: свёрнутая карточка — это кнопка, раскрытие не перезагружает список.
 * Высота растёт через grid-template-rows, страница при этом не прячется.
 * Повторный клик сворачивает ту же карточку.
 * Внизу раскрытой карточки — номер этого занятия по предмету и сколько их ещё осталось.
 */
function createLessonCard(lesson, index) {
  const now = new Date();
  const article = document.createElement("article");
  article.className = `lesson kind-${lesson.kind || "theory"}`;
  article.dataset.date = lesson.date;
  const span = lessonMinutes(lesson);
  if (span) {
    article.dataset.start = String(span[0]);
    article.dataset.end = String(span[1]);
  }
  const today = formatISO(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const current = Boolean(span) && lesson.date === today && nowMinutes >= span[0] && nowMinutes < span[1];
  if (current) article.classList.add("is-now");
  const past = !current && lessonIsPast(lesson, today, nowMinutes);
  if (past) article.classList.add("is-past");

  const head = document.createElement("button");
  head.type = "button";
  head.className = "lesson-head";
  head.setAttribute("aria-expanded", "false");
  head.setAttribute("aria-controls", `lesson-panel-${index}`);

  const main = document.createElement("span");
  main.className = "lesson-main";

  const metaParts = [];
  if (lesson.pair != null && lesson.pair !== "") metaParts.push(`${lesson.pair} пара`);
  if (lesson.shift) {
    const shift = shiftNumber(lesson.shift);
    if (shift !== 99) metaParts.push(`${shift} смена`);
  }
  if (lesson.time) metaParts.push(formatTime(lesson.time));
  if (metaParts.length) {
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = metaParts.join(" · ");
    main.append(meta);
  }

  const subject = document.createElement("span");
  subject.className = "subject";
  subject.textContent = displayText(lesson.subject, "Без названия");
  main.append(subject);

  const chips = document.createElement("span");
  chips.className = "badges";
  if (state.showKind && lesson.kind) chips.append(badge(KIND_LABEL[lesson.kind], `badge-${lesson.kind}`));
  if (state.teacher !== "all" && lesson.group) chips.append(badge(lesson.group));
  const subgroup = subgroupNumber(lesson.subgroup);
  if (subgroup) chips.append(badge(`${subgroup} п/гр`));
  if (lesson.elective === true) chips.append(badge("по выбору", "badge-muted"));
  if (lesson.added) chips.append(badge("своё", "badge-muted"));
  if (lesson.personal) chips.append(badge("изменено", "badge-muted"));
  if (chips.childElementCount) main.append(chips);

  const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  chevron.setAttribute("viewBox", "0 0 20 20");
  chevron.setAttribute("class", "chevron");
  chevron.setAttribute("width", "20");
  chevron.setAttribute("height", "20");
  chevron.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M5 7.5 10 12.5 15 7.5");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  chevron.append(path);

  head.append(main);
  if (past) head.append(doneMark());
  head.append(chevron);

  const panel = document.createElement("div");
  panel.className = "lesson-panel";
  panel.id = `lesson-panel-${index}`;
  panel.inert = true;
  const inner = document.createElement("div");
  inner.className = "lesson-panel-inner";
  const details = document.createElement("dl");
  details.className = "details";
  const teacherName = displayText(lesson.teacher, "") || (lesson.added ? teacherForSubject(lesson.subject, lesson.kind, subgroupNumber(lesson.subgroup), lesson.group || state.group) : "");
  details.append(detailRow("Преподаватель", displayText(teacherName, "Не указан")));
  if (lesson.kind === "theory" || lesson.kind === "split" || displayText(lesson.room, "")) {
    details.append(roomRow(lesson));
  }
  inner.append(details);
  const note = noteField(lesson, chips);
  if (note) inner.append(note);
  if (chips.childElementCount && !chips.parentElement) main.append(chips);
  if (lesson.progress) inner.append(progressLine(lesson.progress));
  panel.append(inner);
  const top = document.createElement("div");
  top.className = "lesson-top";
  top.append(head);
  const actions = lessonActions(lesson);
  if (actions) top.append(actions);
  article.append(top, panel);

  head.addEventListener("click", () => {
    toggleLesson(article, panel, head);
  });

  return article;
}

function toggleLesson(article, panel, head) {
  const open = !article.classList.contains("is-open");
  article.classList.toggle("is-open", open);
  panel.inert = !open;
  head.setAttribute("aria-expanded", open ? "true" : "false");
  if (dayBody.style.height) releaseDayHeight();
}

function releaseDayHeight() {
  window.clearTimeout(dayBody._heightTimer);
  dayBody._heightTimer = 0;
  if (dayBody._onHeight) {
    dayBody.removeEventListener("transitionend", dayBody._onHeight);
    dayBody._onHeight = null;
  }
  dayBody.classList.remove("is-sizing");
  document.documentElement.classList.remove("day-sizing");
  dayBody.style.transition = "none";
  dayBody.style.height = "";
  dayBody.style.overflow = "";
  void dayBody.offsetHeight;
  dayBody.style.transition = "";
}

function placeDayContent(fragment, isEmpty) {
  const reduce = !motionOn("day");
  releaseDayHeight();
  const previous = dayBody.getBoundingClientRect().height;
  if (reduce || previous < 2) {
    emptyBox.hidden = !isEmpty;
    lessonsBox.replaceChildren(fragment);
    return;
  }
  const oldNodes = document.createDocumentFragment();
  oldNodes.append(...lessonsBox.childNodes);
  const emptyWas = emptyBox.hidden;
  emptyBox.hidden = !isEmpty;
  lessonsBox.replaceChildren(fragment);
  const next = dayBody.getBoundingClientRect().height;
  const fresh = document.createDocumentFragment();
  fresh.append(...lessonsBox.childNodes);
  lessonsBox.replaceChildren(oldNodes);
  emptyBox.hidden = emptyWas;
  if (Math.abs(previous - next) < 12) {
    emptyBox.hidden = !isEmpty;
    lessonsBox.replaceChildren(fresh);
    if (reduce) return;
    const fade = lessonsBox.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 220, easing: "ease" }
    );
    fade.onfinish = () => fade.cancel();
    return;
  }
  emptyBox.hidden = !isEmpty;
  lessonsBox.replaceChildren(fresh);
  dayBody.style.overflow = "hidden";
  dayBody.style.height = `${previous}px`;
  window.requestAnimationFrame(() => {
    dayBody.style.transition = "height 0.32s cubic-bezier(0.22, 1, 0.36, 1)";
    dayBody.style.height = `${next}px`;
  });
  const done = (event) => {
    if (event.propertyName && event.propertyName !== "height") return;
    releaseDayHeight();
  };
  dayBody._onHeight = done;
  dayBody.addEventListener("transitionend", done);
  dayBody._heightTimer = window.setTimeout(releaseDayHeight, 420);
}

function renderDetails() {
  document.title = state.teacher !== "all"
    ? `Расписание · ${state.teacher}`
    : (state.group ? `Расписание · ${state.group}` : "Расписание занятий");
  syncWeekButton();
  syncDayTools();
  dayTools.hidden = state.weekView;
  if (state.weekView) {
    renderWeek();
    return;
  }
  const dayLessons = filteredLessons().filter((lesson) => lesson.date === state.selected);
  const selectedDate = state.selected ? parseISO(state.selected) : new Date();
  dayTitle.textContent = `${WEEKDAYS[selectedDate.getDay()]}, ${selectedDate.getDate()} ${MONTHS_GEN[selectedDate.getMonth()]}`;
  shortMark.hidden = state.selected !== SHORT_DAY;
  const week = state.selected ? academicWeekNumber(state.selected) : academicWeekNumber(formatISO(new Date()));
  weekLabel.textContent = `${week}-я учебная неделя`;
  emptyBox.textContent = "На этот день занятий нет";

  if (!dayLessons.length) {
    dayCount.textContent = "";
    placeDayContent(document.createDocumentFragment(), true);
    return;
  }

  dayCount.textContent = `${dayLessons.length} ${plural(dayLessons.length, "занятие", "занятия", "занятий")}`;
  const fragment = document.createDocumentFragment();
  dayLessons.forEach((lesson, index) => fragment.append(createLessonCard(lesson, index)));
  placeDayContent(fragment, false);
}

function weekStartTime(lesson) {
  const span = lessonMinutes(lesson);
  if (!span) return lesson.time ? formatTime(lesson.time) : "";
  const hour = String(Math.floor(span[0] / 60)).padStart(2, "0");
  const minute = String(span[0] % 60).padStart(2, "0");
  return `${hour}:${minute}`;
}

function renderWeek() {
  const monday = mondayOf(state.selected || formatISO(new Date()));
  const saturday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 5);
  const lessons = filteredLessons();
  const days = [];
  for (let offset = 0; offset < 6; offset += 1) {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset);
    const iso = formatISO(date);
    days.push({ date, iso, list: lessons.filter((lesson) => lesson.date === iso) });
  }
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const sundayIso = formatISO(sunday);
  const sundayList = lessons.filter((lesson) => lesson.date === sundayIso);
  if (sundayList.length) days.push({ date: sunday, iso: sundayIso, list: sundayList });
  dayTitle.textContent = formatDaySpan(monday, saturday);
  shortMark.hidden = true;
  weekLabel.textContent = `${academicWeekNumber(formatISO(monday))}-я учебная неделя`;
  const total = days.reduce((sum, day) => sum + day.list.length, 0);
  dayCount.textContent = total ? `${total} ${plural(total, "занятие", "занятия", "занятий")}` : "";
  const board = document.createElement("div");
  board.className = "week-board";
  for (const day of days) {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = `week-cell${day.iso === state.selected ? " is-selected" : ""}`;
    const title = document.createElement("span");
    title.className = "week-cell-title";
    title.textContent = `${WEEK_SHORT[day.date.getDay()]} ${day.date.getDate()}`;
    cell.append(title);
    if (day.iso === SHORT_DAY) {
      const note = document.createElement("span");
      note.className = "week-short";
      note.textContent = "Сокращенные занятия";
      cell.append(note);
    }
    if (!day.list.length) {
      const empty = document.createElement("span");
      empty.className = "week-empty";
      empty.textContent = "Нет занятий";
      cell.append(empty);
    } else {
      const lines = document.createElement("span");
      lines.className = "week-lines";
      for (const lesson of day.list) {
        const line = document.createElement("span");
        line.className = "week-line";
        const dot = document.createElement("i");
        dot.className = `kind-${lesson.kind || "theory"}`;
        const time = document.createElement("b");
        time.textContent = weekStartTime(lesson);
        const subject = document.createElement("em");
        subject.textContent = displayText(lesson.subject, "Занятие");
        line.append(dot, time, subject);
        lines.append(line);
      }
      cell.append(lines);
    }
    cell.addEventListener("click", () => {
      state.weekView = false;
      selectDate(day.iso, true);
    });
    board.append(cell);
  }
  placeDayContent(board, false);
}

function scrollToSchedule() {
  const rect = dayTitle.getBoundingClientRect();
  if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
  results.scrollIntoView({ behavior: "auto", block: "start" });
}

function render() {
  syncFilters();
  syncCurrentPick();
  renderCountdown();
  resetCalendarMotion();
  renderCalendar();
  renderDetails();
}

function markSelectedDay() {
  for (const button of calendar.querySelectorAll("[data-date]")) {
    const on = button.dataset.date === state.selected;
    button.classList.toggle("is-selected", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  syncTodayButton();
}

function selectDate(iso, shouldScroll) {
  const date = parseISO(iso);
  const sameMonth = state.year === date.getFullYear() && state.month === date.getMonth();
  state.selected = iso;
  state.year = date.getFullYear();
  state.month = date.getMonth();
  if (sameMonth) {
    markSelectedDay();
    renderCountdown();
    renderDetails();
  } else {
    render();
  }
  if (shouldScroll) scrollToSchedule();
}

function isTextField(element) {
  if (!element) return false;
  const tag = element.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  const type = (element.type || "text").toLowerCase();
  return !["button", "checkbox", "radio", "color", "file", "range", "submit", "reset"].includes(type);
}

/* Пока клавиатура закрывается, телефон иногда сразу возвращает фокус в поле. */
let keyboardGuard = false;
/* То же касание после сдвига окна не должно закрыть его как нажатие мимо. */
let backdropBlockUntil = 0;

/* Свободное место убирает клавиатуру. Кнопки и другие поля не трогаем, чтобы нажатие сработало. */
function dismissKeyboard(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const hit = target.closest("input, textarea, label");
  if (hit) {
    const field = hit.matches("input, textarea") ? hit : hit.querySelector("input, textarea");
    if (isTextField(field)) {
      keyboardGuard = false;
      return;
    }
  }
  if (target.closest("button, a, select, [role='button']")) return;
  const active = document.activeElement;
  if (!isTextField(active)) return;
  event.preventDefault();
  keyboardGuard = true;
  backdropBlockUntil = Date.now() + 700;
  active.blur();
  window.setTimeout(() => { keyboardGuard = false; }, 500);
}

function guardKeyboardFocus(event) {
  if (!keyboardGuard || !isTextField(event.target)) return;
  const field = event.target;
  window.setTimeout(() => {
    if (keyboardGuard && document.activeElement === field) field.blur();
  }, 0);
}

const overlayHide = new WeakMap();

function motionEnabled(source, key) {
  const motion = source && source.motion;
  if (motion && typeof motion === "object" && Object.prototype.hasOwnProperty.call(motion, key)) {
    return motion[key] !== false;
  }
  return !source || source.animations !== false;
}

function motionOn(key) {
  return state.motion[key] !== false && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function applyMotion() {
  const root = document.documentElement;
  for (const key of MOTION_KEYS) root.classList.toggle(`no-a-${key}`, state.motion[key] === false);
}

/* Окно проявляется и уходит, а не появляется сразу. */
function showOverlay(overlay) {
  const pending = overlayHide.get(overlay);
  if (pending) {
    clearTimeout(pending.timer);
    overlay.removeEventListener("transitionend", pending.onEnd);
    overlayHide.delete(overlay);
  }
  overlay.hidden = false;
  if (overlay.classList.contains("is-shown")) {
    syncModal();
    return;
  }
  if (!motionOn("windows")) {
    overlay.classList.add("is-shown");
    syncModal();
    return;
  }
  overlay.classList.remove("is-shown");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => overlay.classList.add("is-shown"));
  });
  syncModal();
}

function hideOverlay(overlay, done) {
  if (!overlay || overlay.hidden) {
    if (done) done();
    return;
  }
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    const pending = overlayHide.get(overlay);
    if (pending) {
      clearTimeout(pending.timer);
      overlay.removeEventListener("transitionend", pending.onEnd);
      overlayHide.delete(overlay);
    }
    overlay.classList.remove("is-shown");
    overlay.hidden = true;
    syncModal();
    if (done) done();
  };
  if (!motionOn("windows") || !overlay.classList.contains("is-shown")) {
    finish();
    return;
  }
  const onEnd = (event) => {
    if (event.target !== overlay || event.propertyName !== "opacity") return;
    finish();
  };
  overlayHide.set(overlay, { timer: window.setTimeout(finish, 420), onEnd });
  overlay.addEventListener("transitionend", onEnd);
  overlay.classList.remove("is-shown");
}

function closeOnBackdrop(overlay, close) {
  overlay.addEventListener("click", (event) => {
    if (Date.now() < backdropBlockUntil) return;
    if (event.target === overlay) close();
  });
}

function syncModal() {
  const open = !notice.hidden || !groupPicker.hidden || !pickMenu.hidden || !linkDialog.hidden || !settings.hidden || !installDialog.hidden || !feedbackDialog.hidden || !addDialog.hidden || !editDialog.hidden || !deleteDialog.hidden || !conflictDialog.hidden || !deletedDialog.hidden || !purgeDialog.hidden || !resetDayDialog.hidden;
  document.body.classList.toggle("modal-open", open);
  document.body.style.top = "";
  document.body.style.position = "";
  syncSheetScroll(open);
}

function holdSheetWheel(event) {
  if (!document.body.classList.contains("modal-open")) return;
  const overlay = event.target.closest(".overlay");
  if (!overlay || overlay.hidden) return;
  const modal = overlay.querySelector(".modal");
  const scroller = modal && modal.contains(event.target) ? sheetScroller(event.target, modal) : null;
  if (!scroller) event.preventDefault();
}

let sheetScrollBound = false;

function syncSheetScroll(open) {
  if (open && !sheetScrollBound) {
    document.addEventListener("touchmove", holdSheetScroll, { passive: false });
    document.addEventListener("wheel", holdSheetWheel, { passive: false });
    sheetScrollBound = true;
    return;
  }
  if (!open && sheetScrollBound) {
    document.removeEventListener("touchmove", holdSheetScroll);
    document.removeEventListener("wheel", holdSheetWheel);
    sheetScrollBound = false;
  }
}

/* Жест по окну не прокручивает расписание под ним. */
let sheetTouchY = 0;

function rememberSheetTouch(event) {
  sheetTouchY = event.touches[0] ? event.touches[0].clientY : 0;
}

function sheetScroller(target, modal) {
  let node = target instanceof Element ? target : null;
  while (node && node !== modal.parentElement) {
    const style = getComputedStyle(node);
    const scrollable = /(auto|scroll)/.test(`${style.overflowY} ${style.overflow}`);
    if (scrollable && node.scrollHeight > node.clientHeight + 1) return node;
    node = node.parentElement;
  }
  return null;
}

function holdSheetScroll(event) {
  if (!document.body.classList.contains("modal-open")) return;
  const overlay = event.target.closest(".overlay");
  if (!overlay || overlay.hidden) return;
  const modal = overlay.querySelector(".modal");
  const y = event.touches[0] ? event.touches[0].clientY : sheetTouchY;
  const dy = y - sheetTouchY;
  sheetTouchY = y;
  const scroller = modal && modal.contains(event.target) ? sheetScroller(event.target, modal) : null;
  if (!scroller) {
    event.preventDefault();
    return;
  }
  const canUp = scroller.scrollTop > 0;
  const canDown = scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1;
  if ((dy > 0 && !canUp) || (dy < 0 && !canDown)) event.preventDefault();
}

function closeNotice() {
  const openPicker = awaitingGroup;
  hideOverlay(notice, () => {
    if (!openPicker) return;
    showOverlay(groupPicker);
  });
}

function fillPickerList() {
  groupList.replaceChildren();
  const items = pickerRole === "student" ? groups : teachers;
  for (const item of items) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "group-option";
    if (pickerRole === "student") button.dataset.group = item;
    else button.dataset.teacher = item;
    button.textContent = item;
    if (pickerRole === "student" && item === pickedGroup) button.classList.add("is-on");
    groupList.append(button);
  }
  filterGroupList();
}

function filterGroupList() {
  const query = groupSearch.value.trim().toLocaleLowerCase("ru");
  let visible = 0;
  for (const button of groupList.querySelectorAll(".group-option")) {
    const label = button.dataset.group || button.dataset.teacher || "";
    const match = label.toLocaleLowerCase("ru").includes(query);
    button.hidden = !match;
    if (match) visible += 1;
  }
  groupEmpty.hidden = visible !== 0;
}

function subgroupNumbersFor(group) {
  const numbers = new Set();
  for (const lesson of [...(practiceByGroup.get(group) || []), ...(theoryByGroup.get(group) || [])]) {
    const number = subgroupNumber(lesson.subgroup);
    if (number) numbers.add(number);
  }
  return [...numbers].sort((a, b) => Number(a) - Number(b));
}

function showSubgroupPick(group) {
  subgroupPick.hidden = false;
  subgroupPickList.replaceChildren();
  const add = (label, value) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.subgroup = value;
    button.textContent = label;
    subgroupPickList.append(button);
  };
  add("Вся группа", "all");
  for (const number of subgroupNumbersFor(group)) add(`${number} подгруппа`, number);
}

function finishFirstChoice() {
  awaitingGroup = false;
  hideOverlay(groupPicker);
  appContent.hidden = false;
  syncSubgroupOptions();
  syncFilterVisibility();
  saveState();
  openNearestDay();
  syncModal();
  render();
}

function applyTeacherChoice(next) {
  const previous = state.teacher;
  state.teacher = next;
  if (next !== "all") {
    if (previous === "all" && state.subgroup !== "all") state.heldSubgroup = state.subgroup;
    state.subgroup = "all";
    return;
  }
  if (previous !== "all" && state.heldSubgroup) {
    state.subgroup = state.heldSubgroup;
    state.heldSubgroup = "";
  }
}

function chooseGroup(group, subgroup) {
  state.group = group;
  state.teacher = "all";
  state.heldSubgroup = "";
  state.subgroup = subgroup;
  groupSelect.value = group;
  teacherSelect.value = "all";
  finishFirstChoice();
}

function chooseTeacher(name) {
  applyTeacherChoice(name);
  teacherSelect.value = name;
  state.showGroup = false;
  if (!state.group && groups.length) {
    state.group = groups[0];
    groupSelect.value = state.group;
  }
  finishFirstChoice();
}

function setPickerRole(role) {
  pickerRole = role;
  pickedGroup = "";
  subgroupPick.hidden = true;
  roleStudent.classList.toggle("is-on", role === "student");
  roleTeacher.classList.toggle("is-on", role === "teacher");
  roleStudent.setAttribute("aria-pressed", role === "student" ? "true" : "false");
  roleTeacher.setAttribute("aria-pressed", role === "teacher" ? "true" : "false");
  groupPickerTitle.textContent = role === "student" ? "Выберите группу" : "Выберите преподавателя";
  groupPickerHint.textContent = role === "student"
    ? "Так расписание сразу откроется на вашей группе. Ниже можно выбрать подгруппу."
    : "Так откроется расписание этого преподавателя по всем группам.";
  groupSearch.placeholder = role === "student" ? "Найти группу" : "Найти преподавателя";
  groupSearch.value = "";
  fillPickerList();
}

function applyLayout() {
  const parent = results.parentElement;
  if (!parent) return;
  const first = state.blockOrder === "calendar" ? calendar : results;
  const second = state.blockOrder === "calendar" ? results : calendar;
  if (first.nextElementSibling !== second) parent.insertBefore(first, second);
  if (second.nextElementSibling !== feedbackButton) parent.insertBefore(second, feedbackButton);
}

function openPickMenu() {
  syncSubgroupOptions();
  syncFilters();
  showOverlay(pickMenu);
}

function closePickMenu() {
  hideOverlay(pickMenu);
}

function syncFilterVisibility() {
  groupField.hidden = !state.showGroup;
  teacherField.hidden = !state.showTeacher;
  subgroupField.hidden = !state.showSubgroup;
  groupField.parentElement.hidden = !state.showGroup && !state.showTeacher;
  syncCurrentPick();
  applyLayout();
}

function syncSettingsControls() {
  for (const button of themeChoices.querySelectorAll("[data-theme]")) {
    button.classList.toggle("is-on", button.dataset.theme === state.theme);
  }
  for (const button of lookChoices.querySelectorAll("[data-look]")) {
    button.classList.toggle("is-on", button.dataset.look === state.look);
  }
  for (const button of orderChoices.querySelectorAll("[data-order]")) {
    button.classList.toggle("is-on", button.dataset.order === state.blockOrder);
  }
  colorPractice.value = state.colors.practice || DEFAULT_COLORS.practice;
  colorTheory.value = state.colors.theory || DEFAULT_COLORS.theory;
  colorSplit.value = state.colors.split || DEFAULT_COLORS.split;
  showGroup.checked = state.showGroup;
  showTeacher.checked = state.showTeacher;
  showSubgroup.checked = state.showSubgroup;
  showKind.checked = state.showKind;
  for (const input of document.querySelectorAll("[data-motion]")) {
    input.checked = state.motion[input.dataset.motion] !== false;
  }
  if ([...settingsGroup.options].some((option) => option.value === state.group)) settingsGroup.value = state.group;
  if ([...settingsSubgroup.options].some((option) => option.value === state.subgroup)) settingsSubgroup.value = state.subgroup;
  warnOnOpen.checked = state.warnOnOpen;
}

function closeSettings() {
  hideOverlay(settings);
}

function closeInstall() {
  hideOverlay(installDialog);
}

function openSettings() {
  syncSettingsControls();
  syncCloudPanel();
  showOverlay(settings);
}

/** Высота раздела и окна меняются одним движением и при открытии, и при закрытии. */
function finishSettingsBlock(block) {
  window.clearTimeout(block._sheetTimer);
  block._sheetTimer = 0;
  if (block._sheetDone) {
    block.removeEventListener("transitionend", block._sheetDone);
    block._sheetDone = null;
  }
  const body = block.querySelector(".settings-block-body");
  if (body) body.style.gridTemplateRows = "";
  block.style.height = "";
  block.style.transition = "";
  block.style.overflow = "";
}

function animateSettingsBlock(block, from) {
  if (!motionOn("windows")) {
    finishSettingsBlock(block);
    return;
  }
  window.clearTimeout(block._sheetTimer);
  if (block._sheetDone) {
    block.removeEventListener("transitionend", block._sheetDone);
    block._sheetDone = null;
  }
  const body = block.querySelector(".settings-block-body");
  const closing = !block.open;
  if (closing && body) body.style.gridTemplateRows = "1fr";
  block.style.transition = "none";
  block.style.height = "auto";
  block.style.overflow = "hidden";
  if (closing && body) body.style.gridTemplateRows = "";
  const to = block.offsetHeight;
  if (closing && body) body.style.gridTemplateRows = "1fr";
  block.style.height = `${from}px`;
  if (Math.abs(to - from) < 1) {
    finishSettingsBlock(block);
    return;
  }
  void block.offsetHeight;
  const done = (frame) => {
    if (frame.target !== block || frame.propertyName !== "height") return;
    finishSettingsBlock(block);
  };
  block._sheetDone = done;
  block.addEventListener("transitionend", done);
  block._sheetTimer = window.setTimeout(() => finishSettingsBlock(block), 460);
  block.style.transition = "height 0.4s cubic-bezier(0.4, 0, 0.2, 1)";
  block.style.height = `${to}px`;
}

function closeFeedback() {
  hideOverlay(feedbackDialog);
}

function feedbackWaitLeft() {
  const last = Number(localStorage.getItem(FEEDBACK_AT_KEY)) || 0;
  return Math.max(0, FEEDBACK_GAP_MS - (Date.now() - last));
}

function feedbackWaitText(wait) {
  const minutes = Math.max(1, Math.ceil(wait / 60000));
  return `Следующий отзыв можно отправить через ${minutes} ${plural(minutes, "минуту", "минуты", "минут")}.`;
}

function openFeedback() {
  const wait = feedbackWaitLeft();
  feedbackStatus.textContent = wait ? feedbackWaitText(wait) : "";
  showOverlay(feedbackDialog);
}

async function sendFeedback(event) {
  event.preventDefault();
  const text = feedbackText.value.trim();
  const url = syncUrl();
  const wait = feedbackWaitLeft();
  if (wait) {
    feedbackStatus.textContent = feedbackWaitText(wait);
    return;
  }
  if (!text) {
    feedbackStatus.textContent = "Напишите сообщение.";
    return;
  }
  if (!url) {
    feedbackStatus.textContent = "Сейчас отправить не получится.";
    return;
  }
  try {
    const response = await fetch(`${url}/v1/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text })
    });
    if (response.status === 429) {
      let retry = FEEDBACK_GAP_MS;
      try {
        const data = await response.json();
        if (Number(data.retryAfter) > 0) retry = Number(data.retryAfter);
      } catch (error) { /* остаётся полные 10 минут */ }
      localStorage.setItem(FEEDBACK_AT_KEY, String(Date.now() - (FEEDBACK_GAP_MS - retry)));
      feedbackStatus.textContent = feedbackWaitText(retry);
      return;
    }
    if (!response.ok) {
      feedbackStatus.textContent = "Не удалось отправить. Попробуйте ещё раз.";
      return;
    }
    localStorage.setItem(FEEDBACK_AT_KEY, String(Date.now()));
    feedbackText.value = "";
    feedbackStatus.textContent = "Сообщение отправлено. Следующий отзыв можно отправить через 10 минут.";
  } catch (error) {
    feedbackStatus.textContent = "Нет связи с облаком.";
  }
}

function setThemeChoice(theme) {
  state.theme = theme;
  applyTheme(resolvedScheme());
  saveState();
  syncSettingsControls();
}

function setLookChoice(look) {
  state.look = look;
  applyLook();
  applyTheme(resolvedScheme());
  saveState();
  syncSettingsControls();
}

function setKindColor(key, value) {
  state.colors[key] = value.toLowerCase() === DEFAULT_COLORS[key] ? "" : value;
  applyColors();
  saveState();
}

/**
 * Соседний месяц уже лежит рядом и едет за пальцем.
 * Короткое нажатие выбирает день. Свайп месяца не отменяет этот выбор,
 * если палец почти не сдвинулся.
 */
function bindSwipe() {
  let drag = null;
  let blockClick = false;

  calendar.addEventListener("pointerdown", (event) => {
    if (event.button != null && event.button !== 0) return;
    if (event.target.closest("#prevMonth, #nextMonth, #todayButton")) return;
    clearSlide();
    const day = event.target.closest("[data-date]");
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      axis: "",
      captured: false,
      day: day && calendarGrid.contains(day) ? day : null
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  });

  calendar.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.axis) {
      if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
      drag.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
    }
    if (drag.axis !== "x") return;
    if (!drag.captured) {
      drag.captured = true;
      try { calendar.setPointerCapture(event.pointerId); } catch (error) { /* жест уже завершён */ }
    }
    event.preventDefault();
    const width = Math.max(calendarViewport.clientWidth, 1);
    const limited = Math.max(-width, Math.min(width, dx));
    placeTrack(TRACK_CENTER + (limited / width) * (100 / 3), false);
  }, { passive: false });

  function endDrag(event) {
    window.removeEventListener("pointerup", endDrag);
    window.removeEventListener("pointercancel", endDrag);
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const horizontal = drag.axis === "x";
    const day = drag.day;
    drag = null;
    if (!horizontal) return;
    const width = Math.max(calendarViewport.clientWidth, 1);
    blockClick = true;
    window.setTimeout(() => { blockClick = false; }, 400);
    if (Math.abs(dx) > Math.min(72, width * 0.22)) {
      slideToMonth(dx < 0 ? 1 : -1);
      return;
    }
    placeTrack(TRACK_CENTER, true);
    if (day) selectDate(day.dataset.date, true);
  }

  calendar.addEventListener("pointerup", endDrag);
  calendar.addEventListener("pointercancel", endDrag);

  calendar.addEventListener("click", (event) => {
    if (blockClick) {
      blockClick = false;
      if (!event.target.closest("#todayButton, #prevMonth, #nextMonth")) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    const button = event.target.closest("[data-date]");
    if (!button || !calendarGrid.contains(button)) return;
    selectDate(button.dataset.date, true);
  });
}

function bindEvents() {
  groupSelect.addEventListener("change", () => {
    state.group = groupSelect.value;
    syncSubgroupOptions();
    saveState();
    render();
  });

  teacherSelect.addEventListener("change", () => {
    applyTeacherChoice(teacherSelect.value);
    syncSubgroupOptions();
    saveState();
    render();
  });

  subgroupSelect.addEventListener("change", () => {
    state.subgroup = subgroupSelect.value;
    saveState();
    render();
  });

  settingsGroup.addEventListener("change", () => {
    if (state.teacher !== "all") {
      settingsGroup.value = state.group;
      return;
    }
    state.group = settingsGroup.value;
    groupSelect.value = state.group;
    syncSubgroupOptions();
    saveState();
    render();
  });

  settingsSubgroup.addEventListener("change", () => {
    if (state.teacher !== "all") {
      settingsSubgroup.value = state.subgroup;
      return;
    }
    state.subgroup = settingsSubgroup.value;
    subgroupSelect.value = state.subgroup;
    saveState();
    render();
  });

  settingsTeacher.addEventListener("change", () => {
    applyTeacherChoice(settingsTeacher.value);
    teacherSelect.value = state.teacher;
    syncSubgroupOptions();
    saveState();
    render();
  });

  currentPick.addEventListener("click", openPickMenu);
  pickMenuClose.addEventListener("click", closePickMenu);
  pickGroup.addEventListener("change", () => {
    if (state.teacher !== "all") {
      pickGroup.value = state.group;
      return;
    }
    state.group = pickGroup.value;
    groupSelect.value = state.group;
    settingsGroup.value = state.group;
    syncSubgroupOptions();
    saveState();
    render();
  });
  pickSubgroup.addEventListener("change", () => {
    if (state.teacher !== "all") {
      pickSubgroup.value = state.subgroup;
      return;
    }
    state.subgroup = pickSubgroup.value;
    subgroupSelect.value = state.subgroup;
    settingsSubgroup.value = state.subgroup;
    saveState();
    render();
  });
  pickTeacher.addEventListener("change", () => {
    applyTeacherChoice(pickTeacher.value);
    teacherSelect.value = state.teacher;
    settingsTeacher.value = state.teacher;
    syncSubgroupOptions();
    saveState();
    render();
  });

  todayButton.addEventListener("click", () => {
    setToday();
    render();
    scrollToSchedule();
  });
  weekButton.addEventListener("click", () => {
    state.weekView = !state.weekView;
    renderDetails();
  });

  prevMonth.addEventListener("click", () => shiftMonth(-1));
  nextMonth.addEventListener("click", () => shiftMonth(1));

  groupSearch.addEventListener("input", filterGroupList);
  roleStudent.addEventListener("click", () => setPickerRole("student"));
  roleTeacher.addEventListener("click", () => setPickerRole("teacher"));
  groupList.addEventListener("click", (event) => {
    const teacherButton = event.target.closest("[data-teacher]");
    if (teacherButton) {
      chooseTeacher(teacherButton.dataset.teacher);
      return;
    }
    const button = event.target.closest("[data-group]");
    if (!button) return;
    pickedGroup = button.dataset.group;
    for (const item of groupList.querySelectorAll("[data-group]")) {
      item.classList.toggle("is-on", item.dataset.group === pickedGroup);
    }
    showSubgroupPick(pickedGroup);
  });
  subgroupPickList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-subgroup]");
    if (!button || !pickedGroup) return;
    chooseGroup(pickedGroup, button.dataset.subgroup);
  });

  settingsButton.addEventListener("click", openSettings);
  settingsClose.addEventListener("click", closeSettings);
  settings.addEventListener("click", (event) => {
    const summary = event.target.closest(".settings-block summary");
    if (!summary || !motionOn("windows")) return;
    const block = summary.parentElement;
    const from = block.getBoundingClientRect().height;
    block.style.transition = "none";
    block.style.height = `${from}px`;
    window.setTimeout(() => animateSettingsBlock(block, from), 0);
  }, true);
  themeChoices.addEventListener("click", (event) => {
    const button = event.target.closest("[data-theme]");
    if (button) setThemeChoice(button.dataset.theme);
  });
  lookChoices.addEventListener("click", (event) => {
    const button = event.target.closest("[data-look]");
    if (button) setLookChoice(button.dataset.look);
  });
  orderChoices.addEventListener("click", (event) => {
    const button = event.target.closest("[data-order]");
    if (!button || (button.dataset.order !== "schedule" && button.dataset.order !== "calendar")) return;
    state.blockOrder = button.dataset.order;
    applyLayout();
    syncSettingsControls();
    saveState();
  });
  colorPractice.addEventListener("input", () => setKindColor("practice", colorPractice.value));
  colorTheory.addEventListener("input", () => setKindColor("theory", colorTheory.value));
  colorSplit.addEventListener("input", () => setKindColor("split", colorSplit.value));
  colorReset.addEventListener("click", () => {
    state.colors = { practice: "", theory: "", split: "" };
    applyColors();
    saveState();
    syncSettingsControls();
  });
  showGroup.addEventListener("change", () => {
    state.showGroup = showGroup.checked;
    syncFilterVisibility();
    saveState();
  });
  showTeacher.addEventListener("change", () => {
    state.showTeacher = showTeacher.checked;
    syncFilterVisibility();
    saveState();
  });
  showSubgroup.addEventListener("change", () => {
    state.showSubgroup = showSubgroup.checked;
    syncFilterVisibility();
    saveState();
  });
  showKind.addEventListener("change", () => {
    state.showKind = showKind.checked;
    saveState();
    render();
  });
  for (const input of document.querySelectorAll("[data-motion]")) {
    input.addEventListener("change", () => {
      state.motion[input.dataset.motion] = input.checked;
      applyMotion();
      saveState();
    });
  }
  warnOnOpen.addEventListener("change", () => {
    state.warnOnOpen = warnOnOpen.checked;
    document.documentElement.classList.toggle("no-entry-warn", !state.warnOnOpen);
    saveState();
  });
  syncCodeButton.addEventListener("click", requestSyncCode);
  copyCodeButton.addEventListener("click", copySyncCode);
  linkForm.addEventListener("submit", linkSyncDevice);
  settingsLink.addEventListener("submit", linkSyncDevice);
  linkSkip.addEventListener("click", skipLink);

  installButton.addEventListener("click", () => {
    showOverlay(installDialog);
  });
  installClose.addEventListener("click", closeInstall);
  installSite.addEventListener("click", (event) => {
    if (!tg || typeof tg.openLink !== "function") return;
    event.preventDefault();
    tg.openLink(installSite.href);
  });

  feedbackButton.addEventListener("click", openFeedback);
  feedbackClose.addEventListener("click", closeFeedback);
  feedbackForm.addEventListener("submit", sendFeedback);
  dayBody.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit]");
    if (edit) {
      openEdit(edit.dataset.edit);
      return;
    }
    const remove = event.target.closest("[data-delete]");
    if (remove) openDelete(remove.dataset.delete);
  });
  editForm.addEventListener("submit", commitEdit);
  editNumber.addEventListener("change", () => {
    const source = sourceById(editingId);
    const number = editNumber.value;
    if (!source || !number) return;
    const table = timeTable(source);
    if (table[number]) editTime.value = table[number];
  });
  editTime.addEventListener("input", syncNumberFromTime);
  editClose.addEventListener("click", closeEdit);
  editCancel.addEventListener("click", closeEdit);
  editReset.addEventListener("click", resetEdit);
  deleteClose.addEventListener("click", closeDelete);
  deleteCancel.addEventListener("click", closeDelete);
  deleteConfirm.addEventListener("click", confirmDelete);
  conflictClose.addEventListener("click", closeConflict);
  conflictCancel.addEventListener("click", closeConflict);
  conflictConfirm.addEventListener("click", confirmConflict);
  deletedButton.addEventListener("click", openDeleted);
  deletedClose.addEventListener("click", closeDeleted);
  deletedList.addEventListener("click", (event) => {
    const purge = event.target.closest("[data-purge]");
    if (purge) {
      openPurge(purge.dataset.purge);
      return;
    }
    const restore = event.target.closest("[data-restore]");
    if (restore) restoreLesson(restore.dataset.restore);
  });
  purgeClose.addEventListener("click", closePurge);
  purgeCancel.addEventListener("click", closePurge);
  purgeConfirm.addEventListener("click", confirmPurge);
  resetDayButton.addEventListener("click", openResetDay);
  resetDayClose.addEventListener("click", closeResetDay);
  resetDayCancel.addEventListener("click", closeResetDay);
  resetDayConfirm.addEventListener("click", confirmResetDay);
  addButton.addEventListener("click", openAdd);
  addForm.addEventListener("submit", commitAdd);
  addClose.addEventListener("click", closeAdd);
  addCancel.addEventListener("click", closeAdd);
  addKind.addEventListener("change", syncAddKind);
  addTime.addEventListener("change", () => {
    if (addTime.value !== "custom" && addNumber.value !== "skip" && addTimeTable()[addTime.value]) {
      addNumber.value = addTime.value;
    }
    syncAddTimeFields();
  });
  addNumber.addEventListener("change", () => {
    if (addNumber.value !== "skip" && addTimeTable()[addNumber.value]) addTime.value = addNumber.value;
    syncAddTimeFields();
  });
  closeOnBackdrop(notice, closeNotice);
  closeOnBackdrop(settings, closeSettings);
  closeOnBackdrop(pickMenu, closePickMenu);
  closeOnBackdrop(installDialog, closeInstall);
  closeOnBackdrop(feedbackDialog, closeFeedback);
  closeOnBackdrop(addDialog, closeAdd);
  closeOnBackdrop(editDialog, closeEdit);
  closeOnBackdrop(deleteDialog, closeDelete);
  closeOnBackdrop(deletedDialog, closeDeleted);
  closeOnBackdrop(purgeDialog, closePurge);
  closeOnBackdrop(resetDayDialog, closeResetDay);
  closeOnBackdrop(conflictDialog, closeConflict);
  document.addEventListener("pointerdown", dismissKeyboard);
  document.addEventListener("touchstart", rememberSheetTouch, { passive: true });
  document.addEventListener("focusin", (event) => {
    guardKeyboardFocus(event);
    if (isTextField(event.target)) document.addEventListener("touchstart", dismissKeyboard, { passive: false });
  });
  document.addEventListener("focusout", (event) => {
    if (isTextField(event.target)) document.removeEventListener("touchstart", dismissKeyboard);
  });

  addOther.addEventListener("click", () => {
    addCustomSubject = !addCustomSubject;
    if (addCustomSubject && !addSubject.options.length) addCustomSubject = true;
    syncAddSubjectMode();
  });
  editOther.addEventListener("click", () => {
    editCustomSubject = !editCustomSubject;
    if (!editCustomSubject && !editSubject.options.length) editCustomSubject = true;
    syncEditSubjectMode();
  });
  bindSwipe();
}

function showFatal(message) {
  loader.hidden = true;
  revealTabs();
  appContent.hidden = true;
  errorBox.hidden = false;
  errorBox.textContent = message;
}

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error("не массив");
  return data;
}

function readPrefs(prefs) {
  if (typeof prefs.subgroup === "string" && (prefs.subgroup === "all" || /^\d+$/.test(prefs.subgroup))) {
    state.subgroup = prefs.subgroup;
  }
  state.heldSubgroup = typeof prefs.heldSubgroup === "string" && /^\d+$/.test(prefs.heldSubgroup) ? prefs.heldSubgroup : "";
  state.theme = prefs.theme === "light" || prefs.theme === "dark" ? prefs.theme : "system";
  state.look = prefs.look === "simple" ? "simple" : "standard";
  if (prefs.listsDefault === 5) {
    state.showGroup = prefs.showGroup === true;
    state.showTeacher = prefs.showTeacher === true;
    state.showSubgroup = prefs.showSubgroup === true;
  } else {
    state.showGroup = false;
    state.showTeacher = false;
    state.showSubgroup = false;
  }
  state.blockOrder = prefs.blockOrder === "calendar" ? "calendar" : "schedule";
  state.showKind = prefs.showKind !== false;
  state.motion = Object.fromEntries(MOTION_KEYS.map((key) => [key, motionEnabled(prefs, key)]));
  state.warnOnOpen = prefs.warnOnOpen !== false;
  filtersSavedAt = Number(prefs.savedAt) || filtersSavedAt;
  const colors = prefs.colors && typeof prefs.colors === "object" ? prefs.colors : {};
  for (const key of ["practice", "theory", "split"]) {
    state.colors[key] = /^#[0-9a-fA-F]{6}$/.test(colors[key] || "") ? colors[key] : "";
  }
}

async function init() {
  const prefs = loadPrefs();
  readPrefs(prefs);
  applyMotion();
  applyTheme(resolvedScheme());
  applyLook();
  applyColors();
  syncFilterVisibility();
  applySeason();
  if (tg) {
    tg.ready();
    if (typeof tg.expand === "function") tg.expand();
    openFullscreen();
    if (typeof tg.disableVerticalSwipes === "function") tg.disableVerticalSwipes();
    if (typeof tg.onEvent === "function") {
      tg.onEvent("themeChanged", () => {
        if (state.theme === "system") applyTheme(systemScheme());
      });
    }
  } else {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (state.theme === "system") applyTheme(systemScheme());
    });
  }

  noticeButton.addEventListener("click", closeNotice);
  linkGate = needsLinkCode();
  if (linkGate) {
    notice.hidden = true;
    document.documentElement.classList.remove("no-entry-warn");
    showOverlay(linkDialog);
  } else if (!state.warnOnOpen) {
    notice.hidden = true;
    document.documentElement.classList.remove("no-entry-warn");
    syncModal();
  } else {
    showOverlay(notice);
  }
  bindEvents();
  window.addEventListener("pagehide", () => {
    flushNotes();
    flushEdits();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushNotes();
      flushEdits();
    }
  });
  restoreNotes();
  restoreEdits();
  window.setInterval(renderCountdown, 1000);

  try {
    const [theory, practice] = await Promise.all([
      loadJson("schedule_theory.json?v=6"),
      loadJson("schedule_practice.json?v=6")
    ]);
    for (const [group, lessons] of indexByGroup(theory)) theoryByGroup.set(group, lessons);
    for (const [group, lessons] of indexByGroup(practice)) practiceByGroup.set(group, lessons);
    stampLessons(theoryByGroup, "theory");
    stampLessons(practiceByGroup, "practice");
    for (const [name, lessons] of indexByTeacher(theoryByGroup)) theoryByTeacher.set(name, lessons);
    for (const [name, lessons] of indexByTeacher(practiceByGroup)) practiceByTeacher.set(name, lessons);
    groups = [...new Set([...theoryByGroup.keys(), ...practiceByGroup.keys()])].sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
    if (!groups.length) {
      showFatal("В файлах расписания нет групп.");
      return;
    }

    for (const group of groups) {
      groupSelect.add(new Option(group, group));
      settingsGroup.add(new Option(group, group));
      pickGroup.add(new Option(group, group));
    }
    teachers = [...new Set([...theoryByTeacher.keys(), ...practiceByTeacher.keys()])].sort((a, b) => a.localeCompare(b, "ru"));
    for (const name of teachers) {
      teacherSelect.add(new Option(name, name));
      settingsTeacher.add(new Option(name, name));
      pickTeacher.add(new Option(name, name));
    }
    setPickerRole("student");
    await pullCloud();
    const stored = loadPrefs();
    state.teacher = teachers.includes(stored.teacher) ? stored.teacher : "all";
    if (state.teacher !== "all") state.subgroup = "all";
    teacherSelect.value = state.teacher;
    loader.hidden = true;
    revealTabs();

    const returning = stored.pickerReset === 2 && (groups.includes(stored.group) || state.teacher !== "all");
    entryReady = () => {
      if (linkGate) return;
      if (returning) {
        if (groups.includes(stored.group)) {
          state.group = stored.group;
          groupSelect.value = state.group;
        }
        syncSubgroupOptions();
        syncFilterVisibility();
        saveState();
        openNearestDay();
        appContent.hidden = false;
        render();
        return;
      }
      awaitingGroup = true;
      if (notice.hidden) {
        showOverlay(groupPicker);
      }
    };
    entryReady();
  } catch (error) {
    showFatal("Не удалось загрузить расписание. Откройте страницу через GitHub Pages или локальный сервер, а не как файл с диска.");
  }
}

const TREE_KEY = "college-schedule-tree";
const TREE_ID_KEY = "college-schedule-tree-id";
const RARITIES = [
  { name: "Легендарная", color: "#ffe14a", chance: 1, points: 150, ids: [32, 33] },
  { name: "Великолепная", color: "#ff4d4d", chance: 5, points: 100, ids: [30, 31] },
  { name: "Очень хорошая", color: "#ff7ad9", chance: 15, points: 50, ids: [27, 28, 29] },
  { name: "Хорошая", color: "#b07cff", chance: 20, points: 25, ids: [22, 23, 24, 25, 26] },
  { name: "Средняя", color: "#3dcc6e", chance: 25, points: 15, ids: [12, 13, 14, 15, 16, 17, 18, 19, 20, 21] },
  { name: "Обычная", color: "#f7fbff", chance: 34, points: 10, ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }
];
const BALL_SLOTS = [[20, 49, -8], [28, 43, 16], [32, 58, -14], [40, 37, 9], [44, 64, -18], [52, 46, 12], [57, 33, -6], [62, 67, 17], [70, 41, -13], [76, 56, 7]];
let tree = { score: 0, gifts: 0, owned: [], balls: [], star: 0, found: [], daily: "" };
let giftsClosed = false;
let treeInv = "balls";
let treePrize = null;
let treeOpening = false;

function loadTree() {
  try {
    const parsed = JSON.parse(localStorage.getItem(TREE_KEY) || "");
    if (parsed && typeof parsed === "object") tree = { ...tree, ...parsed };
  } catch (error) { /* пустое сохранение */ }
  tree.owned = Array.isArray(tree.owned) ? tree.owned.map(Number).filter(Boolean) : [];
  const rawBalls = Array.isArray(tree.balls) ? tree.balls : [];
  tree.balls = Array.from({ length: 10 }, (_, index) => Number(rawBalls[index]) || 0);
  tree.found = Array.isArray(tree.found) ? tree.found : [];
  tree.star = Number(tree.star) || 0;
  tree.score = Number(tree.score) || 0;
  tree.gifts = Number(tree.gifts) || 0;
}

function saveTree() {
  try { localStorage.setItem(TREE_KEY, JSON.stringify(tree)); } catch (error) { /* приватный режим */ }
}

function treeId() {
  let id = "";
  try { id = localStorage.getItem(TREE_ID_KEY) || ""; } catch (error) { id = ""; }
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    try { localStorage.setItem(TREE_ID_KEY, id); } catch (error) { /* останется на этот запуск */ }
  }
  return id;
}

function ruCount(n, one, few, many) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

function rarityOf(id) {
  return RARITIES.find((rarity) => rarity.ids.includes(Number(id))) || RARITIES[RARITIES.length - 1];
}

function rollOrnament() {
  let cursor = Math.random() * 100;
  let index = RARITIES.length - 1;
  for (let i = 0; i < RARITIES.length; i++) {
    cursor -= RARITIES[i].chance;
    if (cursor < 0) { index = i; break; }
  }
  const owned = new Set(tree.owned);
  const freeIds = (rarity) => rarity.ids.filter((id) => !owned.has(id));
  let pool = freeIds(RARITIES[index]);
  for (let i = index + 1; i < RARITIES.length && !pool.length; i++) pool = freeIds(RARITIES[i]);
  for (let i = index - 1; i >= 0 && !pool.length; i--) pool = freeIds(RARITIES[i]);
  if (!pool.length) return null;
  const id = pool[Math.floor(Math.random() * pool.length)];
  return { id, rarity: rarityOf(id) };
}

function treeHeaders() {
  const headers = cloudAuthHeaders() || { "content-type": "application/json" };
  headers["x-tree-id"] = treeId();
  return headers;
}

function paintScore() {
  const node = document.getElementById("treeScore");
  if (node) node.textContent = `Рейтинг ёлочки: ${tree.score}`;
}

function paintDot() {
  const hidden = tree.gifts < 1;
  const bag = document.getElementById("treeDot");
  const tab = document.getElementById("treeTabDot");
  if (bag) bag.hidden = hidden;
  if (tab) tab.hidden = hidden;
}

function paintHang() {
  const hang = document.getElementById("treeHang");
  if (!hang) return;
  hang.replaceChildren();
  tree.balls.forEach((id, index) => {
    const slot = BALL_SLOTS[index];
    if (!id || !slot) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tree-ornament";
    button.style.top = `${slot[0]}%`;
    button.style.left = `${slot[1]}%`;
    button.style.transform = `translate(-50%, -50%) rotate(${slot[2]}deg)`;
    button.style.setProperty("--glow", rarityOf(id).color);
    button.dataset.index = String(index);
    const image = document.createElement("img");
    image.src = `tree/${id}.png`;
    image.alt = "";
    button.append(image);
    hang.append(button);
  });
  if (tree.star) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tree-ornament is-star";
    button.style.top = "6%";
    button.style.left = "50%";
    button.style.setProperty("--glow", rarityOf(tree.star).color);
    button.dataset.star = "1";
    const image = document.createElement("img");
    image.src = `tree/${tree.star}.png`;
    image.alt = "";
    button.append(image);
    hang.append(button);
  }
}

function giftsEnded(day) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ""));
  if (!match) return false;
  return Number(match[2]) !== 12;
}

function paintGifts() {
  for (const button of document.querySelectorAll(".gift-spot")) {
    const found = tree.found.includes(button.dataset.gift);
    button.hidden = found || giftsClosed;
    button.classList.toggle("is-gone", found);
  }
}

function paintInv() {
  const box = document.getElementById("treeInv");
  const hint = document.getElementById("treeInvHint");
  if (!box || !hint) return;
  const stars = treeInv === "stars";
  const ids = tree.owned
    .filter((id) => (rarityOf(id) === RARITIES[0]) === stars)
    .sort((a, b) => RARITIES.indexOf(rarityOf(a)) - RARITIES.indexOf(rarityOf(b)) || a - b);
  const hung = tree.balls.filter(Boolean).length;
  hint.textContent = stars
    ? "Можно повесить одну звезду."
    : `Шарики на ёлке: ${hung} из 10. Нажатие на шарик ёлки снимает его.`;
  box.replaceChildren();
  if (!ids.length) {
    hint.textContent = stars ? "Звёзд пока нет." : "Шариков пока нет.";
    return;
  }
  for (const id of ids) {
    const rarity = rarityOf(id);
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.id = String(id);
    button.style.background = `color-mix(in srgb, ${rarity.color} 28%, transparent)`;
    button.style.borderColor = `color-mix(in srgb, ${rarity.color} 48%, transparent)`;
    const image = document.createElement("img");
    image.src = `tree/${id}.png`;
    image.alt = rarity.name;
    button.append(image);
    box.append(button);
  }
}

function revealTabs() {
  const bar = document.getElementById("tabbar");
  if (bar) bar.hidden = false;
}

function showTab(name) {
  const treeTab = name === "tree";
  document.documentElement.classList.toggle("tab-tree", treeTab);
  for (const button of document.querySelectorAll("#tabbar button")) {
    const on = button.dataset.tab === name;
    button.classList.toggle("is-on", on);
    if (on) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
}

function paintPrize(info) {
  treePrize = info;
  const button = document.getElementById("treePrizeButton");
  if (!button) return;
  if (!info || !info.mine || info.claimed || info.declined) {
    button.hidden = true;
    return;
  }
  button.hidden = false;
  button.textContent = `Получить подарок за ${info.place} место в рейтинге`;
}

async function pushScore() {
  const url = syncUrl();
  if (!url) return;
  try {
    await fetch(`${url}/v1/tree`, {
      method: "POST",
      headers: treeHeaders(),
      body: JSON.stringify({ score: tree.score }),
      cache: "no-store"
    });
  } catch (error) { /* рейтинг обновится при следующем открытии */ }
}

async function loadRank() {
  const list = document.getElementById("treeRankList");
  const place = document.getElementById("treePlace");
  let top = [];
  let me = null;
  const url = syncUrl();
  if (url) {
    try {
      const response = await fetch(`${url}/v1/tree`, { headers: treeHeaders(), cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        top = Array.isArray(data.top) ? data.top : [];
        me = Number(data.me) || null;
        paintPrize(data.prize || null);
        if (me && Number.isFinite(Number(data.score))) {
          const serverScore = Number(data.score);
          if (serverScore !== tree.score) {
            tree.score = serverScore;
            saveTree();
            paintScore();
          }
        }
      }
    } catch (error) { /* локальный список ниже */ }
  }
  if (!top.length && tree.score > 0) {
    top = [{ score: tree.score }];
    me = 1;
  }
  if (place) {
    const label = !me ? "—" : me > 50 ? "50+" : String(me);
    place.textContent = `Ваше место в рейтинге: ${label}`;
  }
  if (!list) return;
  list.replaceChildren();
  top.slice(0, 50).forEach((row, index) => {
    const item = document.createElement("li");
    const rank = index + 1;
    if (rank <= 3) item.className = `place-${rank}`;
    const name = document.createElement("span");
    name.textContent = `${rank} место`;
    const score = document.createElement("span");
    score.textContent = String(row.score || 0);
    item.append(name, score);
    list.append(item);
  });
}

async function grantDaily() {
  const day = await serverDay();
  giftsClosed = giftsEnded(day);
  paintGifts();
  if (giftsClosed || !day || tree.daily === day) return;
  tree.daily = day;
  tree.gifts += 1;
  saveTree();
  paintDot();
}

function takeGift(button) {
  if (giftsClosed) return;
  const id = button.dataset.gift;
  if (!id || tree.found.includes(id)) return;
  tree.found.push(id);
  tree.gifts += 1;
  saveTree();
  paintDot();
  button.classList.add("is-gone");
  const hide = () => { button.hidden = true; };
  if (!motionOn("windows")) hide();
  else window.setTimeout(hide, 800);
}

function showDrop(drop, text) {
  const gift = document.getElementById("treeOpenGift");
  const prize = document.getElementById("treeOpenPrize");
  const image = document.getElementById("treeOpenImg");
  const points = document.getElementById("treeOpenPoints");
  const slow = motionOn("windows");
  prize.hidden = true;
  prize.classList.remove("is-in");
  gift.hidden = false;
  gift.classList.remove("is-out");
  points.textContent = "";
  return new Promise((resolve) => {
    window.setTimeout(() => {
      gift.classList.add("is-out");
      window.setTimeout(() => {
        gift.hidden = true;
        image.src = `tree/${drop.id}.png`;
        image.alt = drop.rarity.name;
        prize.style.setProperty("--glow", drop.rarity.color);
        prize.hidden = false;
        prize.classList.remove("is-in");
        if (slow) void prize.offsetWidth;
        prize.classList.add("is-in");
        points.textContent = text;
        window.setTimeout(resolve, slow ? 1400 : 0);
      }, slow ? 1100 : 0);
    }, 40);
  });
}

function paintOpenCount() {
  const node = document.getElementById("treeOpenCount");
  const one = document.getElementById("treeOpenOne");
  const all = document.getElementById("treeOpenAll");
  const has = tree.gifts > 0;
  if (node) node.textContent = `У вас есть ${tree.gifts} ${ruCount(tree.gifts, "подарок", "подарка", "подарков")}`;
  if (one) {
    one.disabled = !has;
    one.classList.toggle("btn-primary", has);
  }
  if (all) {
    all.disabled = !has;
    all.classList.toggle("btn-primary", tree.gifts > 1);
  }
}

async function openGifts(all) {
  if (treeOpening) return;
  const total = all ? tree.gifts : Math.min(1, tree.gifts);
  if (!total) return;
  treeOpening = true;
  let added = 0;
  let opened = 0;
  for (let i = 0; i < total && treeOpening; i++) {
    const drop = rollOrnament();
    if (!drop) break;
    tree.gifts -= 1;
    tree.owned.push(drop.id);
    tree.score += drop.rarity.points;
    added += drop.rarity.points;
    opened += 1;
    saveTree();
    paintScore();
    paintDot();
    paintOpenCount();
    const line = `К рейтингу ёлочки добавлено ${drop.rarity.points} ${ruCount(drop.rarity.points, "очко", "очка", "очков")}.`;
    await showDrop(drop, line);
  }
  treeOpening = false;
  paintHang();
  if (opened > 1) {
    const points = document.getElementById("treeOpenPoints");
    if (points) points.textContent = `К рейтингу ёлочки добавлено ${added} ${ruCount(added, "очко", "очка", "очков")}.`;
  }
  if (!opened) {
    const points = document.getElementById("treeOpenPoints");
    if (points) points.textContent = "Все украшения уже собраны.";
  }
  pushScore();
}

function openPrizeDialog() {
  if (!treePrize || !treePrize.mine) return;
  const place = Number(treePrize.place) || 1;
  const next = place === 1 ? "второму" : "третьему";
  const text = document.getElementById("treePrizeText");
  const pass = document.getElementById("treePassButton");
  const form = document.getElementById("treePrizeForm");
  text.textContent = place < 3
    ? "Напишите ваш ник в телеграме, чтобы вам выслали подарок. Если вы хотите отказаться от подарка нажмите кнопку «Передать подарок " + next + " месту»."
    : "Напишите ваш ник в телеграме, чтобы вам выслали подарок.";
  pass.textContent = place < 3 ? `Передать подарок ${next} месту` : "Отказаться от подарка";
  form.hidden = false;
  document.getElementById("treePrizeStatus").textContent = "";
  showOverlay(document.getElementById("treePrizeDialog"));
}

async function sendPrize(body) {
  const url = syncUrl();
  const status = document.getElementById("treePrizeStatus");
  if (!url) {
    if (status) status.textContent = "Сервер рейтинга сейчас недоступен.";
    return false;
  }
  try {
    const response = await fetch(`${url}/v1/tree/prize`, {
      method: "POST",
      headers: treeHeaders(),
      body: JSON.stringify(body),
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (status) status.textContent = "Не удалось отправить.";
      return false;
    }
    paintPrize(data.prize || null);
    return true;
  } catch (error) {
    if (status) status.textContent = "Не удалось отправить.";
    return false;
  }
}

function bootTree() {
  loadTree();
  paintScore();
  paintDot();
  paintHang();
  paintGifts();
  grantDaily();
  const tabbar = document.getElementById("tabbar");
  const hang = document.getElementById("treeHang");
  const rankDialog = document.getElementById("treeRankDialog");
  const pickDialog = document.getElementById("treePickDialog");
  const openDialog = document.getElementById("treeOpenDialog");
  const infoDialog = document.getElementById("treeInfoDialog");
  const prizeDialog = document.getElementById("treePrizeDialog");
  const passDialog = document.getElementById("treePassDialog");
  if (tabbar) {
    tabbar.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (button && button.dataset.tab) showTab(button.dataset.tab);
    });
  }
  document.addEventListener("click", (event) => {
    const gift = event.target.closest(".gift-spot");
    if (!gift || gift.hidden) return;
    event.preventDefault();
    event.stopPropagation();
    takeGift(gift);
  });
  hang.addEventListener("click", (event) => {
    const button = event.target.closest(".tree-ornament");
    if (!button) return;
    if (button.dataset.star) tree.star = 0;
    else tree.balls[Number(button.dataset.index)] = 0;
    saveTree();
    paintHang();
    paintInv();
  });
  document.getElementById("treeInfoButton").addEventListener("click", () => showOverlay(infoDialog));
  document.getElementById("treeInfoClose").addEventListener("click", () => hideOverlay(infoDialog));
  document.getElementById("treeRankButton").addEventListener("click", () => {
    loadRank();
    showOverlay(rankDialog);
  });
  document.getElementById("treeRankClose").addEventListener("click", () => hideOverlay(rankDialog));
  document.getElementById("treePickButton").addEventListener("click", () => {
    treeInv = "balls";
    for (const item of document.querySelectorAll("#treeInvTabs button")) item.classList.toggle("is-on", item.dataset.inv === "balls");
    paintInv();
    showOverlay(pickDialog);
  });
  document.getElementById("treePickClose").addEventListener("click", () => hideOverlay(pickDialog));
  document.getElementById("treeInvTabs").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    treeInv = button.dataset.inv === "stars" ? "stars" : "balls";
    for (const item of document.querySelectorAll("#treeInvTabs button")) item.classList.toggle("is-on", item === button);
    paintInv();
  });
  document.getElementById("treeInv").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !button.dataset.id) return;
    const id = Number(button.dataset.id);
    if (rarityOf(id) === RARITIES[0]) tree.star = id;
    else {
      const free = tree.balls.findIndex((slot) => !slot);
      if (free >= 0) tree.balls[free] = id;
    }
    saveTree();
    paintHang();
    paintInv();
  });
  document.getElementById("treeBag").addEventListener("click", () => {
    treeOpening = false;
    paintOpenCount();
    document.getElementById("treeOpenGift").hidden = false;
    document.getElementById("treeOpenGift").classList.remove("is-out");
    document.getElementById("treeOpenPrize").hidden = true;
    document.getElementById("treeOpenPoints").textContent = "";
    showOverlay(openDialog);
  });
  document.getElementById("treeOpenClose").addEventListener("click", () => {
    treeOpening = false;
    hideOverlay(openDialog);
  });
  document.getElementById("treeOpenOne").addEventListener("click", () => openGifts(false));
  document.getElementById("treeOpenAll").addEventListener("click", () => openGifts(true));
  document.getElementById("treePrizeButton").addEventListener("click", openPrizeDialog);
  document.getElementById("treePrizeClose").addEventListener("click", () => hideOverlay(prizeDialog));
  document.getElementById("treePrizeForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const nick = document.getElementById("treeNick").value.trim();
    if (!nick) return;
    const ok = await sendPrize({ nick });
    if (ok) hideOverlay(prizeDialog);
  });
  document.getElementById("treePassButton").addEventListener("click", () => {
    const place = treePrize && Number(treePrize.place);
    document.getElementById("treePassTitle").textContent = place >= 3 ? "Отказаться от подарка" : "Передать подарок";
    document.getElementById("treePassText").textContent = place >= 3
      ? "Подарок никто не получит. Это нельзя отменить."
      : "Подарок перейдёт следующему месту. Это нельзя отменить.";
    document.getElementById("treePassConfirm").textContent = place >= 3 ? "Отказаться" : "Передать";
    showOverlay(passDialog);
  });
  document.getElementById("treePassCancel").addEventListener("click", () => hideOverlay(passDialog));
  document.getElementById("treePassConfirm").addEventListener("click", async () => {
    const ok = await sendPrize({ pass: true });
    hideOverlay(passDialog);
    if (ok) hideOverlay(prizeDialog);
  });
  closeOnBackdrop(infoDialog, () => hideOverlay(infoDialog));
  closeOnBackdrop(rankDialog, () => hideOverlay(rankDialog));
  closeOnBackdrop(pickDialog, () => hideOverlay(pickDialog));
  closeOnBackdrop(openDialog, () => { treeOpening = false; hideOverlay(openDialog); });
  closeOnBackdrop(prizeDialog, () => hideOverlay(prizeDialog));
  closeOnBackdrop(passDialog, () => hideOverlay(passDialog));
  loadRank();
}

init();
bootTree();
