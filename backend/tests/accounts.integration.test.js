/**
 * Integración: equipo (usuarios y permisos), recuperación y cambio de
 * contraseña, importación de potreros y carga sin conexión (idempotencia).
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { setupTestDatabase, TEST_DB } from "./helpers.js";

const suite = TEST_DB ? describe : describe.skip;
const tokenOf = (url) => new URL(url).searchParams.get("token");
const M = 111319.49;
const square = (lat, lng, side) => {
  const dLat = side / M;
  const dLng = side / (M * Math.cos((lat * Math.PI) / 180));
  return { type: "Polygon", coordinates: [[[lng, lat], [lng + dLng, lat], [lng + dLng, lat + dLat], [lng, lat + dLat], [lng, lat]]] };
};

let app;
let pool;
let auth;
let newUserId;
let activationToken;

suite("Cuentas, equipo, importación y carga sin conexión (integración)", () => {
  beforeAll(async () => {
    ({ app, pool, auth } = await setupTestDatabase());
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("informa qué organizaciones administra cada usuario", async () => {
    const me = await request(app).get("/api/auth/me").set(auth("ownerA"));
    expect(me.body.data.manageableClients).toEqual([1]);
    expect(me.body.data.user.mustChangePassword).toBe(false);
    const viewer = await request(app).get("/api/auth/me").set(auth("viewerA"));
    expect(viewer.body.data.manageableClients).toEqual([]);
  });

  it("solo el propietario de la organización ve y administra el equipo", async () => {
    const res = await request(app).get("/api/team?clientId=1").set(auth("ownerA"));
    expect(res.status).toBe(200);
    expect(res.body.data.users.map((u) => u.email).sort()).toEqual(["owner@a.com", "viewer@a.com"]);
    expect((await request(app).get("/api/team?clientId=1").set(auth("viewerA"))).status).toBe(403);
    expect((await request(app).get("/api/team?clientId=1").set(auth("ownerB"))).status).toBe(404);
  });

  it("da de alta a una persona con un enlace de activación de un solo uso", async () => {
    const res = await request(app).post("/api/team/users").set(auth("ownerA")).send({
      clientId: 1, email: "Encargado@A.com", fullName: "Encargado", role: "MANAGER", farmId: 1,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toMatchObject({ created: true, mailSent: false });
    newUserId = res.body.data.userId;
    activationToken = tokenOf(res.body.data.link.url);

    const info = await request(app).get(`/api/auth/reset-password/${activationToken}`);
    expect(info.body.data).toMatchObject({ email: "encargado@a.com", purpose: "ACTIVACION" });
    // Contraseña débil
    expect((await request(app).post("/api/auth/reset-password").send({ token: activationToken, password: "corta" })).status).toBe(400);
    expect((await request(app).post("/api/auth/reset-password").send({ token: activationToken, password: "Campo2026" })).status).toBe(200);
    // El enlace ya no sirve
    expect((await request(app).post("/api/auth/reset-password").send({ token: activationToken, password: "OtraClave1" })).status).toBe(410);

    const login = await request(app).post("/api/auth/login").send({ email: "encargado@a.com", password: "Campo2026" });
    expect(login.status).toBe(200);
    expect(login.body.data.user.mustChangePassword).toBe(false);
    const farms = (await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${login.body.data.token}` })).body.data.farms;
    expect(farms.map((f) => [f.id, f.role])).toEqual([[1, "MANAGER"]]);
  });

  it("agrega accesos, cambia roles y nunca deja la organización sin propietario", async () => {
    const team = (await request(app).get("/api/team?clientId=1").set(auth("ownerA"))).body.data;
    const owner = team.users.find((u) => u.email === "owner@a.com");
    const ownerMembership = owner.memberships[0].id;

    expect((await request(app).post("/api/team/memberships").set(auth("ownerA")).send({ clientId: 1, userId: newUserId, farmId: 2, role: "VIEWER" })).status).toBe(201);
    expect((await request(app).post("/api/team/memberships").set(auth("ownerA")).send({ clientId: 1, userId: newUserId, farmId: 2, role: "MANAGER" })).status).toBe(409);
    // Un campo de otra organización no se puede asignar
    expect((await request(app).post("/api/team/memberships").set(auth("ownerA")).send({ clientId: 1, userId: newUserId, farmId: 3, role: "VIEWER" })).status).toBe(422);

    expect((await request(app).patch(`/api/team/memberships/${ownerMembership}`).set(auth("ownerA")).send({ clientId: 1, role: "MANAGER" })).status).toBe(422);
    expect((await request(app).delete(`/api/team/memberships/${ownerMembership}`).set(auth("ownerA")).send({ clientId: 1 })).status).toBe(422);
    expect((await request(app).delete(`/api/team/users/${owner.id}?clientId=1`).set(auth("ownerA"))).status).toBe(422);

    // Si alguien de otra organización intenta tocar esta membresía, no la encuentra
    expect((await request(app).patch(`/api/team/memberships/${ownerMembership}`).set(auth("ownerB")).send({ clientId: 2, role: "VIEWER" })).status).toBe(404);

    const removed = await request(app).delete(`/api/team/users/${newUserId}?clientId=1`).set(auth("ownerA"));
    expect(removed.status).toBe(200);
    const [rows] = await pool.query("SELECT COUNT(*) AS n FROM memberships WHERE user_id = ?", [newUserId]);
    expect(rows[0].n).toBe(0);
  });

  it("recupera la contraseña sin revelar si el email existe e invalida las sesiones anteriores", async () => {
    const unknown = await request(app).post("/api/auth/forgot-password").send({ email: "nadie@x.com" });
    const known = await request(app).post("/api/auth/forgot-password").send({ email: "viewer@a.com" });
    expect(unknown.status).toBe(200);
    expect(known.body.message).toBe(unknown.body.message);
    const [[r]] = await pool.query("SELECT COUNT(*) AS n FROM password_resets pr JOIN users u ON u.id = pr.user_id WHERE u.email = 'viewer@a.com'");
    expect(r.n).toBe(1);

    // El propietario genera un enlace para el miembro
    const viewerId = (await request(app).get("/api/team?clientId=1").set(auth("ownerA"))).body.data.users.find((u) => u.email === "viewer@a.com").id;
    const link = await request(app).post(`/api/team/users/${viewerId}/reset-link`).set(auth("ownerA")).send({ clientId: 1 });
    expect(link.status).toBe(200);
    await new Promise((res) => setTimeout(res, 2100)); // el token viejo tiene iat de al menos 1 s antes
    expect((await request(app).post("/api/auth/reset-password").send({ token: tokenOf(link.body.data.url), password: "NuevaClave9" })).status).toBe(200);
    expect((await request(app).get("/api/auth/me").set(auth("viewerA"))).status).toBe(401);
  });

  it("cambia la contraseña con la actual y entrega una sesión nueva", async () => {
    const bad = await request(app).post("/api/auth/change-password").set(auth("ownerB")).send({ currentPassword: "mal", newPassword: "OtraClave22" });
    expect(bad.status).toBe(422);
    await new Promise((res) => setTimeout(res, 1100));
    const ok = await request(app).post("/api/auth/change-password").set(auth("ownerB")).send({ currentPassword: "Prueba1234", newPassword: "OtraClave22" });
    expect(ok.status).toBe(200);
    expect((await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${ok.body.data.token}` })).status).toBe(200);
    expect((await request(app).post("/api/auth/login").send({ email: "owner@b.com", password: "OtraClave22" })).status).toBe(200);
  });

  it("importa formas de Google Earth: crea potreros nuevos y asigna la forma a los existentes", async () => {
    const res = await request(app).post("/api/paddocks/import").set(auth("ownerA")).send({
      farmId: 1,
      items: [
        { name: "Bajo norte", geometry: square(-32.39, -59.79, 1000) },
        { name: "P1 (de Google Earth)", geometry: square(-32.4, -59.8, 500), paddockId: 1 },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toEqual({ created: 1, updated: 1 });
    const [[p1]] = await pool.query("SELECT surface_ha, geometry IS NOT NULL AS has_geo FROM paddocks WHERE id = 1");
    expect(Number(p1.surface_ha)).toBeCloseTo(25, 0);
    const [[nuevo]] = await pool.query("SELECT surface_ha FROM paddocks WHERE name = 'Bajo norte'");
    expect(Number(nuevo.surface_ha)).toBeCloseTo(100, 0);

    // Todo o nada: un potrero ajeno anula la importación completa
    const bad = await request(app).post("/api/paddocks/import").set(auth("ownerA")).send({
      farmId: 1,
      items: [
        { name: "Otro nuevo", geometry: square(-32.3, -59.7, 300) },
        { name: "Ajeno", geometry: square(-32.3, -59.7, 300), paddockId: 3 },
      ],
    });
    expect(bad.status).toBe(422);
    expect(bad.body.message).toMatch(/Ajeno/);
    const [[none]] = await pool.query("SELECT COUNT(*) AS n FROM paddocks WHERE name = 'Otro nuevo'");
    expect(none.n).toBe(0);
  });

  it("guarda una sola vez un registro hecho sin conexión aunque se envíe dos veces", async () => {
    const body = { farmId: 1, eventType: "LLUVIA", occurredAt: new Date().toISOString(), valueNumeric: 23, clientId: "a1b2c3d4-0000-4000-8000-123456789abc" };
    const [first, second] = await Promise.all([
      request(app).post("/api/events").set(auth("ownerA")).send(body),
      request(app).post("/api/events").set(auth("ownerA")).send(body),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body.data.id).toBe(second.body.data.id);
    const [[n]] = await pool.query("SELECT COUNT(*) AS n FROM events WHERE client_id = ?", [body.clientId]);
    expect(n.n).toBe(1);
  });
});
