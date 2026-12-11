// Padrones desde el servicio público de mapas del Ministerio de Vivienda (SIT, ArcGIS), que copia los datos de la
// Dirección Nacional de Catastro (los mismos de geoCatastro). Se consulta desde el navegador: el servicio acepta pedidos
// de otras páginas y va por https (el de Catastro, gis.catastro.gub.uy, solo por http). Solo se le manda departamento,
// localidad, padrón o un punto del mapa. La zonificación del Plan Local está guardada en zonificacion-paysandu.json.
// No importa Leaflet.

import { zoneInfo, type ZoneInfo } from "./zoning";

const SIT = "https://sit.mvot.gub.uy/arcgis/rest/services";
export const CATASTRO_SERVICE = `${SIT}/07_EXTERNO/CATASTRO/MapServer`;
/** Visor de Catastro (solo http): se abre aparte, para ver la cédula catastral y los planos */
export const GEOCATASTRO_URL = "http://visor.catastro.gub.uy/visorDNC/";

/** Capas del servicio de Catastro */
export const LAYERS = { urbanLabels: 2, urban: 3, ruralLabels: 5, rural: 6 } as const;

export type ParcelKind = "urbano" | "rural";

/** Departamentos con el código de una letra que usa Catastro */
export const CATASTRO_DEPARTMENTS = [
  { value: "G", label: "Artigas" }, { value: "A", label: "Canelones" }, { value: "E", label: "Cerro Largo" },
  { value: "L", label: "Colonia" }, { value: "Q", label: "Durazno" }, { value: "N", label: "Flores" },
  { value: "O", label: "Florida" }, { value: "P", label: "Lavalleja" }, { value: "B", label: "Maldonado" },
  { value: "V", label: "Montevideo" }, { value: "I", label: "Paysandú" }, { value: "J", label: "Río Negro" },
  { value: "F", label: "Rivera" }, { value: "C", label: "Rocha" }, { value: "H", label: "Salto" },
  { value: "M", label: "San José" }, { value: "K", label: "Soriano" }, { value: "R", label: "Tacuarembó" },
  { value: "D", label: "Treinta y Tres" },
];
export const PAYSANDU = { department: "I", locality: "AA" };

export interface Parcel {
  kind: ParcelKind;
  padron: number;
  department: string;
  /** Códigos de Catastro: departamento (una letra) y localidad (dos letras, solo urbanos) */
  departmentCode: string;
  localityCode: string | null;
  /** Localidad catastral (solo urbanos), ej.: "PAYSANDU CHACRAS" */
  locality: string | null;
  block: number | null;
  folder: string | null;
  /** Superficie en m² */
  area: number | null;
  /** "PH" (propiedad horizontal), "PC" (común) */
  regime: string | null;
  /** Sección catastral (solo rurales) */
  section: number | null;
  /** Filtro del servicio para dibujar solo este padrón */
  where: string;
  /** Rectángulo que lo contiene: [[sur, oeste], [norte, este]] */
  bounds: [[number, number], [number, number]] | null;
}

const DEPT_CODES = new Set(CATASTRO_DEPARTMENTS.map((d) => d.value));
const departmentName = (code: string) => CATASTRO_DEPARTMENTS.find((d) => d.value === code)?.label ?? code;

/** El servidor es lento por momentos: pasado este tiempo se avisa en vez de quedarse esperando */
const TIMEOUT_MS = 30_000;

async function arcgis<T>(url: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${url}?${new URLSearchParams({ ...params, f: "json" })}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`El servicio de mapas respondió ${res.status}`);
  const data = (await res.json()) as T & { error?: { message?: string } };
  if (data.error) throw new Error(data.error.message ?? "Error del servicio de mapas");
  return data;
}

type Attrs = Record<string, string | number | null>;
interface Query { features?: { attributes: Attrs }[] }
interface Extent { extent?: { xmin: number; ymin: number; xmax: number; ymax: number } | null }

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

const letters = (v: unknown) => String(v ?? "").replace(/[^A-Z]/g, "");

function toParcel(kind: ParcelKind, a: Attrs, where: string): Parcel {
  const departmentCode = letters(a.CODDEPTO);
  if (kind === "urbano") {
    return {
      kind, padron: Number(a.PADRON), department: departmentName(departmentCode), departmentCode, localityCode: letters(a.CODLOCCAT),
      locality: text(a.NOMLOCCAT), block: num(a.NUMMANCAT), folder: text(a.NUMCARCAT), area: num(a["EXT.SDE.MEF_DNC_Padrones_Urb.AREA"]),
      regime: text(a.REGIMEN), section: null, where, bounds: null,
    };
  }
  const ha = num(a.AREAHA) ?? 0;
  const m2 = num(a.AREAMC) ?? 0;
  return {
    kind, padron: Number(a.PADRON), department: departmentName(departmentCode), departmentCode, localityCode: null,
    locality: null, block: null, folder: null, area: ha || m2 ? ha * 10_000 + m2 : null, regime: null, section: num(a.SECCAT), where, bounds: null,
  };
}

/** Clave de las notas de un padrón (parcel_notes): "I-AA-3305" (urbano) o "I-R-1234" (rural); null si faltan datos */
export function parcelKey(p: Parcel): string | null {
  const key = `${p.departmentCode}-${p.kind === "urbano" ? p.localityCode : "R"}-${p.padron}`;
  return /^[A-Z]-([A-Z]{2}|R)-\d{1,9}$/.test(key) ? key : null;
}

async function extent(layer: number, where: string): Promise<Parcel["bounds"]> {
  const { extent: e } = await arcgis<Extent>(`${CATASTRO_SERVICE}/${layer}/query`, { where, returnExtentOnly: "true", outSR: "4326" });
  return e && Number.isFinite(e.xmin) ? [[e.ymin, e.xmin], [e.ymax, e.xmax]] : null;
}

const URBAN_FIELDS = "PADRON,CODDEPTO,NOMLOCCAT,CODLOCCAT,NUMMANCAT,NUMCARCAT,REGIMEN,EXT.SDE.MEF_DNC_Padrones_Urb.AREA";
const RURAL_FIELDS = "PADRON,CODDEPTO,SECCAT,AREAHA,AREAMC";

/** Busca un padrón como en geoCatastro. null si no existe; da error si no se puede consultar */
export async function findParcel(search: { kind: ParcelKind; department: string; locality: string; padron: string }): Promise<Parcel | null> {
  const padron = Number(search.padron.match(/\d+/)?.[0]);
  if (!Number.isSafeInteger(padron) || padron <= 0 || !DEPT_CODES.has(search.department)) return null;
  if (search.kind === "urbano" && !/^[A-Z]{2}$/.test(search.locality)) return null;
  const where = search.kind === "urbano"
    ? `CODDEPTO='${search.department}' AND CODLOCCAT='${search.locality}' AND PADRON=${padron}`
    : `CODDEPTO='${search.department}' AND PADRON=${padron}`;
  const layer = search.kind === "urbano" ? LAYERS.urban : LAYERS.rural;
  // Los datos y dónde queda, a la vez (el servidor es lento)
  const [data, bounds] = await Promise.all([
    arcgis<Query>(`${CATASTRO_SERVICE}/${layer}/query`, {
      where, outFields: search.kind === "urbano" ? URBAN_FIELDS : RURAL_FIELDS, returnGeometry: "false",
    }),
    extent(layer, where),
  ]);
  const first = data.features?.[0];
  if (!first) return null;
  return { ...toParcel(search.kind, first.attributes, where), bounds };
}

/** El padrón que hay en un punto del mapa (primero urbano y, si no, rural) */
export async function parcelAt(lat: number, lng: number): Promise<Parcel | null> {
  const point = { geometry: `${lng},${lat}`, geometryType: "esriGeometryPoint", inSR: "4326", spatialRel: "esriSpatialRelIntersects", returnGeometry: "false" };
  for (const kind of ["urbano", "rural"] as const) {
    const urban = kind === "urbano";
    const data = await arcgis<Query>(`${CATASTRO_SERVICE}/${urban ? LAYERS.urban : LAYERS.rural}/query`, { ...point, outFields: urban ? URBAN_FIELDS : RURAL_FIELDS });
    const a = data.features?.[0]?.attributes;
    if (!a) continue;
    const dept = letters(a.CODDEPTO);
    const where = urban
      ? `CODDEPTO='${dept}' AND CODLOCCAT='${letters(a.CODLOCCAT)}' AND PADRON=${Number(a.PADRON)}`
      : `CODDEPTO='${dept}' AND PADRON=${Number(a.PADRON)}`;
    return toParcel(kind, a, where);
  }
  return null;
}

const localities = new Map<string, Promise<{ value: string; label: string }[]>>();

/** Localidades catastrales de un departamento, para elegir dónde buscar un padrón urbano */
export function catastroLocalities(department: string): Promise<{ value: string; label: string }[]> {
  if (!DEPT_CODES.has(department)) return Promise.resolve([]);
  let p = localities.get(department);
  if (!p) {
    p = arcgis<Query>(`${CATASTRO_SERVICE}/${LAYERS.urban}/query`, {
      where: `CODDEPTO='${department}'`, outFields: "CODLOCCAT,NOMLOCCAT", returnDistinctValues: "true",
      returnGeometry: "false", orderByFields: "NOMLOCCAT",
    }).then((d) => (d.features ?? [])
      .map(({ attributes: a }) => ({ value: String(a.CODLOCCAT ?? ""), label: titleCase(String(a.NOMLOCCAT ?? "")) }))
      .filter((l) => /^[A-Z]{2}$/.test(l.value)));
    p.catch(() => localities.delete(department));
    localities.set(department, p);
  }
  return p;
}

/** "PAYSANDU CHACRAS" → "Paysandu Chacras" */
export const titleCase = (s: string) =>
  s.toLowerCase().split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

export interface ZoningFeature {
  type: "Feature";
  geometry: { type: "Polygon"; coordinates: number[][][] } | { type: "MultiPolygon"; coordinates: number[][][][] };
  properties: { NOMBRE: string };
}

let zoning: Promise<ZoningFeature[]> | null = null;

/**
 * Las zonas del Plan Local (48 formas, ~60 KB). El servicio del Ministerio tarda más de 20 segundos en mandarlas,
 * así que se usa la copia de zonificacion-paysandu.json (se actualiza con scripts/actualizar-zonificacion.mjs).
 * Se carga aparte, solo cuando hace falta.
 */
export function zoningFeatures(): Promise<ZoningFeature[]> {
  zoning ??= import("./zonificacion-paysandu.json").then((m) => (m.default.features as unknown as ZoningFeature[]).filter((f) => f.geometry));
  return zoning;
}

/** Punto dentro de un anillo (lista de [lng, lat]) */
function inRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Polígonos de una zona: el primer anillo es el borde y los demás, huecos */
const polygons = (f: ZoningFeature) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates);

function boxArea(f: ZoningFeature): number {
  const points = polygons(f).flatMap((p) => p[0]);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
}

/** La zona del Plan Local en un punto, o null si queda afuera */
export async function zoneAt(lat: number, lng: number): Promise<ZoneInfo | null> {
  const hits = (await zoningFeatures()).filter((f) =>
    polygons(f).some(([outer, ...holes]) => inRing(lng, lat, outer) && !holes.some((h) => inRing(lng, lat, h))));
  // Si se superponen (plazas y centros lineales están encima de otra zona), la más chica es la que manda
  const zone = hits.sort((a, b) => boxArea(a) - boxArea(b))[0];
  return zone ? zoneInfo(zone.properties.NOMBRE, lat) : null;
}

/** "5415" → "5.415 m²"; los rurales grandes, en hectáreas */
export function formatArea(m2: number | null): string | null {
  if (m2 === null || m2 <= 0) return null;
  if (m2 >= 10_000) return `${(m2 / 10_000).toLocaleString("es-UY", { maximumFractionDigits: 2 })} ha`;
  return `${Math.round(m2).toLocaleString("es-UY")} m²`;
}

export const REGIMES: Record<string, string> = { PH: "Propiedad horizontal", PC: "Propiedad común" };
