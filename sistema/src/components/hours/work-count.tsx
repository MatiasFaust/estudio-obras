"use client";

import Link from "next/link";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Budget, WorkBlock, WorkTotal } from "@/lib/types";
import { blockName, costText, countBlocks, countTotals, groupBlocks, hoursText, type Count, type PaintColor } from "./work";

/** Costo, y si a una parte de las horas le falta el costo, el aviso */
function Cost({ count }: { count: Count }) {
  return (
    <>
      {costText(count)}
      {count.withoutCost > 0 && <span className="block text-xs text-amber-700 dark:text-amber-400">{hoursText(count.withoutCost)} sin costo</span>}
    </>
  );
}

/** El conteo de lo que se está viendo, por presupuesto, y al lado el total de cada presupuesto desde siempre */
export function WorkCount({ blocks, totals, budgets, person, period, colorFor }: {
  /** Las horas de la persona elegida en el período que se ve */
  blocks: WorkBlock[];
  totals: WorkTotal[];
  budgets: Map<string, Budget>;
  person: string;
  /** "esta semana", "en diciembre"… */
  period: string;
  colorFor: (b: WorkBlock) => PaintColor;
}) {
  const groups = groupBlocks(blocks);
  return (
    <section aria-label="Conteo de horas" className="mt-6 grid gap-2">
      <h2 className="font-semibold tracking-tight">Conteo de horas</h2>
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{person} no tiene horas marcadas {period}.</p>
      ) : (
        <>
        {/* En el celular, un renglón por presupuesto: la tabla no entra */}
        <ul className="divide-y rounded-xl border bg-card text-sm md:hidden">
          {groups.map((g) => {
            const all = g.budgetId ? countTotals(totals.filter((t) => t.budget_id === g.budgetId)) : null;
            const name = blockName(g.first, budgets);
            return (
              <li key={g.key} className="grid gap-0.5 p-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: colorFor(g.first).bg }} />
                  {g.budgetId ? <Link href={`/pagos/${g.budgetId}`} className="min-w-0 flex-1 truncate font-medium">{name}</Link> : <span className="min-w-0 flex-1 truncate">{name}</span>}
                  <b className="shrink-0 tabular-nums">{hoursText(g.count.minutes)}</b>
                </span>
                <span className="flex flex-wrap justify-between gap-x-3 pl-5 text-xs text-muted-foreground tabular-nums">
                  <span>{all ? `Total del presupuesto: ${hoursText(all.minutes)} · ${costText(all)}` : ""}</span>
                  <span className="ml-auto text-right"><Cost count={g.count} /></span>
                </span>
              </li>
            );
          })}
          <li className="flex justify-between gap-3 bg-muted/50 p-3 font-medium tabular-nums">
            <span>Total {period}</span>
            <span>{hoursText(countBlocks(blocks).minutes)} · {costText(countBlocks(blocks))}</span>
          </li>
        </ul>
        <div className="overflow-x-auto rounded-xl border bg-card max-md:hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Presupuesto</TableHead>
                <TableHead className="text-right">Horas {period}</TableHead>
                <TableHead className="text-right">Costo</TableHead>
                <TableHead className="border-l text-right">Total del presupuesto</TableHead>
                <TableHead className="text-right">Costo total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((g) => {
                const all = g.budgetId ? countTotals(totals.filter((t) => t.budget_id === g.budgetId)) : null;
                const name = blockName(g.first, budgets);
                return (
                  <TableRow key={g.key}>
                    <TableCell className="max-w-72">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: colorFor(g.first).bg }} />
                        {g.budgetId ? (
                          <Link href={`/pagos/${g.budgetId}`} className="truncate font-medium underline-offset-2 hover:underline" title={name}>{name}</Link>
                        ) : <span className="truncate" title={name}>{name}</span>}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{hoursText(g.count.minutes)}</TableCell>
                    <TableCell className="text-right tabular-nums"><Cost count={g.count} /></TableCell>
                    <TableCell className="border-l text-right tabular-nums">{all ? hoursText(all.minutes) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{all ? <Cost count={all} /> : "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">{hoursText(countBlocks(blocks).minutes)}</TableCell>
                <TableCell className="text-right tabular-nums">{costText(countBlocks(blocks))}</TableCell>
                <TableCell className="border-l" colSpan={2} />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
        </>
      )}
      <p className="text-xs text-muted-foreground max-md:hidden">
        Las dos primeras columnas son de {person}. “Total del presupuesto” suma las horas de todas las personas, desde el principio.
      </p>
    </section>
  );
}
