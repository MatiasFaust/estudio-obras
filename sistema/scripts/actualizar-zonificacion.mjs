// Baja la zonificación del Plan Local de Paysandú (Decreto 7719/018) del servicio público del Ministerio de Vivienda
// (SIT, instrumento 5185) y la guarda en src/components/map/zonificacion-paysandu.json, que usa el mapa de obras.
// El servicio tarda (a veces más de 20 segundos), por eso se guarda una copia. Si la Intendencia cambia el plan:
//   node scripts/actualizar-zonificacion.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const URL_ZONAS = 'https://sit.mvot.gub.uy/arcgis/rest/services/01_INOT/ORDENAMIENTO_TERRITORIAL/MapServer/62/query';
const params = new URLSearchParams({
  where: 'ID_INSTRUM=5185', outFields: 'NOMBRE', outSR: '4326', geometryPrecision: '6',
  maxAllowableOffset: '0.00002', f: 'geojson',
});
const res = await fetch(`${URL_ZONAS}?${params}`, { headers: { 'User-Agent': 'Mozilla/5.0 (estudio-rf; actualizar-zonificacion)' } });
if (!res.ok) throw new Error(`El servicio respondió ${res.status}`);
const data = await res.json();
const features = (data.features ?? [])
  .filter((f) => f.geometry && f.properties?.NOMBRE)
  .map((f) => ({ type: 'Feature', properties: { NOMBRE: String(f.properties.NOMBRE).trim() }, geometry: f.geometry }));
if (features.length < 40) throw new Error(`Llegaron ${features.length} zonas: se esperaban unas 48`);

const out = join(import.meta.dirname, '..', 'src', 'components', 'map', 'zonificacion-paysandu.json');
const today = new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD, hora local
writeFileSync(out, JSON.stringify({
  type: 'FeatureCollection',
  fuente: 'Ministerio de Vivienda y Ordenamiento Territorial (SIT), instrumento 5185: Plan Local de Paysandú, Decreto 7719/018',
  descargado: today,
  features,
}) + '\n');
console.log(`${features.length} zonas guardadas en ${out}`);
