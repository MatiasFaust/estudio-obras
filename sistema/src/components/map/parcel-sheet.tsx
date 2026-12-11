"use client";

// Pestaña lateral del mapa con todo lo de un padrón y su zona: datos de Catastro, la ficha de la zona del Plan Local
// que va completando el estudio (FOS, alturas, retiros…) y las notas del padrón.

import Link from "next/link";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/common/field";
import { useAction, useParcelNotes, useProfiles, useRepo, useSession, useZoneRules } from "@/lib/data/hooks";
import { formatDate, formatDateTime } from "@/lib/format";
import { isAdmin, isStaff } from "@/lib/permissions";
import type { ZoneRules, ZoneRulesInput } from "@/lib/types";
import { formatArea, parcelKey, REGIMES, titleCase } from "./catastro";
import type { Inspection } from "./parcel-popup";
import { DECREE_URL, PLAN_NAME, zoneLabel, type ZoneInfo } from "./zoning";

/** Campos de la ficha, en el orden en que se muestran */
const RULE_FIELDS: { key: keyof ZoneRulesInput; label: string; placeholder: string; long?: boolean }[] = [
  { key: "fos", label: "FOS (ocupación del suelo)", placeholder: "Ej.: 60 %" },
  { key: "fot", label: "FOT (ocupación total)", placeholder: "Ej.: 180 %" },
  { key: "height", label: "Altura máxima", placeholder: "Ej.: 9 m (3 plantas)" },
  { key: "front_setback", label: "Retiro frontal", placeholder: "Ej.: 4 m" },
  { key: "side_setback", label: "Retiros laterales", placeholder: "Ej.: no exige" },
  { key: "rear_setback", label: "Retiro de fondo", placeholder: "Ej.: 20 % del predio" },
  { key: "min_lot", label: "Fraccionamiento mínimo", placeholder: "Ej.: frente 10 m, área 300 m²" },
  { key: "uses", label: "Usos", placeholder: "Qué se permite y qué no", long: true },
  { key: "notes", label: "Observaciones", placeholder: "Todo lo demás que sirva tener a mano", long: true },
];

const EMPTY_RULES: ZoneRulesInput = {
  fos: "", fot: "", height: "", front_setback: "", side_setback: "", rear_setback: "", min_lot: "", uses: "", notes: "",
};

export function ParcelSheet({ inspection, onClose }: { inspection: Inspection | null; onClose: () => void }) {
  return (
    <Sheet open={!!inspection} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-md" aria-label="Ficha del padrón y su zona">
        {inspection && <SheetBody key={inspection.key} inspection={inspection} />}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({ inspection: i }: { inspection: Inspection }) {
  const p = i.parcel;
  const title = p ? `Padrón ${p.padron}` : i.zone ? zoneLabel(i.zone) : "Punto del mapa";
  const where = p
    ? p.kind === "urbano"
      ? `${p.locality ? titleCase(p.locality) : "Urbano"} · ${p.department}`
      : `Rural · ${p.department}${p.section ? ` · sección ${p.section}` : ""}`
    : "Sin padrón de Catastro en este punto";
  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle>{title}</SheetTitle>
        <SheetDescription>{where}</SheetDescription>
      </SheetHeader>
      {p && (
        <section className="grid gap-1 border-b p-4 text-sm" aria-label="Datos de Catastro">
          {[
            p.block !== null && `Manzana ${p.block}`,
            p.folder && `Carpeta catastral ${p.folder}`,
            formatArea(p.area) && `Superficie ${formatArea(p.area)}`,
            p.regime && REGIMES[p.regime],
          ].filter(Boolean).map((t) => <span key={t as string}>{t}</span>)}
          {i.projects.map((pr) => (
            <span key={pr.id}>Obra del estudio: <Link href={`/obras/${pr.id}`} className="font-medium text-primary hover:underline">{pr.name}</Link></span>
          ))}
        </section>
      )}
      {i.zone ? <ZoneSection zone={i.zone} /> : (
        <p className="border-b p-4 text-sm text-muted-foreground">Fuera de la zonificación del Plan Local de Paysandú.</p>
      )}
      {p && parcelKey(p) && <ParcelNotes parcelKey={parcelKey(p)!} />}
    </>
  );
}

/** Ficha de la zona: lo que anotó el estudio, para ver o editar */
function ZoneSection({ zone }: { zone: ZoneInfo }) {
  const repo = useRepo();
  const { run, pending } = useAction();
  const { profile } = useSession();
  const rulesQ = useZoneRules();
  const profiles = useProfiles();
  const rules = rulesQ.data?.find((r) => r.zone_key === zone.key) ?? null;
  const [form, setForm] = useState<ZoneRulesInput | null>(null);
  const canEdit = isStaff(profile);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form && (await run(() => repo.saveZoneRules(zone.key, form), "Ficha de la zona guardada"))) setForm(null);
  };
  const filled = rules ? RULE_FIELDS.filter((f) => rules[f.key].trim()) : [];
  const editor = rules?.updated_by ? profiles.data?.find((x) => x.id === rules.updated_by)?.full_name : null;

  return (
    <section className="grid gap-3 border-b p-4" aria-label="Ficha de la zona">
      <div className="flex items-start gap-2">
        <span className="mt-1 size-3 shrink-0 rounded-sm border border-black/20" style={{ background: zone.color }} />
        <div className="grid gap-0.5">
          <h3 className="text-sm font-semibold">{zoneLabel(zone)}</h3>
          <p className="text-xs text-muted-foreground">
            {PLAN_NAME}{zone.article ? `, ${zone.article}` : ""} ·{" "}
            <a href={DECREE_URL} target="_blank" rel="noopener noreferrer" className="text-primary underline">Ver decreto</a>
          </p>
        </div>
        {canEdit && !form && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => setForm(rules ? pick(rules) : EMPTY_RULES)}>
            <Pencil /> {rules ? "Editar" : "Completar"}
          </Button>
        )}
      </div>

      {form ? (
        <form onSubmit={save} className="grid gap-3" aria-label="Editar la ficha de la zona">
          {RULE_FIELDS.map((f) => (
            <Field key={f.key} label={f.label} htmlFor={`zr-${f.key}`}>
              {f.long ? (
                <Textarea id={`zr-${f.key}`} value={form[f.key]} placeholder={f.placeholder} rows={3}
                  maxLength={f.key === "notes" ? 4000 : 2000} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              ) : (
                <Input id={`zr-${f.key}`} value={form[f.key]} placeholder={f.placeholder} maxLength={200}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              )}
            </Field>
          ))}
          <p className="text-xs text-muted-foreground">Lo que escribas acá lo ven todos los del estudio en esta zona. Revisalo con el decreto.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setForm(null)} disabled={pending}>Cancelar</Button>
            <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar ficha"}</Button>
          </div>
        </form>
      ) : filled.length ? (
        <>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
            {filled.map((f) => (
              <div key={f.key} className="contents">
                <dt className="text-muted-foreground">{f.label.replace(/ \(.*\)$/, "")}</dt>
                <dd className="whitespace-pre-line">{rules![f.key]}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            Actualizada el {formatDate(rules!.updated_at)}{editor ? ` por ${editor}` : ""}.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {rulesQ.isError
            ? "No se pudo cargar la ficha de la zona."
            : canEdit
              ? "Todavía no se anotó nada de esta zona. Tocá «Completar» para cargar FOS, alturas, retiros y lo que haga falta."
              : "Todavía no se anotó nada de esta zona."}
        </p>
      )}
    </section>
  );
}

const pick = (r: ZoneRules): ZoneRulesInput => ({
  fos: r.fos, fot: r.fot, height: r.height, front_setback: r.front_setback, side_setback: r.side_setback,
  rear_setback: r.rear_setback, min_lot: r.min_lot, uses: r.uses, notes: r.notes,
});

/** Notas del padrón: se van sumando, cada una con quién y cuándo */
function ParcelNotes({ parcelKey }: { parcelKey: string }) {
  const repo = useRepo();
  const { run, pending } = useAction();
  const { profile } = useSession();
  const notes = useParcelNotes(parcelKey);
  const [text, setText] = useState("");
  const canWrite = isStaff(profile);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim() && (await run(() => repo.createParcelNote(parcelKey, text.trim()), "Nota agregada"))) setText("");
  };

  return (
    <section className="grid gap-3 p-4" aria-label="Notas del padrón">
      <h3 className="text-sm font-semibold">Notas del padrón</h3>
      {notes.isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : notes.isError ? (
        <p className="text-sm text-muted-foreground">No se pudieron cargar las notas.</p>
      ) : notes.data?.length ? (
        <ul className="grid gap-2">
          {notes.data.map((n) => (
            <li key={n.id} className="group rounded-lg border bg-muted/30 px-3 py-2 text-sm">
              <p className="whitespace-pre-line">{n.body}</p>
              <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{n.author_name ?? "Alguien del estudio"} · {formatDateTime(n.created_at)}</span>
                {canWrite && (n.author_id === profile?.id || isAdmin(profile)) && (
                  <Button size="icon-xs" variant="ghost" aria-label="Borrar la nota" title="Borrar la nota" disabled={pending}
                    onClick={() => run(() => repo.deleteParcelNote(n.id), "Nota borrada")}>
                    <Trash2 />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Sin notas todavía.</p>
      )}
      {canWrite && (
        <form onSubmit={add} className="grid gap-2" aria-label="Agregar nota al padrón">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000}
            placeholder="Ej.: tiene servidumbre de paso; consulta en la Intendencia el 12/12…" aria-label="Nueva nota del padrón" />
          <Button type="submit" size="sm" className="justify-self-end" disabled={pending || !text.trim()}>Agregar nota</Button>
        </form>
      )}
    </section>
  );
}
