-- =============================================================================
-- Expedientes con fechas: cuándo entró a la Intendencia, cuándo se movió por última
-- vez (cambio de oficina o de tarea) y el historial de esos cambios, con quién y cuándo.
-- Solo agrega dos columnas vacías y una tabla nueva: no cambia nada de lo que ya está
-- cargado. Los expedientes que ya estaban quedan sin fechas hasta que se las pongan.
-- =============================================================================

alter table public.permit_files
  add column entered_on date,  -- fecha de ingreso a la Intendencia
  add column moved_on   date;  -- fecha del último movimiento

-- Historial: una fila al crear el expediente y otra cada vez que cambia la oficina o la tarea.
-- La escribe solo el trigger de abajo; nadie la puede cambiar ni borrar a mano.
create table public.permit_file_moves (
  id              bigint generated always as identity primary key,
  permit_file_id  uuid not null references public.permit_files (id) on delete cascade,
  kind            text not null default 'cambio' check (kind in ('creado', 'cambio')),
  old_office      text,
  old_task        text,
  office          text,
  task            text,
  actor_id        uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now()
);
create index permit_file_moves_file_idx on public.permit_file_moves (permit_file_id, created_at desc);

-- La fecha de hoy en Uruguay (después de las 21 horas, en UTC ya es mañana)
create or replace function public.today_uy()
returns date language sql stable as $$
  select (now() at time zone 'America/Montevideo')::date $$;

-- Último movimiento: al crear, la fecha que pusieron, o la de ingreso, o hoy. Al cambiar la
-- oficina o la tarea, hoy, salvo que en el mismo cambio hayan puesto otra fecha a mano.
create or replace function public.permit_files_moved_on()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.moved_on := coalesce(new.moved_on, new.entered_on, public.today_uy());
  elsif (new.office is distinct from old.office or new.task is distinct from old.task)
        and new.moved_on is not distinct from old.moved_on then
    new.moved_on := public.today_uy();
  end if;
  return new;
end $$;

create trigger permit_files_moved_on before insert or update on public.permit_files
  for each row execute function public.permit_files_moved_on();

create or replace function public.permit_files_log_move()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.permit_file_moves (permit_file_id, kind, office, task, actor_id)
    values (new.id, 'creado', new.office, new.task, auth.uid());
  elsif new.office is distinct from old.office or new.task is distinct from old.task then
    insert into public.permit_file_moves (permit_file_id, kind, old_office, old_task, office, task, actor_id)
    values (new.id, 'cambio', old.office, old.task, new.office, new.task, auth.uid());
  end if;
  return null;
end $$;

create trigger permit_files_log_move after insert or update on public.permit_files
  for each row execute function public.permit_files_log_move();

-- Como los expedientes: solo administradores, y solo para leer
alter table public.permit_file_moves enable row level security;
create policy permit_file_moves_admin_select on public.permit_file_moves for select to authenticated
  using (public.is_admin());
