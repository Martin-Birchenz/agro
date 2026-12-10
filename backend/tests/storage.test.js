import { describe, it, expect, beforeEach } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { Readable } from "node:stream";
import { mockClient } from "aws-sdk-client-mock";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { createLocalDriver, createS3Driver, buildKey } from "../src/services/storage.service.js";

const readAll = async (stream) => {
  const chunks = [];
  for await (const c of stream) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
};

describe("almacenamiento de adjuntos", () => {
  it("genera claves por establecimiento sin usar el nombre original", () => {
    const key = buildKey({ farmId: 7, mimeType: "image/png" });
    expect(key).toMatch(/^farm-7\/\d{4}-\d{2}\/[0-9a-f-]{36}\.png$/);
  });

  it("driver local: guarda, lee y borra", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agro-storage-"));
    const driver = createLocalDriver(dir);
    const key = await driver.save(Buffer.from("hola"), { farmId: 1, mimeType: "application/pdf" });
    expect((await readAll(await driver.getStream(key))).toString()).toBe("hola");
    await driver.remove(key);
    await expect(driver.getStream(key)).rejects.toThrow();
  });

  it("driver local: impide salir de la carpeta", async () => {
    const driver = createLocalDriver(os.tmpdir());
    await expect(driver.getStream("../../etc/passwd")).rejects.toThrow(/inválida/);
  });

  describe("driver S3 / R2", () => {
    const s3 = mockClient(S3Client);
    beforeEach(() => s3.reset());

    it("sube con el tipo de contenido, descarga y borra en el bucket configurado", async () => {
      s3.on(PutObjectCommand).resolves({});
      s3.on(GetObjectCommand).resolves({ Body: Readable.from([Buffer.from("foto")]) });
      s3.on(DeleteObjectCommand).resolves({});

      const driver = createS3Driver({ bucket: "agro-adjuntos", client: new S3Client({ region: "auto" }) });
      const key = await driver.save(Buffer.from("foto"), { farmId: 3, mimeType: "image/jpeg" });

      const put = s3.commandCalls(PutObjectCommand)[0].args[0].input;
      expect(put).toMatchObject({ Bucket: "agro-adjuntos", Key: key, ContentType: "image/jpeg" });
      expect((await readAll(await driver.getStream(key))).toString()).toBe("foto");
      await driver.remove(key);
      expect(s3.commandCalls(DeleteObjectCommand)[0].args[0].input).toEqual({ Bucket: "agro-adjuntos", Key: key });
    });
  });
});
