export function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function buildValidDateKey(
  year: number,
  month: number,
  day: number
): string | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 2000 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function isValidDateKey(dateKey: string): boolean {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  return (
    buildValidDateKey(Number(match[1]), Number(match[2]), Number(match[3])) !==
    null
  );
}

export function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return toLocalDateKey(dt);
}

export function formatReadableDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatShortDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const MONTH_NAME_ALT =
  "january|february|march|april|may|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec";

/**
 * Extracts a validated YYYY-MM-DD date from free-form game share text.
 * Supports ISO (2026-12-08), US slash (12/08/2026), "December 8 2026",
 * "8 December, 2026", "December 8" (with Dec<->Jan rollover), and /YYMMDD URL slugs.
 */
export function extractDateFromText(
  text: string,
  referenceDate: Date = new Date()
): string | null {
  // 1. ISO date: 2026-12-08
  for (const m of text.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) {
    const valid = buildValidDateKey(Number(m[1]), Number(m[2]), Number(m[3]));
    if (valid) return valid;
  }

  // 1b. Slash ISO URL date: 2026/12/08 (e.g. nytimes.com/crosswords/game/daily/2026/12/12)
  for (const m of text.matchAll(/\b(20\d{2})\/(\d{1,2})\/(\d{1,2})\b/g)) {
    const valid = buildValidDateKey(Number(m[1]), Number(m[2]), Number(m[3]));
    if (valid) return valid;
  }

  // 2. MM/DD/YYYY (or DD/MM/YYYY if first > 12)
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/g)) {
    const first = Number(m[1]);
    const second = Number(m[2]);
    const year = Number(m[3]);
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    const valid = buildValidDateKey(year, month, day);
    if (valid) return valid;
  }

  // 3. "8 December, 2026" or "8 Dec 2026"
  const dmyRe = new RegExp(
    `\\b(\\d{1,2})\\s+(${MONTH_NAME_ALT})\\.?,?\\s+(20\\d{2})\\b`,
    "gi"
  );
  for (const m of text.matchAll(dmyRe)) {
    const day = Number(m[1]);
    const month = MONTHS[m[2].toLowerCase()];
    const year = Number(m[3]);
    const valid = buildValidDateKey(year, month, day);
    if (valid) return valid;
  }

  // 4. "December 8, 2026" or "December 8 2026"
  const mdyYearRe = new RegExp(
    `\\b(${MONTH_NAME_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d{2})\\b`,
    "gi"
  );
  for (const m of text.matchAll(mdyYearRe)) {
    const month = MONTHS[m[1].toLowerCase()];
    const day = Number(m[2]);
    const year = Number(m[3]);
    const valid = buildValidDateKey(year, month, day);
    if (valid) return valid;
  }

  // 5. "December 8" (no year, e.g. MapTap, Seedle — explicit month names only)
  const mdyRe = new RegExp(
    `\\b(${MONTH_NAME_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`,
    "gi"
  );
  for (const m of text.matchAll(mdyRe)) {
    const month = MONTHS[m[1].toLowerCase()];
    const day = Number(m[2]);
    let year = referenceDate.getFullYear();
    const candidate = new Date(year, month - 1, day);
    const diffDays =
      (candidate.getTime() - referenceDate.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDays > 30) {
      year -= 1;
    } else if (diffDays < -330) {
      year += 1;
    }
    const valid = buildValidDateKey(year, month, day);
    if (valid) return valid;
  }

  // 6. Compact YYMMDD URL slug (e.g. https://seedle.io/261204)
  for (const m of text.matchAll(
    /\/(2[0-9])(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\b|[/?#])/g
  )) {
    const valid = buildValidDateKey(
      Number(`20${m[1]}`),
      Number(m[2]),
      Number(m[3])
    );
    if (valid) return valid;
  }

  return null;
}

export function getLastNDays(endDateKey: string, count: number): string[] {
  const days: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    days.push(addDays(endDateKey, -i));
  }
  return days;
}
