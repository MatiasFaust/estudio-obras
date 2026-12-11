// Capas de Leaflet para el mapa de obras: foto aérea (IDE Uruguay), padrones de Catastro, el padrón resaltado y la
// zonificación del Plan Local de Paysandú. Los datos vienen de catastro.ts y zoning.ts.

import L from "leaflet";
import { CATASTRO_SERVICE, LAYERS, zoningFeatures, type Parcel, type ZoningFeature } from "./catastro";
import { zoneInfo } from "./zoning";

const IDE_ORTHOPHOTOS = "https://mapas.ide.uy/geoserver-raster/ortofotos/wms";

/** Fotos aéreas del Estado (vuelo 2017-2018): la nacional y, encima, la urbana, más nítida */
export const aerialLayer = () =>
  L.tileLayer.wms(IDE_ORTHOPHOTOS, {
    layers: "ortofoto_nacional,ortofoto_urbana",
    format: "image/jpeg",
    maxZoom: 20,
    zIndex: 2,
    attribution: 'Fotos aéreas: <a href="https://www.gub.uy/infraestructura-datos-espaciales" target="_blank" rel="noopener noreferrer">IDE Uruguay</a>',
  });

/**
 * Una sola imagen del servicio ArcGIS ("export") para lo que se ve del mapa, que se vuelve a pedir al moverlo.
 * El servidor del Ministerio es lento por momentos: así se le pide una imagen por vista y no una por mosaico.
 * Mientras llega la nueva, queda la anterior.
 */
class ArcgisDynamicLayer extends L.Layer {
  private readonly query: string;
  private readonly opts: { pane: string; minZoom: number; attribution?: string };
  private map: L.Map | null = null;
  private image: L.ImageOverlay | null = null;
  private seq = 0;

  constructor(dynamicLayers: object[], opts: { pane: string; minZoom?: number; attribution?: string }) {
    super();
    this.opts = { minZoom: 0, ...opts };
    this.query = new URLSearchParams({
      bboxSR: "3857", imageSR: "3857", format: "png32", transparent: "true", f: "image", dynamicLayers: JSON.stringify(dynamicLayers),
    }).toString();
  }

  onAdd(map: L.Map): this {
    this.map = map;
    map.on("moveend", this.update, this);
    this.update();
    return this;
  }

  onRemove(map: L.Map): this {
    map.off("moveend", this.update, this);
    this.seq++;
    this.image?.remove();
    this.image = null;
    this.map = null;
    return this;
  }

  getAttribution(): string | null {
    return this.opts.attribution ?? null;
  }

  private update(): void {
    const map = this.map;
    if (!map) return;
    const id = ++this.seq;
    if (map.getZoom() < this.opts.minZoom) {
      this.image?.remove();
      this.image = null;
      return;
    }
    const bounds = map.getBounds();
    const size = map.getSize();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const sw = L.CRS.EPSG3857.project(bounds.getSouthWest());
    const ne = L.CRS.EPSG3857.project(bounds.getNorthEast());
    const url = `${CATASTRO_SERVICE}/export?${this.query}&bbox=${[sw.x, sw.y, ne.x, ne.y].map((n) => n.toFixed(2)).join(",")}`
      + `&size=${Math.round(size.x * ratio)},${Math.round(size.y * ratio)}&dpi=${Math.round(96 * ratio)}`;
    const next = L.imageOverlay(url, bounds, { pane: this.opts.pane, interactive: false });
    next.once("load", () => {
      if (id !== this.seq) return void next.remove();
      this.image?.remove();
      this.image = next;
    });
    next.once("error", () => next.remove());
    next.addTo(map);
  }
}

const CATASTRO_ATTRIBUTION = 'Padrones: <a href="http://visor.catastro.gub.uy/visorDNC/" target="_blank" rel="noopener noreferrer">Catastro</a> vía MVOT';

const outline = (color: number[], width: number) => ({
  type: "simple",
  symbol: { type: "esriSFS", style: "esriSFSNull", outline: { type: "esriSLS", style: "esriSLSSolid", color, width } },
});

/** Límites de los padrones (urbanos y rurales) con su número, finitos para no tapar el mapa */
export function parcelsLayer(onAerial: boolean, pane: string): L.Layer {
  const color = onAerial ? [255, 237, 160, 235] : [124, 45, 18, 220];
  const renderer = outline(color, onAerial ? 1 : 0.8);
  return new ArcgisDynamicLayer(
    [
      { id: LAYERS.urbanLabels, source: { type: "mapLayer", mapLayerId: LAYERS.urbanLabels } },
      { id: LAYERS.ruralLabels, source: { type: "mapLayer", mapLayerId: LAYERS.ruralLabels } },
      { id: LAYERS.urban, source: { type: "mapLayer", mapLayerId: LAYERS.urban }, drawingInfo: { renderer } },
      { id: LAYERS.rural, source: { type: "mapLayer", mapLayerId: LAYERS.rural }, drawingInfo: { renderer } },
    ],
    { minZoom: 12, pane, attribution: CATASTRO_ATTRIBUTION },
  );
}

/** Solo el padrón elegido, en rojo */
export function parcelHighlightLayer(parcel: Parcel, pane: string): L.Layer {
  const layer = parcel.kind === "urbano" ? LAYERS.urban : LAYERS.rural;
  return new ArcgisDynamicLayer(
    [{
      id: 100 + layer,
      source: { type: "mapLayer", mapLayerId: layer },
      definitionExpression: parcel.where,
      drawingInfo: {
        renderer: {
          type: "simple",
          symbol: {
            type: "esriSFS", style: "esriSFSSolid", color: [220, 38, 38, 60],
            outline: { type: "esriSLS", style: "esriSLSSolid", color: [220, 38, 38, 255], width: 2.5 },
          },
        },
      },
    }],
    { pane },
  );
}

/** Superficie aproximada del rectángulo que contiene una zona, para dibujar las chicas encima de las grandes */
function boxArea(f: ZoningFeature): number {
  const points = (f.geometry.coordinates as unknown[]).flat(3) as number[];
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 1 < points.length; i += 2) {
    w = Math.min(w, points[i]); e = Math.max(e, points[i]);
    s = Math.min(s, points[i + 1]); n = Math.max(n, points[i + 1]);
  }
  return (e - w) * (n - s);
}

/** Primer punto de la forma (para saber si la zona es de Casa Blanca) */
const firstLat = (f: ZoningFeature) => ((f.geometry.coordinates as unknown[]).flat(3) as number[])[1] ?? 0;

/** Zonificación del Plan Local: colores del plano y la sigla encima. Se carga sola; si falla, avisa con onError */
export function zoningLayer(onError: (e: unknown) => void): L.GeoJSON {
  const layer = L.geoJSON(undefined, {
    interactive: false,
    style: (f) => {
      const zone = zoneInfo(String(f?.properties?.NOMBRE ?? ""), Number(f?.properties?.lat ?? 0));
      return { color: "#374151", opacity: 0.55, weight: 1, fillColor: zone.color, fillOpacity: 0.42 };
    },
    onEachFeature: (f, l) => {
      const zone = zoneInfo(String(f.properties?.NOMBRE ?? ""), Number(f.properties?.lat ?? 0));
      if (zone.code) l.bindTooltip(zone.code, { permanent: true, direction: "center", className: "zone-code", interactive: false });
    },
  });
  zoningFeatures()
    .then((features) => {
      const sorted = [...features]
        .sort((a, b) => boxArea(b) - boxArea(a))
        .map((f) => ({ ...f, properties: { ...f.properties, lat: firstLat(f) } }));
      layer.addData({ type: "FeatureCollection", features: sorted } as unknown as GeoJSON.GeoJsonObject);
    })
    .catch(onError);
  return layer;
}
