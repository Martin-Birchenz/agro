/**
 * Registra un dispositivo de campo y muestra su clave una única vez.
 *
 *   npm run device:create -- --code BALANZA-MANGA-ESP32-01 --farm 1 \
 *     --name "Balanza manga El Ombú" [--type BALANZA]
 *
 * El firmware debe enviar la clave en la cabecera X-Device-Key.
 * Si el código ya existe, se genera una clave nueva (rotación).
 */
import { parseArgs } from "node:util";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import pool from "../src/config/db.js";

const { values } = parseArgs({
  options: {
    code: { type: "string" },
    farm: { type: "string" },
    name: { type: "string" },
    type: { type: "string", default: "BALANZA" },
  },
});

async function main() {
  if (!values.code || !values.farm) throw new Error("Faltan --code y/o --farm");

  const apiKey = crypto.randomBytes(24).toString("base64url");
  const hash = await bcrypt.hash(apiKey, 10);

  await pool.query(
    `INSERT INTO devices (farm_id, device_code, name, device_type, api_key_hash)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE api_key_hash = VALUES(api_key_hash), farm_id = VALUES(farm_id), is_active = 1`,
    [Number(values.farm), values.code, values.name || values.code, values.type, hash],
  );

  console.log(`✓ Dispositivo ${values.code} habilitado en el establecimiento ${values.farm}`);
  console.log(`  X-Device-Key: ${apiKey}`);
  console.log("  Guardala ahora: no se vuelve a mostrar.");
}

main()
  .catch((error) => {
    console.error("✗", error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
