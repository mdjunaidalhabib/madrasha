export interface TutorialVideoInputDto {
  /** Any YouTube link (or bare id) - the id is extracted server-side. */
  youtube_url?: string;
  title?: string;
  title_en?: string | null;
  description?: string | null;
  description_en?: string | null;
  module?: string;
  page_keys?: string[];
  institution_types?: string[];
  duration_sec?: number | null;
  is_active?: boolean;
}

export interface TutorialVideoDto {
  id: number;
  youtube_id: string;
  title: string;
  title_en: string | null;
  description: string | null;
  description_en: string | null;
  module: string;
  page_keys: string[];
  institution_types: string[];
  duration_sec: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** What a tenant admin sees - inactive rows never leave the server. */
export type TenantTutorialVideoDto = Omit<TutorialVideoDto, "is_active" | "institution_types" | "updated_at">;
