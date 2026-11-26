import type { Express, Request, Response } from "express";
import {
  insertResourceCalendarAssignmentSchema,
  insertResourceUnavailabilitySchema,
  resourceCalendarEntityType,
  updateResourceDeploymentSchema,
  type ResourceCalendarEntityType,
} from "./schema.js";
import { renameRentalEngagement } from "./rental-calendar.js";
import {
  createResourceCalendarAssignment,
  createResourceUnavailability,
  deleteResourceCalendarAssignment,
  deleteResourceUnavailability,
  ensureResourceCalendarIndexes,
  getResourceCalendar,
  listAssignmentTargets,
  listResourceCalendarRoster,
  setResourceDeployment,
  updateResourceCalendarAssignment,
  updateResourceUnavailability,
} from "./resource-calendar.js";

function entityTypeOf(value: string): ResourceCalendarEntityType | null {
  const parsed = resourceCalendarEntityType.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function blankToNull(value: unknown): unknown {
  if (value === "" || value === undefined) return null;
  return value;
}

function assignmentBody(body: unknown) {
  const raw = (body ?? {}) as Record<string, unknown>;
  return {
    ...raw,
    projectId: raw.projectId === "" || raw.projectId == null ? raw.projectId : Number(raw.projectId),
    wbsItemId: blankToNull(raw.wbsItemId) == null ? null : Number(raw.wbsItemId),
    workPackageId: blankToNull(raw.workPackageId) == null ? null : Number(raw.workPackageId),
    projectActivityId: blankToNull(raw.projectActivityId) == null ? null : Number(raw.projectActivityId),
    note: blankToNull(raw.note),
  };
}

export async function registerResourceCalendarRoutes(
  app: Express,
  handleError: (err: unknown, res: Response) => void
) {
  await ensureResourceCalendarIndexes();

  app.get("/api/resource-calendars", async (req: Request, res: Response) => {
    try {
      const entityType = entityTypeOf(String(req.query.entityType ?? ""));
      if (!entityType) {
        return res.status(400).json({
          message: "entityType must be employee, equipment, rental_employee, or rental_equipment",
        });
      }
      const entities = await listResourceCalendarRoster(entityType);
      res.json({ entityType, entities });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.get("/api/resource-calendars/projects/:projectId/targets", async (req: Request, res: Response) => {
    try {
      const projectId = parseInt(req.params.projectId, 10);
      if (Number.isNaN(projectId)) return res.status(400).json({ message: "Invalid project ID" });
      const targets = await listAssignmentTargets(projectId);
      if (!targets) return res.status(404).json({ message: "Project not found" });
      res.json(targets);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.get("/api/resource-calendars/:entityType/:entityId", async (req: Request, res: Response) => {
    try {
      const entityType = entityTypeOf(req.params.entityType);
      const entityId = parseInt(req.params.entityId, 10);
      if (!entityType || Number.isNaN(entityId)) {
        return res.status(400).json({ message: "Invalid resource calendar" });
      }
      const now = new Date();
      const year = /^\d{4}$/.test(String(req.query.year ?? "")) ? Number(req.query.year) : now.getFullYear();
      const month = /^(?:[1-9]|1[0-2])$/.test(String(req.query.month ?? ""))
        ? Number(req.query.month)
        : now.getMonth() + 1;
      const calendar = await getResourceCalendar({ entityType, entityId, year, month });
      if (!calendar) {
        const message = entityType === "employee"
          ? "Employee not found"
          : entityType === "equipment"
            ? "Equipment not found"
            : "Rental calendar not found";
        return res.status(404).json({ message });
      }
      res.json(calendar);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.put("/api/resource-calendars/:entityType/:entityId/name", async (req: Request, res: Response) => {
    try {
      const entityType = entityTypeOf(req.params.entityType);
      const entityId = parseInt(req.params.entityId, 10);
      if ((entityType !== "rental_employee" && entityType !== "rental_equipment") || Number.isNaN(entityId)) {
        return res.status(400).json({ message: "Only a rental calendar can be named here" });
      }
      const displayName = typeof req.body?.displayName === "string" ? req.body.displayName : "";
      const updated = await renameRentalEngagement(entityId, displayName);
      res.json(updated);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.put("/api/resource-calendars/:entityType/:entityId/deployment", async (req: Request, res: Response) => {
    try {
      const entityType = entityTypeOf(req.params.entityType);
      const entityId = parseInt(req.params.entityId, 10);
      if (!entityType || Number.isNaN(entityId)) {
        return res.status(400).json({ message: "Invalid resource calendar" });
      }
      const data = updateResourceDeploymentSchema.parse(req.body);
      const entity = await setResourceDeployment(entityType, entityId, data.deployment);
      res.json(entity);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post("/api/resource-calendars/:entityType/:entityId/unavailability", async (req: Request, res: Response) => {
    try {
      const entityType = entityTypeOf(req.params.entityType);
      const entityId = parseInt(req.params.entityId, 10);
      if (!entityType || Number.isNaN(entityId)) {
        return res.status(400).json({ message: "Invalid resource calendar" });
      }
      const data = insertResourceUnavailabilitySchema.parse(req.body);
      const created = await createResourceUnavailability(entityType, entityId, data);
      res.status(201).json(created);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.patch("/api/resource-calendars/unavailability/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (Number.isNaN(id)) return res.status(400).json({ message: "Invalid absence ID" });
      const data = insertResourceUnavailabilitySchema.parse(req.body);
      const updated = await updateResourceUnavailability(id, data);
      res.json(updated);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.delete("/api/resource-calendars/unavailability/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (Number.isNaN(id)) return res.status(400).json({ message: "Invalid absence ID" });
      const removed = await deleteResourceUnavailability(id);
      if (!removed) return res.status(404).json({ message: "Absence not found" });
      res.status(204).end();
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post("/api/resource-calendars/:entityType/:entityId/assignments", async (req: Request, res: Response) => {
    try {
      const entityType = entityTypeOf(req.params.entityType);
      const entityId = parseInt(req.params.entityId, 10);
      if (!entityType || Number.isNaN(entityId)) {
        return res.status(400).json({ message: "Invalid resource calendar" });
      }
      const data = insertResourceCalendarAssignmentSchema.parse(assignmentBody(req.body));
      const created = await createResourceCalendarAssignment(entityType, entityId, data);
      res.status(201).json(created);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.patch("/api/resource-calendars/assignments/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (Number.isNaN(id)) return res.status(400).json({ message: "Invalid assignment ID" });
      const data = insertResourceCalendarAssignmentSchema.parse(assignmentBody(req.body));
      const updated = await updateResourceCalendarAssignment(id, data);
      res.json(updated);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.delete("/api/resource-calendars/assignments/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (Number.isNaN(id)) return res.status(400).json({ message: "Invalid assignment ID" });
      const removed = await deleteResourceCalendarAssignment(id);
      if (!removed) return res.status(404).json({ message: "Assignment not found" });
      res.status(204).end();
    } catch (err) {
      handleError(err, res);
    }
  });
}
