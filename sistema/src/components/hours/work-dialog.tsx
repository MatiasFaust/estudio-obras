"use client";

import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { numText, parseOptional } from "@/components/budgets/form-parts";
import { money } from "@/components/budgets/budget-text";
import { Field } from "@/components/common/field";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction, useRepo } from "@/lib/data/hooks";
import type { Budget, Currency, WorkBlock, WorkBlockInput, WorkRate } from "@/lib/types";
import { BudgetSearch } from "./budget-search";
import { budgetName, costOf, dayText, hoursText, timeText } from "./work";

const CURRENCIES = [{ value: "UYU", label: "$" }, { value: "USD", label: "US$" }];
const STARTS = Array.from({ length: 96 }, (_, i) => ({ value: String(i * 15), label: timeText(i * 15) }));

/** Marcar horas (con los datos de donde se tocó) o cambiar las que ya están */
export function WorkDialog({ block, start, people, budgets, rates, onSave, onClose }: {
  /** null: horas nuevas */
  block: WorkBlock | null;
  start: Pick<WorkBlockInput, "person" | "work_date" | "start_min" | "end_min" | "budget_id" | "title">;
  people: string[];
  budgets: Budget[];
  rates: WorkRate[];
  /** Guarda (y le pone color al presupuesto si no tiene) */
  onSave: (input: WorkBlockInput) => Promise<unknown>;
  onClose: () => void;
}) {
  const repo = useRepo();
  const { run, pending } = useAction();
  const rateOf = (person: string) => rates.find((r) => r.person === person);
  const [f, setF] = useState(() => (block ? { ...block } : { ...start, notes: "", currency: rateOf(start.person)?.currency ?? "UYU" as Currency }));
  const [cost, setCost] = useState(() => numText(block ? block.hourly_cost : rateOf(start.person)?.hourly_cost));
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const budget = f.budget_id ? budgets.find((b) => b.id === f.budget_id) : undefined;
  const minutes = f.end_min - f.start_min;
  const hourly = parseOptional(cost);
  const total = hourly === null || Number.isNaN(hourly) ? null : costOf(minutes, hourly);
  const ends = STARTS.slice(f.start_min / 15 + 1).concat({ value: "1440", label: "24:00" })
    .map((o) => ({ value: o.value, label: `${o.label} (${hoursText(Number(o.value) - f.start_min)})` }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const title = budget ? budgetName(budget) : f.title.trim();
    if (!f.budget_id && !title) return setError("Elegí un presupuesto, o escribí en qué trabajaste.");
    if (!f.work_date) return setError("Poné el día.");
    if (hourly !== null && (Number.isNaN(hourly) || hourly < 0)) return setError("El costo por hora no es un número válido.");
    setError(null);
    const input: WorkBlockInput = {
      person: f.person, work_date: f.work_date, start_min: f.start_min, end_min: f.end_min,
      budget_id: f.budget_id, title, hourly_cost: hourly, currency: f.currency, notes: f.notes.trim(),
    };
    if (await run(() => onSave(input), block ? "Horas guardadas" : `Marcado: ${hoursText(minutes)}`)) onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={save} className="grid min-w-0 gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{block ? "Horas de trabajo" : "Marcar horas"}</DialogTitle>
            <DialogDescription>{f.work_date ? `${dayText(f.work_date, "EEEE d 'de' MMMM")}, de ${timeText(f.start_min)} a ${timeText(f.end_min)}` : "Elegí el día y el horario."}</DialogDescription>
          </DialogHeader>

          <Field label="Presupuesto">
            {f.budget_id ? (
              <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                <span className="min-w-0"><b>{budget ? budgetName(budget) : f.title}</b>{budget?.service ? ` · ${budget.service}` : ""}</span>
                <Button type="button" size="icon-sm" variant="ghost" aria-label="Quitar el presupuesto" onClick={() => set({ budget_id: null, title: "" })}><X /></Button>
              </div>
            ) : (
              <BudgetSearch budgets={budgets} onPick={(b) => set({ budget_id: b.id })} autoFocus={!block} />
            )}
          </Field>
          {!f.budget_id && (
            <Field label="O escribí otra tarea" htmlFor="wk-title">
              <Input id="wk-title" value={f.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} placeholder="Ej.: reunión del estudio" />
            </Field>
          )}

          <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[1fr_7rem_10rem]">
            <Field label="Día" htmlFor="wk-date" className="max-sm:col-span-2">
              <Input id="wk-date" type="date" value={f.work_date} onChange={(e) => set({ work_date: e.target.value })} />
            </Field>
            <Field label="Desde">
              <SimpleSelect
                value={String(f.start_min)}
                // Al correr el comienzo se mantiene cuánto duró
                onChange={(v) => set({ start_min: Number(v), end_min: Math.min(1440, Number(v) + minutes) })}
                options={STARTS}
                aria-label="Desde"
              />
            </Field>
            <Field label="Hasta">
              <SimpleSelect value={String(f.end_min)} onChange={(v) => set({ end_min: Number(v) })} options={ends} aria-label="Hasta" />
            </Field>
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Field label="Persona">
              <SimpleSelect
                value={f.person}
                onChange={(person) => {
                  set({ person, ...(block ? {} : { currency: rateOf(person)?.currency ?? "UYU" }) });
                  if (!block) setCost(numText(rateOf(person)?.hourly_cost));
                }}
                options={(people.includes(f.person) ? people : [f.person, ...people]).map((p) => ({ value: p, label: p }))}
                aria-label="Persona"
              />
            </Field>
            <Field label="Costo por hora" htmlFor="wk-cost" optional hint={total === null ? undefined : <>{hoursText(minutes)}: <b className="text-foreground">{money(total, f.currency)}</b></>}>
              <div className="flex gap-2">
                <SimpleSelect value={f.currency} onChange={(v) => set({ currency: v as Currency })} options={CURRENCIES} className="w-20 shrink-0" aria-label="Moneda del costo" />
                <Input id="wk-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Ej.: 800" />
              </div>
            </Field>
          </div>
          <Field label="Nota" htmlFor="wk-notes" optional>
            <Textarea id="wk-notes" rows={2} value={f.notes} maxLength={1000} onChange={(e) => set({ notes: e.target.value })} placeholder="Ej.: plantas y cortes" />
          </Field>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

          <DialogFooter>
            {block && (
              <Button
                type="button"
                variant="ghost"
                className="sm:mr-auto"
                disabled={pending}
                onClick={async () => { if (await run(() => repo.deleteWorkBlock(block.id), "Horas borradas")) onClose(); }}
              >
                <Trash2 /> Borrar
              </Button>
            )}
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={pending}>{pending ? "Guardando…" : block ? "Guardar" : "Marcar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
