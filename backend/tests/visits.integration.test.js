/**
 * Integración: recorridas veterinarias y tareas.
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { setupTestDatabase, TEST_DB } from "./helpers.js";

const suite = TEST_DB ? describe : describe.skip;

let app;
let pool;
let auth;
const cat = {};
let groupId;
let visitId;

const visitBody = (overrides = {}) => ({
  farmId: 1,
  visitedAt: new Date(Date.now() - 3600_000).toISOString(),
  visitorName: "Dra. Pérez",
  generalNotes: "Rodeo en buen estado general.",
  items: [
    { section: "STOCK", categoryId: cat["Vaca preñada"], groupId, quantity: 80 },
    { section: "STOCK", categoryId: cat["Toro"], quantity: 4, notes: "Sin lote asignado" },
    { section: "PASTOREO", kind: "AVENA", paddockId: 1, surfaceHa: 40, quantity: 80 },
    { section: "FEEDLOT", label: "Corral 1", categoryId: cat["Novillito 1-2a"], quantity: 120 },
    { section: "RESERVAS", kind: "ROLLO", label: "Rollos de alfalfa", quantity: 150, unit: "unidades" },
    { section: "TRABAJO_GANADERO", kind: "VACUNACION", label: "Aftosa", groupId, plannedDate: "2027-01-15" },
    { section: "TRABAJO_AGRICOLA", kind: "SIEMBRA", label: "Sorgo granífero", plotId: 1, surfaceHa: 50, plannedDate: "2026-12-20" },
    { section: "VENTAS", categoryId: cat["Novillito 1-2a"], quantity: 60, kind: "TRIMESTRAL" },
    { section: "NOVEDADES", kind: "AGUADAS", notes: "Bebedero del potrero 2 pierde agua" },
  ],
  ...overrides,
});

suite("Recorridas y tareas (integración)", () => {
  beforeAll(async () => {
    ({ app, pool, auth } = await setupTestDatabase());
    const [rows] = await pool.query("SELECT id, name FROM animal_categories");
    for (const r of rows) cat[r.name] = r.id;
    const g = await request(app)
      .post("/api/herd/groups")
      .set(auth("ownerA"))
      .send({ farmId: 1, name: "Rodeo de cría", purpose: "CRIA", paddockId: 1 });
    groupId = g.body.data.id;
    await request(app).post("/api/events").set(auth("ownerA")).send({
      farmId: 1,
      eventType: "INGRESO",
      occurredAt: new Date(Date.now() - 86400_000).toISOString(),
      groupId,
      categoryId: cat["Vaca preñada"],
      quantity: 85,
    });
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("guarda una recorrida con todas las secciones", async () => {
    const res = await request(app).post("/api/visits").set(auth("ownerA")).send(visitBody());
    expect(res.status).toBe(201);
    visitId = res.body.data.id;
    expect(res.body.data.items).toHaveLength(9);
    expect(res.body.data.items.find((i) => i.section === "TRABAJO_AGRICOLA").planned_date).toBe("2026-12-20");
  });

  it("valida cada sección y las referencias al establecimiento", async () => {
    const invalid = await request(app)
      .post("/api/visits")
      .set(auth("ownerA"))
      .send(visitBody({ items: [{ section: "STOCK", quantity: -3 }] }));
    expect(invalid.status).toBe(400);

    const foreign = await request(app)
      .post("/api/visits")
      .set(auth("ownerA"))
      .send(visitBody({ items: [{ section: "PASTOREO", kind: "AVENA", paddockId: 3 }] }));
    expect(foreign.status).toBe(422);
  });

  it("acepta filas incompletas y descarta las vacías", async () => {
    const r = await request(app)
      .post("/api/visits")
      .set(auth("ownerA"))
      .send(
        visitBody({
          items: [
            { section: "STOCK", quantity: 12 },
            { section: "NOVEDADES", kind: "AGUADAS" },
            { section: "TRABAJO_GANADERO", label: "aftosa" },
            { section: "TRABAJO_AGRICOLA" },
            { section: "RESERVAS", kind: "", label: "", quantity: "", unit: "" },
            { section: "VENTAS", notes: "Vender la cola de invernada" },
          ],
        }),
      );
    expect(r.status).toBe(201);
    const v = await request(app).get(`/api/visits/${r.body.data.id}`).set(auth("ownerA"));
    expect(v.body.data.items.map((i) => i.section)).toEqual(["STOCK", "NOVEDADES", "TRABAJO_GANADERO", "VENTAS"]);
    // El conteo sin lote ni categoría no se puede aplicar como recuento
    const apply = await request(app).post(`/api/visits/${r.body.data.id}/apply-stock`).set(auth("ownerA"));
    expect(apply.status).toBe(422);
    const tasks = await request(app).post(`/api/visits/${r.body.data.id}/generate-tasks`).set(auth("ownerA"));
    expect(tasks.body.data.created).toBe(1);
    const list = await request(app).get(`/api/tasks?farmId=1&visitId=${r.body.data.id}`).set(auth("ownerA"));
    expect(list.body.data[0].title).toBe("aftosa");
    const pdf = await request(app).get(`/api/visits/${r.body.data.id}/pdf`).set(auth("ownerA"));
    expect(pdf.status).toBe(200);
  });

  it("edita conservando las filas existentes y borra las quitadas", async () => {
    const current = (await request(app).get(`/api/visits/${visitId}`).set(auth("ownerA"))).body.data;
    const toItem = (i) => ({
      id: i.id,
      section: i.section,
      kind: i.kind ?? undefined,
      categoryId: i.category_id ?? undefined,
      groupId: i.group_id ?? undefined,
      paddockId: i.paddock_id ?? undefined,
      plotId: i.plot_id ?? undefined,
      label: i.label ?? undefined,
      quantity: i.quantity ?? undefined,
      unit: i.unit ?? undefined,
      surfaceHa: i.surface_ha ?? undefined,
      plannedDate: i.planned_date ?? undefined,
      notes: i.notes ?? undefined,
    });
    const kept = current.items.filter((i) => i.section !== "FEEDLOT").map(toItem);
    kept.find((i) => i.section === "STOCK" && i.groupId).quantity = 82;

    const res = await request(app)
      .put(`/api/visits/${visitId}`)
      .set(auth("ownerA"))
      .send(visitBody({ items: kept, status: "FINALIZADA" }));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("FINALIZADA");
    expect(res.body.data.items).toHaveLength(8);
    const stockRow = res.body.data.items.find((i) => i.section === "STOCK" && i.group_id);
    expect(stockRow.quantity).toBe(82);
    expect(stockRow.id).toBe(current.items.find((i) => i.section === "STOCK" && i.group_id).id);
  });

  it("exporta la recorrida en PDF", async () => {
    const res = await request(app)
      .get(`/api/visits/${visitId}/pdf`)
      .set(auth("ownerA"))
      .buffer(true)
      .parse((r, cb) => {
        const chunks = [];
        r.on("data", (c) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.body.subarray(0, 5).toString()).toBe("%PDF-");
    expect(res.body.length).toBeGreaterThan(2000);
  });

  it("aplica el conteo como recuento una sola vez", async () => {
    const res = await request(app).post(`/api/visits/${visitId}/apply-stock`).set(auth("ownerA"));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ applied: 1, skippedWithoutGroup: 1 });
    expect(res.body.data.adjustments).toEqual([{ groupId, categoryId: cat["Vaca preñada"], delta: -3 }]);

    const again = await request(app).post(`/api/visits/${visitId}/apply-stock`).set(auth("ownerA"));
    expect(again.status).toBe(409);
  });

  it("genera tareas de los próximos trabajos sin duplicarlas", async () => {
    const first = await request(app).post(`/api/visits/${visitId}/generate-tasks`).set(auth("ownerA"));
    expect(first.body.data.created).toBe(2);
    const second = await request(app).post(`/api/visits/${visitId}/generate-tasks`).set(auth("ownerA"));
    expect(second.body.data.created).toBe(0);

    const tasks = await request(app).get(`/api/tasks?farmId=1&visitId=${visitId}`).set(auth("ownerA"));
    const titles = tasks.body.data.map((t) => t.title).sort();
    expect(titles).toEqual(["Siembra: Sorgo granífero", "Vacunación: Aftosa"]);
    expect(tasks.body.data.find((t) => t.title.startsWith("Vacunación")).task_type).toBe("SANIDAD");
  });

  it("gestiona estados de una tarea y registra quién la completó", async () => {
    const created = await request(app).post("/api/tasks").set(auth("ownerA")).send({
      farmId: 1,
      title: "Reparar alambrado del potrero 2",
      taskType: "INFRAESTRUCTURA",
      priority: "ALTA",
      dueDate: "2026-12-15",
      assigneeName: "Juan (encargado)",
    });
    expect(created.status).toBe(201);
    const id = created.body.data.id;

    const done = await request(app)
      .patch(`/api/tasks/${id}`)
      .set(auth("ownerA"))
      .send({ status: "COMPLETADA", completionNotes: "Se cambiaron 3 postes" });
    expect(done.body.data.completed_by_name).toBe("Owner A");
    expect(done.body.data.completed_at).toBeTruthy();

    const reopened = await request(app).patch(`/api/tasks/${id}`).set(auth("ownerA")).send({ status: "PENDIENTE" });
    expect(reopened.body.data.completed_at).toBeNull();
  });

  it("solo asigna tareas a usuarios con acceso al establecimiento", async () => {
    const members = await request(app).get("/api/admin/farms/1/members").set(auth("ownerA"));
    expect(members.body.data.map((m) => m.fullName)).toEqual(["Owner A"]);

    const res = await request(app).post("/api/tasks").set(auth("ownerA")).send({
      farmId: 1,
      title: "Tarea para alguien sin acceso",
      assigneeUserId: 2, // viewer@a solo tiene el campo 2
    });
    expect(res.status).toBe(422);
  });

  it("respeta permisos y aislamiento", async () => {
    expect((await request(app).get(`/api/visits/${visitId}`).set(auth("ownerB"))).status).toBe(404);
    expect((await request(app).get(`/api/visits/${visitId}/pdf`).set(auth("ownerB"))).status).toBe(404);
    const viewer = await request(app)
      .post("/api/visits")
      .set(auth("viewerA"))
      .send(visitBody({ farmId: 2, items: [] }));
    expect(viewer.status).toBe(403);
  });

  it("lista el historial de recorridas con su resumen", async () => {
    const res = await request(app).get("/api/visits?farmId=1").set(auth("ownerA"));
    expect(res.body.data.find((v) => v.id === visitId)).toMatchObject({ id: visitId, stock_heads: 86, novedades: 1, trabajos: 2, tareas_abiertas: 2 });
  });
});
