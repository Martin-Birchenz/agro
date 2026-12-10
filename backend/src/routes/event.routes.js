import { Router } from "express";
import multer from "multer";
import { MAX_FILE_BYTES } from "../services/storage.service.js";
import * as c from "../controllers/event.controller.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 5 },
});

export const herdRouter = Router();
herdRouter.get("/categories", c.listCategories);
herdRouter.get("/groups", c.listGroups);
herdRouter.post("/groups", c.createGroup);
herdRouter.patch("/groups/:id", c.updateGroup);

export const eventRouter = Router();
eventRouter.get("/", c.listEvents);
eventRouter.post("/", c.createEvent);
eventRouter.post("/:id/void", c.voidEvent);
eventRouter.get("/:id/attachments", c.listAttachments);
eventRouter.post("/:id/attachments", upload.array("files", 5), c.uploadAttachments);

export const attachmentRouter = Router();
attachmentRouter.get("/:id", c.downloadAttachment);
