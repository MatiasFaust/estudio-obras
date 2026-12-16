"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowLeft, ArrowUp, Heading, Plus, Printer, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Field } from "@/components/common/field";
import { ProgressBar } from "@/components/common/progress-bar";
import { useAction, useClients, useProjects, useRepo, useSession } from "@/lib/data/hooks";
import { can } from "@/lib/permissions";
import type { Checklist, ChecklistInput, ChecklistItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { checklistProgress, cleanChecklist, EMPTY_CHECKLIST, ITEM_MAX, ITEMS_MAX, newItem, printSheet, splitLines } from "./checklist";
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
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  const inputs = useRef(new Map<string, HTMLTextAreaElement>());
  const sheet = useRef<HTMLDivElement>(null);

  const clean = cleanChecklist(c);
  const dirty = JSON.stringify(clean) !== saved;
  const progress = checklistProgress(c.items);
  // Sugerencias para "Cliente u obra": los clientes y las obras cargadas
  const suggestions = [...new Set([...(clients.data ?? []).map((x) => x.name), ...(projects.data ?? []).map((p) => p.name)])].sort((a, b) => a.localeCompare(b, "es"));
  useLeaveGuard(dirty);

  // Después de agregar o quitar un renglón, el cursor va a donde corresponde
  useEffect(() => {
    if (!focus) return;
    const el = inputs.current.get(focus.id);
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [focus]);

  const set = <K extends keyof ChecklistInput>(k: K, v: ChecklistInput[K]) => setC((x) => ({ ...x, [k]: v }));
  const setItems = (fn: (items: ChecklistItem[]) => ChecklistItem[]) => setC((x) => ({ ...x, items: fn(x.items) }));
  const update = (id: string, patch: Partial<ChecklistItem>) => setItems((items) => items.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  /** Agrega renglones después de `after` (o al final) y deja el cursor en el último */
  function insert(after: string | null, added: ChecklistItem[]) {
    if (!added.length) return;
    if (c.items.length + added.length > ITEMS_MAX) {
      toast.error(`Una lista puede tener hasta ${ITEMS_MAX} renglones.`);
      return;
    }
    setItems((items) => {
      const at = after ? items.findIndex((i) => i.id === after) + 1 : items.length;
      return [...items.slice(0, at), ...added, ...items.slice(at)];
    });
    setFocus({ id: added[added.length - 1].id });
  }

  function remove(id: string) {
    const index = c.items.findIndex((i) => i.id === id);
    const near = c.items[index - 1] ?? c.items[index + 1];
    setItems((items) => items.filter((i) => i.id !== id));
    if (near) setFocus({ id: near.id });
  }

  function move(id: string, step: -1 | 1) {
    setItems((items) => {
      const i = items.findIndex((x) => x.id === id);
      const j = i + step;
      if (i < 0 || j < 0 || j >= items.length) return items;
      const next = [...items];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  /** Enter: otro renglón abajo. Borrar en un renglón vacío: lo quita. */
  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>, item: ChecklistItem) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      insert(item.id, [newItem()]);
    } else if (e.key === "Backspace" && !item.text && c.items.length > 1) {
      e.preventDefault();
      remove(item.id);
    }
  }

  /** Un ítem es de un solo renglón: si el teclado del celular mete un salto, lo de después pasa a otro ítem */
  function onChange(text: string, item: ChecklistItem) {
    const [first, ...rest] = text.split(/\r?\n/);
    update(item.id, { text: first });
    if (rest.length) insert(item.id, [newItem(rest.join(" ").trim())]);
  }

  /** Al pegar una lista entera (de Word, WhatsApp, un correo), cada renglón queda como un ítem */
  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>, item: ChecklistItem) {
    const text = e.clipboardData.getData("text");
    const lines = splitLines(text);
    if (!/\r?\n/.test(text) || !lines.length) return;
    e.preventDefault();
    const el = e.currentTarget;
    const before = el.value.slice(0, el.selectionStart ?? el.value.length);
    const after = el.value.slice(el.selectionEnd ?? el.value.length);
    const room = ITEMS_MAX - c.items.length;
    const rest = lines.slice(1, 1 + room);
    if (rest.length < lines.length - 1) toast.error(`Una lista puede tener hasta ${ITEMS_MAX} renglones: no entró todo.`);
    update(item.id, { text: (before + lines[0] + (rest.length ? "" : after)).slice(0, ITEM_MAX) });
    insert(item.id, rest.map((text, k) => newItem((k === rest.length - 1 ? text + after : text).slice(0, ITEM_MAX))));
  }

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
            {c.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">La lista está vacía. Agregá el primer ítem.</p>
            ) : (
              <ul className="grid gap-0.5" aria-label="Ítems de la lista">
                {c.items.map((item, index) => (
                  <li key={item.id} className={cn("group flex items-start gap-2 rounded-lg pr-1 pl-1.5 hover:bg-muted/50", item.heading && index > 0 && "mt-3")}>
                    {item.heading ? (
                      <Heading className="mt-2 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    ) : (
                      <Checkbox
                        className="mt-2"
                        checked={item.done}
                        onCheckedChange={(v) => update(item.id, { done: !!v })}
                        aria-label={`Marcar ${item.text || "el ítem"}`}
                      />
                    )}
                    {/* Crece hacia abajo si el texto es largo (en el celular no queda cortado) */}
                    <Textarea
                      ref={(el) => {
                        if (el) inputs.current.set(item.id, el);
                        else inputs.current.delete(item.id);
                      }}
                      rows={1}
                      value={item.text}
                      maxLength={ITEM_MAX}
                      placeholder={item.heading ? "Título de sección (ej.: Del cliente)" : "Escribí un ítem"}
                      aria-label={item.heading ? "Título de sección" : "Ítem"}
                      data-heading={item.heading || undefined}
                      onChange={(e) => onChange(e.target.value, item)}
                      onKeyDown={(e) => onKeyDown(e, item)}
                      onPaste={(e) => onPaste(e, item)}
                      className={cn(
                        "min-h-8 resize-none border-transparent bg-transparent py-1.5 shadow-none hover:border-input dark:bg-transparent",
                        item.heading && "text-xs font-semibold tracking-wide uppercase md:text-xs",
                        item.done && "text-muted-foreground line-through",
                      )}
                    />
                    <div className="mt-1 flex shrink-0 sm:opacity-40 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                      <Button type="button" size="icon-xs" variant="ghost" disabled={index === 0} onClick={() => move(item.id, -1)} aria-label="Subir" title="Subir">
                        <ArrowUp />
                      </Button>
                      <Button type="button" size="icon-xs" variant="ghost" disabled={index === c.items.length - 1} onClick={() => move(item.id, 1)} aria-label="Bajar" title="Bajar">
                        <ArrowDown />
                      </Button>
                      <Button type="button" size="icon-xs" variant="ghost" onClick={() => remove(item.id)} aria-label={`Quitar ${item.text || "el renglón"}`} title="Quitar">
                        <X />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => insert(null, [newItem()])}><Plus /> Ítem</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => insert(null, [newItem("", true)])}><Heading /> Título de sección</Button>
            </div>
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
