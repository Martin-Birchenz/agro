/**
 * Verifica que el almacenamiento de adjuntos esté bien configurado:
 * sube un archivo de prueba, lo lee y lo borra.
 *
 *   npm run storage:check
 */
import { storage } from "../src/services/storage.service.js";

async function main() {
  console.log(`Driver: ${storage.name}`);
  const content = Buffer.from(`prueba ${new Date().toISOString()}`);
  const key = await storage.save(content, { farmId: 0, mimeType: "application/pdf" });
  console.log(`✓ Subido: ${key}`);

  const chunks = [];
  for await (const chunk of await storage.getStream(key)) chunks.push(Buffer.from(chunk));
  if (!Buffer.concat(chunks).equals(content)) throw new Error("El contenido leído no coincide");
  console.log("✓ Leído correctamente");

  await storage.remove(key);
  console.log("✓ Borrado. El almacenamiento está listo.");
}

main().catch((error) => {
  console.error("✗", error.name === "Error" ? error.message : `${error.name}: ${error.message}`);
  process.exitCode = 1;
});
