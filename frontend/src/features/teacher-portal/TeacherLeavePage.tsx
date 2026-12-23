import { useState } from "react";
import teacherPortalApi from "../../services/teacherPortalApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Badge, { type BadgeTone } from "@madrasha/shared-ui/src/components/ui/Badge";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { formatDate, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { teacherPortalText } from "./teacherPortal.text";
import type { LeaveItem } from "./teacherPortal.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError } from "./TeacherUi";

const LEAVE_TYPES = ["sick", "family", "travel", "other"] as const;
const STATUS_TONE: Record<LeaveItem["status"], BadgeTone> = {
  PENDING: "yellow",
  APPROVED: "green",
  REJECTED: "red",
  CANCELLED: "slate",
};

const localDate = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function TeacherLeavePage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const toast = useToastStore();
  const confirm = useConfirmStore((s) => s.show);
  const { data, loading, error, reload } = useTeacherQuery<LeaveItem[] | { items?: LeaveItem[] }>("/teacher-portal/leaves");
  const items: LeaveItem[] = Array.isArray(data) ? data : data?.items || [];
  const [saving, setSaving] = useState(false);
  const [fromDate, setFromDate] = useState(localDate());
  const [toDate, setToDate] = useState(localDate());
  const [leaveType, setLeaveType] = useState<(typeof LEAVE_TYPES)[number]>("sick");
  const [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);

  const handleSubmit = async () => {
    if (!fromDate || !toDate || !reason.trim()) {
      setInvalid(true);
      toast.push("error", t.fillAllFields);
      return;
    }
    if (fromDate > toDate) {
      toast.push("error", t.invalidRange);
      return;
    }
    setSaving(true);
    try {
      await teacherPortalApi.post("/teacher-portal/leaves", {
        from_date: fromDate,
        to_date: toDate,
        leave_type: leaveType,
        type: leaveType,
        reason: reason.trim(),
      });
      toast.push("success", t.leaveSubmitted);
      setReason("");
      setInvalid(false);
      await reload();
    } catch {
      // handled by the interceptor
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = (item: LeaveItem) =>
    confirm({
      title: t.cancelLeaveTitle,
      message: t.cancelLeaveMessage,
      confirmText: t.cancelRequest,
      danger: true,
      onConfirm: async () => {
        try {
          await teacherPortalApi.post(`/teacher-portal/leaves/${item.id}/cancel`);
          toast.push("success", t.leaveCancelled);
          await reload();
        } catch {
          // handled by the interceptor
        }
      },
    });

  const fmt = (date: string) => formatDate(`${String(date).slice(0, 10)}T00:00:00`, lang);

  return (
    <div className="space-y-6">
      <PageHeader title={t.leave} subtitle={t.leaveSubtitle} />
      <div className="rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-bold text-slate-900">{t.applyLeave}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">{t.fromDate}</span>
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                if (e.target.value && toDate < e.target.value) setToDate(e.target.value);
              }}
              invalid={invalid && !fromDate}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">{t.toDate}</span>
            <Input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) => setToDate(e.target.value)}
              invalid={invalid && !toDate}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">{t.leaveType}</span>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as (typeof LEAVE_TYPES)[number])}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
            >
              {LEAVE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t.leaveTypes[type]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="mt-4 block text-sm">
          <span className="mb-1 block font-medium text-slate-700">{t.reason}</span>
          <textarea
            value={reason}
            maxLength={500}
            rows={3}
            placeholder={t.reasonPlaceholder}
            onChange={(e) => setReason(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-sm outline-none ${
              invalid && !reason.trim()
                ? "border-red-500 focus:ring-2 focus:ring-red-500/40"
                : "border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
            }`}
          />
        </label>
        <div className="mt-4 flex justify-end">
          <Button onClick={handleSubmit} disabled={saving} className="w-full sm:w-auto">
            {saving ? t.submitting : t.submitLeave}
          </Button>
        </div>
      </div>

      {error && <LoadError onRetry={() => void reload()} />}
      <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="border-b px-5 py-4">
          <h2 className="text-lg font-bold text-slate-900">{t.myRequests}</h2>
        </div>
        <ul className="divide-y">
          {!loading && items.length === 0 && <li className="px-5 py-6 text-center text-slate-400">{t.noLeaves}</li>}
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-slate-800">
                    {fmt(item.from_date)}
                    {item.to_date !== item.from_date ? ` - ${fmt(item.to_date)}` : ""}
                  </p>
                  <Badge tone={STATUS_TONE[item.status] || "slate"}>{t.leaveStatus[item.status] || item.status}</Badge>
                </div>
                <p className="text-xs text-slate-500">
                  {t.leaveTypes[item.leave_type] || item.leave_type}
                  {item.days ? ` · ${t.workingDays(localizeDigits(item.days, lang))}` : ""}
                </p>
                <p className="whitespace-pre-line text-sm text-slate-700">{item.reason}</p>
                {item.review_note && (
                  <p className="text-xs text-slate-500">
                    {t.reviewNote}: {item.review_note}
                  </p>
                )}
              </div>
              {item.status === "PENDING" && (
                <Button variant="secondary" className="self-start px-3 py-1.5 text-xs" onClick={() => handleCancel(item)}>
                  {t.cancelRequest}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
