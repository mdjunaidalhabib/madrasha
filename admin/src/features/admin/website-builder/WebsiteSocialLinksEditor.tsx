import { useState } from "react";
import { ArrowDown, ArrowUp, Check, ExternalLink, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { commonText, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { MAX_WEBSITE_SOCIAL_LINKS, WEBSITE_SOCIAL_PLATFORMS, normalizeWebsiteSocialUrl, type WebsiteSocialLink, type WebsiteSocialPlatform } from "@madrasha/shared-ui/src/website/socialLinks";

type DraftLink = WebsiteSocialLink & { _k: number };
let rowKey = 0;
const toDraft = (link: WebsiteSocialLink): DraftLink => ({ ...link, _k: ++rowKey });
const isEmptyLink = (link: WebsiteSocialLink) => !link.url.trim() && !link.label?.trim();

const platforms = Object.entries(WEBSITE_SOCIAL_PLATFORMS) as [WebsiteSocialPlatform, typeof WEBSITE_SOCIAL_PLATFORMS[WebsiteSocialPlatform]][];

function PlatformIcon({ platform, small = false }: { platform: WebsiteSocialPlatform; small?: boolean }) {
  const item = WEBSITE_SOCIAL_PLATFORMS[platform];
  const Icon = item.Icon;
  return <span style={{ background: item.background }} className={`inline-flex shrink-0 items-center justify-center rounded-lg text-white ${small ? "h-6 w-6" : "h-8 w-8"}`}><Icon size={small ? 12 : 16} aria-hidden="true" /></span>;
}

export default function WebsiteSocialLinksEditor({ values, onSave }: {
  values: WebsiteSocialLink[];
  onSave: (links: WebsiteSocialLink[]) => Promise<void>;
}) {
  const bn = useLang() === "bn";
  const c = useText(commonText);
  const tx = (bnText: string, enText: string) => bn ? bnText : enText;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DraftLink[]>([]);
  // Rows open for editing (by stable key). Existing links start read-only; each has its own pencil.
  const [openRows, setOpenRows] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const filledDraft: WebsiteSocialLink[] = draft.filter((link) => !isEmptyLink(link)).map(({ _k, ...link }) => link);
  const dirty = JSON.stringify(filledDraft) !== JSON.stringify(values);
  const fieldClass = "h-10 min-w-0 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-blue-950";
  const iconButton = "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800";

  const startEdit = () => {
    setDraft(values.map(toDraft));
    setOpenRows(new Set());
    setError("");
    setEditing(true);
  };
  const patch = (index: number, value: Partial<WebsiteSocialLink>) => {
    setDraft((previous) => previous.map((row, i) => i === index ? { ...row, ...value } : row));
    setError("");
  };
  const move = (index: number, direction: number) => {
    setDraft((previous) => {
      const next = [...previous];
      [next[index], next[index + direction]] = [next[index + direction], next[index]];
      return next;
    });
  };
  const toggleRow = (key: number, open?: boolean) => setOpenRows((previous) => {
    const next = new Set(previous);
    if (open ?? !next.has(key)) next.add(key); else next.delete(key);
    return next;
  });
  const addRow = (platform: WebsiteSocialPlatform) => {
    const row = toDraft({ platform, url: "" });
    setDraft((previous) => [...previous, row]);
    toggleRow(row._k, true);
    setError("");
  };
  const addPlatform = (platform: WebsiteSocialPlatform) => {
    const empty = draft.find(isEmptyLink);
    if (empty) {
      setDraft((previous) => previous.map((link) => link._k === empty._k ? { ...link, platform } : link));
      toggleRow(empty._k, true);
      setError("");
    } else if (draft.length < MAX_WEBSITE_SOCIAL_LINKS) addRow(platform);
  };
  const save = async () => {
    const normalized = filledDraft.map((link) => ({ ...link, label: link.label?.trim() || "", url: normalizeWebsiteSocialUrl(link.url, link.platform) }));
    const invalid = draft.filter((link) => !isEmptyLink(link) && !normalizeWebsiteSocialUrl(link.url, link.platform));
    if (invalid.length) {
      setOpenRows((previous) => new Set([...previous, ...invalid.map((link) => link._k)]));
      setError(tx("প্রতিটি লিংকে সঠিক ওয়েব ঠিকানা দিন অথবা খালি সারিটি মুছে ফেলুন।", "Enter a valid web address for each link or delete the empty row."));
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(normalized as WebsiteSocialLink[]);
      setEditing(false);
    } catch {
      setError(tx("সংরক্ষণ হয়নি। আবার চেষ্টা করুন।", "Could not save. Please try again."));
    } finally { setSaving(false); }
  };

  return <div className="min-w-0 space-y-4">
    {!editing && <div className="flex justify-end">
      <button type="button" onClick={startEdit} title={tx("সম্পাদনা", "Edit social links")} aria-label={tx("সোশ্যাল লিংক সম্পাদনা", "Edit social links")} className={iconButton}><Pencil size={15} /></button>
    </div>}

    {!editing && <>
      {values.length === 0 ? <div className="rounded-xl border border-dashed border-slate-200 px-4 py-7 text-center dark:border-slate-700">
        <Link2 className="mx-auto mb-2 text-slate-400" size={24} />
        <p className="text-sm text-slate-500 dark:text-slate-400">{tx("প্রতিষ্ঠানের সোশ্যাল লিংক যোগ করুন", "Add your institution’s social links")}</p>
        <button type="button" onClick={startEdit} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400"><Plus size={15} />{tx("লিংক যোগ করুন", "Add a link")}</button>
      </div> : <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
        {values.map((link, index) => {
          const href = normalizeWebsiteSocialUrl(link.url, link.platform);
          return <div key={`${index}-${link.url}`} className="group flex min-w-0 items-center gap-3 rounded-xl border border-slate-100 p-3 transition hover:border-blue-200 hover:bg-blue-50/30 dark:border-slate-800 dark:hover:border-slate-600 dark:hover:bg-slate-800/40">
            <PlatformIcon platform={link.platform} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{link.label || WEBSITE_SOCIAL_PLATFORMS[link.platform].label}</p>
              <p dir="ltr" className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={link.url}>{link.url.replace(/^https?:\/\/(www\.)?/, "")}</p>
            </div>
            {href && <a href={href} target="_blank" rel="noopener noreferrer" className={iconButton} aria-label={`${tx("খুলুন", "Open")} ${link.label || WEBSITE_SOCIAL_PLATFORMS[link.platform].label}`}><ExternalLink size={15} /></a>}
          </div>;
        })}
      </div>}
    </>}

    {editing && <fieldset disabled={saving} className="min-w-0 space-y-4">
      <p className="text-xs text-slate-500 dark:text-slate-400">{tx("WhatsApp-এর নম্বর (01712345678 / +8801712345678), চ্যানেল বা গ্রুপ লিংক দিন। Facebook Page ও Facebook Group আলাদা করে বেছে সংশ্লিষ্ট লিংক দিন।", "Enter a WhatsApp number, channel or group link. Choose Facebook Page or Facebook Group and enter its link.")}</p>
      <div className="space-y-2">
        {draft.map((link, index) => {
          const platform = WEBSITE_SOCIAL_PLATFORMS[link.platform];
          const open = openRows.has(link._k);
          const name = link.label || platform.label;
          const editLabel = open ? tx("সম্পাদনা শেষ", "Done editing") : tx("সম্পাদনা", "Edit");
          return <div key={link._k} className={`min-w-0 rounded-xl border p-2.5 transition ${open ? "border-blue-200 bg-blue-50/30 dark:border-blue-900 dark:bg-slate-900" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"}`}>
            <div className="flex min-w-0 items-center gap-2.5">
              <PlatformIcon platform={link.platform} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{name}</p>
                {link.url.trim()
                  ? <p dir="ltr" className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={link.url}>{link.url.replace(/^https?:\/\/(www\.)?/, "")}</p>
                  : <p className="mt-0.5 truncate text-xs text-amber-600 dark:text-amber-400">{tx("লিংক দেওয়া হয়নি", "No link yet")}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button type="button" onClick={() => toggleRow(link._k)} aria-expanded={open} title={editLabel} aria-label={`${editLabel} ${name}`} className={`${iconButton} ${open ? "!bg-blue-100 !text-blue-700 dark:!bg-blue-950/60 dark:!text-blue-300" : ""}`}>{open ? <Check size={15} /> : <Pencil size={15} />}</button>
                <button type="button" disabled={index === 0} onClick={() => move(index, -1)} className={iconButton} aria-label={`${tx("উপরে নিন", "Move up")} ${index + 1}`}><ArrowUp size={15} /></button>
                <button type="button" disabled={index === draft.length - 1} onClick={() => move(index, 1)} className={iconButton} aria-label={`${tx("নিচে নিন", "Move down")} ${index + 1}`}><ArrowDown size={15} /></button>
                <button type="button" onClick={() => { setDraft((previous) => previous.filter((row) => row._k !== link._k)); toggleRow(link._k, false); setError(""); }} className={`${iconButton} hover:!bg-red-50 hover:!text-red-600 dark:hover:!bg-red-950/40`} aria-label={`${c.delete} ${index + 1}`}><Trash2 size={15} /></button>
              </div>
            </div>
            {open && <div className="mt-2.5 grid min-w-0 grid-cols-1 gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800 sm:grid-cols-[170px_minmax(0,1fr)_minmax(0,2fr)]">
              <select aria-label={tx("প্ল্যাটফর্ম", "Platform")} value={link.platform} onChange={(event) => patch(index, { platform: event.target.value as WebsiteSocialPlatform })} className="h-10 min-w-0 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-900 outline-none focus:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{platforms.map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}</select>
              <input className={fieldClass} value={link.label || ""} maxLength={80} aria-label={tx("নাম (ঐচ্ছিক)", "Name (optional)")} placeholder={tx("নাম (ঐচ্ছিক)", "Name (optional)")} onChange={(event) => patch(index, { label: event.target.value })} />
              <input className={fieldClass} autoFocus={!link.url} dir="ltr" type={link.platform === "whatsapp" ? "text" : "url"} value={link.url} maxLength={500} aria-label={`${platform.label} ${tx("লিংক", "link")}`} placeholder={platform.placeholder} onChange={(event) => patch(index, { url: event.target.value })} />
            </div>}
          </div>;
        })}
      </div>

      <button
        type="button"
        disabled={draft.length >= MAX_WEBSITE_SOCIAL_LINKS}
        onClick={() => addRow("other")}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm font-medium text-blue-600 transition hover:border-blue-400 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:text-blue-400 dark:hover:bg-blue-950/30"
      ><Plus size={16} />{draft.length ? tx("আরেকটি লিংক যোগ করুন", "Add another link") : tx("লিংক যোগ করুন", "Add a link")}</button>

      <div className="flex flex-wrap gap-1" aria-label={tx("প্ল্যাটফর্ম বেছে যোগ করুন", "Choose a platform to add")}>
        {platforms.map(([key, item]) => <button key={key} type="button" disabled={filledDraft.length >= MAX_WEBSITE_SOCIAL_LINKS} onClick={() => addPlatform(key)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"><item.Icon size={11} /><span>{key === "other" ? tx("অন্যান্য", "Other") : item.label}</span><Plus size={10} className="text-slate-400" /></button>)}
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 dark:bg-red-950/30 dark:text-red-400">{error}</p>}
      {/* Pinned action bar: stays at the bottom of the screen while scrolling the list (esp. on mobile). */}
      <div className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex items-center justify-end gap-2 rounded-xl border border-slate-200 bg-white/95 p-2 shadow-[0_-6px_20px_-12px_rgba(15,23,42,0.3)] backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 sm:p-3">
        <div className="flex flex-1 gap-2 sm:flex-none">
          <Button type="button" variant="secondary" className="h-10 min-w-0 flex-1 whitespace-nowrap !px-3 !py-0 sm:flex-none sm:!px-4" onClick={() => { setEditing(false); setError(""); }}>{c.cancel}</Button>
          <Button type="button" className="h-10 min-w-0 flex-1 whitespace-nowrap !px-3 !py-0 sm:flex-none sm:!px-4" disabled={!dirty} onClick={save}><Check size={15} />{saving ? c.saving : c.save}</Button>
        </div>
      </div>
    </fieldset>}
  </div>;
}
