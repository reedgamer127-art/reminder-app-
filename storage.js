const STORAGE_KEY = "noor_tushar_permanent_v1";
const DB_NAME = "NoorPermanentBackupDB";
const STORE_NAME = "records";

const DEFAULT_SETTINGS = {
  name: "Sufiya ji",
  city: "Mumbai",
  country: "India",
  method: "1",
  school: "1",
  quranTime: "06:30",
  eodTime: "21:30"
};

export function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function createEmptyDay(dateKey) {
  return {
    date: dateKey,
    prayers: {
      Fajr: { done: false, completedAt: null },
      Dhuhr: { done: false, completedAt: null },
      Asr: { done: false, completedAt: null },
      Maghrib: { done: false, completedAt: null },
      Isha: { done: false, completedAt: null }
    },
    quran: {
      done: false,
      completedAt: null,
      note: ""
    },
    customNotes: [],
    timingsCache: null,
    hijriDate: null,
    dayEnded: false,
    dayEndedAt: null,
    verseIndex: null
  };
}

function loadRawState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
        days: parsed.days || {},
        notifiedLog: parsed.notifiedLog || {}
      };
    }
  } catch (err) {
    console.error("Failed to read localStorage:", err);
  }
  return {
    settings: { ...DEFAULT_SETTINGS },
    days: {},
    notifiedLog: {}
  };
}

function mirrorToIndexedDB(state) {
  if (!("indexedDB" in window)) return;
  try {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(state, "main");
    };
  } catch {
    // IndexedDB is a best-effort secondary backup
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error("Failed to save localStorage:", err);
  }
  mirrorToIndexedDB(state);
}

export function getState() {
  return loadRawState();
}

export function getOrCreateDay(state, dateKey) {
  if (!state.days[dateKey]) {
    state.days[dateKey] = createEmptyDay(dateKey);
  } else {
    // Ensure all fields exist for backward compatibility
    const base = createEmptyDay(dateKey);
    state.days[dateKey] = {
      ...base,
      ...state.days[dateKey],
      prayers: { ...base.prayers, ...(state.days[dateKey].prayers || {}) },
      quran: { ...base.quran, ...(state.days[dateKey].quran || {}) },
      customNotes: Array.isArray(state.days[dateKey].customNotes)
        ? state.days[dateKey].customNotes
        : []
    };
  }
  return state.days[dateKey];
}

export function exportAllDataJSON(state) {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: "Noor — Daily Prayer & Quran Reminder from Tushar",
    data: state
  };
  return JSON.stringify(payload, null, 2);
}
