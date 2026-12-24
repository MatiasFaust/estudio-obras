"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ClipboardCheck, ClipboardCopy, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { checklistCopy, checklistProgress, cleanChecklist, EMPTY_CHECKLIST, newItem } from "@/components/documents/checklist";
import { ChecklistItems } from "@/components/documents/checklist-items";
import { budgetChecklistsKey, pendingChecklistsKey, useAction, useBudgetChecklists, useChecklists, useRepo } from "@/lib/data/hooks";
import type { Budget, BudgetChecklist, BudgetTab, ChecklistItem } from "@/lib/types";
import { PrintTasksButton } from "./print-tasks";

/** Cuánto se espera después del último cambio para guardar solo */
const SAVE_DELAY = 700;

type Draft = { title: string; items: ChecklistItem[] };

/** Lo que se guarda: sin espacios de más ni renglones vacíos */
function cleanDraft({ title, items }: Draft): Draft {
  const c = cleanChecklist({ ...EMPTY_CHECKLIST, title, items });
  return { title: c.title, items: c.items };
}
const keyOf = (d: Draft) => JSON.stringify(cleanDraft(d));
const startFrom = ({ title, items }: Draft): Draft => ({ title, items: items.length ? items : [newItem()] });

/** Lo que hay en pantalla en cada lista abierta (también en las otras pestañas), para imprimir aunque falte guardarse */
const openDrafts = new Map<string, () => Draft>();

/** Las check lists de una pestaña de un presupuesto ("Tareas" si no hay `tab`) */
export function BudgetChecklists({
  budget, tab, onRename, onDelete,
}: {
  budget: Budget;
  tab?: BudgetTab;
  onRename?: () => void;
  onDelete?: () => void;
}) {
  const repo = useRepo();
  const { run, pending } = useAction();
  const all = useBudgetChecklists(budget.id);
  const saved = useChecklists(true);
  const [newId, setNewId] = useState<string | null>(null);
  const lists = (all.data ?? []).filter((l) => l.tab_id === (tab?.id ?? null));

  /** Agrega una lista vacía, o una copia sin marcar de una de Documentos */
  async function add(from: Draft = { title: "", items: [] }, message?: string) {
    await run(async () => {
      const created = await repo.createBudgetChecklist({ budget_id: budget.id, tab_id: tab?.id ?? null, title: from.title, items: from.items });
      // Antes de que se refresquen los datos: así la tarjeta ya aparece con el cursor en el nombre
      setNewId(created.id);
    }, message);
  }

  const addButton = <Button disabled={pending} onClick={() => add()}><Plus /> Lista</Button>;

  return (
    <section className="grid max-w-5xl gap-4" aria-label={`Listas de ${tab?.name ?? "Tareas"}`}>
      <div className="flex flex-wrap items-center gap-2">
        {addButton}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" disabled={pending}><ClipboardCopy /> Traer de Documentos</Button>} />
          <DropdownMenuContent align="start" className="max-h-80 w-72">
            {saved.data?.length ? saved.data.map((c) => (
              <DropdownMenuItem
                key={c.id}
                onClick={() => {
                  const { title, items } = checklistCopy(c);
                  void add({ title, items }, "Lista agregada");
                }}
              >
                <span className="min-w-0">
                  <span className="block truncate">{c.title}</span>
                  {c.client_name && <span className="block truncate text-xs text-muted-foreground">{c.client_name}</span>}
                </span>
              </DropdownMenuItem>
            )) : (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">{saved.isLoading ? "Cargando…" : "Todavía no hay check lists en Documentos."}</p>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {!tab && !!all.data?.length && (
          <PrintTasksButton budget={budget} getLists={() => all.data.map((l) => ({ ...l, ...openDrafts.get(l.id)?.() }))} />
        )}
        {tab && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon" className="ml-auto" aria-label={`Opciones de la pestaña ${tab.name}`} title="Cambiar el nombre o eliminar la pestaña"><MoreHorizontal /></Button>}
            />
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={onRename}><Pencil /> Cambiar nombre</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={onDelete}><Trash2 /> Eliminar pestaña</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {all.isLoading ? (
        <p className="py-8 text-sm text-muted-foreground">Cargando listas…</p>
      ) : all.isError ? (
        <p className="py-8 text-sm text-muted-foreground">No se pudieron cargar las listas.</p>
      ) : lists.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="Todavía no hay listas"
          description="Agregá una lista vacía o traé una de Documentos: se copia con sus ítems sin marcar."
        />
      ) : (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {lists.map((l) => <BudgetChecklistCard key={l.id} list={l} isNew={l.id === newId} />)}
          </div>
          <p className="text-xs text-muted-foreground">Todo se guarda solo. Enter agrega otro ítem abajo; si pegás una lista entera, cada renglón queda como un ítem.</p>
        </>
      )}
    </section>
  );
}

/** Una lista del presupuesto: se escribe y se marca ahí mismo, y se guarda sola */
function BudgetChecklistCard({ list, isNew }: { list: BudgetChecklist; isNew: boolean }) {
  const repo = useRepo();
  const queryClient = useQueryClient();
  const { run } = useAction();
  const [draft, setDraft] = useState(() => startFrom(list));
  /** Lo último que se sabe que está guardado */
  const [saved, setSaved] = useState(() => keyOf(list));
  const [seen, setSeen] = useState(saved);
  const [failed, setFailed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const removed = useRef(false);

  const server = keyOf(list);
  const current = keyOf(draft);
  const dirty = current !== saved;
  const progress = checklistProgress(draft.items);

  // La cambió otra persona (o en otra compu): se muestra lo nuevo, salvo que acá haya algo sin guardar
  if (server !== seen) {
    setSeen(server);
    setSaved(server);
    if (!dirty && server !== current) setDraft(startFrom(list));
  }

  /** Guarda de a uno y en orden, para que un guardado viejo nunca pise a uno nuevo */
  function persist(d: Draft) {
    const input = cleanDraft(d);
    queue.current = queue.current.then(async () => {
      if (removed.current) return;
      try {
        await repo.updateBudgetChecklist(list.id, input);
        const key = budgetChecklistsKey(list.budget_id);
        await queryClient.cancelQueries({ queryKey: key });
        queryClient.setQueryData<BudgetChecklist[]>(key, (rows) => rows?.map((r) => (r.id === list.id ? { ...r, ...input } : r)));
        void queryClient.invalidateQueries({ queryKey: pendingChecklistsKey });
        setSaved(JSON.stringify(input));
        setFailed(false);
      } catch (err) {
        setFailed(true);
        toast.error(err instanceof Error ? err.message : "No se pudo guardar la lista.");
      }
    });
  }
  const flush = useEffectEvent(() => {
    if (dirty && !removed.current) persist(draft);
  });

  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => flush(), SAVE_DELAY);
    // Si se cierra la ventana justo antes de guardar, el navegador avisa
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      flush();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [current, dirty]);

  const onScreen = useEffectEvent(() => cleanDraft(draft));
  useEffect(() => {
    openDrafts.set(list.id, () => onScreen());
    return () => { openDrafts.delete(list.id); };
  }, [list.id]);

  // Al irse a otra página se guarda lo que haya quedado pendiente
  useEffect(() => () => flush(), []);

  return (
    <Card size="sm" role="group" aria-label={draft.title.trim() || "Lista sin nombre"}>
      <CardContent className="grid gap-3">
        <div className="flex items-center gap-2">
          <Input
            value={draft.title}
            maxLength={160}
            autoFocus={isNew && !list.title}
            placeholder="Nombre de la lista"
            aria-label="Nombre de la lista"
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            className="border-transparent bg-transparent px-1.5 font-semibold shadow-none hover:border-input dark:bg-transparent"
          />
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{progress.total > 0 && `${progress.done} de ${progress.total}`}</span>
          <Button variant="ghost" size="icon-sm" onClick={() => setConfirmDelete(true)} aria-label={`Eliminar la lista ${draft.title.trim() || "sin nombre"}`} title="Eliminar lista">
            <Trash2 />
          </Button>
        </div>
        <ChecklistItems
          items={draft.items}
          onItems={(fn) => setDraft((d) => ({ ...d, items: fn(d.items) }))}
          label={`Ítems de ${draft.title.trim() || "la lista"}`}
        />
        <p className="flex min-h-5 items-center gap-2 text-xs text-muted-foreground" role="status">
          {failed && dirty ? (
            <>
              <span className="text-destructive">No se guardó.</span>
              <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => persist(draft)}>Reintentar</button>
            </>
          ) : dirty ? "Guardando…" : "Guardado"}
        </p>
      </CardContent>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="¿Eliminar la lista?"
        description={`Se elimina ${draft.title.trim() ? `“${draft.title.trim()}”` : "la lista"} con todos sus ítems. Esta acción no se puede deshacer.`}
        onConfirm={async () => {
          removed.current = true;
          const ok = await run(() => repo.deleteBudgetChecklist(list.id), "Lista eliminada");
          if (!ok) removed.current = false;
          return ok;
        }}
      />
    </Card>
  );
}
