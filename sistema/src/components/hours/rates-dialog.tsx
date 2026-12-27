"use client";

import { useState } from "react";
import { numText, parseOptional } from "@/components/budgets/form-parts";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction, useRepo } from "@/lib/data/hooks";
import type { Currency, WorkRate, WorkTotal } from "@/lib/types";
import { hoursText } from "./work";

const CURRENCIES = [{ value: "UYU", label: "$" }, { value: "USD", label: "US$" }];

/** Cuánto cuesta la hora de cada persona */
export function RatesDialog({ people, rates, totals, onClose }: { people: string[]; rates: WorkRate[]; totals: WorkTotal[]; onClose: () => void }) {
  const repo = useRepo();
  const { run, pending } = useAction();
  const [rows, setRows] = useState(() => people.map((person) => {
    const r = rates.find((x) => x.person === person);
    return { person, cost: numText(r?.hourly_cost), currency: (r?.currency ?? "UYU") as Currency };
  }));
  const [error, setError] = useState<string | null>(null);
  const set = (person: string, patch: Partial<(typeof rows)[number]>) => setRows((list) => list.map((r) => (r.person === person ? { ...r, ...patch } : r)));
  const missing = (person: string) => totals.filter((t) => t.person === person).reduce((a, t) => a + t.minutes_without_cost, 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const next = rows.map((r) => ({ person: r.person, hourly_cost: parseOptional(r.cost), currency: r.currency }));
    const wrong = next.find((r) => r.hourly_cost !== null && (Number.isNaN(r.hourly_cost) || r.hourly_cost < 0));
    if (wrong) return setError(`El costo de ${wrong.person} no es un número válido.`);
    setError(null);
    const changed = next.filter((r) => {
      const old = rates.find((x) => x.person === r.person);
      return r.hourly_cost !== (old?.hourly_cost ?? null) || (r.hourly_cost !== null && (r.currency !== old?.currency || missing(r.person) > 0));
    });
    const ok = await run(async () => {
      for (const r of changed) await repo.saveWorkRate(r);
    }, "Costo por hora guardado");
    if (ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <form onSubmit={save} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Costo por hora</DialogTitle>
            <DialogDescription>
              Vale para las horas que se marquen de ahora en más y para las que todavía no tienen costo. Las que ya lo tienen no cambian.
            </DialogDescription>
          </DialogHeader>
          <ul className="grid gap-3">
            {rows.map((r) => (
              <li key={r.person} className="grid grid-cols-[minmax(0,1fr)_5rem_7rem] items-center gap-2">
                <span className="min-w-0 text-sm">
                  <span className="block truncate">{r.person}</span>
                  {missing(r.person) > 0 && <span className="block text-xs text-amber-700 dark:text-amber-400">{hoursText(missing(r.person))} sin costo</span>}
                </span>
                <SimpleSelect value={r.currency} onChange={(v) => set(r.person, { currency: v as Currency })} options={CURRENCIES} aria-label={`Moneda de ${r.person}`} />
                <Input inputMode="decimal" value={r.cost} onChange={(e) => set(r.person, { cost: e.target.value })} placeholder="Ej.: 800" aria-label={`Costo por hora de ${r.person}`} />
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Las personas se agregan en Presupuestos → Plantilla → Responsables.</p>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
