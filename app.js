import { PRAYERS, QURAN_MOTIVATIONS, QURAN_CELEBRATION } from "./quranData.js";
import {
  formatDateKey,
  getState,
  saveState,
  getOrCreateDay,
  exportAllDataJSON
} from "./storage.js";
import {
  FALLBACK_TIMINGS,
  fetchPrayerTimings,
  format12Hour,
  getOfflineHijriDate,
  timeToMinutes
} from "./prayerApi.js";

let appState = getState();
let todayKey = formatDateKey(new Date());
let selectedDateKey = todayKey;
let calendarCursor = new Date();
calendarCursor.setDate(1);

// DOM references
const el = {
  headerGregorian: document.getElementById("header-gregorian"),
  headerHijri: document.getElementById("header-hijri"),
  notifBtn: document.getElementById("btn-notifications"),
  notifDot: document.getElementById("notif-status-dot"),
  notifBtnLabel: document.getElementById("notif-btn-label"),
  notifBanner: document.getElementById("notif-banner"),
  btnBannerAllow: document.getElementById("btn-banner-allow"),
  btnBannerDismiss: document.getElementById("btn-banner-dismiss"),

  selectedDayBadge: document.getElementById("selected-day-badge"),
  selectedDateHeading: document.getElementById("selected-date-heading"),
  locationSubtitle: document.getElementById("location-subtitle"),
  dayProgressCount: document.getElementById("day-progress-count"),
  dayProgressFill: document.getElementById("day-progress-fill"),

  chkQuran: document.getElementById("chk-quran"),
  quranTargetTimeChip: document.getElementById("quran-target-time-chip"),
  quranStatusMeta: document.getElementById("quran-status-meta"),
  quranStatusPill: document.getElementById("quran-status-pill"),
  quranNoteInput: document.getElementById("quran-reading-note"),
  btnSaveQuranNote: document.getElementById("btn-save-quran-note"),

  prayersList: document.getElementById("prayers-list"),
  btnRefreshTimings: document.getElementById("btn-refresh-timings"),

  addNoteForm: document.getElementById("add-note-form"),
  customNoteText: document.getElementById("custom-note-text"),
  customNoteTime: document.getElementById("custom-note-time"),
  customNoteCategory: document.getElementById("custom-note-category"),
  customNotesList: document.getElementById("custom-notes-list"),

  eodInlineSummary: document.getElementById("eod-inline-summary"),
  btnDoneForDay: document.getElementById("btn-done-for-day"),
  eodModal: document.getElementById("eod-modal"),
  eodModalBody: document.getElementById("eod-modal-body"),
  btnCloseEod: document.getElementById("btn-close-eod"),
  btnEodAck: document.getElementById("btn-eod-ack"),
  btnStartNextDay: document.getElementById("btn-start-next-day"),

  monthlyRatingEyebrow: document.getElementById("monthly-rating-eyebrow"),
  monthlyRatingTitle: document.getElementById("monthly-rating-title"),
  monthlyRatingBadge: document.getElementById("monthly-rating-badge"),
  monthlyStars: document.getElementById("monthly-stars"),
  monthlyScoreLine: document.getElementById("monthly-score-line"),
  monthlyBreakdown: document.getElementById("monthly-breakdown"),
  monthlyTusharNote: document.getElementById("monthly-tushar-note"),

  statTotalPrayers: document.getElementById("stat-total-prayers"),
  statTotalQuran: document.getElementById("stat-total-quran"),
  statTotalNotes: document.getElementById("stat-total-notes"),
  statStreak: document.getElementById("stat-streak"),

  calendarMonthLabel: document.getElementById("calendar-month-label"),
  calendarGrid: document.getElementById("calendar-grid"),
  btnPrevMonth: document.getElementById("btn-prev-month"),
  btnNextMonth: document.getElementById("btn-next-month"),
  btnJumpToday: document.getElementById("btn-jump-today"),

  btnOpenSettings: document.getElementById("btn-open-settings"),
  settingsModal: document.getElementById("settings-modal"),
  btnCloseSettings: document.getElementById("btn-close-settings"),
  settingsForm: document.getElementById("settings-form"),
  setName: document.getElementById("set-name"),
  setCity: document.getElementById("set-city"),
  setCountry: document.getElementById("set-country"),
  setMethod: document.getElementById("set-method"),
  setSchool: document.getElementById("set-school"),
  setQuranTime: document.getElementById("set-quran-time"),
  setEodTime: document.getElementById("set-eod-time"),

  btnTestNotif: document.getElementById("btn-test-notif"),
  btnExportHistory: document.getElementById("btn-export-history")
};

function formatCompletedTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatReadableDate(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric"
  });
}

function pickUniqueVerseIndex(dateKey) {
  const recentIndices = new Set();
  const [y, m, d] = dateKey.split("-").map(Number);
  const baseDate = new Date(y, m - 1, d);
  for (let i = 1; i <= 7; i++) {
    const prev = new Date(baseDate);
    prev.setDate(prev.getDate() - i);
    const prevKey = formatDateKey(prev);
    const prevRec = appState.days[prevKey];
    if (prevRec && typeof prevRec.verseIndex === "number") {
      recentIndices.add(prevRec.verseIndex);
    }
  }
  const seed = y * 372 + m * 31 + d;
  for (let offset = 0; offset < QURAN_MOTIVATIONS.length; offset++) {
    const candidate = (seed + offset) % QURAN_MOTIVATIONS.length;
    if (!recentIndices.has(candidate)) {
      return candidate;
    }
  }
  return seed % QURAN_MOTIVATIONS.length;
}

function getMotivationForDay(dayRecord) {
  if (typeof dayRecord.verseIndex !== "number") {
    dayRecord.verseIndex = pickUniqueVerseIndex(dayRecord.date);
    saveState(appState);
  }
  return QURAN_MOTIVATIONS[dayRecord.verseIndex % QURAN_MOTIVATIONS.length];
}

function getMissingItems(dayRecord) {
  const missedPrayers = PRAYERS.filter((p) => !dayRecord.prayers[p.id]?.done).map(
    (p) => `${p.name} Salah`
  );
  const missedQuran = !dayRecord.quran?.done ? ["Morning Holy Quran Reading"] : [];
  const missedNotes = (dayRecord.customNotes || [])
    .filter((n) => !n.done)
    .map((n) => `${n.text} (${format12Hour(n.time)})`);
  return {
    missedPrayers,
    missedQuran,
    missedNotes,
    allDeenMissed: [...missedPrayers, ...missedQuran],
    allMissed: [...missedPrayers, ...missedQuran, ...missedNotes]
  };
}

function updateHeaderAndGreeting() {
  const now = new Date();
  el.headerGregorian.textContent = now.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  const dayRecord = getOrCreateDay(appState, selectedDateKey);
  el.headerHijri.textContent = dayRecord.hijriDate || getOfflineHijriDate(selectedDateKey);

  const customName = appState.settings.name?.trim() || "Sufiya ji";
  const fromLine = document.getElementById("welcome-greeting") || document.querySelector(".from-tushar");
  if (fromLine) {
    fromLine.textContent = `Assalam o Alaikum, ${customName} • From Tushar`;
  }
}

async function loadTimingsForSelectedDay(forceRefresh = false) {
  const dayRecord = getOrCreateDay(appState, selectedDateKey);
  const locKey = `${appState.settings.city}|${appState.settings.country}|${appState.settings.method}|${appState.settings.school}`;

  if (
    !forceRefresh &&
    dayRecord.timingsCache &&
    dayRecord.timingsCache.locKey === locKey
  ) {
    renderSelectedDay();
    return;
  }

  el.locationSubtitle.textContent = `Fetching prayer timings for ${appState.settings.city}, ${appState.settings.country}...`;
  const result = await fetchPrayerTimings(selectedDateKey, appState.settings);
  dayRecord.timingsCache = {
    locKey,
    source: result.source,
    timings: result.timings
  };
  if (result.hijriDate) {
    dayRecord.hijriDate = result.hijriDate;
  }
  saveState(appState);
  renderSelectedDay();
}

function renderSelectedDay() {
  todayKey = formatDateKey(new Date());
  const dayRecord = getOrCreateDay(appState, selectedDateKey);
  const isToday = selectedDateKey === todayKey;
  const isPast = selectedDateKey < todayKey;

  updateHeaderAndGreeting();

  // Overview header
  el.selectedDayBadge.textContent = isToday
    ? "Today"
    : isPast
    ? "Saved Past Record"
    : "Upcoming Day";
  el.selectedDateHeading.textContent = formatReadableDate(selectedDateKey);

  const sourceLabel =
    dayRecord.timingsCache?.source === "live"
      ? "Live Islamic timings"
      : "Standard timings (offline fallback)";
  el.locationSubtitle.textContent = `${appState.settings.city}, ${appState.settings.country} • ${sourceLabel}`;

  // Progress (5 prayers + 1 Quran = 6 core Deen tasks)
  const prayersDoneCount = PRAYERS.filter((p) => dayRecord.prayers[p.id]?.done).length;
  const quranDoneCount = dayRecord.quran?.done ? 1 : 0;
  const totalDone = prayersDoneCount + quranDoneCount;
  el.dayProgressCount.textContent = `${totalDone}/6`;
  el.dayProgressFill.style.width = `${Math.round((totalDone / 6) * 100)}%`;

  // Morning Quran
  el.quranTargetTimeChip.textContent = `Morning • ${format12Hour(appState.settings.quranTime)}`;
  el.chkQuran.checked = Boolean(dayRecord.quran.done);
  const quranRow = el.chkQuran.closest(".task-row");
  quranRow.classList.toggle("is-done", dayRecord.quran.done);

  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
  const quranTargetMins = timeToMinutes(appState.settings.quranTime);
  const quranPastWindow = isPast || (isToday && nowMinutes > quranTargetMins + 180);

  quranRow.classList.toggle("is-missed", !dayRecord.quran.done && quranPastWindow);

  if (dayRecord.quran.done) {
    el.quranStatusMeta.textContent = `Completed at ${formatCompletedTime(dayRecord.quran.completedAt)}`;
    el.quranStatusPill.textContent = "Completed";
    el.quranStatusPill.className = "status-pill done";
  } else if (quranPastWindow) {
    el.quranStatusMeta.textContent = "Missed this morning — you can still read & check it off!";
    el.quranStatusPill.textContent = "Missed";
    el.quranStatusPill.className = "status-pill missed";
  } else {
    el.quranStatusMeta.textContent = "Start your morning with the words of Allah";
    el.quranStatusPill.textContent = "Pending";
    el.quranStatusPill.className = "status-pill";
  }
  el.quranNoteInput.value = dayRecord.quran.note || "";

  // 5 Prayers
  const timings = dayRecord.timingsCache?.timings || FALLBACK_TIMINGS;
  el.prayersList.innerHTML = "";

  PRAYERS.forEach((prayer, idx) => {
    const pState = dayRecord.prayers[prayer.id] || { done: false, completedAt: null };
    const pTime = timings[prayer.id] || "--:--";
    const pMins = timeToMinutes(pTime);
    const nextPrayer = PRAYERS[idx + 1];
    const nextMins = nextPrayer ? timeToMinutes(timings[nextPrayer.id] || "23:59") : 24 * 60;

    let statusLabel = "Upcoming";
    let statusClass = "status-pill";
    let isMissed = false;
    let isDue = false;

    if (pState.done) {
      statusLabel = "Prayed ✓";
      statusClass = "status-pill done";
    } else if (isPast) {
      statusLabel = "Missed";
      statusClass = "status-pill missed";
      isMissed = true;
    } else if (isToday) {
      if (nowMinutes >= nextMins) {
        statusLabel = "Missed";
        statusClass = "status-pill missed";
        isMissed = true;
      } else if (nowMinutes >= pMins) {
        statusLabel = "Time Now";
        statusClass = "status-pill due";
        isDue = true;
      }
    }

    const label = document.createElement("label");
    label.className = `task-row${pState.done ? " is-done" : ""}${isMissed ? " is-missed" : ""}`;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "task-checkbox";
    checkbox.checked = Boolean(pState.done);
    checkbox.addEventListener("change", () => {
      const rec = getOrCreateDay(appState, selectedDateKey);
      rec.prayers[prayer.id] = {
        done: checkbox.checked,
        completedAt: checkbox.checked ? new Date().toISOString() : null
      };
      saveState(appState);
      renderSelectedDay();
      renderCalendar();
      refreshAllSummaries();
    });

    const checkVisual = document.createElement("span");
    checkVisual.className = "custom-check";
    checkVisual.setAttribute("aria-hidden", "true");

    const info = document.createElement("div");
    info.className = "task-info";
    const metaText = pState.done
      ? `Completed at ${formatCompletedTime(pState.completedAt)}`
      : isDue
      ? `${prayer.description} — Prayer window is open now`
      : prayer.description;
    info.innerHTML = `
      <span class="task-title">${prayer.name} <span class="prayer-arabic">${prayer.arabic}</span></span>
      <span class="task-meta">${metaText}</span>
    `;

    const timeChip = document.createElement("span");
    timeChip.className = "time-chip";
    timeChip.textContent = format12Hour(pTime);

    const pill = document.createElement("span");
    pill.className = statusClass;
    pill.textContent = statusLabel;

    label.append(checkbox, checkVisual, info, timeChip, pill);
    el.prayersList.appendChild(label);
  });

  renderCustomNotes(dayRecord);
  renderEndOfDaySummary(dayRecord);
}

function renderCustomNotes(dayRecord) {
  const notes = [...(dayRecord.customNotes || [])].sort((a, b) =>
    (a.time || "").localeCompare(b.time || "")
  );

  if (notes.length === 0) {
    el.customNotesList.innerHTML = `
      <div class="empty-notes">
        No temporary notes for today yet. Add one above — custom notes are only for today and clear when the day is completed.
      </div>
    `;
    return;
  }

  el.customNotesList.innerHTML = "";
  notes.forEach((note) => {
    const label = document.createElement("label");
    label.className = `task-row${note.done ? " is-done" : ""}`;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "task-checkbox";
    checkbox.checked = Boolean(note.done);
    checkbox.addEventListener("change", () => {
      const rec = getOrCreateDay(appState, selectedDateKey);
      const target = rec.customNotes.find((n) => n.id === note.id);
      if (target) {
        target.done = checkbox.checked;
        target.completedAt = checkbox.checked ? new Date().toISOString() : null;
        saveState(appState);
        renderSelectedDay();
        renderCalendar();
        refreshAllSummaries();
      }
    });

    const checkVisual = document.createElement("span");
    checkVisual.className = "custom-check";

    const info = document.createElement("div");
    info.className = "task-info";
    const meta = note.done
      ? `Finished at ${formatCompletedTime(note.completedAt)}`
      : `Scheduled for ${format12Hour(note.time)} • Temporary for today`;

    const titleSpan = document.createElement("span");
    titleSpan.className = "task-title";
    const tagSpan = document.createElement("span");
    tagSpan.className = "category-tag";
    tagSpan.textContent = note.category || "Personal";
    titleSpan.appendChild(tagSpan);
    titleSpan.appendChild(document.createTextNode(note.text));

    const metaSpan = document.createElement("span");
    metaSpan.className = "task-meta";
    metaSpan.textContent = meta;

    info.append(titleSpan, metaSpan);

    const timeChip = document.createElement("span");
    timeChip.className = "time-chip";
    timeChip.textContent = format12Hour(note.time);

    const pill = document.createElement("span");
    pill.className = note.done ? "status-pill done" : "status-pill";
    pill.textContent = note.done ? "Done ✓" : "To Do";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "note-delete-btn";
    delBtn.title = "Remove temporary note";
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rec = getOrCreateDay(appState, selectedDateKey);
      rec.customNotes = (rec.customNotes || []).filter((n) => n.id !== note.id);
      saveState(appState);
      renderSelectedDay();
      renderCalendar();
      refreshAllSummaries();
    });

    label.append(checkbox, checkVisual, info, timeChip, pill, delBtn);
    el.customNotesList.appendChild(label);
  });
}

function buildEndOfDayHTML(dayRecord) {
  const { allMissed } = getMissingItems(dayRecord);
  const allDone = allMissed.length === 0;
  const quote = allDone ? QURAN_CELEBRATION : getMotivationForDay(dayRecord);

  let missedHTML = "";
  if (allDone) {
    missedHTML = `
      <p style="color: var(--emerald-700); font-weight: 600; margin: 0 0 8px;">
        Alhamdulillah! Nothing was skipped on ${formatReadableDate(dayRecord.date)}.
      </p>
    `;
  } else {
    const items = allMissed.map((item) => `<li>${item}</li>`).join("");
    missedHTML = `
      <p style="margin: 0 0 4px; font-weight: 600;">
        Here is what you skipped on ${formatReadableDate(dayRecord.date)} (${allMissed.length} item${allMissed.length > 1 ? "s" : ""}):
      </p>
      <ul class="missed-list">${items}</ul>
    `;
  }

  return `
    ${missedHTML}
    <div class="quran-quote-box">
      <p class="quran-arabic-verse" dir="rtl">${quote.arabic}</p>
      <p class="quran-translation">"${quote.translation}"</p>
      <span class="quran-ref">— ${quote.surah}</span>
    </div>
    <p class="tushar-encouragement">${quote.tusharNote}</p>
  `;
}

function renderEndOfDaySummary(dayRecord) {
  if (!dayRecord.dayEnded) {
    el.btnDoneForDay.textContent = "Done for the Day ✓";
    el.btnDoneForDay.className = "btn btn-primary btn-sm";
    el.eodInlineSummary.innerHTML = `
      <div class="eod-locked-box">
        <p>Finish ticking your prayers, Morning Quran, and custom notes above. When you're ready to wrap up the day, press <strong>Done for the Day ✓</strong> to see what was skipped and receive tonight's motivational Quran verse.</p>
      </div>
    `;
    return;
  }

  el.btnDoneForDay.textContent = "View Nightly Summary";
  el.btnDoneForDay.className = "btn btn-secondary btn-sm";
  el.eodInlineSummary.innerHTML = buildEndOfDayHTML(dayRecord);
}

function handleDoneForDay() {
  const dayRecord = getOrCreateDay(appState, selectedDateKey);
  if (!dayRecord.dayEnded) {
    dayRecord.dayEnded = true;
    dayRecord.dayEndedAt = new Date().toISOString();
    if (typeof dayRecord.verseIndex !== "number") {
      dayRecord.verseIndex = pickUniqueVerseIndex(dayRecord.date);
    }
    saveState(appState);
    renderSelectedDay();
    renderMonthlyRating();
  }
  openEndOfDayModal();
}

function openEndOfDayModal() {
  const dayRecord = getOrCreateDay(appState, selectedDateKey);
  el.eodModalBody.innerHTML = buildEndOfDayHTML(dayRecord);
  el.eodModal.hidden = false;
}

function renderCalendar() {
  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();
  el.calendarMonthLabel.textContent = calendarCursor.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric"
  });

  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  el.calendarGrid.innerHTML = "";
  for (let i = 0; i < firstDayOfWeek; i++) {
    const blank = document.createElement("div");
    blank.className = "cal-day is-empty";
    el.calendarGrid.appendChild(blank);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-day";
    if (dateKey === todayKey) btn.classList.add("is-today");
    if (dateKey === selectedDateKey) btn.classList.add("is-selected");

    const num = document.createElement("span");
    num.textContent = String(d);
    btn.appendChild(num);

    const rec = appState.days[dateKey];
    if (rec) {
      const dots = document.createElement("div");
      dots.className = "cal-dots";

      const pDone = PRAYERS.filter((p) => rec.prayers?.[p.id]?.done).length;
      const qDone = rec.quran?.done ? 1 : 0;
      const total = pDone + qDone;

      if (total === 6) {
        const dot = document.createElement("span");
        dot.className = "dot dot-full";
        dots.appendChild(dot);
      } else if (total > 0) {
        const dot = document.createElement("span");
        dot.className = "dot dot-partial";
        dots.appendChild(dot);
      } else if (dateKey < todayKey) {
        const dot = document.createElement("span");
        dot.className = "dot dot-missed";
        dots.appendChild(dot);
      }

      if (rec.customNotes && rec.customNotes.length > 0) {
        const nDot = document.createElement("span");
        nDot.className = "dot dot-note";
        dots.appendChild(nDot);
      }

      if (dots.children.length > 0) {
        btn.appendChild(dots);
      }
    }

    btn.addEventListener("click", () => {
      selectedDateKey = dateKey;
      loadTimingsForSelectedDay();
      renderCalendar();
    });

    el.calendarGrid.appendChild(btn);
  }
}

function renderStats() {
  let totalPrayers = 0;
  let totalQuran = 0;
  let totalNotes = 0;

  Object.values(appState.days).forEach((day) => {
    PRAYERS.forEach((p) => {
      if (day.prayers?.[p.id]?.done) totalPrayers += 1;
    });
    if (day.quran?.done) totalQuran += 1;
    (day.customNotes || []).forEach((n) => {
      if (n.done) totalNotes += 1;
    });
  });

  // Calculate active streak ending today or yesterday
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 365; i++) {
    const key = formatDateKey(cursor);
    const rec = appState.days[key];
    const hasActivity =
      rec &&
      (PRAYERS.some((p) => rec.prayers?.[p.id]?.done) || rec.quran?.done);
    if (hasActivity) {
      streak += 1;
    } else if (i > 0) {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }

  el.statTotalPrayers.textContent = String(totalPrayers);
  el.statTotalQuran.textContent = String(totalQuran);
  el.statTotalNotes.textContent = String(totalNotes);
  el.statStreak.textContent = `${streak}d`;
}

function renderMonthlyRating() {
  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
  const monthName = calendarCursor.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric"
  });

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const now = new Date();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;
  const isPastMonth = year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth());
  const isLastDayOfCurrentMonth = isCurrentMonth && now.getDate() === daysInMonth;
  const isMonthEnded = isPastMonth || isLastDayOfCurrentMonth;

  const monthRecords = Object.values(appState.days).filter((d) =>
    d.date?.startsWith(monthPrefix)
  );

  // Count prayers, Quran, and custom notes across all recorded days in this month
  let prayersDone = 0;
  let quranDone = 0;
  let notesTotal = 0;
  let notesDone = 0;
  let activeDays = 0;

  monthRecords.forEach((rec) => {
    const pCount = PRAYERS.filter((p) => rec.prayers?.[p.id]?.done).length;
    const qCount = rec.quran?.done ? 1 : 0;
    const nTotal = (rec.customNotes || []).length;
    const nDone = (rec.customNotes || []).filter((n) => n.done).length;

    if (pCount > 0 || qCount > 0 || nTotal > 0 || rec.dayEnded) {
      activeDays += 1;
    }
    prayersDone += pCount;
    quranDone += qCount;
    notesTotal += nTotal;
    notesDone += nDone;
  });

  const trackedDays = Math.max(activeDays, 1);
  const maxDeenTasks = trackedDays * 6 + notesTotal;
  const totalCompleted = prayersDone + quranDone + notesDone;
  const pct = activeDays === 0 ? 0 : Math.round((totalCompleted / maxDeenTasks) * 100);

  let stars = 1;
  let tier = "Fresh Start";
  let tusharMsg = `Keep building your daily rhythm this month, Sufiya ji. Every single prayer counts! — Tushar`;

  if (activeDays === 0) {
    stars = 0;
    tier = "No Readings Yet";
    tusharMsg = `Start ticking your daily prayers and Morning Quran in ${monthName} to build your monthly rating.`;
  } else if (pct >= 90) {
    stars = 5;
    tier = "Exemplary ★";
    tusharMsg = `MashaAllah, Sufiya ji! ${pct}% consistency in ${monthName} — your dedication is truly inspiring. — Tushar`;
  } else if (pct >= 75) {
    stars = 4;
    tier = "Beautiful Effort";
    tusharMsg = `Amazing work in ${monthName} (${pct}%)! Just a tiny push and you'll hit 90%+ next month. — Tushar`;
  } else if (pct >= 50) {
    stars = 3;
    tier = "Growing Stronger";
    tusharMsg = `You're halfway and climbing (${pct}%)! Keep striving a little harder each day — I'm proud of you. — Tushar`;
  } else if (pct >= 25) {
    stars = 2;
    tier = "Keep Striving";
    tusharMsg = `Every step forward matters (${pct}%). Let's aim for more prayers and Quran mornings next month! — Tushar`;
  } else {
    stars = 1;
    tier = "Fresh Start";
    tusharMsg = `Don't be discouraged (${pct}%). Next month is a clean slate to rise stronger, Sufiya ji. — Tushar`;
  }

  el.monthlyRatingEyebrow.textContent = isMonthEnded
    ? "Final Monthly Rating"
    : "Month-to-Date (Finalizes at Month End)";
  el.monthlyRatingTitle.textContent = monthName;
  el.monthlyRatingBadge.textContent = tier;
  el.monthlyStars.textContent =
    stars === 0 ? "☆☆☆☆☆" : "★".repeat(stars) + "☆".repeat(5 - stars);
  el.monthlyScoreLine.textContent =
    activeDays === 0
      ? `No days logged yet in ${monthName}`
      : `Overall Score: ${pct}% (${stars}/5 Stars across ${activeDays} logged day${activeDays > 1 ? "s" : ""})`;

  el.monthlyBreakdown.innerHTML = `
    <div class="monthly-mini-stat">
      <strong>${prayersDone}/${trackedDays * 5}</strong>
      <span>Prayers</span>
    </div>
    <div class="monthly-mini-stat">
      <strong>${quranDone}/${trackedDays}</strong>
      <span>Quran Days</span>
    </div>
    <div class="monthly-mini-stat">
      <strong>${notesDone}/${notesTotal}</strong>
      <span>Notes Done</span>
    </div>
  `;
  el.monthlyTusharNote.textContent = tusharMsg;
}

// Browser Notifications
function updateNotificationUI() {
  if (!("Notification" in window)) {
    el.notifBtnLabel.textContent = "Notifications Unsupported";
    el.notifDot.className = "notif-dot blocked";
    el.notifBanner.hidden = true;
    return;
  }

  const perm = Notification.permission;
  if (perm === "granted") {
    el.notifBtnLabel.textContent = "Reminders On";
    el.notifDot.className = "notif-dot active";
    el.notifBanner.hidden = true;
  } else if (perm === "denied") {
    el.notifBtnLabel.textContent = "Notifications Blocked";
    el.notifDot.className = "notif-dot blocked";
    el.notifBanner.hidden = true;
  } else {
    el.notifBtnLabel.textContent = "Enable Reminders";
    el.notifDot.className = "notif-dot";
    el.notifBanner.hidden = sessionStorage.getItem("noor_banner_dismissed") === "1";
  }
}

async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    alert("This browser does not support desktop notifications.");
    return;
  }
  const result = await Notification.requestPermission();
  updateNotificationUI();
  if (result === "granted") {
    sendBrowserNotification(
      "Noor Reminders Enabled",
      "You'll receive gentle reminders for Salah, Morning Quran, your custom notes, and an evening check-in from Tushar."
    );
  }
}

function sendBrowserNotification(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body });
  } catch (err) {
    console.warn("Notification error:", err);
  }
}

function clearTemporaryNotesForDay(dateKey) {
  const rec = getOrCreateDay(appState, dateKey);
  if (rec.customNotes && rec.customNotes.length > 0) {
    rec.customNotes = [];
    saveState(appState);
  }
}

function advanceToNextFreshDay() {
  clearTemporaryNotesForDay(selectedDateKey);
  const [y, m, d] = selectedDateKey.split("-").map(Number);
  const next = new Date(y, m - 1, d + 1);
  selectedDateKey = formatDateKey(next);
  calendarCursor = new Date(next.getFullYear(), next.getMonth(), 1);
  el.eodModal.hidden = true;
  loadTimingsForSelectedDay();
  renderCalendar();
  refreshAllSummaries();
}

function checkScheduledNotifications() {
  const now = new Date();
  const currentKey = formatDateKey(now);

  // Automatic midnight / new-day rollover: clear temporary notes and start the new day fresh
  if (currentKey !== todayKey) {
    clearTemporaryNotesForDay(todayKey);
    todayKey = currentKey;
    selectedDateKey = currentKey;
    calendarCursor = new Date(now.getFullYear(), now.getMonth(), 1);
    loadTimingsForSelectedDay();
    renderCalendar();
    refreshAllSummaries();
  }

  const currentMins = now.getHours() * 60 + now.getMinutes();
  const dayRecord = getOrCreateDay(appState, currentKey);

  if (!appState.notifiedLog[currentKey]) {
    appState.notifiedLog[currentKey] = {};
  }
  const log = appState.notifiedLog[currentKey];

  // 1. Morning Quran reminder
  const quranMins = timeToMinutes(appState.settings.quranTime);
  if (!dayRecord.quran?.done && currentMins >= quranMins && currentMins <= quranMins + 15 && !log.quran) {
    log.quran = true;
    saveState(appState);
    sendBrowserNotification(
      "Good Morning — Holy Quran Time",
      "Take a few peaceful minutes to read the Holy Quran this morning and check it off. — Tushar"
    );
  }

  // 2. Prayer time reminders
  const timings = dayRecord.timingsCache?.timings || {};
  PRAYERS.forEach((p) => {
    const pTime = timings[p.id];
    if (!pTime) return;
    const pMins = timeToMinutes(pTime);
    if (!dayRecord.prayers[p.id]?.done && currentMins >= pMins && currentMins <= pMins + 15 && !log[`prayer_${p.id}`]) {
      log[`prayer_${p.id}`] = true;
      saveState(appState);
      sendBrowserNotification(
        `Time for ${p.name} Prayer (${format12Hour(pTime)})`,
        `Gentle reminder from Tushar: please offer your ${p.name} Salah and mark it done.`
      );
    }
  });

  // 3. Custom notes reminders
  (dayRecord.customNotes || []).forEach((note) => {
    const nMins = timeToMinutes(note.time);
    if (!note.done && currentMins >= nMins && currentMins <= nMins + 15 && !log[`note_${note.id}`]) {
      log[`note_${note.id}`] = true;
      saveState(appState);
      sendBrowserNotification(
        `Reminder: ${note.text}`,
        `Scheduled for ${format12Hour(note.time)} (${note.category}). Open Noor to tick it off!`
      );
    }
  });

  // 4. End-of-Day summary reminder
  const eodMins = timeToMinutes(appState.settings.eodTime);
  if (currentMins >= eodMins && !log.eodSummary) {
    const { allMissed } = getMissingItems(dayRecord);
    log.eodSummary = true;
    saveState(appState);

    if (allMissed.length > 0) {
      sendBrowserNotification(
        "End-of-Day Reminder from Tushar",
        `You missed: ${allMissed.join(", ")}. Open Noor for a Quranic reminder for tomorrow.`
      );
      if (selectedDateKey === currentKey) {
        openEndOfDayModal();
      }
    } else {
      sendBrowserNotification(
        "MashaAllah — Everything Completed!",
        "You completed all your prayers, Quran reading, and notes today!"
      );
    }
  }
}

// Event Listeners
el.chkQuran.addEventListener("change", () => {
  const rec = getOrCreateDay(appState, selectedDateKey);
  rec.quran.done = el.chkQuran.checked;
  rec.quran.completedAt = el.chkQuran.checked ? new Date().toISOString() : null;
  saveState(appState);
  renderSelectedDay();
  renderCalendar();
  refreshAllSummaries();
});

el.btnSaveQuranNote.addEventListener("click", () => {
  const rec = getOrCreateDay(appState, selectedDateKey);
  rec.quran.note = el.quranNoteInput.value.trim();
  saveState(appState);
  el.btnSaveQuranNote.textContent = "Saved ✓";
  setTimeout(() => {
    el.btnSaveQuranNote.textContent = "Save Note";
  }, 1500);
});

el.addNoteForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = el.customNoteText.value.trim();
  if (!text) return;

  const rec = getOrCreateDay(appState, selectedDateKey);
  rec.customNotes.push({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    text,
    time: el.customNoteTime.value || "10:00",
    category: el.customNoteCategory.value || "Personal",
    createdAt: new Date().toISOString(),
    done: false,
    completedAt: null
  });
  saveState(appState);
  el.customNoteText.value = "";
  renderSelectedDay();
  renderCalendar();
  refreshAllSummaries();
});

el.btnRefreshTimings.addEventListener("click", () => loadTimingsForSelectedDay(true));

el.btnPrevMonth.addEventListener("click", () => {
  calendarCursor.setMonth(calendarCursor.getMonth() - 1);
  renderCalendar();
  renderMonthlyRating();
});

el.btnNextMonth.addEventListener("click", () => {
  calendarCursor.setMonth(calendarCursor.getMonth() + 1);
  renderCalendar();
  renderMonthlyRating();
});

el.btnJumpToday.addEventListener("click", () => {
  const now = new Date();
  todayKey = formatDateKey(now);
  selectedDateKey = todayKey;
  calendarCursor = new Date(now.getFullYear(), now.getMonth(), 1);
  loadTimingsForSelectedDay();
  renderCalendar();
  renderMonthlyRating();
});

el.notifBtn.addEventListener("click", requestNotificationPermission);
el.btnBannerAllow.addEventListener("click", requestNotificationPermission);
el.btnBannerDismiss.addEventListener("click", () => {
  sessionStorage.setItem("noor_banner_dismissed", "1");
  el.notifBanner.hidden = true;
});

el.btnDoneForDay.addEventListener("click", handleDoneForDay);
el.btnCloseEod.addEventListener("click", () => {
  clearTemporaryNotesForDay(selectedDateKey);
  el.eodModal.hidden = true;
  renderSelectedDay();
  renderCalendar();
  refreshAllSummaries();
});
el.btnEodAck.addEventListener("click", () => {
  clearTemporaryNotesForDay(selectedDateKey);
  el.eodModal.hidden = true;
  renderSelectedDay();
  renderCalendar();
  refreshAllSummaries();
});
el.btnStartNextDay.addEventListener("click", advanceToNextFreshDay);

el.btnOpenSettings.addEventListener("click", () => {
  el.setName.value = appState.settings.name || "";
  el.setCity.value = appState.settings.city || "Mumbai";
  el.setCountry.value = appState.settings.country || "India";
  el.setMethod.value = appState.settings.method || "1";
  el.setSchool.value = appState.settings.school || "1";
  el.setQuranTime.value = appState.settings.quranTime || "06:30";
  el.setEodTime.value = appState.settings.eodTime || "21:30";
  el.settingsModal.hidden = false;
});

el.btnCloseSettings.addEventListener("click", () => {
  el.settingsModal.hidden = true;
});

el.settingsForm.addEventListener("submit", (e) => {
  e.preventDefault();
  appState.settings = {
    name: el.setName.value.trim(),
    city: el.setCity.value.trim() || "Mumbai",
    country: el.setCountry.value.trim() || "India",
    method: el.setMethod.value,
    school: el.setSchool.value,
    quranTime: el.setQuranTime.value || "06:30",
    eodTime: el.setEodTime.value || "21:30"
  };
  saveState(appState);
  el.settingsModal.hidden = true;
  loadTimingsForSelectedDay(true);
});

el.btnTestNotif.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    alert("Browser notifications are not supported in this browser.");
    return;
  }
  if (Notification.permission !== "granted") {
    await requestNotificationPermission();
    return;
  }
  const dayRecord = getOrCreateDay(appState, selectedDateKey);
  const { allMissed } = getMissingItems(dayRecord);
  const msg =
    allMissed.length > 0
      ? `Reminder from Tushar: You still have ${allMissed.join(", ")} left today.`
      : "MashaAllah! All prayers and Quran reading are completed for today!";
  sendBrowserNotification("Noor — Test Reminder", msg);
});

el.btnExportHistory.addEventListener("click", () => {
  const json = exportAllDataJSON(appState);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `noor-permanent-history-${todayKey}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

// Close modals on backdrop click
[el.eodModal, el.settingsModal].forEach((modal) => {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.hidden = true;
  });
});

// Also update monthly rating whenever checkboxes change
const originalRenderStats = renderStats;
function refreshAllSummaries() {
  originalRenderStats();
  renderMonthlyRating();
}

// Intro Splash (2 seconds with Mecca & Madina background)
const introSplash = document.getElementById("intro-splash");
if (introSplash) {
  setTimeout(() => {
    introSplash.classList.add("is-hidden");
  }, 2000);
}

// Init
updateNotificationUI();
renderCalendar();
refreshAllSummaries();
loadTimingsForSelectedDay();
checkScheduledNotifications();
setInterval(checkScheduledNotifications, 20000);
