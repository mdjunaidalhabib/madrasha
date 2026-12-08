import { cachedGet } from "./api";

/** Super-admin managed YouTube tutorial (GET /dashboard/tutorial-videos). */
export type TutorialVideo = {
  id: number;
  youtube_id: string;
  title: string;
  title_en: string | null;
  description: string | null;
  description_en: string | null;
  module: string;
  page_keys: string[];
  duration_sec: number | null;
  created_at: string;
};

const TUTORIAL_TTL_MS = 5 * 60 * 1000;

export async function getTutorialVideos(): Promise<TutorialVideo[]> {
  const res = await cachedGet<{ data: TutorialVideo[] }>("/dashboard/tutorial-videos", undefined, TUTORIAL_TTL_MS);
  return Array.isArray(res.data?.data) ? res.data.data : [];
}
