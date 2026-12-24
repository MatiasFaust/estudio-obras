"use client";

import { differenceInCalendarDays, parseISO } from "date-fns";
import { useState, useSyncExternalStore } from "react";
import { DatabaseBackup, Download, HardDriveUpload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSaveToDrive } from "@/components/budgets/drive-save";
import { RepoError } from "@/lib/data/repo";
import { useSession } from "@/lib/data/hooks";
import { downloadBlob } from "@/lib/download";
import { cn } from "@/lib/utils";

/** Después de estos días sin una copia, el aviso pasa a ámbar */
const BACKUP_DAYS = 7;
/** Carpeta para las copias, adentro de la de los presupuestos en Drive */
const FOLDER = "Copias de seguridad";
// Cuándo se hizo la última desde esta computadora
const LAST_KEY = "estudio-ultima-copia";
const LAST_EVENT = "estudio-copia-hecha";

function subscribe(onChange: () => void) {
  window.addEventListener(LAST_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(LAST_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
const readLast = () => {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
};
function markDone() {
  try {
    localStorage.setItem(LAST_KEY, new Date().toISOString());
  } catch {
    // Sin almacenamiento: no se recuerda la fecha
  }
  window.dispatchEvent(new Event(LAST_EVENT));
}

function lastLabel(last: string | null): { label: string; due: boolean } {
  if (!last) return { label: "Todavía no hiciste ninguna en esta computadora.", due: true };
  const days = differenceInCalendarDays(new Date(), parseISO(last));
  const when = days <= 0 ? "hoy" : days === 1 ? "ayer" : `hace ${days} días`;
  return days >= BACKUP_DAYS ? { label: `La última fue ${when}: conviene hacer otra.`, due: true } : { label: `La última fue ${when}.`, due: false };
}

/** Copia de seguridad: baja todos los datos en un Excel, o lo guarda en la carpeta de Drive (solo administradores) */
export function BackupCard() {
  const { repo, profile } = useSession();
  const drive = useSaveToDrive();
  const last = useSyncExternalStore(subscribe, readLast, () => null);
  const [busy, setBusy] = useState(false);
  const { label, due } = lastLabel(last);

  async function run(save: (fileName: string, make: () => Promise<Blob>) => Promise<boolean>) {
    setBusy(true);
    try {
      // Se carga recién al usarla, para no hacer más pesado el Panel
      const { backupFileName, makeBackup } = await import("./backup-file");
      if (await save(backupFileName(), () => makeBackup(repo, profile!))) markDone();
    } catch (e) {
      toast.error(e instanceof RepoError ? e.message : "No se pudo hacer la copia. Revisá la conexión y volvé a intentar.");
    } finally {
      setBusy(false);
    }
  }

  const download = () => run(async (fileName, make) => {
    downloadBlob(await make(), fileName);
    toast.success(`Copia lista: ${fileName}. Quedó en Descargas.`);
    return true;
  });
  const toDrive = () => run((fileName, make) => drive.save(fileName, make, FOLDER));

  return (
    <section aria-label="Copia de seguridad" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card px-4 py-3 text-sm">
      <span className="flex items-center gap-2 font-medium">
        <DatabaseBackup className={cn("size-4", due ? "text-amber-600" : "text-emerald-600")} /> Copia de seguridad
      </span>
      <span className={due ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>{label}</span>
      <span className="flex flex-wrap gap-2 sm:ml-auto">
        <Button size="sm" variant="outline" disabled={busy} onClick={download}>
          {busy ? <Loader2 className="animate-spin" /> : <Download />} Descargar copia
        </Button>
        {drive.supported && (
          <Button size="sm" variant="outline" disabled={busy} onClick={toDrive}><HardDriveUpload /> Guardar en Drive</Button>
        )}
      </span>
      {drive.dialog}
    </section>
  );
}
