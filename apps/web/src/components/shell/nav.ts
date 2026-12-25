import { AlertTriangle, ClipboardList, LayoutDashboard, Map as MapIcon, SlidersHorizontal, Truck, Users, type LucideIcon } from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon; group: "Operate" | "Manage"; admin?: boolean; hint: string }

export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Operate", hint: "Map, fleet and what needs you now" },
  { href: "/allocation", label: "Allocation", icon: SlidersHorizontal, group: "Operate", hint: "Suggest, adjust and confirm the plan" },
  { href: "/routes", label: "Routes", icon: MapIcon, group: "Operate", hint: "Watch the search and read each leg" },
  { href: "/breakdown", label: "Breakdown", icon: AlertTriangle, group: "Operate", hint: "Report, re-plan and mark repaired" },
  { href: "/orders", label: "Orders", icon: ClipboardList, group: "Manage", hint: "Add, edit and filter deliveries" },
  { href: "/fleet", label: "Fleet", icon: Truck, group: "Manage", hint: "Vehicles, capacity and drivers" },
  { href: "/users", label: "Users", icon: Users, group: "Manage", admin: true, hint: "Pre-provision people and roles" },
];

export const findNav = (path: string) => NAV.find((n) => n.href === path);
