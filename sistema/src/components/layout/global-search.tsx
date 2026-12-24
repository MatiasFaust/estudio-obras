"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Banknote, Building2, FolderOpen, Lightbulb, Search, StickyNote, User } from "lucide-react";
import {
  Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { BudgetStatusBadge } from "@/components/budgets/budget-status";
import { StatusDot } from "@/components/common/status-badge";
import { PERMIT_TASKS } from "@/components/permits/permit-status";
import { useBudgets, useClients, useNotes, usePermitFiles, useProjects, useSession } from "@/lib/data/hooks";
import { normalize } from "@/lib/format";
import { can } from "@/lib/permissions";

/** Sin escribir nada se ven algunos de cada tipo; al escribir se busca en todos */
const PREVIEW = 5;

/**
 * Coincidencia por palabras, sin tildes ni mayúsculas. Se busca en `keywords`; `value` es el id, que no se repite.
 * Si algún dato es exactamente lo que se escribió (el presupuesto 2094, el padrón 7788), va primero.
 */
const matchWords = (_value: string, search: string, keywords?: string[]) => {
  const fields = (keywords ?? []).map(normalize);
  const query = normalize(search).trim();
  const text = fields.join(" ");
  if (!query.split(/\s+/).every((w) => text.includes(w))) return 0;
  return fields.includes(query) ? 1 : 0.5;
};

const words = (...fields: (string | null | undefined)[]) => fields.filter((f): f is string => !!f);

/**
 * Buscador global (Ctrl/⌘ + K). Busca en presupuestos y expedientes (solo administradores), obras, clientes y notas.
 * Los resultados vienen de las mismas consultas que respetan los permisos del usuario.
 */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { profile } = useSession();
  const admin = can.viewFinances(profile);
  const budgets = useBudgets(admin);
  const permits = usePermitFiles(admin);
  const projects = useProjects();
  const clients = useClients();
  const notes = useNotes();

  const toggle = (next: boolean) => {
    setOpen(next);
    setQuery("");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    toggle(false);
    router.push(href);
  };

  const shown = <T,>(list: T[] | undefined) => (query.trim() ? list ?? [] : (list ?? []).slice(0, PREVIEW));
  const project = (id: string | null) => projects.data?.find((p) => p.id === id);

  return (
    <>
      <button
        type="button"
        onClick={() => toggle(true)}
        className="flex h-8 w-full max-w-md items-center gap-2 rounded-lg border bg-background px-2.5 text-sm text-muted-foreground transition-colors hover:border-foreground/20"
      >
        <Search className="size-4 shrink-0" />
        <span className="flex-1 truncate text-left">
          {admin ? "Buscar presupuestos, expedientes, obras…" : "Buscar obras, clientes, notas…"}
        </span>
        <kbd className="hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline">Ctrl K</kbd>
      </button>

      <CommandDialog
        open={open}
        onOpenChange={toggle}
        className="sm:max-w-xl"
        title="Buscador global"
        description={admin ? "Buscar presupuestos, expedientes, obras, clientes y notas" : "Buscar obras, clientes y notas"}
      >
        <Command filter={matchWords}>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder={admin ? "Número, padrón, cliente, expediente…" : "Escribí para buscar…"}
        />
        <CommandList>
          <CommandEmpty>Sin resultados.</CommandEmpty>
          {admin && !!budgets.data?.length && (
            <CommandGroup heading="Presupuestos">
              {shown(budgets.data).map((b) => (
                <CommandItem
                  key={b.id}
                  value={`presupuesto-${b.id}`}
                  keywords={words("presupuesto", b.number, b.padron, b.client_name, b.service, b.address, b.responsible, project(b.project_id)?.name)}
                  onSelect={() => go(`/pagos/${b.id}`)}
                >
                  <Banknote />
                  <span className="shrink-0 font-medium tabular-nums">{b.number || "S/N"}</span>
                  <span className="truncate">{b.client_name || b.service || "Sin cliente"}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    {b.padron && <span className="hidden sm:inline">Padrón {b.padron}</span>}
                    <BudgetStatusBadge status={b.status} />
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {admin && !!permits.data?.length && (
            <CommandGroup heading="Expedientes">
              {shown(permits.data).map((f) => (
                <CommandItem
                  key={f.id}
                  value={`expediente-${f.id}`}
                  keywords={words("expediente", f.file_number, f.budget_number, f.padron, f.client_name, f.service, f.notes)}
                  onSelect={() => go(`/expedientes?ver=${f.id}`)}
                >
                  <FolderOpen />
                  <span className="shrink-0 font-medium tabular-nums">{f.file_number || "S/N"}</span>
                  <span className="truncate">{f.client_name || f.service || "Sin cliente"}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    {f.padron && <span className="hidden sm:inline">Padrón {f.padron}</span>}
                    {f.task && <span>{PERMIT_TASKS[f.task]}</span>}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {!!projects.data?.length && (
            <CommandGroup heading="Obras">
              {shown(projects.data).map((p) => (
                <CommandItem
                  key={p.id}
                  value={`obra-${p.id}`}
                  keywords={words("obra", p.code, p.name, p.address, p.locality, p.padron)}
                  onSelect={() => go(`/obras/${p.id}`)}
                >
                  <Building2 />
                  <span className="truncate">{p.name}</span>
                  <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                    <StatusDot status={p.status} />
                    {p.code}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {!!clients.data?.length && (
            <CommandGroup heading="Clientes">
              {shown(clients.data).map((c) => (
                <CommandItem
                  key={c.id}
                  value={`cliente-${c.id}`}
                  keywords={words("cliente", c.name, c.document, c.email, c.phone)}
                  onSelect={() => go(`/clientes/${c.id}`)}
                >
                  <User />
                  <span className="truncate">{c.name}</span>
                  {c.phone && <span className="ml-auto text-xs text-muted-foreground">{c.phone}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {!!notes.data?.length && (
            <CommandGroup heading="Notas e ideas">
              {shown(notes.data).map((n) => (
                <CommandItem
                  key={n.id}
                  value={`nota-${n.id}`}
                  keywords={words("nota", n.title, n.content_text.slice(0, 300))}
                  onSelect={() => go(n.project_id ? `/obras/${n.project_id}?tab=notas` : "/ideas")}
                >
                  {n.project_id ? <StickyNote /> : <Lightbulb />}
                  <span className="truncate">{n.title}</span>
                  <span className="ml-auto truncate text-xs text-muted-foreground">
                    {n.project_id ? project(n.project_id)?.name : "Ideas del estudio"}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
