import { addDays, endOfMonth, format, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { es } from "date-fns/locale";
import { nameKey } from "@/components/clients/budget-clients";
import { money } from "@/components/budgets/budget-text";
import type { Budget, BudgetStatus, Currency, Profile, WorkBlock, WorkColor, WorkRate, WorkTotal } from "@/lib/types";

// Horas de trabajo: colores, fechas y cuentas del calendario. Las horas van en minutos desde las 0 h.

/** Colores para los presupuestos, en el orden en que se reparten. El texto de encima se lee bien en todos */
export const WORK_COLORS: Record<string, { label: string; bg: string; fg: string }> = {
  azul: { label: "Azul", bg: "#2563eb", fg: "#ffffff" },
  naranja: { label: "Naranja", bg: "#c2410c", fg: "#ffffff" },
  verde: { label: "Verde", bg: "#15803d", fg: "#ffffff" },
  violeta: { label: "Violeta", bg: "#7c3aed", fg: "#ffffff" },
  amarillo: { label: "Amarillo", bg: "#facc15", fg: "#1c1917" },
  rosa: { label: "Rosa", bg: "#db2777", fg: "#ffffff" },
  turquesa: { label: "Turquesa", bg: "#0f766e", fg: "#ffffff" },
  celeste: { label: "Celeste", bg: "#38bdf8", fg: "#1c1917" },
  rojo: { label: "Rojo", bg: "#b91c1c", fg: "#ffffff" },
  lima: { label: "Lima", bg: "#a3e635", fg: "#1c1917" },
  marron: { label: "Marrón", bg: "#92400e", fg: "#ffffff" },
  lila: { label: "Lila", bg: "#d8b4fe", fg: "#1c1917" },
};
/** Otras tareas, sin presupuesto */
export const NO_BUDGET_COLOR = { label: "Gris", bg: "#64748b", fg: "#ffffff" };

export type PaintColor = typeof NO_BUDGET_COLOR;

/** El color menos usado hasta ahora: así los presupuestos se distinguen entre sí */
export function nextColor(used: WorkColor[]): string {
  const count = (key: string) => used.filter((c) => c.color === key).length;
  return Object.keys(WORK_COLORS).reduce((best, key) => (count(key) < count(best) ? key : best));
}

export function colorOf(budgetId: string | null, colors: WorkColor[]): PaintColor {
  if (!budgetId) return NO_BUDGET_COLOR;
  return WORK_COLORS[colors.find((c) => c.budget_id === budgetId)?.color ?? nextColor(colors)] ?? NO_BUDGET_COLOR;
}

/** "2094 · Familia Ejemplo": queda guardado con las horas, por si después se elimina el presupuesto */
export const budgetName = (b: Budget) => `${b.number || "Sin número"} · ${b.client_name || b.service || "Sin cliente"}`.slice(0, 200);

export const blockName = (b: Pick<WorkBlock, "budget_id" | "title">, budgets: Map<string, Budget>) => {
  const budget = b.budget_id ? budgets.get(b.budget_id) : undefined;
  return budget ? budgetName(budget) : b.title || "Otra tarea";
};

// ---- Fechas (AAAA-MM-DD, en hora local) ----

const iso = (d: Date) => format(d, "yyyy-MM-dd");
export const shiftDays = (day: string, n: number) => iso(addDays(parseISO(day), n));
export const shiftMonths = (day: string, n: number) => {
  const d = parseISO(day);
  return iso(new Date(d.getFullYear(), d.getMonth() + n, 1));
};

/** Los siete días de la semana, de lunes a domingo */
export function weekDays(day: string): string[] {
  const monday = startOfWeek(parseISO(day), { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, i) => iso(addDays(monday, i)));
}

/** Los días que se ven en un mes, en semanas completas */
export function monthDays(day: string): string[] {
  const last = iso(endOfMonth(parseISO(day)));
  const days: string[] = [];
  for (let week = weekDays(iso(startOfMonth(parseISO(day)))); week[0] <= last; week = weekDays(shiftDays(week[0], 7))) days.push(...week);
  return days;
}

export const dayText = (day: string, pattern: string) => format(parseISO(day), pattern, { locale: es });

/** "21 al 27 de diciembre de 2026", o con los dos meses si la semana los toca */
export function weekText(days: string[]): string {
  const [from, to] = [days[0], days[6]];
  if (from.slice(0, 7) === to.slice(0, 7)) return `${dayText(from, "d")} al ${dayText(to, "d 'de' MMMM 'de' yyyy")}`;
  return `${dayText(from, from.slice(0, 4) === to.slice(0, 4) ? "d MMM" : "d MMM yyyy")} al ${dayText(to, "d MMM yyyy")}`;
}

// ---- Horas y costos ----

/** 570 → "9:30" */
export const timeText = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;

/** 150 → "2 h 30 min" */
export function hoursText(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ") || "0 h";
}

export const blockMinutes = (b: Pick<WorkBlock, "start_min" | "end_min">) => b.end_min - b.start_min;
/** Con centavos, igual que la vista work_totals */
export const costOf = (minutes: number, hourly: number | null) => (hourly === null ? null : Math.round((minutes * hourly * 100) / 60) / 100);

/** Un conteo: horas, costo por moneda (sin mezclar) y horas que no tienen costo puesto */
export interface Count {
  minutes: number;
  cost: Record<Currency, number>;
  withoutCost: number;
}
export const emptyCount = (): Count => ({ minutes: 0, cost: { UYU: 0, USD: 0 }, withoutCost: 0 });

export function countBlocks(blocks: WorkBlock[]): Count {
  const c = emptyCount();
  for (const b of blocks) {
    const minutes = blockMinutes(b);
    c.minutes += minutes;
    c.cost[b.currency] += costOf(minutes, b.hourly_cost) ?? 0;
    if (b.hourly_cost === null) c.withoutCost += minutes;
  }
  return c;
}

export function countTotals(totals: WorkTotal[]): Count {
  const c = emptyCount();
  for (const t of totals) {
    c.minutes += t.minutes;
    c.cost[t.currency] += t.cost;
    c.withoutCost += t.minutes_without_cost;
  }
  return c;
}

/** "$ 8.500 + US$ 120" ("—" si no hay ningún costo) */
export const costText = (c: Count) =>
  (["UYU", "USD"] as const).filter((cur) => c.cost[cur] > 0).map((cur) => money(Math.round(c.cost[cur] * 100) / 100, cur)).join(" + ") || "—";

export const rateText = (r: Pick<WorkRate, "hourly_cost" | "currency"> | undefined) =>
  r && r.hourly_cost !== null ? `${money(r.hourly_cost, r.currency)} la hora` : null;

/** Las horas de un período agrupadas por presupuesto (y las otras tareas, por su nombre), de más a menos horas */
export function groupBlocks(blocks: WorkBlock[]) {
  const groups = new Map<string, WorkBlock[]>();
  for (const b of blocks) {
    const key = b.budget_id ?? `otra:${nameKey(b.title)}`;
    groups.set(key, [...(groups.get(key) ?? []), b]);
  }
  return [...groups].map(([key, list]) => ({ key, budgetId: list[0].budget_id, first: list[0], count: countBlocks(list) }))
    .sort((a, b) => b.count.minutes - a.count.minutes);
}

/** El hueco libre alrededor de un horario: desde dónde y hasta dónde se puede marcar sin pisar otras horas */
export function freeGap(dayBlocks: WorkBlock[], at: number): { from: number; to: number } | null {
  if (dayBlocks.some((b) => b.start_min <= at && b.end_min > at)) return null;
  return {
    from: Math.max(0, ...dayBlocks.filter((b) => b.end_min <= at).map((b) => b.end_min)),
    to: Math.min(1440, ...dayBlocks.filter((b) => b.start_min > at).map((b) => b.start_min)),
  };
}

// ---- Personas y presupuestos para elegir ----

/** Las personas de la plantilla y, si hay, las que ya tienen horas o costo; sin ninguna, quien está usando el sistema */
export function workPeople(responsibles: string[], rates: WorkRate[], totals: WorkTotal[], profile: Profile | null): string[] {
  const names = [...new Set([...responsibles, ...rates.map((r) => r.person), ...totals.map((t) => t.person)].map((n) => n.trim()).filter(Boolean))];
  return names.length ? names : profile ? [profile.full_name || profile.email] : [];
}

/** Con quién arranca el calendario: la última que se eligió en esta computadora, quien entró, o la primera */
export function defaultPerson(people: string[], saved: string | null, profile: Profile | null): string {
  if (saved && people.includes(saved)) return saved;
  const me = nameKey(profile?.full_name ?? "");
  return people.find((p) => me && (me.startsWith(nameKey(p)) || nameKey(p).startsWith(me)))
    ?? people.find((p) => me && nameKey(p).split(" ")[0] === me.split(" ")[0])
    ?? people[0] ?? "";
}

const FIRST: BudgetStatus[] = ["en_ejecucion", "aceptado", "enviado", "pendiente", "finalizado", "rechazado"];
/** Para elegir en qué se trabaja: primero los que están en marcha y, entre ellos, los de número más alto */
export const byWorkOrder = (budgets: Budget[]) => [...budgets].sort((a, b) =>
  FIRST.indexOf(a.status) - FIRST.indexOf(b.status) || b.number.localeCompare(a.number, "es", { numeric: true }));
