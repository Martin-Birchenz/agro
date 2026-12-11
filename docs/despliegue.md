# Despliegue

## Fase 0 — Fundaciones

Esta versión agrega login obligatorio y cambia cómo se identifican los
establecimientos. **No es compatible con la versión anterior**: backend,
frontend y firmware de la balanza se actualizan juntos.

### Cambios que rompen compatibilidad

| Área | Antes | Ahora |
| --- | --- | --- |
| Acceso | API abierta | Todas las rutas requieren `Authorization: Bearer <token>` salvo `/api/health`, `/api/auth/login` y `/api/weighings/batch-sync` |
| Balanza ESP32 | Sincronizaba sin credenciales | Debe estar registrada y enviar `X-Device-Key` (ver modo transición) |
| Potreros | `GET /api/paddocks` devolvía todos | `GET /api/paddocks?farmId=N` (obligatorio) |
| Alta de potrero | `fieldId` (fijo en 1) | `farmId` |
| Alertas y reportes | Globales | `?farmId=N` obligatorio en `/api/alerts`, `/api/reports/summary` y `/api/reports/export/csv` |
| Alta de animal | Sin establecimiento | `farmId` obligatorio |
| Pesaje manual | Creaba el animal si no existía | Devuelve 404: el animal se registra primero |
| `GET /api/weighings/animal/:rfid` | Duplicado de `/fiche/:rfid` | Eliminado (usar `/fiche/:rfid`) |
| `GET /api/admin/farms?clientId=` | Cualquier cliente | Solo los establecimientos del usuario (el parámetro se ignora) |

### Pasos

1. **Respaldo.** Exportar la base de Aiven (`mysqldump`) y guardar el archivo.
2. **Ensayo.** Restaurar ese respaldo en una base de prueba y correr
   `DB_NAME=<base_prueba> npm run migrate` para verificar.
3. **Variables de entorno del backend** (ver `backend/.env.example`):
   - `JWT_SECRET`: obligatorio en producción, valor largo y aleatorio.
   - `NODE_ENV=production`.
   - `CORS_ORIGINS`: la URL del frontend en Vercel.
   - `ALLOW_UNAUTHENTICATED_DEVICES=true` solo si el firmware todavía no envía la clave.
4. **Migrar producción:** `npm run migrate`. Aplica:
   - `000_baseline`: no modifica nada en la base existente.
   - `001_farm_scoping`: asocia potreros y animales a `farms`. El campo
     "Establecimiento El Ombú" (`fields.id=1`, 250 ha) se une a la granja
     "El Ombú" (`farms.id=1`, 450 ha). La superficie que queda es 450 ha.
   - `002_auth`: usuarios, membresías y dispositivos.
   - `003_integrity`: pesajes anulables, historial de traslados, libro de stock.
5. **Usuarios.** Crear al menos un propietario:
   `npm run user:create -- --email ... --password ... --client 1 --role OWNER`.
6. **Balanza.** `npm run device:create -- --code BALANZA-MANGA-ESP32-01 --farm 1 --name "Balanza manga"`.
   Cargar la clave que imprime en el firmware (cabecera `X-Device-Key`).
7. **Pesajes históricos.** `npm run weighings:audit` lista los pesajes
   dudosos. Con los datos al 10/12/2026 informa 4: los #3 y #4 (lecturas
   repetidas), el #7 (0,01 kg) y el #8 (2.798 g/día). Si se confirma que son
   errores: `npm run weighings:audit -- --apply` los anula (no los borra) y
   recalcula la GDPV del resto.
8. **Frontend.** Desplegar en Vercel con `VITE_API_URL` apuntando a la API.

### Reversión

`npm run migrate -- down` revierte una migración por vez (003 → 002 → 001).
Las tablas nuevas se eliminan, por lo que se pierden los usuarios, los
movimientos y las anulaciones cargados después de migrar. Ante dudas,
restaurar el respaldo del paso 1.

## Fase 1 — Rodeo por lotes y actividad diaria

Se despliega después de la Fase 0 (o junto con ella):

1. `npm run migrate` aplica `004_herd_groups_events`: categorías ampliadas,
   lotes, bitácora, libro de hacienda y adjuntos. Los traslados ya registrados
   pasan a la bitácora y se elimina `animal_movements`.
2. Configurar el almacenamiento de fotos y archivos: Cloudflare R2
   (recomendado, ver `docs/almacenamiento-r2.md`) o `STORAGE_DIR` en un disco
   persistente.
3. Crear los lotes de cada establecimiento y cargar su hacienda inicial con un
   evento de **Recuento** por categoría (queda como punto de partida del stock).

## Fase 2 — Recorridas veterinarias y tareas

1. `npm run migrate` aplica `005_visits_tasks` (recorridas, filas por sección y
   tareas). No modifica datos existentes.
2. No requiere variables nuevas. Si los adjuntos van a R2, verificar con
   `npm run storage:check`.

## Fase 3 — Resumen del establecimiento

1. `npm run migrate` aplica `006_reproductive_categories` (agrega "Vaca servida"
   y "Vaca vacía"). No modifica datos existentes.
2. Opcional: `APP_TZ_OFFSET` si el establecimiento no está en el huso -03:00.
3. Para que los indicadores reproductivos tengan datos, registrar el tacto como
   **Cambio de categoría** de "Vaca servida" a "Vaca preñada" o "Vaca vacía".

## Fase 4 — Alimentación, recría y feedlot

1. `npm run migrate` aplica `007_feeding_feedlot`:
   - agrega las categorías de insumo "Grano" y "Forraje" y el % de materia seca;
   - agrega el tipo de potrero (Potrero / Corral), con "Potrero" por defecto;
   - crea dietas, cargas de mixer con su reparto y pesadas de lote;
   - agrega el movimiento de stock `MIXER`.
   No modifica datos existentes y tiene reversión (`007_feeding_feedlot.down.sql`).
2. Para usar las dietas, los insumos de alimento deben medirse en **kg o tn** y
   tener cargado su **% de materia seca** (Galpón e Insumos). Un insumo que se
   mide en unidades (p. ej. rollos) aparece en Reservas pero no entra en dietas.

## Fase 5 — Mapas, potreros y pastoreo

1. `npm run migrate` aplica `008_maps_grazing`. Agrega:
   - formas en GeoJSON en potreros y lotes agrícolas;
   - parcelas dentro de potreros, recurso forrajero y descanso objetivo;
   - aguadas, instalaciones y caminos;
   - rotaciones planificadas.

   No modifica datos existentes y tiene reversión.
2. **Frontend**: hay dependencias nuevas (`leaflet`, `react-leaflet`,
   `@geoman-io/leaflet-geoman-free`). Corré `npm install` antes de compilar.
3. **Mapas de fondo**: el mapa satelital usa las imágenes públicas de Esri
   (World Imagery) y el de calles usa OpenStreetMap. Las dos fuentes son
   gratuitas y exigen citar el origen, cosa que el mapa ya hace. No requieren
   clave. Para un uso comercial intenso, conviene contratar un proveedor de
   teselas (Esri, Mapbox o MapTiler) y cambiar la URL en `pages/FarmMap.jsx`.
4. Para empezar a usarlo:
   - ubicá el campo con «Ir a» (latitud y longitud) y tocá «Guardar vista»;
   - dibujá los potreros existentes desde «Sin dibujar» en el panel lateral.

## Fase 6 — Cadena forrajera y proyección del rodeo

1. `npm run migrate` aplica `009_forage_projection`. Agrega:
   - las curvas de crecimiento, con 8 curvas de referencia;
   - la curva de cada potrero;
   - las reservas planificadas;
   - los escenarios de proyección.

   No modifica datos existentes y tiene reversión.
2. Para que la cadena forrajera tenga oferta:
   - cada potrero necesita un **recurso forrajero** (Potreros → Editar datos);
   - para contar las reservas del galpón, cada alimento necesita su **% de materia seca**.
3. Las curvas de referencia son orientativas (región pampeana húmeda). Cada
   campo puede copiarlas y ajustarlas con sus mediciones.

## Fase 7 — Usuarios, contraseñas, importación KML y carga sin conexión

1. `npm run migrate` aplica `010_accounts_offline`. Agrega:
   - los enlaces de contraseña;
   - el cambio obligatorio de contraseña al activar la cuenta;
   - el identificador de carga sin conexión en los eventos.

   No modifica datos existentes y tiene reversión.
2. **Backend**: `npm install`, porque se suma `nodemailer`.
3. **Variables nuevas** en Render:
   - `APP_URL`: la URL del frontend (Vercel). Con ella se arman los enlaces.
   - Opcional: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` y `MAIL_FROM` para enviar mails. Sin SMTP, los enlaces se copian o se mandan por WhatsApp desde «Equipo y permisos».
4. **Frontend**: `npm install`, porque se suma `fflate` para leer los KMZ. La app se registra como aplicación instalable (manifiesto y service worker):
   - En el celular, «Agregar a la pantalla de inicio» la deja como una app.
   - Una vez abierta con señal, la próxima vez abre también sin señal.
5. **Vercel**: el service worker (`/sw.js`) y el manifiesto (`/manifest.webmanifest`) están en `public/` y no necesitan configuración. Si hay reglas de caché propias, `sw.js` no debe quedar en caché larga.

## Fase 8 — Administración económica y cierre de campañas

1. `npm run migrate` aplica `011_finance_agriculture`. Agrega:
   - finanzas: tipo de cambio, proveedores y clientes, movimientos;
   - precios por cultivo, valores de la hacienda y cosechas;
   - labores anulables.

   Además:
   - congela el costo de los insumos de las labores existentes al costo actual;
   - suma los cultivos forrajeros (maíz para silo, sorgo forrajero, avena, pastura).

   No borra datos y tiene reversión.
2. No hay dependencias ni variables nuevas.
3. Para empezar:
   - cargar el tipo de cambio del día (Finanzas, arriba a la derecha);
   - revisar los precios por cultivo (Lotes y campañas → Precios);
   - cargar el valor por cabeza de cada categoría (Finanzas → Resultado → Valores).

## Fase 9 — Administración de la plataforma (super admin)

1. `npm run migrate` aplica `012_platform_admin`. Agrega:
   - `users.is_platform_admin`;
   - estado de la organización (`clients.is_active`, fecha y motivo de suspensión, notas internas);
   - la tabla `platform_audit`.

   Además, el CUIT de la organización pasa a ser opcional. No borra datos y tiene reversión.
2. Marcar tu cuenta como super admin (una sola vez), con una de estas dos opciones:
   - desde la terminal: `npm run platform:admin -- --email tu@mail.com`;
   - desde Workbench: `UPDATE users SET is_platform_admin = 1 WHERE email = 'tu@mail.com';`

   Después cerrá sesión y volvé a entrar: aparece **Plataforma** en el menú de Administración.
3. `npm run platform:admin -- --list` muestra quiénes son super admin.
4. No hay dependencias ni variables nuevas.

