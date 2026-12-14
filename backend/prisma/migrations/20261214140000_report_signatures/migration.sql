-- রিপোর্টে ছাপা স্বাক্ষরের ছবি (মুহতামিম/পরীক্ষা নিয়ন্ত্রক/শিক্ষা সচিব/কর্তৃপক্ষ/শ্রেণি শিক্ষক)
ALTER TABLE "madrasas" ADD COLUMN IF NOT EXISTS "report_signatures" JSONB;
