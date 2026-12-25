import { z } from "zod";
import { USER_ROLES } from "./constants";

export const uuid = z.string().uuid();
export const serviceDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}, "Not a real calendar date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm");
const version = z.number().int().min(1);

export const userCreateSchema = z.object({
  email: z.string().trim().email().max(320),
  fullName: z.string().trim().min(1).max(120),
  role: z.enum(USER_ROLES),
});
export const userPatchSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
  version,
});
export const driverLinkSchema = z.object({ driverUserId: uuid.nullable() });

export const vehicleCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  registrationNo: z.string().trim().toUpperCase().min(1).max(24).optional(),
  capacityKg: z.number().int().min(1).max(100000),
  driverUserId: uuid.optional(),
});
export const vehiclePatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  registrationNo: z.string().trim().toUpperCase().min(1).max(24).nullable().optional(),
  capacityKg: z.number().int().min(1).max(100000).optional(),
  status: z.enum(["available", "inactive", "breakdown"]).optional(),
  version,
});

const orderBase = {
  orderCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,24}$/, "Letters, digits, hyphen; 1-24 chars"),
  serviceDate,
  customerName: z.string().trim().min(1).max(120),
  addressText: z.string().trim().min(1).max(300),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  weightKg: z.number().int().min(1).max(50000),
  windowStart: hhmm.nullable().optional(),
  windowEnd: hhmm.nullable().optional(),
};
const windowRule = (v: { windowStart?: string | null; windowEnd?: string | null }) =>
  (v.windowStart == null) === (v.windowEnd == null) &&
  (v.windowStart == null || v.windowEnd == null || v.windowEnd > v.windowStart);
export const orderCreateSchema = z.object(orderBase).refine(windowRule, {
  message: "Give both window times, with the end after the start",
  path: ["windowEnd"],
});
export const orderPatchSchema = z
  .object(orderBase)
  .partial()
  .extend({ version })
  .refine(windowRule, { message: "Give both window times, with the end after the start", path: ["windowEnd"] });
export const suggestSchema = z.object({
  serviceDate,
  seed: z.number().int().min(0).max(4294967295).optional(),
  trigger: z.string().optional(),
});
export const moveSchema = z.object({
  orderId: uuid,
  toVehicleId: uuid.nullable(),
  toIndex: z.number().int().min(0).max(100).optional(),
  version,
  reason: z.string().max(60).optional(),
});
export const versionBodySchema = z.object({ version });
export const breakdownSchema = z.object({
  note: z.string().max(300).optional(),
  clientEventId: uuid.optional(),
});
export const deliveredSchema = z.object({ clientEventId: uuid.optional() }).default({});
export const repairSchema = z.object({ note: z.string().max(300).optional() }).default({});