const MONTHS_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

/**
 * Formatea centavos sin símbolo de moneda (ej: 19590 -> "195.90", 123456 -> "1,234.56").
 * Si `blankIfZero` es true y el valor es 0, devuelve "" (celda vacía).
 */
export function formatAmount(cents: number | null | undefined, blankIfZero = false): string {
  if (cents === null || cents === undefined) return "";
  if (blankIfZero && cents === 0) return "";
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${wholeFormatted}.${frac}`;
}

/**
 * Convierte "YYYY-MM-DD" a "DD/MM/AA" para mostrar a la usuaria.
 */
export function formatDateDisplay(isoDate: string | null | undefined): string {
  if (!isoDate) return "Sin cortes";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0].slice(-2)}`;
}

/**
 * Convierte "YYYY-MM" a "Diciembre 2026".
 */
export function formatMonthLabel(yearMonth: string): string {
  const parts = yearMonth.split("-");
  if (parts.length !== 2) return yearMonth;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return yearMonth;
  return `${MONTHS_ES[monthIdx]} ${year}`;
}

/**
 * Formatea un timestamp ISO corto en español para historial admin.
 */
export function formatDateTimeShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("es-EC", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const ACCOUNT_COLOR_PRESETS = [
  { name: "Azul Marino", hex: "#1D4ED8" },
  { name: "Verde Bosque", hex: "#15803D" },
  { name: "Morado Real", hex: "#7E22CE" },
  { name: "Terracota", hex: "#C2410C" },
  { name: "Turquesa Oscuro", hex: "#0F766E" },
  { name: "Vino", hex: "#9F1239" },
  { name: "Ámbar Oscuro", hex: "#B45309" },
  { name: "Pizarra", hex: "#334155" },
];
