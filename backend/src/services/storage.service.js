/**
 * Almacenamiento de archivos adjuntos con drivers intercambiables.
 *
 *   STORAGE_DRIVER=local (por defecto)  carpeta en disco (STORAGE_DIR)
 *   STORAGE_DRIVER=s3                   Cloudflare R2, AWS S3, MinIO u otro
 *                                       servicio compatible con S3
 *
 * Variables del driver s3:
 *   S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY (obligatorias)
 *   S3_ENDPOINT   p. ej. https://<cuenta>.r2.cloudflarestorage.com (R2/MinIO)
 *   S3_REGION     "auto" para R2; la región del bucket en AWS
 *
 * Interfaz común: save(buffer, meta) → key · getStream(key) → Readable · remove(key)
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";

export const ALLOWED_MIME_TYPES = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "application/pdf": ".pdf",
};
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Clave única por establecimiento y mes; nunca usa el nombre original. */
export function buildKey({ farmId, mimeType }) {
  const ext = ALLOWED_MIME_TYPES[mimeType] ?? "";
  return `farm-${farmId}/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}${ext}`;
}

export function createLocalDriver(rootDir) {
  const root = path.resolve(rootDir);
  const resolveKey = (key) => {
    const full = path.resolve(root, key);
    if (!full.startsWith(root + path.sep)) throw new Error("Clave de almacenamiento inválida");
    return full;
  };
  return {
    name: "local",
    async save(buffer, meta) {
      const key = buildKey(meta);
      const full = resolveKey(key);
      await fsp.mkdir(path.dirname(full), { recursive: true });
      await fsp.writeFile(full, buffer, { flag: "wx" });
      return key;
    },
    async getStream(key) {
      const full = resolveKey(key);
      await fsp.access(full);
      return fs.createReadStream(full);
    },
    async remove(key) {
      await fsp.rm(resolveKey(key), { force: true });
    },
  };
}

export function createS3Driver({ bucket, client }) {
  return {
    name: "s3",
    async save(buffer, meta) {
      const key = buildKey(meta);
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: buffer, ContentType: meta.mimeType }),
      );
      return key;
    },
    async getStream(key) {
      const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return result.Body;
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}

function createDriverFromEnv(env = process.env) {
  const driver = (env.STORAGE_DRIVER || "local").toLowerCase();
  if (driver === "s3") {
    const missing = ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"].filter((k) => !env[k]);
    if (missing.length) {
      throw new Error(`STORAGE_DRIVER=s3 requiere ${missing.join(", ")}`);
    }
    const client = new S3Client({
      region: env.S3_REGION || "auto",
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: Boolean(env.S3_ENDPOINT),
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    });
    return createS3Driver({ bucket: env.S3_BUCKET, client });
  }
  if (driver !== "local") throw new Error(`STORAGE_DRIVER desconocido: ${driver}`);
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  return createLocalDriver(env.STORAGE_DIR || path.join(__dirname, "../../storage"));
}

export const storage = createDriverFromEnv();
