"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ClipboardCheck, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { Field } from "@/components/common/field";
import { useAction, useBudgetChecklists, useBudgetTabs, useRepo } from "@/lib/data/hooks";
import type { Budget, BudgetTab } from "@/lib/types";
import { BudgetChecklists } from "./budget-checklists";

const EDITOR = "editor";
const TASKS = "tareas";
/** Igual que la base */
const TAB_NAME_MAX = 40;

/**
 * Un presupuesto por dentro: título y pestañas. "Editor del presupuesto" (`children`) y "Tareas" están siempre;
 * con "+ Pestaña" se suman otras, cada una con sus check lists. La pestaña abierta queda en la dirección (`?tab=`).
 */
export function BudgetTabs({ budget, subtitle, children }: { budget: Budget | null; subtitle: string; children: React.ReactNode }) {
  const repo = useRepo();
  const search = useSearchParams();
  const { run } = useAction();
  const tabs = useBudgetTabs(budget?.id).data ?? [];
  const lists = useBudgetChecklists(budget?.id).data ?? [];
  const [selected, setSelected] = useState(() => search.get("tab") ?? EDITOR);
  const [naming, setNaming] = useState<"new" | BudgetTab | null>(null);
  const [deleting, setDeleting] = useState<BudgetTab | null>(null);
  // Si la pestaña de la dirección no existe (o la eliminaron), se muestra el editor
  const active = selected === TASKS || tabs.some((t) => t.id === selected) ? selected : EDITOR;

  function open(tab: string) {
    setSelected(tab);
    const url = new URL(window.location.href);
    if (tab === EDITOR) url.searchParams.delete("tab");
    else url.searchParams.set("tab", tab);
    url.hash = "";
    window.history.replaceState(null, "", url);
  }

  async function saveName(name: string) {
    const result: { created?: BudgetTab } = {};
    const ok = await run(async () => {
      if (naming === "new") result.created = await repo.createBudgetTab(budget!.id, name);
      else if (naming) await repo.renameBudgetTab(naming.id, name);
    }, naming === "new" ? "Pestaña agregada" : "Nombre cambiado");
    if (!ok) return;
    setNaming(null);
    if (result.created) open(result.created.id);
  }

  const listsIn = deleting ? lists.filter((l) => l.tab_id === deleting.id).length : 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Link href="/pagos" className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> Presupuestos</Link>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{budget ? `Presupuesto ${budget.number || "sin número"}` : "Nuevo presupuesto"}</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>

      <Tabs value={active} onValueChange={(v) => open(String(v))} className="gap-4">
        {/* Con muchas pestañas, o en el celular, la tira se corre hacia el costado */}
        <div className="flex items-center gap-2 border-b">
          <div className="min-w-0 overflow-x-auto pb-1.5">
            <TabsList variant="line" aria-label="Pestañas del presupuesto">
              <TabsTrigger value={EDITOR}>Editor del presupuesto</TabsTrigger>
              <TabsTrigger value={TASKS}>Tareas</TabsTrigger>
              {tabs.map((t) => <TabsTrigger key={t.id} value={t.id}>{t.name}</TabsTrigger>)}
            </TabsList>
          </div>
          {budget && (
            <Button variant="ghost" size="sm" className="mb-1.5 shrink-0" onClick={() => setNaming("new")} title="Agregar otra pestaña"><Plus /> Pestaña</Button>
          )}
        </div>

        {/* keepMounted: al pasar de una pestaña a otra no se pierde lo que se estaba escribiendo */}
        <TabsContent value={EDITOR} keepMounted>{children}</TabsContent>
        <TabsContent value={TASKS} keepMounted>
          {budget ? <BudgetChecklists budget={budget} /> : (
            <EmptyState icon={ClipboardCheck} title="Primero guardá el presupuesto" description="Cuando esté guardado vas a poder agregarle tareas y más pestañas." className="max-w-3xl" />
          )}
        </TabsContent>
        {budget && tabs.map((t) => (
          <TabsContent key={t.id} value={t.id} keepMounted>
            <BudgetChecklists budget={budget} tab={t} onRename={() => setNaming(t)} onDelete={() => setDeleting(t)} />
          </TabsContent>
        ))}
      </Tabs>

      <Dialog open={!!naming} onOpenChange={(o) => !o && setNaming(null)}>
        <DialogContent className="sm:max-w-sm">
          {naming && <TabNameForm initial={naming === "new" ? "" : naming.name} onSave={saveName} onCancel={() => setNaming(null)} />}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="¿Eliminar la pestaña?"
        description={`Se elimina “${deleting?.name ?? ""}”${listsIn === 1 ? " con su lista" : listsIn > 1 ? ` con sus ${listsIn} listas` : ""}. Esta acción no se puede deshacer.`}
        onConfirm={async () => {
          const ok = await run(() => repo.deleteBudgetTab(deleting!.id), "Pestaña eliminada");
          if (ok) open(TASKS);
          return ok;
        }}
      />
    </div>
  );
}

function TabNameForm({ initial, onSave, onCancel }: { initial: string; onSave: (name: string) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Ponele un nombre.");
      return;
    }
    setBusy(true);
    try {
      await onSave(name.trim());
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{initial ? "Cambiar nombre" : "Nueva pestaña"}</DialogTitle>
        <DialogDescription>{initial ? "Sus listas no cambian." : "Va a aparecer solo en este presupuesto, al lado de Tareas."}</DialogDescription>
      </DialogHeader>
      <Field label="Nombre" htmlFor="bt-name" error={error}>
        <Input id="bt-name" autoFocus value={name} maxLength={TAB_NAME_MAX} placeholder="Ej.: Intendencia" onChange={(e) => setName(e.target.value)} aria-invalid={!!error} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" disabled={busy}>{busy ? "Guardando…" : initial ? "Guardar" : "Agregar"}</Button>
      </DialogFooter>
    </form>
  );
}
