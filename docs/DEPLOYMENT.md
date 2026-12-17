# Despliegue — Mauro Acosta Gestión Nutricional

## Plataforma recomendada

Vercel (compatible con Next.js App Router).

## Requisitos previos

- Node.js 18+
- pnpm 10+
- Base de datos PostgreSQL (Supabase, Neon o similar)
- Cuenta de Cloudinary
- API key de OpenAI (opcional, para generadores IA)

## Variables de entorno

Configurar en el panel de Vercel (Settings → Environment Variables):

| Variable | Valor | Entorno |
|----------|-------|---------|
| `DATABASE_URL` | URL con PgBouncer (transaction mode) | Production, Preview |
| `DIRECT_URL` | URL directa a PostgreSQL (sin PgBouncer) | Production, Preview |
| `JWT_SECRET` | Secreto aleatorio de al menos 32 caracteres | Production, Preview |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Nombre del cloud | Production, Preview |
| `CLOUDINARY_API_KEY` | API key | Production, Preview |
| `CLOUDINARY_API_SECRET` | API secret | Production, Preview |
| `NEXT_PUBLIC_APP_URL` | URL de producción (ej: `https://tu-dominio.vercel.app`) | Production |
| `OPENAI_API_KEY` | API key de OpenAI | Production, Preview |
| `OPENAI_IMAGE_MODEL` | Opcional. Modelo de imagen para las fotos de recetas del plan (por defecto `gpt-image-2`; ej. `gpt-image-1-mini` para abaratar) | Production, Preview |
| `RESEND_API_KEY` | API key de Resend para recuperación de contraseña y notificaciones | Production, Preview |
| `RESEND_FROM_EMAIL` | Remitente verificado, ej. `Mauro Acosta <no-reply@tu-dominio.com>` | Production, Preview |
| `NOTIFICATION_EMAIL` | Buzón donde llegan TODAS las notificaciones (`nutricionmauroacosta@gmail.com`) | Production, Preview |
| `CRON_SECRET` | Secreto para autenticar el endpoint de recordatorios `/api/cron/notifications` | Production |

### DATABASE_URL vs DIRECT_URL

- `DATABASE_URL`: conexión via PgBouncer (transaction pooling). Para la aplicación.
- `DIRECT_URL`: conexión directa a PostgreSQL. Para migraciones Prisma.

En Supabase: `DIRECT_URL` usa el puerto 5432, `DATABASE_URL` usa el puerto 6543 (PgBouncer).

## Build

```bash
pnpm build
```

Esto ejecuta `prisma generate` seguido de `next build`.

## Despliegue en Vercel

### Configuración del proyecto

1. Conectar el repositorio de GitHub.
2. Framework: Next.js.
3. Build command: `pnpm build`.
4. Install command: `pnpm install`.
5. Node.js version: 18+.

### Branches

- `main`: producción.
- Pull requests: preview deployments automáticos.

## Despliegue manual

```bash
# Instalar dependencias
pnpm install

# Generar Prisma Client
pnpm prisma generate

# Build
pnpm build

# Iniciar
pnpm start
```

## Migraciones de base de datos

No ejecutar `prisma migrate dev` en producción. Usar el workflow manual documentado en `AGENTS.md`:

```bash
# Generar SQL diff
pnpm migrate:create > /tmp/migration.sql

# Crear directorio de migración
TIMESTAMP=$(date -u +%Y%m%d%H%M%S)
mkdir -p prisma/migrations/${TIMESTAMP}_nombre
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > prisma/migrations/${TIMESTAMP}_nombre/migration.sql

# Aplicar
pnpm prisma db execute --file prisma/migrations/${TIMESTAMP}_nombre/migration.sql

# Marcar como aplicada
pnpm prisma migrate resolve --applied ${TIMESTAMP}_nombre
```

## Seed inicial

```bash
pnpm prisma db seed
```

Esto crea:
- Todos los permisos del sistema.
- Los 5 roles (ADMIN, PROFESSIONAL, ASSISTANT, RECEPTION, PATIENT).
- Asignación de permisos a cada rol.
- Usuario admin: `admin@mauroacosta.com` / `admin123`.

> Cambiar la contraseña del admin después del primer inicio de sesión.

## Seguridad en producción

- Cambiar `JWT_SECRET` a un valor aleatorio seguro.
- Cambiar contraseña del usuario admin.
- Verificar que `.env` y `.env.local` no estén en el repositorio.
- Rotar credenciales si fueron expuestas durante desarrollo.
- Configurar dominio personalizado en Vercel.

## Despliegue en VPS (auto-hospedado)

El proyecto corre en la VPS con systemd + Nginx (estándar OPS-002). PM2 root ya no se usa.

### Deploy automático (OPS-003)

**Mergear o pushear a `main` despliega solo en producción.** El workflow
`.github/workflows/deploy.yml` entra a la VPS por SSH como `gh-deploy`, con una clave que solo
puede ejecutar `app-deploy nutri-app` (build, release atómico, healthcheck y rollback automático).

- Los commits que solo tocan `*.md` o `docs/**` no disparan deploy.
- Redeploy manual: GitHub → *Actions → Deploy VPS → Run workflow*.
- Si el build o el healthcheck fallan, el job queda rojo y el sitio sigue en el release anterior.
  El log completo queda en la VPS en `/var/log/app-deploy-gh/nutri-app.log` (el repo es público:
  a GitHub solo llegan las líneas de progreso).
- **Migraciones de Prisma: aplicarlas ANTES de mergear** (ver "Prisma Migration Workflow" en
  `AGENTS.md`). El deploy no corre migraciones.
- Secrets del repo: `VPS_HOST`, `VPS_DEPLOY_KEY`, `VPS_KNOWN_HOSTS`. Spec completa:
  `jota-distribuciones/back/docs/specs/OPS-003-deploy-automatico-desde-main.md`.

### Deploy manual (sigue disponible)

```bash
# En la VPS, como root
bash /root/deploy_nutri.sh        # = /usr/local/sbin/app-deploy nutri-app
```

- Unidad `app-nutri-app.service`, usuario `deploy-nutri-app` (sin sudo, nologin), puerto `127.0.0.1:3005`.
- Releases en `/srv/apps/nutri-app/releases/<ts>`; `current` y `previous` son symlinks. La config está en `/srv/apps/nutri-app/app.conf` (branch `main`).
- `app-deploy` compila como el usuario de servicio, cambia `current` de forma atómica, reinicia la unidad y verifica HTTP. Si el healthcheck falla, vuelve solo a `previous`.
- Rollback manual: `ln -sfn "$(readlink /srv/apps/nutri-app/previous)" /srv/apps/nutri-app/current && systemctl restart app-nutri-app`.
- **Memoria**: la VPS no tiene swap fijo y el `next build` necesita más de ~1 GB libre. Si el build termina con `Killed` / código 137 (OOM), el sitio sigue en el release anterior. Para reintentar, activar un swap temporal (`fallocate -l 2G /swapfile-build && chmod 600 /swapfile-build && mkswap /swapfile-build && swapon /swapfile-build`), correr el deploy y después quitarlo (`swapoff /swapfile-build && rm /swapfile-build`).
- **Migraciones**: el deploy no corre migraciones. Aplicarlas antes desde local con el túnel (ver "Prisma Migration Workflow" en `AGENTS.md`). El código nuevo tiene que poder correr con el schema ya migrado.
- Nginx: `mauroacosta.com` (canónico), `www` y `nutricion` redirigen al canónico.
- `NEXT_PUBLIC_APP_URL=https://mauroacosta.com`.
- Plantillas de nginx versionadas en `deploy/nginx/` (los certificados los
  gestiona Certbot en `/etc/letsencrypt/`).

### Base de datos local (PostgreSQL)

La aplicación usa un PostgreSQL 16 local en la VPS (no Supabase).

```bash
# Crear rol + base (imprime las URLs para .env)
bash scripts/setup-db.sh
```

- Rol/DB dedicados: `nutri_app`.
- Escucha solo en `127.0.0.1` (no expuesta a Internet) con `scram-sha-256`.
- En la VPS, `DATABASE_URL` y `DIRECT_URL` apuntan a
  `postgresql://nutri_app:...@127.0.0.1:5432/nutri_app`.

### Túnel de base de datos (desarrollo local)

En local se trabaja contra la base de producción de la VPS a través de un túnel
SSH, igual que en los otros proyectos. El túnel se levanta **automáticamente
con `pnpm dev`**.

```bash
pnpm dev               # levanta el túnel y arranca Next
pnpm db:tunnel         # levantar el túnel manualmente
pnpm db:tunnel:status  # ver si está activo
pnpm db:tunnel:stop    # cerrarlo
pnpm db:studio         # túnel + Prisma Studio
```

`.env.local` debe apuntar al puerto local del túnel (`15432`):

```
DATABASE_URL="postgresql://nutri_app:...@127.0.0.1:15432/nutri_app"
DIRECT_URL="postgresql://nutri_app:...@127.0.0.1:15432/nutri_app"
```

El script usa la clave `~/.ssh/id_ed25519_nutri_vps`. Para recrearla:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_nutri_vps -N "" -C "nutri-app-deploy-tunnel"
cat ~/.ssh/id_ed25519_nutri_vps.pub   # agregar a /root/.ssh/authorized_keys de la VPS
```

### Backups de la base

```bash
# Ejecutar un backup manual
bash scripts/backup-db.sh

# Instalar el cron de backup diario (03:30, retención 14 días)
bash scripts/setup-backup-cron.sh
```

Los backups se guardan comprimidos en `/root/backups/nutri-app/`.

### Recordatorios por WhatsApp vía cron

Los recordatorios de WhatsApp se ejecutan con un cron en la VPS que llama al
endpoint protegido:

```bash
# crontab -e  (ejecuta cada hora en punto)
0 * * * * curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" https://tu-dominio.com/api/cron/notifications > /dev/null 2>&1
```

El endpoint `/api/cron/notifications` requiere el header `x-cron-secret`
(o `Authorization: Bearer <CRON_SECRET>`) y recorre todos los usuarios con
WhatsApp habilitado enviando los recordatorios correspondientes del día.

## Notificaciones por email

- Los eventos (turno reservado, reprogramado, cancelado y seguimiento semanal)
  envían un email automático a `NOTIFICATION_EMAIL`.
- El envío usa Resend (`RESEND_API_KEY` + `RESEND_FROM_EMAIL`) y nunca interrumpe
  el flujo de negocio si falla.
- La recuperación de contraseña también usa Resend.
- El dominio del `from` debe estar verificado en Resend (SPF + DKIM). Si los
  emails llegan a Spam/Promociones, marcarlos como "No es spam".

### Aviso por WhatsApp al profesional

- Además del email, cada evento de turno intenta enviar un WhatsApp inmediato al
  profesional (`sendDirectNotification`). Requiere que el profesional tenga
  configurado CallMeBot en `/dashboard/configuracion/whatsapp` (teléfono + API key).
- CallMeBot solo puede enviar al número que activó el bot con su API key, por lo
  que **no se puede notificar automáticamente a números de pacientes**: el
  contacto con el paciente es manual (WhatsApp del profesional).

## Comandos útiles

| Comando | Descripción |
|---------|-------------|
| `pnpm dev` | Servidor de desarrollo |
| `pnpm build` | Build de producción (prisma generate + next build) |
| `pnpm start` | Iniciar servidor de producción |
| `pnpm prisma generate` | Regenerar Prisma Client |
| `pnpm prisma migrate status` | Estado de migraciones |
| `pnpm prisma db seed` | Ejecutar seed |
| `pnpm migrate:create` | Generar diff SQL de migración |

## Comandos prohibidos

| Comando | Razón |
|---------|-------|
| `pnpm lint` | Tiempo de espera excesivo |
| `prisma migrate dev` | Falla con Supabase/PgBouncer (sin shadow DB) |
| `prisma db push --force-reset` | Borra todos los datos |
