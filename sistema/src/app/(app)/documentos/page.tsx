"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ClipboardCheck, Copy, Lock, MoreHorizontal, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ProgressBar } from "@/components/common/progress-bar";
import { checklistCopy, checklistProgress, printSheet } from "@/components/documents/checklist";
import { ChecklistSheet } from "@/components/documents/checklist-sheet";
import { useAction, useChecklists, useRepo, useSession } from "@/lib/data/hooks";
import { formatDate, matches } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { Checklist } from "@/lib/types";

/** Documentos: las check lists del estudio, para crear, guardar e imprimir */
export default function DocumentsPage() {
  const repo = useRepo();
  const router = useRouter();
  const { run } = useAction();
  const { profile } = useSession();
  const allowed = can.manageChecklists(profile);
  const lists = useChecklists(allowed);
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<Checklist | null>(null);
  const [printing, setPrinting] = useState<Checklist | null>(null);
  const sheet = useRef<HTMLDivElement>(null);

  if (!allowed) return <EmptyState icon={Lock} title="Sin permiso" description="Los documentos son para el equipo del estudio." />;

  const all = lists.data ?? [];
  const rows = all.filter((c) => matches(query, c.title, c.client_name, c.notes, ...c.items.map((i) => i.text)));
  const newButton = <Link href="/documentos/nueva" className={buttonVariants()}><Plus /> Check list</Link>;

  /** Copia con los mismos renglones sin marcar, que se abre para poner de quién es */
  async function duplicate(c: Checklist) {
    const result: { copy?: Checklist } = {};
    const ok = await run(async () => {
      result.copy = await repo.createChecklist(checklistCopy(c));
    }, "Lista duplicada: poné para qué cliente u obra es");
    if (ok && result.copy) router.push(`/documentos/${result.copy.id}`);
  }

  /** Imprime la hoja de esa lista sin abrirla */
  async function print(c: Checklist) {
    flushSync(() => setPrinting(c));
    try {
      await printSheet(sheet.current);
    } finally {
      setPrinting(null);
    }
  }

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Documentos"
          description={all.length ? `${rows.length} de ${all.length} check lists` : "Check lists para crear, guardar e imprimir."}
          actions={newButton}
        />

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Título, cliente u obra, ítem…" className="pl-8" aria-label="Buscar check lists" />
          </div>
        </div>

        {lists.isLoading ? (
          <p className="py-8 text-sm text-muted-foreground">Cargando documentos…</p>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title={all.length ? "Ninguna lista coincide con la búsqueda" : "Todavía no hay check lists"}
            description={all.length ? undefined : "Armá una lista (por ejemplo, los documentos para un permiso), guardala, marcá lo que ya está y imprimila."}
            action={!all.length && newButton}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lista</TableHead>
                  <TableHead className="hidden sm:table-cell">Cliente u obra</TableHead>
                  <TableHead className="w-36">Avance</TableHead>
                  <TableHead className="hidden md:table-cell">Modificada</TableHead>
                  <TableHead className="w-28" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((c) => {
                  const p = checklistProgress(c.items);
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="max-w-64">
                        <Link href={`/documentos/${c.id}`} className="block truncate font-medium hover:underline">{c.title}</Link>
                        {c.client_name && <span className="block truncate text-xs text-muted-foreground sm:hidden">{c.client_name}</span>}
                      </TableCell>
                      <TableCell className="hidden max-w-48 truncate sm:table-cell" title={c.client_name || undefined}>{c.client_name || "—"}</TableCell>
                      <TableCell>
                        <span className="text-xs text-muted-foreground tabular-nums">{p.total ? `${p.done} de ${p.total}` : "Sin ítems"}</span>
                        {p.total > 0 && <ProgressBar value={p.percent} showLabel={false} className="mt-1" />}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{formatDate(c.updated_at)}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-0.5">
                          <Button size="icon-sm" variant="outline" onClick={() => print(c)} aria-label={`Imprimir ${c.title}`} title="Imprimir">
                            <Printer />
                          </Button>
                          <Link href={`/documentos/${c.id}`} className={buttonVariants({ size: "icon-sm", variant: "ghost" })} aria-label={`Editar ${c.title}`} title="Abrir y editar">
                            <Pencil />
                          </Link>
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={<Button size="icon-sm" variant="ghost" aria-label={`Más opciones de ${c.title}`} title="Duplicar o eliminar"><MoreHorizontal /></Button>}
                            />
                            <DropdownMenuContent align="end" className="w-40">
                              <DropdownMenuItem onClick={() => duplicate(c)}><Copy /> Duplicar</DropdownMenuItem>
                              {can.deleteChecklists(profile) && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem variant="destructive" onClick={() => setDeleting(c)}><Trash2 /> Eliminar</DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          “Duplicar” hace una copia con los mismos ítems sin marcar: sirve para usar una lista como base para cada cliente.
        </p>
      </div>

      {/* Lo que sale al imprimir desde la lista */}
      <div ref={sheet} className="hidden print:block">
        {printing && <ChecklistSheet checklist={printing} />}
      </div>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="¿Eliminar la lista?"
        description={`Se elimina “${deleting?.title ?? ""}”. Esta acción no se puede deshacer.`}
        onConfirm={() => run(() => repo.deleteChecklist(deleting!.id), "Lista eliminada")}
      />
    </>
  );
}
