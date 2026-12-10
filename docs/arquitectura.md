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

## Fechas

Todas las fechas se guardan en **UTC** (la conexión fija `time_zone = '+00:00'`).
El frontend convierte a hora local para mostrar y al cargar.

## Dispositivos (IoT)

`POST /api/weighings/batch-sync` autentica por `deviceId` + cabecera `X-Device-Key`
(clave guardada con bcrypt en `devices`). El dispositivo pertenece a un
establecimiento: los animales nuevos se crean ahí y las caravanas de otros
establecimientos se rechazan. Este esquema es la base para sumar lectores RFID y
sensores en fases posteriores.
