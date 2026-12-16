import type { Role } from "@/generated/prisma/enums";

// Each role includes the permissions of the roles below it.
// Assumption (Phase 1): Admin also holds every Lab Manager permission.
export const ROLE_RANK: Record<Role, number> = {
  TECHNICIAN: 1,
  ENGINEER: 2,
  LAB_MANAGER: 3,
  ADMIN: 4,
};

export const ROLE_LABEL: Record<Role, string> = {
  TECHNICIAN: "Technician",
  ENGINEER: "Engineer (Verifier)",
  LAB_MANAGER: "Lab Manager",
  ADMIN: "Admin",
};

export const ROLES: Role[] = ["TECHNICIAN", "ENGINEER", "LAB_MANAGER", "ADMIN"];

export function hasRole(role: Role, minimum: Role): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}
