import type { InstitutionInfo } from "../../shared/utils/institution.util";
export interface LoginCredentials {
  email: string;
  password: string;
  madrasaId: number;
  /** Best-effort label (User-Agent header) stored on the issued refresh token. */
  deviceInfo?: string | null;
  /** Stable per-device id (cookie) - a device keeps at most one session. */
  deviceId?: string | null;
  /** Client IP - stored on the session for the device list. */
  ipAddress?: string | null;
}

export interface UnlockCredentials {
  userId: number;
  madrasaId: number;
  password: string;
}

export interface AuthenticatedUserSummary {
  id: number;
  madrasa_id: number;
  name: string;
  email: string;
  role_id: number;
  role_key: string;
  role_label: string;
  mobile?: string | null;
  photo_url?: string | null;
}

export interface LoginResult {
  token: string;
  /** Raw refresh token, valid once - the browser client should rely on the
   * httpOnly cookie set alongside this response instead of storing it. */
  refreshToken: string;
  user: AuthenticatedUserSummary;
  permissions: string[];
  modules: string[];
  /** Display name of the madrasa logged into - lets the frontend's "saved
   * device login" switcher show the institution's real name instead of just
   * the slug/code the user typed in. */
  madrasa_name: string;
  institution: InstitutionInfo;
  /** "FULL" | "WEBSITE_ONLY" - same as institution.service_package. */
  service_package: string;
}

export interface RefreshTokenResult {
  token: string;
  refreshToken: string;
}

export interface ActiveSession {
  id: number;
  device_info: string | null;
  ip_address: string | null;
  city: string | null;
  country: string | null;
  created_at: Date;
  last_active_at: Date | null;
  expires_at: Date;
  is_current: boolean;
}

export interface MyProfile {
  id: number;
  name: string;
  email: string;
  mobile: string | null;
  photo_url: string | null;
  role_key: string;
  role_label: string;
  permissions: string[];
  modules: string[];
  institution: InstitutionInfo;
  /** "FULL" | "WEBSITE_ONLY" - same as institution.service_package. */
  service_package: string;
}

export interface UpdateMyProfileInput {
  name?: string;
  mobile?: string;
  photo_url?: string;
}
