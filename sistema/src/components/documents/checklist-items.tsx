"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Heading, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import type { ChecklistItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ITEM_MAX, ITEMS_MAX, newItem, splitLines } from "./checklist";

/**
 * Los renglones de una check list, para marcar, escribir, ordenar y quitar.
 * Los usan Documentos y las pestañas de los presupuestos.
 */
export function ChecklistItems({
  items, onItems, label,
}: {
  items: ChecklistItem[];
  onItems: (change: (items: ChecklistItem[]) => ChecklistItem[]) => void;
  label: string;
}) {
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  const inputs = useRef(new Map<string, HTMLTextAreaElement>());

  // Después de agregar o quitar un renglón, el cursor va a donde corresponde
  useEffect(() => {
    if (!focus) return;
    const el = inputs.current.get(focus.id);
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [focus]);

  const update = (id: string, patch: Partial<ChecklistItem>) => onItems((items) => items.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  /** Agrega renglones después de `after` (o al final) y deja el cursor en el último */
  function insert(after: string | null, added: ChecklistItem[]) {
    if (!added.length) return;
    if (items.length + added.length > ITEMS_MAX) {
      toast.error(`Una lista puede tener hasta ${ITEMS_MAX} renglones.`);
      return;
    }
    onItems((items) => {
      const at = after ? items.findIndex((i) => i.id === after) + 1 : items.length;
      return [...items.slice(0, at), ...added, ...items.slice(at)];
    });
    setFocus({ id: added[added.length - 1].id });
  }

  function remove(id: string) {
    const index = items.findIndex((i) => i.id === id);
    const near = items[index - 1] ?? items[index + 1];
    onItems((items) => items.filter((i) => i.id !== id));
    if (near) setFocus({ id: near.id });
  }

  function move(id: string, step: -1 | 1) {
    onItems((items) => {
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
    } else if (e.key === "Backspace" && !item.text && items.length > 1) {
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
    const room = ITEMS_MAX - items.length;
    const rest = lines.slice(1, 1 + room);
    if (rest.length < lines.length - 1) toast.error(`Una lista puede tener hasta ${ITEMS_MAX} renglones: no entró todo.`);
    update(item.id, { text: (before + lines[0] + (rest.length ? "" : after)).slice(0, ITEM_MAX) });
    insert(item.id, rest.map((text, k) => newItem((k === rest.length - 1 ? text + after : text).slice(0, ITEM_MAX))));
  }

  return (
    <>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">La lista está vacía. Agregá el primer ítem.</p>
      ) : (
        <ul className="grid gap-0.5" aria-label={label}>
          {items.map((item, index) => (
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
                <Button type="button" size="icon-xs" variant="ghost" disabled={index === items.length - 1} onClick={() => move(item.id, 1)} aria-label="Bajar" title="Bajar">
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
    </>
  );
}
