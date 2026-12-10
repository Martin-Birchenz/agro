/**
 * Catálogo de tipos de evento de la bitácora.
 *
 * - label: nombre visible.
 * - stock: el evento mueve cabezas en el libro de hacienda.
 * - userCreatable: false para los que genera el sistema (pesajes, potreros nuevos).
 */
export const EVENT_TYPES = {
  NACIMIENTO: { label: "Nacimiento", stock: true, userCreatable: true },
  MUERTE: { label: "Muerte", stock: true, userCreatable: true },
  INGRESO: { label: "Ingreso de hacienda", stock: true, userCreatable: true },
  EGRESO: { label: "Egreso / venta", stock: true, userCreatable: true },
  CAMBIO_LOTE: { label: "Cambio de lote", stock: true, userCreatable: true },
  DESTETE: { label: "Destete", stock: true, userCreatable: true },
  CAMBIO_CATEGORIA: { label: "Cambio de categoría", stock: true, userCreatable: true },
  RECUENTO: { label: "Recuento", stock: true, userCreatable: true },
  CAMBIO_POTRERO: { label: "Cambio de potrero", stock: false, userCreatable: true },
  TRATAMIENTO: { label: "Tratamiento sanitario", stock: false, userCreatable: true },
  MIXER: { label: "Mixer", stock: false, userCreatable: true },
  LLUVIA: { label: "Lluvia", stock: false, userCreatable: true },
  APERTURA_PARCELA: { label: "Apertura de parcela", stock: false, userCreatable: true },
  CIERRE_PARCELA: { label: "Cierre de parcela", stock: false, userCreatable: true },
  NUEVO_POTRERO: { label: "Nuevo potrero", stock: false, userCreatable: false },
  PESAJE: { label: "Pesaje", stock: false, userCreatable: false },
  NOVEDAD: { label: "Novedad", stock: false, userCreatable: true },
};

export const EVENT_TYPE_CODES = Object.keys(EVENT_TYPES);
export const USER_EVENT_TYPES = EVENT_TYPE_CODES.filter((t) => EVENT_TYPES[t].userCreatable);

export const EGRESO_REASONS = ["VENTA", "TRASLADO", "CONSUMO", "OTRO"];
export const INGRESO_ORIGINS = ["COMPRA", "TRASLADO", "CAPITALIZACION", "OTRO"];
export const MIXER_STAGES = ["PREPARACION", "SUMINISTRO"];
export const HERD_GROUP_PURPOSES = [
  "CRIA",
  "RECRIA",
  "ENGORDE",
  "FEEDLOT",
  "REPRODUCTORES",
  "OTRO",
];
