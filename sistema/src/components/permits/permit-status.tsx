import { differenceInCalendarDays, parseISO } from "date-fns";
import { nameKey } from "@/components/clients/budget-clients";
import type { Budget, Client, PermitFile, PermitOffice, PermitTask, Project } from "@/lib/types";

/** Un expediente sin terminar que lleva más de estos días sin moverse aparece como "quieto" */
export const QUIET_DAYS = 30;

/** Desde cuándo no se mueve: el último movimiento o, si no hay, la fecha de ingreso */
export const lastMove = (f: PermitFile) => f.moved_on ?? f.entered_on;

/** Días desde el último movimiento (null si no tiene fechas) */
export function daysStill(f: PermitFile, today = new Date()): number | null {
  const last = lastMove(f);
  return last ? differenceInCalendarDays(today, parseISO(last)) : null;
}

export function isQuiet(f: PermitFile, today = new Date()): boolean {
  const days = daysStill(f, today);
  return f.task !== "terminado" && days !== null && days > QUIET_DAYS;
}

export const daysLabel = (days: number) => (days <= 0 ? "hoy" : days === 1 ? "ayer" : `hace ${days} días`);

/**
 * El cliente del expediente, para tener su teléfono a mano: por el nombre (como los presupuestos)
 * o, si no coincide, por la obra del presupuesto del que salió
 */
export function clientOfPermit(f: Pick<PermitFile, "client_name" | "budget_id">, clients: Client[], budgets: Budget[], projects: Project[]): Client | undefined {
  const byName = (name: string) => (name.trim() ? clients.find((c) => nameKey(c.name) === nameKey(name)) : undefined);
  const budget = f.budget_id ? budgets.find((b) => b.id === f.budget_id) : undefined;
  const projectClient = budget?.project_id ? projects.find((p) => p.id === budget.project_id)?.client_id : null;
  return byName(f.client_name) ?? (budget ? byName(budget.client_name) : undefined) ?? clients.find((c) => c.id === projectClient);
}

/** Oficina de la Intendencia donde está el expediente (en este orden en los selectores) */
export const PERMIT_OFFICES: Record<PermitOffice, string> = {
  edificaciones: "Edificaciones",
  planeamiento_urbano: "Planeamiento Urbano",
  ordenamiento_territorial: "Ordenamiento Territorial",
};

/** Lo que falta hacer en el expediente */
export const PERMIT_TASKS: Record<PermitTask, string> = {
  grafico_veraz: "Gráfico veraz",
  levantar_observaciones: "Levantar observaciones",
  inspeccion_final: "Inspección final",
  en_espera: "En espera",
  terminado: "Terminado",
};

/** Código de colores de la lista de Julia: rojo los terminados (archivados), amarillo los de inspección final */
export const TASK_ROW_COLOR: Partial<Record<PermitTask, { row: string; swatch: string; label: string }>> = {
  terminado: { row: "bg-red-500/15 hover:bg-red-500/20", swatch: "bg-red-500/40", label: "Terminado (archivado)" },
  inspeccion_final: { row: "bg-yellow-400/25 hover:bg-yellow-400/35", swatch: "bg-yellow-400/60", label: "Inspección final" },
};

export const OFFICE_OPTIONS = Object.entries(PERMIT_OFFICES).map(([value, label]) => ({ value, label }));
export const TASK_OPTIONS = Object.entries(PERMIT_TASKS).map(([value, label]) => ({ value, label }));
