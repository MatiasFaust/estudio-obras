import { format } from "date-fns";
import { Check } from "lucide-react";
import { DEFAULT_LOGO, longDate } from "@/components/budgets/budget-text";
import type { ChecklistInput } from "@/lib/types";

/**
 * La hoja que sale al imprimir (o al guardar en PDF desde la ventana de impresión):
 * logo RF, fecha, título, para quién es, los renglones con su casilla y las observaciones.
 * Colores fijos en negro para que se vea igual aunque la aplicación esté en modo oscuro.
 */
export function ChecklistSheet({ checklist }: { checklist: ChecklistInput }) {
  const today = format(new Date(), "yyyy-MM-dd");
  return (
    <article className="mx-auto max-w-[180mm] bg-white text-[11pt] leading-snug text-black" aria-label="Hoja para imprimir">
      <header className="flex items-center justify-between gap-4 border-b border-black/40 pb-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- se imprime tal cual, sin optimizar */}
        <img src={DEFAULT_LOGO} alt="Logo RF del estudio" className="size-14" />
        <p className="text-[10pt]">{longDate(today)}</p>
      </header>

      <h1 className="mt-6 text-[16pt] font-semibold">{checklist.title || "Check list"}</h1>
      {checklist.client_name && <p className="mt-1">Cliente u obra: <b className="font-semibold">{checklist.client_name}</b></p>}

      <ul className="mt-5">
        {checklist.items.map((item) =>
          item.heading ? (
            <li key={item.id} className="mt-5 mb-1 break-after-avoid border-b border-black/40 pb-0.5 text-[9.5pt] font-semibold tracking-wide uppercase first:mt-0">
              {item.text}
            </li>
          ) : (
            <li key={item.id} className="flex break-inside-avoid items-start gap-2.5 py-1">
              <span className="mt-0.5 grid size-[13pt] shrink-0 place-items-center rounded-[2px] border border-black" data-done={item.done || undefined}>
                {item.done && <Check className="size-[11pt]" strokeWidth={3} />}
              </span>
              <span>{item.text}</span>
            </li>
          ),
        )}
      </ul>

      {checklist.notes && (
        <section className="mt-6 break-inside-avoid">
          <h2 className="border-b border-black/40 pb-0.5 text-[9.5pt] font-semibold tracking-wide uppercase">Observaciones</h2>
          <p className="mt-1.5 whitespace-pre-line">{checklist.notes}</p>
        </section>
      )}
    </article>
  );
}
