export type UserRole = "admin" | "arquitecto" | "colaborador";

export type ProjectStatus =
  | "anteproyecto"
  | "proyecto_ejecutivo"
  | "tramites"
  | "planificada"
  | "en_construccion"
  | "pausada"
  | "finalizada"
  | "archivada";

export type ProjectType =
  | "vivienda"
  | "edificio"
  | "reforma"
  | "ampliacion"
  | "comercial"
  | "industrial"
  | "institucional"
  | "otro";

export type NoteCategory = "idea" | "observacion" | "pendiente" | "importante";
export type ClientKind = "persona" | "empresa";
export type ProgressMode = "etapas" | "manual";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  active: boolean;
  /** Acceso al estudio de arquitectura (con el rol de arriba) */
  arquitectura: boolean;
  /** Acceso al estudio de desarrollo (null = sin acceso) */
  desarrollo: DevRole | null;
  created_at: string;
}

export interface Client {
  id: string;
  kind: ClientKind;
  name: string;
  document: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  archived_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  client_id: string | null;
  address: string;
  locality: string;
  department: string;
  padron: string | null;
  lat: number | null;
  lng: number | null;
  project_type: ProjectType;
  description: string | null;
  responsible_id: string | null;
  start_date: string | null;
  due_date: string | null;
  status: ProjectStatus;
  status_before_archive: ProjectStatus | null;
  progress_mode: ProgressMode;
  manual_progress: number | null;
  progress: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Stage {
  id: string;
  project_id: string;
  name: string;
  position: number;
  weight: number;
  progress: number;
  start_date: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

/** Documento de Tiptap (JSON) */
export type RichText = Record<string, unknown>;

export interface Note {
  id: string;
  project_id: string | null;
  title: string;
  content: RichText;
  content_text: string;
  category: NoteCategory;
  resolved_at: string | null;
  resolved_by: string | null;
  author_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Activity {
  id: number;
  actor_id: string | null;
  actor_name: string | null;
  entity_type: "client" | "project" | "stage" | "note" | string;
  entity_id: string | null;
  project_id: string | null;
  action: string;
  summary: string;
  created_at: string;
}

export type Currency = "UYU" | "USD";
export type PaymentMethod = "transferencia" | "efectivo" | "cheque" | "deposito" | "otro";

/** Monto acordado de una obra (solo administradores) */
export interface Finance {
  project_id: string;
  agreed_amount: number | null;
  currency: Currency;
  notes: string | null;
  updated_at: string;
}

/** Pago del cliente: de una obra o, si el presupuesto no tiene obra, del presupuesto */
export interface Payment {
  id: string;
  project_id: string | null;
  budget_id: string | null;
  paid_on: string;
  amount: number;
  currency: Currency;
  exchange_rate: number | null;
  /** Monto en la moneda acordada de la obra (o del presupuesto) */
  amount_contract: number;
  concept: string;
  method: PaymentMethod;
  receipt: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---- Entradas de formularios ----

export interface FinanceInput {
  agreed_amount: number | null;
  currency: Currency;
  notes: string | null;
}

export interface PaymentInput {
  project_id: string | null;
  budget_id: string | null;
  paid_on: string;
  amount: number;
  currency: Currency;
  exchange_rate: number | null;
  concept: string;
  method: PaymentMethod;
  receipt: string | null;
  notes: string | null;
}

export interface ClientInput {
  kind: ClientKind;
  name: string;
  document: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
}

export interface ProjectInput {
  name: string;
  client_id: string | null;
  address: string;
  locality: string;
  department: string;
  padron: string | null;
  lat: number | null;
  lng: number | null;
  project_type: ProjectType;
  description: string | null;
  responsible_id: string | null;
  start_date: string | null;
  due_date: string | null;
  status: ProjectStatus;
}

export interface StageInput {
  name: string;
  weight: number;
  progress: number;
  start_date: string | null;
  due_date: string | null;
}

export interface NoteInput {
  project_id: string | null;
  title: string;
  content: RichText;
  content_text: string;
  category: NoteCategory;
}

// ---- Estudio de desarrollo (casas y terrenos propios en alquiler) ----

export type DevRole = "admin" | "colaborador";
export type PropertyKind = "casa" | "apartamento" | "terreno" | "local" | "otro";
export type PropertyStatus = "alquilada" | "desocupada" | "en_construccion" | "terreno_baldio" | "alquiler_por_dia";

export interface DevProperty {
  id: string;
  name: string;
  kind: PropertyKind;
  status: PropertyStatus;
  address: string;
  locality: string;
  department: string;
  padron: string | null;
  lat: number | null;
  lng: number | null;
  bedrooms: number | null;
  area_m2: number | null;
  notes: string | null;
  archived_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DevTenant {
  id: string;
  name: string;
  document: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Contrato de alquiler (solo administradores de desarrollo) */
export interface DevLease {
  id: string;
  property_id: string;
  tenant_id: string;
  start_date: string;
  end_date: string | null;
  terminated_on: string | null;
  rent_amount: number;
  currency: Currency;
  /** Día del mes en que vence el alquiler */
  due_day: number;
  deposit: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Cobro de un mes de alquiler, en la moneda del contrato */
export interface DevRentPayment {
  id: string;
  lease_id: string;
  /** Mes que se paga: AAAA-MM-01 */
  period: string;
  paid_on: string;
  amount: number;
  method: PaymentMethod;
  receipt: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type DevPropertyInput = Omit<DevProperty, "id" | "archived_at" | "created_by" | "created_at" | "updated_at">;
export type DevTenantInput = Omit<DevTenant, "id" | "created_by" | "created_at" | "updated_at">;
export type DevLeaseInput = Omit<DevLease, "id" | "created_by" | "created_at" | "updated_at">;
export type DevRentPaymentInput = Omit<DevRentPayment, "id" | "created_by" | "created_at" | "updated_at">;

// ---- Presupuestos en PDF (solo administradores) ----

export type IvaMode = "mas_iva" | "iva_incluido" | "sin_iva";
export type BudgetStatus = "pendiente" | "enviado" | "aceptado" | "en_ejecucion" | "finalizado" | "rechazado";
/** Con hoja membretada (PDF formal) o manual con costo fijo (sin PDF) */
export type BudgetKind = "membretado" | "manual";

export interface PaymentTerm {
  /** Ej.: "al comenzar los trabajos" */
  label: string;
  percent: number;
}

export interface BudgetSigner {
  name: string;
  title: string;
  /** Imagen de la firma (data URL) */
  image: string | null;
}

export interface BudgetPartner {
  name: string;
  lines: string[];
  /** Logo (data URL) */
  logo: string | null;
}

/** Tipo de trabajo de la calculadora de presupuestos (valores en pesos) */
export interface CalcType {
  name: string;
  /** Honorarios por m² */
  fee_per_m2: number | null;
  /** Jornales estimados por m² */
  wages_per_m2: number | null;
  /** Costo estimado de construcción por m² */
  build_cost_per_m2: number | null;
}

/** Plantilla del estudio (una sola) */
export interface BudgetSettings {
  studio_name: string;
  tagline: string;
  address: string;
  greeting: string;
  /** Párrafo de presentación con {trabajo}, {area} y {padron} */
  intro: string;
  closing: string;
  payment_terms: PaymentTerm[];
  includes: string[];
  excludes: string;
  expenses_text: string;
  note: string;
  signers: BudgetSigner[];
  footer: { lines: string[]; partners: BudgetPartner[] };
  /** Logo principal de la hoja membretada (data URL). Sin logo va el logo RF del estudio */
  logo: string | null;
  /** Personas que se ofrecen como responsables de los presupuestos */
  responsibles: string[];
  // Calculadora
  calc_types: CalcType[];
  wage_value: number | null;
  expenses_fixed: number | null;
  expenses_per_m2: number | null;
  iva_rate: number;
  updated_at: string;
}

export interface Budget {
  id: string;
  kind: BudgetKind;
  /** Obra vinculada (opcional): con obra, el presupuesto aceptado pasa a ser su monto acordado */
  project_id: string | null;
  client_name: string;
  padron: string;
  address: string;
  /** Servicio de arquitectura (ej.: "Proyecto de reforma") */
  service: string;
  number: string;
  issued_on: string;
  recipient: string;
  intro: string;
  price: number | null;
  currency: Currency;
  iva_mode: IvaMode;
  payment_terms: PaymentTerm[];
  includes: string[];
  excludes: string;
  expenses_text: string;
  expenses_amount: number | null;
  wages_days: number | null;
  wages_amount: number | null;
  note: string;
  status: BudgetStatus;
  /** Quién se encarga (texto libre, ej.: "Roni y Jimena") */
  responsible: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type BudgetInput = Omit<Budget, "id" | "created_by" | "created_at" | "updated_at">;

/** Oficina de la Intendencia donde está el expediente */
export type PermitOffice = "edificaciones" | "planeamiento_urbano" | "ordenamiento_territorial";
/** Lo que falta hacer en el expediente */
export type PermitTask = "grafico_veraz" | "levantar_observaciones" | "inspeccion_final" | "en_espera" | "terminado";

/** Expediente (trámite en la Intendencia), armado desde un presupuesto o a mano */
export interface PermitFile {
  id: string;
  budget_id: string | null;
  budget_number: string;
  padron: string;
  client_name: string;
  service: string;
  /** Número de expediente de la Intendencia, ej.: 21/0224/2026 */
  file_number: string;
  office: PermitOffice | null;
  task: PermitTask | null;
  notes: string;
  /** Fecha de ingreso a la Intendencia ("2026-11-19") */
  entered_on: string | null;
  /** Último movimiento: lo pone la base al cambiar oficina o tarea (o se pone a mano) */
  moved_on: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type PermitFileInput = Omit<PermitFile, "id" | "created_by" | "created_at" | "updated_at">;

/** Una línea del historial de un expediente: lo escribe la base al crearlo y al cambiar oficina o tarea */
export interface PermitFileMove {
  id: number;
  permit_file_id: string;
  kind: "creado" | "cambio";
  old_office: PermitOffice | null;
  old_task: PermitTask | null;
  office: PermitOffice | null;
  task: PermitTask | null;
  actor_id: string | null;
  actor_name: string | null;
  created_at: string;
}

/** Ficha de una zona del Plan Local: lo que el estudio va anotando (FOS, alturas, retiros…). Todo texto libre */
export interface ZoneRules {
  /** Sigla de la zona (ZUC, SU4.1…); las de Casa Blanca llevan "CB-" adelante */
  zone_key: string;
  fos: string;
  fot: string;
  height: string;
  front_setback: string;
  side_setback: string;
  rear_setback: string;
  /** Fraccionamiento: frente y área mínimos */
  min_lot: string;
  uses: string;
  notes: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type ZoneRulesInput = Omit<ZoneRules, "zone_key" | "updated_by" | "created_at" | "updated_at">;

/** Nota del estudio sobre un padrón de Catastro */
export interface ParcelNote {
  id: string;
  /** Departamento-localidad-número (urbano, ej.: I-AA-3305) o departamento-R-número (rural) */
  parcel_key: string;
  body: string;
  author_id: string | null;
  author_name: string | null;
  created_at: string;
  updated_at: string;
}

/** Un renglón de la check list: algo para marcar o, con `heading`, un título de sección */
export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
  heading: boolean;
}

/** Check list de la sección Documentos (ej.: lo que hay que juntar para un permiso) */
export interface Checklist {
  id: string;
  title: string;
  /** Para quién es: cliente u obra (texto libre) */
  client_name: string;
  items: ChecklistItem[];
  notes: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type ChecklistInput = Omit<Checklist, "id" | "created_by" | "created_at" | "updated_at">;

/** Pestaña agregada a un presupuesto (además de "Editor del presupuesto" y "Tareas", que están siempre) */
export interface BudgetTab {
  id: string;
  budget_id: string;
  name: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Check list de un presupuesto: en "Tareas" (tab_id null) o en una de sus pestañas */
export interface BudgetChecklist {
  id: string;
  budget_id: string;
  tab_id: string | null;
  title: string;
  items: ChecklistItem[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type BudgetChecklistInput = Pick<BudgetChecklist, "budget_id" | "tab_id" | "title" | "items">;
export type BudgetSettingsInput = Omit<BudgetSettings, "updated_at">;

/** Horas de trabajo marcadas en el calendario: una persona, un día, de una hora a otra */
export interface WorkBlock {
  id: string;
  /** Nombre como en Plantilla → Responsables */
  person: string;
  /** AAAA-MM-DD */
  work_date: string;
  /** Minutos desde las 0 h, de a cuartos de hora */
  start_min: number;
  end_min: number;
  /** null: otra tarea, o el presupuesto se eliminó */
  budget_id: string | null;
  /** Qué era: el presupuesto como se llamaba al marcarlas, o la tarea escrita a mano */
  title: string;
  /** Lo que costaba la hora al marcarlas (null = sin costo puesto) */
  hourly_cost: number | null;
  currency: Currency;
  notes: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}
export type WorkBlockInput = Omit<WorkBlock, "id" | "created_by" | "created_at" | "updated_at">;

/** Costo por hora de una persona: vale para lo que se marque de ahí en más */
export interface WorkRate {
  person: string;
  hourly_cost: number | null;
  currency: Currency;
  updated_at: string;
}

/** Color de un presupuesto en el calendario de horas */
export interface WorkColor {
  budget_id: string;
  color: string;
  updated_at: string;
}

/** Suma de todas las horas de una persona en un presupuesto (vista work_totals) */
export interface WorkTotal {
  budget_id: string | null;
  person: string;
  currency: Currency;
  minutes: number;
  cost: number;
  minutes_without_cost: number;
  last_date: string;
}
