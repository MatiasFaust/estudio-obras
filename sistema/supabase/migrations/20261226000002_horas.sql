-- =============================================================================
-- Horas de trabajo: un calendario donde cada persona marca en qué presupuesto trabajó,
-- de qué hora a qué hora, y cuánto cuesta esa hora. Cada presupuesto tiene su color.
-- Solo agrega tres tablas y una vista: no cambia nada de lo que ya está cargado.
-- =============================================================================

-- Costo por hora de cada persona (los nombres son los de Plantilla → Responsables)
create table public.work_rates (
  person       text primary key check (char_length(btrim(person)) between 1 and 80),
  hourly_cost  numeric(14, 2) check (hourly_cost >= 0),
  currency     text not null default 'UYU' check (currency in ('UYU', 'USD')),
  updated_at   timestamptz not null default now()
);

-- Color de cada presupuesto en el calendario
create table public.work_colors (
  budget_id    uuid primary key references public.budgets (id) on delete cascade,
  color        text not null check (color ~ '^[a-z]{3,12}$'),
  updated_at   timestamptz not null default now()
);

-- Horas marcadas. Desde y hasta van en minutos desde las 0 h, de a cuartos de hora.
create table public.work_hours (
  id           uuid primary key default gen_random_uuid(),
  person       text not null check (char_length(btrim(person)) between 1 and 80),
  work_date    date not null,
  start_min    smallint not null check (start_min >= 0 and start_min % 15 = 0),
  end_min      smallint not null check (end_min <= 1440 and end_min % 15 = 0),
  -- Si se borra el presupuesto, las horas quedan, con el nombre que tenía en "title"
  budget_id    uuid references public.budgets (id) on delete set null,
  title        text not null default '' check (char_length(title) <= 200),
  -- El costo queda guardado en cada una: si después cambia, lo ya trabajado no se modifica
  hourly_cost  numeric(14, 2) check (hourly_cost >= 0),
  currency     text not null default 'UYU' check (currency in ('UYU', 'USD')),
  notes        text not null default '' check (char_length(notes) <= 1000),
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (end_min > start_min)
);
create index work_hours_day_idx on public.work_hours (work_date, person);
create index work_hours_budget_idx on public.work_hours (budget_id);

-- Una persona no puede tener dos cosas en el mismo horario: si no, las horas se contarían dos veces
create or replace function public.work_hours_no_overlap()
returns trigger language plpgsql set search_path = public as $$
begin
  if exists (
    select 1 from public.work_hours h
    where h.person = new.person and h.work_date = new.work_date and h.id <> new.id
      and h.start_min < new.end_min and h.end_min > new.start_min
  ) then
    raise exception 'Ya hay horas marcadas en ese horario.';
  end if;
  return new;
end $$;

create trigger work_hours_no_overlap before insert or update of person, work_date, start_min, end_min on public.work_hours
  for each row execute function public.work_hours_no_overlap();

create trigger work_rates_updated_at before update on public.work_rates
  for each row execute function public.set_updated_at();
create trigger work_colors_updated_at before update on public.work_colors
  for each row execute function public.set_updated_at();
create trigger work_hours_updated_at before update on public.work_hours
  for each row execute function public.set_updated_at();

-- Conteo de todas las horas, por presupuesto y persona (con los permisos de quien consulta)
create view public.work_totals with (security_invoker = true) as
  select budget_id, person, currency,
    sum(end_min - start_min)::int as minutes,
    coalesce(sum(round((end_min - start_min) * hourly_cost / 60, 2)), 0) as cost,
    coalesce(sum(end_min - start_min) filter (where hourly_cost is null), 0)::int as minutes_without_cost,
    max(work_date) as last_date
  from public.work_hours
  group by budget_id, person, currency;

-- Como los presupuestos: solo administradores
alter table public.work_rates enable row level security;
alter table public.work_colors enable row level security;
alter table public.work_hours enable row level security;
create policy work_rates_admin on public.work_rates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy work_colors_admin on public.work_colors for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy work_hours_admin on public.work_hours for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter publication supabase_realtime add table public.work_rates, public.work_colors, public.work_hours;
