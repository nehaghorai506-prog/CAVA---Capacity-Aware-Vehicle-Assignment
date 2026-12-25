export const kg = (n: number) => `${n.toLocaleString("en-IN")} kg`;
export const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
export const minutes = (s: number) => (s < 60 ? `${s} s` : `${Math.round(s / 60)} min`);

export function todayIST(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
export function timeHM(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export type LoadState = "empty" | "normal" | "near" | "full" | "over";
export function loadState(load: number, capacity: number): LoadState {
  if (load > capacity) return "over";
  if (load === capacity && capacity > 0) return "full";
  if (load === 0) return "empty";
  return load / capacity >= 0.85 ? "near" : "normal";
}
export const percent = (load: number, capacity: number) => (capacity > 0 ? Math.min(100, (load / capacity) * 100) : 0);
