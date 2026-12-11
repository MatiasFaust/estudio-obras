// Zonificación del Plan Local de Ordenamiento Territorial de Paysandú (Decreto 7719/018, plano P4 "Zonificación y
// acceso al puerto", agosto 2017). Las zonas vienen del servicio público del Ministerio de Vivienda (SIT, instrumento
// 5185); acá están sus nombres oficiales (del decreto), el artículo y el color del plano. No importa Leaflet.

export const PLAN_ID = 5185;
export const PLAN_NAME = "Plan Local de Paysandú (Decreto 7719/018)";
export const DECREE_URL = "https://sit.mvot.gub.uy/docs/instrumentos/5185/PLPaysandu.pdf";

export interface ZoneInfo {
  /** Clave de su ficha en la base (zone_rules): la sigla, y "CB-" adelante en Casa Blanca */
  key: string;
  /** Como figura en el plano, ej.: "ZUC" */
  code: string;
  name: string;
  /** Artículo del decreto, ej.: "art. 23" */
  article: string | null;
  color: string;
  group: "urbana" | "suburbana" | "casa-blanca" | "otras";
}

type Def = Omit<ZoneInfo, "code" | "key">;
const z = (name: string, article: string | null, color: string, group: ZoneInfo["group"]): Def => ({ name, article, color, group });

/** Por código, tal como lo devuelve el servicio */
const ZONES: Record<string, Def> = {
  ZUC: z("Zona Urbana Central", "art. 23", "#bb3327", "urbana"),
  CL1: z("Centro Lineal 1", "art. 25", "#8c1d40", "urbana"),
  CL2: z("Centro Lineal 2", "art. 34", "#8c1d40", "urbana"),
  CL3: z("Centro Lineal 3 (Av. España)", "art. 25", "#8c1d40", "urbana"),
  CL4: z("Centro Lineal 4 (Av. República Argentina)", "art. 34", "#8c1d40", "urbana"),
  CL6: z("Centro Lineal 6", null, "#8c1d40", "urbana"),
  ZUN1: z("Zona Urbana Norte 1", "art. 28", "#ed926e", "urbana"),
  ZUN2: z("Zona Urbana Norte 2", "art. 30", "#fbbc9f", "urbana"),
  "SECTOR INDUSTRIAL": z("Sector Industrial", "art. 29", "#d31665", "urbana"),
  ZUS: z("Zona Urbana Sur", "art. 31", "#f4b48a", "urbana"),
  ZUE: z("Zona Urbana Este (ZUE1 y ZUE2)", "arts. 33 a 36", "#f3d17a", "urbana"),
  ZUSF: z("Zona Urbana San Félix", "art. 37", "#efab7e", "urbana"),
  ZNR: z("Zona Urbana Ribereña Norte", "art. 38", "#f09f68", "urbana"),
  ZFE: z("Zona de Fragilidad Ecosistémica", "arts. 43 y 45", "#b2df8a", "urbana"),
  A: z("Zona Urbana de Desarrollo Sur, sector A", "arts. 44 y 45", "#caf0c6", "urbana"),
  B1: z("Zona Urbana de Desarrollo Sur, sector B1", "arts. 47 y 48", "#c4c4c4", "urbana"),
  B2: z("Zona Urbana de Desarrollo Sur, sector B2", "arts. 47 y 49", "#ff943c", "urbana"),
  C: z("Zona Urbana de Desarrollo Sur, sector C", "art. 50", "#dbdbdb", "urbana"),
  D: z("Zona Urbana de Desarrollo Sur, sector D", "art. 51", "#ffedc5", "urbana"),
  PLAZAS: z("Plaza", null, "#ff7e7f", "otras"),
  "PARQUE MUNICIPAL": z("Parque Municipal (Centro Cívico y Jardín Botánico)", null, "#caf0c6", "otras"),
  "PARQUE LINEAL": z("Parque lineal de recuperación del arroyo", null, "#8eec8f", "otras"),
  "PROYECTO PARQUE URBANO": z("Proyecto de parque urbano y plataforma logística", null, "#9fd5a8", "otras"),
  "PREDIO EXPROPIADO": z("Predio expropiado (vertedero de cueros)", null, "#bdbdbd", "otras"),
  SU1: z("Zona Suburbana SU1", "art. 53", "#2f832b", "suburbana"),
  SU2: z("Zona Suburbana SU2", "art. 54", "#71a72b", "suburbana"),
  SU3: z("Zona Suburbana SU3", "art. 55", "#86c05c", "suburbana"),
  "SU4.1": z("Zona Suburbana de usos mixtos SU4.1", "arts. 56 y 57", "#c7ee39", "suburbana"),
  "SU4.2": z("Zona Suburbana de usos mixtos SU4.2", "arts. 56 y 58", "#22c690", "suburbana"),
  SU5: z("Zona Suburbana SU5", "art. 59", "#3e7a2a", "suburbana"),
  SU6: z("Zona Suburbana SU6", "art. 60", "#f6c561", "suburbana"),
  SU7: z("Zona Suburbana Industrial Norte SU7 (ANCAP)", "art. 61", "#44aa0e", "suburbana"),
  SU8: z("Zona de desarrollo industrial SU8 y relleno sanitario", "art. 62", "#fbc29c", "suburbana"),
  STP: z("Zona Suburbana de Prioridad Turística (Corrales de Abasto)", "art. 63", "#f6a821", "suburbana"),
  CONSTANCIA: z("Zona Suburbana Constancia", "art. 66", "#925b19", "suburbana"),
};

/** Casa Blanca repite siglas de la ciudad (ZUS, ZUE) con otro significado */
const CASA_BLANCA: Record<string, Def> = {
  ZUP: z("Casa Blanca: Zona Urbana Patrimonial", "art. 71", "#a96bb4", "casa-blanca"),
  ZUF: z("Casa Blanca: Zona Urbana Frigorífico", "art. 72", "#4e4b9a", "casa-blanca"),
  ZUS: z("Casa Blanca: Zona Urbana Servicios", "art. 73", "#7e2822", "casa-blanca"),
  ZUB: z("Casa Blanca: Zona Urbana Basotti", "art. 74", "#741f75", "casa-blanca"),
  ZUE: z("Casa Blanca: Zona Urbana de Expansión", "art. 70", "#ff6700", "casa-blanca"),
  ZUT: z("Casa Blanca: Zona Urbana de Uso Turístico", "art. 76", "#e183c2", "casa-blanca"),
};

/** Casa Blanca queda al sur de la ciudad, por debajo de esta latitud */
const CASA_BLANCA_LAT = -32.385;

/** Algunos nombres largos llegan con los acentos rotos: se reconocen por el comienzo */
const LONG_NAMES = ["PARQUE LINEAL", "PARQUE MUNICIPAL", "PROYECTO PARQUE URBANO", "PREDIO EXPROPIADO", "SECTOR INDUSTRIAL"];

/** Clave válida para la base: mayúsculas, números, espacios, puntos y guiones (hasta 60) */
const toKey = (s: string) => s.normalize("NFD").replace(/[^A-Z0-9 .-]/g, "").slice(0, 60).trim() || "ZONA";

/** Datos de una zona a partir del nombre que trae el servicio y de dónde queda (latitud) */
export function zoneInfo(rawCode: string, lat: number): ZoneInfo {
  const raw = rawCode.trim().toUpperCase();
  const code = LONG_NAMES.find((n) => raw.startsWith(n)) ?? raw;
  const cb = lat < CASA_BLANCA_LAT ? CASA_BLANCA[code] : undefined;
  const def = cb ?? ZONES[code] ?? CASA_BLANCA[code];
  const shown = LONG_NAMES.includes(code) ? "" : code;
  const key = toKey((def?.group === "casa-blanca" ? "CB-" : "") + code);
  return def
    ? { key, code: shown, ...def }
    : { key, code: shown || raw, name: raw, article: null, color: "#9ca3af", group: "otras" };
}

/** Texto corto para mostrar: "ZUC · Zona Urbana Central" */
export const zoneLabel = (zone: ZoneInfo) => (zone.code ? `${zone.code} · ${zone.name}` : zone.name);

/** Referencias del plano, en orden: urbanas, suburbanas, Casa Blanca y otras */
export const ZONE_LEGEND: ZoneInfo[] = [
  ...Object.entries(ZONES).map(([code, d]) => ({ key: toKey(code), code: LONG_NAMES.includes(code) ? "" : code, ...d })),
  ...Object.entries(CASA_BLANCA).map(([code, d]) => ({ key: toKey(`CB-${code}`), code, ...d })),
].sort((a, b) => ["urbana", "suburbana", "casa-blanca", "otras"].indexOf(a.group) - ["urbana", "suburbana", "casa-blanca", "otras"].indexOf(b.group));
