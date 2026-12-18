-- =============================================================================
-- Presupuestos: pestañas dentro de cada presupuesto. "Tareas" está siempre y cada
-- presupuesto puede sumar otras con su nombre. En cada pestaña van check lists.
-- Solo agrega dos tablas nuevas: no cambia nada de lo que ya está cargado.
-- =============================================================================

-- Pestañas agregadas ("Tareas" no se guarda acá: la tienen todos los presupuestos)
create table public.budget_tabs (
  id           uuid primary key default gen_random_uuid(),
  budget_id    uuid not null references public.budgets (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 40),
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, budget_id)
);
create index budget_tabs_budget_idx on public.budget_tabs (budget_id, created_at);

-- Check lists de un presupuesto: sin pestaña (tab_id vacío) están en "Tareas"
create table public.budget_checklists (
  id           uuid primary key default gen_random_uuid(),
  budget_id    uuid not null references public.budgets (id) on delete cascade,
  tab_id       uuid,
  title        text not null default '' check (char_length(title) <= 160),
  -- Igual que en Documentos: [{ "id": "…", "text": "Pedir cédula", "done": false, "heading": false }, …]
  items        jsonb not null default '[]'
                 check (case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) <= 300 else false end)
                 check (octet_length(items::text) <= 200000),
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- La pestaña tiene que ser del mismo presupuesto; si se elimina, se eliminan sus listas
  foreign key (tab_id, budget_id) references public.budget_tabs (id, budget_id) on delete cascade
);
create index budget_checklists_budget_idx on public.budget_checklists (budget_id, created_at);
create index budget_checklists_tab_idx on public.budget_checklists (tab_id);

create trigger budget_tabs_updated_at before update on public.budget_tabs
  for each row execute function public.set_updated_at();
create trigger budget_checklists_updated_at before update on public.budget_checklists
  for each row execute function public.set_updated_at();

-- Como los presupuestos: solo administradores
alter table public.budget_tabs enable row level security;
alter table public.budget_checklists enable row level security;
create policy budget_tabs_admin on public.budget_tabs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy budget_checklists_admin on public.budget_checklists for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter publication supabase_realtime add table public.budget_tabs, public.budget_checklists;
