// Contenido de la ventanita que se abre al buscar un padrón o tocar el mapa: datos de Catastro, la zona del Plan Local
// y accesos (obras del estudio en ese padrón, crear una obra, Google Maps y geoCatastro). Arma el HTML a mano porque
// Leaflet no usa React.

import { googleMapsUrl } from "@/lib/format";
import type { ZoneRules } from "@/lib/types";
import { formatArea, GEOCATASTRO_URL, REGIMES, titleCase, type Parcel } from "./catastro";
import { DECREE_URL, zoneLabel, type ZoneInfo } from "./zoning";

/** Lo principal de la ficha de la zona, para mostrar en una línea */
export function rulesSummary(rules: ZoneRules | null | undefined): string | null {
  if (!rules) return null;
  const parts = [
    rules.fos && `FOS ${rules.fos}`,
    rules.fot && `FOT ${rules.fot}`,
    rules.height && `Altura ${rules.height}`,
    rules.front_setback && `Retiro frontal ${rules.front_setback}`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export interface Inspection {
  point: { lat: number; lng: number };
  parcel: Parcel | null;
  zone: ZoneInfo | null;
  /** Lo que el estudio anotó de esa zona (FOS, retiros…) */
  rules: ZoneRules | null;
  /** Obras del estudio cargadas con ese padrón */
  projects: { id: string; name: string }[];
  /** Para crear una obra en ese padrón (null si no tiene permiso) */
  addHref: string | null;
  /** Cambia en cada búsqueda o toque, para volver a dibujar */
  key: number;
  /** Encuadrar el padrón (al buscarlo) o dejar el mapa donde está (al tocarlo) */
  fit: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function link(text: string, href: string, className: string, onOpen?: (href: string) => void): HTMLAnchorElement {
  const a = el("a", className, text);
  a.href = href;
  if (onOpen) {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      onOpen(href);
    });
  } else {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  return a;
}

export function inspectionPopup(i: Inspection, open: (href: string) => void, onDetails: () => void): HTMLElement {
  const root = el("div", "grid gap-1 min-w-52 max-w-72 text-xs");
  root.dataset.testid = "padron-popup";
  const p = i.parcel;

  root.append(el("strong", "text-sm font-semibold", p ? `Padrón ${p.padron}` : "Punto del mapa"));
  if (p) {
    const where = p.kind === "urbano"
      ? `${p.locality ? titleCase(p.locality) : "Urbano"} · ${p.department}`
      : `Rural · ${p.department}${p.section ? ` · sección ${p.section}` : ""}`;
    root.append(el("div", "text-muted-foreground", where));
    const facts = [
      p.block !== null ? `Manzana ${p.block}` : null,
      p.folder ? `Carpeta ${p.folder}` : null,
      formatArea(p.area),
      p.regime && REGIMES[p.regime] ? REGIMES[p.regime] : null,
    ].filter(Boolean);
    if (facts.length) root.append(el("div", "", facts.join(" · ")));
  } else {
    root.append(el("div", "text-muted-foreground", "Acá no hay un padrón de Catastro."));
  }

  const zone = el("div", "mt-1 flex items-start gap-1.5");
  if (i.zone) {
    const dot = el("span", "mt-0.5 inline-block size-2.5 shrink-0 rounded-sm border border-black/20");
    dot.style.background = i.zone.color;
    const body = el("span", "");
    body.append(el("b", "font-medium", zoneLabel(i.zone)));
    body.append(document.createTextNode(i.zone.article ? ` (${i.zone.article}) ` : " "));
    body.append(link("Ver decreto", DECREE_URL, "text-primary underline"));
    zone.append(dot, body);
  } else {
    zone.append(el("span", "text-muted-foreground", "Fuera de la zonificación del Plan Local de Paysandú."));
  }
  root.append(zone);
  const summary = rulesSummary(i.rules);
  if (summary) root.append(el("div", "pl-4 text-muted-foreground", summary));

  if (i.parcel || i.zone) {
    const label = i.parcel && i.zone ? "Ficha de la zona y notas del padrón" : i.parcel ? "Notas del padrón" : "Ficha de la zona";
    const details = el("button", "mt-1 w-fit cursor-pointer rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90", label);
    details.type = "button";
    details.addEventListener("click", onDetails);
    root.append(details);
  }

  for (const project of i.projects) {
    const row = el("div", "mt-1");
    row.append(document.createTextNode("Obra del estudio: "), link(project.name, `/obras/${project.id}`, "font-medium text-primary", open));
    root.append(row);
  }

  const actions = el("div", "mt-1.5 flex flex-wrap gap-x-3 gap-y-1 font-medium");
  if (i.addHref) actions.append(link(p ? "+ Obra en este padrón" : "+ Obra acá", i.addHref, "text-primary", open));
  actions.append(link("Google Maps", googleMapsUrl(i.point.lat, i.point.lng), "text-muted-foreground"));
  if (p) actions.append(link("geoCatastro", GEOCATASTRO_URL, "text-muted-foreground"));
  root.append(actions);
  return root;
}
