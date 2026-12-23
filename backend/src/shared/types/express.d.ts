import "express";
import { AuthenticatedGuardian, AuthenticatedTeacher, AuthenticatedUser, TenantContext } from "./common.types";

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      tenant?: TenantContext;
      guardian?: AuthenticatedGuardian;
      /** Set by teacherAuthMiddleware for /teacher-portal/* requests. */
      teacher?: AuthenticatedTeacher;
      /** Set by attendanceDeviceConnectorAuth for /attendance-devices/connector/* requests. */
      attendanceDevice?: import("@prisma/client").AttendanceDevice;
      /** File parts parsed by memoryMultipart (shared/middleware/multipart.middleware.ts). */
      memoryFiles?: import("../middleware/multipart.middleware").MemoryFile[];
    }
  }
}
export {};
