export function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return toLocalDateKey(dt);
}

export function formatReadableDate(dateKey: string): string {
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

/**
 * Extracts a YYYY-MM-DD date from free-form game share text.
 * Supports ISO (2026-12-08), US slash (12/08/2026), "December 8 2026",
 * "8 December, 2026", and "December 8" (inferring year from referenceDate).
 */
export function extractDateFromText(
  text: string,
  referenceDate: Date = new Date()
): string | null {
  // 1. ISO date: 2026-12-08
  const isoMatch = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // 2. MM/DD/YYYY (e.g. Routle: 12/08/2026)
  const slashMatch = text.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    // Assume US MM/DD/YYYY unless first > 12
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  // 3. "8 December, 2026" or "8 Dec 2026" (e.g. Minute Cryptic)
  const dmyMatch = text.match(
    /\b(\d{1,2})\s+([A-Za-z]+),?\s+(20\d{2})\b/
  );
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = MONTHS[dmyMatch[2].toLowerCase()];
    const year = Number(dmyMatch[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  // 4. "December 8, 2026" or "December 8 2026" (e.g. DailyOrbs)
  const mdyYearMatch = text.match(
    /\b([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/
  );
  if (mdyYearMatch) {
    const month = MONTHS[mdyYearMatch[1].toLowerCase()];
    const day = Number(mdyYearMatch[2]);
    const year = Number(mdyYearMatch[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  // 5. "December 8" (no year, e.g. MapTap, Seedle)
  const mdyMatch = text.match(
    /\b([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?\b/
  );
  if (mdyMatch) {
    const month = MONTHS[mdyMatch[1].toLowerCase()];
    const day = Number(mdyMatch[2]);
    if (month && day >= 1 && day <= 31) {
      let year = referenceDate.getFullYear();
      const candidate = new Date(year, month - 1, day);
      // If candidate is more than 30 days in the future, it's probably last year
      const diffDays =
        (candidate.getTime() - referenceDate.getTime()) / (1000 * 60 * 60 * 24);
      if (diffDays > 30) {
        year -= 1;
      }
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  // 6. Compact YYMMDD URL slug (e.g. https://seedle.io/261204)
  const yymmddMatch = text.match(/\/(2[0-9])(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\b|[/?#])/);
  if (yymmddMatch) {
    return `20${yymmddMatch[1]}-${yymmddMatch[2]}-${yymmddMatch[3]}`;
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
