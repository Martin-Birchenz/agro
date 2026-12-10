/**
 * Colores de datos (validados con el validador de paleta: separación para
 * daltonismo ΔE ≥ 11,8 entre series vecinas). Los tonos 2 a 5 tienen
 * contraste < 3:1 con el fondo: por eso todo gráfico tiene leyenda y vista
 * en tabla. El texto nunca usa estos colores.
 */
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"];

/** Una sola serie (magnitud) y comparación anterior → actual (mismo tono). */
export const SINGLE = "#257de0";
export const PREVIOUS = "#84b9f3";
export const CURRENT = "#1b64be";

export const GRID = "#ebe9e2";
export const AXIS_TEXT = "#5a665d";
export const SURFACE = "#ffffff";
