/** Validación igual a la del servidor: 8 caracteres, letras y números. */
export function passwordProblem(p) {
  if (p.length < 8) return "Al menos 8 caracteres";
  if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(p) || !/\d/.test(p)) return "Usá letras y números";
  return null;
}
