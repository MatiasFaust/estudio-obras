"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense } from "react";
import { ClipboardCheck, Lock } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { ChecklistEditor } from "@/components/documents/checklist-editor";
import { useChecklists, useSession } from "@/lib/data/hooks";
import { can } from "@/lib/permissions";

/** /documentos/nueva o /documentos/<id>: el editor de la check list */
function ChecklistPage() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useSession();
  const allowed = can.manageChecklists(profile);
  const lists = useChecklists(allowed);

  if (!allowed) return <EmptyState icon={Lock} title="Sin permiso" description="Los documentos son para el equipo del estudio." />;
  if (lists.isLoading) return <p className="text-sm text-muted-foreground">Cargando…</p>;
  const checklist = id === "nueva" ? null : lists.data?.find((c) => c.id === id);
  if (checklist === undefined) {
    return <EmptyState icon={ClipboardCheck} title="Lista no encontrada" action={<Link href="/documentos" className="text-sm text-primary">Volver a documentos</Link>} />;
  }
  return <ChecklistEditor key={checklist?.id ?? "nueva"} checklist={checklist} />;
}

export default function Page() {
  return (
    <Suspense>
      <ChecklistPage />
    </Suspense>
  );
}
