"use client";

// Controles del mapa de obras: buscador de padrones (como geoCatastro), capas y referencias de la zonificación.
// No importa Leaflet: el mapa se carga aparte.

import { useEffect, useState } from "react";
import { Landmark, Layers, ListTree, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/common/simple-select";
import { cn } from "@/lib/utils";
import { CATASTRO_DEPARTMENTS, catastroLocalities, findParcel, PAYSANDU, type Parcel, type ParcelKind } from "./catastro";
import { DECREE_URL, PLAN_NAME, ZONE_LEGEND } from "./zoning";
import type { MapOverlays } from "./projects-map";

const KINDS: { value: ParcelKind; label: string }[] = [
  { value: "urbano", label: "Urbano o suburbano" },
  { value: "rural", label: "Rural" },
];

/** Buscador de padrones: tipo, departamento, localidad catastral y número */
export function PadronSearch({ onFound, onClose }: { onFound: (parcel: Parcel) => void; onClose: () => void }) {
  const [kind, setKind] = useState<ParcelKind>("urbano");
  const [department, setDepartment] = useState(PAYSANDU.department);
  const [locality, setLocality] = useState(PAYSANDU.locality);
  const [localities, setLocalities] = useState<{ value: string; label: string }[]>([]);
  const [padron, setPadron] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "missing" | "error">("idle");

  useEffect(() => {
    let alive = true;
    catastroLocalities(department)
      .then((list) => {
        if (!alive) return;
        setLocalities(list);
        setLocality((l) => (list.some((x) => x.value === l) ? l : department === PAYSANDU.department ? PAYSANDU.locality : list[0]?.value ?? ""));
      })
      .catch(() => alive && setLocalities([]));
    return () => {
      alive = false;
    };
  }, [department]);

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!padron.trim()) return;
    setState("loading");
    try {
      const parcel = await findParcel({ kind, department, locality, padron });
      if (!parcel) return setState("missing");
      setState("idle");
      onFound(parcel);
    } catch {
      setState("error");
    }
  };

  const localityName = localities.find((l) => l.value === locality)?.label;
  return (
    <form onSubmit={search} className="grid w-72 max-w-[calc(100vw-2rem)] gap-2 rounded-xl border bg-card p-3 text-card-foreground shadow-lg" aria-label="Buscar padrón">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-sm font-semibold"><Landmark className="size-4" /> Buscar padrón</span>
        <Button type="button" size="icon-sm" variant="ghost" aria-label="Cerrar el buscador" onClick={onClose}><X /></Button>
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-0.5" role="group" aria-label="Tipo de padrón">
        {KINDS.map((k) => (
          <button
            key={k.value}
            type="button"
            aria-pressed={kind === k.value}
            onClick={() => setKind(k.value)}
            className={cn("rounded-md px-2 py-1 text-xs", kind === k.value ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}
          >
            {k.label}
          </button>
        ))}
      </div>
      <SimpleSelect value={department} onChange={(v) => v && setDepartment(v)} options={CATASTRO_DEPARTMENTS} aria-label="Departamento" />
      {kind === "urbano" && (
        <SimpleSelect
          value={locality}
          onChange={setLocality}
          options={localities.length ? localities : [{ value: locality, label: localityName ?? "Paysandu" }]}
          placeholder="Localidad catastral"
          aria-label="Localidad catastral"
        />
      )}
      <div className="flex gap-2">
        <Input
          value={padron}
          onChange={(e) => { setPadron(e.target.value.replace(/[^\d]/g, "")); setState("idle"); }}
          inputMode="numeric"
          placeholder="N.º de padrón"
          aria-label="Número de padrón"
          autoFocus
        />
        <Button type="submit" disabled={state === "loading" || !padron}>
          <Search /> {state === "loading" ? "Buscando…" : "Buscar"}
        </Button>
      </div>
      {state === "missing" && (
        <p className="text-xs text-amber-700 dark:text-amber-400" role="status">
          No existe el padrón {padron} {kind === "urbano" ? `en ${localityName ?? "esa localidad"}` : "rural en ese departamento"}. Fijate el tipo y la localidad (ej.: Paysandu Chacras).
        </p>
      )}
      {state === "error" && (
        <p className="text-xs text-destructive" role="alert">Catastro no contestó (a veces anda lento). Probá de nuevo en un rato.</p>
      )}
      <p className="text-[11px] leading-snug text-muted-foreground">Datos de Catastro (los mismos de geoCatastro). También podés tocar el mapa con los padrones prendidos.</p>
    </form>
  );
}

const LAYER_ITEMS: { key: keyof MapOverlays; label: string }[] = [
  { key: "aerial", label: "Foto aérea" },
  { key: "parcels", label: "Padrones (Catastro)" },
  { key: "zoning", label: "Zonificación (Plan Local)" },
];

/** Botón "Capas" con lo que se puede prender en el mapa */
export function LayersMenu({ value, onChange }: { value: MapOverlays; onChange: (v: MapOverlays) => void }) {
  const count = LAYER_ITEMS.filter((i) => value[i.key]).length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button size="sm" variant="outline" className="bg-card shadow">
            <Layers /> Capas{count > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{count}</span>}
          </Button>
        }
      />
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Mostrar en el mapa</DropdownMenuLabel>
          {LAYER_ITEMS.map((i) => (
            <DropdownMenuCheckboxItem key={i.key} checked={value[i.key]} onCheckedChange={(on) => onChange({ ...value, [i.key]: on })}>
              {i.label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Referencias de la zonificación (colores y siglas del plano) */
export function ZoningLegend() {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button size="sm" variant="outline" className="bg-card shadow" onClick={() => setOpen(true)}>
        <ListTree /> Referencias
      </Button>
    );
  }
  return (
    <div className="grid max-h-[min(100%,26rem)] min-h-0 w-72 max-w-[calc(100vw-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] rounded-xl border bg-card text-card-foreground shadow-lg" role="region" aria-label="Referencias de la zonificación">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <span className="text-xs font-semibold">Zonificación · {PLAN_NAME}</span>
        <Button size="icon-sm" variant="ghost" aria-label="Cerrar las referencias" onClick={() => setOpen(false)}><X /></Button>
      </div>
      <ul className="overflow-y-auto px-3 py-2 text-xs">
        {ZONE_LEGEND.map((z) => (
          <li key={`${z.group}-${z.code}-${z.name}`} className="flex items-start gap-2 py-0.5">
            <span className="mt-0.5 size-3 shrink-0 rounded-sm border border-black/20" style={{ background: z.color }} />
            <span>{z.code && <b className="font-semibold">{z.code} </b>}{z.name}</span>
          </li>
        ))}
      </ul>
      <a href={DECREE_URL} target="_blank" rel="noopener noreferrer" className="border-t px-3 py-2 text-xs font-medium text-primary hover:underline">
        Ver el decreto completo (PDF)
      </a>
    </div>
  );
}
