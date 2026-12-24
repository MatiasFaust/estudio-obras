"use client";

import Link from "next/link";
import { useState } from "react";
import { Banknote, FileClock, Hourglass, ListTodo } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { QUIET_DAYS } from "@/components/permits/permit-status";
import { useBudgets, useClients, useFinances, usePayments, usePendingBudgetChecklists, usePermitFiles, useProjects } from "@/lib/data/hooks";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type PendingItem, pendingBalances, pendingTasks, quietPermits, unansweredBudgets, undatedPermits } from "./pending";

/** Cuántos renglones se ven sin tocar "Ver todos" */
const SHOWN = 4;

interface Source {
  data: unknown;
  isError: boolean;
}

/** Lo que necesita atención, arriba de todo en el Panel (solo administradores): cada renglón abre lo suyo */
export function PendingToday() {
  const budgets = useBudgets(true);
  const files = usePermitFiles(true);
  const finances = useFinances(true);
  const payments = usePayments(true);
  const projects = useProjects();
  const clients = useClients();
  const lists = usePendingBudgetChecklists(true);

  const unanswered = unansweredBudgets(budgets.data ?? []);
  const quiet = quietPermits(files.data ?? []);
  const undated = undatedPermits(files.data ?? []);
  const balances = pendingBalances({
    budgets: budgets.data ?? [], finances: finances.data ?? [], payments: payments.data ?? [], projects: projects.data ?? [], clients: clients.data ?? [],
  });
  const totals = (["USD", "UYU"] as const)
    .map((currency) => ({ currency, sum: balances.reduce((a, b) => a + (b.currency === currency ? b.balance : 0), 0) }))
    .filter((t) => t.sum > 0);
  const tasks = pendingTasks(lists.data ?? [], budgets.data ?? []);

  return (
    <section aria-label="Pendientes de hoy" className="grid gap-3">
      <h2 className="text-sm font-semibold">Pendientes de hoy</h2>
      <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
        <PendingCard title="Sin respuesta" hint="Presupuestos enviados" icon={FileClock} sources={[budgets]} items={unanswered} empty="No hay presupuestos esperando respuesta." />
        <PendingCard title="Expedientes quietos" hint={`Más de ${QUIET_DAYS} días sin moverse`} icon={Hourglass} sources={[files]} items={quiet} empty="Ninguno lleva tanto tiempo quieto.">
          {undated > 0 && (
            <Link href="/expedientes" className="text-xs text-muted-foreground hover:text-foreground hover:underline">
              {undated === 1 ? "Hay 1 sin fechas: no se sabe si está quieto." : `Hay ${undated} sin fechas: no se sabe si están quietos.`}
            </Link>
          )}
        </PendingCard>
        <PendingCard
          title="Por cobrar" icon={Banknote} sources={[budgets, finances, payments, projects, clients]} items={balances} empty="No hay saldos pendientes."
          hint={totals.length ? (
            <span className="flex flex-wrap gap-x-3 text-sm font-semibold text-amber-700 tabular-nums dark:text-amber-400">
              {totals.map((t) => <span key={t.currency}>{formatMoney(t.sum, t.currency)}</span>)}
            </span>
          ) : "Presupuestos aceptados con saldo"}
        />
        <PendingCard
          title="Tareas sin marcar" hint="De las listas de cada presupuesto" icon={ListTodo} sources={[budgets, lists]} items={tasks}
          count={tasks.reduce((a, t) => a + t.count, 0)} empty="No quedan tareas sin marcar."
        />
      </div>
    </section>
  );
}

function PendingCard({ title, hint, icon: Icon, sources, items, count = items.length, empty, children }: {
  title: string;
  hint: React.ReactNode;
  icon: typeof Banknote;
  /** Las consultas que usa: hasta que estén todas no se muestra nada, para no dar un número a medias */
  sources: Source[];
  items: PendingItem[];
  count?: number;
  empty: string;
  children?: React.ReactNode;
}) {
  const [all, setAll] = useState(false);
  const ready = sources.every((s) => s.data !== undefined);
  const failed = !ready && sources.some((s) => s.isError);
  const shown = all ? items : items.slice(0, SHOWN);

  return (
    <Card size="sm" role="group" aria-label={title}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className={cn("size-4 shrink-0", ready && count > 0 ? "text-amber-600" : "text-muted-foreground")} aria-hidden />
          <span className="min-w-0 flex-1 truncate">{title}</span>
          {ready && <span className="text-lg leading-none font-semibold tabular-nums">{count}</span>}
        </CardTitle>
        <div className="text-xs text-muted-foreground">{ready ? hint : failed ? "No se pudo cargar. Probá de nuevo en un rato." : "Cargando…"}</div>
      </CardHeader>
      {ready && (
        <CardContent className="grid gap-2">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{empty}</p>
          ) : (
            <ul className={cn("-mx-1.5 grid gap-0.5", all && "max-h-96 overflow-y-auto")}>
              {shown.map((i) => (
                <li key={i.id} className="min-w-0">
                  <Link href={i.href} title={i.title} className="block rounded-md px-1.5 py-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="block truncate text-sm">
                      {i.number && <><span className="mr-0.5 font-medium tabular-nums">{i.number}</span>{" "}</>}
                      {i.name}
                    </span>
                    <span className="flex justify-between gap-2 text-xs text-muted-foreground">
                      <span className="min-w-0 truncate">{i.detail}</span>
                      <span className={cn("shrink-0 tabular-nums", i.late ? "font-medium text-amber-700 dark:text-amber-400" : "text-foreground")}>{i.value}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {items.length > SHOWN && (
            <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="w-fit text-xs text-muted-foreground hover:text-foreground hover:underline">
              {all ? "Ver menos" : `Ver todos (${items.length})`}
            </button>
          )}
          {children}
        </CardContent>
      )}
    </Card>
  );
}
