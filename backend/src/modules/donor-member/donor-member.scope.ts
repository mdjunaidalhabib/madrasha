/**
 * Central আদায়কারী scope resolution for every member / statement / collect /
 * receipt / search endpoint. A caller holding donor_member.own WITHOUT
 * donor_member.read only sees the members of the collector linked to their
 * own user (see scopeFromPermissions); everyone else gets the full scope
 * (the route's RBAC guard already decided they may call it at all).
 * MUHTAMIM/SUPER_ADMIN imply every key, so they are always full.
 */
import { Request } from "express";
import { userHasPermission } from "../../shared/middleware/rbac.middleware";
import { donorMemberOpsRepository } from "./donor-member-ops.repository";
import { DonorScope, scopeFromPermissions } from "./donor-member-ops.rules";
import type { DonorActor } from "./donor-member.service";

export const DONOR_PERMISSIONS = {
  READ: "donor_member.read",
  MANAGE: "donor_member.manage",
  COLLECT: "donor_member.collect",
  OWN: "donor_member.own",
} as const;

const cache = new WeakMap<Request, Promise<Required<DonorActor>>>();

export interface ScopeDeps {
  hasPermission: (req: Request, permission: string) => Promise<boolean>;
  findLinkedCollectorId: (madrasaId: number, userId: number) => Promise<number | null>;
}

const defaultDeps: ScopeDeps = {
  hasPermission: userHasPermission,
  findLinkedCollectorId: async (madrasaId, userId) => (await donorMemberOpsRepository.findCollectorByUser(madrasaId, userId))?.id ?? null,
};

export async function computeDonorActor(req: Request, deps: ScopeDeps = defaultDeps): Promise<Required<DonorActor>> {
  const [hasRead, hasOwn, canManage] = await Promise.all([
    deps.hasPermission(req, DONOR_PERMISSIONS.READ),
    deps.hasPermission(req, DONOR_PERMISSIONS.OWN),
    deps.hasPermission(req, DONOR_PERMISSIONS.MANAGE),
  ]);
  let collectorId: number | null = null;
  if (!hasRead && hasOwn) {
    const madrasaId = Number(req.tenant?.madrasa_id);
    const userId = Number(req.user?.id);
    collectorId = madrasaId && userId ? await deps.findLinkedCollectorId(madrasaId, userId) : null;
  }
  const scope: DonorScope = scopeFromPermissions({ hasRead, hasOwn }, collectorId);
  // An own-scoped collector never gets manager overrides (force a leaf etc.).
  return { scope, canManage: canManage && scope.kind === "full" };
}

/** Memoized per request. */
export function resolveDonorActor(req: Request): Promise<Required<DonorActor>> {
  let pending = cache.get(req);
  if (!pending) {
    pending = computeDonorActor(req);
    cache.set(req, pending);
  }
  return pending;
}

export async function resolveDonorScope(req: Request): Promise<DonorScope> {
  return (await resolveDonorActor(req)).scope;
}
