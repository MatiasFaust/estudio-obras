import { format } from "date-fns";
import { BUDGET_KINDS, BUDGET_STATUS, mainBudget } from "@/components/budgets/budget-status";
import { IVA_LABEL } from "@/components/budgets/budget-text";
import { blockMinutes, blockName, costOf, timeText } from "@/components/hours/work";
import { PERMIT_OFFICES, PERMIT_TASKS } from "@/components/permits/permit-status";
import { NOTE_CATEGORIES, PAYMENT_METHODS, PROJECT_TYPES, PROPERTY_KINDS, PROPERTY_STATUS, STATUS } from "@/lib/constants";
import { BACKUP_TABLE_NAMES, BACKUP_TABLES, isDevTable, type BackupData, type BackupRow, type BackupTable } from "@/lib/data/backup-tables";
import { RepoError, type Repo } from "@/lib/data/repo";
import { periodLabel } from "@/lib/dev";
import { isAdmin, isDevAdmin } from "@/lib/permissions";
import type {
  Budget, BudgetChecklist, BudgetTab, Checklist, ChecklistItem, Client, DevLease, DevProperty, DevRentPayment, DevTenant, Finance, Note, ParcelNote,
  Payment, PermitFile, PermitFileMove, Profile, Project, Stage, WorkBlock, ZoneRules,
} from "@/lib/types";
import { buildXlsx, XLSX_TYPE, type Cell, type Column, type Sheet } from "@/lib/xlsx";

// La copia de seguridad: un Excel con una hoja por sección, para leer, y una última hoja con cada
// registro completo tal como está en la base, para poder volver a cargarlo (scripts/restaurar-copia.mjs).

/** Nombre de la última hoja: lo busca scripts/restaurar-copia.mjs */
const RAW_SHEET = "Datos para restaurar";
/** Un registro largo (la plantilla, con sus imágenes) se parte en varias celdas: en una entran 32.767 caracteres */
const RAW_PART = 30_000;

export const backupFileName = (now = new Date()) => `Copia Estudio RF ${format(now, "yyyy-MM-dd HHmm")}.xlsx`;

/** Lee todas las tablas que puede ver quien hace la copia */
async function readAll(repo: Repo, profile: Profile): Promise<BackupData> {
  const tables = BACKUP_TABLE_NAMES.filter((t) => (isDevTable(t) ? isDevAdmin(profile) : t === "profiles" || isAdmin(profile)));
  const rows = await Promise.all(tables.map((t) => repo.exportTable(t)));
  const data: BackupData = Object.fromEntries(tables.map((t, i) => [t, rows[i]]));
  // Con la sesión vencida la base no da error: devuelve todo vacío
  if (!data.profiles?.some((p) => p.id === profile.id)) throw new RepoError("La sesión expiró. Volvé a ingresar y hacé la copia de nuevo.");
  return data;
}

const yesNo = (v: boolean) => (v ? "Sí" : "No");
const text = (header: string, width = 18): Column => ({ header, width });
const wrap = (header: string, width = 60): Column => ({ header, width, type: "wrap" });
const date = (header: string): Column => ({ header, width: 12, type: "date" });
const time = (header: string): Column => ({ header, width: 17, type: "datetime" });
const money = (header: string): Column => ({ header, width: 15, type: "money" });
const num = (header: string, width = 10): Column => ({ header, width, type: "number" });
/** Los montos de la base pueden llegar como texto */
const n = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v));

/** Un renglón por ítem, con la sección (título) en la que está */
function itemRows(items: ChecklistItem[]): Cell[][] {
  let section = "";
  const out: Cell[][] = [];
  for (const i of items) {
    if (i.heading) section = i.text;
    else out.push([section, i.text, yesNo(i.done)]);
  }
  return out.length ? out : [[section, null, null]];
}

/** Las hojas para leer, con los nombres y los estados como se ven en el sistema */
function readableSheets(data: BackupData): Sheet[] {
  const all = <T,>(t: BackupTable) => (data[t] ?? []) as unknown as T[];
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const people = byId(all<Profile>("profiles"));
  const who = (id: string | null) => (id ? people.get(id)?.full_name : null);
  const clients = all<Client>("clients");
  const clientById = byId(clients);
  const projects = all<Project>("projects");
  const projectById = byId(projects);
  const finances = new Map(all<Finance>("project_finances").map((f) => [f.project_id, f]));
  const budgets = [...all<Budget>("budgets")].sort((a, b) => b.number.localeCompare(a.number, "es", { numeric: true }));
  const budgetById = byId(budgets);
  const byIssued = [...budgets].sort((a, b) => b.issued_on.localeCompare(a.issued_on));
  const permits = [...all<PermitFile>("permit_files")].sort((a, b) => b.budget_number.localeCompare(a.budget_number, "es", { numeric: true }));
  const permitById = byId(permits);
  const tabs = byId(all<BudgetTab>("budget_tabs"));
  const newest = <T,>(list: T[], key: (x: T) => string) => [...list].sort((a, b) => key(b).localeCompare(key(a)));
  const byName = <T,>(list: T[], key: (x: T) => string) => [...list].sort((a, b) => key(a).localeCompare(key(b), "es", { numeric: true }));

  const sheets: Sheet[] = [];
  const add = (name: string, columns: Column[], rows: Cell[][]) => sheets.push({ name, columns, rows, table: true });

  if (data.budgets) {
    add("Presupuestos", [
      text("N.º", 9), date("Fecha"), text("Cliente", 30), text("Padrón", 10), text("Dirección", 28), text("Servicio", 32), text("Estado", 13),
      text("Responsables", 20), text("Moneda", 9), money("Honorarios"), text("IVA", 13), text("Obra", 28), text("Tipo", 13), text("Forma de pago", 40),
      text("Trabajo", 40), text("Qué incluye", 40), text("Qué no incluye", 30), text("Gastos", 30), money("Monto gastos"), num("Jornales"),
      money("Monto jornales"), text("Nota", 30), text("Lo cargó", 20), time("Cargado"),
    ], budgets.map((b) => [
      b.number, b.issued_on, b.client_name, b.padron, b.address, b.service, BUDGET_STATUS[b.status].label, b.responsible, b.currency, n(b.price),
      IVA_LABEL[b.iva_mode], projectById.get(b.project_id ?? "")?.name, BUDGET_KINDS[b.kind].short,
      b.payment_terms.map((t) => `${t.percent} % ${t.label}`).join(" · "), b.intro, b.includes.join(" · "), b.excludes, b.expenses_text,
      n(b.expenses_amount), n(b.wages_days), n(b.wages_amount), b.note, who(b.created_by), b.created_at,
    ]));
    add("Pagos", [
      date("Fecha"), text("Presupuesto", 12), text("Cliente", 30), text("Obra", 28), text("Concepto", 34), text("Moneda", 9), money("Monto"),
      money("Cotización"), money("En moneda acordada"), text("Medio", 14), text("Comprobante", 16), text("Notas", 30), text("Lo registró", 20),
    ], newest(all<Payment>("payments"), (p) => p.paid_on + p.created_at).map((p) => {
      const project = projectById.get(p.project_id ?? "");
      const budget = p.budget_id ? budgetById.get(p.budget_id) : project ? mainBudget(byIssued.filter((b) => b.project_id === project.id)) : undefined;
      return [
        p.paid_on, budget?.number, budget?.client_name || clientById.get(project?.client_id ?? "")?.name, project?.name, p.concept, p.currency,
        n(p.amount), n(p.exchange_rate), n(p.amount_contract), PAYMENT_METHODS[p.method], p.receipt, p.notes, who(p.created_by),
      ];
    }));
    add("Expedientes", [
      text("Presupuesto", 12), text("Padrón", 10), text("Cliente", 30), text("Servicio", 32), text("Expediente", 16), text("Oficina", 20),
      text("Tarea", 24), date("Ingreso"), date("Movimiento"), text("Notas", 40),
    ], permits.map((f) => [
      f.budget_number, f.padron, f.client_name, f.service, f.file_number, f.office && PERMIT_OFFICES[f.office], f.task && PERMIT_TASKS[f.task],
      f.entered_on, f.moved_on, f.notes,
    ]));
    add("Historial de expedientes", [
      time("Cuándo"), text("Expediente", 16), text("Cliente", 30), text("Qué pasó", 12), text("Oficina antes", 20), text("Tarea antes", 24),
      text("Oficina", 20), text("Tarea", 24), text("Quién", 20),
    ], newest(all<PermitFileMove>("permit_file_moves"), (m) => m.created_at).map((m) => [
      m.created_at, permitById.get(m.permit_file_id)?.file_number, permitById.get(m.permit_file_id)?.client_name, m.kind === "creado" ? "Se cargó" : "Cambio",
      m.old_office && PERMIT_OFFICES[m.old_office], m.old_task && PERMIT_TASKS[m.old_task], m.office && PERMIT_OFFICES[m.office], m.task && PERMIT_TASKS[m.task],
      who(m.actor_id),
    ]));
    add("Horas de trabajo", [
      date("Fecha"), text("Persona", 22), text("Desde", 8), text("Hasta", 8), num("Horas", 8), text("Trabajo", 36), text("Moneda", 9), money("Costo por hora"),
      money("Costo"), text("Nota", 40),
    ], newest(all<WorkBlock>("work_hours"), (b) => `${b.work_date} ${String(b.start_min).padStart(4, "0")}`).map((b) => [
      b.work_date, b.person, timeText(b.start_min), timeText(b.end_min), blockMinutes(b) / 60, blockName(b, budgetById), b.currency, n(b.hourly_cost),
      costOf(blockMinutes(b), n(b.hourly_cost)), b.notes,
    ]));
    add("Tareas de presupuestos", [
      text("Presupuesto", 12), text("Cliente", 30), text("Pestaña", 18), text("Lista", 30), text("Sección", 24), text("Ítem", 60), text("Hecho", 8),
    ], byName(all<BudgetChecklist>("budget_checklists"), (l) => `${budgetById.get(l.budget_id)?.number ?? ""} ${l.created_at}`).flatMap((l) => {
      const b = budgetById.get(l.budget_id);
      return itemRows(l.items).map((r) => [b?.number, b?.client_name, l.tab_id ? tabs.get(l.tab_id)?.name : "Tareas", l.title, ...r]);
    }));
    add("Documentos", [
      text("Lista", 40), text("Cliente u obra", 30), text("Sección", 24), text("Ítem", 60), text("Hecho", 8), text("Observaciones", 40),
    ], byName(all<Checklist>("checklists"), (l) => l.title).flatMap((l) => itemRows(l.items).map((r, i) => [l.title, l.client_name, ...r, i === 0 ? l.notes : null])));
    add("Clientes", [
      text("Nombre", 32), text("Tipo", 10), text("Documento", 14), text("Teléfono", 18), text("Correo", 28), text("Dirección", 30), text("Observaciones", 40),
      text("Archivado", 10), time("Cargado"),
    ], byName(clients, (c) => c.name).map((c) => [
      c.name, c.kind === "empresa" ? "Empresa" : "Persona", c.document, c.phone, c.email, c.address, c.notes, yesNo(!!c.archived_at), c.created_at,
    ]));
    add("Obras", [
      text("Código", 13), text("Obra", 32), text("Cliente", 30), text("Padrón", 10), text("Dirección", 30), text("Localidad", 16), text("Departamento", 14),
      text("Tipo", 14), text("Estado", 18), num("Avance %"), text("Responsable", 20), date("Inicio"), date("Fin previsto"), text("Moneda", 9),
      money("Monto acordado"), num("Latitud", 12), num("Longitud", 12), text("Descripción", 40), text("Equipo", 30),
    ], byName(projects, (p) => p.code).map((p) => [
      p.code, p.name, clientById.get(p.client_id ?? "")?.name, p.padron, p.address, p.locality, p.department, PROJECT_TYPES[p.project_type],
      STATUS[p.status].label, p.progress, who(p.responsible_id), p.start_date, p.due_date, finances.get(p.id)?.currency, n(finances.get(p.id)?.agreed_amount),
      p.lat, p.lng, p.description,
      all<{ project_id: string; user_id: string }>("project_members").filter((m) => m.project_id === p.id).map((m) => who(m.user_id)).filter(Boolean).join(", "),
    ]));
    add("Etapas de obras", [
      text("Obra", 32), num("Orden", 8), text("Etapa", 32), num("Peso", 8), num("Avance %"), date("Inicio"), date("Fin previsto"),
    ], byName(all<Stage>("project_stages"), (s) => `${projectById.get(s.project_id)?.name ?? ""} ${s.position}`).map((s) => [
      projectById.get(s.project_id)?.name, s.position + 1, s.name, s.weight, s.progress, s.start_date, s.due_date,
    ]));
    add("Notas e ideas", [
      time("Fecha"), text("Obra", 28), text("Tipo", 13), text("Título", 34), wrap("Texto", 80), text("Resuelta", 9), text("Autor", 20),
    ], newest(all<Note>("notes"), (x) => x.created_at).map((x) => [
      x.created_at, x.project_id ? projectById.get(x.project_id)?.name : "Ideas del estudio", NOTE_CATEGORIES[x.category].label, x.title, x.content_text,
      yesNo(!!x.resolved_at), who(x.author_id),
    ]));
    add("Zonas", [
      text("Zona", 10), text("FOS", 16), text("FOT", 16), text("Altura", 16), text("Retiro frontal", 18), text("Retiros laterales", 18), text("Retiro de fondo", 18),
      text("Fraccionamiento", 24), text("Usos", 30), text("Observaciones", 40),
    ], byName(all<ZoneRules>("zone_rules"), (z) => z.zone_key).map((z) => [
      z.zone_key, z.fos, z.fot, z.height, z.front_setback, z.side_setback, z.rear_setback, z.min_lot, z.uses, z.notes,
    ]));
    add("Notas de padrones", [text("Padrón", 16), wrap("Nota", 80), text("Autor", 20), time("Fecha")],
      byName(all<ParcelNote>("parcel_notes"), (p) => p.parcel_key).map((p) => [p.parcel_key, p.body, who(p.author_id), p.created_at]));
  }

  if (data.dev_properties) {
    const homes = all<DevProperty>("dev_properties");
    const homeById = byId(homes);
    const tenantById = byId(all<DevTenant>("dev_tenants"));
    const leases = all<DevLease>("dev_leases");
    const leaseById = byId(leases);
    add("Propiedades", [
      text("Propiedad", 34), text("Tipo", 13), text("Estado", 16), text("Dirección", 30), text("Localidad", 16), text("Departamento", 14), text("Padrón", 10),
      num("Dormitorios", 12), num("Metros²"), num("Latitud", 12), num("Longitud", 12), text("Observaciones", 40),
    ], byName(homes, (p) => p.name).map((p) => [
      p.name, PROPERTY_KINDS[p.kind], PROPERTY_STATUS[p.status].label, p.address, p.locality, p.department, p.padron, p.bedrooms, n(p.area_m2), p.lat, p.lng, p.notes,
    ]));
    add("Inquilinos", [text("Nombre", 32), text("Documento", 14), text("Teléfono", 18), text("Correo", 28), text("Observaciones", 40)],
      byName(all<DevTenant>("dev_tenants"), (t) => t.name).map((t) => [t.name, t.document, t.phone, t.email, t.notes]));
    add("Contratos", [
      text("Propiedad", 34), text("Inquilino", 32), date("Desde"), date("Hasta"), date("Terminado"), text("Moneda", 9), money("Alquiler"), num("Día de pago", 12),
      money("Depósito"), text("Notas", 40),
    ], newest(leases, (l) => l.start_date).map((l) => [
      homeById.get(l.property_id)?.name, tenantById.get(l.tenant_id)?.name, l.start_date, l.end_date, l.terminated_on, l.currency, n(l.rent_amount), l.due_day,
      n(l.deposit), l.notes,
    ]));
    add("Cobros de alquileres", [
      date("Fecha"), text("Mes", 20), text("Propiedad", 34), text("Inquilino", 32), text("Moneda", 9), money("Monto"), text("Medio", 14), text("Comprobante", 16), text("Notas", 30),
    ], newest(all<DevRentPayment>("dev_rent_payments"), (p) => p.paid_on + p.created_at).map((p) => {
      const lease = leaseById.get(p.lease_id);
      return [
        p.paid_on, periodLabel(p.period), homeById.get(lease?.property_id ?? "")?.name, tenantById.get(lease?.tenant_id ?? "")?.name, lease?.currency, n(p.amount),
        PAYMENT_METHODS[p.method], p.receipt, p.notes,
      ];
    }));
  }
  return sheets;
}

/** JSON de un registro, sin caracteres que un Excel pueda cambiar o cortar por la mitad */
const rawJson = (row: BackupRow) =>
  JSON.stringify(row).replace(/[\u007f-\u009f\u2028\u2029\ud800-\udfff\ufffe\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** Cada registro completo: tabla, clave, parte y datos */
function rawSheet(data: BackupData): Sheet {
  const rows: Cell[][] = [];
  for (const table of BACKUP_TABLE_NAMES) {
    for (const row of data[table] ?? []) {
      const key = BACKUP_TABLES[table].map((c) => String(row[c])).join(" ");
      const json = rawJson(row);
      for (let i = 0; i * RAW_PART < json.length; i++) rows.push([table, key, i + 1, json.slice(i * RAW_PART, (i + 1) * RAW_PART)]);
    }
  }
  return { name: RAW_SHEET, table: true, rows, columns: [text("Tabla", 20), text("Registro", 40), num("Parte", 8), text("Datos", 120)] };
}

function summarySheet(sheets: Sheet[], profile: Profile, now: Date): Sheet {
  return {
    name: "Resumen",
    columns: [{ header: "Copia de seguridad · Estudio RF", width: 34 }, { header: "", width: 90, type: "text" }],
    rows: [
      ["Hecha el", format(now, "dd/MM/yyyy HH:mm")],
      ["Por", profile.full_name],
      [],
      ...sheets.map((s) => [s.name, s.rows.length === 1 ? "1 fila" : `${s.rows.length} filas`]),
      [],
      ["Para tener en cuenta", "Tiene datos personales y de cobros: guardala en un lugar privado."],
      [null, `La última hoja, "${RAW_SHEET}", tiene todo como está en el sistema y sirve para recuperarlo: no la cambies ni la borres.`],
      [null, "No incluye los PDF guardados en Drive ni las contraseñas de los usuarios."],
    ],
  };
}

/** Lee todo y arma el Excel. No cambia ningún dato */
export async function makeBackup(repo: Repo, profile: Profile): Promise<Blob> {
  const data = await readAll(repo, profile);
  const sheets = readableSheets(data);
  return new Blob([buildXlsx([summarySheet(sheets, profile, new Date()), ...sheets, rawSheet(data)])], { type: XLSX_TYPE });
}
