-- =============================================================================
-- Expedientes: "Ordenamiento Territorial" como oficina y "En espera" como tarea.
-- Solo suma dos opciones: no cambia nada de lo que ya está cargado.
-- =============================================================================

alter table public.permit_files drop constraint permit_files_office_check;
alter table public.permit_files add constraint permit_files_office_check
  check (office in ('edificaciones', 'planeamiento_urbano', 'ordenamiento_territorial'));

alter table public.permit_files drop constraint permit_files_task_check;
alter table public.permit_files add constraint permit_files_task_check
  check (task in ('grafico_veraz', 'levantar_observaciones', 'inspeccion_final', 'en_espera', 'terminado'));
