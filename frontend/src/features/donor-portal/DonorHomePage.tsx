import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, HandCoins, History, MapPin, Tag, UserRound } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { useDonorConfig, useDonorMembers } from "./donorPortalHooks";
import { donorPortalText } from "./donorPortal.text";
import { DonorEmpty, DonorSkeleton } from "./DonorUi";
import { day, donorBase, money } from "./donorPortalUtils";
import type { DonorMemberCard } from "./donorPortal.types";

const selectedKey = (slug: string) => `donorPortalSelected:${slug}`;

export default function DonorHomePage() {
  const t = useText(donorPortalText);
  const lang = useLang();
  const slug = useTenantSlug();
  const base = donorBase(slug);
  const config = useDonorConfig();
  const members = useDonorMembers();
  const [selected, setSelected] = useState<number | null>(() => {
    try {
      const saved = Number(sessionStorage.getItem(selectedKey(slug)));
      return Number.isInteger(saved) && saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (selected) sessionStorage.setItem(selectedKey(slug), String(selected));
    } catch {
      // ignore
    }
  }, [selected, slug]);

  if (!members) return <DonorSkeleton rows={2} />;
  if (members.length === 0) return <DonorEmpty title={t.noMembers} hint={t.noMembersHint} />;

  const member = members.find((m) => m.memberNo === selected) ?? members[0];

  return (
    <div className="space-y-5">
      {members.length > 1 && (
        <section aria-label={t.selectMember}>
          <p className="mb-2 text-sm font-semibold text-slate-600">{t.membersOnPhone(localizeDigits(members.length, lang))}</p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist">
            {members.map((m) => {
              const active = m.memberNo === member.memberNo;
              return (
                <button
                  key={m.memberNo}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelected(m.memberNo)}
                  className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${active ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}
                >
                  <UserRound size={16} />
                  <span className="max-w-[12rem] truncate">{m.name}</span>
                  <span className={active ? "text-emerald-100" : "text-slate-400"}>#{localizeDigits(m.memberNo, lang)}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <MemberCard member={member} base={base} canPay={config?.allowOnlineClaim !== false} />
    </div>
  );
}

function MemberCard({ member, base, canPay }: { member: DonorMemberCard; base: string; canPay: boolean }) {
  const t = useText(donorPortalText);
  const lang = useLang();
  const due = Number(member.totalDue) || 0;
  const advance = Number(member.advanceBalance) || 0;
  const statusTone =
    member.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : member.status === "CANCELLED" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600";

  return (
    <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-4 p-5">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-emerald-50 text-emerald-700">
          {member.photoUrl ? <img src={member.photoUrl} alt="" className="h-full w-full object-cover" /> : <UserRound size={30} />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-bold text-slate-900">{member.name}</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {t.memberNo}: <strong className="text-slate-700">{localizeDigits(member.memberNo, lang)}</strong>
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
            <span className={`rounded-full px-2.5 py-1 ${statusTone}`}>{t.memberStatus[member.status] || member.status}</span>
            {member.type && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700">
                <Tag size={12} />
                {member.type.name}
              </span>
            )}
            {member.area && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">
                <MapPin size={12} />
                {member.area.name}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className={`mx-5 rounded-2xl px-5 py-5 text-center ${due > 0 ? "bg-rose-50" : advance > 0 ? "bg-blue-50" : "bg-emerald-50"}`}>
        {due > 0 ? (
          <>
            <p className="text-sm font-semibold text-rose-700">{t.totalDue}</p>
            <p className="mt-1 text-4xl font-extrabold text-rose-700">{money(due, lang)}</p>
          </>
        ) : advance > 0 ? (
          <>
            <p className="text-sm font-semibold text-blue-700">{t.advance}</p>
            <p className="mt-1 text-4xl font-extrabold text-blue-700">{money(advance, lang)}</p>
          </>
        ) : (
          <p className="py-2 text-xl font-bold text-emerald-700">{t.noDue}</p>
        )}
        {due > 0 && advance > 0 && (
          <p className="mt-2 text-sm font-semibold text-blue-700">
            {t.advance}: {money(advance, lang)}
          </p>
        )}
      </div>

      <dl className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-2xl bg-slate-50 p-4">
          <HandCoins className="mt-0.5 shrink-0 text-emerald-600" size={20} />
          <div>
            <dt className="text-sm text-slate-500">{t.pledge}</dt>
            <dd className="text-base font-bold text-slate-900">
              {member.pledge
                ? `${money(member.pledge.amount, lang)} ${t.perFrequency[member.pledge.frequency] || ""}`
                : t.noPledge}
            </dd>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-2xl bg-slate-50 p-4">
          <CalendarCheck className="mt-0.5 shrink-0 text-emerald-600" size={20} />
          <div>
            <dt className="text-sm text-slate-500">{t.lastPaid}</dt>
            <dd className="text-base font-bold text-slate-900">{member.lastPaidOn ? day(member.lastPaidOn, lang) : t.neverPaid}</dd>
          </div>
        </div>
      </dl>

      <div className={`grid gap-3 border-t border-slate-100 p-5 ${canPay ? "grid-cols-2" : "grid-cols-1"}`}>
        {canPay && (
          <Link
            to={`${base}/m/${member.memberNo}/pay`}
            className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-bold text-white shadow-sm hover:bg-emerald-700"
          >
            <HandCoins size={20} />
            {t.payNow}
          </Link>
        )}
        <Link
          to={`${base}/m/${member.memberNo}`}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-base font-bold text-slate-800 hover:bg-slate-50"
        >
          <History size={20} />
          {t.history}
        </Link>
      </div>
    </article>
  );
}
