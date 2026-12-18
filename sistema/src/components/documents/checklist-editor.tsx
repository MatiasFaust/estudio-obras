"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Field } from "@/components/common/field";
import { ProgressBar } from "@/components/common/progress-bar";
import { useAction, useClients, useProjects, useRepo, useSession } from "@/lib/data/hooks";
import { can } from "@/lib/permissions";
import type { Checklist, ChecklistInput } from "@/lib/types";
import { checklistProgress, cleanChecklist, EMPTY_CHECKLIST, newItem, printSheet } from "./checklist";
import { ChecklistItems } from "./checklist-items";
import { ChecklistSheet } from "./checklist-sheet";

const LEAVE_MESSAGE = "Hay cambios sin guardar en la lista. ¿Salir igual y perderlos?";

/** Avisa antes de salir con cambios sin guardar (al cerrar la pestaña o al tocar un enlace del menú) */
function useLeaveGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || e.defaultPrevented) return;
      const url = new URL(link.href, location.href);
      if (url.origin === location.origin && url.pathname === location.pathname) return;
      if (!window.confirm(LEAVE_MESSAGE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
}

const startFrom = (checklist: Checklist | null): ChecklistInput =>
  checklist
    ? { title: checklist.title, client_name: checklist.client_name, items: checklist.items, notes: checklist.notes }
    : { ...EMPTY_CHECKLIST, items: [newItem()] };

/**
 * Crear o editar una check list: título, para quién es, los renglones (con títulos de sección)
 * y observaciones. Se marca, se guarda y se imprime (lo que está en pantalla, aunque no se haya guardado).
 */
export function ChecklistEditor({ checklist }: { checklist: Checklist | null }) {
  const repo = useRepo();
  const router = useRouter();
  const { run, pending } = useAction();
  const { profile } = useSession();
  const clients = useClients();
  const projects = useProjects();
  const [initial] = useState(() => startFrom(checklist));
  const [c, setC] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(cleanChecklist(initial)));
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);

  const clean = cleanChecklist(c);
  const dirty = JSON.stringify(clean) !== saved;
  const progress = checklistProgress(c.items);
  // Sugerencias para "Cliente u obra": los clientes y las obras cargadas
  const suggestions = [...new Set([...(clients.data ?? []).map((x) => x.name), ...(projects.data ?? []).map((p) => p.name)])].sort((a, b) => a.localeCompare(b, "es"));
  useLeaveGuard(dirty);

  const set = <K extends keyof ChecklistInput>(k: K, v: ChecklistInput[K]) => setC((x) => ({ ...x, [k]: v }));
  async function save() {
    if (!clean.title) {
      setError("Poné un título a la lista.");
      document.getElementById("cl-title")?.focus();
      return;
    }
    setError(null);
    const result: { created?: Checklist } = {};
    const ok = await run(async () => {
      if (checklist) await repo.updateChecklist(checklist.id, clean);
      else result.created = await repo.createChecklist(clean);
    }, checklist ? "Lista guardada" : "Lista creada");
    if (!ok) return;
    setSaved(JSON.stringify(clean));
    if (result.created) router.replace(`/documentos/${result.created.id}`);
  }

  return (
    <>
      <div
        className="grid max-w-3xl gap-4 print:hidden"
        onKeyDown={(e) => {
          // Ctrl+S guarda, como en Word
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            if (!pending) void save();
          }
        }}
      >
        <Link href="/documentos" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" /> Documentos
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">{checklist ? clean.title || "Check list" : "Nueva check list"}</h1>
            <p className="text-sm text-muted-foreground">
              {progress.total ? `${progress.done} de ${progress.total} listos` : "Check list"}
              {clean.client_name ? ` · ${clean.client_name}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dirty && <span className="text-xs text-amber-700 dark:text-amber-400" role="status">Cambios sin guardar</span>}
            <Button variant="outline" onClick={() => printSheet(sheet.current)}><Printer /> Imprimir</Button>
            <Button disabled={pending} onClick={() => save()}>{pending ? "Guardando…" : "Guardar"}</Button>
          </div>
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

        <Card size="sm">
          <CardContent className="grid items-start gap-3 sm:grid-cols-2">
            <Field label="Título" htmlFor="cl-title" hint="Ej.: Documentos para permiso de construcción">
              <Input id="cl-title" value={c.title} maxLength={160} onChange={(e) => set("title", e.target.value)} aria-invalid={!!error && !clean.title} />
            </Field>
            <Field label="Cliente u obra" htmlFor="cl-client" optional hint="Para quién es. Sale en la hoja impresa.">
              <Input
                id="cl-client"
                list="cl-client-options"
                value={c.client_name}
                maxLength={160}
                onChange={(e) => set("client_name", e.target.value)}
                className="[&::-webkit-calendar-picker-indicator]:opacity-40"
              />
              <datalist id="cl-client-options">
                {suggestions.map((s) => <option key={s} value={s} />)}
              </datalist>
            </Field>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>Lista</CardTitle>
            {progress.total > 0 && <ProgressBar value={progress.percent} className="max-w-xs" />}
          </CardHeader>
          <CardContent className="grid gap-3">
            <ChecklistItems items={c.items} onItems={(fn) => setC((x) => ({ ...x, items: fn(x.items) }))} label="Ítems de la lista" />
            <p className="text-xs text-muted-foreground">
              Enter agrega otro ítem abajo. Si pegás una lista entera (de Word, WhatsApp o un correo), cada renglón queda como un ítem.
            </p>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardContent>
            <Field label="Observaciones" htmlFor="cl-notes" optional hint="Salen al final de la hoja impresa.">
              <Textarea id="cl-notes" rows={3} maxLength={2000} value={c.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {checklist && can.deleteChecklists(profile) ? (
            <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}><Trash2 /> Eliminar lista</Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => printSheet(sheet.current)}><Printer /> Imprimir</Button>
            <Button disabled={pending} onClick={() => save()}>{pending ? "Guardando…" : "Guardar"}</Button>
          </div>
        </div>
      </div>

      {/* Lo que sale al imprimir: solo la hoja, sin menú ni botones */}
      <div ref={sheet} className="hidden print:block">
        <ChecklistSheet checklist={clean} />
      </div>

      {checklist && (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="¿Eliminar la lista?"
          description={`Se elimina “${checklist.title}”. Esta acción no se puede deshacer.`}
          onConfirm={async () => {
            const ok = await run(() => repo.deleteChecklist(checklist.id), "Lista eliminada");
            if (ok) {
              setSaved(JSON.stringify(clean));
              router.replace("/documentos");
            }
            return ok;
          }}
        />
      )}
    </>
  );
}
