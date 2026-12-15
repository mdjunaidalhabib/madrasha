-- Student limit is now enforced at 100% (new admissions/approvals blocked).
-- Super admin can grant a temporary exemption per institution; null = enforced.
ALTER TABLE "madrasas" ADD COLUMN IF NOT EXISTS "student_limit_exempt_until" TIMESTAMP(3);
