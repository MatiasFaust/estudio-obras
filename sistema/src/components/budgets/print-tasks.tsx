"use client";

import { useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { nameKey } from "@/components/clients/budget-clients";
import { formatArea, parcelAt, REGIMES, titleCase, zoneAt, type Parcel } from "@/components/map/catastro";
import { padronNumber } from "@/components/map/locate";
import { zoneLabel, type ZoneInfo } from "@/components/map/zoning";
import { PERMIT_OFFICES, PERMIT_TASKS } from "@/components/permits/permit-status";
import { useBudgetSettings, useBudgetTabs, useClients, usePermitFiles, useProjects, useZoneRules } from "@/lib/data/hooks";
import { normalize } from "@/lib/format";
import type { Budget, BudgetChecklist, Project, ZoneRules } from "@/lib/types";
import { longDate } from "./budget-text";
import { BUDGET_STATUS } from "./budget-status";
import { printPdf } from "./letterhead";
import { tasksPdfBlob, type TasksSheet } from "./tasks-pdf";

/** Catastro es lento por momentos: pasado este tiempo la ficha sale sin esos datos */
const CATASTRO_WAIT = 8_000;

/** "3.305" y "3305/006" → 3305 */
const padronOf = (text: string) => Number(padronNumber(text.replace(/(\d)\.(?=\d{3}(?!\d))/g, "$1")) ?? NaN);

/**
 * Datos de Catastro y zona del Plan Local. Solo con la obra ubicada en el mapa, porque el mismo número de padrón se repite
 * en distintas localidades, y solo si en ese punto Catastro tiene ese padrón: si no, es mejor no poner nada.
 */
async function landOf(queryClient: QueryClient, padron: string, project: Project | undefined) {
  const none = { parcel: null as Parcel | null, zone: null as ZoneInfo | null, late: false };
  const { lat, lng } = project ?? {};
  if (lat == null || lng == null || !Number.isFinite(padronOf(padron))) return none;
  const query = queryClient.fetchQuery({ queryKey: ["parcel_at", lat, lng], queryFn: () => parcelAt(lat, lng), staleTime: Infinity });
  const late = new Promise<"late">((resolve) => setTimeout(() => resolve("late"), CATASTRO_WAIT));
  const parcel = await Promise.race([query, late]).catch(() => "late" as const);
  if (parcel === "late") return { ...none, late: true };
  return parcel?.padron === padronOf(padron) ? { parcel, zone: await zoneAt(lat, lng), late: false } : none;
}

const join = (parts: (string | false | null | undefined)[], separator = " · ") => parts.map((p) => p && p.trim()).filter(Boolean).join(separator);

/** Dirección y localidad, sin repetir. Las obras sin dirección dicen "Padrón N", que ya va en su lugar */
function addressOf(budget: Budget, project: Project | undefined) {
  const own = project?.address.trim() ?? "";
  const address = budget.address.trim() || (/^padr[oó]n\b/i.test(own) ? "" : own);
  const locality = project?.locality.trim() ?? "";
  return join([address, !normalize(address).includes(normalize(locality)) && locality], ", ");
}

function landFacts(parcel: Parcel | null, zone: ZoneInfo | null, rules: ZoneRules | undefined): TasksSheet["facts"] {
  return [
    {
      label: "Catastro", wide: true,
      value: parcel ? join([
        parcel.kind === "rural" ? `Rural${parcel.section ? `, sección ${parcel.section}` : ""}` : // Catastro manda los nombres sin tildes
        parcel.locality && titleCase(parcel.locality).replace(/\bPaysandu\b/, "Paysandú"),
        parcel.block !== null && `Manzana ${parcel.block}`,
        parcel.folder && `Carpeta ${parcel.folder}`,
        formatArea(parcel.area) && `Superficie ${formatArea(parcel.area)}`,
        parcel.regime && REGIMES[parcel.regime],
      ]) : "",
    },
    { label: "Zona del Plan Local", wide: true, value: zone ? `${zoneLabel(zone)}${zone.article ? ` (${zone.article})` : ""}` : "" },
    {
      label: "Normativa de la zona (anotada por el estudio)", wide: true,
      value: rules && zone ? join([
        rules.fos && `FOS ${rules.fos}`,
        rules.fot && `FOT ${rules.fot}`,
        rules.height && `Altura ${rules.height}`,
        rules.front_setback && `Retiro frontal ${rules.front_setback}`,
        rules.side_setback && `Retiros laterales ${rules.side_setback}`,
        rules.rear_setback && `Retiro de fondo ${rules.rear_setback}`,
      ]) : "",
    },
  ];
}

/** Botón que imprime, en la hoja membretada, todas las listas del presupuesto (las de Tareas y las de sus otras pestañas) */
export function PrintTasksButton({ budget, getLists }: { budget: Budget; getLists: () => BudgetChecklist[] }) {
  const queryClient = useQueryClient();
  const settings = useBudgetSettings(true).data;
  const tabs = useBudgetTabs(budget.id).data;
  const projects = useProjects().data;
  const clients = useClients().data;
  const permits = usePermitFiles(true).data;
  const rules = useZoneRules().data;
  const [busy, setBusy] = useState(false);

  async function print() {
    if (!settings) return;
    const lists = getLists().filter((l) => l.title || l.items.length);
    if (!lists.length) {
      toast.error("Las listas están vacías: no hay nada para imprimir.");
      return;
    }
    // En el celular no se puede abrir el cuadro de imprimir desde acá: la ficha se abre en otra pestaña
    const win = window.matchMedia("(hover: none) and (pointer: coarse)").matches ? window.open("", "_blank") : null;
    setBusy(true);
    try {
      const project = projects?.find((p) => p.id === budget.project_id);
      const name = budget.client_name.trim();
      const client = clients?.find((c) => (name ? nameKey(c.name) === nameKey(name) : c.id === project?.client_id));
      const padron = budget.padron.trim() || project?.padron?.trim() || "";
      const land = await landOf(queryClient, padron, project);
      const files = (permits ?? []).filter((f) => f.budget_id === budget.id);
      const groups = [{ id: null as string | null, name: "Tareas" }, ...(tabs ?? [])]
        .map((t) => ({ name: t.name, lists: lists.filter((l) => l.tab_id === t.id) }))
        .filter((g) => g.lists.length);
      const blob = await tasksPdfBlob({
        subtitle: budget.number ? `Presupuesto ${budget.number}` : "",
        client: name || client?.name || "",
        facts: [
          { label: "Cliente", value: name || client?.name || "" },
          { label: "Teléfono", value: client?.phone ?? "" },
          { label: "Padrón", value: padron },
          { label: "Dirección", value: addressOf(budget, project) },
          ...landFacts(land.parcel, land.zone, rules?.find((r) => r.zone_key === land.zone?.key)),
          { label: "Servicio", value: budget.service },
          { label: "Responsables", value: budget.responsible },
          { label: "Presupuesto", value: join([longDate(budget.issued_on), BUDGET_STATUS[budget.status].label]) },
          {
            label: files.length > 1 ? "Expedientes" : "Expediente",
            value: files.map((f) => join([f.file_number, f.office && PERMIT_OFFICES[f.office], f.task && PERMIT_TASKS[f.task]])).filter(Boolean).join("\n"),
          },
        ],
        groups,
      }, settings);
      if (win) win.location.href = URL.createObjectURL(blob);
      else printPdf(blob);
      if (land.late) toast.info("Catastro no respondió a tiempo: la ficha sale sin manzana, superficie ni zona. Si los necesitás, probá de nuevo en un rato.");
    } catch {
      win?.close();
      toast.error("No se pudo armar la ficha. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return <Button variant="outline" disabled={busy || !settings} onClick={print}><Printer /> {busy ? "Preparando…" : "Imprimir ficha"}</Button>;
}
