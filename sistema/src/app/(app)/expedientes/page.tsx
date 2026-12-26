"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ChevronDown, FolderOpen, Hourglass, Lock, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { Filters } from "@/components/common/filters";
import { PageHeader } from "@/components/common/page-header";
import { SimpleSelect } from "@/components/common/simple-select";
import { ContactLinks } from "@/components/permits/contact-links";
import { PermitFileDialog } from "@/components/permits/permit-file-dialog";
import {
  clientOfPermit, daysLabel, daysStill, isQuiet, lastMove, OFFICE_OPTIONS, PERMIT_OFFICES, PERMIT_TASKS, QUIET_DAYS, TASK_OPTIONS, TASK_ROW_COLOR,
} from "@/components/permits/permit-status";
import { useAction, useBudgets, useClients, usePermitFiles, useProjects, useRepo, useSession } from "@/lib/data/hooks";
import { formatDate, matches } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { Client, PermitFile, PermitOffice, PermitTask } from "@/lib/types";
import { usePhone } from "@/lib/use-phone";
import { cn } from "@/lib/utils";

const NONE = "sin-definir";
const OFFICE_FILTER = [{ value: "", label: "Todas las oficinas" }, ...OFFICE_OPTIONS, { value: NONE, label: "Sin oficina" }];
const TASK_FILTER = [{ value: "", label: "Todas las tareas" }, ...TASK_OPTIONS, { value: NONE, label: "Sin tarea" }];

/** Por número de presupuesto, como números y el más alto arriba; los que no tienen, al final */
function byNumber(a: PermitFile, b: PermitFile) {
  if (!a.budget_number !== !b.budget_number) return a.budget_number ? -1 : 1;
  return b.budget_number.localeCompare(a.budget_number, "es", { numeric: true }) || b.created_at.localeCompare(a.created_at);
}

/** Expedientes: como la lista de presupuestos, con el estado (oficina y tarea) para cambiar ahí mismo */
export default function PermitFilesPage() {
  const repo = useRepo();
  const { run } = useAction();
  const { profile } = useSession();
  const allowed = can.viewFinances(profile);
  const files = usePermitFiles(allowed);
  const budgets = useBudgets(allowed);
  const clients = useClients();
  const projects = useProjects();
  const [query, setQuery] = useState("");
  const [office, setOffice] = useState("");
  const [task, setTask] = useState("");
  const [onlyQuiet, setOnlyQuiet] = useState(false);
  const [editing, setEditing] = useState<{ file: PermitFile | null; key: number } | null>(null);
  const [deleting, setDeleting] = useState<PermitFile | null>(null);
  // Desde el buscador de arriba se entra con ?ver=<id>: se abre ese expediente
  const viewing = useSearchParams().get("ver");
  const phone = usePhone();

  if (!allowed) return <EmptyState icon={Lock} title="Sin permiso" description="Los expedientes son solo para administradores." />;

  const all = [...(files.data ?? [])].sort(byNumber);
  const quietCount = all.filter((f) => isQuiet(f)).length;
  const rows = all.filter((f) =>
    (!office || (office === NONE ? !f.office : f.office === office))
    && (!task || (task === NONE ? !f.task : f.task === task))
    && (!onlyQuiet || isQuiet(f))
    && matches(query, f.budget_number, f.padron, f.client_name, f.service, f.file_number, f.notes));
  const clientOf = (f: PermitFile) => clientOfPermit(f, clients.data ?? [], budgets.data ?? [], projects.data ?? []);
  const label = (f: PermitFile) => f.file_number || f.client_name || "el expediente";
  const linked = files.data?.find((f) => f.id === viewing);
  const open = editing ?? (linked ? { file: linked, key: linked.id } : null);
  const close = () => {
    setEditing(null);
    if (viewing) window.history.replaceState(null, "", window.location.pathname);
  };
  const clearFilters = () => {
    setOffice("");
    setTask("");
    setOnlyQuiet(false);
  };
  const change = (f: PermitFile, patch: Partial<Pick<PermitFile, "office" | "task">>) => run(() => repo.updatePermitFile(f.id, patch));

  // Lo que comparten la tabla y las tarjetas
  const officeMenu = (f: PermitFile) => (
    <ChoiceCell
      value={f.office}
      labels={PERMIT_OFFICES}
      ariaLabel={`Cambiar oficina de ${label(f)}`}
      onChange={(v) => change(f, { office: v as PermitOffice | null })}
    />
  );
  const taskMenu = (f: PermitFile) => (
    <ChoiceCell
      value={f.task}
      labels={PERMIT_TASKS}
      ariaLabel={`Cambiar tarea de ${label(f)}`}
      onChange={(v) => change(f, { task: v as PermitTask | null })}
    />
  );
  const moreMenu = (f: PermitFile) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size={phone ? "icon" : "icon-sm"} variant="ghost" aria-label={`Más opciones de ${label(f)}`} title="Editar o eliminar"><MoreHorizontal /></Button>}
      />
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuItem onClick={() => setEditing({ file: f, key: Date.now() })}><Pencil /> Editar</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(f)}><Trash2 /> Eliminar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <>
      <PageHeader
        title="Expedientes"
        description={`${rows.length} de ${all.length} expedientes`}
        actions={<Button onClick={() => setEditing({ file: null, key: Date.now() })}><Plus /> Expediente</Button>}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 md:w-72 md:flex-none">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Número, padrón, cliente, expediente…" className="pl-8 text-ellipsis" aria-label="Buscar expedientes" />
        </div>
        <Filters count={[office, task, onlyQuiet].filter(Boolean).length} onClear={clearFilters} result={rows.length === 1 ? "1 expediente" : `${rows.length} expedientes`}>
          <SimpleSelect value={office} onChange={setOffice} options={OFFICE_FILTER} placeholder="Todas las oficinas" className="w-52" aria-label="Filtrar por oficina" />
          <SimpleSelect value={task} onChange={setTask} options={TASK_FILTER} placeholder="Todas las tareas" className="w-56" aria-label="Filtrar por tarea" />
          <Button
            variant={onlyQuiet ? "default" : "outline"}
            aria-pressed={onlyQuiet}
            onClick={() => setOnlyQuiet((v) => !v)}
            title={`Los que no están terminados y llevan más de ${QUIET_DAYS} días sin moverse`}
          >
            <Hourglass /> Quietos ({quietCount})
          </Button>
        </Filters>
        <div className="hidden flex-wrap items-center gap-3 text-xs text-muted-foreground md:ml-auto md:flex" aria-label="Colores">
          {Object.values(TASK_ROW_COLOR).map((c) => (
            <span key={c.label} className="inline-flex items-center gap-1.5"><span className={cn("size-3 rounded-sm", c.swatch)} /> {c.label}</span>
          ))}
        </div>
      </div>

      {files.isLoading ? (
        <p className="py-8 text-sm text-muted-foreground">Cargando expedientes…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={all.length ? "Ningún expediente coincide con la búsqueda" : "Todavía no hay expedientes"}
          action={!all.length && <Button onClick={() => setEditing({ file: null, key: Date.now() })}><Plus /> Expediente</Button>}
        />
      ) : phone ? (
        <ul className="grid gap-2.5" aria-label="Expedientes">
          {rows.map((f) => (
            <PermitCard key={f.id} file={f} client={clientOf(f)} onOpen={() => setEditing({ file: f, key: Date.now() })} office={officeMenu(f)} task={taskMenu(f)} menu={moreMenu(f)} />
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead rowSpan={2}>N.º</TableHead>
                <TableHead rowSpan={2} className="hidden sm:table-cell">Padrón</TableHead>
                <TableHead rowSpan={2}>Cliente</TableHead>
                <TableHead rowSpan={2} className="hidden md:table-cell">Servicio</TableHead>
                <TableHead rowSpan={2}>Expediente</TableHead>
                <TableHead rowSpan={2} className="hidden lg:table-cell">Ingreso</TableHead>
                <TableHead rowSpan={2} className="whitespace-normal min-[1600px]:whitespace-nowrap">Último movimiento</TableHead>
                <TableHead colSpan={2} className="h-8 border-l text-center">Estado</TableHead>
                <TableHead rowSpan={2} className="w-12" />
              </TableRow>
              <TableRow>
                <TableHead className="h-8 border-l">Oficina</TableHead>
                <TableHead className="h-8">Tarea</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((f) => (
                <TableRow key={f.id} data-color={f.task && TASK_ROW_COLOR[f.task] ? f.task : undefined} className={f.task ? TASK_ROW_COLOR[f.task]?.row : undefined}>
                  <TableCell className="font-medium tabular-nums">
                    {f.budget_id && f.budget_number
                      ? <Link href={`/pagos/${f.budget_id}`} className="hover:underline" title="Ver el presupuesto">{f.budget_number}</Link>
                      : f.budget_number || "—"}
                  </TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">{f.padron || "—"}</TableCell>
                  <TableCell className="max-w-40 min-[1600px]:max-w-48">
                    <span className="block truncate">{f.client_name || "—"}</span>
                    <ContactLinks client={clientOf(f)} />
                    {f.notes && <span className="block truncate text-xs text-muted-foreground" title={f.notes}>{f.notes}</span>}
                  </TableCell>
                  <TableCell className="hidden max-w-28 truncate text-muted-foreground md:table-cell min-[1600px]:max-w-48" title={f.service || undefined}>{f.service || "—"}</TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">{f.file_number || "—"}</TableCell>
                  <TableCell className="hidden whitespace-nowrap tabular-nums lg:table-cell">{formatDate(f.entered_on)}</TableCell>
                  <TableCell className="whitespace-nowrap"><LastMove file={f} /></TableCell>
                  <TableCell className="border-l">
                    {officeMenu(f)}
                  </TableCell>
                  <TableCell>
                    {taskMenu(f)}
                  </TableCell>
                  <TableCell className="text-right">
                    {moreMenu(f)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {open && <PermitFileDialog key={open.key} file={open.file} budgets={budgets.data ?? []} onClose={close} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="¿Eliminar el expediente?"
        description={`Se elimina ${deleting ? label(deleting) : "el expediente"}. El presupuesto no se toca. Esta acción no se puede deshacer.`}
        onConfirm={() => run(() => repo.deletePermitFile(deleting!.id), "Expediente eliminado")}
      />
    </>
  );
}

/** En el celular cada expediente es una tarjeta: tocándola se abre, y la oficina y la tarea se cambian ahí mismo */
function PermitCard({ file: f, client, onOpen, office, task, menu }: {
  file: PermitFile;
  client: Client | undefined;
  onOpen: () => void;
  office: React.ReactNode;
  task: React.ReactNode;
  menu: React.ReactNode;
}) {
  return (
    <li
      data-color={f.task && TASK_ROW_COLOR[f.task] ? f.task : undefined}
      className={cn("relative isolate grid gap-2 rounded-xl border p-3 text-sm", (f.task && TASK_ROW_COLOR[f.task]?.row) || "bg-card")}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpen}
          className="text-left font-semibold tabular-nums outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {f.file_number || "Sin n.º de expediente"}
        </button>
        <span className="relative z-10 ml-auto">{menu}</span>
      </div>
      <div className="min-w-0">
        <p className="truncate text-base font-medium">{f.client_name || "Sin cliente"}</p>
        <p className="line-clamp-2 text-muted-foreground">{[f.padron && `Padrón ${f.padron}`, f.service].filter(Boolean).join(" · ") || "—"}</p>
        {f.budget_number && (
          <p className="text-muted-foreground">
            {f.budget_id
              ? <Link href={`/pagos/${f.budget_id}`} className="relative z-10 inline-block py-1 underline underline-offset-2">Presupuesto {f.budget_number}</Link>
              : `Presupuesto ${f.budget_number}`}
          </p>
        )}
        {f.notes && <p className="line-clamp-2 text-xs text-muted-foreground">{f.notes}</p>}
      </div>
      <div className="relative z-10 empty:hidden"><ContactLinks client={client} large /></div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 border-t pt-1 [&_button]:min-h-9 [&_button]:max-w-full [&_dt]:text-xs [&_dt]:text-muted-foreground">
        <dt>Oficina</dt><dd className="relative z-10">{office}</dd>
        <dt>Tarea</dt><dd className="relative z-10">{task}</dd>
        <dt>Último movimiento</dt><dd className="[&>div]:flex [&>div]:items-center [&>div]:gap-2"><LastMove file={f} /></dd>
        <dt>Ingreso</dt><dd className="tabular-nums">{formatDate(f.entered_on)}</dd>
      </dl>
    </li>
  );
}

/** Fecha del último movimiento y hace cuánto; en ámbar si lleva más de 30 días quieto sin estar terminado */
function LastMove({ file }: { file: PermitFile }) {
  const last = lastMove(file);
  const days = daysStill(file);
  if (!last || days === null) return <span className="text-muted-foreground" title="Sin fechas: se ponen al editarlo o al cambiar la oficina o la tarea">—</span>;
  const quiet = isQuiet(file);
  return (
    <div data-quiet={quiet || undefined} title={quiet ? `Lleva más de ${QUIET_DAYS} días sin moverse` : undefined}>
      <span className="block tabular-nums">{formatDate(last)}</span>
      <span className={cn("flex items-center gap-1 text-xs", quiet ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
        {quiet && <Hourglass className="size-3" aria-hidden />}
        {daysLabel(days)}
      </span>
    </div>
  );
}

/** Desplegable dentro de la tabla para elegir la oficina o la tarea (o dejarla sin definir) */
function ChoiceCell({ value, labels, ariaLabel, onChange }: {
  value: string | null;
  labels: Record<string, string>;
  ariaLabel: string;
  onChange: (v: string | null) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={ariaLabel}
            className="inline-flex items-center gap-1 rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className={cn("truncate rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", value ? "bg-muted text-foreground" : "text-muted-foreground")}>
              {value ? labels[value] : "Elegir"}
            </span>
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
          </button>
        }
      />
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuRadioGroup value={value ?? NONE} onValueChange={(v) => { const next = v === NONE ? null : (v as string); if (next !== value) onChange(next); }}>
          {Object.entries(labels).map(([v, l]) => <DropdownMenuRadioItem key={v} value={v} closeOnClick>{l}</DropdownMenuRadioItem>)}
          <DropdownMenuSeparator />
          <DropdownMenuRadioItem value={NONE} closeOnClick>Sin definir</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
