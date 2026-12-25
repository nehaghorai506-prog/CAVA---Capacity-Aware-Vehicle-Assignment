import type { UnassignedReason, UserRole } from "@cava/shared";

export interface Me {
  id: string; email: string; fullName: string; role: UserRole; isActive: boolean; authLinked: boolean;
  vehicle: { id: string; name: string } | null;
}

export interface Stop {
  orderId: string; orderCode: string; stopSequence: number; weightKg: number; customerName: string; addressText: string;
  status: "pending" | "assigned" | "delivered"; deliveredAt: string | null; legDistanceM: number | null; legDurationS: number | null;
  windowStart: string | null; windowEnd: string | null; estimatedArrival: string | null; windowWarning: string | null; lat: number; lng: number;
}
export interface PlanVehicle {
  vehicleId: string; name: string; status: string; capacityKg: number; loadKg: number; freeKg: number; stopCount: number;
  routeDistanceM: number | null; routeDurationS: number | null; stops: Stop[];
}
export interface UnassignedOrder {
  orderId: string; orderCode: string; weightKg: number; customerName: string; addressText: string; reasonCode: UnassignedReason; detail: string;
}
export interface Comparison {
  greedy: { servedCount: number | null; unassignedCount: number; totalDistanceM: number; vehiclesUsed: number | null };
  ga: { servedCount: number; unassignedCount: number; totalDistanceM: number; vehiclesUsed: number | null };
}
export interface Plan {
  planId: string; serviceDate: string; version: number; versionNo: number; status: "draft" | "confirmed" | "superseded" | "abandoned";
  triggerType: "initial" | "replan"; seed: number; distanceBasis: string; graphVersion: string | null; stoppedBy: string | null; durationMs: number | null;
  servedCount: number; unassignedCount: number; totalDistanceM: number; parentPlanId: string | null; createdAt: string; confirmedAt: string | null;
  stale: boolean; vehicles: PlanVehicle[]; unassigned: UnassignedOrder[]; comparison: Comparison | null;
}
export interface CurrentPlans { confirmedPlan: Plan | null; openDraft: Plan | null; replanNeeded: boolean }

export interface Order {
  id: string; orderCode: string; serviceDate: string; customerName: string; addressText: string; lat: number; lng: number; weightKg: number;
  windowStart: string | null; windowEnd: string | null; status: "pending" | "assigned" | "delivered"; assignedVehicle: { id: string; name: string | null } | null;
  version: number; deliveredAt: string | null;
}
export interface Vehicle {
  id: string; name: string; registrationNo: string | null; capacityKg: number; status: "available" | "breakdown" | "inactive";
  driver: { id: string; fullName: string | null } | null; version: number; activePlanLoadKg: number;
}
export interface UserRow {
  id: string; email: string; fullName: string; role: UserRole; isActive: boolean; authLinked: boolean; linkedAt: string | null;
  vehicle: { id: string; name: string } | null; version: number;
}

export type NextKind = "add_vehicle" | "mark_repaired" | "replan" | "review_draft" | "suggest_plan" | "add_orders" | "none";
export interface Dashboard {
  serviceDate: string;
  cards: {
    pendingOrders: number; assignedOrders: number; deliveredOrders: number; pendingWeightKg: number; availableVehicles: number; totalVehicles: number;
    availableCapacityKg: number; plannedLoadKg: number; plannedCapacityKg: number; openIncidents: number; unassignedInDraft: number;
  };
  vehicles: { id: string; name: string; capacityKg: number; loadKg: number; freeKg: number; status: string; stopCodes: string[] }[];
  alerts: { code: string; severity: "danger" | "warning" | "info"; message: string; action: string }[];
  nextAction: { kind: NextKind; label: string; reason: string; incidentId: string | null };
  draft: { planId: string | null; status: string | null };
  confirmedPlanId: string | null;
  replanNeeded: boolean;
  openIncidents: { id: string; vehicleName: string }[];
  graph: { version: string; kind: "grid" | "osm"; simulated: boolean; label: string; attribution: string | null; bounds: [[number, number], [number, number]] | null; nodeCount: number; depot: { lat: number; lng: number; label: string } } | null;
}

export interface DriverView {
  serviceDate: string;
  vehicle: { id: string; name: string; capacityKg: number; status: string } | null;
  planId: string | null; planConfirmedAt: string | null;
  routeSummary: { totalDistanceM: number; estimatedDurationS: number; simulated: boolean } | null;
  stops: { orderId: string; orderCode: string; stopSequence: number; customerName: string; addressText: string; weightKg: number; status: "pending" | "assigned" | "delivered"; deliveredAt: string | null }[];
}

export interface RouteData {
  planId: string; vehicleId: string; graphVersion: string; kind: "grid" | "osm"; simulated: boolean; label: string; attribution: string | null; bounds: [[number, number], [number, number]] | null; nodeCount: number; routeStatus: "complete" | "partial";
  depot: { nodeId: string; lat: number; lng: number; label: string };
  stops: { orderId: string; orderCode: string; stopSequence: number; nodeId: string; lat: number; lng: number; distanceFromPrevM: number; durationFromPrevS: number; path: [number, number][] }[];
  returnLeg: { distanceM: number; durationS: number; path: [number, number][] } | null;
  totalDistanceM: number; estimatedDurationS: number; estimatedSpeedKph: number; unreachable: { orderId: string; orderCode: string; reason: string }[];
}
export interface TraceData {
  graphVersion: string; kind: "grid" | "osm"; simulated: boolean; label: string; attribution: string | null; bounds: [[number, number], [number, number]] | null; nodeCount: number; traceTruncated: boolean;
  legs: { legIndex: number; fromNodeId: string; toNodeId: string; distanceM: number; durationS: number; nodeIds: string[]; coordinates: [number, number][]; settledTotal?: number; trace: { nodeId: string; distanceM: number; viaNodeId: string | null; lat: number; lng: number }[] }[];
}
export interface GraphFile {
  version: string; label: string; depotNodeId: string; speedKph: number; nodes: { id: string; row: number; col: number; lat: number; lng: number }[];
  edges: { from: string; to: string; distanceM: number }[];
}
