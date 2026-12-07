-- ডকুমেন্ট টেমপ্লেট ফিচার (লাইব্রেরি/ডিজাইনার) সম্পূর্ণ বাদ - সব ডকুমেন্ট এখন কোডে লেখা
-- বিল্ট-ইন ডিজাইনে ছাপা হয়। টেবিল ও enum-গুলো মুছে ফেলা হচ্ছে (ডাটা ফেরত আসবে না)।
DROP TABLE IF EXISTS "tenant_document_defaults";
DROP TABLE IF EXISTS "document_template_versions";
DROP TABLE IF EXISTS "document_templates";

DROP TYPE IF EXISTS "DocumentTemplateVersionStatus";
DROP TYPE IF EXISTS "DocumentTemplateScope";
DROP TYPE IF EXISTS "DocumentType";
