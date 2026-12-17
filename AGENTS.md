# AGENTS.md

## Identidad obligatoria del proyecto

Este proyecto representa a **Mauro Acosta** y ofrece servicios de **Gestión nutricional** para pacientes y consultorios.

- La identidad pública, visual y comercial de toda la aplicación es **Mauro Acosta**.
- Mauro Acosta es la persona que representa la imagen de toda la aplicación.
- La landing debe presentar a Mauro Acosta y sus servicios nutricionales.
- La expresión “Gestión nutricional” debe conservarse como descriptor principal.
- No usar en la interfaz textos, marcas o referencias del sistema anterior ni ninguna marca alternativa a Mauro Acosta.
- No usar datos personales, proyectos, curriculum ni experiencia profesional de Lucas Heredia en la landing.
- El texto “Desarrollado por Heredia Lucas” debe eliminarse de la landing y de la documentación pública.
- El contenido de `lucas-portfolio` puede reutilizarse únicamente como referencia visual, estructura de componentes y patrón de animaciones; nunca se debe copiar su identidad o contenido profesional.

El plan completo de transformación está documentado en `docs/MAURO_ACOSTA_PLAN_DE_IMPLEMENTACION.md`. Ese documento debe seguirse fase por fase y no se deben saltar las verificaciones indicadas.

## Commands

```bash
pnpm dev                # Start dev server
pnpm build              # Run prisma generate + next build (order matters)
pnpm migrate:create     # Generate migration SQL diff (see Prisma workflow below)
```

No test suite configured.

## IMPORTANT: Never do these

- **NEVER run `prisma db push --force-reset`** - This wipes all data from the database
- **NEVER run `pnpm lint`** - It times out and is not needed
- **NEVER run `prisma migrate dev`** - Shadow DB creation fails with Supabase/PgBouncer
- **NEVER run `prisma migrate resolve` on existing migrations** unless you understand the full migration history state
- Only run `pnpm build` to verify no errors

## Architecture

- **Framework:** Next.js 15 (App Router) + React 19
- **Database:** PostgreSQL via Prisma with `@prisma/adapter-pg` (not standard PrismaClient)
- **UI:** Tailwind CSS + shadcn/ui (Radix primitives)
- **Auth:** JWT (`jose`), session stored in `session_token` cookie

### Key Patterns

- **Server Actions:** All in `app/actions/*.ts` (not API routes)
- **DB Client:** Singleton in `lib/prisma.ts` with adapter pattern
- **User Query:** `getCurrentUser()` uses React `cache()` for request deduplication
- **Route Protection:** Middleware via `proxy.ts` redirects unauthenticated requests to `/auth/login`

## Prisma Migration Workflow

`prisma migrate dev` is **broken** because Supabase/PgBouncer doesn't allow creating shadow databases. Use this manual workflow instead:

### 1. Generate migration SQL diff
```bash
pnpm migrate:create > /tmp/migration.sql
```

Review the SQL to make sure it's correct. The output may include pnpm banner lines — strip those (actual SQL starts after them).

### 2. Create migration directory and SQL file
```bash
MIGRATION_NAME="describe_the_change"
TIMESTAMP=$(date -u +%Y%m%d%H%M%S)
mkdir -p prisma/migrations/${TIMESTAMP}_${MIGRATION_NAME}
# Use direct prisma command to avoid pnpm shell noise in the SQL file
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > prisma/migrations/${TIMESTAMP}_${MIGRATION_NAME}/migration.sql
```

### 3. Apply the migration
```bash
pnpm prisma db execute --file prisma/migrations/<TIMESTAMP>_<NAME>/migration.sql
```

### 4. Mark as applied in `_prisma_migrations`
```bash
pnpm prisma migrate resolve --applied <TIMESTAMP>_<NAME>
```

### 5. Regenerate Prisma client
```bash
pnpm prisma generate
```

### 6. Verify
```bash
pnpm prisma migrate status
```

### Important notes

- **Only use this workflow for NEW migrations.** Never use `prisma migrate resolve` on existing migrations — that was the mistake that broke the tracking.
- The `_prisma_migrations` table must contain ALL prior migrations. If it doesn't, mark them all as applied with `prisma migrate resolve --applied <name>` for each one.
- Migration names come from the directory names under `prisma/migrations/` (e.g., `20251206024958_init_migration`).
- Always verify with `pnpm prisma migrate status` afterward — it should say "Database schema is up to date!".
- For simple enum-only changes, `pnpm prisma db execute --stdin <<< "ALTER TYPE ... ADD VALUE ..."` is sufficient, but still create a migration SQL file for tracking.

## Database Schema

La base objetivo es la de Mauro Acosta. Se deben conservar como infraestructura los modelos de autenticación `User`, `Role`, `Permission`, `UserRole` y `RolePermission`, y reemplazar los modelos de inventario por pacientes, turnos, historia clínica, mediciones, planes alimentarios, seguimientos, archivos, consentimientos, cobros, gastos y reportes.

No modificar ni eliminar tablas de producción sin revisar primero los datos existentes, crear respaldo y preparar una migración explícita. La especificación detallada del modelo objetivo está en `docs/MAURO_ACOSTA_PLAN_DE_IMPLEMENTACION.md`.

## Env Requirements

```
DATABASE_URL   # App connection (via PgBouncer)
DIRECT_URL     # Migrations (direct PostgreSQL)
JWT_SECRET     # Auth signing
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
CLOUDINARY_API_KEY
CLOUDINARY_API_SECRET
NEXT_PUBLIC_APP_URL
OPENAI_API_KEY # OpenAI gpt-4o-mini for AI generators
```

Los archivos `.env` y `.env.local` nunca se deben commitear. Las credenciales proporcionadas durante la planificación quedaron expuestas y deben rotarse antes de usar el proyecto en producción, especialmente la contraseña de PostgreSQL, el secreto de Cloudinary y cualquier secreto JWT.

## Documentation

- `docs/MAURO_ACOSTA_PLAN_DE_IMPLEMENTACION.md` - plan operativo detallado por fases y archivos
- `README.md` - documentación pública de Mauro Acosta
- `docs/ARCHITECTURE.md` - arquitectura de la aplicación
- `docs/DATABASE.md` - modelo de datos nutricional
- `docs/ROLES_AND_PERMISSIONS.md` - roles y permisos
- `docs/BOOKING_FLOW.md` - flujo de reserva de turnos
- `docs/PRIVACY.md` - privacidad y datos clínicos
- `docs/DEPLOYMENT.md` - despliegue y variables de entorno

Los documentos `sistema_gestion_stock.md`, `NEW_STRUCTURE.md` y `EXPLICACION_SCHEMAS.md` son documentación histórica del sistema anterior y deben reemplazarse o archivarse cuando termine la migración.

## Quirks

- `npm run build` runs `prisma generate` first; don't run just `next build`
- Prisma adapter requires `DIRECT_URL` for migrations, separate from app `DATABASE_URL`
- No TypeScript strict mode; ESLint extends `next/core-web-vitals` + `next/typescript`
- Always run `pnpm prisma generate` after modifying schema.prisma
- **Push/merge a `main` despliega a producción (mauroacosta.com)** vía GitHub Actions (OPS-003, ver `docs/DEPLOYMENT.md`). Aplicar migraciones antes del merge; commits solo de `*.md`/`docs/**` no despliegan.

## Progreso de implementación

### Completado

- **Fase 1 — Seguridad y variables de entorno:** `.gitignore`, `lib/cloudinary.ts` (presets nutricionales), `next.config.ts` verificado, defaults de presets actualizados en actions y services.
- **Fase 2 — Rebranding:** `app/layout.tsx` (metadata Mauro Acosta), `app/page.tsx` (renderiza LandingPage), `components/hero.tsx` eliminado (era DMCE), todos los textos del sistema anterior eliminados.
- **Fase 3 — Adaptación visual:** Hero cinematográfico con imagen de fondo, header flotante con glass morphism, menú móvil con curva SVG, loading intro, smooth scroll con Lenis, `globals.css` con animaciones. Dependencias `framer-motion` y `lenis` instaladas. Imagen `tritri.png` copiada como `public/images/hero-mauro.jpg`.
- **Fase 4 — Landing completa y reserva pública:**
  - Landing: Header, Hero, Servicios, Cómo trabajo, Beneficios, Testimonios, CTA Reserva, Contacto, Footer.
  - Reserva: `/reservar` (Presencial/Online), `/reservar/datos`, `/reservar/horario`, `/reservar/confirmacion`.
  - Tipos de turno simplificados a `IN_PERSON` y `ONLINE`.
  - Smooth scroll con `lenis.scrollTo()`.
  - Datos de contacto: WhatsApp `+54 9 3816 70-9189`, ubicación `San Miguel de Tucumán, Tucumán`.
- **Fase 5:** ✅ Nuevo modelo Prisma (schema actualizado, pendiente migración DB)
- **Fase 6:** ✅ Migración de base de datos (schema → SQL → execute → verify)
- **Fase 7:** ✅ Seed, roles y permisos nutricionales
- **Fase 8:** ✅ Autenticación y autorización (lib/auth.ts extendido, proxy.ts protege /paciente/dashboard)
- **Fase 9:** ✅ Servicios y Server Actions nutricionales (18 services + 17 actions)
- **Fase 10:** ✅ Layout privado y navegación del dashboard (sidebar nutricional, mobile nav, metadata)
- **Fase 11:** ✅ Dashboard (turnos de hoy, pacientes activos, ingresos, alertas de seguimiento)
- **Fase 12:** ✅ Pacientes (CRUD, búsqueda, archivado, formulario completo)
- **Fase 13:** ✅ Historia clínica (antecedentes, alergias, medicación, objetivos)
- **Fase 14:** ✅ Turnos y agenda (lista, calendario mensual, disponibilidad horaria)
- **Fase 15:** ✅ Mediciones y evolución (IMC server-side, fotos, gráficos)
- **Fase 16:** ✅ Planes alimentarios (editor, días, comidas, PDF)
- **Fase 17:** ✅ Generadores IA (planes, recetas, listas de compras con OpenAI gpt-4o-mini)
- **Fase 18:** ✅ Recetas y listas de compras (CRUD recetas, listas de compras)
- **Fase 19:** ✅ Persistencia de estado del plan con zustand (localStorage, persist middleware)
- **Fase 20:** ✅ Archivos, fotos y consentimientos (Cloudinary) — file-upload, file-list, file-preview, consent-form, consent-history, páginas archivos y consentimientos, navegación desde detalle del paciente
- **Fase 21:** ✅ Seguimiento semanal (followup-list, followup-form, adherence-field, followup-summary, ruta por paciente, botón de navegación)
- **Fase 22:** ✅ Cobros, gastos y reportes (payment-list, payment-form, cash-summary, expense-list, expense-form, revenue-report, patients-report, appointments-report, retention-report)
- **Fase 23:** ✅ Portal del paciente (`/paciente/`) — login con redirect por rol, patient-nav (desktop sidebar + mobile bottom nav), dashboard mejorado con stats, turnos con cancelación, plan activo con días/comidas/recetas/listas de compras/tips, seguimiento semanal con check-in, archivos, patient→user link via `userId` FK
- **Fase 24:** ✅ Automatizaciones y recordatorios
- **Fase 25:** ✅ Eliminación del sistema anterior (92 archivos eliminados: 32 rutas dashboard, 34 componentes, 11 acciones, 12 servicios, 3 docs)
- **Fase 26:** ✅ Documentación final (README.md, ARCHITECTURE.md, DATABASE.md, ROLES_AND_PERMISSIONS.md, BOOKING_FLOW.md, PRIVACY.md, DEPLOYMENT.md)
- **Fase 27:** ✅ Verificación final obligatoria
- **Mejora — Gestión completa de turnos (admin):** alta manual con selección de paciente y slots (`appointment-form-dialog.tsx`), alta rápida de paciente nuevo (`components/patients/quick-patient-dialog.tsx`), detalle del turno (`app/dashboard/turnos/[id]`), reprogramación (`appointment-reschedule-dialog.tsx`), completar/ausente, cancelación con motivo, filtro por estado, calendario con alta por día, edición/activación de disponibilidad. Regla de negocio: **la primera consulta de un paciente dura 45 min** y reserva ese bloque completo; el resto usa la `slotDuration` de la disponibilidad. Lógica compartida en `lib/appointment-rules.ts`. El profesional es siempre **Mauro Acosta** (`admin@mauroacosta.com`), resuelto vía `services/professional-service.ts`; no se delega a otros actores.
- **Mejora — Reserva sin fricción y QR para gimnasios:** DNI + nombre como datos mínimos de reserva; DNI como identificador de login (`User.dni` único, `User.email` opcional, `Patient.documentNumber` único normalizado). Migración `20261006015130_add_dni_login_and_unique_document`. Reorden del flujo `/reservar` (tipo → sede → horario → datos → confirmación). Aprovisionamiento automático de cuenta + sesión al reservar (`services/patient-account-service.ts`). Entrada por QR `/ingresar?loc=<idSede>` con chat guiado (`app/ingresar/`), QR descargable por sede (`lib/qr.ts`, `components/locations/qr-dialog.tsx`), hook de padrón externo por DNI (`services/member-lookup-service.ts`, sin conectar). Email de confirmación al paciente (`notification-service.notifyPatientBooking`). Regla de **un solo turno activo por DNI** (el chat avisa y ofrece reprogramar; `createPublicBooking` exige `replaceExisting`). Inputs del chat a 16px para evitar el zoom automático de iOS; nombre y apellido en dos campos.
- **Mejora — Activación de cuenta (DNI + contraseña):** al reservar se aprovisiona la cuenta (`User.mustSetPassword=true`) sin iniciar sesión. El paciente activa en `/auth/sign-up`: DNI nuevo → nombre + contraseña sin email; DNI existente sin activar → código por email (`services/verification-service.ts`, `email_verification_codes`, Resend); cuenta activa → login. Cookie `activation_token` (JWT 24 h, `auth-service.issueActivationToken`) permite crear contraseña sin email para la cuenta recién creada. Acciones en `app/actions/activation.ts`. Migración `20261006025601_add_account_activation`.
- **Mejora — QR general, celular obligatorio y lenguaje de reserva:** un único QR general (`/ingresar`, sin `?loc`) descargable desde `/dashboard/configuracion/sedes`; el chat pregunta la sucursal y ya no ofrece modalidad (siempre presencial). Celular obligatorio en el chat y en `/reservar` (validado también en `createPublicBooking`). Se quitó la cobertura "Particular / EP" del flujo del paciente (`profile-form.tsx`, `updateMyProfile`, booking público): `billingType` queda interno (`particular` por defecto, editable por el admin). Textos cambiados de "confirmar" a "reservar" (el profesional confirma desde el dashboard) y aviso de contacto por WhatsApp en pantalla, chat y email (`notification-service.ts`).

- **Mejora — Registro directo y aviso WhatsApp de turnos:** el registro (`/auth/sign-up`) ahora permite crear la contraseña con DNI aunque ya exista una ficha o cuenta sin activar (`registerOrActivateAccount` en `app/actions/activation.ts`), sin depender del código por email. Se eliminó el flujo de código por email del registro. Además, cada evento de turno (creado/reprogramado/cancelado) envía un WhatsApp inmediato al profesional vía `sendDirectNotification` (`lib/whatsapp-sender.ts`), si tiene CallMeBot configurado.

- **Mejora — Tarifas por membresía Jockey Gym Club:** fuente única `lib/pricing.ts`: general $70k/$40k; semestral/anual $50k/$35k; VIP+ $35k/$25k (primera consulta/control). Paso nuevo `/reservar/membresia` y pasos `gym`/`membership`/`trainer` en el chat `/ingresar`, para presencial y online. El precio se calcula en el servidor en `createPublicBooking` y se guarda en `appointments` (`gymMembership`, `hasPersonalTrainer`, `pricingTier`, `quotedPrice`; migración `20261204234542_add_appointment_gym_pricing`). Se muestra en el detalle del turno, el email y el WhatsApp. Sección `#tarifas` en la landing (`components/landing/landing-pricing.tsx`). En la reserva pública, `isFirstAppointment(..., { ignoreUpcoming: true })` no cuenta el turno futuro que se reemplaza.

- **Fix — Antropometría ISAK (masa ósea):** los diámetros óseos (húmero, muñeca, fémur) se cargan y guardan **en cm** (estándar ISAK, 1 decimal); `masaOsea` (Rocha) los convierte a metros. Antes el form pedía mm y Mauro cargaba en cm → masa ósea ≈0,3 kg e índice músculo/óseo absurdo. Las 3 evaluaciones viejas cargadas en mm se corrigieron en la DB (÷10). Sin parches de conversión ni rangos en runtime: un dato mal cargado se corrige o se vuelve a cargar. También: "otros tejidos" resta la masa ósea, índice de conicidad con cortes Pitanga & Lessa (H 1,25 · M 1,18 ≤49 a / 1,22 >49 a), edad desconocida → `null` (no 0).

- **Mejora — PDF ISAK con diseño Canva:** el exportable replica el informe aprobado por Mauro en Canva (5 páginas: resumen, índices y referencias, mediciones, composición tisular y energía, metodología y observaciones; + página de evolución si hay 2+ controles). Generador puro en `lib/isak/pdf-report.ts` (deps inyectadas: fuentes, logo, rasterizado SVG), botón en `components/progress/isak-pdf.tsx`. Fuentes Inter y Montserrat (OFL) en `public/fonts/`, registradas por `lib/pdf-fonts.ts`.

- **Mejora — PDF del plan con diseño Canva + fotos IA de recetas:** `lib/plan-pdf.ts` replica el plan aprobado por Mauro ("Plan Florencia León"): portada con foto fija (`public/images/plan-cover.jpg`), "Tu plan, en simple" con donut de macros, semana de un vistazo, una página por día (colaciones en franja, grilla de comidas, etiqueta "Receta · pág. N"), lista de compras por categorías, recetas con foto (2 por página) y cierre. Titulares en Barlow Condensed (OFL, `public/fonts/`, `registerPlanPdfFonts`). Al publicar un plan creado con IA se generan recetas vinculadas a comidas (`Meal.recipeId`), sus fotos con OpenAI (`OPENAI_IMAGE_MODEL`, default `gpt-image-2`, subidas a Cloudinary) y la lista con `ShoppingListItem.category` (`app/actions/plan-assets.ts`, orquestado desde `lib/plan-assets-client.ts` en pasos cortos por el timeout de Nginx). Botón "Preparar PDF completo"/"Regenerar fotos" en detalle y edición. Ingredientes de receta con formato `Nombre | cantidad` (`lib/recipe-format.ts`). Migración `20261217170000_add_meal_recipe_and_shopping_category`. Spec: `docs/specs/PLAN_PDF_CANVA.md`.

### Pendiente

Ninguna. Todas las fases completadas.
