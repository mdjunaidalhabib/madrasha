/** Decoded JWT payload attached to `req.user` by auth.middleware / superAdmin.middleware. */
export interface AuthenticatedUser {
  id: number;
  madrasa_id: number;
  role_id: number;
  role?: string;
  role_name?: string;
  /** Absent on tenant-admin tokens. Guardian tokens set this to "guardian"
   * so auth.middleware can reject them even on routes without rbacMiddleware. */
  type?: string;
  /** Login session (refresh-token row) id - authMiddleware rejects the
   * token as soon as that session is logged out. */
  sid?: number;
}

/** Decoded JWT payload attached to `req.guardian` by guardianAuth.middleware. */
export interface AuthenticatedGuardian {
  type: "guardian";
  guardianId: number;
  credentialVersion?: string;
  madrasaId: number;
}

/** Decoded JWT payload attached to `req.teacher` by teacherAuth.middleware
 * (শিক্ষক পোর্টাল). `name` is not in the token - the middleware fills it
 * from the live teacher row for activity-log details. */
export interface AuthenticatedTeacher {
  type: "teacher";
  teacherId: number;
  madrasaId: number;
  credentialVersion?: string;
  name?: string;
}

/** Resolved tenant (madrasa) attached to `req.tenant` by tenant.middleware. */
export interface TenantContext {
  madrasa_id: number;
  slug: string;
}

export interface PaginationQuery {
  page?: number;
  limit?: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message?: string;
  data?: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  errors?: unknown;
}
