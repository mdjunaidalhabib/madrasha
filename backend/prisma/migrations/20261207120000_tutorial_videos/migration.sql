-- টিউটোরিয়াল ভিডিও (YouTube) - সুপার অ্যাডমিন যোগ করেন, সব প্রতিষ্ঠানের অ্যাডমিন
-- প্যানেলে "টিউটোরিয়াল ভিডিও" পেজ ও প্রতিটি পেজের "ভিডিও গাইড" বাটনে দেখা যায়।
CREATE TABLE "tutorial_videos" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "title_en" VARCHAR(200),
    "description" TEXT,
    "description_en" TEXT,
    "youtube_id" VARCHAR(20) NOT NULL,
    "module" VARCHAR(40) NOT NULL,
    "page_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "institution_types" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "duration_sec" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutorial_videos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tutorial_videos_is_active_sort_order_idx" ON "tutorial_videos"("is_active", "sort_order");
