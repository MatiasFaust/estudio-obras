import type {
  Activity, Budget, BudgetChecklist, BudgetChecklistInput, BudgetInput, BudgetSettings, BudgetSettingsInput, BudgetTab, Checklist, ChecklistInput, Client, ClientInput, DevLease, DevLeaseInput, DevProperty,
  DevPropertyInput, DevRentPayment, DevRentPaymentInput, DevTenant, DevTenantInput, Finance, FinanceInput, Note, NoteInput, ParcelNote, Payment, PaymentInput,
  PermitFile, PermitFileInput, PermitFileMove, Profile, Project, ProjectInput, Stage, StageInput, WorkBlock, WorkBlockInput, WorkColor, WorkRate,
  WorkTotal, ZoneRules, ZoneRulesInput,
} from "../types";
import type { BackupRow, BackupTable } from "./backup-tables";

export interface ActivityQuery {
  projectId?: string;
  limit?: number;
}

/**
 * Acceso a datos del sistema. Hay dos implementaciones con el mismo contrato:
 * - SupabaseRepo: base de datos real (producción).
 * - DemoRepo: datos ficticios guardados en el navegador, para probar sin credenciales.
 */
export interface Repo {
  readonly mode: "supabase" | "demo";

  // Sesión
  getCurrentProfile(): Promise<Profile | null>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string, redirectTo: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  onAuthChange(cb: () => void): () => void;

  // Integrantes
  listProfiles(): Promise<Profile[]>;

  // Clientes
  listClients(): Promise<Client[]>;
  createClient(input: ClientInput): Promise<Client>;
  updateClient(id: string, input: Partial<ClientInput>): Promise<Client>;
  setClientArchived(id: string, archived: boolean): Promise<void>;
  deleteClient(id: string): Promise<void>;

  // Obras
  listProjects(): Promise<Project[]>;
  createProject(input: ProjectInput, memberIds: string[]): Promise<Project>;
  updateProject(id: string, input: Partial<ProjectInput>): Promise<Project>;
  setProjectStatus(id: string, status: Project["status"]): Promise<void>;
  archiveProject(id: string): Promise<void>;
  restoreProject(id: string): Promise<void>;
  setProgressMode(id: string, mode: Project["progress_mode"], manual: number | null): Promise<void>;
  deleteProject(id: string): Promise<void>;

  listMembers(projectId: string): Promise<string[]>;
  setMembers(projectId: string, userIds: string[]): Promise<void>;

  // Etapas
  listStages(projectId: string): Promise<Stage[]>;
  createStage(projectId: string, input: StageInput): Promise<Stage>;
  updateStage(id: string, input: Partial<StageInput>): Promise<void>;
  deleteStage(id: string): Promise<void>;
  moveStage(id: string, direction: -1 | 1): Promise<void>;

  // Notas
  listNotes(): Promise<Note[]>;
  createNote(input: NoteInput): Promise<Note>;
  updateNote(id: string, input: Partial<NoteInput>): Promise<void>;
  setNoteResolved(id: string, resolved: boolean): Promise<void>;
  deleteNote(id: string): Promise<void>;

  // Pagos (solo administradores)
  listFinances(): Promise<Finance[]>;
  setFinance(projectId: string, input: FinanceInput): Promise<void>;
  listPayments(): Promise<Payment[]>;
  createPayment(input: PaymentInput): Promise<void>;
  updatePayment(id: string, input: PaymentInput): Promise<void>;
  deletePayment(id: string): Promise<void>;

  // Presupuestos en PDF y su plantilla (solo administradores)
  listBudgets(): Promise<Budget[]>;
  createBudget(input: BudgetInput): Promise<Budget>;
  updateBudget(id: string, input: Partial<BudgetInput>): Promise<void>;
  deleteBudget(id: string): Promise<void>;
  getBudgetSettings(): Promise<BudgetSettings | null>;
  saveBudgetSettings(input: BudgetSettingsInput): Promise<void>;

  // Expedientes (solo administradores)
  listPermitFiles(): Promise<PermitFile[]>;
  createPermitFile(input: PermitFileInput): Promise<PermitFile>;
  updatePermitFile(id: string, input: Partial<PermitFileInput>): Promise<void>;
  deletePermitFile(id: string): Promise<void>;
  /** Historial de un expediente, lo más nuevo primero */
  listPermitFileMoves(fileId: string): Promise<PermitFileMove[]>;

  // Mapa: fichas de las zonas del Plan Local y notas de los padrones (las ve el estudio de arquitectura;
  // las escriben arquitectos y administradores)
  listZoneRules(): Promise<ZoneRules[]>;
  saveZoneRules(zoneKey: string, input: ZoneRulesInput): Promise<void>;
  listParcelNotes(parcelKey: string): Promise<ParcelNote[]>;
  createParcelNote(parcelKey: string, body: string): Promise<void>;
  deleteParcelNote(id: string): Promise<void>;

  // Pestañas de un presupuesto y sus check lists (solo administradores, como los presupuestos)
  listBudgetTabs(budgetId: string): Promise<BudgetTab[]>;
  createBudgetTab(budgetId: string, name: string): Promise<BudgetTab>;
  renameBudgetTab(id: string, name: string): Promise<void>;
  /** También elimina sus listas */
  deleteBudgetTab(id: string): Promise<void>;
  listBudgetChecklists(budgetId: string): Promise<BudgetChecklist[]>;
  /** Las de todos los presupuestos que tienen algo sin marcar (para el Panel) */
  listPendingBudgetChecklists(): Promise<BudgetChecklist[]>;
  createBudgetChecklist(input: BudgetChecklistInput): Promise<BudgetChecklist>;
  updateBudgetChecklist(id: string, input: Pick<BudgetChecklist, "title" | "items">): Promise<void>;
  deleteBudgetChecklist(id: string): Promise<void>;

  // Horas de trabajo (solo administradores)
  /** Las de todas las personas entre dos fechas, incluidas */
  listWorkBlocks(from: string, to: string): Promise<WorkBlock[]>;
  createWorkBlock(input: WorkBlockInput): Promise<WorkBlock>;
  updateWorkBlock(id: string, input: WorkBlockInput): Promise<void>;
  deleteWorkBlock(id: string): Promise<void>;
  /** Conteo de siempre, por presupuesto y persona */
  listWorkTotals(): Promise<WorkTotal[]>;
  listWorkRates(): Promise<WorkRate[]>;
  /** Lo toman también las horas de esa persona que todavía no tenían costo; las demás no cambian */
  saveWorkRate(input: Omit<WorkRate, "updated_at">): Promise<void>;
  listWorkColors(): Promise<WorkColor[]>;
  setWorkColor(budgetId: string, color: string): Promise<void>;

  // Documentos (check lists): el equipo las ve, crea y edita; borrarlas, solo administradores
  listChecklists(): Promise<Checklist[]>;
  createChecklist(input: ChecklistInput): Promise<Checklist>;
  updateChecklist(id: string, input: Partial<ChecklistInput>): Promise<void>;
  deleteChecklist(id: string): Promise<void>;

  // Estudio de desarrollo. Propiedades: todo el equipo de desarrollo las ve.
  // Inquilinos, contratos y cobros: solo administradores de desarrollo.
  listDevProperties(): Promise<DevProperty[]>;
  createDevProperty(input: DevPropertyInput): Promise<DevProperty>;
  updateDevProperty(id: string, input: Partial<DevPropertyInput>): Promise<DevProperty>;
  deleteDevProperty(id: string): Promise<void>;
  listDevTenants(): Promise<DevTenant[]>;
  createDevTenant(input: DevTenantInput): Promise<DevTenant>;
  updateDevTenant(id: string, input: DevTenantInput): Promise<DevTenant>;
  deleteDevTenant(id: string): Promise<void>;
  listDevLeases(): Promise<DevLease[]>;
  createDevLease(input: DevLeaseInput): Promise<void>;
  updateDevLease(id: string, input: Partial<DevLeaseInput>): Promise<void>;
  deleteDevLease(id: string): Promise<void>;
  listDevPayments(): Promise<DevRentPayment[]>;
  createDevPayment(input: DevRentPaymentInput): Promise<void>;
  deleteDevPayment(id: string): Promise<void>;

  // Historial
  listActivity(query: ActivityQuery): Promise<Activity[]>;

  /** Copia de seguridad: todas las filas de una tabla, tal como están guardadas (solo lee) */
  exportTable(table: BackupTable): Promise<BackupRow[]>;

  /** Notifica cambios hechos por otros integrantes (tiempo real) */
  subscribe(onChange: (table: string) => void): () => void;
}

/** Error con mensaje listo para mostrar */
export class RepoError extends Error {}
