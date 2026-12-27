"use client";

import { today } from "@/lib/dev";
import type { WorkBlock } from "@/lib/types";
import { cn } from "@/lib/utils";
import { countBlocks, dayText, groupBlocks, hoursText, type PaintColor } from "./work";

const WEEK = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
/** Presupuestos que entran en un día; el resto se resume */
const SHOWN = 3;

/** El mes: en cada día, cuántas horas y en qué presupuestos. Tocando un día se abre */
export function WorkMonth({ days, month, blocks, colorFor, nameFor, onDay }: {
  days: string[];
  /** AAAA-MM */
  month: string;
  blocks: WorkBlock[];
  colorFor: (b: WorkBlock) => PaintColor;
  nameFor: (b: WorkBlock) => string;
  onDay: (day: string) => void;
}) {
  const now = today();
  return (
    <div className="overflow-hidden rounded-xl border bg-card" data-slot="work-month">
      <div className="grid grid-cols-7 border-b text-center text-xs text-muted-foreground" aria-hidden>
        {WEEK.map((d) => <span key={d} className="py-1.5">{d}</span>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day, i) => {
          const own = blocks.filter((b) => b.work_date === day);
          const minutes = countBlocks(own).minutes;
          const groups = groupBlocks(own);
          return (
            <button
              key={day}
              type="button"
              data-day={day}
              aria-label={`${dayText(day, "EEEE d 'de' MMMM")}: ${minutes ? hoursText(minutes) : "sin horas"}`}
              onClick={() => onDay(day)}
              className={cn(
                "flex min-h-16 min-w-0 flex-col gap-1 p-1 text-left align-top outline-none hover:bg-accent focus-visible:bg-accent md:min-h-26 md:p-1.5",
                i % 7 > 0 && "border-l",
                i >= 7 && "border-t",
                !day.startsWith(month) && "opacity-40",
              )}
            >
              <span className="flex flex-wrap items-center justify-between gap-x-1 text-xs tabular-nums">
                <span className={cn(day === now ? "rounded-full bg-primary px-1.5 py-0.5 font-semibold text-primary-foreground" : "text-muted-foreground")}>{dayText(day, "d")}</span>
                {minutes > 0 && <span className="text-[11px] font-medium max-md:hidden">{hoursText(minutes)}</span>}
              </span>
              {minutes > 0 && <span className="text-[10px] leading-none font-medium tabular-nums md:hidden">{hoursText(minutes).replace(" min", "")}</span>}
              <span className="flex min-w-0 flex-wrap gap-0.5 md:hidden">
                {groups.map((g) => <span key={g.key} className="size-2 rounded-full" style={{ backgroundColor: colorFor(g.first).bg }} />)}
              </span>
              <span className="grid min-w-0 gap-0.5 max-md:hidden">
                {groups.slice(0, SHOWN).map((g) => {
                  const color = colorFor(g.first);
                  return (
                    <span key={g.key} className="truncate rounded px-1 py-0.5 text-[11px] leading-tight" style={{ backgroundColor: color.bg, color: color.fg }} title={`${nameFor(g.first)}: ${hoursText(g.count.minutes)}`}>
                      {nameFor(g.first)}
                    </span>
                  );
                })}
                {groups.length > SHOWN && <span className="text-[11px] text-muted-foreground">y {groups.length - SHOWN} más</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
