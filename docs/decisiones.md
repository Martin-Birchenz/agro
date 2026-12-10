# Registro de decisiones y pendientes

## Decisiones de la Fase 0

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 1 | `fields` se unifica en `farms`; "Establecimiento El Ombú" (250 ha) se asocia a "El Ombú" (450 ha) y queda 450 ha | `farms` es la entidad con cliente y la usada por agricultura y stock | Corregir `farms.total_surface_ha` si 250 ha era la correcta |
| 2 | Potreros ganaderos y lotes agrícolas siguen en tablas separadas | Unificarlos en `parcels` conviene hacerlo junto con el módulo de mapas (geometría) | Fase 5 |
| 3 | `fields` y `paddocks.field_id` se conservan sin uso | Permite revertir la migración 001 | Eliminar en una migración posterior |
| 4 | Los pesajes dudosos se anulan, nunca se borran | Trazabilidad histórica | — |
| 5 | Los pesajes históricos dudosos no se anulan automáticamente | Es una decisión sobre datos reales: se corre `weighings:audit -- --apply` después de revisarlos | — |
| 6 | El pesaje manual ya no crea animales | Antes creaba animales de categoría "Novillito" sin aviso ante un error de tipeo | — |
| 7 | La balanza sigue dando de alta caravanas desconocidas, marcadas con `needs_review` | No perder lecturas de campo | — |
| 8 | `/laboratorio` se elimina y redirige a `/calculadoras` | Repetía tres calculadoras de `/calculadoras` | — |
| 9 | Una sola hoja de estilos con la paleta "forest" | Había dos paletas; `index.css` no se cargaba | — |
| 10 | La regla de lint `react-hooks/set-state-in-effect` queda como advertencia | Todo el proyecto carga datos en `useEffect`; se resolverá con una capa de datos | Fase 1 |
| 11 | Precios de granos del margen bruto en `config/marketPrices.js` | Antes estaban dentro del controlador | Tabla editable por establecimiento |
| 12 | Gestión de usuarios por línea de comandos | Alcanza para la puesta en marcha; la pantalla de usuarios va con la Fase 1 | Fase 1 |

## Pendientes conocidos

- Pantalla de administración de usuarios y establecimientos.
- Historial de movimientos de stock visible en la interfaz (la API ya lo expone: `GET /api/admin/stock/:id/movements`).
- Recuperación de contraseña.
- Las calculadoras de `/calculadoras` muestran 5 de los 14 módulos que expone la API.
- Estilos inline en las pantallas existentes: migrar progresivamente a las clases de `main.css`.
- La página comercial (`/promo`) no se modificó.
