-- হোমপেজ সেকশনের ক্রম (অ্যাডমিন → ওয়েবসাইট → সাধারণ → সেকশনের ক্রম)।
-- NULL = ডিফল্ট ক্রম; বিদ্যমান কোনো ডেটা বদলায় না।
ALTER TABLE "website_settings" ADD COLUMN IF NOT EXISTS "section_order" JSONB;
