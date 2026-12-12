-- প্ল্যান গ্রুপ শিক্ষার্থী সংখ্যার রেঞ্জ অনুযায়ী: ১–৫০০, ৫০১–১০০০, ১০০১–১৫০০,
-- ১৫০১–২০০০ (প্রতিটিতে ৫০-ধাপের ১০টি প্ল্যান)। আগের টিয়ার-ভিত্তিক ৯টি গ্রুপ
-- (Starter … Max) খালি হয়ে গেলে মুছে যায়। শুধু প্রদর্শন বদলায় - প্ল্যান,
-- দাম, সাবস্ক্রিপশন ও পেমেন্ট অপরিবর্তিত। আবার চালালেও ক্ষতি নেই।

INSERT INTO "plan_groups" ("name", "name_bn", "tagline", "tagline_bn", "accent_color", "sort_order", "service_package")
VALUES
  ('1-500', '১–৫০০ জন', 'Small institutions', 'ছোট প্রতিষ্ঠান', '#047857', 1, 'FULL'),
  ('501-1000', '৫০১–১০০০ জন', 'Medium institutions', 'মাঝারি প্রতিষ্ঠান', '#4338CA', 2, 'FULL'),
  ('1001-1500', '১০০১–১৫০০ জন', 'Large institutions', 'বড় প্রতিষ্ঠান', '#BE123C', 3, 'FULL'),
  ('1501-2000', '১৫০১–২০০০ জন', 'Very large institutions', 'অনেক বড় প্রতিষ্ঠান', '#334155', 4, 'FULL')
ON CONFLICT ("name") DO NOTHING;

-- Every FULL plan (trashed ones too, so a restore lands in the right group)
-- goes to the range of its student limit; above 2000 = the last range.
UPDATE "plans" AS p
SET "group_id" = g."id"
FROM "plan_groups" AS g
WHERE p."service_package" = 'FULL'
  AND p."student_limit" > 0
  AND g."name" = CASE
    WHEN p."student_limit" <= 500 THEN '1-500'
    WHEN p."student_limit" <= 1000 THEN '501-1000'
    WHEN p."student_limit" <= 1500 THEN '1001-1500'
    ELSE '1501-2000'
  END
  AND p."group_id" IS DISTINCT FROM g."id";

-- The old tier groups, only once nothing points at them.
DELETE FROM "plan_groups" AS g
WHERE g."name" IN ('Starter', 'Basic', 'Standard', 'Plus', 'Pro', 'Large', 'Premium', 'Enterprise', 'Max')
  AND NOT EXISTS (SELECT 1 FROM "plans" AS p WHERE p."group_id" = g."id");
