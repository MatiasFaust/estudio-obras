"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Landmark, MapPinOff, MapPinPlus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/common/progress-bar";
import { StatusDot } from "@/components/common/status-badge";
import { ProjectsMap } from "@/components/map";
import { parcelAt, zoneAt, type Parcel } from "@/components/map/catastro";
import { LayersMenu, PadronSearch, ZoningLegend } from "@/components/map/catastro-panel";
import { padronNumber } from "@/components/map/locate";
import type { Inspection } from "@/components/map/parcel-popup";
import { ParcelSheet } from "@/components/map/parcel-sheet";
import type { MapOverlays } from "@/components/map/projects-map";
import { STATUS, STATUS_GROUPS, type StatusGroup } from "@/lib/constants";
import { useClients, useProjects, useSession, useZoneRules } from "@/lib/data/hooks";
import { matches } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { Project } from "@/lib/types";
import { cn } from "@/lib/utils";

const GROUPS: StatusGroup[] = ["activa", "planificacion", "pausada", "finalizada"];

/** Las capas elegidas se recuerdan en esta computadora (si el navegador no deja guardar, hasta cerrar la página) */
const LAYERS_KEY = "mapa-obras-capas";
const layerListeners = new Set<() => void>();
let layersInMemory: string | null = null;

function readLayers(): string | null {
  try {
    return localStorage.getItem(LAYERS_KEY) ?? layersInMemory;
  } catch {
    return layersInMemory;
  }
}

function writeLayers(v: MapOverlays) {
  layersInMemory = JSON.stringify(v);
  try {
    localStorage.setItem(LAYERS_KEY, layersInMemory);
  } catch {
    // Ventana privada o sin permiso: queda en memoria
  }
  layerListeners.forEach((f) => f());
}

function subscribeLayers(f: () => void) {
  layerListeners.add(f);
  return () => {
    layerListeners.delete(f);
  };
}

function parseLayers(raw: string | null): MapOverlays {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<MapOverlays> | null;
    return { aerial: !!v?.aerial, parcels: !!v?.parcels, zoning: !!v?.zoning };
  } catch {
    return { aerial: false, parcels: false, zoning: false };
  }
}

/** "Paysandú" → "PAYSANDU", para comparar con Catastro */
const plain = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();

/** Obras del estudio cargadas con ese padrón (urbano: misma localidad) */
function projectsOn(parcel: Parcel | null, projects: Project[]) {
  if (!parcel) return [];
  return projects
    .filter((p) => Number(padronNumber(p.padron)) === parcel.padron && (parcel.kind === "rural" || plain(p.locality) === plain(parcel.locality)))
    .map((p) => ({ id: p.id, name: p.name }));
}

export default function MapPage() {
  const router = useRouter();
  const { profile } = useSession();
  const projects = useProjects();
  const clients = useClients();
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<StatusGroup[]>(GROUPS);
  const [showArchived, setShowArchived] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const layersRaw = useSyncExternalStore(subscribeLayers, readLayers, () => null);
  const overlays = useMemo(() => parseLayers(layersRaw), [layersRaw]);
  const setOverlays = writeLayers;
  const [searching, setSearching] = useState(false);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [inspecting, setInspecting] = useState(false);
  /** La pestaña con la ficha de la zona y las notas del padrón */
  const [details, setDetails] = useState<Inspection | null>(null);
  const zoneRules = useZoneRules();
  const lastClick = useRef(0);

  /** Arma la ventanita de un padrón (buscado) o de un punto (tocado) */
  const inspect = async (point: { lat: number; lng: number }, found: Parcel | null, fit: boolean) => {
    const id = ++lastClick.current;
    setInspecting(true);
    try {
      const [parcel, zone] = await Promise.all([
        found ? Promise.resolve(found) : parcelAt(point.lat, point.lng),
        zoneAt(point.lat, point.lng).catch(() => null),
      ]);
      if (id !== lastClick.current) return;
      const addHref = can.manageProjects(profile)
        ? `/obras/nueva?lat=${point.lat.toFixed(6)}&lng=${point.lng.toFixed(6)}${parcel ? `&padron=${parcel.padron}` : ""}`
        : null;
      const rules = zone ? zoneRules.data?.find((r) => r.zone_key === zone.key) ?? null : null;
      setInspection({ point, parcel, zone, rules, projects: projectsOn(parcel, projects.data ?? []), addHref, key: id, fit });
    } catch {
      if (id === lastClick.current) toast.error("No se pudo consultar Catastro. Probá de nuevo en un rato.");
    } finally {
      if (id === lastClick.current) setInspecting(false);
    }
  };

  const onFound = (parcel: Parcel) => {
    setSearching(false); // Para que no tape el resultado
    if (!overlays.parcels) setOverlays({ ...overlays, parcels: true });
    const b = parcel.bounds;
    const center = b ? { lat: (b[0][0] + b[1][0]) / 2, lng: (b[0][1] + b[1][1]) / 2 } : null;
    if (!center) return toast.error("Catastro no devolvió dónde queda ese padrón.");
    void inspect(center, parcel, true);
  };

  const clientName = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c.name])), [clients.data]);

  const visible = (projects.data ?? []).filter((p) => {
    const g = STATUS[p.status].group;
    return (
      (g === "archivada" ? showArchived : groups.includes(g)) &&
      matches(query, p.name, p.code, p.address, p.locality, p.padron, p.client_id ? clientName.get(p.client_id) : "")
    );
  });
  const located = visible.filter((p) => p.lat !== null && p.lng !== null);
  const fitKey = `${groups.join()}|${showArchived}|${query}|${projects.dataUpdatedAt ? "ok" : ""}`;

  const toggleGroup = (g: StatusGroup) =>
    setGroups((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));

  return (
    <div className="-mx-4 -my-5 grid h-[calc(100dvh-3.5rem)] min-h-[520px] grid-rows-[minmax(0,1fr)_minmax(0,45%)] sm:-mx-6 lg:-mx-8 lg:grid-cols-[320px_minmax(0,1fr)] lg:grid-rows-1">
      <aside className="order-2 flex min-h-0 flex-col border-t bg-card lg:order-1 lg:border-t-0 lg:border-r">
        <div className="grid gap-2.5 border-b p-3">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-semibold">Mapa de obras</h1>
            <span className="text-xs text-muted-foreground">{located.length} en el mapa</span>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nombre o dirección…" className="pl-8" aria-label="Buscar en el mapa" />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por estado">
            {GROUPS.map((g) => {
              const on = groups.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleGroup(g)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                    on ? "border-foreground/25 bg-background" : "border-transparent bg-muted text-muted-foreground line-through",
                  )}
                >
                  <span className="size-2 rounded-full" style={{ backgroundColor: STATUS_GROUPS[g].color }} />
                  {STATUS_GROUPS[g].label}
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Checkbox checked={showArchived} onCheckedChange={setShowArchived} /> Incluir archivadas
          </label>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {visible.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">Ninguna obra con estos filtros.</li>}
          {visible.map((p) => {
            const noLocation = p.lat === null || p.lng === null;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => (noLocation ? router.push(`/obras/${p.id}`) : setSelected(p.id))}
                  className={cn(
                    "grid w-full gap-1 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted",
                    selected === p.id && "bg-accent hover:bg-accent",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <StatusDot status={p.status} />
                    <span className="truncate text-sm font-medium">{p.name}</span>
                  </span>
                  <span className="truncate pl-4 text-xs text-muted-foreground">
                    {p.address} · {p.client_id ? clientName.get(p.client_id) : "sin cliente"}
                  </span>
                  {noLocation ? (
                    <span className="flex items-center gap-1 pl-4 text-xs text-amber-700 dark:text-amber-400"><MapPinOff className="size-3" /> Sin ubicación</span>
                  ) : (
                    <ProgressBar value={p.progress} className="pl-4" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <div className={cn("relative order-1 isolate min-h-0 lg:order-2", adding && "[&_.leaflet-container]:cursor-crosshair")}>
        <ProjectsMap
          projects={located}
          clients={clients.data ?? []}
          selectedId={selected}
          onSelect={setSelected}
          fitKey={fitKey}
          onMapClick={(pt) => {
            if (adding) router.push(`/obras/nueva?lat=${pt.lat.toFixed(6)}&lng=${pt.lng.toFixed(6)}`);
            else if (overlays.parcels || overlays.zoning) void inspect(pt, null, false);
          }}
          overlays={overlays}
          inspection={inspection}
          onZoningError={() => toast.error("No se pudo cargar la zonificación. Probá de nuevo en un rato.")}
          onInspectionDetails={setDetails}
          className="h-full w-full"
        />
        <ParcelSheet inspection={details} onClose={() => setDetails(null)} />
        {!adding && (
          <div className="absolute top-3 left-3 z-[510] grid justify-items-start gap-2">
            <div className="flex gap-2">
              {!searching && (
                <Button size="sm" variant="outline" className="bg-card shadow" onClick={() => setSearching(true)}>
                  <Landmark /> <span className="max-sm:hidden">Buscar padrón</span><span className="sm:hidden">Padrón</span>
                </Button>
              )}
              <LayersMenu value={overlays} onChange={setOverlays} />
            </div>
            {searching && <PadronSearch onFound={onFound} onClose={() => setSearching(false)} />}
          </div>
        )}
        {inspecting && (
          <span className="absolute top-14 left-1/2 z-[500] -translate-x-1/2 rounded-full bg-foreground px-3 py-1 text-xs whitespace-nowrap text-background shadow" role="status">
            Consultando Catastro…
          </span>
        )}
        {overlays.zoning && (
          <div className="pointer-events-none absolute top-14 bottom-8 left-3 z-[500] flex flex-col justify-end [&>*]:pointer-events-auto">
            <ZoningLegend />
          </div>
        )}
        {can.manageProjects(profile) && (
          <div className="absolute top-3 right-3 z-[500] flex items-center gap-2">
            {adding && (
              <span className="rounded-full bg-foreground px-3 py-1 text-xs text-background shadow">Tocá el punto donde está la obra</span>
            )}
            <Button size="sm" variant={adding ? "outline" : "default"} className="shadow" onClick={() => setAdding((a) => !a)}>
              {adding ? <><X /> Cancelar</> : <><MapPinPlus /> <span className="max-sm:hidden">Agregar obra en el mapa</span><span className="sm:hidden">Obra</span></>}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
