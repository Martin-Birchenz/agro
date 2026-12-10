import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ListChecks, Pencil, Play, Plus, RotateCcw, User } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import { useAuth } from "../context/AuthContext";
import { listTasks, createTask, updateTask, getFarmMembers } from "../services/task.service";
import { getGroups } from "../services/herd.service";
import { getPaddocksList } from "../services/paddock.service";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";
import EventFormModal from "../components/events/EventFormModal";
import {
  TASK_TYPE_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_PRIORITY_BADGE,
  TASK_STATUS_LABELS,
} from "../constants/visits";
import { localDateValue } from "../utils/format";

const VIEWS = {
  abiertas: { label: "Abiertas", status: "PENDIENTE,EN_CURSO" },
  completadas: { label: "Completadas", status: "COMPLETADA" },
  canceladas: { label: "Canceladas", status: "CANCELADA" },
};

const EMPTY_TASK = {
  title: "",
  description: "",
  taskType: "GANADERA",
  priority: "MEDIA",
  status: "PENDIENTE",
  dueDate: "",
  assignee: "",
  groupId: "",
  paddockId: "",
};

const fmtDue = (d) => {
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
};

export default function Tasks() {
  const { activeFarm, canWrite } = useFarm();
  const { user } = useAuth();
  const farmId = activeFarm?.id;
  // Fecha de hoy (local), fija durante la vida de la pantalla
  const [today] = useState(() => localDateValue());

  const [view, setView] = useState("abiertas");
  const [onlyMine, setOnlyMine] = useState(false);
  const [tasks, setTasks] = useState([]);
  const [refs, setRefs] = useState({ members: [], groups: [], paddocks: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [editing, setEditing] = useState(null); // tarea o {} para nueva
  const [form, setForm] = useState(EMPTY_TASK);
  const [formError, setFormError] = useState(null);
  const [completing, setCompleting] = useState(null);
  const [completionNotes, setCompletionNotes] = useState("");
  const [eventFor, setEventFor] = useState(null);

  const load = useCallback(async () => {
    if (!farmId) return;
    try {
      setLoading(true);
      setError(null);
      setTasks(
        (await listTasks({ farmId, status: VIEWS[view].status, ...(onlyMine ? { assignee: "me" } : {}) })) || [],
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [farmId, view, onlyMine]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!farmId) return;
    Promise.all([getFarmMembers(farmId), getGroups(farmId), getPaddocksList(farmId)])
      .then(([members, groups, paddocks]) => setRefs({ members, groups, paddocks }))
      .catch(() => {});
  }, [farmId]);

  const isOverdue = (t) => t.due_date && t.due_date < today && ["PENDIENTE", "EN_CURSO"].includes(t.status);
  const stats = useMemo(() => {
    const ahead = new Date(`${today}T12:00:00`);
    ahead.setDate(ahead.getDate() + 7);
    const weekAhead = localDateValue(ahead);
    return {
      overdue: tasks.filter(isOverdue).length,
      thisWeek: tasks.filter((t) => t.due_date && t.due_date >= today && t.due_date <= weekAhead).length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, today]);

  const columns =
    view === "abiertas"
      ? [
          ["EN_CURSO", tasks.filter((t) => t.status === "EN_CURSO")],
          ["PENDIENTE", tasks.filter((t) => t.status === "PENDIENTE")],
        ]
      : [[view === "completadas" ? "COMPLETADA" : "CANCELADA", tasks]];

  const openForm = (task = null) => {
    setFormError(null);
    setEditing(task ?? {});
    setForm(
      task
        ? {
            title: task.title,
            description: task.description ?? "",
            taskType: task.task_type,
            priority: task.priority,
            status: task.status,
            dueDate: task.due_date ?? "",
            assignee: task.assignee_user_id ? `u:${task.assignee_user_id}` : task.assignee_name ? `n:${task.assignee_name}` : "",
            groupId: task.group_id ? String(task.group_id) : "",
            paddockId: task.paddock_id ? String(task.paddock_id) : "",
          }
        : EMPTY_TASK,
    );
  };

  const [freeAssignee, setFreeAssignee] = useState("");

  const saveForm = async (e) => {
    e.preventDefault();
    setFormError(null);
    const assigneeValue = form.assignee === "__otro" ? `n:${freeAssignee.trim()}` : form.assignee;
    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      taskType: form.taskType,
      priority: form.priority,
      status: form.status,
      dueDate: form.dueDate || null,
      assigneeUserId: assigneeValue.startsWith("u:") ? Number(assigneeValue.slice(2)) : null,
      assigneeName: assigneeValue.startsWith("n:") && assigneeValue.length > 2 ? assigneeValue.slice(2) : null,
      groupId: form.groupId ? Number(form.groupId) : null,
      paddockId: form.paddockId ? Number(form.paddockId) : null,
    };
    try {
      if (editing?.id) await updateTask(editing.id, payload);
      else await createTask({ farmId, ...payload });
      setEditing(null);
      setMessage(editing?.id ? "Tarea actualizada." : "Tarea creada.");
      load();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const setStatus = async (task, status) => {
    try {
      await updateTask(task.id, { status });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const confirmComplete = async (registerEvent) => {
    const task = completing;
    try {
      await updateTask(task.id, { status: "COMPLETADA", completionNotes: completionNotes.trim() || null });
      setCompleting(null);
      setMessage(`Tarea «${task.title}» completada.`);
      if (registerEvent) setEventFor(task);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const assigneeOf = (t) => t.assignee_user_name ?? t.assignee_name;

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "1.25rem",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Tareas</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            Trabajos pendientes y planificados en {activeFarm?.name}
          </p>
        </div>
        {canWrite && (
          <button type="button" className="btn btn-primary" onClick={() => openForm()}>
            <Plus size={16} /> Nueva tarea
          </button>
        )}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center", marginBottom: "1rem" }}>
        <div className="chip-group">
          {Object.entries(VIEWS).map(([key, v]) => (
            <button key={key} type="button" className="chip" aria-pressed={view === key} onClick={() => setView(key)}>
              {v.label}
            </button>
          ))}
        </div>
        <label style={{ display: "flex", gap: "0.4rem", alignItems: "center", fontSize: "0.85rem" }}>
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
          Solo asignadas a mí
        </label>
        {view === "abiertas" && (
          <span style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
            {stats.overdue > 0 && <strong style={{ color: "var(--danger)" }}>{stats.overdue} vencida(s) · </strong>}
            {stats.thisWeek} para los próximos 7 días
          </span>
        )}
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      {!loading && tasks.length === 0 && (
        <div className="card" style={{ color: "var(--text-muted)" }}>
          No hay tareas {VIEWS[view].label.toLowerCase()}
          {onlyMine && " asignadas a vos"}.
        </div>
      )}

      {tasks.length > 0 && (
        <div className="task-board">
          {columns.map(([status, items]) => (
            <div key={status}>
              <div className="task-column-title">
                {TASK_STATUS_LABELS[status]} ({items.length})
              </div>
              {items.map((t) => (
                <article key={t.id} className={`task-card ${isOverdue(t) ? "is-overdue" : ""}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                    <strong style={{ fontSize: "0.92rem" }}>{t.title}</strong>
                    <span className={`badge ${TASK_PRIORITY_BADGE[t.priority]}`}>{TASK_PRIORITY_LABELS[t.priority]}</span>
                  </div>
                  {t.description && (
                    <p style={{ fontSize: "0.83rem", color: "var(--text-muted)", marginTop: "0.25rem" }}>{t.description}</p>
                  )}
                  <div className="task-card-meta">
                    <span>{TASK_TYPE_LABELS[t.task_type]}</span>
                    {t.due_date && (
                      <span style={isOverdue(t) ? { color: "var(--danger)", fontWeight: 700 } : undefined}>
                        {isOverdue(t) ? "Venció el" : "Vence"} {fmtDue(t.due_date)}
                      </span>
                    )}
                    {assigneeOf(t) && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "0.2rem" }}>
                        <User size={12} /> {assigneeOf(t)}
                      </span>
                    )}
                    {t.group_name && <span>Lote: {t.group_name}</span>}
                    {t.paddock_name && <span>Potrero: {t.paddock_name}</span>}
                    {t.visit_id && (
                      <Link to={`/recorridas/${t.visit_id}`}>
                        De la recorrida del {new Date(t.visit_date).toLocaleDateString("es-AR")}
                      </Link>
                    )}
                    {t.status === "COMPLETADA" && (
                      <span>
                        Completada por {t.completed_by_name ?? "—"} el {new Date(t.completed_at).toLocaleDateString("es-AR")}
                        {t.completion_event_id && " · registrada en la bitácora"}
                      </span>
                    )}
                    {t.completion_notes && <span>«{t.completion_notes}»</span>}
                  </div>
                  {canWrite && (
                    <div style={{ display: "flex", gap: "0.35rem", marginTop: "0.6rem", flexWrap: "wrap" }}>
                      {t.status === "PENDIENTE" && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus(t, "EN_CURSO")}>
                          <Play size={13} /> Empezar
                        </button>
                      )}
                      {["PENDIENTE", "EN_CURSO"].includes(t.status) && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setCompletionNotes("");
                            setCompleting(t);
                          }}
                        >
                          <CheckCircle2 size={13} /> Completar
                        </button>
                      )}
                      {["COMPLETADA", "CANCELADA"].includes(t.status) && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus(t, "PENDIENTE")}>
                          <RotateCcw size={13} /> Reabrir
                        </button>
                      )}
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openForm(t)}>
                        <Pencil size={13} /> Editar
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <Modal title={editing.id ? "Editar tarea" : "Nueva tarea"} icon={ListChecks} onClose={() => setEditing(null)} wide>
          <form onSubmit={saveForm}>
            <Notice type="error">{formError}</Notice>
            <div className="form-field">
              <label>Título *</label>
              <input
                required
                minLength={3}
                maxLength={150}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Ej.: Vacunar aftosa al rodeo de cría"
              />
            </div>
            <div className="form-grid">
              <div className="form-field">
                <label>Tipo</label>
                <select value={form.taskType} onChange={(e) => setForm({ ...form, taskType: e.target.value })}>
                  {Object.entries(TASK_TYPE_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Prioridad</label>
                <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                  {Object.entries(TASK_PRIORITY_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Fecha</label>
                <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
              </div>
              <div className="form-field">
                <label>Estado</label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {Object.entries(TASK_STATUS_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Responsable</label>
                <select value={form.assignee} onChange={(e) => setForm({ ...form, assignee: e.target.value })}>
                  <option value="">Sin asignar</option>
                  {refs.members.map((m) => (
                    <option key={m.id} value={`u:${m.id}`}>
                      {m.fullName}
                      {m.id === user?.id ? " (yo)" : ""}
                    </option>
                  ))}
                  {form.assignee.startsWith("n:") && <option value={form.assignee}>{form.assignee.slice(2)}</option>}
                  <option value="__otro">Otra persona (sin usuario)…</option>
                </select>
                {form.assignee === "__otro" && (
                  <input
                    style={{ marginTop: "0.4rem" }}
                    placeholder="Nombre, p. ej. Juan (encargado)"
                    value={freeAssignee}
                    onChange={(e) => setFreeAssignee(e.target.value)}
                    required
                  />
                )}
              </div>
              <div className="form-field">
                <label>Lote</label>
                <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}>
                  <option value="">—</option>
                  {refs.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Potrero</label>
                <select value={form.paddockId} onChange={(e) => setForm({ ...form, paddockId: e.target.value })}>
                  <option value="">—</option>
                  {refs.paddocks.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-field">
              <label>Observaciones</label>
              <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar
              </button>
            </div>
          </form>
        </Modal>
      )}

      {completing && (
        <Modal title="Completar tarea" icon={CheckCircle2} onClose={() => setCompleting(null)}>
          <p style={{ marginBottom: "0.75rem" }}>
            <strong>{completing.title}</strong>
          </p>
          <div className="form-field">
            <label>Cómo se hizo (opcional)</label>
            <textarea
              rows={3}
              value={completionNotes}
              onChange={(e) => setCompletionNotes(e.target.value)}
              placeholder="Ej.: se vacunaron 118 vacas; 2 quedaron en el potrero del fondo"
            />
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setCompleting(null)}>
              Cancelar
            </button>
            {completing.task_type === "SANIDAD" && (
              <button type="button" className="btn btn-secondary" onClick={() => confirmComplete(true)}>
                Completar y registrar el tratamiento
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => confirmComplete(false)}>
              Completar
            </button>
          </div>
        </Modal>
      )}

      {eventFor && (
        <EventFormModal
          farmId={farmId}
          initial={{ eventType: "TRATAMIENTO", groupId: eventFor.group_id }}
          onClose={() => setEventFor(null)}
          onCreated={async (created) => {
            try {
              await updateTask(eventFor.id, { completionEventId: created.id });
              setMessage("Tarea completada y tratamiento registrado en la bitácora.");
              load();
            } catch (err) {
              setError(err.message);
            }
          }}
        />
      )}
    </div>
  );
}
