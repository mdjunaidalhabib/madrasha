import { createHash } from "crypto";
import { DEFAULT_PASSWORD_SUFFIX_LENGTH, TEACHER_TOKEN_TYPE } from "./teacher-portal.constants";

export { normalizeBdMobile } from "../donor-portal/donor-portal.session";

/** JWT payload of a শিক্ষক পোর্টাল session. */
export interface TeacherPortalToken {
  type: typeof TEACHER_TOKEN_TYPE;
  teacherId: number;
  madrasaId: number;
  credentialVersion: string;
}

// Bind sessions to the current credential so changing/resetting the password
// revokes older tokens (same scheme as guardian-session.ts).
export const teacherCredentialVersion = (passwordHash: string) =>
  createHash("sha256").update(passwordHash).digest("hex");

/** Default / reset password = last 4 digits of the (normalised) phone. */
export const defaultTeacherPassword = (phone: string) => phone.slice(-DEFAULT_PASSWORD_SUFFIX_LENGTH);
