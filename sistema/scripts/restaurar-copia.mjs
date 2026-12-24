// Lee una copia de seguridad (el Excel de "Descargar copia") y arma el SQL para volver a cargar lo que falte.
// No se conecta a ningún lado: el SQL se revisa y se ejecuta en el SQL Editor de Supabase.
// Solo agrega lo que no está: si un registro existe, no lo toca.
//
//   node scripts/restaurar-copia.mjs "copia.xlsx"                      cuenta qué hay en la copia
//   node scripts/restaurar-copia.mjs "copia.xlsx" --con <texto> …      SQL de los registros que tienen ese texto (un id, por ejemplo)
//   node scripts/restaurar-copia.mjs "copia.xlsx" --tablas a,b …       SQL de esas tablas (se puede combinar con --con)
//   node scripts/restaurar-copia.mjs "copia.xlsx" --todo               SQL de todo (para un proyecto nuevo)
//
// El SQL tiene datos de clientes: guardarlo en supabase/datos-reales/, que no se sube a GitHub.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';

const RAW_SHEET = 'Datos para restaurar';

const decode = (s) => s
  .replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e]
    ?? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))))
  .replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
const textOf = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => decode(m[1])).join('');

/** Hojas del Excel como texto: { nombre: [[celda, …], …] }. Sirve también si lo volvieron a guardar con Excel */
export function readSheets(bytes) {
  const files = unzipSync(bytes);
  const xml = (path) => (files[path] ? strFromU8(files[path]) : '');
  const attr = (tag, name) => decode(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? '');
  const shared = [...xml('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const targets = new Map([...xml('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)].map(([t]) => [attr(t, 'Id'), attr(t, 'Target')]));
  const sheets = {};
  for (const [tag] of xml('xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)) {
    const target = targets.get(attr(tag, 'r:id')).replace(/^\/?(xl\/)?/, 'xl/');
    sheets[attr(tag, 'name')] = [...xml(target).matchAll(/<row\s[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map(([, row = '']) => {
      const cells = [];
      for (const [, attrs, body = ''] of row.matchAll(/<c(\s[^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const letters = attr(attrs, 'r').replace(/\d+/, '');
        const index = [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
        const value = decode(body.match(/<v>([^<]*)<\/v>/)?.[1] ?? '');
        cells[index] = attr(attrs, 't') === 's' ? shared[Number(value)] : attr(attrs, 't') === 'inlineStr' ? textOf(body) : value;
      }
      return Array.from(cells, (c) => c ?? '');
    });
  }
  return sheets;
}

/** Los registros de la copia, por tabla y en orden de carga: { budgets: [{…}], … } */
export function readBackup(bytes) {
  const rows = readSheets(bytes)[RAW_SHEET];
  if (!rows) throw new Error(`El archivo no tiene la hoja "${RAW_SHEET}".`);
  const records = new Map();
  for (const [table, key, part, json] of rows.slice(1)) {
    const id = `${table}\n${key}`;
    if (!records.has(id)) records.set(id, { table, parts: [] });
    records.get(id).parts[Number(part) - 1] = json;
  }
  const data = {};
  for (const { table, parts } of records.values()) (data[table] ??= []).push(JSON.parse(Array.from(parts, (p) => p ?? '').join('')));
  return data;
}

/** Se queda con algunas tablas y con los registros que tengan ese texto */
export function pick(data, { tables, containing } = {}) {
  return Object.fromEntries(Object.entries(data)
    .filter(([t]) => !tables || tables.includes(t))
    .map(([t, rows]) => [t, containing ? rows.filter((r) => JSON.stringify(r).includes(containing)) : rows])
    .filter(([, rows]) => rows.length));
}

const literal = (v) => `'${v.replaceAll("'", "''")}'`;

/** SQL que agrega los registros que no estén, sin disparar los triggers (los datos ya vienen calculados) */
export function restoreSql(data) {
  const out = ['begin;', 'set local session_replication_role = replica;'];
  for (const [table, rows] of Object.entries(data)) {
    if (!/^[a-z_]+$/.test(table)) throw new Error(`Tabla inesperada: ${table}`);
    if (!rows.length) continue;
    // Solo las columnas que tiene la copia: si después se agregó alguna, queda con su valor por defecto
    const columns = [...new Set(rows.flatMap(Object.keys))].map((c) => `"${c}"`).join(', ');
    out.push(`insert into public.${table} (${columns}) overriding system value
  select ${columns} from jsonb_populate_recordset(null::public.${table}, ${literal(JSON.stringify(rows))}::jsonb)
  on conflict do nothing;`);
  }
  // Los números que siguen (historial y códigos OB-AAAA-NNN) no pueden repetir los que se cargaron
  for (const table of ['activity_log', 'permit_file_moves']) {
    if (data[table]?.length) out.push(`select setval(pg_get_serial_sequence('public.${table}', 'id'), (select max(id) from public.${table}));`);
  }
  if (data.projects?.length) {
    out.push(`insert into public.project_code_counters (year, last)
  select split_part(code, '-', 2)::int, max(split_part(code, '-', 3)::int) from public.projects where code ~ '^OB-\\d{4}-\\d+$' group by 1
  on conflict (year) do update set last = greatest(public.project_code_counters.last, excluded.last);`);
  }
  out.push('commit;');
  return out.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, ...args] = process.argv.slice(2);
  const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  if (!file) {
    console.error('Uso: node scripts/restaurar-copia.mjs "copia.xlsx" [--con texto] [--tablas a,b] [--todo]');
    process.exit(1);
  }
  const data = pick(readBackup(readFileSync(file)), { tables: option('--tablas')?.split(','), containing: option('--con') });
  const summary = Object.entries(data).map(([t, rows]) => `${t}: ${rows.length}`).join('\n') || 'Nada coincide.';
  if (args.length) {
    console.error(summary);
    console.log(restoreSql(data));
  } else {
    console.log(summary);
  }
}
