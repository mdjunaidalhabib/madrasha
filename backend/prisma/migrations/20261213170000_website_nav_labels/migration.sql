-- পাবলিক ওয়েবসাইটের মেনুর নিজস্ব নাম { home?, about?, muhtamim?, ... }। Additive: নতুন nullable কলাম।
ALTER TABLE "website_settings" ADD COLUMN "nav_labels" JSONB;
