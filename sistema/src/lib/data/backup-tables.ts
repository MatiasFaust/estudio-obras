// Tablas que entran en la copia de seguridad, con su clave. El orden es el de restauración: primero
// las que otras necesitan. Al agregar una tabla en una migración hay que sumarla acá:
// tests/db.test.mjs falla si falta alguna.
export const BACKUP_TABLES = {
  profiles: ["id"],
  clients: ["id"],
  projects: ["id"],
  project_members: ["project_id", "user_id"],
  project_stages: ["id"],
  notes: ["id"],
  project_finances: ["project_id"],
  budget_settings: ["id"],
  budgets: ["id"],
  budget_tabs: ["id"],
  budget_checklists: ["id"],
  payments: ["id"],
  permit_files: ["id"],
  permit_file_moves: ["id"],
  work_rates: ["person"],
  work_colors: ["budget_id"],
  work_hours: ["id"],
  zone_rules: ["zone_key"],
  parcel_notes: ["id"],
  checklists: ["id"],
  activity_log: ["id"],
  dev_properties: ["id"],
  dev_tenants: ["id"],
  dev_leases: ["id"],
  dev_rent_payments: ["id"],
} as const satisfies Record<string, readonly string[]>;

export type BackupTable = keyof typeof BACKUP_TABLES;
export const BACKUP_TABLE_NAMES = Object.keys(BACKUP_TABLES) as BackupTable[];

/** Filas tal como están en la base */
export type BackupRow = Record<string, unknown>;
export type BackupData = Partial<Record<BackupTable, BackupRow[]>>;

/** Las del estudio de desarrollo: las ven sus administradores */
export const isDevTable = (table: BackupTable) => table.startsWith("dev_");
