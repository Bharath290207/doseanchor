export function detectBrowserTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.length <= 64 ? tz : 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function getZoneParts(date: Date, timeZone: string): Record<string, number> {
  const safeTz = isValidTimezone(timeZone) ? timeZone : 'UTC';
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const out: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      out[p.type] = Number(p.value);
    }
  }
  if (out.hour === 24) out.hour = 0;
  return out;
}

export function getLocalDateString(date: Date, timeZone: string): string {
  const p = getZoneParts(date, timeZone);
  const y = String(p.year).padStart(4, '0');
  const m = String(p.month).padStart(2, '0');
  const d = String(p.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalClockTime(date: Date, timeZone: string): string {
  const p = getZoneParts(date, timeZone);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/**
 * Converts a local calendar date (YYYY-MM-DD) + clock time (HH:MM) in an IANA timezone
 * into an exact UTC ISO string using iterative offset refinement.
 */
export function localDateTimeToUtcIso(
  localDate: string,
  clockTime: string,
  timeZone: string
): string {
  const [y, m, d] = localDate.split('-').map(Number);
  const [hh, mm] = clockTime.split(':').map(Number);
  const targetAsUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0);

  let guessMs = targetAsUtcMs;
  for (let i = 0; i < 3; i++) {
    const p = getZoneParts(new Date(guessMs), timeZone);
    const actualAsUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second || 0, 0);
    const diff = targetAsUtcMs - actualAsUtcMs;
    guessMs += diff;
    if (Math.abs(diff) < 1000) break;
  }
  return new Date(guessMs).toISOString();
}

export function addDays(localDate: string, delta: number): string {
  const [y, m, d] = localDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Returns ISO weekday: 1 = Monday .. 7 = Sunday */
export function getIsoWeekday(localDate: string): number {
  const [y, m, d] = localDate.split('-').map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

export function formatClockTime12h(clockTime: string): string {
  const [hhRaw, mmRaw] = clockTime.split(':').map(Number);
  if (Number.isNaN(hhRaw) || Number.isNaN(mmRaw)) return clockTime;
  const suffix = hhRaw >= 12 ? 'PM' : 'AM';
  const hh = hhRaw % 12 === 0 ? 12 : hhRaw % 12;
  return `${String(hh).padStart(2, '0')}:${String(mmRaw).padStart(2, '0')} ${suffix}`;
}

export function formatUtcTimeInZone(utcIso: string, timeZone: string): string {
  if (!utcIso) return '';
  const dt = new Date(utcIso);
  if (Number.isNaN(dt.getTime())) return '';
  const safeTz = isValidTimezone(timeZone) ? timeZone : 'UTC';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}

export function formatDisplayDate(localDate: string, todayLocalDate: string): string {
  const [y, m, d] = localDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const label = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dt);
  if (localDate === todayLocalDate) return `Today · ${label}`;
  if (localDate === addDays(todayLocalDate, -1)) return `Yesterday · ${label}`;
  if (localDate === addDays(todayLocalDate, 1)) return `Tomorrow · ${label}`;
  return label;
}

export function formatDayChip(localDate: string): { weekday: string; day: string } {
  const [y, m, d] = localDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' }).format(dt);
  return { weekday, day: String(d) };
}

export function minutesBetweenUtc(nowMs: number, targetUtcIso: string): number {
  const target = Date.parse(targetUtcIso);
  if (Number.isNaN(target)) return 0;
  return (target - nowMs) / 60000;
}

export function formatTimezoneLabel(tz: string): string {
  return tz.replace(/_/g, ' ').replace(/\//g, ' / ');
}
