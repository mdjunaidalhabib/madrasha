-- অতিরিক্ত ব্লক: extra student registration-number ranges per class, used
-- once the class's main block (madrasa_classes.reg_no_start..reg_no_end) is full.
CREATE TABLE "madrasa_class_reg_extra_blocks" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "madrasa_class_id" INTEGER NOT NULL,
    "reg_no_start" INTEGER NOT NULL,
    "reg_no_end" INTEGER NOT NULL,
    "reg_no_last_issued" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "madrasa_class_reg_extra_blocks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_madrasa_class_reg_extra_blocks_madrasa" ON "madrasa_class_reg_extra_blocks"("madrasa_id");

CREATE INDEX "idx_madrasa_class_reg_extra_blocks_class" ON "madrasa_class_reg_extra_blocks"("madrasa_class_id");

ALTER TABLE "madrasa_class_reg_extra_blocks" ADD CONSTRAINT "madrasa_class_reg_extra_blocks_madrasa_class_id_fkey" FOREIGN KEY ("madrasa_class_id") REFERENCES "madrasa_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
