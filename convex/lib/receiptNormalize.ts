const MONTH_MAP: Record<string, number> = {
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

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function expandTwoDigitYear(yy: number): number {
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Normalizes various Indian / ISO receipt date strings (e.g. "19/12/26", "19-12-2026",
 * "2026-12-19", "19 Dec 2026") to canonical "YYYY-MM-DD" and short display "DD/MM/YY".
 */
export function normalizeDate(raw: string): {
  iso: string;
  display: string;
} {
  const input = raw.trim();
  if (!input) {
    throw new Error("Date is required.");
  }

  // YYYY-MM-DD or YYYY/MM/DD
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(input);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (!isValidYmd(year, month, day)) {
      throw new Error(`Invalid date: ${raw}`);
    }
    return {
      iso: `${year}-${pad2(month)}-${pad2(day)}`,
      display: `${pad2(day)}/${pad2(month)}/${String(year).slice(-2)}`,
    };
  }

  // DD/MM/YYYY or DD/MM/YY or DD-MM-YYYY or DD-MM-YY (Indian standard)
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(input);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const rawYear = Number(m[3]);
    const year = m[3].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
    if (!isValidYmd(year, month, day)) {
      throw new Error(`Invalid date: ${raw}`);
    }
    return {
      iso: `${year}-${pad2(month)}-${pad2(day)}`,
      display: `${pad2(day)}/${pad2(month)}/${String(year).slice(-2)}`,
    };
  }

  // "19 Dec 2026" or "19 Dec, 26"
  m = /^(\d{1,2})\s+([a-zA-Z]+)[,\s]+(\d{2,4})$/.exec(input);
  if (m) {
    const day = Number(m[1]);
    const month = MONTH_MAP[m[2].toLowerCase()];
    const rawYear = Number(m[3]);
    const year = m[3].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
    if (!month || !isValidYmd(year, month, day)) {
      throw new Error(`Invalid date: ${raw}`);
    }
    return {
      iso: `${year}-${pad2(month)}-${pad2(day)}`,
      display: `${pad2(day)}/${pad2(month)}/${String(year).slice(-2)}`,
    };
  }

  throw new Error(`Unrecognized date format "${raw}". Use DD/MM/YY or YYYY-MM-DD.`);
}

/**
 * Normalizes "07:00 PM", "7:00 pm", "19:00", "19:00:30" to canonical 24h "HH:mm"
 * and 12h display "hh:mm AM/PM".
 */
export function normalizeTime(raw: string): {
  hhmm: string;
  display: string;
} {
  const input = raw.trim().replace(/\s+/g, " ");
  if (!input) {
    throw new Error("Time is required.");
  }

  // 12-hour format with AM/PM
  let m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i.exec(input);
  if (m) {
    let hour = Number(m[1]);
    const minute = Number(m[2]);
    const meridiem = m[4].toUpperCase();
    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) {
      throw new Error(`Invalid time: ${raw}`);
    }
    if (meridiem === "AM") {
      if (hour === 12) hour = 0;
    } else {
      if (hour !== 12) hour += 12;
    }
    const hhmm = `${pad2(hour)}:${pad2(minute)}`;
    return { hhmm, display: formatTime12h(hour, minute) };
  }

  // 24-hour format
  m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(input);
  if (m) {
    const hour = Number(m[1]);
    const minute = Number(m[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      throw new Error(`Invalid time: ${raw}`);
    }
    const hhmm = `${pad2(hour)}:${pad2(minute)}`;
    return { hhmm, display: formatTime12h(hour, minute) };
  }

  throw new Error(`Unrecognized time format "${raw}". Use HH:mm or hh:mm AM/PM.`);
}

function formatTime12h(hour24: number, minute: number): string {
  const meridiem = hour24 >= 12 ? "PM" : "AM";
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${pad2(h12)}:${pad2(minute)} ${meridiem}`;
}

function formatTime12hWithSeconds(
  hour24: number,
  minute: number,
  second: number
): string {
  const meridiem = hour24 >= 12 ? "PM" : "AM";
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${pad2(h12)}:${pad2(minute)}:${pad2(second)} ${meridiem}`;
}

/**
 * Formats an epoch timestamp (ms) into deterministic IST (+05:30) date and precise time.
 */
export function formatIstFromEpochMs(epochMs: number): {
  iso: string;
  display: string;
  hhmmss: string;
  timeDisplay: string;
} {
  const ist = new Date(epochMs + 330 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const day = ist.getUTCDate();
  const hour = ist.getUTCHours();
  const minute = ist.getUTCMinutes();
  const second = ist.getUTCSeconds();

  return {
    iso: `${year}-${pad2(month)}-${pad2(day)}`,
    display: `${pad2(day)}/${pad2(month)}/${String(year).slice(-2)}`,
    hhmmss: `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`,
    timeDisplay: formatTime12hWithSeconds(hour, minute, second),
  };
}

export function parseAmount(raw: string | number): {
  value: number;
  formatted: string;
} {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) {
      throw new Error("Amount must be a valid non-negative number.");
    }
    return {
      value: raw,
      formatted: formatINR(raw),
    };
  }
  const cleaned = raw.replace(/[₹,\s]/g, "").replace(/rs\.?/gi, "").trim();
  const value = Number(cleaned);
  if (!cleaned || !Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid amount "${raw}".`);
  }
  return {
    value,
    formatted: formatINR(value),
  };
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Computes canonical epoch ms assuming IST (+05:30) wall clock so sorting is deterministic.
 */
export function toIstTimestampMs(isoDate: string, hhmm: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const utcMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  // Subtract 5h30m offset to align IST wall-clock to UTC epoch
  return utcMs - 330 * 60 * 1000;
}

export function buildSearchText(parts: Array<string | number | undefined>): string {
  return parts
    .filter((p) => p !== undefined && p !== null && String(p).trim() !== "")
    .map((p) => String(p).trim().toLowerCase())
    .join(" ");
}

export function normalizeUtr(raw: string | undefined): string | undefined {
  const cleaned = (raw ?? "")
    .trim()
    .replace(/^utr\s*[:\-]?\s*/i, "")
    .trim();
  return cleaned || undefined;
}

function normToken(value: string | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function computeReceiptDedupeKey(params: {
  receiptType: "collector" | "loan";
  customerName: string;
  amount: number;
  receiptDate: string;
  receiptTime: string;
  accountNo?: string;
  receiptNo?: string;
  loanNo?: string;
  utr?: string;
}): string {
  const base = [
    params.receiptType,
    normToken(params.customerName),
    params.amount.toFixed(2),
    params.receiptDate.trim(),
    params.receiptTime.trim(),
  ];

  if (params.receiptType === "collector") {
    base.push(normToken(params.accountNo), normToken(params.receiptNo));
  } else {
    base.push(normToken(params.loanNo), normToken(normalizeUtr(params.utr)));
  }

  return base.join("|");
}

