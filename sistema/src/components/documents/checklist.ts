import type { Checklist, ChecklistInput, ChecklistItem } from "@/lib/types";

/** Largo máximo de un renglón (la base no lo limita uno por uno, pero sí el total) */
export const ITEM_MAX = 500;
/** Igual que la base: hasta 300 renglones por lista */
export const ITEMS_MAX = 300;

export const newItem = (text = "", heading = false): ChecklistItem => ({ id: crypto.randomUUID(), text, done: false, heading });

export const EMPTY_CHECKLIST: ChecklistInput = { title: "", client_name: "", items: [], notes: "" };

/** Solo los datos que se guardan, sin espacios de más y sin renglones vacíos */
export function cleanChecklist(c: ChecklistInput): ChecklistInput {
  return {
    title: c.title.trim(),
    client_name: c.client_name.trim(),
    items: c.items
      .map(({ id, text, done, heading }) => ({ id, text: text.trim(), done: !heading && done, heading }))
      .filter((i) => i.text),
    notes: c.notes.trim(),
  };
}

/** Cuántos ítems están marcados (los títulos de sección no cuentan) */
export function checklistProgress(items: ChecklistItem[]) {
  const tasks = items.filter((i) => !i.heading && i.text.trim());
  const done = tasks.filter((i) => i.done).length;
  return { done, total: tasks.length, percent: tasks.length ? (done / tasks.length) * 100 : 0 };
}

/** Copia para usar con otro cliente: los mismos renglones, todos sin marcar */
export function checklistCopy(c: Checklist): ChecklistInput {
  return {
    title: c.title,
    client_name: "",
    items: c.items.map((i) => ({ ...newItem(i.text, i.heading) })),
    notes: c.notes,
  };
}

/**
 * Texto pegado con varios renglones → un ítem por renglón.
 * Saca viñetas y numeraciones de listas hechas en Word o WhatsApp ("- ", "• ", "1. ", "☐ ").
 */
export function splitLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-–—•·*□☐☑✓✔▪◦]|\d{1,3}[.)-])\s*/, "").trim())
    .filter(Boolean);
}

/** Imprime cuando las imágenes de la hoja (el logo) ya cargaron */
export async function printSheet(sheet: HTMLElement | null) {
  const images = sheet ? [...sheet.querySelectorAll("img")] : [];
  await Promise.all(images.map((img) => (img.complete ? null : img.decode().catch(() => null))));
  window.print();
}
