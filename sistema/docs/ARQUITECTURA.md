# Arquitectura del sistema

Sistema de gestión para un estudio de arquitectura de Paysandú, Uruguay.

## 1. Visión general

```
┌────────────────────────────── Navegador (computadora / celular) ──────────────────────────────┐
│  Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 4 · shadcn/ui (Base UI) · Lucide  │
│                                                                                              │
│  Páginas  ──►  hooks de datos (TanStack Query)  ──►  Repositorio (interfaz única)            │
│                                                      ├─ SupabaseRepo  (producción)           │
│                                                      └─ DemoRepo      (sin credenciales)     │
└───────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                            │ HTTPS (clave pública "anon" + JWT del usuario)
┌───────────────────────────────────────────▼──────────────────────────────────────────────────┐
│ Supabase                                                                                     │
│  Auth (sesiones, recuperación de contraseña)                                                 │
│  PostgreSQL: tablas + Row Level Security + triggers (código de obra, avance, historial)      │
│  Realtime: cambios en vivo entre integrantes                                                 │
│  Storage privado (Etapa 2: documentos, planos, fotos)                                        │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Decisiones principales**

| Decisión | Motivo |
|---|---|
| La seguridad vive en PostgreSQL (RLS + funciones `security definer`) | Los permisos se aplican aunque alguien manipule el navegador. Ocultar botones es solo una ayuda visual. |
| Historial de actividad generado por *triggers* | Registra quién hizo cada cambio sin depender del frontend. |
| Código de obra, avance y validaciones en la base | Una única fuente de verdad, consistente para todos los usuarios. |
| `proxy.ts` (antes "middleware") protege las rutas privadas | Next.js 16 renombró `middleware` a `proxy`. Redirige al login si no hay sesión. |
| Repositorio con dos implementaciones | Permite una demo local completa sin credenciales, con el mismo código de pantallas. |
| TanStack Query + Supabase Realtime | Caché en el cliente, e invalidación automática cuando otro integrante cambia algo. |
| Sin claves privadas en el navegador | Solo se usa la clave pública (`anon`). La `service_role` queda para tareas de servidor (Etapa 2, alta de usuarios). |

## 2. Roles y permisos

| Acción | Administrador | Arquitecto | Colaborador |
|---|:-:|:-:|:-:|
| Ver obras | Todas | Todas | Solo las asignadas |
| Crear, editar, cambiar estado y archivar obras | ✔ | ✔ | — |
| Eliminar obras y clientes definitivamente | ✔ | — | — |
| Ver clientes | Todos | Todos | Solo los de sus obras |
| Crear y editar clientes | ✔ | ✔ | — |
| Etapas y avance manual | ✔ | ✔ | — |
| Notas en obras accesibles e "Ideas del estudio" | ✔ | ✔ | ✔ |
| Editar o borrar notas ajenas | ✔ | ✔ | Solo las propias |
| Pestañas y tareas de los presupuestos | ✔ | — | — |
| Horas de trabajo, su costo y su conteo | ✔ | — | — |
| Documentos (check lists): ver, crear, editar, marcar e imprimir | ✔ | ✔ | — |
| Eliminar check lists | ✔ | — | — |
| Cambiar roles de usuarios | ✔ | — | — |
| Información financiera (Etapa 3) | ✔ | — | — |

Las reglas están en `supabase/migrations/*.sql` (políticas RLS). Para la interfaz se repiten en `src/lib/permissions.ts`.

## 3. Modelo de datos

Implementado en la **Etapa 1**:

- `profiles`: integrantes, con su rol y si están activos (1:1 con `auth.users`).
- `clients`: personas o empresas, con cédula o RUT, contacto y observaciones internas.
- `projects`: obras y proyectos, con código único `OB-AAAA-NNN`, ubicación, padrón, estado y avance.
- `project_members`: qué colaboradores pueden ver cada obra.
- `project_stages`: etapas o hitos con peso y avance. El avance de la obra es el promedio ponderado, salvo que se fije a mano.
- `notes`: notas de obra, o "Ideas del estudio" cuando `project_id` es nulo. Texto con formato (JSON de Tiptap), categoría y estado "resuelta".
- `activity_log`: historial de cambios, escrito solo por *triggers*.

**Estudio de desarrollo** (casas y terrenos propios en alquiler, migración `20261016000001_desarrollo.sql`):

- `profiles.arquitectura` (booleano) y `profiles.desarrollo` (`admin`, `colaborador` o nulo): a qué estudio entra cada usuario. Sin `arquitectura`, el rol de siempre no cuenta (`current_user_role()` devuelve nulo).
- `dev_properties`: casas y terrenos, con estado `alquilada`, `desocupada`, `en_construccion`, `terreno_baldio` o `alquiler_por_dia`. Las ve todo el equipo de desarrollo; solo el administrador las cambia.
- `dev_tenants`, `dev_leases` (contratos) y `dev_rent_payments` (cobros por mes, en la moneda del contrato): solo administradores de desarrollo.
- Un *trigger* impide contratos superpuestos en la misma casa y pasa la casa a "alquilada" o "desocupada" según haya un contrato vigente.
- Lo que se adeuda no se guarda: se calcula en `src/lib/dev.ts` (meses vencidos del contrato menos lo cobrado en cada mes).
- Las pantallas viven en `/desarrollo/*`. Los botones de arriba (`AreaSwitch`) solo aparecen si el usuario tiene acceso a los dos estudios, y `AppShell` redirige a quien entra a un área que no le corresponde.
- El proyecto de Supabase `rfm-alquileres` (reservas de la página pública de RFM) es independiente y no se toca.

**Expedientes** (migraciones `20261119000001_expedientes.sql`, `…02_expedientes_terminado.sql` y `20261221000001_expedientes_fechas.sql`):

- `permit_files`: trámite en la Intendencia (copia número, padrón, cliente y servicio del presupuesto, o a mano), oficina, tarea, `entered_on` (ingreso) y `moved_on` (último movimiento). Solo administradores.
- El trigger `permit_files_moved_on` pone `moved_on` en la fecha de hoy en Uruguay (`today_uy()`) cuando cambia la oficina o la tarea, salvo que el mismo cambio traiga otra fecha; al crear, la fecha dada, la de ingreso o hoy.
- `permit_file_moves`: historial que escribe solo el trigger `permit_files_log_move` (al crear y en cada cambio de oficina o tarea, con lo de antes, lo nuevo y quién). Los administradores solo lo leen; se va con el expediente.
- Pantalla: `app/(app)/expedientes/page.tsx` (tabla, filtros y "Quietos": sin terminar y más de `QUIET_DAYS` días sin moverse) y `components/permits/` (formulario con historial, estados, teléfono del cliente).

**Pestañas de los presupuestos** (migración `20261218000001_presupuestos_pestanas.sql`):

- `budget_tabs`: pestañas agregadas a un presupuesto (nombre). "Editor del presupuesto" y "Tareas" están siempre y no se guardan acá.
- `budget_checklists`: check lists de un presupuesto; con `tab_id` vacío están en Tareas. Mismo formato de `items` que `checklists`. Se van con su pestaña o su presupuesto.
- Pantalla: `components/budgets/budget-tabs.tsx` (título, pestañas, `?tab=`) y `budget-checklists.tsx` (listas que se guardan solas 0,7 s después del último cambio, de a una y en orden, y también al salir de la página). Los renglones son `components/documents/checklist-items.tsx`, compartidos con Documentos.
- Ficha para imprimir: `print-tasks.tsx` junta los datos (presupuesto, cliente, obra, expediente, Catastro y zona) y `tasks-pdf.tsx` arma el PDF. La hoja membretada (`letterhead.tsx`) es la misma del presupuesto.

**Horas de trabajo** (migración `20261226000002_horas.sql`):

- `work_hours`: una persona (texto, como en `budget_settings.responsibles`), un día y un horario en minutos desde las 0 h, de a 15. Guarda el costo de la hora (`hourly_cost`, `currency`) y `title` (el presupuesto como se llamaba, o la tarea): si se borra el presupuesto queda sin vínculo. El trigger `work_hours_no_overlap` impide que una persona tenga dos cosas a la vez.
- `work_rates`: costo por hora de cada persona. Al guardarlo (`Repo.saveWorkRate`) lo toman también sus horas sin costo; las demás no cambian. `work_colors`: el color de cada presupuesto (un nombre de `WORK_COLORS`).
- `work_totals`: vista con la suma de todas las horas por presupuesto, persona y moneda. Usa los permisos de quien consulta (`security_invoker`).
- Pantalla: `app/(app)/horas/page.tsx` y `components/hours/`: `work.ts` (colores, fechas y cuentas), `work-grid.tsx` (semana o día, se pinta arrastrando), `work-month.tsx`, `work-count.tsx` (conteo) y `budget-hours.tsx` (sección en cada presupuesto).

**Documentos** (check lists, migración `20261216000001_documentos.sql`):

- `checklists`: título, para qué cliente u obra es (texto libre), observaciones e `items` (JSON: `[{ id, text, done, heading }]`; `heading` es un título de sección, que no se marca). Hasta 300 renglones.
- Pantallas en `/documentos` (listado con título y fecha, sin cliente ni avance; con imprimir, duplicar y eliminar) y `/documentos/[id|nueva]` (editor). Se imprime con `window.print()`: la hoja (`components/documents/checklist-sheet.tsx`) está escondida en pantalla y es lo único que se ve al imprimir.

**Copia de seguridad** (sin migración; ver [RESPALDOS.md](RESPALDOS.md)):

- `src/lib/data/backup-tables.ts`: las tablas que entran, con su clave y en orden de restauración. **Al agregar una tabla en una migración hay que sumarla ahí** (`npm run test:db` falla si falta). `Repo.exportTable` lee cada una completa, de a 1000 filas.
- `components/backup/backup-file.ts` arma el Excel en el navegador: Resumen, una hoja por sección para leer y "Datos para restaurar", con cada registro completo en JSON (partido en celdas de 30.000 letras). `src/lib/xlsx.ts` escribe el `.xlsx` (con `fflate`, que ya usaba el generador de PDF).
- `components/backup/backup-card.tsx`: el renglón del Panel. La fecha de la última copia se guarda en cada navegador (`estudio-ultima-copia`).
- `scripts/restaurar-copia.mjs`: lee el Excel y arma el SQL que agrega lo que falte.

**Pendientes de hoy** (sin migración): `components/dashboard/pending.ts` tiene las reglas de cada recuadro (funciones puras) y `pending-today.tsx` los muestra arriba en el Panel, solo a administradores. Usa las mismas consultas que las pantallas, más `Repo.listPendingBudgetChecklists`, que trae solo las listas con algo sin marcar.

**Listas en el celular**: `usePhone()` (`src/lib/use-phone.ts`, menos de 768 px) elige entre tabla y tarjetas, así se arma una sola de las dos. Lo que se cambia desde la lista (estado, responsables, oficina, tarea, "⋯") es el mismo código en las dos. `components/common/filters.tsx` muestra los filtros en fila en la computadora y detrás de un botón en el celular.

**Buscador global** (`components/layout/global-search.tsx`): usa las mismas consultas que las pantallas. Un expediente se abre con `/expedientes?ver=<id>`.

Planificado (cada etapa agrega su migración):

| Etapa | Tablas |
|---|---|
| 2 | `tasks`, `task_comments`, `events`, `event_attendees`, `documents`, `document_versions`, `folders`, `visits`, `visit_photos` |
| 3 | `suppliers`, `project_suppliers`, `budgets`, `budget_items`, `expenses`, `payments`, `notifications` |
| 4 | Índices adicionales, vistas para informes y rutinas de respaldo |

## 4. Estructura de carpetas

```
sistema/
├── docs/                      Arquitectura y operación (respaldos)
├── supabase/
│   ├── migrations/            SQL reproducible, en orden
│   └── seed.sql               Datos ficticios para pruebas
└── src/
    ├── app/
    │   ├── (auth)/            login, recuperar, restablecer
    │   └── (app)/             pantallas privadas (dashboard, mapa, obras, clientes, ideas)
    ├── components/
    │   ├── ui/                shadcn/ui
    │   ├── layout/            menú lateral, barra superior, buscador global
    │   ├── map/               mapa de obras y selector de ubicación (Leaflet); padrones de Catastro,
    │   │                      zonificación del Plan Local y foto aérea (catastro*.ts, zoning.ts)
    │   ├── projects/ clients/ notes/ dashboard/ common/
    ├── lib/
    │   ├── data/              repositorio (Supabase y demo), proveedor y hooks
    │   ├── supabase/          clientes de Supabase
    │   ├── constants.ts       estados, tipos, categorías y colores
    │   ├── permissions.ts     reglas de rol para la interfaz
    │   ├── validation.ts      esquemas zod (y validación de cédula uruguaya)
    │   └── types.ts
    └── proxy.ts               protección de rutas y refresco de sesión
```

## 5. Etapas

| Etapa | Contenido | Estado |
|---|---|---|
| 1 | Estructura, login y recuperación de contraseña, base de datos, dashboard, mapa, obras, clientes, notas e ideas | Implementada |
| 2 | Tareas (lista y Kanban), calendario, usuarios y permisos, documentos y planos, visitas, fotos | Pendiente |
| 3 | Presupuestos (PDF), gastos y cobros, proveedores, informes, notificaciones | Pendiente |
| 4 | Seguridad, optimización, pruebas automatizadas, preparación para producción | Pendiente |
