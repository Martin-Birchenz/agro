import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { roleForFarm } from "./access.service.js";

const fail = (message, status = 422) => new DomainError(message, status);

/** Usuarios con acceso al establecimiento (para asignar tareas). */
export async function listFarmMembers(farmId) {
  const [[farm]] = await pool.query("SELECT id, client_id FROM farms WHERE id = ?", [farmId]);
  const [rows] = await pool.query(
    `SELECT u.id, u.full_name, u.email, m.client_id, m.farm_id, m.role
     FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.client_id = ? AND (m.farm_id IS NULL OR m.farm_id = ?) AND u.is_active = 1`,
    [farm.client_id, farmId],
  );
  const byUser = new Map();
  for (const r of rows) {
    const current = byUser.get(r.id) ?? { id: r.id, fullName: r.full_name, email: r.email, memberships: [] };
    current.memberships.push({ client_id: r.client_id, farm_id: r.farm_id, role: r.role });
    byUser.set(r.id, current);
  }
  return [...byUser.values()]
    .map((u) => ({ id: u.id, fullName: u.fullName, email: u.email, role: roleForFarm(u.memberships, farm) }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

async function validateTaskRefs(farmId, data) {
  if (data.assigneeUserId) {
    const members = await listFarmMembers(farmId);
    if (!members.some((m) => m.id === data.assigneeUserId)) {
      throw fail("El responsable no tiene acceso a este establecimiento");
    }
  }
  for (const [key, table, label] of [
    ["groupId", "herd_groups", "lote"],
    ["paddockId", "paddocks", "potrero"],
    ["completionEventId", "events", "evento"],
  ]) {
    if (!data[key]) continue;
    const [rows] = await pool.query(`SELECT farm_id FROM ${table} WHERE id = ?`, [data[key]]);
    if (!rows[0] || rows[0].farm_id !== farmId) throw fail(`El ${label} no pertenece a este establecimiento`);
  }
}

const COLUMNS = {
  title: "title",
  description: "description",
  taskType: "task_type",
  priority: "priority",
  status: "status",
  dueDate: "due_date",
  assigneeUserId: "assignee_user_id",
  assigneeName: "assignee_name",
  groupId: "group_id",
  paddockId: "paddock_id",
  completionNotes: "completion_notes",
  completionEventId: "completion_event_id",
};

export async function createTask(data, userId) {
  await validateTaskRefs(data.farmId, data);
  const completed = data.status === "COMPLETADA";
  const [result] = await pool.query(
    `INSERT INTO tasks (farm_id, title, description, task_type, priority, status, due_date,
       assignee_user_id, assignee_name, group_id, paddock_id, completion_notes, completion_event_id,
       completed_at, completed_by, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.farmId,
      data.title,
      data.description ?? null,
      data.taskType,
      data.priority,
      data.status,
      data.dueDate ?? null,
      data.assigneeUserId ?? null,
      data.assigneeName ?? null,
      data.groupId ?? null,
      data.paddockId ?? null,
      data.completionNotes ?? null,
      data.completionEventId ?? null,
      completed ? new Date() : null,
      completed ? userId : null,
      userId,
    ],
  );
  return getTask(result.insertId);
}

/** Actualiza campos; al pasar a COMPLETADA registra quién y cuándo, al reabrirla lo limpia. */
export async function updateTask(taskId, data, userId) {
  const [[task]] = await pool.query("SELECT id, farm_id, status FROM tasks WHERE id = ?", [taskId]);
  if (!task) throw fail("Tarea no encontrada", 404);
  await validateTaskRefs(task.farm_id, data);

  const sets = [];
  const values = [];
  for (const [key, value] of Object.entries(data)) {
    sets.push(`${COLUMNS[key]} = ?`);
    values.push(value ?? null);
  }
  if (data.status && data.status !== task.status) {
    if (data.status === "COMPLETADA") {
      sets.push("completed_at = UTC_TIMESTAMP()", "completed_by = ?");
      values.push(userId);
    } else if (task.status === "COMPLETADA") {
      sets.push("completed_at = NULL", "completed_by = NULL");
    }
  }
  await pool.query(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`, [...values, taskId]);
  return getTask(taskId);
}

const TASK_SELECT = `
  SELECT t.*, u.full_name AS assignee_user_name, g.name AS group_name, p.name AS paddock_name,
         cb.full_name AS completed_by_name, cr.full_name AS created_by_name,
         v.visited_at AS visit_date, e.event_type AS completion_event_type
  FROM tasks t
  LEFT JOIN users u ON u.id = t.assignee_user_id
  LEFT JOIN herd_groups g ON g.id = t.group_id
  LEFT JOIN paddocks p ON p.id = t.paddock_id
  LEFT JOIN users cb ON cb.id = t.completed_by
  LEFT JOIN users cr ON cr.id = t.created_by
  LEFT JOIN visits v ON v.id = t.visit_id
  LEFT JOIN events e ON e.id = t.completion_event_id
`;

export async function getTask(taskId) {
  const [[task]] = await pool.query(`${TASK_SELECT} WHERE t.id = ?`, [taskId]);
  return task ?? null;
}

export async function listTasks(filters, userId) {
  const where = ["t.farm_id = ?"];
  const params = [filters.farmId];
  if (filters.status.length) {
    where.push("t.status IN (?)");
    params.push(filters.status);
  }
  if (filters.assignee === "me") {
    where.push("t.assignee_user_id = ?");
    params.push(userId);
  }
  if (filters.overdue) {
    where.push("t.due_date < UTC_DATE() AND t.status IN ('PENDIENTE','EN_CURSO')");
  }
  if (filters.visitId) {
    where.push("t.visit_id = ?");
    params.push(filters.visitId);
  }
  const [rows] = await pool.query(
    `${TASK_SELECT}
     WHERE ${where.join(" AND ")}
     ORDER BY FIELD(t.status, 'EN_CURSO', 'PENDIENTE', 'COMPLETADA', 'CANCELADA'),
              t.due_date IS NULL, t.due_date,
              FIELD(t.priority, 'URGENTE', 'ALTA', 'MEDIA', 'BAJA'), t.id DESC
     LIMIT 500`,
    params,
  );
  return rows;
}
