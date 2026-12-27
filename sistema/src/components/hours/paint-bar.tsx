"use client";

import { useState } from "react";
import { Check, Palette, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Budget, WorkColor } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BudgetSearch } from "./budget-search";
import { budgetName, colorOf, hoursText, WORK_COLORS } from "./work";

/**
 * "¿En qué estás trabajando?": los presupuestos con su color. El que se elige es con el que se pinta
 * en el calendario; tocándolo de nuevo se suelta.
 */
export function PaintBar({ recent, budgets, colors, active, minutesIn, onActive, onColor }: {
  /** Los últimos en los que se marcaron horas */
  recent: Budget[];
  budgets: Budget[];
  colors: WorkColor[];
  active: Budget | undefined;
  /** Horas de la persona en ese presupuesto, en lo que se está viendo */
  minutesIn: (b: Budget) => number;
  onActive: (b: Budget | null) => void;
  onColor: (b: Budget, color: string) => void;
}) {
  const [searching, setSearching] = useState(false);
  const [coloring, setColoring] = useState(false);
  const shown = active && !recent.some((b) => b.id === active.id) ? [active, ...recent] : recent;
  const current = active ? colors.find((c) => c.budget_id === active.id)?.color : undefined;

  return (
    <section aria-label="Presupuesto para marcar" className="mb-3 grid gap-1.5">
      <h2 className="text-xs font-medium text-muted-foreground">¿En qué estás trabajando?</h2>
      <div className="flex flex-wrap items-center gap-1.5">
        {shown.map((b) => {
          const on = b.id === active?.id;
          const color = colorOf(b.id, colors);
          const minutes = minutesIn(b);
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={on}
              onClick={() => onActive(on ? null : b)}
              className={cn(
                "inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
                on ? "border-transparent font-semibold" : "hover:bg-accent",
              )}
              style={on ? { backgroundColor: color.bg, color: color.fg } : undefined}
            >
              {on ? <Check className="size-3.5 shrink-0" /> : <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color.bg }} />}
              <span className="max-w-52 truncate">{budgetName(b)}</span>
              {minutes > 0 && <span className={cn("shrink-0 tabular-nums", !on && "text-muted-foreground")}>{hoursText(minutes)}</span>}
            </button>
          );
        })}
        <Popover open={searching} onOpenChange={setSearching}>
          <PopoverTrigger render={<Button size="sm" variant="outline" className="h-8 rounded-full" />}>
            <Plus /> {shown.length ? "Otro presupuesto" : "Elegir presupuesto"}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
            <BudgetSearch budgets={budgets} autoFocus onPick={(b) => { onActive(b); setSearching(false); }} />
          </PopoverContent>
        </Popover>
        {active && (
          <Popover open={coloring} onOpenChange={setColoring}>
            <PopoverTrigger render={<Button size="sm" variant="ghost" className="h-8 rounded-full" />}>
              <Palette /> Cambiar color
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto">
              <div className="grid grid-cols-6 gap-2" role="group" aria-label={`Color de ${budgetName(active)}`}>
                {Object.entries(WORK_COLORS).map(([key, c]) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={c.label}
                    aria-pressed={current === key}
                    title={c.label}
                    onClick={() => { onColor(active, key); setColoring(false); }}
                    className="grid size-9 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover"
                    style={{ backgroundColor: c.bg, color: c.fg }}
                  >
                    {current === key && <Check className="size-4" />}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        )}
      </div>
    </section>
  );
}
