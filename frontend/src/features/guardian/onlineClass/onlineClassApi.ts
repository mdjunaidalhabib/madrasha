import axios from "axios";
import { create } from "zustand";
import guardianApi from "../../../services/guardianApi";
import { getTenantSlugFromPath } from "../../../utils/tenantSlug";
import type {
  GuardianClassesResponse,
  GuardianJoinResponse,
  GuardianRecordingsResponse,
} from "./onlineClass.types";

/** Is the online-class feature in this institution's plan? `false` only after
 * the backend answered 403/404; unknown (undefined) shows the menu entry. */
type FeatureState = {
  available: Record<string, boolean>;
  setAvailable: (slug: string, value: boolean) => void;
};

export const useOnlineClassFeature = create<FeatureState>()((set) => ({
  available: {},
  setAvailable: (slug, value) =>
    set((state) =>
      state.available[slug] === value
        ? state
        : { available: { ...state.available, [slug]: value } },
    ),
}));

export const useOnlineClassAvailable = () => {
  const slug = getTenantSlugFromPath();
  return useOnlineClassFeature((s) => s.available[slug]);
};

export const isFeatureUnavailable = (error: unknown) => {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  return status === 403 || status === 404;
};

export const apiErrorMessage = (error: unknown): string | null => {
  if (!axios.isAxiosError(error)) return null;
  const message = (error.response?.data as { message?: unknown } | undefined)?.message;
  return typeof message === "string" && message.trim() ? message : null;
};

const remember = (error: unknown) => {
  if (isFeatureUnavailable(error)) {
    useOnlineClassFeature.getState().setAvailable(getTenantSlugFromPath(), false);
  }
  throw error;
};

// The layout (menu probe), the dashboard card and the page all ask for the
// same list within a second of each other - share one in-flight request.
// In-memory only and short-lived; nothing is persisted or cached by the SW.
const SHARE_MS = 15_000;
const shared = new Map<string, { at: number; promise: Promise<GuardianClassesResponse> }>();

const emptyList = (): GuardianClassesResponse => ({ live: [], today: [], upcoming: [] });

export function fetchGuardianClasses(
  studentId: number,
  options: { fresh?: boolean } = {},
): Promise<GuardianClassesResponse> {
  const slug = getTenantSlugFromPath();
  const key = `${slug}:${studentId}`;
  const hit = shared.get(key);
  if (!options.fresh && hit && Date.now() - hit.at < SHARE_MS) return hit.promise;
  const promise = guardianApi
    .get(`/guardian/students/${studentId}/online-classes`, {
      silent: true,
    })
    .then((res) => {
      useOnlineClassFeature.getState().setAvailable(slug, true);
      const data = (res.data?.data ?? {}) as Partial<GuardianClassesResponse>;
      return {
        ...emptyList(),
        live: Array.isArray(data.live) ? data.live : [],
        today: Array.isArray(data.today) ? data.today : [],
        upcoming: Array.isArray(data.upcoming) ? data.upcoming : [],
      };
    })
    .catch((error) => {
      shared.delete(key);
      return remember(error);
    });
  shared.set(key, { at: Date.now(), promise });
  return promise;
}

export async function fetchGuardianRecordings(
  studentId: number,
  page: number,
): Promise<GuardianRecordingsResponse> {
  try {
    const res = await guardianApi.get(`/guardian/students/${studentId}/online-classes/recordings`, {
      params: { page },
      silent: true,
    });
    const data = (res.data?.data ?? {}) as Partial<GuardianRecordingsResponse>;
    return {
      items: Array.isArray(data.items) ? data.items : [],
      total: Number(data.total) || 0,
    };
  } catch (error) {
    return remember(error);
  }
}

export async function joinGuardianClass(
  studentId: number,
  classId: number,
): Promise<GuardianJoinResponse> {
  const res = await guardianApi.post(
    `/guardian/students/${studentId}/online-classes/${classId}/join`,
    {},
    { silent: true },
  );
  // Joining records attendance - the next list read must not reuse a stale copy.
  shared.clear();
  return res.data?.data as GuardianJoinResponse;
}
