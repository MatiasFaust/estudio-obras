"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { FolderOpen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RepoError } from "@/lib/data/repo";
import { canSaveToFolder, canWrite, chooseFolder, forgetFolder, savedFolder, writeFile, type Folder } from "./save-to-folder";

const noSubscribe = () => () => {};

/**
 * "Guardar en Drive": guarda el PDF (o la copia de seguridad) en la carpeta de Google Drive para escritorio.
 * La primera vez explica y pide elegir la carpeta; después guarda directo.
 * `dialog` se tiene que dibujar en la pantalla que use el hook.
 */
export function useSaveToDrive() {
  // Solo en Edge y Chrome de computadora (en el servidor y en celulares, no)
  const supported = useSyncExternalStore(noSubscribe, canSaveToFolder, () => false);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<{ subfolder?: string; resolve: (d: Folder | null) => void } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (supported) savedFolder().then((d) => setFolderName(d?.name ?? null));
  }, [supported]);

  /** Elige otra carpeta (también la primera vez) */
  async function change(): Promise<Folder | null> {
    try {
      const dir = await chooseFolder();
      if (dir) setFolderName(dir.name);
      return dir;
    } catch {
      toast.error("No se pudo usar esa carpeta. Probá con otra (por ejemplo, una dentro de “Mi unidad”).");
      return null;
    }
  }

  /** Con `subfolder`, lo guarda en esa carpeta adentro de la elegida (la crea si no está) */
  async function save(fileName: string, makeFile: () => Promise<Blob>, subfolder?: string): Promise<boolean> {
    let dir = await savedFolder();
    if (!dir) {
      dir = await new Promise<Folder | null>((resolve) => setChoosing({ subfolder, resolve }));
      if (!dir) return false;
    }
    setBusy(true);
    try {
      if (!(await canWrite(dir))) {
        toast.error("El navegador no dio permiso para guardar en la carpeta.");
        return false;
      }
      let file: Blob;
      try {
        file = await makeFile();
      } catch (e) {
        // Falló el archivo, no la carpeta: se sigue recordando
        toast.error(e instanceof RepoError ? e.message : "No se pudo armar el archivo. Volvé a intentar.");
        return false;
      }
      await writeFile(subfolder ? await dir.getDirectoryHandle(subfolder, { create: true }) : dir, fileName, file);
      toast.success(`Guardado en Drive: ${[dir.name, subfolder, fileName].filter(Boolean).join(" › ")}`);
      return true;
    } catch {
      // La carpeta ya no existe o no se puede escribir: la próxima vez se elige de nuevo
      await forgetFolder();
      setFolderName(null);
      toast.error("No se pudo guardar en la carpeta. Volvé a intentar y elegila de nuevo.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const close = (dir: Folder | null) => {
    choosing?.resolve(dir);
    setChoosing(null);
  };

  const dialog = (
    <Dialog open={!!choosing} onOpenChange={(o) => !o && close(null)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Guardar en Drive</DialogTitle>
          <DialogDescription>
            Elegí la carpeta de Google Drive donde se guardan los presupuestos: en el cuadro que se abre, entrá a
            “Google Drive (G:)” → “Mi unidad” → “Presupuestos” y apretá “Seleccionar carpeta”. Se elige una sola vez.
            {choosing?.subfolder && ` Este archivo queda adentro, en “${choosing.subfolder}”.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(null)}>Cancelar</Button>
          <Button onClick={async () => close(await change())}><FolderOpen /> Elegir carpeta</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { supported, folderName, busy, save, change, dialog };
}
