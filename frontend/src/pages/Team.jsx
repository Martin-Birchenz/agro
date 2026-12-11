import { useCallback, useEffect, useState } from "react";
import { Copy, Home, KeyRound, MessageCircle, Pencil, Plus, Trash2, UserPlus, Users, UserX } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getTeam, inviteUser, grantAccess, changeRole, revokeMembership, revokeUser, issueResetLink, createFarm, updateFarm } from "../services/team.service";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";

const ROLES = {
  OWNER: { label: "Propietario", hint: "Todo, incluido el equipo" },
  MANAGER: { label: "Encargado", hint: "Carga y modifica datos" },
  ADVISOR: { label: "Veterinario / asesor", hint: "Carga y modifica datos" },
  VIEWER: { label: "Solo lectura", hint: "Ve, no modifica" },
};
const dt = (v) => (v ? new Date(v).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" }) : "—");

function RoleSelect({ value, onChange, disabled, id }) {
  return (
    <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {Object.entries(ROLES).map(([k, r]) => (
        <option key={k} value={k}>
          {r.label}
        </option>
      ))}
    </select>
  );
}

function ScopeSelect({ value, onChange, farms, id }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Todos los campos</option>
      {farms.map((f) => (
        <option key={f.id} value={f.id}>
          Solo {f.name}
        </option>
      ))}
    </select>
  );
}

/** Enlace de un solo uso para compartir: copiar o mandar por WhatsApp. */
function LinkBox({ link, name, mailSent, purpose }) {
  const [copied, setCopied] = useState(false);
  const text =
    purpose === "ACTIVACION"
      ? `Hola ${name}, te di acceso a Agro Gestión. Entrá a este enlace para elegir tu contraseña: ${link.url}`
      : `Hola ${name}, entrá a este enlace para elegir una nueva contraseña de Agro Gestión: ${link.url}`;
  return (
    <div className="link-box">
      <p style={{ fontSize: "0.88rem", marginBottom: "0.5rem" }}>
        {mailSent ? "Le enviamos el enlace por mail. También podés compartirlo vos:" : "Compartile este enlace (es personal y se usa una sola vez):"}
      </p>
      <input readOnly value={link.url} onFocus={(e) => e.target.select()} aria-label="Enlace" />
      <p className="field-hint" style={{ margin: "0.35rem 0 0.6rem" }}>
        Vence el {dt(link.expiresAt)}.
      </p>
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link.url);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          <Copy size={13} /> {copied ? "Copiado" : "Copiar enlace"}
        </button>
        <a className="btn btn-secondary btn-sm" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={13} /> Enviar por WhatsApp
        </a>
      </div>
    </div>
  );
}

function InviteModal({ clientId, farms, onClose, onSaved }) {
  const [form, setForm] = useState({ email: "", fullName: "", role: "MANAGER", farmId: "" });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setForm({ ...form, [k]: v });
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const r = await inviteUser(clientId, { email: form.email.trim(), fullName: form.fullName.trim(), role: form.role, farmId: form.farmId ? Number(form.farmId) : null });
      setResult(r);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal title="Dar acceso a una persona" icon={UserPlus} onClose={onClose}>
      {result ? (
        <>
          <Notice type="success">{result.created ? `Listo: ${form.fullName} ya tiene usuario.` : `${form.fullName} ya tenía usuario: le sumamos el acceso.`}</Notice>
          {result.link && <LinkBox link={result.link} name={form.fullName} mailSent={result.mailSent} purpose="ACTIVACION" />}
          <div className="form-actions">
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Listo
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          <Notice type="error">{error}</Notice>
          <div className="form-field">
            <label htmlFor="inv-name">Nombre *</label>
            <input id="inv-name" required minLength={2} maxLength={120} value={form.fullName} onChange={(e) => set("fullName")(e.target.value)} />
          </div>
          <div className="form-field">
            <label htmlFor="inv-email">Email *</label>
            <input id="inv-email" type="email" required value={form.email} onChange={(e) => set("email")(e.target.value)} />
          </div>
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="inv-role">Rol *</label>
              <RoleSelect id="inv-role" value={form.role} onChange={set("role")} />
              <span className="field-hint">{ROLES[form.role].hint}</span>
            </div>
            <div className="form-field">
              <label htmlFor="inv-scope">Alcance *</label>
              <ScopeSelect id="inv-scope" value={form.farmId} onChange={set("farmId")} farms={farms} />
            </div>
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Guardando…" : "Dar acceso"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function AddAccessModal({ clientId, user, farms, onClose, onSaved }) {
  const [role, setRole] = useState("VIEWER");
  const [farmId, setFarmId] = useState(farms.find((f) => !user.memberships.some((m) => m.farmId === f.id))?.id ?? "");
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    try {
      await grantAccess(clientId, { userId: user.id, role, farmId: farmId ? Number(farmId) : null });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title={`Otro acceso para ${user.fullName}`} icon={Plus} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="add-scope">Alcance</label>
            <ScopeSelect id="add-scope" value={farmId} onChange={setFarmId} farms={farms} />
          </div>
          <div className="form-field">
            <label htmlFor="add-role">Rol</label>
            <RoleSelect id="add-role" value={role} onChange={setRole} />
          </div>
        </div>
        <p className="field-hint">Si tiene varios accesos a un mismo campo, vale el rol más alto.</p>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Agregar
          </button>
        </div>
      </form>
    </Modal>
  );
}

function FarmModal({ clientId, farm, onClose, onSaved }) {
  const [form, setForm] = useState({ name: farm?.name ?? "", location: farm?.location ?? "", totalSurfaceHa: farm ? String(farm.total_surface_ha) : "" });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    const payload = { name: form.name.trim(), location: form.location.trim() || (farm ? null : undefined), totalSurfaceHa: Number(form.totalSurfaceHa) || 0 };
    try {
      if (farm) await updateFarm(farm.id, payload);
      else await createFarm(clientId, payload);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title={farm ? "Editar establecimiento" : "Nuevo establecimiento"} icon={Home} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-field">
          <label htmlFor="fm-name">Nombre *</label>
          <input id="fm-name" required minLength={2} maxLength={120} value={form.name} onChange={set("name")} />
        </div>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="fm-loc">Ubicación</label>
            <input id="fm-loc" maxLength={150} value={form.location} onChange={set("location")} placeholder="Ej.: Nogoyá, Entre Ríos" />
          </div>
          <div className="form-field">
            <label htmlFor="fm-ha">Superficie total (ha)</label>
            <input id="fm-ha" type="number" min="0" step="0.1" value={form.totalSurfaceHa} onChange={set("totalSurfaceHa")} />
          </div>
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function Team() {
  const { user: me, manageableClients, refreshSession } = useAuth();
  const clientId = manageableClients[0];
  const [data, setData] = useState(null);
  const [modal, setModal] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    if (!clientId) return;
    try {
      setData(await getTeam(clientId));
    } catch (err) {
      setError(err.message);
    }
  }, [clientId]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn, ok) => {
    try {
      await fn();
      if (ok) setMessage(ok);
      setError(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!clientId) return <div className="card">Solo el propietario de la organización administra el equipo.</div>;
  if (!data) return <p style={{ color: "var(--text-muted)" }}>{error ?? "Cargando…"}</p>;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1.25rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Equipo y establecimientos</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>Quién entra a los campos de {data.client.name} y qué puede hacer</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setModal({ type: "invite" })}>
          <UserPlus size={16} /> Dar acceso
        </button>
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      {!data.mailConfigured && (
        <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
          El envío de mails no está configurado: los enlaces de acceso y de contraseña se comparten desde acá (copiar o WhatsApp).
        </p>
      )}

      <div className="team-list">
        {data.users.map((u) => {
          const isMe = u.id === me.id;
          return (
            <section key={u.id} className="card team-card">
              <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
                <div>
                  <div style={{ fontWeight: 700 }}>
                    {u.fullName} {isMe && <span className="badge badge-green">Vos</span>}{" "}
                    {u.pendingActivation && <span className="badge badge-amber">Falta que elija su contraseña</span>}
                  </div>
                  <div className="field-hint">
                    {u.email} · último ingreso: {dt(u.lastLoginAt)}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "flex-start" }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ type: "add", user: u })}>
                    <Plus size={13} /> Otro acceso
                  </button>
                  {!isMe && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => act(async () => setModal({ type: "link", user: u, link: await issueResetLink(clientId, u.id) }))}
                      title="Genera un enlace para que elija una contraseña nueva"
                    >
                      <KeyRound size={13} /> {u.pendingActivation ? "Nuevo enlace de acceso" : "Enlace de contraseña"}
                    </button>
                  )}
                  {!isMe && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => window.confirm(`¿Quitar todos los accesos de ${u.fullName}?`) && act(() => revokeUser(clientId, u.id), `${u.fullName} ya no tiene acceso.`)}
                    >
                      <UserX size={13} /> Quitar acceso
                    </button>
                  )}
                </div>
              </div>
              <div className="table-responsive" style={{ marginTop: "0.75rem" }}>
                <table>
                  <thead>
                    <tr>
                      <th>Alcance</th>
                      <th>Rol</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {u.memberships.map((m) => (
                      <tr key={m.id}>
                        <td>{m.farmId ? m.farmName : "Todos los campos"}</td>
                        <td>
                          <RoleSelect
                            value={m.role}
                            id={`role-${m.id}`}
                            onChange={(role) => act(() => changeRole(clientId, m.id, role), "Rol actualizado.")}
                          />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          {u.memberships.length > 1 && (
                            <button
                              type="button"
                              className="icon-button"
                              aria-label="Quitar este acceso"
                              onClick={() => window.confirm("¿Quitar este acceso?") && act(() => revokeMembership(clientId, m.id), "Acceso quitado.")}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>

      <section className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
          <h3 style={{ fontSize: "1rem", fontWeight: 700 }}>
            <Home size={15} style={{ verticalAlign: "-2px" }} /> Establecimientos
          </h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ type: "farm" })}>
            <Plus size={13} /> Nuevo establecimiento
          </button>
        </div>
        <ul className="plain-list">
          {data.farms.map((f) => (
            <li key={f.id}>
              <span>
                <strong>{f.name}</strong>
                <span className="field-hint">
                  {" "}
                  · {f.location || "sin ubicación"} · {Number(f.total_surface_ha).toLocaleString("es-AR")} ha
                </span>
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ type: "farm", farm: f })} aria-label={`Editar ${f.name}`}>
                <Pencil size={13} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.5rem" }}>
          <Users size={15} style={{ verticalAlign: "-2px" }} /> Qué puede hacer cada rol
        </h3>
        <ul className="plain-list">
          {Object.entries(ROLES).map(([k, r]) => (
            <li key={k} style={{ justifyContent: "flex-start", gap: "0.75rem" }}>
              <strong style={{ minWidth: 170 }}>{r.label}</strong>
              <span className="field-hint">{r.hint}</span>
            </li>
          ))}
        </ul>
      </section>

      {modal?.type === "farm" && (
        <FarmModal
          clientId={clientId}
          farm={modal.farm}
          onClose={() => setModal(null)}
          onSaved={() => {
            setMessage(modal.farm ? "Establecimiento actualizado." : "Establecimiento creado: ya aparece en el selector de arriba.");
            load();
            refreshSession();
          }}
        />
      )}
      {modal?.type === "invite" && <InviteModal clientId={clientId} farms={data.farms} onClose={() => setModal(null)} onSaved={load} />}
      {modal?.type === "add" && <AddAccessModal clientId={clientId} user={modal.user} farms={data.farms} onClose={() => setModal(null)} onSaved={load} />}
      {modal?.type === "link" && (
        <Modal title={`Enlace para ${modal.user.fullName}`} icon={KeyRound} onClose={() => setModal(null)}>
          <LinkBox link={modal.link} name={modal.user.fullName} purpose={modal.user.pendingActivation ? "ACTIVACION" : "RECUPERACION"} />
          <p className="field-hint" style={{ marginTop: "0.75rem" }}>
            Los enlaces anteriores de esta persona dejaron de valer.
          </p>
        </Modal>
      )}
    </div>
  );
}
