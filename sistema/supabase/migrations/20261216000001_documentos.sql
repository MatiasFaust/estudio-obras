-- =============================================================================
-- Documentos: check lists del estudio (ej.: lo que hay que juntar para un permiso de
-- construcción). Cada lista tiene un título, para qué cliente u obra es, sus ítems
-- (con títulos de sección) y observaciones; se guarda, se marca y se imprime.
-- Solo agrega una tabla nueva: no cambia nada de lo que ya está cargado.
-- =============================================================================

create table public.checklists (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(btrim(title)) between 1 and 160),
  -- Para quién es (texto libre: cliente u obra)
  client_name  text not null default '' check (char_length(client_name) <= 160),
  -- [{ "id": "…", "text": "Cédula del propietario", "done": false, "heading": false }, …]
  items        jsonb not null default '[]'
                 check (case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) <= 300 else false end)
                 check (octet_length(items::text) <= 200000),
  notes        text not null default '' check (char_length(notes) <= 2000),
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger checklists_updated_at before update on public.checklists
  for each row execute function public.set_updated_at();

-- Como las obras y los clientes: el equipo del estudio las ve, crea y edita;
-- borrarlas, solo los administradores
alter table public.checklists enable row level security;
create policy checklists_select on public.checklists for select to authenticated using (public.is_staff());
create policy checklists_insert on public.checklists for insert to authenticated with check (public.is_staff());
create policy checklists_update on public.checklists for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy checklists_delete on public.checklists for delete to authenticated using (public.is_admin());

alter publication supabase_realtime add table public.checklists;
