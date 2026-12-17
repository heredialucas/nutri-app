# PDF del plan alimentario con diseño Canva + fotos IA de recetas

## Objetivo

Que todo plan exportado (dashboard y portal del paciente) salga con el diseño aprobado por Mauro en Canva ("Plan Florencia León", 15 págs. A4), y que al crear un plan con IA se generen además las recetas vinculadas a las comidas, con foto generada por IA, y la lista de compras por categorías que el PDF incluye.

## Decisiones

- Fotos IA **sólo para recetas** (5–7 por plan). La portada usa una **foto fija** (`public/images/plan-cover.jpg`, tomada del diseño de Canva).
- Modelo de imagen de **OpenAI** con la `OPENAI_API_KEY` existente; modelo por `OPENAI_IMAGE_MODEL` (default `gpt-image-2`), 1024×1024, calidad `medium`, JPEG. Las fotos se suben a Cloudinary (`recipeImages`).
- Generación **automática al publicar/guardar un plan creado con IA**; botón **"Preparar PDF completo"** (y "Regenerar fotos") en el detalle y en la edición del plan para planes manuales o viejos. Sólo completa lo que falta.
- Cada paso es una server action corta (recetas, lista, **una foto por llamada**, 3 en paralelo desde el cliente) para no superar el `proxy_read_timeout` de 60 s de Nginx.
- El PDF se genera en el navegador con jsPDF (`lib/plan-pdf.ts`), sin dependencias de navegador en el generador (`buildPlanPdf` recibe fuentes, logo e imágenes inyectados).

## Estructura del PDF

Portada · Tu plan, en simple (objetivos, donut de macros, cómo leer tu plan) · Tu semana de un vistazo · una página por día (colaciones de 1–2 alimentos en franja, resto en grilla 2 columnas con ALIMENTO/CANT./EQUIVALENCIA y etiqueta "Receta · pág. N") · Lista de compras por categorías · Recetas (2 por página cuando entran, foto alternada) · Suplementos y consejos (si hay) · Cierre. Pie con "Mauro Acosta · Nutricionista · MP 1980" y número de página.

## Datos

Migración `20261217170000_add_meal_recipe_and_shopping_category` (aditiva, columnas nulas):
- `meals.recipeId` → `recipes.id`, `ON DELETE SET NULL`.
- `shopping_list_items.category`.

### Aplicación en producción (2026-12-17)

- Backup previo en la VPS: `/root/backups/nutri-app/nutri_app_20261217_183600.sql.gz` (gzip verificado).
- Se aplicó **sólo** el SQL escrito a mano de la migración (`prisma db execute --file …`) y se registró con `migrate resolve --applied`. No usar `pnpm migrate:create` contra producción sin revisar: el diff de Prisma incluye drift previo ajeno (drop/recreate de foreign keys y `DROP DEFAULT` en `notification_logs.id` / `whatsapp_settings.id`).
- Conteos antes/después iguales (`nutrition_plans` 25, `meals` 752, `meal_foods` 2809, `recipes` 156, `shopping_list_items` 192, `patients` 45). `migrate status`: al día. Producción (código de `main`) siguió respondiendo 200.

## Criterios verificables

1. Plan generado con IA y publicado → 5–7 recetas con foto, vinculadas a comidas, y una lista con las 6 categorías.
2. "Exportar PDF" reproduce las secciones del diseño; las etiquetas "Receta · pág. N" apuntan a la página correcta.
3. Plan manual sin recetas ni lista → PDF sin esas secciones, sin errores.
4. Días de 3 a 8 comidas, recetas sin foto y recetas viejas en texto libre se dibujan correctamente.
5. Editar y guardar un plan conserva los vínculos comida → receta.

## Seguridad

- Las acciones exigen `plans:read` / `plans:update` / `plans:create` / `recipes:create` / `recipes:update`; ningún dato del paciente se envía al modelo de imagen (sólo título e ingredientes de la receta).
- No se exponen claves al cliente; las fotos se suben desde el servidor a Cloudinary.

## Costo

Por plan: una llamada de texto para recetas, una para la lista y 5–7 imágenes `medium` 1024×1024. Para abaratar, `OPENAI_IMAGE_MODEL=gpt-image-1-mini`.

## Rollback

- Código: revertir el merge (el PDF vuelve al formato anterior).
- Base: `ALTER TABLE "meals" DROP CONSTRAINT "meals_recipeId_fkey"; ALTER TABLE "meals" DROP COLUMN "recipeId"; ALTER TABLE "shopping_list_items" DROP COLUMN "category";` y borrar la fila de la migración en `_prisma_migrations`. Las recetas y listas creadas quedan como datos normales.
