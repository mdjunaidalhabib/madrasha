import type { AxiosRequestConfig } from "axios";
import api from "./api";

export type QrResultKind = "present" | "late" | "checkout" | "already" | "not_enrolled" | "inactive" | "invalid";

export interface QrPerson {
  type: "STUDENT" | "TEACHER" | "STAFF";
  name: string;
  name_en: string | null;
  image: string | null;
  class_name: string | null;
  roll: number | null;
  registration_no: number | null;
  designation: string | null;
}

export interface QrScanResponse {
  result: QrResultKind;
  person: QrPerson | null;
  check_in_at?: string | null;
  check_out_at?: string | null;
  scanned_at?: string;
  sms_enqueued?: number;
}

export interface QrScanBody {
  code: string;
  scanned_at?: string;
  client_event_id?: string;
}

const BASE = "/attendance-qr";

export const scanQr = async (body: QrScanBody): Promise<QrScanResponse> => {
  const res = await api.post(`${BASE}/scan`, body, { silent: true } as AxiosRequestConfig);
  return res.data?.data as QrScanResponse;
};

export interface QrTokenRow {
  type: "STUDENT" | "TEACHER" | "STAFF";
  id: number;
  token: string;
}

/** Signed QR values to print on ID cards (max 500 per call). */
export const fetchQrTokens = async (people: { type: QrTokenRow["type"]; id: number }[]): Promise<QrTokenRow[]> => {
  const res = await api.post(`${BASE}/tokens`, { people });
  return (res.data?.data ?? []) as QrTokenRow[];
};
