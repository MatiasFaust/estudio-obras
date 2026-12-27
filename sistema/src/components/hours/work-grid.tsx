"use client";

import { useEffect, useRef, useState } from "react";
import { today } from "@/lib/dev";
import type { WorkBlock } from "@/lib/types";
import { cn } from "@/lib/utils";
import { blockMinutes, countBlocks, dayText, freeGap, hoursText, type PaintColor, timeText } from "./work";

/** Alto de una hora: un cuarto de hora son 12 px */
const HOUR = 48;
const px = (min: number) => (min / 60) * HOUR;

interface Drag {
  day: string;
  anchor: number;
  from: number;
  to: number;
  gap: { from: number; to: number };
  moved: boolean;
}

/**
 * La grilla con las horas del día, para una semana o un solo día (celular). Arrastrando con el mouse se
 * pinta un horario; tocando un lugar vacío se abre la ventana para cargarlo, y tocando lo marcado, para cambiarlo.
 */
export function WorkGrid({ days, blocks, disabled, paint, colorFor, nameFor, onPaint, onPick, onOpen }: {
  days: string[];
  blocks: WorkBlock[];
  disabled: boolean;
  /** Color del presupuesto elegido */
  paint: PaintColor;
  colorFor: (b: WorkBlock) => PaintColor;
  nameFor: (b: WorkBlock) => string;
  onPaint: (day: string, from: number, to: number) => void;
  onPick: (day: string, from: number, to: number) => void;
  onOpen: (b: WorkBlock) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const pointer = useRef("mouse");
  const [drag, setDrag] = useState<Drag | null>(null);
  const now = today();
  const single = days.length === 1;

  // Arranca a la mañana: las horas de la madrugada quedan arriba
  useEffect(() => {
    scroller.current?.scrollTo({ top: px(7 * 60 + 30) });
  }, []);

  /** Cuarto de hora que está abajo del puntero */
  const quarterAt = (e: React.MouseEvent<HTMLElement>) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    return Math.min(1425, Math.max(0, Math.floor((y / HOUR) * 4) * 15));
  };

  /** Lo pintado con el puntero donde está ahora, sin salir del hueco libre */
  function dragTo(d: Drag, at: number): Drag {
    const end = Math.min(d.gap.to - 15, Math.max(d.gap.from, at));
    const from = Math.min(d.anchor, end);
    const to = Math.max(d.anchor, end) + 15;
    return from === d.from && to === d.to ? d : { ...d, from, to, moved: true };
  }

  /** Una hora desde la media hora que se tocó, sin pisar lo que ya está marcado */
  function pick(day: string, at: number, gap: { from: number; to: number }) {
    const from = Math.max(gap.from, Math.floor(at / 30) * 30);
    onPick(day, from, Math.min(gap.to, from + 60));
  }

  return (
    <div ref={scroller} className="relative max-h-[calc(100dvh-21rem)] min-h-96 overflow-auto rounded-xl border bg-card" data-slot="work-grid">
      <div className={cn("grid", !single && "min-w-[44rem]")} style={{ gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(0, 1fr))` }}>
        {!single && (
          <>
            <div className="sticky top-0 left-0 z-30 border-b bg-card" />
            {days.map((day) => {
              const minutes = countBlocks(blocks.filter((b) => b.work_date === day)).minutes;
              return (
                <div key={day} data-day-head={day} className="sticky top-0 z-20 border-b border-l bg-card px-1 py-1.5 text-center">
                  <span className={cn("text-xs", day === now ? "font-semibold text-foreground" : "text-muted-foreground")}>
                    <span className="capitalize">{dayText(day, "EEE")}</span>{" "}
                    <span className={cn("tabular-nums", day === now && "rounded-full bg-primary px-1.5 py-0.5 text-primary-foreground")}>{dayText(day, "d")}</span>
                  </span>
                  <span className="mt-0.5 block text-xs font-medium tabular-nums">{minutes ? hoursText(minutes) : <span className="text-muted-foreground/60">—</span>}</span>
                </div>
              );
            })}
          </>
        )}

        <div className="sticky left-0 z-10 bg-card" style={{ height: px(1440) }} aria-hidden>
          {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground tabular-nums" style={{ top: px(h * 60) }}>{h}:00</span>
          ))}
        </div>

        {days.map((day) => {
          const own = blocks.filter((b) => b.work_date === day);
          const painting = drag?.day === day ? drag : null;
          return (
            <div
              key={day}
              data-day={day}
              className={cn(
                "relative border-l select-none",
                disabled ? "cursor-wait" : "cursor-cell",
                day === now && "bg-accent/30",
              )}
              style={{
                height: px(1440),
                backgroundImage: "linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
                backgroundSize: `100% ${HOUR}px`,
              }}
              onPointerDown={(e) => {
                pointer.current = e.pointerType;
                if (disabled || e.pointerType !== "mouse" || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
                const at = quarterAt(e);
                const gap = freeGap(own, at);
                if (!gap) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setDrag({ day, anchor: at, from: at, to: at + 15, gap, moved: false });
              }}
              onPointerMove={(e) => {
                if (painting) setDrag(dragTo(painting, quarterAt(e)));
              }}
              onPointerUp={(e) => {
                if (!painting) return;
                setDrag(null);
                // Se cuenta donde se suelta: si fue rápido, el último movimiento puede no haberse dibujado
                const last = dragTo(painting, quarterAt(e));
                if (last.moved) onPaint(day, last.from, last.to);
                else pick(day, last.anchor, last.gap);
              }}
              onPointerCancel={() => setDrag(null)}
              onClick={(e) => {
                // Con el dedo no se arrastra (sirve para correr la pantalla): se toca y se abre la ventana
                if (disabled || pointer.current === "mouse" || (e.target as HTMLElement).closest("button")) return;
                const at = quarterAt(e);
                const gap = freeGap(own, at);
                if (gap) pick(day, at, gap);
              }}
            >
              {own.map((b) => {
                const color = colorFor(b);
                const minutes = blockMinutes(b);
                const name = nameFor(b);
                const time = `${timeText(b.start_min)} a ${timeText(b.end_min)}`;
                return (
                  <button
                    key={b.id}
                    type="button"
                    data-block={b.id}
                    aria-label={`${name}, ${dayText(day, "EEEE d")}, ${time}, ${hoursText(minutes)}`}
                    title={[name, `${time} · ${hoursText(minutes)}`, b.notes].filter(Boolean).join("\n")}
                    onClick={() => onOpen(b)}
                    className={cn(
                      "absolute inset-x-0.5 flex cursor-pointer flex-col justify-start overflow-hidden rounded-md px-1.5 text-left outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring",
                      minutes <= 15 ? "text-[10px] leading-[11px]" : "py-0.5 text-[11px] leading-tight",
                    )}
                    style={{ top: px(b.start_min) + 0.5, height: px(minutes) - 1, backgroundColor: color.bg, color: color.fg }}
                  >
                    <span className={cn("w-full shrink-0 font-semibold", minutes < 60 ? "truncate" : "line-clamp-2")}>{name}</span>
                    {minutes >= 45 && <span className="w-full shrink-0 truncate tabular-nums">{timeText(b.start_min)} – {timeText(b.end_min)}</span>}
                    {minutes >= 105 && b.notes && <span className="line-clamp-2 opacity-90">{b.notes}</span>}
                  </button>
                );
              })}
              {painting && (
                <div
                  className="pointer-events-none absolute inset-x-0.5 z-10 overflow-hidden rounded-md px-1.5 text-[11px] leading-tight font-semibold tabular-nums opacity-90 shadow-lg"
                  style={{ top: px(painting.from) + 0.5, height: px(painting.to - painting.from) - 1, backgroundColor: paint.bg, color: paint.fg }}
                >
                  {painting.moved && <>{timeText(painting.from)} – {timeText(painting.to)} · {hoursText(painting.to - painting.from)}</>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
