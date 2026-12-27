"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { BUDGET_STATUS } from "@/components/budgets/budget-status";
import { Input } from "@/components/ui/input";
import { matches } from "@/lib/format";
import type { Budget } from "@/lib/types";
import { byWorkOrder } from "./work";

/** Buscar un presupuesto por número, cliente, padrón o servicio. Sin escribir nada, los que están en marcha */
export function BudgetSearch({ budgets, onPick, autoFocus }: { budgets: Budget[]; onPick: (b: Budget) => void; autoFocus?: boolean }) {
  const [query, setQuery] = useState("");
  const found = byWorkOrder(budgets.filter((b) => matches(query, b.number, b.client_name, b.padron, b.service))).slice(0, 8);
  return (
    <div className="grid gap-1.5">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          // En una ventana con formulario, Enter elige el primero en lugar de guardar
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (query.trim() && found[0]) onPick(found[0]); } }}
          placeholder="Número, cliente o padrón"
          className="pl-8"
          aria-label="Buscar presupuesto"
          autoFocus={autoFocus}
        />
      </div>
      {found.length > 0 ? (
        <div className="grid max-h-56 overflow-y-auto rounded-md border" role="listbox" aria-label="Presupuestos encontrados">
          {found.map((b) => (
            <button
              key={b.id}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => onPick(b)}
              className="border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
            >
              <b className="tabular-nums">{b.number || "Sin número"}</b> · {b.client_name || "Sin cliente"}
              <span className="block text-xs text-muted-foreground">{[BUDGET_STATUS[b.status].label, b.padron && `Padrón ${b.padron}`, b.service].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{budgets.length ? "No encontré presupuestos con eso." : "Todavía no hay presupuestos cargados."}</p>
      )}
    </div>
  );
}
