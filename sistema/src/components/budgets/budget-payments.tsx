"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { PaymentsPanel } from "@/components/payments/payments-panel";
import { useBudgetChecklists, usePayments, useWorkTotals } from "@/lib/data/hooks";
import type { Budget, Project } from "@/lib/types";

/** Pagos de un presupuesto: se registran y se ven acá (con obra, son los mismos de la obra) */
export function BudgetPayments({ budget, project }: { budget: Budget; project?: Project }) {
  const ref = useRef<HTMLElement>(null);
  // Desde la barrita de "Avance" de la tabla se llega con #pagos
  useEffect(() => {
    if (window.location.hash === "#pagos") ref.current?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <section id="pagos" ref={ref} className="grid scroll-mt-20 gap-3 pt-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold tracking-tight">Pagos</h2>
        {budget.project_id && (
          <p className="text-xs text-muted-foreground">
            Vinculado a {project ? (
              <Link href={`/obras/${budget.project_id}?tab=pagos`} className="underline-offset-2 hover:text-foreground hover:underline">la obra {project.name}</Link>
            ) : "una obra"}: los pagos también se ven ahí.
          </p>
        )}
      </div>
      <PaymentsPanel budget={budget} project={project} />
    </section>
  );
}

/** Aviso al borrar un presupuesto: se borran también sus listas de tareas y, si no tiene obra, sus pagos. Las horas trabajadas quedan */
export function useDeleteBudgetText(budgetId: string | undefined) {
  const payments = usePayments(!!budgetId);
  const n = budgetId ? (payments.data ?? []).filter((p) => p.budget_id === budgetId).length : 0;
  const extra = n === 1 ? "También se elimina su pago registrado. " : n > 1 ? `También se eliminan sus ${n} pagos registrados. ` : "";
  const lists = useBudgetChecklists(budgetId).data?.length ?? 0;
  const tasks = lists ? "Se borran también sus listas de tareas. " : "";
  const hours = (useWorkTotals(!!budgetId).data ?? []).some((t) => t.budget_id === budgetId) ? "Sus horas de trabajo quedan en el calendario. " : "";
  return `${extra}${tasks}${hours}Esta acción no se puede deshacer.`;
}
