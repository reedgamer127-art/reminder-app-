// Fetches Islamic prayer timings from Aladhan API with offline fallback

export const FALLBACK_TIMINGS = {
  Fajr: "05:15",
  Sunrise: "06:35",
  Dhuhr: "12:30",
  Asr: "15:50",
  Maghrib: "18:15",
  Isha: "19:35"
};

export function getOfflineHijriDate(dateKey) {
  try {
    const [y, m, d] = dateKey.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat("en-u-ca-islamic", {
      day: "numeric",
      month: "long",
      year: "numeric"
    }).format(dt);
  } catch {
    return "Islamic Calendar";
  }
}

function toAladhanDate(dateKey) {
  const [y, m, d] = dateKey.split("-");
  return `${d}-${m}-${y}`;
}

function cleanTime(raw) {
  // Aladhan sometimes appends timezone like "05:18 (IST)"
  return String(raw || "").split(" ")[0].slice(0, 5);
}

export async function fetchPrayerTimings(dateKey, settings) {
  const aladhanDate = toAladhanDate(dateKey);
  const params = new URLSearchParams({
    city: settings.city || "Mumbai",
    country: settings.country || "India",
    method: settings.method || "1",
    school: settings.school || "1"
  });

  const url = `https://api.aladhan.com/v1/timingsByCity/${aladhanDate}?${params.toString()}`;

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.code !== 200 || !json.data) throw new Error("Invalid Aladhan payload");

    const t = json.data.timings;
    const h = json.data.date?.hijri;
    const hijriString = h
      ? `${h.day} ${h.month?.en || ""} ${h.year} AH`
      : null;

    return {
      source: "live",
      timings: {
        Fajr: cleanTime(t.Fajr),
        Dhuhr: cleanTime(t.Dhuhr),
        Asr: cleanTime(t.Asr),
        Maghrib: cleanTime(t.Maghrib),
        Isha: cleanTime(t.Isha)
      },
      hijriDate: hijriString
    };
  } catch (err) {
    console.warn("Using fallback prayer timings:", err);
    return {
      source: "fallback",
      timings: { ...FALLBACK_TIMINGS },
      hijriDate: null
    };
  }
}

export function format12Hour(hhmm) {
  if (!hhmm || !hhmm.includes(":")) return hhmm || "--:--";
  const [hStr, mStr] = hhmm.split(":");
  let h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return "--:--";
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
}

export function timeToMinutes(hhmm) {
  if (!hhmm || !hhmm.includes(":")) return 0;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
