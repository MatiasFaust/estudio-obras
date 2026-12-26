"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowUp, Banknote, Calculator, ChevronDown, Copy, Download, FileText, FileUp, HardDriveUpload, History, Lock, MoreHorizontal, NotebookPen, Pencil, Plus, Scale, Search, Settings2, Trash2,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { Filters } from "@/components/common/filters";
import { PageHeader } from "@/components/common/page-header";
import { ProgressBar } from "@/components/common/progress-bar";
import { SimpleSelect } from "@/components/common/simple-select";
import { useDeleteBudgetText } from "@/components/budgets/budget-payments";
import { budgetFileName, budgetPdfBlob, downloadBudgetPdf } from "@/components/budgets/budget-pdf";
import { useSaveToDrive } from "@/components/budgets/drive-save";
import { responsibleNames, sameName, toggleResponsible } from "@/components/budgets/form-parts";
import { BUDGET_KINDS, BUDGET_STATUS, BUDGET_STATUS_OPTIONS, BudgetStatusBadge } from "@/components/budgets/budget-status";
import { CalculatorDialog } from "@/components/budgets/calculator-dialog";
import { budgetCopy, money } from "@/components/budgets/budget-text";
import { ImportBudgetsDialog } from "@/components/budgets/import-budgets-dialog";
import { ManualBudgetForm } from "@/components/budgets/manual-budget-form";
import { budgetPaymentTarget, PaymentDialog, type PaymentChoice } from "@/components/payments/payment-dialogs";
import { budgetPayments } from "@/components/payments/summary";
import { MONTHS } from "@/lib/constants";
import { useAction, useBudgets, useBudgetSettings, useClients, useFinances, usePayments, useProjects, useRepo, useSession } from "@/lib/data/hooks";
import { formatDate, formatMoney, matches } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { Budget, BudgetStatus } from "@/lib/types";
import { usePhone } from "@/lib/use-phone";
import { cn } from "@/lib/utils";

const STATUS_FILTER = [{ value: "", label: "Todos los estados" }].concat(BUDGET_STATUS_OPTIONS);
const KIND_FILTER = [{ value: "", label: "Todos los tipos" }].concat(
  Object.entries(BUDGET_KINDS).map(([value, k]) => ({ value, label: k.label })),
);
const MONTH_FILTER = [{ value: "", label: "Todos los meses" }].concat(
  MONTHS.map((label, i) => ({ value: String(i + 1).padStart(2, "0"), label })),
);
const DAY_FILTER = [{ value: "", label: "Todos los días" }].concat(
  Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1).padStart(2, "0"), label: String(i + 1) })),
);

const ORDER = [{ value: "desc", label: "N.º: de mayor a menor" }, { value: "asc", label: "N.º: de menor a mayor" }];
const TOOLS = [
  { href: "/pagos/plantilla", label: "Plantilla", icon: Settings2 },
  { href: "/pagos/historial", label: "Historial de pagos", icon: History },
  { href: "/pagos/balance", label: "Balance", icon: Scale },
];

/** Por número, como números ("999" antes que "2094"); los que no tienen número van siempre al final */
function byNumber(a: Budget, b: Budget, asc: boolean) {
  if (!a.number !== !b.number) return a.number ? -1 : 1;
  return (asc ? 1 : -1) * a.number.localeCompare(b.number, "es", { numeric: true }) || b.issued_on.localeCompare(a.issued_on);
}

/** Presupuestos: lista de todos los presupuestos del estudio y creador */
export default function BudgetsPage() {
  const router = useRouter();
  const repo = useRepo();
  const { run } = useAction();
  const { profile } = useSession();
  const allowed = can.viewFinances(profile);
  const budgets = useBudgets(allowed);
  const settings = useBudgetSettings(allowed);
  const projects = useProjects();
  const clients = useClients();
  const finances = useFinances(allowed);
  const payments = usePayments(allowed);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [numberAsc, setNumberAsc] = useState(false);
  // Filtros por fecha del presupuesto
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");
  // Ventana de "+ Presupuesto": primero se elige el tipo; el manual se completa ahí mismo
  const [creating, setCreating] = useState<null | "choose" | "manual">(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Ventana de "Registrar pago" (la clave la reinicia cada vez que se abre)
  const [paying, setPaying] = useState<number | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<Budget | null>(null);
  const deleteText = useDeleteBudgetText(deleting?.id);
  const drive = useSaveToDrive();
  const phone = usePhone();

  const projectById = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p])), [projects.data]);

  if (!allowed) {
    return <EmptyState icon={Lock} title="Sin permiso" description="Los presupuestos son solo para administradores." />;
  }

  const all = [...(budgets.data ?? [])].sort((a, b) => byNumber(a, b, numberAsc));
  const yearFilter = [{ value: "", label: "Todos los años" }].concat(
    [...new Set(all.map((b) => b.issued_on.slice(0, 4)))].sort().reverse().map((y) => ({ value: y, label: y })),
  );
  const rows = all.filter((b) => {
    const p = b.project_id ? projectById.get(b.project_id) : undefined;
    const [y, m, d] = b.issued_on.split("-");
    return (!status || b.status === status) && (!kind || b.kind === kind)
      && (!year || y === year) && (!month || m === month) && (!day || d === day)
      && matches(query, b.number, b.client_name, b.padron, b.service, b.address, b.responsible, p?.name, p?.code);
  });

  async function download(b: Budget) {
    if (!settings.data) return;
    setBusy(b.id);
    try {
      await downloadBudgetPdf(b, settings.data);
    } finally {
      setBusy(null);
    }
  }

  async function saveToDrive(b: Budget) {
    const t = settings.data;
    if (t) await drive.save(budgetFileName(b), () => budgetPdfBlob(b, t));
  }

  // Avance de pago (ver budgetPayments): con obra, lo cobrado en la obra; sin obra, sus propios pagos
  const paymentsOf = (b: Budget) => budgetPayments(b, finances.data ?? [], payments.data ?? []);
  const paidPercent = (b: Budget) => paymentsOf(b).summary.percent ?? 0;

  // Presupuestos a los que se les puede registrar un pago (a dónde va: budgetPaymentTarget)
  const paymentChoices: PaymentChoice[] = all
    .filter((b) => b.status !== "rechazado")
    .map((b) => {
      const p = b.project_id ? projectById.get(b.project_id) : undefined;
      const { finance, hasAgreement, summary: s } = paymentsOf(b);
      return {
        value: b.id,
        label: `${b.number || "Sin número"} · ${b.client_name || "Sin cliente"}${p ? ` (${p.name})` : ""}`,
        hint: s.agreed !== null ? `${hasAgreement ? "Monto acordado de la obra" : "Honorarios"} ${formatMoney(s.agreed, s.currency)} · cobrado ${s.percent ?? 0} %` : undefined,
        target: budgetPaymentTarget(b, finance),
      };
    });

  function clearFilters() {
    for (const set of [setStatus, setKind, setYear, setMonth, setDay]) set("");
  }

  const label = (b: Budget) => (b.number ? `Presupuesto ${b.number}` : "Presupuesto");

  /** Copia del presupuesto (sin número y pendiente), que se abre para completarla */
  async function duplicate(b: Budget) {
    const result: { copy?: Budget } = {};
    const ok = await run(async () => {
      result.copy = await repo.createBudget(budgetCopy(b));
    }, `${label(b)} duplicado: poné el número de la copia`);
    if (ok && result.copy) router.push(`/pagos/${result.copy.id}`);
  }

  const changeStatus = (b: Budget, next: BudgetStatus) =>
    next !== b.status && run(() => repo.updateBudget(b.id, { status: next }), `${label(b)}: ${BUDGET_STATUS[next].label}`);

  /** "⋯" de cada presupuesto; en la tabla el PDF tiene su propio botón */
  const moreMenu = (b: Budget, withPdf = false) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button size={withPdf ? "icon" : "icon-sm"} variant="ghost" aria-label={`Más opciones de ${b.number || "presupuesto"}`} title="Duplicar o eliminar">
            <MoreHorizontal />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-44">
        {withPdf && b.kind === "membretado" && (
          <DropdownMenuItem disabled={busy === b.id || !settings.data} onClick={() => download(b)}><Download /> Descargar PDF</DropdownMenuItem>
        )}
        {b.kind === "membretado" && drive.supported && (
          <DropdownMenuItem disabled={!settings.data} onClick={() => saveToDrive(b)}><HardDriveUpload /> Guardar en Drive</DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => duplicate(b)}><Copy /> Duplicar</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(b)}><Trash2 /> Eliminar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <>
      <PageHeader
        title="Presupuestos"
        description={`${rows.length} de ${all.length} presupuestos`}
        actions={
          <>
            {phone ? (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button size="icon" variant="outline" className="order-last" aria-label="Más herramientas de presupuestos"><MoreHorizontal /></Button>} />
                <DropdownMenuContent align="start" className="w-52">
                  <DropdownMenuItem onClick={() => setCalcOpen(true)}><Calculator /> Calculadora</DropdownMenuItem>
                  {TOOLS.map((t) => <DropdownMenuItem key={t.href} render={<Link href={t.href} />}><t.icon /> {t.label}</DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <>
                <Button variant="outline" onClick={() => setCalcOpen(true)}><Calculator /> Calculadora</Button>
                {TOOLS.map((t) => <Link key={t.href} href={t.href} className={buttonVariants({ variant: "outline" })}><t.icon /> {t.label}</Link>)}
              </>
            )}
            <Button variant="outline" disabled={!paymentChoices.length} onClick={() => setPaying(Date.now())}><Banknote /> Registrar pago</Button>
            <Button onClick={() => setCreating("choose")}><Plus /> Presupuesto</Button>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 md:w-72 md:flex-none">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Número, cliente, padrón, responsable…" className="pl-8 text-ellipsis" aria-label="Buscar presupuestos" />
        </div>
        <Filters count={[status, kind, year, month, day].filter(Boolean).length} onClear={clearFilters} result={rows.length === 1 ? "1 presupuesto" : `${rows.length} presupuestos`}>
          <SimpleSelect value={status} onChange={setStatus} options={STATUS_FILTER} placeholder="Todos los estados" className="w-44" aria-label="Filtrar por estado" />
          <SimpleSelect value={kind} onChange={setKind} options={KIND_FILTER} placeholder="Todos los tipos" className="w-52" aria-label="Filtrar por tipo" />
          <SimpleSelect value={year} onChange={setYear} options={yearFilter} placeholder="Todos los años" className="w-36" aria-label="Filtrar por año" />
          <SimpleSelect value={month} onChange={setMonth} options={MONTH_FILTER} placeholder="Todos los meses" className="w-38" aria-label="Filtrar por mes" />
          <SimpleSelect value={day} onChange={setDay} options={DAY_FILTER} placeholder="Todos los días" className="w-34" aria-label="Filtrar por día" />
          {phone && <SimpleSelect value={numberAsc ? "asc" : "desc"} onChange={(v) => setNumberAsc(v === "asc")} options={ORDER} aria-label="Ordenar" />}
        </Filters>
      </div>

      {budgets.isLoading || projects.isLoading || finances.isLoading || payments.isLoading ? (
        <p className="py-8 text-sm text-muted-foreground">Cargando presupuestos…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={all.length ? "Ningún presupuesto coincide con la búsqueda" : "Todavía no hay presupuestos"}
          action={!all.length && <Button onClick={() => setCreating("choose")}><Plus /> Presupuesto</Button>}
        />
      ) : phone ? (
        <ul className="grid gap-2.5" aria-label="Presupuestos">
          {rows.map((b) => (
            <BudgetCard
              key={b.id}
              budget={b}
              project={b.project_id ? projectById.get(b.project_id)?.name : undefined}
              percent={paidPercent(b)}
              responsibles={settings.data?.responsibles ?? []}
              onStatus={(next) => changeStatus(b, next)}
              menu={moreMenu(b, true)}
            />
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead aria-sort={numberAsc ? "ascending" : "descending"}>
                  <button
                    type="button"
                    onClick={() => setNumberAsc((v) => !v)}
                    title={numberAsc ? "Ordenar de mayor a menor" : "Ordenar de menor a mayor"}
                    className="inline-flex items-center gap-1 rounded-sm outline-none hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    N.º {numberAsc ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
                  </button>
                </TableHead>
                <TableHead className="hidden sm:table-cell">Padrón</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead className="hidden md:table-cell">Servicio</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="hidden w-28 sm:table-cell">Avance</TableHead>
                <TableHead className="hidden sm:table-cell">Responsables</TableHead>
                <TableHead className="text-right">Honorarios</TableHead>
                <TableHead className="w-28" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>
                    <Link href={`/pagos/${b.id}`} className="font-medium hover:underline">{b.number || "Sin número"}</Link>
                    <span className="block text-xs text-muted-foreground">{BUDGET_KINDS[b.kind].short}</span>
                    <span className="block text-xs text-muted-foreground">{formatDate(b.issued_on)}</span>
                  </TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">{b.padron || "—"}</TableCell>
                  <TableCell className="max-w-40">
                    <span className="block truncate">{b.client_name || "—"}</span>
                    {b.project_id && projectById.get(b.project_id) && (
                      <span className="block truncate text-xs text-muted-foreground">{projectById.get(b.project_id)!.name}</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden max-w-28 truncate text-muted-foreground md:table-cell" title={b.service || undefined}>{b.service || "—"}</TableCell>
                  <TableCell>
                    <StatusMenu budget={b} onChange={(next) => changeStatus(b, next)} />
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <PaymentProgress budget={b} percent={paidPercent(b)} />
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <ResponsibleCell budget={b} options={settings.data?.responsibles ?? []} />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">{b.price !== null ? money(b.price, b.currency) : "—"}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-0.5">
                      {b.kind === "membretado" && (
                        <Button size="icon-sm" variant="outline" disabled={busy === b.id || !settings.data} onClick={() => download(b)} aria-label={`Descargar PDF de ${b.number || "presupuesto"}`} title="Descargar PDF">
                          <Download />
                        </Button>
                      )}
                      <Link href={`/pagos/${b.id}`} className={buttonVariants({ size: "icon-sm", variant: "ghost" })} aria-label={`Editar ${b.number || "presupuesto"}`} title="Editar">
                        <Pencil />
                      </Link>
                      {moreMenu(b)}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {paying && <PaymentDialog key={paying} choices={paymentChoices} onClose={() => setPaying(null)} />}
      {drive.dialog}
      <ImportBudgetsDialog open={importing} onOpenChange={setImporting} existing={all} />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`¿Eliminar ${deleting?.number ? `el presupuesto ${deleting.number}` : "el presupuesto"}?`}
        description={deleteText}
        onConfirm={() => run(() => repo.deleteBudget(deleting!.id), "Presupuesto eliminado")}
      />

      <CalculatorDialog
        open={calcOpen}
        onOpenChange={setCalcOpen}
        settings={settings.data}
        projects={projects.data ?? []}
        clients={clients.data ?? []}
      />

      <Dialog open={creating !== null} onOpenChange={(o) => !o && setCreating(null)}>
        <DialogContent className={creating === "manual" ? "max-h-[92dvh] overflow-y-auto sm:max-w-lg" : "sm:max-w-lg"}>
          {creating === "manual" ? (
            <>
              <DialogHeader>
                <button type="button" onClick={() => setCreating("choose")} className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                  <ArrowLeft className="size-3.5" /> Volver
                </button>
                <DialogTitle>Presupuesto manual con costo fijo</DialogTitle>
                <DialogDescription>Para registrar un importe ya acordado. No genera PDF.</DialogDescription>
              </DialogHeader>
              {settings.data && (
                <ManualBudgetForm
                  settings={settings.data}
                  projects={projects.data ?? []}
                  clients={clients.data ?? []}
                  onSaved={() => setCreating(null)}
                  onCancel={() => setCreating(null)}
                />
              )}
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Nuevo presupuesto</DialogTitle>
                <DialogDescription>¿Qué tipo de presupuesto querés hacer?</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <ChoiceButton
                  icon={FileText}
                  title="Presupuesto con hoja membretada"
                  description="Con la hoja del estudio: descripción del trabajo, honorarios y condiciones de pago. Se puede ver, descargar en PDF e imprimir."
                  onClick={() => {
                    setCreating(null);
                    router.push("/pagos/nuevo");
                  }}
                />
                <ChoiceButton
                  icon={NotebookPen}
                  title="Presupuesto manual con costo fijo"
                  description="Cliente, servicio y honorarios ya acordados. Queda registrado en la tabla, sin PDF."
                  onClick={() => setCreating("manual")}
                />
                <ChoiceButton
                  icon={FileUp}
                  title="Subir presupuestos en PDF"
                  description="Los que ya tenés en la compu: elegí muchos juntos, el sistema los lee y los carga."
                  onClick={() => {
                    setCreating(null);
                    setImporting(true);
                  }}
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Estado del presupuesto, para cambiarlo desde la lista */
function StatusMenu({ budget: b, onChange, className }: { budget: Budget; onChange: (next: BudgetStatus) => void; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button type="button" className={cn("inline-flex items-center gap-0.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} aria-label={`Cambiar estado de ${b.number || "presupuesto"}`}>
            <BudgetStatusBadge status={b.status} />
            <ChevronDown className="size-3 text-muted-foreground" />
          </button>
        }
      />
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuRadioGroup value={b.status} onValueChange={(v) => onChange(v as BudgetStatus)}>
          {BUDGET_STATUS_OPTIONS.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value} closeOnClick>{o.label}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** En el celular cada presupuesto es una tarjeta: tocándola se abre, y lo demás se cambia ahí mismo */
function BudgetCard({ budget: b, project, percent, responsibles, onStatus, menu }: {
  budget: Budget;
  project: string | undefined;
  percent: number;
  responsibles: string[];
  onStatus: (next: BudgetStatus) => void;
  menu: React.ReactNode;
}) {
  return (
    <li className="relative isolate grid gap-2 rounded-xl border bg-card p-3 text-sm">
      <div className="flex items-center gap-3">
        <Link
          href={`/pagos/${b.id}`}
          className="font-semibold tabular-nums outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {b.number || "Sin número"}
        </Link>
        <StatusMenu budget={b} onChange={onStatus} className="relative z-10 h-9" />
        <span className="relative z-10 ml-auto">{menu}</span>
      </div>
      <div className="min-w-0">
        <p className="truncate text-base font-medium">{b.client_name || "Sin cliente"}</p>
        <p className="line-clamp-2 text-muted-foreground">{[b.padron && `Padrón ${b.padron}`, b.service].filter(Boolean).join(" · ") || "—"}</p>
        {project && <p className="truncate text-xs text-muted-foreground">{project}</p>}
      </div>
      <div className="flex items-center justify-between gap-3">
        {b.status !== "rechazado" && <PaymentProgress budget={b} percent={percent} className="relative z-10 flex h-9 w-36 items-center" />}
        <span className="ml-auto font-medium whitespace-nowrap tabular-nums">{b.price !== null ? money(b.price, b.currency) : "—"}</span>
      </div>
      <div className="flex items-center justify-between gap-3 border-t pt-1 text-xs text-muted-foreground">
        <span className="relative z-10 min-w-0"><ResponsibleCell budget={b} options={responsibles} compact /></span>
        <span className="shrink-0">{BUDGET_KINDS[b.kind].short} · {formatDate(b.issued_on)}</span>
      </div>
    </li>
  );
}

/** Responsables desde la lista: pestaña para marcar quién se encarga (se pueden marcar varios) */
function ResponsibleCell({ budget: b, options, compact = false }: { budget: Budget; options: string[]; compact?: boolean }) {
  const repo = useRepo();
  const { run } = useAction();
  // Lo marcado se guarda al cerrar la pestaña: así se marcan varios de una, con un solo guardado
  const [marked, setMarked] = useState<string | null>(null);
  const value = marked ?? b.responsible;
  const names = responsibleNames(value);
  // También los nombres escritos a mano en el presupuesto, para poder sacarlos
  const people = [...options, ...names.filter((n) => !options.some((o) => sameName(o, n)))];

  async function saveOnClose(open: boolean) {
    if (open || marked === null) return;
    if (marked !== b.responsible) await run(() => repo.updateBudget(b.id, { responsible: marked }));
    setMarked(null);
  }

  return (
    <DropdownMenu onOpenChange={saveOnClose}>
      <DropdownMenuTrigger
        render={
          <button type="button" className={cn("inline-flex items-center gap-1 rounded-sm text-left text-xs outline-none hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring", compact && "h-9 max-w-full")} aria-label={`Cambiar responsables de ${b.number || "presupuesto"}`}>
            {compact ? (
              <span className={cn("truncate", names.length && "text-foreground")}>{names.join(", ") || "Elegir responsables"}</span>
            ) : names.length ? (
              <span className="grid">{names.map((n) => <span key={n} className="whitespace-nowrap">{n}</span>)}</span>
            ) : (
              <span className="text-muted-foreground">Elegir</span>
            )}
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
          </button>
        }
      />
      <DropdownMenuContent align="start" className="w-52">
        {people.length === 0 ? (
          <p className="px-1.5 py-1 text-xs text-muted-foreground">Cargá las personas en Plantilla → Responsables.</p>
        ) : people.map((person) => (
          <DropdownMenuCheckboxItem key={person} checked={names.some((n) => sameName(n, person))} onCheckedChange={() => setMarked(toggleResponsible(value, person))}>
            {person}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Barrita de cuánto se cobró; lleva a los pagos del presupuesto (sección "Pagos" de su página) */
function PaymentProgress({ budget: b, percent, className }: { budget: Budget; percent: number; className?: string }) {
  if (b.status === "rechazado") return <span className="text-muted-foreground">—</span>;
  return (
    <Link
      href={`/pagos/${b.id}#pagos`}
      className={cn("block w-24 rounded-sm outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring", className)}
      aria-label={`Pagos de ${b.number || "presupuesto"}: ${percent}% cobrado`}
      title="Ver y registrar los pagos"
    >
      <ProgressBar value={percent} className="w-full" />
    </Link>
  );
}

function ChoiceButton({
  icon: Icon, title, description, onClick,
}: { icon: React.ElementType; title: string; description: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-start gap-3 rounded-lg border bg-card p-3 text-left transition-colors outline-none hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary"><Icon className="size-4.5" /></span>
      <span className="grid gap-0.5">
        <span className="font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}
