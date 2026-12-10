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
