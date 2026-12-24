import { differenceInCalendarDays, parseISO } from "date-fns";
import { BUDGET_PAYING, mainBudget } from "@/components/budgets/budget-status";
import { budgetAgreement, summarize } from "@/components/payments/summary";
import { daysLabel, daysStill, isQuiet, PERMIT_OFFICES, PERMIT_TASKS } from "@/components/permits/permit-status";
import { formatDate, formatMoney } from "@/lib/format";
import type { Budget, BudgetChecklist, BudgetStatus, Client, Currency, Finance, Payment, PermitFile, Project } from "@/lib/types";

/** Un presupuesto enviado hace más de estos días y sin respuesta se marca en ámbar */
export const ANSWER_DAYS = 15;
/** Con el presupuesto cerrado, lo que quedó sin marcar ya no es un pendiente */
const CLOSED: BudgetStatus[] = ["finalizado", "rechazado"];

/** Un renglón de los pendientes del Panel */
export interface PendingItem {
  id: string;
  href: string;
  /** N.º de presupuesto o de expediente */
  number: string;
  name: string;
  detail: string;
  /** Lo que se destaca a la derecha: los días, el monto o cuántas tareas */
  value: string;
  /** Para el cartelito al pasar el mouse */
  title?: string;
  late?: boolean;
  /** Días que lleva esperando (null: no se sabe) */
  days: number | null;
}

/** Primero lo que más espera; lo que no se sabe, al final */
const byWait = (a: PendingItem, b: PendingItem) => (b.days ?? -Infinity) - (a.days ?? -Infinity) || 0;
const daysSince = (date: string, today: Date) => differenceInCalendarDays(today, parseISO(date));

/** Presupuestos en "Enviado". No se guarda cuándo se enviaron: se cuenta desde la fecha del presupuesto */
export function unansweredBudgets(budgets: Budget[], today = new Date()): PendingItem[] {
  return budgets
    .filter((b) => b.status === "enviado")
    .map((b) => {
      const days = daysSince(b.issued_on, today);
      return {
        id: b.id, href: `/pagos/${b.id}`, number: b.number, name: b.client_name || "Sin cliente",
        detail: b.service || (b.padron && `Padrón ${b.padron}`), value: daysLabel(days),
        title: `Fecha del presupuesto: ${formatDate(b.issued_on)}`, late: days > ANSWER_DAYS, days,
      };
    })
    .sort(byWait);
}

/** Expedientes sin terminar que llevan más de 30 días sin moverse */
export function quietPermits(files: PermitFile[], today = new Date()): PendingItem[] {
  return files
    .filter((f) => isQuiet(f, today))
    .map((f) => {
      const days = daysStill(f, today)!;
      return {
        id: f.id, href: `/expedientes?ver=${f.id}`, number: f.file_number, name: f.client_name || (f.padron ? `Padrón ${f.padron}` : "Sin cliente"),
        detail: [f.task && PERMIT_TASKS[f.task], f.office && PERMIT_OFFICES[f.office]].filter(Boolean).join(" · "),
        value: daysLabel(days), title: "Desde el último movimiento", late: true, days,
      };
    })
    .sort(byWait);
}

/** De estos no se puede saber si están quietos: no están terminados y no tienen ninguna fecha */
export const undatedPermits = (files: PermitFile[]) => files.filter((f) => f.task !== "terminado" && daysStill(f) === null).length;

export interface PendingBalance extends PendingItem {
  balance: number;
  currency: Currency;
}

/** Saldos por cobrar: uno por obra con monto acordado y uno por cada presupuesto aceptado sin obra */
export function pendingBalances(
  { budgets, finances, payments, projects, clients }: { budgets: Budget[]; finances: Finance[]; payments: Payment[]; projects: Project[]; clients: Client[] },
  today = new Date(),
): PendingBalance[] {
  const items: PendingBalance[] = [];
  function add(id: string, agreement: Parameters<typeof summarize>[0], own: Payment[], from: Pick<PendingItem, "href" | "number" | "name">, since?: string) {
    const s = summarize(agreement, own);
    if (!s.balance || s.balance <= 0) return;
    const start = s.lastPaidOn ?? since;
    items.push({
      id, ...from, balance: s.balance, currency: s.currency, value: formatMoney(s.balance, s.currency),
      detail: s.lastPaidOn ? `Último pago ${daysLabel(daysSince(s.lastPaidOn, today))}` : "Sin pagos registrados",
      days: start ? daysSince(start, today) : null,
    });
  }
  for (const f of finances) {
    const project = projects.find((p) => p.id === f.project_id);
    if (project?.status === "archivada") continue;
    const budget = mainBudget(budgets.filter((b) => b.project_id === f.project_id));
    add(f.project_id, f, payments.filter((p) => p.project_id === f.project_id), {
      href: budget ? `/pagos/${budget.id}#pagos` : `/obras/${f.project_id}?tab=pagos`,
      number: budget?.number ?? "",
      name: budget?.client_name || clients.find((c) => c.id === project?.client_id)?.name || project?.name || "Obra",
    }, budget?.issued_on);
  }
  for (const b of budgets) {
    if (b.project_id || !BUDGET_PAYING.includes(b.status)) continue;
    add(b.id, budgetAgreement(b), payments.filter((p) => p.budget_id === b.id), {
      href: `/pagos/${b.id}#pagos`, number: b.number, name: b.client_name || "Sin cliente",
    }, b.issued_on);
  }
  return items.sort(byWait);
}

export interface PendingTasks extends PendingItem {
  count: number;
}

/** Tareas sin marcar de los presupuestos que no están finalizados ni rechazados: un renglón por presupuesto */
export function pendingTasks(lists: BudgetChecklist[], budgets: Budget[], today = new Date()): PendingTasks[] {
  const items: PendingTasks[] = [];
  for (const b of budgets) {
    if (CLOSED.includes(b.status)) continue;
    const todo = lists
      .filter((l) => l.budget_id === b.id)
      .sort((x, y) => x.created_at.localeCompare(y.created_at))
      .flatMap((list) => list.items.filter((i) => !i.heading && !i.done && i.text.trim()).map((i) => ({ list, text: i.text.trim() })));
    if (!todo.length) continue;
    const [{ list, text }] = todo;
    items.push({
      id: b.id, number: b.number, name: b.client_name || "Sin cliente", count: todo.length,
      // Se abre en la pestaña donde está la primera tarea que falta
      href: `/pagos/${b.id}?tab=${list.tab_id ?? "tareas"}`,
      detail: text, title: todo.map((t) => `• ${t.text}`).slice(0, 10).join("\n") + (todo.length > 10 ? "\n…" : ""),
      value: todo.length === 1 ? "1 tarea" : `${todo.length} tareas`,
      days: daysSince(list.created_at, today),
    });
  }
  return items.sort(byWait);
}
