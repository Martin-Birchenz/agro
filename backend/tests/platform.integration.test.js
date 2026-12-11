/**
 * Integración: administración de la plataforma (super admin).
 *   TEST_DB_NAME=agro_test npm test
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import { setupTestDatabase, TEST_DB } from "./helpers.js";

const suite = TEST_DB ? describe : describe.skip;

let app;
let pool;
let auth;
let superToken;
let newOrgId;
let newOwnerId;
const asSuper = () => ({ Authorization: `Bearer ${superToken}` });
const login = (email, password = "Prueba1234") => request(app).post("/api/auth/login").send({ email, password });

suite("Administración de la plataforma (integración)", () => {
  beforeAll(async () => {
    ({ app, pool, auth } = await setupTestDatabase());
    const hash = await bcrypt.hash("Prueba1234", 4);
    await pool.query(
      "INSERT INTO users (id, email, password_hash, full_name, is_platform_admin) VALUES (10, 'super@agro.com', ?, 'Super Admin', 1)",
      [hash],
    );
    superToken = (await login("super@agro.com")).body.data.token;
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("solo el super admin entra a la plataforma", async () => {
    expect((await request(app).get("/api/platform/organizations").set(auth("ownerA"))).status).toBe(403);
    const r = await request(app).get("/api/platform/organizations").set(asSuper());
    expect(r.status).toBe(200);
    expect(r.body.data.map((o) => o.name)).toEqual(["Cliente A", "Cliente B"]);
    expect(r.body.data[0]).toMatchObject({ farms: 2, users: 2, surfaceHa: 800, owners: [{ email: "owner@a.com" }] });
    const o = await request(app).get("/api/platform/overview").set(asSuper());
    expect(o.body.data.organizations).toEqual({ total: 2, active: 2 });
  });

  it("ve todos los campos y administra cualquier equipo sin figurar en él", async () => {
    const me = await request(app).get("/api/auth/me").set(asSuper());
    expect(me.body.data.user.isPlatformAdmin).toBe(true);
    expect(me.body.data.farms.map((f) => f.id).sort()).toEqual([1, 2, 3]);
    expect(me.body.data.manageableClients.sort()).toEqual([1, 2]);
    expect((await request(app).get("/api/summary?farmId=1").set(asSuper())).status).not.toBe(404);
    const team = await request(app).get("/api/team?clientId=2").set(asSuper());
    expect(team.status).toBe(200);
    expect(team.body.data.users.map((u) => u.email)).toEqual(["owner@b.com"]);
    // Un propietario común sigue sin ver otras organizaciones
    expect((await request(app).get("/api/team?clientId=2").set(auth("ownerA"))).status).toBe(404);
  });

  it("da de alta una organización con su campo y su propietario, todo junto", async () => {
    const bad = await request(app).post("/api/platform/organizations").set(asSuper()).send({
      name: "La Esperanza", cuit: "30-1", owner: { email: "x@x.com", fullName: "X" },
    });
    expect(bad.status).toBe(400);
    const r = await request(app).post("/api/platform/organizations").set(asSuper()).send({
      name: "La Esperanza SRL",
      cuit: "30712345679",
      owner: { email: "Dueno@Esperanza.com", fullName: "Dueño Esperanza" },
      farm: { name: "La Esperanza", location: "Río Cuarto", totalSurfaceHa: 1200 },
    });
    expect(r.status).toBe(201);
    newOrgId = r.body.data.id;
    newOwnerId = r.body.data.owner.userId;
    expect(r.body.data.owner.created).toBe(true);
    expect(r.body.data.owner.link.url).toContain("/restablecer");
    const [[org]] = await pool.query("SELECT cuit FROM clients WHERE id = ?", [newOrgId]);
    expect(org.cuit).toBe("30-71234567-9");
    // CUIT repetido: no queda nada a medias
    const dup = await request(app).post("/api/platform/organizations").set(asSuper()).send({
      name: "Otra", cuit: "30-71234567-9", owner: { email: "otro@x.com", fullName: "Otro" },
    });
    expect(dup.status).toBe(409);
    const [[n]] = await pool.query("SELECT COUNT(*) AS n FROM users WHERE email = 'otro@x.com'");
    expect(n.n).toBe(0);
    // El propietario nuevo administra su equipo
    const t = await request(app).get(`/api/team?clientId=${newOrgId}`).set(asSuper());
    expect(t.body.data.users[0]).toMatchObject({ email: "dueno@esperanza.com", pendingActivation: true });
  });

  it("suspende una organización: sus usuarios no entran y los datos quedan", async () => {
    expect((await request(app).post("/api/platform/organizations/2/status").set(asSuper()).send({ active: false })).status).toBe(400);
    const s = await request(app).post("/api/platform/organizations/2/status").set(asSuper()).send({ active: false, reason: "Falta de pago" });
    expect(s.status).toBe(200);
    const l = await login("owner@b.com");
    expect(l.status).toBe(403);
    expect(l.body.message).toMatch(/suspendida/);
    // Una sesión ya abierta deja de ver los campos
    expect((await request(app).get("/api/summary?farmId=3").set(auth("ownerB"))).status).toBe(404);
    // El super admin sigue viéndola
    const me = await request(app).get("/api/auth/me").set(asSuper());
    expect(me.body.data.farms.find((f) => f.id === 3).client_active).toBe(false);
    await request(app).post("/api/platform/organizations/2/status").set(asSuper()).send({ active: true });
    expect((await login("owner@b.com")).status).toBe(200);
  });

  it("desactiva cuentas cuidando que ninguna organización quede sin propietario", async () => {
    const r = await request(app).post("/api/platform/users/3/status").set(asSuper()).send({ active: false });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("ONLY_OWNER");
    const forced = await request(app).post("/api/platform/users/3/status").set(asSuper()).send({ active: false, force: true });
    expect(forced.status).toBe(200);
    expect((await login("owner@b.com")).status).toBe(401);
    // La sesión abierta también se corta
    expect((await request(app).get("/api/auth/me").set(auth("ownerB"))).status).toBe(401);
    await request(app).post("/api/platform/users/3/status").set(asSuper()).send({ active: true });
    expect((await login("owner@b.com")).status).toBe(200);
    // El viewer no es propietario: se desactiva sin confirmar
    expect((await request(app).post("/api/platform/users/2/status").set(asSuper()).send({ active: false })).status).toBe(200);
    expect((await request(app).post("/api/platform/users/10/status").set(asSuper()).send({ active: false })).status).toBe(422);
  });

  it("nombra y quita super admins, sin quedarse nunca sin ninguno", async () => {
    expect((await request(app).post("/api/platform/users/10/platform-admin").set(asSuper()).send({ value: false })).status).toBe(422);
    expect((await request(app).post("/api/platform/users/1/platform-admin").set(asSuper()).send({ value: true })).status).toBe(200);
    const me = await request(app).get("/api/auth/me").set(auth("ownerA"));
    expect(me.body.data.user.isPlatformAdmin).toBe(true);
    expect((await request(app).post("/api/platform/users/1/platform-admin").set(asSuper()).send({ value: false })).status).toBe(200);
    expect((await request(app).get("/api/platform/users").set(auth("ownerA"))).status).toBe(403);
  });

  it("genera enlaces y deja todo registrado", async () => {
    const l = await request(app).post(`/api/platform/users/${newOwnerId}/reset-link`).set(asSuper());
    expect(l.status).toBe(200);
    expect(l.body.data.purpose).toBe("ACTIVACION");
    const users = await request(app).get("/api/platform/users").set(asSuper());
    const owner = users.body.data.find((u) => u.id === newOwnerId);
    expect(owner.memberships[0]).toMatchObject({ clientName: "La Esperanza SRL", role: "OWNER", farmId: null });
    const a = await request(app).get("/api/platform/audit").set(asSuper());
    const actions = a.body.data.map((x) => x.action);
    for (const act of ["ORGANIZACION_CREADA", "ORGANIZACION_SUSPENDIDA", "ORGANIZACION_REACTIVADA", "USUARIO_DESACTIVADO", "SUPERADMIN_OTORGADO", "ENLACE_GENERADO"]) {
      expect(actions).toContain(act);
    }
    expect(a.body.data.find((x) => x.action === "ORGANIZACION_SUSPENDIDA")).toMatchObject({ adminName: "Super Admin", targetName: "Cliente B", details: { reason: "Falta de pago" } });
  });

  it("edita los datos de la organización y borra los opcionales", async () => {
    const r = await request(app).patch(`/api/platform/organizations/${newOrgId}`).set(asSuper()).send({ phone: "358 4000000", cuit: "", notes: "Plan anual" });
    expect(r.status).toBe(200);
    const [[org]] = await pool.query("SELECT cuit, phone, notes FROM clients WHERE id = ?", [newOrgId]);
    expect(org).toEqual({ cuit: null, phone: "358 4000000", notes: "Plan anual" });
  });
});
