export type UserRole = "customer" | "dispatcher" | "admin";

export function isStaffRole(role: unknown): role is "admin" | "dispatcher" {
  return role === "admin" || role === "dispatcher";
}

export function cabinet(role?: string, customerPath = "/account") {
  if (role === "admin") return "/admin";
  if (role === "dispatcher") return "/dispatcher";
  return role === "customer" ? customerPath : "/login";
}
