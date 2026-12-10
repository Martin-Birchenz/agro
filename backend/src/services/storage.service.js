/**
 * Almacenamiento de archivos adjuntos.
 *
 * Driver "local": guarda en disco (STORAGE_DIR, por defecto backend/storage).
 * Sirve para desarrollo y para servidores con disco persistente. En hosting
 * con disco efímero hay que implementar un driver S3-compatible con la misma
 * interfaz (save / createReadStream / remove).
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.STORAGE_DIR || path.join(__dirname, "../../storage"));

export const ALLOWED_MIME_TYPES = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "application/pdf": ".pdf",
};
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

function resolveKey(key) {
  const full = path.resolve(ROOT, key);
  if (!full.startsWith(ROOT + path.sep)) throw new Error("Clave de almacenamiento inválida");
  return full;
}

export const storage = {
  /** Guarda el contenido y devuelve la clave generada (no usa el nombre original). */
  async save(buffer, { farmId, mimeType }) {
    const ext = ALLOWED_MIME_TYPES[mimeType] ?? "";
    const key = `farm-${farmId}/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}${ext}`;
    const full = resolveKey(key);
    await fsp.mkdir(path.dirname(full), { recursive: true });
    await fsp.writeFile(full, buffer, { flag: "wx" });
    return key;
  },
  createReadStream(key) {
    return fs.createReadStream(resolveKey(key));
  },
  async remove(key) {
    await fsp.rm(resolveKey(key), { force: true });
  },
};
