export const API_PREFIX = "/api/v1";
export const TIMEZONE = "Asia/Kolkata";

export const PLAN_LIMITS = {
  maxOrders: 40,
  maxVehicles: 8,
  population: 48,
  maxGenerations: 120,
  stallGenerations: 30,
  wallClockMs: 4000,
} as const;

export const GRAPH = {
  version: "demo-grid-v1",
  label: "Simulated road grid \u2014 not live streets or traffic",
  depotNodeId: "r4c4",
  depotLabel: "Depot (Demo Nagar)",
  speedKph: 25,
  rows: 9,
  cols: 9,
  nodeCount: 81,
  undirectedEdges: 144,
  directedEdges: 288,
} as const;

export const NEAR_LIMIT_RATIO = 0.85;

export const USER_ROLES = ["admin", "coordinator", "driver"] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const VEHICLE_STATUSES = ["available", "breakdown", "inactive"] as const;
export type VehicleStatus = (typeof VEHICLE_STATUSES)[number];
export const ORDER_STATUSES = ["pending", "assigned", "delivered"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const PLAN_STATUSES = ["draft", "confirmed", "superseded", "abandoned"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const UNASSIGNED_REASONS = [
  "ORDER_TOO_HEAVY",
  "NO_VEHICLE_AVAILABLE",
  "ROUTE_UNREACHABLE",
  "NOT_PLANNED_LIMIT",
] as const;
export type UnassignedReason = (typeof UNASSIGNED_REASONS)[number];

export const EVENT_TYPES = {
  hello: "hello",
  orderCreated: "order.created",
  orderUpdated: "order.updated",
  orderDeleted: "order.deleted",
  vehicleUpdated: "vehicle.updated",
  planDraftUpdated: "plan.draft.updated",
  planConfirmed: "plan.confirmed",
  planSuperseded: "plan.superseded",
  orderDelivered: "order.delivered",
  vehicleBreakdown: "vehicle.breakdown",
  incidentRepaired: "incident.repaired",
  resyncRequired: "resync.required",
  heartbeat: "heartbeat",
} as const;
export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];

export const WS_CLOSE = {
  badFrame: 4400,
  unauthenticated: 4401,
  forbidden: 4403,
  resync: 4003,
  timeout: 4408,
} as const;