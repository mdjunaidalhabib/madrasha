-- বিভাগভিত্তিক ফি: a fee row with class_id NULL and division_id set applies
-- to every class of that বিভাগ only. Existing rows keep division_id NULL,
-- so their behaviour (general = every বিভাগ) is unchanged.
ALTER TABLE "fee_structures" ADD COLUMN "division_id" INTEGER;

ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_division_id_fkey"
    FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "idx_fee_structure_madrasa_division_session" ON "fee_structures"("madrasa_id", "division_id", "session_id");
