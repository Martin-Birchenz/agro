import { Router } from "express";
import * as c from "../controllers/visit.controller.js";

export const visitRouter = Router();
visitRouter.get("/", c.listVisits);
visitRouter.post("/", c.createVisit);
visitRouter.get("/:id", c.getVisit);
visitRouter.put("/:id", c.updateVisit);
visitRouter.get("/:id/pdf", c.visitPdf);
visitRouter.post("/:id/apply-stock", c.applyStock);
visitRouter.post("/:id/generate-tasks", c.generateTasks);

export const taskRouter = Router();
taskRouter.get("/", c.listTasks);
taskRouter.post("/", c.createTask);
taskRouter.patch("/:id", c.updateTask);
