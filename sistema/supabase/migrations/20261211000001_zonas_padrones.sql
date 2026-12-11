-- =============================================================================
-- Mapa de obras: ficha de cada zona del Plan Local (lo que el estudio va anotando: FOS, FOT,
-- alturas, retiros, fraccionamiento, usos) y notas de cada padrón de Catastro.
-- Las zonas y los padrones vienen de servicios del Estado: acá solo se guarda lo que escribe el estudio.
-- Solo agrega dos tablas nuevas: no cambia nada de lo que ya está cargado.
-- =============================================================================

create table public.zone_rules (
  -- Sigla de la zona (ZUC, SU4.1…); las de Casa Blanca llevan "CB-" adelante (CB-ZUS)
  zone_key       text primary key check (zone_key ~ '^[A-Z0-9 .-]{1,60}$'),
  fos            text not null default '' check (char_length(fos) <= 200),
  fot            text not null default '' check (char_length(fot) <= 200),
  height         text not null default '' check (char_length(height) <= 200),
  front_setback  text not null default '' check (char_length(front_setback) <= 200),
  side_setback   text not null default '' check (char_length(side_setback) <= 200),
  rear_setback   text not null default '' check (char_length(rear_setback) <= 200),
  -- Fraccionamiento: frente y área mínimos
  min_lot        text not null default '' check (char_length(min_lot) <= 200),
  uses           text not null default '' check (char_length(uses) <= 2000),
  notes          text not null default '' check (char_length(notes) <= 4000),
  updated_by     uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger zone_rules_updated_at before update on public.zone_rules
  for each row execute function public.set_updated_at();

-- Quién la tocó por última vez
create or replace function public.zone_rules_stamp()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_by := auth.uid();
  return new;
end $$;

create trigger zone_rules_stamp before insert or update on public.zone_rules
  for each row execute function public.zone_rules_stamp();

-- Lo ven todos los del estudio de arquitectura; lo completan arquitectos y administradores
alter table public.zone_rules enable row level security;
create policy zone_rules_select on public.zone_rules for select to authenticated using (public.is_member());
create policy zone_rules_insert on public.zone_rules for insert to authenticated with check (public.is_staff());
create policy zone_rules_update on public.zone_rules for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy zone_rules_delete on public.zone_rules for delete to authenticated using (public.is_admin());

create table public.parcel_notes (
  id             uuid primary key default gen_random_uuid(),
  -- Padrón de Catastro: departamento-localidad-número (urbano, ej.: I-AA-3305) o departamento-R-número (rural)
  parcel_key     text not null check (parcel_key ~ '^[A-Z]-([A-Z]{2}|R)-[0-9]{1,9}$'),
  body           text not null check (char_length(btrim(body)) between 1 and 2000),
  author_id      uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index parcel_notes_parcel_idx on public.parcel_notes (parcel_key, created_at);

create trigger parcel_notes_updated_at before update on public.parcel_notes
  for each row execute function public.set_updated_at();

-- Como las notas de las obras: las escriben arquitectos y administradores; cada uno edita las suyas
-- (el administrador, todas)
alter table public.parcel_notes enable row level security;
create policy parcel_notes_select on public.parcel_notes for select to authenticated using (public.is_member());
create policy parcel_notes_insert on public.parcel_notes for insert to authenticated
  with check (public.is_staff() and author_id = auth.uid());
create policy parcel_notes_update on public.parcel_notes for update to authenticated
  using (public.is_staff() and (author_id = auth.uid() or public.is_admin()))
  with check (public.is_staff());
create policy parcel_notes_delete on public.parcel_notes for delete to authenticated
  using (public.is_staff() and (author_id = auth.uid() or public.is_admin()));

alter publication supabase_realtime add table public.zone_rules;
alter publication supabase_realtime add table public.parcel_notes;
