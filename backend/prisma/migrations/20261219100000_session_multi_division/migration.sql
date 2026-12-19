-- একটি শিক্ষাবর্ষ (session) এখন একাধিক বিভাগের জন্য হতে পারে.
-- sessions.division_id (one বিভাগ or NULL = সকল বিভাগ) -> session_divisions
-- (zero rows = সকল বিভাগ). Existing data is copied 1:1, so behaviour is
-- unchanged for every madrasa until they add more বিভাগ to a session.

CREATE TABLE "session_divisions" (
    "session_id" INTEGER NOT NULL,
    "division_id" INTEGER NOT NULL,
    CONSTRAINT "session_divisions_pkey" PRIMARY KEY ("session_id", "division_id")
);

CREATE INDEX "idx_session_division_division" ON "session_divisions"("division_id");

ALTER TABLE "session_divisions" ADD CONSTRAINT "session_divisions_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "session_divisions" ADD CONSTRAINT "session_divisions_division_id_fkey"
    FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "session_divisions" ("session_id", "division_id")
SELECT "id", "division_id" FROM "sessions" WHERE "division_id" IS NOT NULL
ON CONFLICT DO NOTHING;

-- Name uniqueness now depends on whether the বিভাগ sets overlap, which the
-- service checks; the DB keeps a plain lookup index.
DROP INDEX IF EXISTS "uniq_session_madrasa_division_name";
DROP INDEX IF EXISTS "idx_session_madrasa_division_current";
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_division_id_fkey";
ALTER TABLE "sessions" DROP COLUMN "division_id";

CREATE INDEX "idx_session_madrasa_current" ON "sessions"("madrasa_id", "is_active");
CREATE INDEX "idx_session_madrasa_name" ON "sessions"("madrasa_id", "name");
