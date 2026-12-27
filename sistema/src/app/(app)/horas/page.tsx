"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight, CircleDollarSign, Lock, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { SimpleSelect } from "@/components/common/simple-select";
import { PaintBar } from "@/components/hours/paint-bar";
import { RatesDialog } from "@/components/hours/rates-dialog";
import {
  blockName, budgetName, colorOf, costText, countBlocks, dayText, defaultPerson, freeGap, hoursText, monthDays, nextColor, NO_BUDGET_COLOR, rateText, shiftDays,
  shiftMonths, weekDays, weekText, workPeople,
} from "@/components/hours/work";
import { WorkCount } from "@/components/hours/work-count";
import { WorkDialog } from "@/components/hours/work-dialog";
import { WorkGrid } from "@/components/hours/work-grid";
import { WorkMonth } from "@/components/hours/work-month";
import {
  useAction, useBudgets, useBudgetSettings, useRepo, useSession, useWorkBlocks, useWorkColors, useWorkRates, useWorkTotals,
} from "@/lib/data/hooks";
import { today } from "@/lib/dev";
import { can } from "@/lib/permissions";
import type { WorkBlock, WorkBlockInput } from "@/lib/types";
import { usePhone } from "@/lib/use-phone";
import { cn } from "@/lib/utils";

/** La persona elegida se recuerda en cada computadora */
const PERSON_KEY = "estudio-horas-persona";
const savedPerson = () => {
  try {
    return localStorage.getItem(PERSON_KEY);
  } catch {
    return null;
  }
};

/** Presupuestos que se ofrecen arriba para pintar: los últimos en los que se trabajó */
const RECENT = 8;

/** Horas de trabajo: un calendario para marcar en qué presupuesto se trabajó, con su color y su costo */
export default function WorkHoursPage() {
  const repo = useRepo();
  const search = useSearchParams();
  const phone = usePhone();
  const { profile } = useSession();
  const { run } = useAction();
  const allowed = can.viewFinances(profile);
  const [view, setView] = useState<"week" | "month">("week");
  const [day, setDay] = useState(today);
  const [picked, setPicked] = useState(savedPerson);
  const [activeId, setActiveId] = useState(() => search.get("presupuesto"));
  const [editing, setEditing] = useState<WorkBlock | Pick<WorkBlockInput, "work_date" | "start_min" | "end_min"> | null>(null);
  const [pricing, setPricing] = useState(false);

  const week = weekDays(day);
  const month = day.slice(0, 7);
  const days = view === "month" ? monthDays(day) : week;
  const blocks = useWorkBlocks(days[0], days[days.length - 1], allowed);
  const totals = useWorkTotals(allowed);
  const rates = useWorkRates(allowed);
  const colors = useWorkColors(allowed);
  const budgets = useBudgets(allowed);
  const settings = useBudgetSettings(allowed);

  if (!allowed) return <EmptyState icon={Lock} title="Sin permiso" description="Las horas de trabajo son solo para administradores." />;
  if (totals.isLoading || rates.isLoading || colors.isLoading || budgets.isLoading || settings.isLoading) return <p className="py-8 text-sm text-muted-foreground">Cargando calendario…</p>;
  const failed = totals.error ?? rates.error ?? colors.error ?? budgets.error ?? blocks.error;
  if (failed) return <EmptyState icon={CircleDollarSign} title="No se pudieron cargar las horas" description={failed.message} />;

  const allBudgets = budgets.data ?? [];
  const byId = new Map(allBudgets.map((b) => [b.id, b]));
  const allTotals = totals.data ?? [];
  const allRates = rates.data ?? [];
  const allColors = colors.data ?? [];
  const people = workPeople(settings.data?.responsibles ?? [], allRates, allTotals, profile);
  const person = defaultPerson(people, picked, profile);
  const rate = allRates.find((r) => r.person === person);
  const active = activeId ? byId.get(activeId) : undefined;
  const own = (blocks.data ?? []).filter((b) => b.person === person);
  /** Lo que se cuenta: en el mes, sin los días de los otros meses que completan las semanas */
  const counted = view === "month" ? own.filter((b) => b.work_date.startsWith(month)) : own;
  const count = countBlocks(counted);
  const isNow = view === "month" ? month === today().slice(0, 7) : week.includes(today());
  const period = view === "month" ? `en ${dayText(day, "MMMM")}` : isNow ? "esta semana" : "esa semana";
  const lastDate = (id: string) => allTotals.reduce((a, t) => (t.budget_id === id && t.last_date > a ? t.last_date : a), "");
  const recent = allBudgets.filter((b) => lastDate(b.id)).sort((a, b) => lastDate(b.id).localeCompare(lastDate(a.id))).slice(0, RECENT);
  const colorFor = (b: WorkBlock) => colorOf(b.budget_id, allColors);
  const nameFor = (b: WorkBlock) => blockName(b, byId);

  /** La primera vez que se marca un presupuesto se le da un color que no use otro */
  async function create(input: WorkBlockInput) {
    if (input.budget_id && !allColors.some((c) => c.budget_id === input.budget_id)) await repo.setWorkColor(input.budget_id, nextColor(allColors));
    return repo.createWorkBlock(input);
  }

  /** Lo que se arrastró en el calendario: con un presupuesto elegido queda marcado directamente */
  async function paint(date: string, from: number, to: number) {
    if (!active) return setEditing({ work_date: date, start_min: from, end_min: to });
    const made: { block?: WorkBlock } = {};
    const ok = await run(async () => {
      made.block = await create({
        person, work_date: date, start_min: from, end_min: to, budget_id: active.id, title: budgetName(active),
        hourly_cost: rate?.hourly_cost ?? null, currency: rate?.currency ?? "UYU", notes: "",
      });
    });
    if (!ok) return;
    toast.success(`${hoursText(to - from)} en ${budgetName(active)}`, {
      action: { label: "Deshacer", onClick: () => void run(() => repo.deleteWorkBlock(made.block!.id), "Horas borradas") },
    });
  }

  /** "+ Horas": una hora libre del día que se ve, desde las 9 */
  function addHours() {
    const date = phone || week.includes(today()) === false || view === "month" ? day : today();
    const dayBlocks = own.filter((b) => b.work_date === date);
    for (let at = 9 * 60; at < 1440; at += 30) {
      const gap = freeGap(dayBlocks, at);
      if (gap) return setEditing({ work_date: date, start_min: at, end_min: Math.min(gap.to, at + 60) });
    }
    setEditing({ work_date: date, start_min: 9 * 60, end_min: 10 * 60 });
  }

  function choosePerson(name: string) {
    setPicked(name);
    try {
      localStorage.setItem(PERSON_KEY, name);
    } catch {
      /* sin almacenamiento: vale para esta vez */
    }
  }

  const step = (n: 1 | -1) => setDay(view === "month" ? shiftMonths(day, n) : shiftDays(day, n * 7));
  const title = view === "month" ? dayText(day, "MMMM 'de' yyyy") : phone ? dayText(day, "d 'de' MMMM") : weekText(week);

  return (
    <>
      <PageHeader
        title="Horas de trabajo"
        description={<span className="tabular-nums">{person} · {hoursText(count.minutes)} {period}{costText(count) !== "—" && ` · ${costText(count)}`}</span>}
        actions={
          <>
            {people.length > 1 && (
              <SimpleSelect value={person} onChange={choosePerson} options={people.map((p) => ({ value: p, label: p }))} className="w-44" aria-label="Horas de" />
            )}
            <Button variant="outline" onClick={() => setPricing(true)}><CircleDollarSign /> {rateText(rate) ?? "Costo por hora"}</Button>
            <Button onClick={addHours}><Plus /> Horas</Button>
          </>
        }
      />

      <PaintBar
        recent={recent}
        budgets={allBudgets}
        colors={allColors}
        active={active}
        minutesIn={(b) => countBlocks(counted.filter((x) => x.budget_id === b.id)).minutes}
        onActive={(b) => setActiveId(b?.id ?? null)}
        onColor={(b, color) => void run(() => repo.setWorkColor(b.id, color))}
      />

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button size="icon-sm" variant="outline" aria-label={view === "month" ? "Mes anterior" : "Semana anterior"} onClick={() => step(-1)}><ChevronLeft /></Button>
          <Button size="icon-sm" variant="outline" aria-label={view === "month" ? "Mes siguiente" : "Semana siguiente"} onClick={() => step(1)}><ChevronRight /></Button>
          <Button size="sm" variant="ghost" disabled={isNow && (!phone || day === today())} onClick={() => setDay(today())}>Hoy</Button>
        </div>
        <h2 className="text-sm font-medium first-letter:uppercase">{title}</h2>
        <div className="ml-auto flex rounded-lg border p-0.5" role="group" aria-label="Ver por">
          {(["week", "month"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn("rounded-md px-3 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", view === v ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {v === "month" ? "Mes" : phone ? "Día" : "Semana"}
            </button>
          ))}
        </div>
      </div>

      {view === "month" ? (
        <WorkMonth days={days} month={month} blocks={own} colorFor={colorFor} nameFor={nameFor} onDay={(d) => { setDay(d); setView("week"); }} />
      ) : (
        <>
          {phone && (
            <div className="mb-2 grid grid-cols-7 gap-1" role="group" aria-label="Día">
              {week.map((d) => {
                const minutes = countBlocks(own.filter((b) => b.work_date === d)).minutes;
                return (
                  <button
                    key={d}
                    type="button"
                    data-pick-day={d}
                    aria-pressed={d === day}
                    aria-label={`${dayText(d, "EEEE d")}: ${minutes ? hoursText(minutes) : "sin horas"}`}
                    onClick={() => setDay(d)}
                    className={cn(
                      "grid justify-items-center rounded-lg border py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      d === day ? "border-primary bg-primary text-primary-foreground" : d === today() && "border-primary",
                    )}
                  >
                    <span className="capitalize opacity-80">{dayText(d, "EEEEE")}</span>
                    <span className="text-sm font-semibold tabular-nums">{dayText(d, "d")}</span>
                    <span className="h-3.5 text-[10px] leading-3.5 tabular-nums">{minutes ? `${Math.round((minutes / 60) * 10) / 10} h`.replace(".", ",") : ""}</span>
                  </button>
                );
              })}
            </div>
          )}
          <WorkGrid
            days={phone ? [day] : week}
            blocks={own}
            disabled={!blocks.data}
            paint={active ? colorOf(active.id, allColors) : NO_BUDGET_COLOR}
            colorFor={colorFor}
            nameFor={nameFor}
            onPaint={(d, from, to) => void paint(d, from, to)}
            onPick={(d, from, to) => setEditing({ work_date: d, start_min: from, end_min: to })}
            onOpen={setEditing}
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {phone
              ? "Tocá un horario vacío para marcar horas, y lo marcado para cambiarlo o borrarlo."
              : active
                ? "Arrastrá sobre el calendario y queda marcado con ese color. Hacé clic en lo marcado para cambiarlo o borrarlo."
                : "Elegí un presupuesto y arrastrá sobre el calendario para marcar las horas. Con un clic en un horario vacío las cargás con más detalle."}
          </p>
        </>
      )}

      <WorkCount blocks={counted} totals={allTotals} budgets={byId} person={person} period={period} colorFor={colorFor} />

      {editing && (
        <WorkDialog
          block={"id" in editing ? editing : null}
          start={{ person, work_date: editing.work_date, start_min: editing.start_min, end_min: editing.end_min, budget_id: active?.id ?? null, title: "" }}
          people={people}
          budgets={allBudgets}
          rates={allRates}
          onSave={async (input) => {
            if ("id" in editing) {
              if (input.budget_id && !allColors.some((c) => c.budget_id === input.budget_id)) await repo.setWorkColor(input.budget_id, nextColor(allColors));
              return repo.updateWorkBlock(editing.id, input);
            }
            await create(input);
            // Lo próximo que se arrastre va en el mismo presupuesto
            if (input.budget_id) setActiveId(input.budget_id);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {pricing && <RatesDialog people={people} rates={allRates} totals={allTotals} onClose={() => setPricing(false)} />}
    </>
  );
}
