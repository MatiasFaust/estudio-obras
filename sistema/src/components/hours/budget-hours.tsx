"use client";

import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { money } from "@/components/budgets/budget-text";
import { buttonVariants } from "@/components/ui/button";
import { useWorkColors, useWorkTotals } from "@/lib/data/hooks";
import type { Budget } from "@/lib/types";
import { colorOf, costText, countTotals, hoursText } from "./work";

/** Horas trabajadas en un presupuesto: cuántas, cuánto cuestan y quién las hizo. Se marcan en el calendario */
export function BudgetHours({ budget }: { budget: Budget }) {
  const totals = (useWorkTotals(true).data ?? []).filter((t) => t.budget_id === budget.id);
  const colors = useWorkColors(true).data ?? [];
  const count = countTotals(totals);
  const people = [...new Set(totals.map((t) => t.person))].map((person) => ({ person, count: countTotals(totals.filter((t) => t.person === person)) }))
    .sort((a, b) => b.count.minutes - a.count.minutes);
  const cost = count.cost[budget.currency];

  return (
    <section aria-label="Horas de trabajo" className="grid gap-3 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold tracking-tight">Horas de trabajo</h2>
        <Link href={`/horas?presupuesto=${budget.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}><CalendarClock /> Marcar horas</Link>
      </div>
      {count.minutes === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay horas marcadas en este presupuesto.</p>
      ) : (
        <div className="grid gap-2 rounded-xl border bg-card p-4 text-sm">
          <p className="flex flex-wrap items-center gap-x-2">
            <span className="size-3 rounded-full" style={{ backgroundColor: colorOf(budget.id, colors).bg }} />
            <b className="text-base tabular-nums">{hoursText(count.minutes)}</b>
            <span className="tabular-nums">· {costText(count)}</span>
          </p>
          {budget.price && cost > 0 ? (
            <p className="text-muted-foreground">Es el {new Intl.NumberFormat("es-UY", { maximumFractionDigits: 1 }).format((cost / budget.price) * 100)} % de los honorarios ({money(budget.price, budget.currency)}).</p>
          ) : null}
          {count.withoutCost > 0 && <p className="text-amber-700 dark:text-amber-400">{hoursText(count.withoutCost)} sin costo puesto: se pone en Horas de trabajo → Costo por hora.</p>}
          <ul className="grid gap-1 border-t pt-2">
            {people.map((p) => (
              <li key={p.person} className="flex flex-wrap justify-between gap-x-3">
                <span>{p.person}</span>
                <span className="text-muted-foreground tabular-nums">{hoursText(p.count.minutes)} · {costText(p.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
