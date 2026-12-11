# Arquitectura y modelo de datos

## Capas del backend

`routes → controllers → services → repositories → MySQL`

- **routes**: URL, middlewares de autenticación y validación.
- **controllers**: validan con Zod, verifican acceso al establecimiento y responden con `sendSuccess`.
- **services**: reglas de negocio y transacciones. `zootechnics.service.js` es el motor de cálculo puro (sin base de datos).
- **repositories**: SQL. `repositories/sql.js` tiene fragmentos compartidos.
- **errores**: `DomainError(message, statusCode)` para errores de negocio. El manejador global responde `{ success: false, message, code? }`.

## Organizaciones, establecimientos y roles

```
clients (organización)
 ├─ farms (establecimientos)
 │   ├─ paddocks (potreros)  ─┐
 │   ├─ animals ──────────────┴─ weighings, animal_movements
 │   ├─ agricultural_plots → agricultural_campaigns → agricultural_labors → labor_supplies
 │   ├─ stock_items → stock_movements
 │   └─ devices
 └─ memberships ← users
```

Un usuario accede a través de **membresías**: `(usuario, cliente, establecimiento?, rol)`.
Sin establecimiento, la membresía alcanza a todos los del cliente.

| Rol | Lee | Carga datos | Administra establecimientos |
| --- | --- | --- | --- |
| `VIEWER` (solo lectura) | Sí | No | No |
| `MANAGER` (encargado) | Sí | Sí | No |
| `ADVISOR` (veterinario/asesor) | Sí | Sí | No |
| `OWNER` (propietario) | Sí | Sí | Sí |

Todo endpoint resuelve el establecimiento dueño del recurso (`access.service.js`:
`assertFarmAccess`, `assertEntityAccess`). Si el usuario no tiene acceso responde
**404** (no 403), para no revelar qué identificadores existen.

## Pesajes

Un único servicio (`weighing.service.js → recordWeighing`) atiende balanza, carga
manual y alta de animales:

1. Descarta lecturas repetidas (mismo animal, instante y peso).
2. Toma el último pesaje **válido** anterior y calcula GDPV (Módulo 06).
3. Controla plausibilidad (`assessWeighingPlausibility`):
   - peso entre 15 y 1.500 kg;
   - con menos de 7 días desde el anterior, diferencia máxima del 8 %;
   - con 7 días o más, GDPV entre −1.500 y 2.500 g/día.
4. Si no es plausible: la carga manual responde 422 `IMPLAUSIBLE_WEIGHING` y el
   usuario puede confirmar; la balanza lo guarda **anulado** con el motivo.
5. Recalcula el pesaje siguiente de la serie (si se cargó uno intermedio).

Los pesajes no se borran: se **anulan** con motivo, fecha y usuario, y dejan de
participar en promedios, alertas y GDPV.

## Trazabilidad

| Tabla | Registra |
| --- | --- |
| `animal_movements` | Cada cambio de potrero: origen, destino, fecha, usuario, nota |
| `stock_movements` | Saldo inicial, ingresos, consumos, ajustes y descuentos por labor, con el saldo resultante |
| `weighings.created_by`, `voided_*` | Quién cargó y quién anuló cada pesaje |
| `animals.needs_review` | Animales dados de alta automáticamente por una balanza |

## Lotes y bitácora de eventos (Fase 1)

```
herd_groups (lote, en un potrero)
events (todo lo que pasa, fechado, anulable) ──► herd_movements (+/- cabezas por lote y categoría)
                                            └──► event_attachments (fotos, PDF)
```

- **Stock por lote** = suma de `herd_movements` de eventos no anulados. Nunca se
  edita un saldo: se registra el hecho (nacimiento, muerte, ingreso, egreso,
  cambio de lote, destete, cambio de categoría o recuento).
- **Recuento**: guarda lo contado y genera una línea de ajuste por la
  diferencia; el evento conserva el stock previo y la diferencia.
- **Stock negativo**: ningún evento ni anulación puede dejar un lote con
  cabezas negativas en una categoría.
- **Anulación**: revierte el efecto en el stock, la ubicación (cambio de
  potrero: solo el más reciente) y el insumo descontado (tratamiento). Los
  eventos del sistema (pesajes, potreros nuevos, ubicaciones migradas) se
  corrigen desde su origen.
- **Hacienda caravaneada** (`animals`) se sigue individualmente y **no** suma
  al stock de los lotes. La carga del potrero suma ambas.
- **Categorías**: `stock_group` agrupa para los resúmenes (vacas madre,
  reposición, CUT, crías al pie, recría, engorde, toros). Las crías al pie
  tienen EV 0 porque su consumo está en el coeficiente de la vaca en lactancia.
- **Integraciones**: traslados individuales, alta de animales, pesajes
  (manuales y por balanza) y potreros nuevos generan su evento. La bitácora es
  la única fuente de los traslados (`animal_movements` se migró y eliminó).

| Tipo | Efecto en el stock |
| --- | --- |
| Nacimiento | + crías al pie |
| Muerte, Egreso/venta | − cabezas |
| Ingreso | + cabezas |
| Cambio de lote | − en origen, + en destino |
| Destete | crías al pie → categoría de recría (mismo u otro lote) |
| Cambio de categoría | categoría A → categoría B |
| Recuento | ajuste por la diferencia |
| Cambio de potrero, Tratamiento, Mixer, Lluvia, Apertura/cierre de parcela, Novedad | sin efecto en el stock |

**Adjuntos**: `storage.service.js` con driver local (`STORAGE_DIR`) o S3/R2
(`STORAGE_DRIVER=s3`). Se
descargan solo con sesión y acceso al establecimiento. Tipos admitidos: JPG,
PNG, WEBP, HEIC y PDF; 10 MB por archivo, 5 por carga.

## Recorridas y tareas (Fase 2)

- **Recorrida** (`visits`): visita a un establecimiento con fecha y hora,
  responsable, estado (borrador/finalizada) y comentarios generales. Guarda
  quién la creó y quién la modificó por última vez.
- **Filas por sección** (`visit_items`): stock de hacienda, pastoreo, feedlot,
  reservas forrajeras, próximos trabajos ganaderos y agrícolas, ventas previstas
  y novedades. Columnas comunes; qué columnas usa y exige cada sección lo define
  `schemas/visit.schema.js`. Al editar, las filas existentes conservan su id
  (y el vínculo con su tarea).
- **Aplicar conteo**: el stock contado con lote asignado se registra como
  eventos de recuento en la bitácora (una sola vez por recorrida).
- **Generar tareas**: cada próximo trabajo crea una tarea (idempotente; vacunas,
  desparasitaciones y tratamientos quedan como tareas de sanidad).
- **PDF**: `visitPdf.service.js` (pdfkit) arma un informe A4 con todas las
  secciones; el botón Imprimir abre ese mismo PDF.
- **Tareas** (`tasks`): tipo, prioridad, estado, fecha, responsable (usuario con
  acceso o nombre libre), lote y potrero. Al completarse registra quién y
  cuándo; una tarea de sanidad puede cerrarse registrando el tratamiento en la
  bitácora (`completion_event_id`).

## Resumen del establecimiento (Fase 3)

`GET /api/summary?farmId&from&to` (por defecto, los últimos 12 meses).

- **Stock actual** = lotes (libro de hacienda) + hacienda con caravana activa.
- **Variación del período** y **evolución mensual**: solo lotes, reconstruidos
  desde el libro de hacienda al cierre de cada mes. La hacienda con caravana no
  tiene historial de bajas y queda fuera de esas series.
- **Movimientos** del período (nacimientos, destetes, muertes, ingresos, ventas)
  comparados con el período anterior de igual duración.

| Indicador | Cálculo |
| --- | --- |
| Preñez al tacto | Pasajes a "Vaca preñada" ÷ (a "Vaca preñada" + a "Vaca vacía") por cambio de categoría en el período |
| Vacas preñadas hoy | Vacas preñadas ÷ vacas madre actuales |
| Parición / destete | Nacimientos o destetes ÷ vacas entoradas (diagnosticadas al tacto); sin tacto, ÷ vacas madre al inicio |
| Mortandad | Muertes ÷ stock promedio de los lotes (inicio y fin); crías: muertes de crías ÷ nacimientos |
| Reposición | Vaquillonas ÷ vacas madre |
| Toros cada 100 vientres | Toros ÷ (vacas madre + CUT) × 100 |
| Carga | EV totales ÷ superficie de potreros |
| Ganancia diaria | Promedio de GDPV de pesajes válidos con intervalo ≥ 7 días y dentro de los límites biológicos |

Los días del período se interpretan en el huso del establecimiento
(`APP_TZ_OFFSET`, por defecto `-03:00`).

**Gráficos** (Recharts, cargado bajo demanda): paleta validada para
daltonismo, una sola escala por gráfico, leyenda y vista en tabla en cada uno.

## Alimentación, recría y feedlot (Fase 4)

- **Dieta**: ingredientes del galpón (ración, grano o forraje en kg o tn) con su
  proporción tal cual; deben sumar 100 %. La materia seca y el costo por kg se
  calculan desde los insumos.
- **Carga de mixer**: dieta + kilos. Cada ingrediente guarda kg teóricos y kg
  reales; se descuentan del galpón con movimientos `MIXER` y la carga deja un
  evento en la bitácora. La carga guarda el % MS y el costo del momento, así los
  indicadores no cambian si después se actualiza un precio. El reparto a lotes no
  puede superar lo cargado (tolerancia 0,1 %). Anular una carga devuelve los
  insumos (movimiento `AJUSTE`) y anula el evento.
- **Pesada de lote**: cabezas y peso promedio, con los mismos límites biológicos
  que los pesajes individuales; un valor fuera de rango pide confirmación.
- **Reservas**: consumo diario = salidas por mixer de los últimos 14 días ÷ 14;
  autonomía = stock ÷ consumo diario.

| Indicador del lote | Cálculo |
| --- | --- |
| Ganancia diaria | (último − primer peso promedio) ÷ días entre ambas pesadas |
| Kg producidos | Ganancia por cabeza × cabezas actuales |
| Conversión | kg MS repartidos ÷ kg producidos, en la ventana entre pesadas en la que el lote ya comía ración |
| Costo por kg producido | Costo del alimento repartido en esa ventana ÷ kg producidos (solo alimento) |
| Consumo (7 días) | kg MS repartidos en los últimos 7 días ÷ (cabezas × 7), y como % del último peso |

La ventana de conversión arranca en la primera pesada hecha como mucho 7 días
antes de la primera carga repartida al lote. Si el lote se pesó estando a pasto
y recién después empezó la ración, esa ganancia no se atribuye a la ración y la
conversión queda vacía hasta la siguiente pesada.

## Mapas, potreros y pastoreo (Fase 5)

**Formas.** Potreros, parcelas, lotes agrícolas y elementos del mapa guardan su
forma como GeoJSON (WGS84, `[longitud, latitud]`) en una columna `JSON`. Es el
formato estándar de los mapas web y de los SIG, y lo aceptan los servicios
satelitales (NDVI, por ejemplo). La superficie se calcula sobre la esfera, con
el mismo método que Turf.js (`utils/geo.js`, igual en backend y frontend). Al
dibujar, la superficie calculada se propone y se puede corregir a mano.

- **Parcela**: un potrero de tipo `PARCELA` con `parent_paddock_id`. Tiene un
  solo nivel: una parcela no se divide. El estado del potrero padre incluye la
  hacienda que está en sus parcelas.
- **Elementos** (`map_features`): aguadas e instalaciones son puntos; caminos y
  alambrados, líneas; "otro" admite cualquier forma. Quitar un elemento es una
  baja lógica.
- **Baja de potrero**: `is_active = 0`. No se permite si tiene hacienda o
  parcelas activas. Tampoco se puede trasladar hacienda a un potrero dado de baja.

**Estadías.** No se guardan: se reconstruyen desde la bitácora (traslados y
ingresos con potrero de destino), para lotes y para hacienda caravaneada. Así,
anular un traslado corrige el historial solo.

- Antes del primer traslado, el lote estaba en su potrero inicial desde su
  primer evento (o desde el alta, si es anterior).
- Las cabezas y EV de cada estadía salen del libro de hacienda en ese momento.

| Dato | Cálculo |
| --- | --- |
| Ocupado | Hay una estadía abierta en el potrero o en sus parcelas |
| Días de descanso | Hoy − última salida |
| Listo para entrar | Descanso ≥ descanso objetivo del potrero |
| Carga | EV presentes ÷ superficie |
| Forraje estimado | forraje disponible × eficiencia × superficie ÷ (EV × 10 kg MS) − días ocupado |
| Uso | EV·día/ha: EV promedio de la estadía × días ÷ superficie |

**Rotaciones** (`grazing_plans`): lote, potrero, fecha de entrada y días.

- Un lote no puede tener dos rotaciones superpuestas.
- Los avisos no bloquean la planificación: descanso insuficiente al entrar,
  potrero hoy ocupado por otro lote, otro lote planificado en las mismas
  fechas, fecha de entrada ya pasada.
- «Mover ahora» registra el traslado (evento `CAMBIO_POTRERO`) y marca la
  rotación como cumplida. Si después se anula ese traslado, la rotación vuelve
  a quedar pendiente.

## Proyección del rodeo (Fase 6)

`projection.service.js` simula mes a mes, desde el stock real de hoy (lotes y
hacienda con caravana). Trabaja con cohortes: grupo de stock, sexo, edad,
cabezas, meses que faltan para parir y meses que faltan para vender. Las cabezas
se llevan con decimales y se redondean al mostrar.

**Stock inicial.** Cada categoría se convierte en una cohorte.

- Vacas preñadas: paren en la próxima temporada (servicio + 9 meses), repartidas en los meses de servicio.
- Vacas servidas: se les aplica la preñez del escenario.
- Vacas vacías: van a CUT si el escenario vende las vacías.
- Edades supuestas: vaquillonas, 15 o 27 meses; crías al pie, 3 meses; recría, 8 o 18 meses.
- El engorde actual se vende en el plazo indicado en el escenario.

**Cada mes**, en este orden:

1. Envejecimiento y mortandad. Las tasas anuales se convierten a mensuales; la de los terneros se reparte hasta el destete.
2. Pariciones: 50 % machos y 50 % hembras.
3. Destete. Los machos pasan a recría. Las hembras pasan a reposición hasta cubrir el cupo anual (vacas × % de reposición); el resto va a recría.
4. Inicio del servicio. Se recalcula el cupo de reposición. Si faltan toros para la relación indicada, se compran.
5. Fin del servicio. Entran las vacas sin preñar y las vaquillonas con la edad de servicio.
   - Preñadas = entoradas × % preñez × (1 − pérdidas).
   - Un % de las preñadas pasa a CUT y se vende al destetar su ternero.
   - Las vacías se venden en el plazo indicado (o siguen como vacas).
6. Ventas por edad (recría de machos y de hembras no retenidas) o por plazo (CUT, vacías, engorde).
7. Compras y ventas adicionales del escenario.

Los EV del rodeo proyectado usan los coeficientes de las categorías de
referencia (vaca 1,0; CUT 0,85; reposición 0,75; recría 0,65; engorde 0,8;
toro 1,3; las crías van incluidas en la vaca).

La pantalla distingue lo real de lo estimado: el historial real es la
reconstrucción mensual del Resumen (solo lotes) y la proyección arranca en «Hoy».

## Cadena forrajera (Fase 6)

| Dato | Cálculo |
| --- | --- |
| Oferta de un potrero | tasa de crecimiento del mes (kg MS/ha/día) × días × superficie × eficiencia de cosecha |
| Curva del potrero | La asignada o, si no tiene, la de referencia de su recurso forrajero. Sin recurso, el potrero no suma oferta y se avisa |
| Demanda | EV del rodeo proyectado (escenario principal u otro elegido) × 10 kg MS × días; el mes actual usa el stock de hoy |
| Reservas | Galpón hoy (alimento en kg o tn con % MS) más reservas planificadas en su mes |
| Balance | Oferta − demanda. Los déficits se cubren con las reservas mientras alcancen; los excedentes no pasan al mes siguiente |

Las parcelas y los corrales no suman oferta: la parcela es parte de su potrero
y el corral no tiene pasto.

## Usuarios y permisos (Fase 7)

- **Equipo** (`/api/team`): lo administra un propietario de toda la organización (membresía `OWNER` sin establecimiento).
  - Puede dar acceso a una persona con un rol y un alcance (todos los campos o uno), sumar otros accesos, cambiar roles y quitar accesos.
  - La organización nunca se queda sin propietario: no se puede quitar ni bajar de rol al último.
- **Alta de una persona nueva**: se crea su usuario con una contraseña aleatoria y un **enlace de activación** de un solo uso (7 días) para que elija la suya. El enlace se envía por mail si hay SMTP; si no, el propietario lo copia o lo manda por WhatsApp.
- **Recuperación**: «¿Olvidaste tu contraseña?» manda un enlace de 1 hora.
  - La respuesta es la misma exista o no el email.
  - Máximo 3 enlaces por hora y por usuario.
  - El propietario también puede generar un enlace para un miembro.
- **Enlaces**: en la base se guarda solo el hash SHA-256 del token. Generar uno nuevo invalida los anteriores.
- **Contraseñas**: mínimo 8 caracteres, con letras y números. Al cambiarla, las sesiones emitidas antes dejan de valer (`users.password_changed_at` contra el `iat` del token).

## Administración de la plataforma (Fase 9)

- **Super admin**: una cuenta con `users.is_platform_admin = 1`. Se marca desde la consola (`npm run platform:admin -- --email …`) o desde la pantalla **Plataforma** por otro super admin. Siempre queda al menos uno activo.
- **Acceso**: al cargar la sesión, el super admin recibe acceso de propietario a todas las organizaciones (incluidas las suspendidas). Ese acceso no es una membresía guardada: no figura en el equipo de ninguna organización ni cuenta como su propietario.
- **Plataforma** (`/api/platform`, solo super admin):
  - resumen: organizaciones, establecimientos, usuarios activos y sin activar;
  - organizaciones: alta con su propietario y su primer establecimiento en una sola transacción, edición, suspensión con motivo y reactivación;
  - usuarios de todas las organizaciones: activar y desactivar la cuenta, enlace de contraseña, dar o quitar el permiso de super admin;
  - registro de cambios (`platform_audit`): quién hizo qué, sobre quién y cuándo.
- **Organización suspendida** (`clients.is_active = 0`): sus membresías no cuentan, así que sus usuarios no ven sus campos y el login responde «organización suspendida». Los datos no se tocan.
- **Cuenta desactivada**: no entra y sus sesiones abiertas se cortan. Si es la única propietaria de una organización activa, se pide confirmación.
- El equipo de cada organización se sigue administrando desde **Equipo y campos**, que tiene un selector de organización cuando hay más de una.

## Importación de potreros (Fase 7)

- El navegador lee el KML o el KMZ (descomprimido con `fflate`) y toma los polígonos de cada Placemark. Los multipolígonos se conservan; los puntos y las líneas no se importan.
- Cada forma puede crear un potrero nuevo o dibujar uno existente. La app propone el existente por nombre parecido, y dibujar uno existente actualiza su superficie.
- `POST /api/paddocks/import` hace todo en una transacción: si una forma falla, no se importa ninguna.

## Carga sin conexión (Fase 7)

- **Aplicación instalable**: manifiesto y service worker (`public/sw.js`).
  - Las páginas se piden primero a la red y, sin señal, se usa la última versión.
  - Los archivos de `/assets` (con hash) se guardan al usarse.
- **Datos para los formularios**: la app guarda la última respuesta de sesión, lotes, categorías, potreros, insumos, bitácora y estado de potreros (`services/api.js`). Sin señal, usa esas copias. Al salir se borran.
- **Registros**: sin señal, el evento se guarda en el equipo (`utils/offlineQueue.js`, por usuario) con un `clientId` aleatorio.
  - Se envía al volver la señal, al abrir la app y cada 30 s.
  - El servidor guarda un solo evento por `clientId` y campo (clave única), así que un reenvío no duplica.
  - Si el servidor rechaza un registro (por ejemplo, ya no hay cabezas para dar de baja), queda marcado con el motivo para revisarlo o descartarlo.
  - Los adjuntos necesitan señal.

## Finanzas (Fase 8)

- **Movimientos** (`financial_transactions`): ingreso o egreso, categoría, actividad (ganadería, agricultura, general), contacto, comprobante. Pueden quedar pendientes con vencimiento: así se arma la cuenta corriente.
  - **Moneda**: se guardan la moneda e importe originales, el tipo de cambio usado y el importe en USD. Los totales y márgenes se calculan en USD.
  - **Tipo de cambio**: se carga por organización y día. El formulario propone el último cargado hasta esa fecha, y el que se usa queda guardado para ese día.
  - Los movimientos no se borran: se anulan, y la anulación deshace sus efectos.
- **Venta o compra de hacienda**: en una sola transacción se crea el evento de egreso o ingreso del lote y el movimiento con su importe.
  - Si el lote tiene un tratamiento con período de carencia vigente, la venta se frena hasta confirmarla.
  - El evento ligado a un importe no se anula desde la bitácora: se anula desde Finanzas, y se anulan los dos.
- **Compra de insumos**: entra al galpón (movimiento `COMPRA`). El costo del insumo pasa a ser el promedio ponderado: (stock × costo anterior + cantidad × costo de compra) ÷ stock nuevo.
- **Resultado del período**: lo percibido y pagado, por categoría, actividad y mes.
  - Margen ganadero = ventas − compras de hacienda − gastos de ganadería + diferencia de inventario.
  - La diferencia de inventario es el stock por categoría de los lotes al final menos al inicio, valuado con el valor por cabeza que carga el usuario.
  - Los gastos generales no entran en el margen de ninguna actividad.

## Agricultura (Fase 8)

- **Labores**: costo de la labor por hectárea y varios insumos. El costo del insumo queda congelado al aplicarlo (`labor_supplies.unit_cost_usd`). Una labor anulada devuelve los insumos al galpón y deja de contar.
- **Cosecha** (`campaign_harvests`): puede ser parcial.
  - Si queda en el campo (galpón o reserva forrajera), entra al stock: a un insumo existente o a uno nuevo de grano o forraje, valuado al precio del cultivo y con su % de materia seca. Así queda disponible para dietas y para la cadena forrajera.
  - El rinde real y el estado «Cosechado» se recalculan solos.
- **Precios por cultivo**: editables por campo. Si no se cargan, se usan los de referencia.
- **Margen de la campaña**:
  - costo directo = labores + insumos + gastos de Finanzas vinculados a la campaña (sin las compras de insumos, que ya cuentan al aplicarse);
  - gastos comerciales = % del ingreso;
  - proyectado = rinde esperado × precio;
  - real = ventas vinculadas + lo que quedó en el campo valuado a precio (o, sin ventas, toda la producción a precio);
  - rinde de indiferencia = costo directo por ha ÷ (precio × (1 − % comercial)).

## Fechas

Las columnas `DATE` (fecha prevista, vencimiento) se leen como texto
`AAAA-MM-DD` para que no se corran un día por la zona horaria. Las fechas con
hora se guardan en **UTC** (la conexión fija `time_zone = '+00:00'`).
El frontend convierte a hora local para mostrar y al cargar. Los filtros por
día de la bitácora envían instantes calculados en hora local (inicio del día y
fin exclusivo).

## Dispositivos (IoT)

`POST /api/weighings/batch-sync` autentica por `deviceId` + cabecera `X-Device-Key`
(clave guardada con bcrypt en `devices`). El dispositivo pertenece a un
establecimiento: los animales nuevos se crean ahí y las caravanas de otros
establecimientos se rechazan. Este esquema es la base para sumar lectores RFID y
sensores en fases posteriores.
