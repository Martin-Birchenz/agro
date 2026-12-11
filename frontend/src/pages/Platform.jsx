import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Building2,
  CircleCheck,
  CirclePause,
  Clock,
  History,
  KeyRound,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  Users,
  UserX,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  getOverview,
  listOrganizations,
  createOrganization,
  updateOrganization,
  setOrganizationStatus,
  listPlatformUsers,
  setUserStatus,
  setPlatformAdmin,
  issueUserLink,
  listAudit,
} from "../services/platform.service";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";
import { StatTile } from "../components/ui/ChartParts";
import LinkBox from "../components/team/LinkBox";

const ROLE_LABEL = { OWNER: "Propietario", MANAGER: "Encargado", ADVISOR: "Veterinario / asesor", VIEWER: "Solo lectura" };
const ACTION_LABEL = {
  ORGANIZACION_CREADA: "Alta de organización",
  ORGANIZACION_EDITADA: "Datos de la organización",
  ORGANIZACION_SUSPENDIDA: "Organización suspendida",
  ORGANIZACION_REACTIVADA: "Organización reactivada",
  USUARIO_ACTIVADO: "Cuenta activada",
  USUARIO_DESACTIVADO: "Cuenta desactivada",
  SUPERADMIN_OTORGADO: "Pasó a administrador de la plataforma",
  SUPERADMIN_QUITADO: "Dejó de ser administrador de la plataforma",
  ENLACE_GENERADO: "Enlace de contraseña generado",
};
const FIELD_LABEL = { name: "nombre", cuit: "CUIT", email: "email", phone: "teléfono", notes: "notas" };
const dt = (v) => (v ? new Date(v).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" }) : "—");
const d = (v) => (v ? new Date(v).toLocaleDateString("es-AR") : "—");
const ha = (v) => `${Math.round(Number(v) || 0).toLocaleString("es-AR")} ha`;

function OrgStatus({ org }) {
  return org.isActive ? (
    <span className="badge badge-green">
      <CircleCheck size={12} aria-hidden="true" /> Activa
    </span>
  ) : (
    <span className="badge badge-red" title={org.suspensionReason ?? ""}>
      <CirclePause size={12} aria-hidden="true" /> Suspendida
    </span>
  );
}

function auditDetail(a) {
  const x = a.details;
  if (!x) return "";
  if (a.action === "ORGANIZACION_CREADA") return `Propietario: ${x.owner}${x.farm ? ` · Campo: ${x.farm}` : ""}`;
  if (a.action === "ORGANIZACION_SUSPENDIDA") return `Motivo: ${x.reason}`;
  if (a.action === "ORGANIZACION_EDITADA")
    return Object.entries(x)
      .map(([k, v]) => `${FIELD_LABEL[k] ?? k}: ${v ?? "(vacío)"}`)
      .join(" · ");
  if (a.action === "ENLACE_GENERADO") return x.purpose === "ACTIVACION" ? "De activación" : "De recuperación";
  if (x.via === "consola") return "Desde la consola del servidor";
  return x.email ?? "";
}

// --- Modales -------------------------------------------------------------------

function OrgModal({ org, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: org?.name ?? "",
    cuit: org?.cuit ?? "",
    email: org?.email ?? "",
    phone: org?.phone ?? "",
    notes: org?.notes ?? "",
    ownerName: "",
    ownerEmail: "",
    withFarm: true,
    farmName: "",
    farmLocation: "",
    farmHa: "",
  });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const base = { name: form.name.trim(), cuit: form.cuit.trim(), email: form.email.trim(), phone: form.phone.trim(), notes: form.notes.trim() };
    try {
      if (org) {
        await updateOrganization(org.id, base);
        onSaved("Organización actualizada.");
        onClose();
      } else {
        const r = await createOrganization({
          ...base,
          owner: { fullName: form.ownerName.trim(), email: form.ownerEmail.trim() },
          farm: form.withFarm
            ? { name: form.farmName.trim(), location: form.farmLocation.trim(), totalSurfaceHa: Number(form.farmHa) }
            : null,
        });
        onSaved(`${base.name} creada.`);
        setResult(r.owner);
      }
    } catch (err) {
      setError(err.errors?.[0]?.message ?? err.message);
    } finally {
      setSaving(false);
    }
  };

  if (result) {
    return (
      <Modal title="Organización creada" icon={Building2} onClose={onClose}>
        {result.link ? (
          <LinkBox link={result.link} name={form.ownerName.trim()} mailSent={result.mailSent} purpose="ACTIVACION" />
        ) : (
          <p>{form.ownerName.trim()} ya tenía cuenta: le sumamos el acceso como propietario. Entra con su contraseña de siempre.</p>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Listo
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={org ? `Editar ${org.name}` : "Nueva organización"} icon={Building2} onClose={onClose} wide={!org}>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="org-name">Razón social o nombre *</label>
            <input id="org-name" required minLength={2} maxLength={120} value={form.name} onChange={set("name")} />
          </div>
          <div className="form-field">
            <label htmlFor="org-cuit">CUIT</label>
            <input id="org-cuit" inputMode="numeric" maxLength={13} value={form.cuit} onChange={set("cuit")} placeholder="30-12345678-9" />
          </div>
          <div className="form-field">
            <label htmlFor="org-email">Email de contacto</label>
            <input id="org-email" type="email" maxLength={100} value={form.email} onChange={set("email")} />
          </div>
          <div className="form-field">
            <label htmlFor="org-phone">Teléfono</label>
            <input id="org-phone" maxLength={50} value={form.phone} onChange={set("phone")} />
          </div>
        </div>
        <div className="form-field">
          <label htmlFor="org-notes">Notas internas</label>
          <textarea id="org-notes" rows={2} maxLength={2000} value={form.notes} onChange={set("notes")} placeholder="Plan contratado, contacto comercial… (solo lo ven los administradores de la plataforma)" />
        </div>

        {!org && (
          <>
            <h3 className="form-section-title">Propietario</h3>
            <p className="field-hint" style={{ margin: "-0.25rem 0 0.6rem" }}>
              Administra el equipo y los campos de la organización. Si no tiene cuenta, se crea con un enlace para que elija su contraseña.
            </p>
            <div className="form-grid">
              <div className="form-field">
                <label htmlFor="org-owner-name">Nombre *</label>
                <input id="org-owner-name" required minLength={2} maxLength={120} value={form.ownerName} onChange={set("ownerName")} />
              </div>
              <div className="form-field">
                <label htmlFor="org-owner-email">Email *</label>
                <input id="org-owner-email" type="email" required maxLength={100} value={form.ownerEmail} onChange={set("ownerEmail")} />
              </div>
            </div>

            <label className="checkbox-row" style={{ margin: "0.75rem 0 0.5rem" }}>
              <input type="checkbox" checked={form.withFarm} onChange={set("withFarm")} /> Cargar ya el primer establecimiento
            </label>
            {form.withFarm && (
              <div className="form-grid">
                <div className="form-field">
                  <label htmlFor="org-farm-name">Establecimiento *</label>
                  <input id="org-farm-name" required minLength={2} maxLength={100} value={form.farmName} onChange={set("farmName")} />
                </div>
                <div className="form-field">
                  <label htmlFor="org-farm-loc">Ubicación</label>
                  <input id="org-farm-loc" maxLength={150} value={form.farmLocation} onChange={set("farmLocation")} placeholder="Ej.: Río Cuarto, Córdoba" />
                </div>
                <div className="form-field">
                  <label htmlFor="org-farm-ha">Superficie total (ha) *</label>
                  <input id="org-farm-ha" type="number" required min="0.1" step="0.1" value={form.farmHa} onChange={set("farmHa")} />
                </div>
              </div>
            )}
          </>
        )}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Guardando…" : org ? "Guardar" : "Crear organización"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SuspendModal({ org, onClose, onSaved }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    try {
      await setOrganizationStatus(org.id, false, reason.trim());
      onSaved(`${org.name} quedó suspendida.`);
      onClose();
    } catch (err) {
      setError(err.errors?.[0]?.message ?? err.message);
    }
  };
  return (
    <Modal title={`Suspender ${org.name}`} icon={CirclePause} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <p style={{ marginBottom: "0.75rem" }}>
          Sus {org.users} usuarios no van a poder entrar hasta que la reactives. No se borra ningún dato.
        </p>
        <div className="form-field">
          <label htmlFor="susp-reason">Motivo *</label>
          <input id="susp-reason" required minLength={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: falta de pago, baja del servicio" />
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-danger">
            Suspender
          </button>
        </div>
      </form>
    </Modal>
  );
}

// --- Pestañas ------------------------------------------------------------------

function Organizations({ orgs, onEdit, onSuspend, onReactivate }) {
  if (orgs.length === 0) return <div className="card">Todavía no hay organizaciones.</div>;
  return (
    <div className="card" style={{ padding: 0 }}>
      <div className="table-responsive">
        <table>
          <thead>
            <tr>
              <th>Organización</th>
              <th>Estado</th>
              <th>Tamaño</th>
              <th>Propietario</th>
              <th>Actividad</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {orgs.map((o) => (
              <tr key={o.id}>
                <td>
                  <strong>{o.name}</strong>
                  <div className="field-hint">
                    {o.cuit ? `CUIT ${o.cuit}` : "Sin CUIT"} · alta {d(o.createdAt)}
                  </div>
                  {o.notes && <div className="field-hint">{o.notes}</div>}
                </td>
                <td>
                  <OrgStatus org={o} />
                  {!o.isActive && (
                    <div className="field-hint">
                      {d(o.suspendedAt)} · {o.suspensionReason}
                    </div>
                  )}
                </td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {o.farms} {o.farms === 1 ? "campo" : "campos"} · {ha(o.surfaceHa)}
                  <div className="field-hint">
                    {o.users} {o.users === 1 ? "usuario" : "usuarios"}
                  </div>
                </td>
                <td>
                  {o.owners.length === 0 ? (
                    <span className="badge badge-amber">Sin propietario</span>
                  ) : (
                    o.owners.map((p) => (
                      <div key={p.id}>
                        {p.fullName}
                        <div className="field-hint">{p.email}</div>
                      </div>
                    ))
                  )}
                </td>
                <td style={{ whiteSpace: "nowrap", fontSize: "0.85rem" }}>
                  Ingreso: {dt(o.lastLoginAt)}
                  <div className="field-hint">Última carga: {dt(o.lastEventAt)}</div>
                </td>
                <td>
                  <div className="row-actions">
                    <Link className="btn btn-secondary btn-sm" to={`/equipo?org=${o.id}`}>
                      <Users size={13} /> Equipo
                    </Link>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(o)} aria-label={`Editar ${o.name}`}>
                      <Pencil size={13} />
                    </button>
                    {o.isActive ? (
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => onSuspend(o)}>
                        <CirclePause size={13} /> Suspender
                      </button>
                    ) : (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => onReactivate(o)}>
                        <CircleCheck size={13} /> Reactivar
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const USER_FILTERS = [
  ["todos", "Todos"],
  ["activos", "Activos"],
  ["pendientes", "Sin activar"],
  ["desactivados", "Desactivados"],
  ["admins", "Super admins"],
];

function PlatformUsers({ users, meId, act, onLink }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("todos");
  const shown = useMemo(() => {
    const text = q.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === "activos" && !u.isActive) return false;
      if (filter === "pendientes" && !(u.isActive && u.pendingActivation)) return false;
      if (filter === "desactivados" && u.isActive) return false;
      if (filter === "admins" && !u.isPlatformAdmin) return false;
      if (!text) return true;
      return [u.fullName, u.email, ...u.memberships.map((m) => m.clientName)].some((s) => s?.toLowerCase().includes(text));
    });
  }, [users, q, filter]);

  const deactivate = (u) => {
    if (!window.confirm(`¿Desactivar la cuenta de ${u.fullName}? No va a poder entrar a ninguna organización.`)) return;
    act(
      async () => {
        try {
          await setUserStatus(u.id, false);
        } catch (err) {
          if (err.code !== "ONLY_OWNER" || !window.confirm(`${err.message}`)) throw err;
          await setUserStatus(u.id, false, true);
        }
      },
      `Se desactivó la cuenta de ${u.fullName}.`,
    );
  };

  return (
    <>
      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center", marginBottom: "0.75rem" }}>
        <label className="search-field">
          <Search size={15} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, email u organización" aria-label="Buscar usuarios" />
        </label>
        <div className="chip-group">
          {USER_FILTERS.map(([k, l]) => (
            <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Accesos</th>
                <th>Último ingreso</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((u) => {
                const isMe = u.id === meId;
                return (
                  <tr key={u.id} style={u.isActive ? undefined : { opacity: 0.65 }}>
                    <td>
                      <strong>{u.fullName}</strong> {isMe && <span className="badge badge-green">Vos</span>}
                      <div className="field-hint">{u.email}</div>
                      <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap", marginTop: "0.25rem" }}>
                        {u.isPlatformAdmin && (
                          <span className="badge badge-blue">
                            <ShieldCheck size={12} aria-hidden="true" /> Super admin
                          </span>
                        )}
                        {!u.isActive && (
                          <span className="badge badge-red">
                            <UserX size={12} aria-hidden="true" /> Desactivado
                          </span>
                        )}
                        {u.isActive && u.pendingActivation && (
                          <span className="badge badge-amber">
                            <Clock size={12} aria-hidden="true" /> Sin activar
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      {u.memberships.length === 0 ? (
                        <span className="field-hint">Sin accesos</span>
                      ) : (
                        u.memberships.map((m) => (
                          <div key={m.id} style={{ fontSize: "0.85rem" }}>
                            <strong>{m.clientName}</strong>
                            {!m.clientActive && " (suspendida)"} · {m.farmId ? m.farmName : "todos los campos"} · {ROLE_LABEL[m.role]}
                          </div>
                        ))
                      )}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>{dt(u.lastLoginAt)}</td>
                    <td>
                      {!isMe && (
                        <div className="row-actions">
                          {u.isActive && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onLink(u)} title="Enlace para que elija una contraseña nueva">
                              <KeyRound size={13} /> Enlace
                            </button>
                          )}
                          {u.isActive && !u.isPlatformAdmin && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                window.confirm(`¿Hacer a ${u.fullName} administrador de la plataforma? Va a ver y poder modificar todas las organizaciones.`) &&
                                act(() => setPlatformAdmin(u.id, true), `${u.fullName} ahora es administrador de la plataforma.`)
                              }
                            >
                              <ShieldCheck size={13} /> Hacer admin
                            </button>
                          )}
                          {u.isPlatformAdmin && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => window.confirm(`¿Quitarle a ${u.fullName} el permiso de administrador de la plataforma?`) && act(() => setPlatformAdmin(u.id, false), `${u.fullName} ya no es administrador de la plataforma.`)}
                            >
                              <ShieldOff size={13} /> Quitar admin
                            </button>
                          )}
                          {u.isActive ? (
                            <button type="button" className="btn btn-danger btn-sm" onClick={() => deactivate(u)}>
                              <UserX size={13} /> Desactivar
                            </button>
                          ) : (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => act(() => setUserStatus(u.id, true), `Se activó la cuenta de ${u.fullName}.`)}>
                              <UserCheck size={13} /> Activar
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={4} className="field-hint">
                    Ningún usuario coincide.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function AuditLog({ rows }) {
  if (rows.length === 0) return <div className="card">Todavía no hay cambios registrados.</div>;
  return (
    <div className="card" style={{ padding: 0 }}>
      <div className="table-responsive">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Quién</th>
              <th>Qué</th>
              <th>Sobre</th>
              <th>Detalle</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td style={{ whiteSpace: "nowrap" }}>{dt(a.createdAt)}</td>
                <td>{a.adminName ?? "Consola"}</td>
                <td>{ACTION_LABEL[a.action] ?? a.action}</td>
                <td>{a.targetName ?? `#${a.targetId}`}</td>
                <td className="field-hint">{auditDetail(a)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// --- Página --------------------------------------------------------------------

const TABS = [
  ["organizaciones", "Organizaciones", Building2],
  ["usuarios", "Usuarios", Users],
  ["registro", "Registro de cambios", History],
];

export default function Platform() {
  const { user: me, refreshSession } = useAuth();
  const [tab, setTab] = useState("organizaciones");
  const [overview, setOverview] = useState(null);
  const [orgs, setOrgs] = useState(null);
  const [users, setUsers] = useState(null);
  const [audit, setAudit] = useState(null);
  const [modal, setModal] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      const [o, list, u, a] = await Promise.all([getOverview(), listOrganizations(), listPlatformUsers(), listAudit()]);
      setOverview(o);
      setOrgs(list);
      setUsers(u);
      setAudit(a);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn, ok) => {
    try {
      await fn();
      if (ok) setMessage(ok);
      setError(null);
      await load();
      refreshSession();
    } catch (err) {
      setError(err.message);
    }
  };
  const saved = (msg) => {
    setMessage(msg);
    load();
    refreshSession();
  };

  if (!me?.isPlatformAdmin) return <div className="card">Esta sección es solo para el administrador de la plataforma.</div>;
  if (!orgs) return <p style={{ color: "var(--text-muted)" }}>{error ?? "Cargando…"}</p>;

  const suspended = overview.organizations.total - overview.organizations.active;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1.25rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Plataforma</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>Todas las organizaciones y usuarios de Agro Gestión</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setModal({ type: "org" })}>
          <Plus size={16} /> Nueva organización
        </button>
      </div>

      <div className="stat-grid" style={{ marginBottom: "1rem" }}>
        <StatTile label="Organizaciones activas" value={overview.organizations.active} sub={suspended ? `${suspended} suspendida${suspended > 1 ? "s" : ""}` : "Ninguna suspendida"} />
        <StatTile label="Establecimientos" value={overview.farms.total} sub={ha(overview.farms.surfaceHa)} />
        <StatTile label="Usuarios activos" value={overview.users.active} sub={`${overview.users.loggedInLast30Days} entraron en los últimos 30 días`} />
        <StatTile label="Sin activar" value={overview.users.pendingActivation} sub="Todavía no eligieron su contraseña" />
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      {!overview.mailConfigured && (
        <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
          El envío de mails no está configurado: los enlaces de acceso se comparten desde acá (copiar o WhatsApp).
        </p>
      )}

      <div className="chip-group" style={{ marginBottom: "1rem" }}>
        {TABS.map(([k, l, Icon]) => (
          <button key={k} type="button" className="chip" aria-pressed={tab === k} onClick={() => setTab(k)}>
            <Icon size={13} aria-hidden="true" /> {l}
          </button>
        ))}
      </div>

      {tab === "organizaciones" && (
        <Organizations
          orgs={orgs}
          onEdit={(o) => setModal({ type: "org", org: o })}
          onSuspend={(o) => setModal({ type: "suspend", org: o })}
          onReactivate={(o) =>
            window.confirm(`¿Reactivar ${o.name}? Sus usuarios vuelven a poder entrar.`) && act(() => setOrganizationStatus(o.id, true), `${o.name} está activa otra vez.`)
          }
        />
      )}
      {tab === "usuarios" && (
        <PlatformUsers
          users={users}
          meId={me.id}
          act={act}
          onLink={(u) => act(async () => setModal({ type: "link", user: u, link: await issueUserLink(u.id) }))}
        />
      )}
      {tab === "registro" && <AuditLog rows={audit} />}

      {modal?.type === "org" && <OrgModal org={modal.org} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === "suspend" && <SuspendModal org={modal.org} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === "link" && (
        <Modal title={`Enlace para ${modal.user.fullName}`} icon={KeyRound} onClose={() => setModal(null)}>
          <LinkBox link={modal.link} name={modal.user.fullName} mailSent={false} purpose={modal.link.purpose} />
          <div className="form-actions">
            <button type="button" className="btn btn-primary" onClick={() => setModal(null)}>
              Listo
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
