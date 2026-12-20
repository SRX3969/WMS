const IST_OFFSET_MS = 330 * 60 * 1000;

function istParts(date: Date): { year: number; month: number; day: number } {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1,
    day: ist.getUTCDate(),
  };
}

export function formatTodayISO(): string {
  const { year, month, day } = istParts(new Date());
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function shiftDaysISO(days: number): string {
  const shifted = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const { year, month, day } = istParts(shifted);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function startOfMonthISO(): string {
  const { year, month } = istParts(new Date());
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

export function formatSectionHeading(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  const todayIso = formatTodayISO();
  const yesterdayIso = shiftDaysISO(-1);
  const formatted = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dateObj);

  if (isoDate === todayIso) return `Today — ${formatted}`;
  if (isoDate === yesterdayIso) return `Yesterday — ${formatted}`;
  return formatted;
}

export function formatCurrencyINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
