import { ZodError } from "zod";

export class DomainError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "DomainError";
    this.statusCode = statusCode;
  }
}

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  const isExpected = err instanceof ZodError || err instanceof DomainError;
  if (!isExpected) console.error(">>> [ERROR CAPTURADO]:", err);

  // 1. Error de validación Zod
  if (err instanceof ZodError) {
    const details = (err.issues || err.errors || []).map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));

    return res.status(400).json({
      success: false,
      message: "Fallo de validación en los datos de entrada",
      errors: details,
      timestamp: new Date().toISOString(),
    });
  }

  // Colisión de idempotencia o duplicidad nativa en MySQL
  // Archivos adjuntos fuera de límite (multer)
  if (err.name === "MulterError") {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "El archivo supera el máximo de 10 MB"
        : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE"
          ? "Se pueden adjuntar hasta 5 archivos por vez"
          : "No se pudo procesar el archivo adjunto";
    return res.status(413).json({ success: false, message, timestamp: new Date().toISOString() });
  }

  // JSON mal formado en el body
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "El cuerpo de la solicitud no es JSON válido",
      timestamp: new Date().toISOString(),
    });
  }

  if (err.code === "ER_DUP_ENTRY") {
    return res.status(409).json({
      success: false,
      message: "Registro duplicado detectado (clave única violada)",
      timestamp: new Date().toISOString(),
    });
  }

  // Error controlado de negocio / zootécnico
  if (err instanceof DomainError || err.statusCode) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message,
      ...(err.code ? { code: err.code } : {}),
      timestamp: new Date().toISOString(),
    });
  }

  // Error no previsto
  return res.status(500).json({
    success: false,
    message: "Error interno del servidor",
    timestamp: new Date().toISOString(),
  });
};
