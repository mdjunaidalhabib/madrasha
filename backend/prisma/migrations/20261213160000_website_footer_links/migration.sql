-- ফুটারের "প্রয়োজনীয় লিংক" (শিরোনাম, সাইটের সেকশন লিংক দেখানো, নিজের লিংক)। Additive: নতুন nullable কলাম।
ALTER TABLE "website_settings" ADD COLUMN "footer_links" JSONB;
