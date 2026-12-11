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

## Decisiones de la Fase 1

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 13 | El stock de hacienda se calcula desde un libro de movimientos generado por eventos | Trazabilidad completa y base para la proyección del rodeo (Fase 6) | — |
| 14 | La hacienda caravaneada no suma al stock de los lotes | Evita contar dos veces; integrar animales individuales a un lote queda pendiente | Fase 4 (feedlot) |
| 15 | `animal_movements` (Fase 0, sin desplegar) se reemplaza por eventos `CAMBIO_POTRERO` | Una sola fuente de traslados | — |
| 16 | EV de crías al pie = 0 | Su consumo está incluido en "Vaca lactancia" (1,40 EV) | Coeficientes editables por el usuario |
| 17 | Adjuntos en disco local (`STORAGE_DIR`) | No se definió proveedor de almacenamiento | Resuelto en la Fase 2: driver S3/R2 configurable |
| 18 | El menú lateral pasa a panel desplegable en celulares | La carga diaria se hace desde el campo | — |

## Decisiones de la Fase 2

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 19 | Filas de recorrida en una tabla con columnas comunes y validación por sección | Consultable (para resúmenes y proyecciones) sin una tabla por sección | — |
| 20 | El conteo de la recorrida no modifica el stock salvo que se aplique explícitamente | La recorrida es un informe; el recuento cambia el stock y queda en la bitácora | — |
| 21 | PDF generado en el servidor (pdfkit); Imprimir abre el mismo PDF | Mismo formato en pantalla, impresión y archivo | — |
| 22 | Responsable de tarea: usuario con acceso o nombre libre | Encargados y peones suelen no tener usuario | — |
| 23 | Almacenamiento de adjuntos S3-compatible, recomendado Cloudflare R2 | Sin costo de salida de datos y con capa gratuita | — |

## Decisiones de la Fase 3

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 24 | Categorías "Vaca servida" y "Vaca vacía"; el tacto se registra como cambio de categoría | Permite calcular la preñez con lo que ya se carga en la actividad diaria | Un evento "Tacto" específico |
| 25 | Parición y destete sobre vacas entoradas (tacto) o, sin tacto, sobre vacas al inicio | Convención habitual del sector; evita indicadores vacíos | — |
| 26 | Mortandad sobre el stock promedio del período | El stock inicial puede ser 0 si la hacienda se cargó durante el período | — |
| 27 | La ganancia diaria promedio excluye pesajes fuera de los límites biológicos | Los pesajes erróneos sin anular distorsionaban el promedio | — |
| 28 | El resumen es la pantalla de inicio | Es la vista de situación del establecimiento | — |
| 29 | Páginas con gráficos y la página comercial se cargan bajo demanda | El paquete inicial bajó de 966 kB a 485 kB | — |

## Decisiones de la Fase 4

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 30 | El feedlot se sigue por lote (pesadas de lote), no por animal | Es como se maneja un corral; la hacienda caravaneada sigue con sus pesajes individuales | Pesar un corral desde la balanza animal por animal |
| 31 | Corral = potrero de tipo "Corral" | Reusa potreros, ocupación y traslados; sin una tabla aparte | — |
| 32 | La carga de mixer guarda % MS y costo del momento | Los indicadores pasados no cambian al actualizar precios | — |
| 33 | La conversión solo cuenta el período con ración registrada | Evita atribuir a la ración la ganancia hecha a pasto | Sumar el pasto estimado (cadena forrajera, Fase 6) |
| 34 | El costo por kg producido es solo alimento | Sanidad, mano de obra y estructura no están cargados por lote | Costeo completo del lote |

## Decisiones de la Fase 5

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 35 | Formas en GeoJSON dentro de columnas `JSON`, sin tipos espaciales de MySQL | Portable (MySQL 8 en Aiven, MariaDB local) y estándar para mapas y satélite | Pasar a `GEOMETRY` con índice espacial si hacen falta consultas geográficas |
| 36 | Leaflet + Geoman (libres) con imágenes de Esri y OpenStreetMap | Sin costo ni clave; dibujo y edición de vértices en español | Proveedor de teselas pago para uso comercial intenso |
| 37 | La parcela es un potrero hijo (un nivel) | Reusa traslados, ocupación e historial sin tablas nuevas | — |
| 38 | Las estadías se calculan desde la bitácora, no se guardan | Una sola fuente de verdad; anular un traslado corrige todo | Guardarlas si el cálculo se vuelve lento con años de datos |
| 39 | Consumo de 10 kg MS por EV y día para estimar días de pastoreo | Mismo criterio que la franja diaria existente | Coeficiente editable por establecimiento |
| 40 | Lotes agrícolas y potreros siguen en tablas separadas; ambos se dibujan en el mismo mapa | Unificarlos cambia agricultura sin beneficio inmediato | Unificar si aparecen rotaciones agrícola-ganaderas |

## Decisiones de la Fase 6

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 41 | Proyección por cohortes mensuales con decimales, no animal por animal | Rápida, explicable y suficiente para planificar | — |
| 42 | Curvas de crecimiento de referencia editables por copia | Dan un punto de partida sin pedir datos; cada campo las ajusta | Cargar curvas por zona (INTA) o con mediciones satelitales |
| 43 | La demanda forrajera sale del escenario principal de la proyección | Una sola fuente: cambiar el rodeo cambia la cadena forrajera | — |
| 44 | Los excedentes de forraje no se acumulan para el mes siguiente | Criterio conservador: el pasto que no se come se pierde o se reserva | Modelar diferimiento en pie |
| 45 | El historial real de la proyección incluye solo la hacienda por lotes | La hacienda con caravana no tiene historial de altas y bajas | Llevar altas y bajas de la hacienda caravaneada al libro de hacienda |

## Decisiones de la Fase 7

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 46 | El propietario da de alta a las personas con un enlace de activación; no hay registro libre | El acceso a los datos de un campo lo decide su dueño | Invitaciones por mail con aceptación |
| 47 | El mail es opcional; los enlaces se pueden compartir por WhatsApp | En el campo el canal habitual es WhatsApp y no todos tienen un SMTP | — |
| 48 | Cambiar la contraseña invalida las sesiones anteriores | Si una contraseña se filtró, cambiarla tiene que cortar el acceso | — |
| 49 | Sin conexión se cargan eventos de la bitácora; el resto de las pantallas solo se consultan | La carga del día a día (nacimientos, muertes, traslados, lluvias) es lo que pasa en el campo | Recorridas y pesadas de lote sin conexión |
| 50 | Cola local en `localStorage` en vez de IndexedDB | Los registros son chicos y la implementación es simple y robusta | IndexedDB si se suman fotos sin conexión |
| 51 | La importación KML se interpreta en el navegador | El servidor recibe GeoJSON ya validado; no hace falta otra librería en el backend | — |

## Decisiones de la Fase 8

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 52 | Cada movimiento guarda moneda original, tipo de cambio e importe en USD | Con inflación, sumar pesos de distintos meses no tiene sentido; el USD es la referencia del sector | Ver también en pesos ajustados |
| 53 | Resultado por lo percibido y pagado, más margen ganadero con diferencia de inventario | Es lo que el productor controla con su caja, y el margen sin inventario engaña en cría | Resultado por lo devengado (consumo de insumos) |
| 54 | Venta y compra de hacienda en un solo paso con su importe | Evita stock y caja descuadrados | — |
| 55 | Costo promedio ponderado al comprar insumos | Valúa el galpón y las labores con lo que realmente se pagó | — |
| 56 | La cosecha que queda en el campo entra al galpón valuada al precio del cultivo | Costo de oportunidad: es lo que se dejaría de cobrar al usarla | Valuar al costo de producción |
| 57 | La carencia de un tratamiento frena la venta hasta confirmarla, sin bloquearla | Se puede vender a otro campo (no a faena) durante la carencia | Bloqueo estricto para faena |

## Decisiones de la Fase 9

| # | Decisión | Motivo | Revisable |
| --- | --- | --- | --- |
| 58 | El super admin es un permiso de la cuenta, no un rol dentro de una organización | Gestiona la plataforma entera sin aparecer en el equipo de ningún cliente ni contar como su propietario | — |
| 59 | El super admin ve y modifica los datos de todas las organizaciones | Soporte: poder ver lo mismo que el cliente para ayudarlo o corregir una carga | Modo solo lectura para soporte |
| 60 | Suspender una organización corta el acceso sin borrar datos | Falta de pago o baja: se reactiva y todo sigue como estaba | Borrado definitivo con exportación previa |
| 61 | Toda acción del super admin queda en `platform_audit` | Trazabilidad: quién suspendió, desactivó o generó enlaces | — |
| 62 | El permiso de super admin se da solo desde la consola (`npm run platform:admin`) | Hay un único dueño de la plataforma: desde la app no se puede nombrar a otro por error | Gestión desde la app si se suma un equipo de soporte |
| 64 | Espera de 70 s por pedido, aviso «Conectando con el servidor» a los 4 s y el login despierta al servidor al abrirse | Render gratuito duerme el servidor tras ~15 min sin uso y tarda hasta un minuto en despertar | Plan pago de Render o un ping periódico |
| 63 | En las recorridas ningún dato de las secciones es obligatorio; las filas vacías no se guardan | Cada visita releva cosas distintas. Solo la fecha es obligatoria. El conteo se aplica como recuento solo en las filas con lote, categoría y cabezas | — |

## Pendientes conocidos

- Pagos parciales de una factura (hoy un movimiento pendiente se marca pagado completo).
- Maquinaria: horas, services y consumo de gasoil por equipo.
- Presupuesto anual comparado con lo real.
- Cotización del dólar automática (hoy se carga a mano).
- Importar potreros desde Shapefile (monitores de siembra); KML y KMZ ya se importan.
- Fotos y adjuntos cargados sin conexión.
- Las calculadoras de `/calculadoras` muestran 5 de los 14 módulos que expone la API.
- Estilos inline en las pantallas existentes: migrar progresivamente a las clases de `main.css`.
- La página comercial (`/promo`) no se modificó.
- Edición de un evento ya cargado (hoy se anula y se vuelve a cargar).
- Fotos adjuntas a una recorrida (hoy los adjuntos van en los eventos de la bitácora).
- Notificaciones de tareas vencidas o asignadas (email o WhatsApp).
- Corrección de una carga de mixer (hoy se anula y se vuelve a cargar).
- Capas satelitales con índices de vegetación (NDVI) sobre los potreros.
- Planes y facturación de la plataforma (hoy la suspensión es manual).
- Lectura automática de la balanza del mixer (preparado: la carga guarda kg teóricos y reales).
