import { useState } from "react";
import { Printer, Wallet } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import Badge from "@madrasha/shared-ui/src/components/ui/Badge";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { formatCurrency, formatDate, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useTeacherAuthStore } from "../../store/teacherAuthStore";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { useGuardianBrand } from "../guardian/useGuardianBrand";
import { teacherPortalText } from "./teacherPortal.text";
import type { Payslip } from "./teacherPortal.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";

type SlipDetail = Payslip & {
  teacher?: { name?: string | null; nameBn?: string | null; designation?: string | null; phone?: string | null } | null;
  teacherName?: string | null;
  designation?: string | null;
  items?: Array<{ label: string; amount: number | string; kind?: "allowance" | "deduction" }>;
  note?: string | null;
};

const esc = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const net = (slip: Payslip) => slip.netAmount ?? slip.net ?? 0;

export default function TeacherPayslipsPage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const brand = useGuardianBrand(useTenantSlug());
  const teacher = useTeacherAuthStore((s) => s.teacher);
  const { data, loading, error, reload } = useTeacherQuery<Payslip[]>("/teacher-portal/payslips", undefined, true);
  const [openId, setOpenId] = useState<number | null>(null);
  const detail = useTeacherQuery<SlipDetail>(openId ? `/teacher-portal/payslips/${openId}` : null);
  const slip = openId ? detail.data : null;
  const slips = data || [];

  const monthLabel = (month: string) => {
    const [y, m] = String(month).split("-").map(Number);
    if (!y || !m) return localizeDigits(month, lang);
    return formatDate(new Date(y, m - 1, 1), lang, { month: "long", year: "numeric" });
  };
  const money = (v: number | string | undefined | null) => formatCurrency(Number(v || 0), lang);

  const printSlip = (s: SlipDetail) => {
    const name = s.teacher?.nameBn || s.teacher?.name || s.teacherName || teacher?.name || "";
    const designation = s.teacher?.designation || s.designation || teacher?.designation || "";
    const rows: Array<[string, string]> = [
      [t.basicSalary, money(s.basicSalary)],
      ...(s.items?.length
        ? s.items.map((i) => [i.label, `${i.kind === "deduction" ? "− " : ""}${money(i.amount)}`] as [string, string])
        : ([
            [t.allowances, money(s.allowances)],
            [t.deductions, `− ${money(s.deductions)}`],
          ] as Array<[string, string]>)),
    ];
    const html = `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(t.payslipTitle(monthLabel(s.month)))}</title>
<style>body{font-family:Kalpurush,"Noto Sans Bengali",sans-serif;margin:24px;color:#111}h1{font-size:22px;margin:0}h2{font-size:17px;margin:4px 0 16px;font-weight:600}
.head{text-align:center;border-bottom:2px solid #333;padding-bottom:10px;margin-bottom:14px}table{width:100%;border-collapse:collapse;font-size:15px}
td{border:1px solid #999;padding:8px}td:last-child{text-align:right}.total td{font-weight:700;background:#f2f2f2}.meta{font-size:15px;margin-bottom:12px;line-height:1.7}
.sign{margin-top:60px;display:flex;justify-content:flex-end}.sign span{border-top:1px solid #333;padding-top:4px;min-width:180px;text-align:center}</style></head>
<body><div class="head"><h1>${esc(brand?.name || "")}</h1>${brand?.address ? `<div>${esc(brand.address)}</div>` : ""}<h2>${esc(t.payslipTitle(monthLabel(s.month)))}</h2></div>
<div class="meta">${esc(t.name)}: <b>${esc(name)}</b>${designation ? `<br>${esc(t.designation)}: ${esc(designation)}` : ""}<br>${esc(t.status)}: ${esc(t.payStatus[s.status] || s.status)}${
      s.paidAt ? `<br>${esc(t.paidAt)}: ${esc(formatDate(s.paidAt, lang))}` : ""
    }</div>
<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}<tr class="total"><td>${esc(t.netSalary)}</td><td>${esc(money(net(s)))}</td></tr></table>
<div class="sign"><span>${esc(lang === "bn" ? "কর্তৃপক্ষের স্বাক্ষর" : "Authorised signature")}</span></div>
<script>window.onload=function(){window.print();}</script></body></html>`;
    const w = window.open("", "_blank", "width=720,height=900");
    if (!w) return;
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t.payslips} subtitle={t.payslipsSubtitle} />
      {error && <LoadError onRetry={() => void reload()} />}
      {loading && <LoadingBlock />}
      {!loading && !error && slips.length === 0 && <EmptyState title={t.noPayslips} />}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {slips.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setOpenId(s.id)}
            className="flex items-center gap-4 rounded-2xl border bg-white p-4 text-start shadow-sm transition hover:border-emerald-300 hover:shadow-md"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <Wallet size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900">{monthLabel(s.month)}</span>
              <span className="block text-sm text-slate-500">
                {t.netSalary}: <strong className="text-slate-800">{money(net(s))}</strong>
              </span>
            </span>
            <Badge tone={s.status === "PAID" ? "green" : "yellow"}>{t.payStatus[s.status] || s.status}</Badge>
          </button>
        ))}
      </div>

      <Modal
        open={openId !== null}
        onClose={() => setOpenId(null)}
        title={slip ? t.payslipTitle(monthLabel(slip.month)) : t.payslips}
        maxWidthClassName="max-w-md"
      >
        {detail.loading || !slip ? (
          detail.error ? <LoadError onRetry={() => void detail.reload()} /> : <LoadingBlock />
        ) : (
          <div className="space-y-4">
            <dl className="divide-y rounded-xl border text-sm">
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-slate-500">{t.basicSalary}</dt>
                <dd className="font-medium">{money(slip.basicSalary)}</dd>
              </div>
              {slip.items?.length ? (
                slip.items.map((item, index) => (
                  <div key={index} className="flex justify-between px-4 py-2.5">
                    <dt className="text-slate-500">{item.label}</dt>
                    <dd className={item.kind === "deduction" ? "text-rose-600" : ""}>
                      {item.kind === "deduction" ? "− " : ""}
                      {money(item.amount)}
                    </dd>
                  </div>
                ))
              ) : (
                <>
                  <div className="flex justify-between px-4 py-2.5">
                    <dt className="text-slate-500">{t.allowances}</dt>
                    <dd>{money(slip.allowances)}</dd>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <dt className="text-slate-500">{t.deductions}</dt>
                    <dd className="text-rose-600">− {money(slip.deductions)}</dd>
                  </div>
                </>
              )}
              <div className="flex justify-between bg-slate-50 px-4 py-3 text-base">
                <dt className="font-bold">{t.netSalary}</dt>
                <dd className="font-bold text-emerald-700">{money(net(slip))}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
              <Badge tone={slip.status === "PAID" ? "green" : "yellow"}>{t.payStatus[slip.status] || slip.status}</Badge>
              {slip.paidAt && (
                <span>
                  {t.paidAt}: {formatDate(slip.paidAt, lang)}
                </span>
              )}
            </div>
            <Button onClick={() => printSlip(slip)} className="w-full">
              <Printer size={16} className="me-2 inline" />
              {t.print}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
