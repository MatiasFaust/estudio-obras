# Copias de seguridad y restauración

## Qué respaldar

| Qué | Dónde está | Cómo se respalda |
|---|---|---|
| Base de datos (presupuestos, pagos, expedientes, obras, clientes, listas, alquileres…) | Supabase / PostgreSQL | **Panel → Copia de seguridad** (punto 1). También, exportación manual con `pg_dump` |
| Código del sistema | Repositorio git | `git push` a GitHub |
| Archivos y planos (Etapa 2) | Supabase Storage | Descarga periódica del bucket |

## 1. Copia desde la aplicación (la que se usa, una vez por semana)

En el **Panel**, renglón **Copia de seguridad** (solo administradores):

- **Descargar copia**: baja `Copia Estudio RF AAAA-MM-DD HHMM.xlsx` a Descargas.
- **Guardar en Drive** (Edge o Chrome de computadora): la deja en la carpeta de los presupuestos, adentro de "Copias de seguridad".

Si pasan más de 7 días sin hacer una en esa computadora, el renglón se pone en ámbar. Hacer la copia solo lee: no cambia nada.

El Excel tiene una hoja por sección, para leer, y una última, **"Datos para restaurar"**, con cada registro completo. No incluye los PDF guardados en Drive ni las contraseñas. Tiene datos personales: **nunca subirla al repositorio**.

### Recuperar algo de una copia

El programa arma el SQL y no se conecta a nada. **Solo agrega lo que falta**: si un registro existe, no lo toca.

```bash
node scripts/restaurar-copia.mjs "copia.xlsx"                       # qué hay en la copia
node scripts/restaurar-copia.mjs "copia.xlsx" --con "ID" > supabase/datos-reales/restaurar.sql
```

- `--con` trae todos los registros que tienen ese texto: con el id de un presupuesto salen también sus pestañas, listas y pagos. El id está en la columna "Registro" de la última hoja. `--tablas budgets,payments` limita a esas tablas y `--todo` trae todo.
- No restaurar todo sobre el sistema en uso: volvería también lo que se borró a propósito.
- Revisar el SQL y ejecutarlo en el SQL Editor del proyecto `estudio-rf`.
- Lo que seguía cargado y apuntaba a lo borrado quedó sin ese vínculo (por ejemplo, los presupuestos de una obra eliminada): hay que volver a elegirlo a mano.
- En un proyecto nuevo: seguir el punto 4 y, en lugar de `psql`, vaciar `budget_settings` y ejecutar el SQL de `--todo`. Los usuarios nuevos tienen otro id: antes, reemplazar en el SQL cada id viejo (tabla `profiles`) por el nuevo.

`npm run test:db` borra datos de prueba y los recupera con este mismo programa, en la misma base y en una vacía. En el Supabase real todavía no hubo que usarlo.

## 2. Respaldos automáticos de Supabase

- **Plan gratuito:** Supabase no garantiza copias restaurables: por eso existe la del punto 1.
- **Plan Pro:** incluye respaldos diarios (7 días). Se ven y se restauran en *Database → Backups*. Con el complemento *Point in Time Recovery* se puede volver a un minuto exacto.

## 3. Exportación manual con `pg_dump` (opcional)

Requisito: tener instalado PostgreSQL client (`pg_dump`) o la CLI de Supabase.

1. En Supabase, abrí *Project Settings → Database → Connection string → URI* y copiá la cadena. Reemplazá `[YOUR-PASSWORD]` por la contraseña de la base.
2. En una terminal, ejecutá:

   ```bash
   pg_dump "postgresql://postgres:CONTRASEÑA@db.xxxx.supabase.co:5432/postgres" \
     --schema=public --data-only --no-owner --file=respaldo-AAAA-MM-DD.sql
   ```

3. Guardá el archivo en un lugar seguro y **fuera del repositorio**, por ejemplo una unidad externa o una nube privada del estudio. Contiene datos personales de clientes.

> Las cuentas de usuario están en el esquema `auth`, que administra Supabase. Si hubiera que recrear el proyecto, los integrantes se vuelven a crear desde *Authentication → Users* con el mismo correo. Después se reasignan los roles.

## 4. Restauración completa

**En el mismo proyecto** (por ejemplo, si se borraron datos por error):
- Con plan Pro: *Database → Backups → Restore*.
- Con plan gratuito: recuperar lo que falte desde la última copia (punto 1) o desde un `respaldo-*.sql`.

**En un proyecto nuevo:**
1. Crear el proyecto en Supabase.
2. Ejecutar en orden los archivos de `supabase/migrations/`.
3. Crear los usuarios en *Authentication → Users* con los mismos correos.
4. Restaurar los datos con `psql "CADENA_DE_CONEXIÓN" -f respaldo-AAAA-MM-DD.sql`.
5. Actualizar `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en `.env.local` (y en el hosting).

## 5. Prueba de restauración

Una vez por trimestre, restaurá el último respaldo en un proyecto de prueba de Supabase y verificá que se vean las obras. Un respaldo que nunca se probó no es confiable.
