// Pruebas de la base de datos: aplica las migraciones en un PostgreSQL real (PGlite)
// con una simulación mínima de Supabase, y verifica permisos (RLS), triggers y validaciones.
// Ejecutar: npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { restoreSql } from '../scripts/restaurar-copia.mjs';

const ROOT = join(import.meta.dirname, '..', 'supabase');
const MIGRATIONS = readdirSync(join(ROOT, 'migrations')).filter((f) => f.endsWith('.sql')).sort().map((f) => join(ROOT, 'migrations', f));
const SEED = join(ROOT, 'seed.sql');
let fails = 0;
const check = (c, msg) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + msg); };

// --- Simulación mínima de Supabase
const SUPABASE = `
  create role authenticated nologin;
  create role anon nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select jsonb_build_object('email', (select email from auth.users where id = auth.uid())) $$;
  grant usage on schema auth to authenticated;
  grant execute on all functions in schema auth to authenticated;
  create publication supabase_realtime;
`;

const db = new PGlite();
await db.exec(SUPABASE);

for (const file of MIGRATIONS) await db.exec(readFileSync(file, 'utf8'));
await db.exec(`
  grant usage on schema public to authenticated;
  grant all on all tables in schema public to authenticated;
  grant all on all sequences in schema public to authenticated;
`);
console.log('OK   migración aplicada sin errores');

const ADMIN = '00000000-0000-0000-0000-000000000001';
const ARQ = '00000000-0000-0000-0000-000000000002';
const COLAB = '00000000-0000-0000-0000-000000000003';
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${ADMIN}', 'admin@estudio.uy', '{"full_name":"Ana Admin"}'),
    ('${ARQ}', 'arq@estudio.uy', '{"full_name":"Bruno Arquitecto"}'),
    ('${COLAB}', 'colab@estudio.uy', '{}');
`);
const profiles = (await db.query('select email, full_name, role from public.profiles order by email')).rows;
check(profiles.length === 3 && profiles.every((p) => p.role === 'colaborador'), 'trigger crea perfiles (rol colaborador por defecto)');

// Primer administrador desde el SQL Editor (sin usuario autenticado)
await db.exec(`update public.profiles set role = 'admin' where email = 'admin@estudio.uy'`);
check((await db.query(`select role from profiles where id = '${ADMIN}'`)).rows[0].role === 'admin', 'SQL Editor puede crear el primer administrador');

// Seed de datos ficticios
await db.exec(readFileSync(SEED, 'utf8'));
console.log('OK   seed.sql aplicado sin errores');

async function as(user, sql, params) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
async function fails_(user, sql) {
  try { await as(user, sql); return false; } catch (e) { return e.message; }
}

// --- Administrador nombra arquitecto
await as(ADMIN, `update profiles set role = 'arquitecto' where id = '${ARQ}'`);
check((await db.query(`select role from profiles where id='${ARQ}'`)).rows[0].role === 'arquitecto', 'administrador cambia roles');
const esc = await fails_(COLAB, `update profiles set role = 'admin' where id = '${COLAB}'`);
check(!!esc && /administrador/.test(esc), 'colaborador NO puede auto-asignarse administrador');

// --- Arquitecto crea cliente y obra
const client = (await as(ARQ, `insert into clients (name, phone) values ('Cliente SQL', '099') returning id`)).rows[0].id;
const proj = (await as(ARQ, `insert into projects (name, address, client_id, lat, lng) values ('Obra SQL', 'Calle 1', '${client}', -32.32, -58.08) returning id, code, progress, created_by`)).rows[0];
check(/^OB-\d{4}-\d{3}$/.test(proj.code), `código automático (${proj.code})`);
check(proj.created_by === ARQ, 'created_by = usuario autenticado');
const proj2 = (await as(ARQ, `insert into projects (name, address) values ('Obra SQL 2', 'Calle 2') returning code`)).rows[0];
check(proj2.code > proj.code, `códigos correlativos (${proj.code} → ${proj2.code})`);

// Etapas → avance ponderado
await as(ARQ, `insert into project_stages (project_id, name, weight, progress) values ('${proj.id}', 'A', 40, 100), ('${proj.id}', 'B', 60, 50)`);
let pr = (await db.query(`select progress from projects where id='${proj.id}'`)).rows[0].progress;
check(pr === 70, `avance ponderado por etapas = 70 (${pr})`);
await as(ARQ, `update projects set progress_mode = 'manual', manual_progress = 85 where id = '${proj.id}'`);
pr = (await db.query(`select progress from projects where id='${proj.id}'`)).rows[0].progress;
check(pr === 85, `avance manual = 85 (${pr})`);
await as(ARQ, `update projects set progress = 3 where id = '${proj.id}'`);
pr = (await db.query(`select progress from projects where id='${proj.id}'`)).rows[0].progress;
check(pr === 85, 'el avance no se puede falsear escribiendo la columna');
await as(ARQ, `update projects set code = 'HACK' where id = '${proj.id}'`);
check((await db.query(`select code from projects where id='${proj.id}'`)).rows[0].code === proj.code, 'el código no se puede modificar');

// Validaciones
check(!!(await fails_(ARQ, `insert into projects (name, address, start_date, due_date) values ('X obra', 'Y calle', '2026-05-01', '2026-01-01')`)), 'rechaza fin anterior al inicio');
check(!!(await fails_(ARQ, `insert into clients (name, email) values ('Mal correo', 'no-es-correo')`)), 'rechaza correo inválido');
check(!!(await fails_(ARQ, `insert into projects (name, address, lat) values ('Sin lng', 'Calle', -32)`)), 'rechaza lat sin lng');

// Estado y archivado
await as(ARQ, `update projects set status = 'en_construccion' where id = '${proj.id}'`);
await as(ARQ, `update projects set status = 'archivada' where id = '${proj.id}'`);
const arch = (await db.query(`select status, status_before_archive from projects where id='${proj.id}'`)).rows[0];
check(arch.status === 'archivada' && arch.status_before_archive === 'en_construccion', 'archivar guarda el estado anterior');

// --- Colaborador: sin asignación no ve nada
let seen = (await as(COLAB, `select id from projects`)).rows.length;
check(seen === 0, `colaborador sin asignar ve 0 obras (${seen})`);
check((await as(COLAB, `select id from clients`)).rows.length === 0, 'colaborador sin asignar ve 0 clientes');
await as(ARQ, `insert into project_members (project_id, user_id) values ('${proj.id}', '${COLAB}')`);
seen = (await as(COLAB, `select id from projects`)).rows.length;
check(seen === 1, `colaborador asignado ve solo su obra (${seen})`);
check((await as(COLAB, `select id from clients`)).rows.length === 1, 'colaborador ve solo el cliente de su obra');
const upd = (await as(COLAB, `update projects set name = 'hackeado' where id = '${proj.id}' returning id`)).rows.length;
check(upd === 0, 'colaborador NO puede editar obras (RLS)');
check(!!(await fails_(COLAB, `insert into projects (name, address) values ('Colab obra', 'Calle')`)), 'colaborador NO puede crear obras');
check(!!(await fails_(COLAB, `insert into project_stages (project_id, name) values ('${proj.id}', 'X')`)), 'colaborador NO puede crear etapas');
const del = (await as(ARQ, `delete from projects where id = '${proj.id}' returning id`)).rows.length;
check(del === 0, 'arquitecto NO puede eliminar obras definitivamente (solo admin)');

// Notas
const note = (await as(COLAB, `insert into notes (project_id, title, content_text, author_id) values ('${proj.id}', 'Nota colab', 'texto', '${COLAB}') returning id`)).rows[0].id;
check(!!note, 'colaborador agrega notas en su obra');
const otherId = (await db.query(`select id from projects where name = 'Obra SQL 2'`)).rows[0].id;
check(!!(await fails_(COLAB, `insert into notes (project_id, title, author_id) values ('${otherId}', 'X', '${COLAB}')`)), 'colaborador NO agrega notas en obras ajenas');
check(!!(await fails_(COLAB, `insert into notes (project_id, title, author_id) values (null, 'Suplantación', '${ARQ}')`)), 'no se puede firmar una nota como otro usuario');
const arqNote = (await as(ARQ, `insert into notes (project_id, title, author_id) values ('${proj.id}', 'Nota arq', '${ARQ}') returning id`)).rows[0].id;
const updNote = (await as(COLAB, `update notes set title = 'x' where id = '${arqNote}' returning id`)).rows.length;
check(updNote === 0, 'colaborador NO edita notas ajenas');
const idea = (await as(COLAB, `insert into notes (project_id, title, author_id) values (null, 'Idea general', '${COLAB}') returning id`)).rows[0].id;
check(!!idea, 'colaborador agrega ideas del estudio');

// Historial
const log = (await as(ARQ, `select a.summary, p.full_name from activity_log a left join profiles p on p.id = a.actor_id order by a.id`)).rows;
const summaries = log.map((l) => l.summary).join('\n');
check(summaries.includes('creó la obra') && summaries.includes('cambió el estado') && summaries.includes('archivó la obra') && summaries.includes('agregó la etapa') && summaries.includes('ajustó manualmente'), 'historial automático de obra, estado, etapas y avance');
check(log.some((l) => l.summary.includes('Nota colab') && l.full_name === 'colab'), 'historial registra el autor de cada cambio');
check(!!(await fails_(ARQ, `insert into activity_log (entity_type, action, summary) values ('x','x','falso')`)), 'nadie puede escribir el historial a mano');
const colabLog = (await as(COLAB, `select count(*)::int as n from activity_log where project_id is null`)).rows[0].n;
check(colabLog === 0, 'colaborador no ve historial general (solo de sus obras)');

// --- Pagos (solo administradores)
await db.exec(`update profiles set role = 'admin' where id = '${ADMIN}'`);
const payProj = (await db.query(`select id from projects where name = 'Obra SQL 2'`)).rows[0].id;
await as(ADMIN, `insert into project_finances (project_id, agreed_amount, currency) values ('${payProj}', 1000, 'USD')`);
await as(ADMIN, `insert into payments (project_id, amount, currency, concept) values ('${payProj}', 300, 'USD', 'Adelanto')`);
await as(ADMIN, `insert into payments (project_id, amount, currency, exchange_rate, concept) values ('${payProj}', 8000, 'UYU', 40, 'Pago en pesos')`);
const paid = (await db.query(`select sum(amount_contract)::float as s from payments where project_id = '${payProj}'`)).rows[0].s;
check(paid === 500, `pago en pesos convertido con cotización (total en USD = ${paid})`);
check(!!(await fails_(ADMIN, `insert into payments (project_id, amount, currency, concept) values ('${payProj}', 100, 'UYU', 'Sin cotización')`)), 'exige cotización si la moneda difiere de la acordada');
check(!!(await fails_(ADMIN, `insert into payments (project_id, amount, currency, concept) values ('${payProj}', -5, 'USD', 'Negativo')`)), 'rechaza montos negativos');
await as(ADMIN, `update payments set exchange_rate = 40 where project_id = '${payProj}' and currency = 'USD'`);
await as(ADMIN, `update project_finances set currency = 'UYU', agreed_amount = 40000 where project_id = '${payProj}'`);
const paidUyu = (await db.query(`select sum(amount_contract)::float as s from payments where project_id = '${payProj}'`)).rows[0].s;
check(paidUyu === 20000, `cambiar la moneda acordada recalcula los pagos (total en UYU = ${paidUyu})`);
check((await as(ARQ, `select id from payments`)).rows.length === 0, 'arquitecto NO ve pagos');
check((await as(ARQ, `select project_id from project_finances`)).rows.length === 0, 'arquitecto NO ve montos acordados');
check(!!(await fails_(ARQ, `insert into payments (project_id, amount, currency, concept) values ('${payProj}', 1, 'UYU', 'x')`)), 'arquitecto NO registra pagos');
check((await as(ARQ, `select id from activity_log where entity_type = 'payment'`)).rows.length === 0, 'arquitecto NO ve el historial de pagos');
check((await as(ADMIN, `select id from activity_log where entity_type = 'payment'`)).rows.length >= 3, 'administrador ve el historial de pagos');

// Clientes: no borrar con obras
await db.exec(`update profiles set role = 'admin' where id = '${ADMIN}'`);
check(!!(await fails_(ADMIN, `delete from clients where id = '${client}'`)), 'no se puede borrar un cliente con obras (FK restrict)');
// Admin elimina obra (cascada de etapas y notas)
const delAdmin = (await as(ADMIN, `delete from projects where id = '${proj.id}' returning id`)).rows.length;
check(delAdmin === 1, 'administrador elimina obra');
const orphan = (await db.query(`select (select count(*) from project_stages where project_id='${proj.id}')::int s, (select count(*) from notes where project_id='${proj.id}')::int n`)).rows[0];
check(orphan.s === 0 && orphan.n === 0, 'eliminar obra borra sus etapas y notas');

// --- Presupuestos en PDF (solo administradores)
const budgetProj = (await db.query(`select id from projects where name = 'Obra SQL 2'`)).rows[0].id;
const budget = (await as(ADMIN, `insert into budgets (project_id, number, recipient, price, payment_terms, includes)
  values ('${budgetProj}', '2094', 'Sr. Cliente', 102000, '[{"label":"al comenzar","percent":35}]', '["3 imágenes"]') returning id, status`)).rows[0];
check(budget.status === 'pendiente', 'presupuesto nuevo queda como pendiente');
await as(ADMIN, `update budgets set status = 'aceptado' where id = '${budget.id}'`);
check((await as(ADMIN, `select summary from activity_log where entity_id = '${budget.id}' order by id`)).rows.some((r) => r.summary.includes('2094') && r.summary.includes('aceptado')), 'historial registra el presupuesto y su estado');
check(!!(await fails_(ADMIN, `insert into budgets (project_id, price) values ('${budgetProj}', -1)`)), 'rechaza precios negativos');
// El presupuesto aceptado (2094, $ 102.000) pasa a ser el monto acordado de la obra
const fin = (await db.query(`select agreed_amount::float as a, currency, notes from project_finances where project_id = '${budgetProj}'`)).rows[0];
check(fin && fin.a === 102000 && fin.currency === 'UYU' && fin.notes.includes('2094'), `presupuesto aceptado → monto acordado de la obra (${fin ? fin.a + ' ' + fin.currency : 'sin monto'})`);
await as(ADMIN, `insert into budgets (project_id, number, price, status) values ('${budgetProj}', '2096', 150000, 'pendiente')`);
check((await db.query(`select agreed_amount::float as a from project_finances where project_id = '${budgetProj}'`)).rows[0].a === 102000, 'un presupuesto pendiente no cambia el monto acordado');
check(!!(await fails_(ADMIN, `insert into budgets (project_id, status) values ('${budgetProj}', 'borrador')`)), 'el estado "borrador" ya no existe (ahora es "pendiente")');
// Presupuesto manual, sin obra: guarda su cliente, padrón y servicio
const manual = (await as(ADMIN, `insert into budgets (kind, number, client_name, padron, service, price, status)
  values ('manual', '2100', 'Cliente suelto', '1234', 'Regularización', 50000, 'aceptado') returning id, project_id, kind`)).rows[0];
check(manual.kind === 'manual' && manual.project_id === null, 'presupuesto manual sin obra');
check((await as(ADMIN, `select summary from activity_log where entity_id = '${manual.id}'`)).rows.some((r) => r.summary.includes('Cliente suelto')), 'historial de un presupuesto sin obra');
check(!!(await fails_(ADMIN, `insert into budgets (kind) values ('otro')`)), 'solo dos tipos: membretado o manual');
// Vincularlo después a una obra y pasarlo a "en ejecución" → monto acordado de esa obra
const otherProj = (await as(ADMIN, `insert into projects (name, address) values ('Obra presupuesto manual', 'Calle 9') returning id`)).rows[0].id;
await as(ADMIN, `update budgets set project_id = '${otherProj}', status = 'en_ejecucion' where id = '${manual.id}'`);
check((await db.query(`select agreed_amount::float as a from project_finances where project_id = '${otherProj}'`)).rows[0]?.a === 50000, 'vinculado a una obra y en ejecución → monto acordado');
await as(ADMIN, `delete from projects where id = '${otherProj}'`);
check((await db.query(`select project_id from budgets where id = '${manual.id}'`)).rows[0]?.project_id === null, 'si se borra la obra, el presupuesto queda (sin obra)');
// Pagos de un presupuesto sin obra (2100, $ 50.000): se registran en el presupuesto, en su moneda
await as(ADMIN, `insert into payments (budget_id, amount, currency, concept) values ('${manual.id}', 20000, 'UYU', 'Seña')`);
await as(ADMIN, `insert into payments (budget_id, amount, currency, exchange_rate, concept) values ('${manual.id}', 100, 'USD', 40, 'En dólares')`);
const budgetPaid = (await db.query(`select sum(amount_contract)::float as s from payments where budget_id = '${manual.id}'`)).rows[0].s;
check(budgetPaid === 24000, `pagos de un presupuesto sin obra, en su moneda (${budgetPaid})`);
check((await as(ADMIN, `select summary from activity_log where entity_type = 'payment' and summary like '%pago%presupuesto 2100 (Cliente suelto)%'`)).rows.length === 2, 'historial de los pagos del presupuesto');
check(!!(await fails_(ADMIN, `insert into payments (project_id, budget_id, amount, currency, concept) values ('${budgetProj}', '${manual.id}', 1, 'UYU', 'Doble')`)), 'un pago no puede ser de una obra y de un presupuesto a la vez');
check(!!(await fails_(ADMIN, `insert into payments (amount, currency, concept) values (1, 'UYU', 'Huérfano')`)), 'un pago tiene que ser de una obra o de un presupuesto');
check(!!(await fails_(ARQ, `insert into payments (budget_id, amount, currency, concept) values ('${manual.id}', 1, 'UYU', 'x')`)), 'arquitecto NO registra pagos de presupuestos');
check(!!(await fails_(ADMIN, `update budgets set currency = 'USD' where id = '${manual.id}'`)), 'cambiar la moneda del presupuesto exige cotización en sus pagos');
// Al vincularlo a una obra, sus pagos pasan a la obra
const linkProj = (await as(ADMIN, `insert into projects (name, address) values ('Obra vinculada después', 'Calle 10') returning id`)).rows[0].id;
await as(ADMIN, `update budgets set project_id = '${linkProj}' where id = '${manual.id}'`);
const moved = (await db.query(`select count(*)::int as n, sum(amount_contract)::float as s from payments where project_id = '${linkProj}' and budget_id is null`)).rows[0];
check(moved.n === 2 && moved.s === 24000, `vinculado a una obra: sus pagos pasan a la obra (${moved.n} pagos, ${moved.s})`);
// Si se borra un presupuesto sin obra, se borran sus pagos
const loose = (await as(ADMIN, `insert into budgets (kind, number, price) values ('manual', '2101', 1000) returning id`)).rows[0].id;
await as(ADMIN, `insert into payments (budget_id, amount, currency, concept) values ('${loose}', 500, 'UYU', 'Mitad')`);
await as(ADMIN, `delete from budgets where id = '${loose}'`);
check((await db.query(`select count(*)::int as n from payments where budget_id = '${loose}'`)).rows[0].n === 0, 'borrar un presupuesto sin obra borra sus pagos');
check(!!(await fails_(ADMIN, `insert into budgets (project_id, includes) values ('${budgetProj}', '{"no":"lista"}')`)), 'lo que incluye tiene que ser una lista');
check((await as(ARQ, `select id from budgets`)).rows.length === 0, 'arquitecto NO ve presupuestos');
check(!!(await fails_(ARQ, `insert into budgets (project_id) values ('${budgetProj}')`)), 'arquitecto NO crea presupuestos');
check((await as(ARQ, `select id from budget_settings`)).rows.length === 0, 'arquitecto NO ve la plantilla (firmas)');
await as(ADMIN, `update budget_settings set studio_name = 'Estudio SQL', signers = '[{"name":"Firma","title":"Arq.","image":"data:image/png;base64,AAAA"}]'`);
check((await as(ADMIN, `select studio_name from budget_settings`)).rows[0].studio_name === 'Estudio SQL', 'administrador edita la plantilla');
check(!!(await fails_(ADMIN, `insert into budget_settings (id) values (false)`)), 'la plantilla es una sola');
await as(ADMIN, `update budget_settings set logo = 'data:image/png;base64,AAAA'`);
check((await as(ADMIN, `select logo from budget_settings`)).rows[0].logo.startsWith('data:image/png'), 'plantilla: guarda el logo principal');
check((await as(ADMIN, `select responsibles from budget_settings`)).rows[0].responsibles.length === 0, 'plantilla: sin opciones de responsables al principio');
await as(ADMIN, `update budget_settings set responsibles = '["Persona Uno","Persona Dos"]'`);
check((await as(ADMIN, `select responsibles from budget_settings`)).rows[0].responsibles[1] === 'Persona Dos', 'plantilla: guarda las opciones de responsables');
check(!!(await fails_(ADMIN, `update budget_settings set responsibles = '"no es lista"'`)), 'plantilla: las opciones de responsables tienen que ser una lista');
await as(ADMIN, `update budgets set responsible = 'Roni y Jimena' where id = '${budget.id}'`);
check((await as(ADMIN, `select responsible from budgets where id = '${budget.id}'`)).rows[0].responsible === 'Roni y Jimena', 'presupuesto: guarda los responsables');
check((await as(ADMIN, `select responsible from budgets where number = '2096'`)).rows[0].responsible === '', 'presupuesto: sin responsables queda vacío');
check(!!(await fails_(ADMIN, `update budgets set responsible = repeat('x', 200) where id = '${budget.id}'`)), 'presupuesto: rechaza responsables demasiado largos');

// Expedientes: desde un presupuesto o a mano; solo administradores
const pf = (await as(ADMIN, `insert into permit_files (budget_id, budget_number, padron, client_name, service, file_number, office, task)
  values ('${budget.id}', '2094', '1520', 'Cliente SQL', 'Reforma', '21/0224/2026', 'planeamiento_urbano', 'grafico_veraz') returning id, created_by`)).rows[0];
check(pf.created_by === ADMIN, 'expedientes: el administrador crea uno desde un presupuesto');
await as(ADMIN, `update permit_files set office = 'edificaciones', task = 'inspeccion_final' where id = '${pf.id}'`);
const pfRow = (await as(ADMIN, `select office, task from permit_files where id = '${pf.id}'`)).rows[0];
check(pfRow.office === 'edificaciones' && pfRow.task === 'inspeccion_final', 'expedientes: se cambian oficina y tarea');
check(!!(await fails_(ADMIN, `update permit_files set office = 'otra' where id = '${pf.id}'`)), 'expedientes: solo las oficinas de la lista');
check(!!(await fails_(ADMIN, `update permit_files set task = 'otra' where id = '${pf.id}'`)), 'expedientes: solo las tareas de la lista');
await as(ADMIN, `update permit_files set office = 'ordenamiento_territorial', task = 'en_espera' where id = '${pf.id}'`);
const pfNew = (await as(ADMIN, `select office, task from permit_files where id = '${pf.id}'`)).rows[0];
check(pfNew.office === 'ordenamiento_territorial' && pfNew.task === 'en_espera', 'expedientes: Ordenamiento Territorial y En espera');
await as(ADMIN, `update permit_files set task = 'terminado' where id = '${pf.id}'`);
check((await as(ADMIN, `select task from permit_files where id = '${pf.id}'`)).rows[0].task === 'terminado', 'expedientes: se puede marcar como terminado');
check((await as(ADMIN, `insert into permit_files (client_name, file_number) values ('A mano', '21/0001/2025') returning id`)).rows.length === 1, 'expedientes: se puede cargar uno sin presupuesto');
check((await as(ARQ, `select id from permit_files`)).rows.length === 0, 'expedientes: el arquitecto NO los ve');
check(!!(await fails_(ARQ, `insert into permit_files (client_name) values ('x')`)), 'expedientes: el arquitecto NO los crea');
const tmpBudget = (await as(ADMIN, `insert into budgets (kind, number, price) values ('manual', '2199', 1000) returning id`)).rows[0].id;
const tmpPf = (await as(ADMIN, `insert into permit_files (budget_id, budget_number, client_name) values ('${tmpBudget}', '2199', 'Se queda') returning id`)).rows[0].id;
await as(ADMIN, `delete from budgets where id = '${tmpBudget}'`);
const kept = (await as(ADMIN, `select budget_id, budget_number from permit_files where id = '${tmpPf}'`)).rows[0];
check(kept && kept.budget_id === null && kept.budget_number === '2199', 'expedientes: si se borra el presupuesto, el expediente queda con sus datos');

// Expedientes con fechas: ingreso, último movimiento (solo, al cambiar oficina o tarea) e historial
const todayUy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montevideo' }).format(new Date());
const dates = async (id) => {
  const r = (await as(ADMIN, `select entered_on::text as entered, moved_on::text as moved from permit_files where id = '${id}'`)).rows[0];
  return { entered: r.entered, moved: r.moved };
};
const moves = (id, user = ADMIN) => as(user, `select kind, old_office, old_task, office, task, actor_id from permit_file_moves where permit_file_id = '${id}' order by id`).then((r) => r.rows);
const dNew = (await as(ADMIN, `insert into permit_files (client_name, office, task) values ('Fechas', 'edificaciones', 'grafico_veraz') returning id`)).rows[0].id;
check((await dates(dNew)).entered === null && (await dates(dNew)).moved === todayUy, `expedientes: uno nuevo sin fechas queda con último movimiento hoy en Uruguay (${JSON.stringify(await dates(dNew))}, hoy ${todayUy})`);
const dIn = (await as(ADMIN, `insert into permit_files (client_name, entered_on) values ('Con ingreso', '2026-03-10') returning id`)).rows[0].id;
check(JSON.stringify(await dates(dIn)) === '{"entered":"2026-03-10","moved":"2026-03-10"}', `expedientes: con fecha de ingreso, el último movimiento arranca ese día (${JSON.stringify(await dates(dIn))})`);
const m0 = await moves(dNew);
check(m0.length === 1 && m0[0].kind === 'creado' && m0[0].office === 'edificaciones' && m0[0].task === 'grafico_veraz' && m0[0].actor_id === ADMIN, `expedientes: el historial anota quién lo creó y cómo (${JSON.stringify(m0)})`);
await as(ADMIN, `update permit_files set notes = 'solo una nota', entered_on = '2026-01-05' where id = '${dIn}'`);
check((await dates(dIn)).moved === '2026-03-10' && (await moves(dIn)).length === 1, 'expedientes: cambiar notas o el ingreso no cuenta como movimiento');
await as(ADMIN, `update permit_files set task = 'levantar_observaciones' where id = '${dIn}'`);
const m1 = await moves(dIn);
check((await dates(dIn)).moved === todayUy, `expedientes: al cambiar la tarea, el último movimiento pasa a hoy (${(await dates(dIn)).moved})`);
check(m1.length === 2 && m1[1].kind === 'cambio' && m1[1].old_task === null && m1[1].task === 'levantar_observaciones' && m1[1].actor_id === ADMIN, `expedientes: el historial anota el cambio de tarea, de qué a qué y quién (${JSON.stringify(m1[1])})`);
await as(ADMIN, `update permit_files set office = 'planeamiento_urbano', moved_on = '2026-04-02' where id = '${dIn}'`);
check((await dates(dIn)).moved === '2026-04-02' && (await moves(dIn)).at(-1).old_office === null && (await moves(dIn)).at(-1).office === 'planeamiento_urbano', 'expedientes: si al cambiar ponen la fecha a mano, queda esa fecha');
await as(ADMIN, `update permit_files set office = 'planeamiento_urbano', task = 'levantar_observaciones' where id = '${dIn}'`);
check((await moves(dIn)).length === 3, 'expedientes: volver a guardar lo mismo no suma al historial');
check((await moves(dIn, ARQ)).length === 0, 'expedientes: el arquitecto NO ve el historial');
check(!!(await fails_(ADMIN, `insert into permit_file_moves (permit_file_id, office) values ('${dIn}', 'edificaciones')`)), 'expedientes: el historial no se escribe a mano');
await as(ADMIN, `update permit_file_moves set task = 'terminado' where permit_file_id = '${dIn}'`);
await as(ADMIN, `delete from permit_file_moves where permit_file_id = '${dIn}'`);
check((await moves(dIn)).length === 3 && (await moves(dIn)).every((m) => m.task !== 'terminado'), 'expedientes: el historial no se cambia ni se borra a mano');
await as(ADMIN, `delete from permit_files where id = '${dIn}'`);
check((await db.query(`select count(*)::int as n from permit_file_moves where permit_file_id = '${dIn}'`)).rows[0].n === 0, 'expedientes: al eliminar el expediente se va su historial');

// Pestañas de los presupuestos y sus check lists: solo administradores, y se van con el presupuesto
const tabBudget = (await as(ADMIN, `insert into budgets (kind, number, price) values ('manual', '2300', 1000) returning id`)).rows[0].id;
const tabOther = (await as(ADMIN, `insert into budgets (kind, number, price) values ('manual', '2301', 1000) returning id`)).rows[0].id;
const btab = (await as(ADMIN, `insert into budget_tabs (budget_id, name) values ('${tabBudget}', 'Intendencia') returning id, created_by`)).rows[0];
check(btab.created_by === ADMIN, 'presupuesto: el administrador agrega una pestaña');
check(!!(await fails_(ADMIN, `insert into budget_tabs (budget_id, name) values ('${tabBudget}', '   ')`)), 'presupuesto: la pestaña necesita un nombre');
const taskItems = JSON.stringify([{ id: 'a', text: 'Pedir cédula', done: true, heading: false }]);
await as(ADMIN, `insert into budget_checklists (budget_id, title, items) values ('${tabBudget}', 'Para empezar', $1)`, [taskItems]);
await as(ADMIN, `insert into budget_checklists (budget_id, tab_id) values ('${tabBudget}', '${btab.id}')`);
const tasks0 = (await as(ADMIN, `select title, tab_id, items->0->>'done' as d from budget_checklists where budget_id = '${tabBudget}' order by title`)).rows;
check(tasks0.length === 2 && tasks0[0].title === '' && tasks0[0].tab_id === btab.id && tasks0[1].tab_id === null && tasks0[1].d === 'true', 'presupuesto: guarda listas en Tareas y en la pestaña');
// Las del Panel: solo las que tienen algo sin marcar (la de arriba está toda marcada, y un título no cuenta)
await as(ADMIN, `insert into budget_checklists (budget_id, title, items) values ('${tabOther}', 'Solo títulos', '[{"id":"t","text":"Planos","done":false,"heading":true}]'), ('${tabOther}', 'Falta algo', '[{"id":"t","text":"Planos","done":false,"heading":true},{"id":"b","text":"Timbre","done":false,"heading":false}]')`);
const undone = (who) => as(who, `select title from budget_checklists where items @> '[{"done":false,"heading":false}]'`).then((q) => q.rows.map((x) => x.title).join());
check((await undone(ADMIN)) === 'Falta algo' && (await undone(ARQ)) === '', 'presupuesto: el Panel pide solo las listas con algo sin marcar');
check(!!(await fails_(ADMIN, `insert into budget_checklists (budget_id, tab_id) values ('${tabOther}', '${btab.id}')`)), 'presupuesto: una lista no puede ir a la pestaña de otro presupuesto');
check(!!(await fails_(ADMIN, `insert into budget_checklists (budget_id, items) values ('${tabBudget}', '{"a":1}')`)), 'presupuesto: los ítems tienen que ser una lista');
check((await as(ARQ, `select id from budget_tabs`)).rows.length === 0 && (await as(ARQ, `select id from budget_checklists`)).rows.length === 0, 'presupuesto: el arquitecto NO ve las pestañas ni las tareas');
check(!!(await fails_(ARQ, `insert into budget_checklists (budget_id) values ('${tabBudget}')`)) && !!(await fails_(COLAB, `insert into budget_tabs (budget_id, name) values ('${tabBudget}', 'x')`)), 'presupuesto: solo el administrador las crea');
await as(ADMIN, `delete from budget_tabs where id = '${btab.id}'`);
check((await as(ADMIN, `select title from budget_checklists where budget_id = '${tabBudget}'`)).rows.map((r) => r.title).join() === 'Para empezar', 'presupuesto: al eliminar la pestaña se van sus listas y Tareas queda');
await as(ADMIN, `insert into budget_tabs (budget_id, name) values ('${tabBudget}', 'Otra')`);
await as(ADMIN, `delete from budgets where id in ('${tabBudget}', '${tabOther}')`);
check((await db.query(`select (select count(*) from budget_tabs)::int + (select count(*) from budget_checklists)::int as n`)).rows[0].n === 0, 'presupuesto: al eliminarlo se van sus pestañas y tareas');

// Documentos (check lists): el equipo las ve, crea y edita; borrarlas, solo administradores
const clItems = JSON.stringify([{ id: 'a', text: 'Del cliente', done: false, heading: true }, { id: 'b', text: 'Cédula', done: true, heading: false }]);
const cl = (await as(ARQ, `insert into checklists (title, client_name, items) values ('Permiso de construcción', 'Cliente SQL', $1) returning id, created_by`, [clItems])).rows[0];
check(cl.created_by === ARQ, 'documentos: el arquitecto crea una check list');
await as(ADMIN, `update checklists set items = jsonb_set(items, '{1,done}', 'false') where id = '${cl.id}'`);
check((await as(ARQ, `select items->1->>'done' as d from checklists where id = '${cl.id}'`)).rows[0].d === 'false', 'documentos: se marcan y desmarcan los ítems');
check(!!(await fails_(ADMIN, `insert into checklists (title) values ('   ')`)), 'documentos: el título es obligatorio');
check(!!(await fails_(ADMIN, `insert into checklists (title, items) values ('x', '{"a":1}')`)), 'documentos: los ítems tienen que ser una lista');
check(!!(await fails_(ADMIN, `insert into checklists (title, items) values ('x', (select jsonb_agg(i) from generate_series(1, 301) i))`)), 'documentos: hasta 300 ítems');
check((await as(COLAB, `select id from checklists`)).rows.length === 0, 'documentos: el colaborador NO las ve');
check(!!(await fails_(COLAB, `insert into checklists (title) values ('x')`)), 'documentos: el colaborador NO las crea');
await as(ARQ, `delete from checklists where id = '${cl.id}'`);
check((await as(ADMIN, `select id from checklists where id = '${cl.id}'`)).rows.length === 1, 'documentos: el arquitecto NO las borra');
await as(ADMIN, `delete from checklists where id = '${cl.id}'`);
check((await as(ADMIN, `select id from checklists where id = '${cl.id}'`)).rows.length === 0, 'documentos: el administrador las borra');
await as(ADMIN, `update budget_settings set calc_types = '[{"name":"Reforma","fee_per_m2":1200,"wages_per_m2":1.5,"build_cost_per_m2":null}]', wage_value = 2200, expenses_fixed = 15000`);
const calc = (await as(ADMIN, `select calc_types, wage_value::float as w, iva_rate::float as iva from budget_settings`)).rows[0];
check(calc.calc_types[0].name === 'Reforma' && calc.w === 2200 && calc.iva === 22, 'calculadora: valores guardados en la plantilla (IVA 22% por defecto)');
check(!!(await fails_(ADMIN, `update budget_settings set iva_rate = 150`)), 'calculadora: rechaza un IVA mayor a 100%');

// Mapa: ficha de cada zona del Plan Local y notas de los padrones
await as(ARQ, `insert into zone_rules (zone_key, fos, height, front_setback) values ('ZUC', '80 %', '9 m', '4 m')`);
const zr = (await as(COLAB, `select fos, height, updated_by from zone_rules where zone_key = 'ZUC'`)).rows[0];
check(zr && zr.fos === '80 %' && zr.updated_by === ARQ, 'zonas: el arquitecto completa la ficha y todos la ven');
await as(ADMIN, `insert into zone_rules (zone_key, fos) values ('ZUC', '70 %') on conflict (zone_key) do update set fos = excluded.fos`);
const zr2 = (await as(ARQ, `select fos, height, updated_by from zone_rules where zone_key = 'ZUC'`)).rows[0];
check(zr2.fos === '70 %' && zr2.height === '9 m' && zr2.updated_by === ADMIN, 'zonas: se actualiza y queda quién la cambió');
check(!!(await fails_(COLAB, `insert into zone_rules (zone_key, fos) values ('SU1', 'x')`)), 'zonas: el colaborador NO edita fichas');
check(!!(await fails_(ARQ, `insert into zone_rules (zone_key) values ('zuc; drop')`)), 'zonas: la sigla tiene que ser como las del plan');
check(!!(await fails_(ARQ, `update zone_rules set notes = repeat('x', 5000) where zone_key = 'ZUC'`)), 'zonas: rechaza textos demasiado largos');
const pn = (await as(ARQ, `insert into parcel_notes (parcel_key, body) values ('I-AA-3305', 'Plaza: no edificable') returning id, author_id`)).rows[0];
check(pn.author_id === ARQ, 'padrones: el arquitecto agrega una nota');
check((await as(COLAB, `select body from parcel_notes where parcel_key = 'I-AA-3305'`)).rows.length === 1, 'padrones: el colaborador ve las notas');
check(!!(await fails_(COLAB, `insert into parcel_notes (parcel_key, body) values ('I-AA-3305', 'x')`)), 'padrones: el colaborador NO agrega notas');
check(!!(await fails_(ARQ, `insert into parcel_notes (parcel_key, body, author_id) values ('I-AA-3305', 'x', '${ADMIN}')`)), 'padrones: no se firma una nota como otro');
check(!!(await fails_(ARQ, `insert into parcel_notes (parcel_key, body) values ('Paysandú 3305', 'x')`)), 'padrones: la clave del padrón tiene formato fijo');
check(!!(await fails_(ARQ, `insert into parcel_notes (parcel_key, body) values ('I-R-12', '   ')`)), 'padrones: no acepta notas vacías');
const adminPn = (await as(ADMIN, `insert into parcel_notes (parcel_key, body) values ('I-R-1000', 'Rural') returning id`)).rows[0].id;
check((await as(ARQ, `delete from parcel_notes where id = '${adminPn}' returning id`)).rows.length === 0, 'padrones: el arquitecto NO borra notas ajenas');
check((await as(ADMIN, `delete from parcel_notes where id = '${pn.id}' returning id`)).rows.length === 1, 'padrones: el administrador borra cualquier nota');

// --- Estudio de desarrollo
const DEVCOLAB = '00000000-0000-0000-0000-000000000004';
await db.exec(`insert into auth.users (id, email) values ('${DEVCOLAB}', 'dev@rfm.uy')`);
await db.exec(`update profiles set desarrollo = 'admin' where id = '${ADMIN}'`);
await db.exec(`update profiles set arquitectura = false, desarrollo = 'colaborador' where id = '${DEVCOLAB}'`);
check((await db.query(`select arquitectura, desarrollo from profiles where id = '${COLAB}'`)).rows[0].arquitectura === true, 'usuarios nuevos: acceso a arquitectura por defecto, sin desarrollo');
const devEsc = await fails_(COLAB, `update profiles set desarrollo = 'admin' where id = '${COLAB}'`);
check(!!devEsc && /desarrollo/.test(devEsc), 'nadie puede darse acceso a desarrollo a sí mismo');
check(!!(await fails_(DEVCOLAB, `update profiles set arquitectura = true where id = '${DEVCOLAB}'`)), 'usuario de desarrollo NO puede darse acceso a arquitectura');

const house = (await as(ADMIN, `insert into dev_properties (name, address, lat, lng) values ('Casa SQL', 'Calle 3', -32.33, -58.09) returning id, status`)).rows[0];
check(house.status === 'desocupada', 'propiedad nueva queda desocupada');
const lot = (await as(ADMIN, `insert into dev_properties (name, kind, status) values ('Terreno SQL', 'terreno', 'terreno_baldio') returning id`)).rows[0].id;
const tenant = (await as(ADMIN, `insert into dev_tenants (name, phone) values ('Inquilino SQL', '099 111') returning id`)).rows[0].id;
const lease = (await as(ADMIN, `insert into dev_leases (property_id, tenant_id, start_date, end_date, rent_amount, currency)
  values ('${house.id}', '${tenant}', current_date - 40, current_date + 300, 25000, 'UYU') returning id`)).rows[0].id;
const st = async (id) => (await db.query(`select status from dev_properties where id = '${id}'`)).rows[0].status;
check((await st(house.id)) === 'alquilada', 'contrato vigente → la casa pasa a "alquilada"');
const overlap = await fails_(ADMIN, `insert into dev_leases (property_id, tenant_id, start_date, rent_amount) values ('${house.id}', '${tenant}', current_date, 1000)`);
check(!!overlap && /contrato/.test(overlap), 'no permite dos contratos superpuestos en la misma casa');
await as(ADMIN, `insert into dev_rent_payments (lease_id, period, amount) values ('${lease}', date_trunc('month', current_date)::date, 25000)`);
check(!!(await fails_(ADMIN, `insert into dev_rent_payments (lease_id, period, amount) values ('${lease}', '2026-05-15', 100)`)), 'el mes cobrado siempre es el día 1');
check(!!(await fails_(ADMIN, `insert into dev_rent_payments (lease_id, period, amount) values ('${lease}', '2026-05-01', 0)`)), 'rechaza cobros en cero');
check(!!(await fails_(ADMIN, `delete from dev_tenants where id = '${tenant}'`)), 'no se puede borrar un inquilino con contratos');

check((await as(DEVCOLAB, `select id from dev_properties`)).rows.length === 2, 'colaborador de desarrollo ve las propiedades');
check((await as(DEVCOLAB, `select id from dev_tenants`)).rows.length === 0, 'colaborador de desarrollo NO ve inquilinos');
check((await as(DEVCOLAB, `select id from dev_leases`)).rows.length === 0, 'colaborador de desarrollo NO ve contratos');
check((await as(DEVCOLAB, `select id from dev_rent_payments`)).rows.length === 0, 'colaborador de desarrollo NO ve cobros');
check(!!(await fails_(DEVCOLAB, `insert into dev_properties (name) values ('Intruso')`)), 'colaborador de desarrollo NO crea propiedades');
check((await as(DEVCOLAB, `select id from projects`)).rows.length === 0, 'usuario solo de desarrollo NO ve obras del estudio');
check((await as(DEVCOLAB, `select id from notes`)).rows.length === 0, 'usuario solo de desarrollo NO ve notas ni ideas del estudio');
check((await as(DEVCOLAB, `select zone_key from zone_rules`)).rows.length === 0 && (await as(DEVCOLAB, `select id from parcel_notes`)).rows.length === 0,
  'usuario solo de desarrollo NO ve fichas de zonas ni notas de padrones');
check((await as(ARQ, `select id from dev_properties`)).rows.length === 0, 'arquitecto sin acceso a desarrollo NO ve propiedades');

await as(ADMIN, `update dev_leases set terminated_on = current_date - 1 where id = '${lease}'`);
check((await st(house.id)) === 'desocupada', 'al terminar el contrato la casa vuelve a "desocupada"');
check((await st(lot)) === 'terreno_baldio', 'terreno baldío conserva su estado');
await as(ADMIN, `delete from dev_properties where id = '${house.id}'`);
check((await db.query(`select count(*)::int as n from dev_leases where id = '${lease}'`)).rows[0].n === 0, 'borrar una propiedad borra sus contratos y cobros');

// Seed visible
const seedCount = (await as(ADMIN, `select count(*)::int as n from projects where name like '%(DEMO)%'`)).rows[0].n;
check(seedCount > 0, `seed: ${seedCount} obras ficticias marcadas (DEMO)`);

// --- Horas de trabajo: solo administradores, sin pisarse, con su costo y su conteo
const wb = (await db.query('select id, number, client_name from budgets order by id limit 1')).rows[0];
const hours = (person, from, to, extra = {}) => as(ADMIN, 'insert into work_hours (person, work_date, start_min, end_min, budget_id, title, hourly_cost, currency) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id, created_by',
  [person, extra.day ?? '2026-12-21', from, to, extra.budget === undefined ? wb.id : extra.budget, extra.title ?? 'Presupuesto', extra.cost ?? null, extra.currency ?? 'UYU']);
const tryHours = async (...a) => { try { await hours(...a); return ''; } catch (e) { return e.message; } };
const h1 = (await hours('Laura', 540, 690, { cost: 800 })).rows[0];
check(h1.created_by === ADMIN, 'horas: el administrador marca horas en un presupuesto');
check((await tryHours('Laura', 660, 720)) === 'Ya hay horas marcadas en ese horario.', 'horas: una persona no puede tener dos cosas a la misma hora');
check((await tryHours('Laura', 690, 720, { cost: 800 })) === '' && (await tryHours('Diego', 540, 600, { cost: 1000.5 })) === '', 'horas: una detrás de la otra sí, y otra persona a la misma hora también');
check(!!(await fails_(ADMIN, `update work_hours set end_min = 705 where id = '${h1.id}'`)) && !(await fails_(ADMIN, `update work_hours set start_min = 525 where id = '${h1.id}'`)), 'horas: al cambiar el horario tampoco se pisan (y no choca con sí misma)');
check(!!(await tryHours('Laura', 607, 660, { day: '2026-12-22' })) && !!(await tryHours('Laura', 600, 600, { day: '2026-12-22' })) && !!(await tryHours('Laura', 1380, 1455, { day: '2026-12-22' })) && !!(await tryHours(' ', 600, 660, { day: '2026-12-22' })), 'horas: de a cuartos de hora, dentro del día y con persona');
await hours('Laura', 600, 645, { day: '2026-12-22' });
await hours('Laura', 700 - 40, 720, { day: '2026-12-22', budget: null, title: 'Reunión', cost: 20, currency: 'USD' });
const totalsOf = async () => (await as(ADMIN, "select person, currency, minutes, cost::float8 as cost, minutes_without_cost as w, last_date::text as last from work_totals where budget_id is not null order by person")).rows;
check(JSON.stringify(await totalsOf()) === JSON.stringify([{ person: 'Diego', currency: 'UYU', minutes: 60, cost: 1000.5, w: 0, last: '2026-12-21' }, { person: 'Laura', currency: 'UYU', minutes: 240, cost: 2600, w: 45, last: '2026-12-22' }]), `horas: conteo por presupuesto y persona (${JSON.stringify(await totalsOf())})`);
await as(ADMIN, "insert into work_rates (person, hourly_cost) values ('Laura', 800) on conflict (person) do update set hourly_cost = excluded.hourly_cost");
await as(ADMIN, `insert into work_colors (budget_id, color) values ('${wb.id}', 'azul') on conflict (budget_id) do update set color = excluded.color`);
check(!!(await fails_(ADMIN, `update work_colors set color = '#ff0000' where budget_id = '${wb.id}'`)), 'horas: el color es uno de los nombres');
for (const [who, name] of [[ARQ, 'arquitecto'], [COLAB, 'colaborador']]) {
  const seen = (await as(who, 'select (select count(*) from work_hours)::int + (select count(*) from work_rates)::int + (select count(*) from work_colors)::int + (select count(*) from work_totals)::int as n')).rows[0].n;
  check(seen === 0 && !!(await fails_(who, "insert into work_hours (person, work_date, start_min, end_min) values ('X', '2026-12-23', 540, 600)")), `horas: el ${name} no las ve ni las carga`);
}
await db.exec('begin');
await db.exec(`delete from budgets where id = '${wb.id}'`);
const leftHours = (await db.query("select count(*)::int as n, count(budget_id)::int as linked, min(title) as title from work_hours")).rows[0];
check(leftHours.n === 5 && leftHours.linked === 0 && leftHours.title === 'Presupuesto' && (await db.query('select 1 from work_colors')).rows.length === 0, 'horas: al borrar el presupuesto las horas quedan, con su nombre');
await db.exec('rollback');

// --- Copia de seguridad: entran todas las tablas, y con ella se recupera todo, igual que estaba
// Las tablas de la copia y su clave, leídas de src/lib/data/backup-tables.ts
const BACKUP_TABLES = Object.fromEntries([...readFileSync(join(ROOT, '..', 'src', 'lib', 'data', 'backup-tables.ts'), 'utf8')
  .matchAll(/^ {2}(\w+): \[(.+)\],\r?$/gm)].map(([, t, key]) => [t, JSON.parse(`[${key}]`)]));
const tableNames = (await db.query("select tablename from pg_tables where schemaname = 'public' order by 1")).rows.map((r) => r.tablename);
// El contador de códigos de obra no se puede leer desde la página: se vuelve a calcular al restaurar
const missing = tableNames.filter((t) => t !== 'project_code_counters' && !(t in BACKUP_TABLES));
check(missing.length === 0, `copia: están todas las tablas de la base (faltan: ${missing.join(', ') || 'ninguna'})`);
await as(ADMIN, "insert into notes (title, content, content_text, category) values ('Con ''comillas'' y ñandú', '{\"type\":\"doc\",\"a\":\"50 % \\\\ \\\"x\\\"\"}', E'dos\nrenglones', 'idea')");
/** Todas las filas de todas las tablas, como las lee la página (JSON) y en el orden de su clave */
const snapshot = async (from) => {
  const out = {};
  for (const [t, key] of Object.entries(BACKUP_TABLES)) out[t] = (await from.query(`select to_jsonb(t) as r from public.${t} t order by ${key.join(', ')}`)).rows.map((x) => x.r);
  return out;
};
const copy = await snapshot(db);
const filled = Object.entries(copy).filter(([, rows]) => rows.length).map(([t]) => t);
const same = (a, b, view = (x) => x) => Object.keys(BACKUP_TABLES).filter((t) => JSON.stringify(a[t].map(view)) !== JSON.stringify(b[t].map(view)));
const counter = async (from) => JSON.stringify((await from.query('select year, last from project_code_counters order by year')).rows);
// Se borran por error un presupuesto y una obra (con lo que se va con ellos): vuelven, y lo demás no cambia.
// Lo que seguía cargado y apuntaba a lo borrado quedó sin ese vínculo: como la copia solo agrega, no lo repone (docs/RESPALDOS.md)
const unlinked = (row) => { const rest = { ...row }; for (const k of ['project_id', 'budget_id', 'updated_at']) delete rest[k]; return rest; };
const lostProject = copy.projects.find((p) => copy.payments.some((x) => x.project_id === p.id)) ?? copy.projects[0];
await db.exec(`delete from budgets where id = '${copy.budgets[0].id}'; delete from projects where id = '${lostProject.id}'`);
const damaged = same(copy, await snapshot(db), unlinked);
await db.exec(restoreSql(copy));
// El historial de actividad suma las líneas de lo que se borró: eso está bien
const now2 = await snapshot(db);
now2.activity_log = now2.activity_log.filter((a) => copy.activity_log.some((x) => x.id === a.id));
const restored = same(copy, now2, unlinked);
check(damaged.includes('budgets') && damaged.includes('projects') && restored.length === 0, `copia: recupera lo que se borró por error y no cambia el resto (se había dañado: ${damaged.join(', ')}; distinto después: ${restored.join(', ') || 'nada'})`);
// En una base nueva y vacía
const fresh = new PGlite();
await fresh.exec(SUPABASE);
for (const file of MIGRATIONS) await fresh.exec(readFileSync(file, 'utf8'));
// Las migraciones cargan la plantilla vacía de los presupuestos: la de la copia es la buena
await fresh.exec('delete from budget_settings');
await fresh.exec(restoreSql(copy));
const different = same(copy, await snapshot(fresh));
check(different.length === 0, `copia: en una base nueva queda todo igual (${filled.length} tablas con datos; distinto: ${different.join(', ') || 'nada'})`);
check((await counter(fresh)) === (await counter(db)), `copia: los códigos de obra siguen desde donde estaban (${await counter(fresh)})`);
await fresh.close();

// La migración de fechas de los expedientes no cambia los que ya estaban cargados
const FECHAS = MIGRATIONS.find((m) => m.includes('20261221000001_expedientes_fechas'));
const prev = new PGlite();
await prev.exec(SUPABASE);
for (const file of MIGRATIONS.filter((m) => m < FECHAS)) await prev.exec(readFileSync(file, 'utf8'));
await prev.exec(`insert into permit_files (client_name, file_number, office, task, notes, created_at, updated_at)
  values ('Expediente viejo', '21/0147/2025', 'planeamiento_urbano', 'levantar_observaciones', 'PU 12/11', '2026-11-19 10:00-03', '2026-11-19 10:00-03')`);
const COLS = 'id, client_name, file_number, office, task, notes, created_at::text as created, updated_at::text as updated';
const before = (await prev.query(`select ${COLS} from permit_files`)).rows;
await prev.exec(readFileSync(FECHAS, 'utf8'));
const after = (await prev.query(`select ${COLS}, entered_on, moved_on from permit_files`)).rows;
const histOld = (await prev.query('select count(*)::int as n from permit_file_moves')).rows[0].n;
check(after.length === 1 && Object.keys(before[0]).every((k) => before[0][k] === after[0][k]) && after[0].entered_on === null && after[0].moved_on === null && histOld === 0,
  `expedientes: la migración de fechas no cambia los que ya estaban (quedan sin fechas ni historial) (${JSON.stringify(after[0])})`);
// Tampoco la que suma "Ordenamiento Territorial" y "En espera": ni los datos, ni las fechas, ni el historial
const permits = async () => JSON.stringify([(await prev.query('select * from permit_files order by id')).rows, (await prev.query('select * from permit_file_moves order by id')).rows]);
await prev.exec("update permit_files set task = 'inspeccion_final'; insert into permit_files (client_name) values ('Sin oficina ni tarea')");
const intact = await permits();
await prev.exec(readFileSync(MIGRATIONS.find((m) => m.includes('20261226000001_expedientes_opciones')), 'utf8'));
check((await permits()) === intact, 'expedientes: la migración que suma opciones no cambia los que ya estaban');
await prev.close();

console.log(fails ? `${fails} pruebas SQL fallaron` : 'Todas las pruebas SQL pasaron');
process.exit(fails ? 1 : 0);
