export function sanitizeTimezone(raw?: string | null): string {
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  if (!candidate) return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

export interface WallClockParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  date: string;
  time: string;
  weekday: string;
}

export function getWallClockParts(d: Date, timeZone: string): WallClockParts {
  const tz = sanitizeTimezone(timeZone);
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(d)) {
    parts[p.type] = p.value;
  }
  const hourNum = Number(parts.hour) % 24;
  const hh = String(hourNum).padStart(2, '0');
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: hourNum,
    minute: Number(parts.minute),
    second: Number(parts.second),
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${hh}:${parts.minute}:${parts.second}`,
    weekday: parts.weekday,
  };
}

export function getTimezoneOffsetMinutes(
  instantMs: number,
  timeZone: string
): number {
  const wall = getWallClockParts(new Date(instantMs), timeZone);
  const wallAsUtcMs = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second
  );
  return Math.round(
    (wallAsUtcMs - Math.floor(instantMs / 1000) * 1000) / 60000
  );
}

export function formatOffsetLabel(offsetMins: number): string {
  const sign = offsetMins >= 0 ? '+' : '-';
  const absMins = Math.abs(offsetMins);
  return `UTC${sign}${String(Math.floor(absMins / 60)).padStart(
    2,
    '0'
  )}:${String(absMins % 60).padStart(2, '0')}`;
}

export function wallTimeInZoneToUtcDate(params: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second?: number;
  timeZone: string;
}): Date {
  const tz = sanitizeTimezone(params.timeZone);
  const wallMs = Date.UTC(
    params.year,
    params.month - 1,
    params.day,
    params.hour,
    params.minute,
    params.second || 0
  );
  const offsetBefore = getTimezoneOffsetMinutes(wallMs - 86_400_000, tz);
  const offsetAfter = getTimezoneOffsetMinutes(wallMs + 86_400_000, tz);
  const firstCandidate = wallMs - offsetBefore * 60_000;
  if (offsetBefore === offsetAfter) {
    return new Date(firstCandidate);
  }
  const secondCandidate = wallMs - offsetAfter * 60_000;
  const firstValid = getTimezoneOffsetMinutes(firstCandidate, tz) === offsetBefore;
  return new Date(firstValid ? firstCandidate : secondCandidate);
}

export function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number
): { year: number; month: number; day: number; date: string } {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const dd = d.getUTCDate();
  return {
    year: y,
    month: m,
    day: dd,
    date: `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`,
  };
}

