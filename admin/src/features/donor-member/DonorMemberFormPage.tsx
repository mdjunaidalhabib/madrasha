import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, RefreshCw, Settings2 } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import PhotoPicker from "../../components/photo/PhotoPicker";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import {
  DONOR_FREQUENCIES,
  DONOR_STATUSES,
  type DonorArea,
  type DonorCollector,
  type DonorFrequency,
  type DonorMemberBody,
  type DonorMemberStatus,
  type DonorMemberType,
} from "./donorMember.types";
import { currentMonthDhaka, isValidPhone, toAsciiNumber, todayDhaka } from "./donorMemberFormat";
import { btn, EmptyPanel, field, FormField, PageHeading, panel, SelectField, Spinner, ToggleSwitch, useDonorPerms } from "./components/DonorBits";

type FormState = {
  memberNo: string;
  typeId: string;
  name: string;
  phone: string;
  altPhone: string;
  address: string;
  /** Area id as string; "" = none. Legacy id-less areas keep their name in `area`. */
  areaId: string;
  area: string;
  collectorId: string;
  photoUrl: string;
  referenceName: string;
  joinDate: string;
  status: DonorMemberStatus;
  smsOptIn: boolean;
  note: string;
  pledgeAmount: string;
  pledgeFrequency: DonorFrequency;
  pledgeStart: string;
};

const emptyForm = (): FormState => ({
  memberNo: "",
  typeId: "",
  name: "",
  phone: "",
  altPhone: "",
  address: "",
  areaId: "",
  area: "",
  collectorId: "",
  photoUrl: "",
  referenceName: "",
  joinDate: todayDhaka(),
  status: "ACTIVE",
  smsOptIn: true,
  note: "",
  pledgeAmount: "",
  pledgeFrequency: "MONTHLY",
  pledgeStart: currentMonthDhaka(),
});

type Errors = Partial<Record<"memberNo" | "name" | "phone" | "altPhone" | "pledgeAmount", string>>;

const nullIfBlank = (value: string) => (value.trim() ? value.trim() : null);

export default function DonorMemberFormPage() {
  const t = useText(donorMemberText);
  const f = t.form;
  const o = useText(donorOpsText);
  const lang = useLang();
  const navigate = useNavigate();
  const { canManage } = useDonorPerms();
  const { memberNo: memberNoParam } = useParams();
  const editNo = memberNoParam ? Number(memberNoParam) : null;
  const isEdit = editNo !== null;

  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<Errors>({});
  const [types, setTypes] = useState<DonorMemberType[]>([]);
  const [areas, setAreas] = useState<DonorArea[]>([]);
  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  // Once the user picks a collector by hand, changing the area no longer overrides it.
  const [collectorTouched, setCollectorTouched] = useState(false);
  const [newArea, setNewArea] = useState<string | null>(null);
  const [creatingArea, setCreatingArea] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  // Once the user types a start month by hand, the join date stops driving it.
  const [startTouched, setStartTouched] = useState(false);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key in errors) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const load = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [typeList, areaList, collectorList] = await Promise.all([
        donorMemberApi.types().catch(() => [] as DonorMemberType[]),
        donorMemberApi.areas().catch(() => [] as DonorArea[]),
        donorMemberApi.collectors().catch(() => [] as DonorCollector[]),
      ]);
      setTypes(typeList);
      setAreas(areaList);
      setCollectors(collectorList);
      if (isEdit && editNo) {
        const m = await donorMemberApi.get(editNo);
        setForm({
          memberNo: String(m.memberNo),
          typeId: m.typeId ? String(m.typeId) : m.type ? String(m.type.id) : "",
          name: m.name || "",
          phone: m.phone || "",
          altPhone: m.altPhone || "",
          address: m.address || "",
          areaId: String(m.areaId || areaList.find((a) => a.id && a.name === m.area)?.id || ""),
          area: m.area || "",
          collectorId: m.collectorId ? String(m.collectorId) : "",
          photoUrl: m.photoUrl || "",
          referenceName: m.referenceName || "",
          joinDate: (m.joinDate || "").slice(0, 10),
          status: m.status,
          smsOptIn: m.smsOptIn,
          note: m.note || "",
          pledgeAmount: m.currentPledge ? String(m.currentPledge.amount) : "",
          pledgeFrequency: m.currentPledge?.frequency || "MONTHLY",
          pledgeStart: m.currentPledge?.startMonth || currentMonthDhaka(),
        });
        setCollectorTouched(!!m.collectorId);
      } else {
        const next = await donorMemberApi.nextNo().catch(() => 0);
        setForm((prev) => ({ ...prev, memberNo: next ? String(next) : prev.memberNo }));
      }
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editNo]);

  // Inactive types stay selectable for a member that already has one.
  const typeOptions = useMemo(
    () => types.filter((type) => type.isActive || String(type.id) === form.typeId),
    [types, form.typeId],
  );

  const pickType = (value: string) => {
    set("typeId", value);
    if (isEdit) return;
    const type = types.find((item) => String(item.id) === value);
    if (type) {
      setForm((prev) => ({
        ...prev,
        typeId: value,
        pledgeAmount: type.defaultAmount ? String(type.defaultAmount) : prev.pledgeAmount,
        pledgeFrequency: type.frequency,
      }));
      setErrors((prev) => ({ ...prev, pledgeAmount: undefined }));
    }
  };

  const areaOptions = useMemo(
    () => areas.filter((a) => a.id && (a.isActive || String(a.id) === form.areaId)),
    [areas, form.areaId],
  );
  const collectorOptions = useMemo(
    () => collectors.filter((c) => c.isActive || String(c.id) === form.collectorId),
    [collectors, form.collectorId],
  );

  const pickArea = (value: string) => {
    const picked = areas.find((a) => String(a.id) === value);
    setForm((prev) => ({
      ...prev,
      areaId: value,
      area: picked?.name || "",
      collectorId: !collectorTouched && picked?.defaultCollector ? String(picked.defaultCollector.id) : prev.collectorId,
    }));
  };

  const addArea = async () => {
    const name = (newArea || "").trim();
    if (!name) return;
    setCreatingArea(true);
    try {
      const created = await donorMemberApi.createArea({ name });
      setAreas((prev) => [...prev, created]);
      setForm((prev) => ({ ...prev, areaId: String(created.id), area: created.name }));
      setNewArea(null);
      useToastStore.getState().show(o.memberForm.areaCreated(created.name), "success");
    } catch {
      // interceptor toasts (duplicate name)
    } finally {
      setCreatingArea(false);
    }
  };

  const changeJoinDate = (value: string) => {
    set("joinDate", value);
    if (!isEdit && !startTouched && value) setForm((prev) => ({ ...prev, joinDate: value, pledgeStart: value.slice(0, 7) }));
  };

  const validate = (): Errors => {
    const next: Errors = {};
    if (!form.name.trim()) next.name = f.required;
    const no = toAsciiNumber(form.memberNo);
    if (form.memberNo.trim() && (!Number.isInteger(no) || no <= 0)) next.memberNo = f.invalidMemberNo;
    if (form.phone.trim() && !isValidPhone(form.phone)) next.phone = f.invalidPhone;
    if (form.altPhone.trim() && !isValidPhone(form.altPhone)) next.altPhone = f.invalidPhone;
    if (!isEdit && form.pledgeAmount.trim()) {
      const amount = toAsciiNumber(form.pledgeAmount);
      if (!Number.isFinite(amount) || amount < 0) next.pledgeAmount = f.invalidAmount;
    }
    return next;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    const body: DonorMemberBody = {
      memberNo: form.memberNo.trim() ? toAsciiNumber(form.memberNo) : undefined,
      typeId: form.typeId ? Number(form.typeId) : null,
      name: form.name.trim(),
      phone: nullIfBlank(localizeDigits(form.phone, "en")),
      altPhone: nullIfBlank(localizeDigits(form.altPhone, "en")),
      address: nullIfBlank(form.address),
      areaId: form.areaId ? Number(form.areaId) : null,
      // Legacy text only when no managed area is picked (backend auto-creates it).
      area: form.areaId ? undefined : nullIfBlank(form.area),
      collectorId: form.collectorId ? Number(form.collectorId) : null,
      photoUrl: nullIfBlank(form.photoUrl),
      referenceName: nullIfBlank(form.referenceName),
      joinDate: form.joinDate || null,
      status: form.status,
      smsOptIn: form.smsOptIn,
      note: nullIfBlank(form.note),
    };
    if (!isEdit && form.pledgeAmount.trim()) {
      body.pledge = {
        amount: toAsciiNumber(form.pledgeAmount),
        frequency: form.pledgeFrequency,
        startMonth: form.pledgeStart || currentMonthDhaka(),
      };
    }

    setSaving(true);
    try {
      const saved = isEdit && editNo ? await donorMemberApi.update(editNo, body) : await donorMemberApi.create(body);
      useToastStore.getState().show(isEdit ? f.updated : f.created, "success");
      navigate(`/donor-members/${saved.memberNo || body.memberNo || editNo}`, { replace: true });
    } catch {
      // the api interceptor already toasts the server's message
    } finally {
      setSaving(false);
    }
  };

  const backTo = isEdit ? `/donor-members/${editNo}` : "/donor-members";

  if (!canManage) return null;

  return (
    <div className="mx-auto w-full max-w-[960px] space-y-5 pb-8">
      <PageHeading title={isEdit ? f.editTitle : f.newTitle} subtitle={f.subtitle} backTo={backTo} backLabel={t.common.backToList} />

      {loading ? (
        <FormSkeleton />
      ) : loadError ? (
        <section className={panel}>
          <EmptyPanel
            icon={RefreshCw}
            title={isEdit ? t.common.notFound : t.common.loadFailed}
            action={
              <button type="button" className={btn.secondary} onClick={() => void load()}>
                <RefreshCw size={15} aria-hidden="true" />
                {t.common.retry}
              </button>
            }
          />
        </section>
      ) : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          <Section title={f.sections.identity}>
            <div className="grid gap-4 md:grid-cols-[auto_1fr]">
              <PhotoPicker value={form.photoUrl} onChange={(url) => set("photoUrl", url)} folder="misc" label={f.photo} layout="stack" />
              <div className="grid content-start gap-4 sm:grid-cols-2">
                <FormField label={f.memberNo} hint={isEdit ? undefined : f.memberNoHint} error={errors.memberNo}>
                  <input
                    className={`${field.input} ${errors.memberNo ? field.invalid : ""}`}
                    inputMode="numeric"
                    value={localizeDigits(form.memberNo, lang)}
                    onChange={(e) => set("memberNo", localizeDigits(e.target.value, "en").replace(/\D/g, ""))}
                  />
                </FormField>
                <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                  <span className="flex items-center justify-between gap-2">
                    {f.type}
                    <Link to="/donor-members/types" className="inline-flex items-center gap-1 text-xs font-normal text-teal-700 hover:underline dark:text-teal-300">
                      <Settings2 size={13} aria-hidden="true" />
                      {f.manageTypes}
                    </Link>
                  </span>
                  <SelectField value={form.typeId} onChange={pickType} ariaLabel={f.type}>
                    <option value="">{typeOptions.length ? f.typeNone : f.noTypesYet}</option>
                    {typeOptions.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name} — {t.common.frequency[type.frequency]}
                      </option>
                    ))}
                  </SelectField>
                  {!isEdit && <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{f.typeHint}</span>}
                </div>
                <FormField label={f.name} required error={errors.name} className="sm:col-span-2">
                  <input
                    className={`${field.input} ${errors.name ? field.invalid : ""}`}
                    value={form.name}
                    placeholder={f.namePlaceholder}
                    onChange={(e) => set("name", e.target.value)}
                    autoFocus={!isEdit}
                  />
                </FormField>
                <FormField label={f.referenceName}>
                  <input className={field.input} value={form.referenceName} onChange={(e) => set("referenceName", e.target.value)} />
                </FormField>
                <FormField label={f.joinDate}>
                  <input type="date" className={field.input} value={form.joinDate} onChange={(e) => changeJoinDate(e.target.value)} />
                </FormField>
              </div>
            </div>
          </Section>

          <Section title={f.sections.contact}>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={f.phone} error={errors.phone}>
                <input
                  className={`${field.input} ${errors.phone ? field.invalid : ""}`}
                  inputMode="tel"
                  value={form.phone}
                  onChange={(e) => set("phone", e.target.value)}
                />
              </FormField>
              <FormField label={f.altPhone} error={errors.altPhone}>
                <input
                  className={`${field.input} ${errors.altPhone ? field.invalid : ""}`}
                  inputMode="tel"
                  value={form.altPhone}
                  onChange={(e) => set("altPhone", e.target.value)}
                />
              </FormField>
              <div className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                <span className="flex items-center justify-between gap-2">
                  {f.area}
                  {newArea === null && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-xs font-normal text-teal-700 hover:underline dark:text-teal-300"
                      onClick={() => setNewArea("")}
                    >
                      <Plus size={13} aria-hidden="true" />
                      {o.areas.newInline}
                    </button>
                  )}
                </span>
                {newArea !== null ? (
                  <div className="flex gap-2">
                    <input
                      className={field.input}
                      autoFocus
                      maxLength={120}
                      value={newArea}
                      placeholder={o.areas.newInlinePlaceholder}
                      onChange={(e) => setNewArea(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void addArea();
                        }
                        if (e.key === "Escape") setNewArea(null);
                      }}
                    />
                    <button type="button" className={`${btn.soft} h-11`} disabled={!newArea.trim() || creatingArea} onClick={() => void addArea()}>
                      {creatingArea ? <Spinner /> : <Plus size={15} aria-hidden="true" />}
                      {o.areas.add2}
                    </button>
                    <button type="button" className={`${btn.outlineSm} h-11`} onClick={() => setNewArea(null)}>
                      {t.common.cancel}
                    </button>
                  </div>
                ) : (
                  <SelectField value={form.areaId} onChange={pickArea} ariaLabel={f.area}>
                    <option value="">{form.area && !form.areaId ? form.area : o.common.selectArea}</option>
                    {areaOptions.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </SelectField>
                )}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{o.memberForm.areaHint}</span>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                <span className="flex items-center justify-between gap-2">
                  {o.common.collector}
                  <Link to="/donor-members/collectors" className="inline-flex items-center gap-1 text-xs font-normal text-teal-700 hover:underline dark:text-teal-300">
                    <Settings2 size={13} aria-hidden="true" />
                    {o.memberForm.manageCollectors}
                  </Link>
                </span>
                <SelectField
                  value={form.collectorId}
                  onChange={(v) => {
                    setCollectorTouched(true);
                    set("collectorId", v);
                  }}
                  ariaLabel={o.common.collector}
                >
                  <option value="">{o.common.noCollector}</option>
                  {collectorOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectField>
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{o.memberForm.collectorHint}</span>
              </div>
              <FormField label={f.address} className="sm:col-span-2">
                <input className={field.input} value={form.address} onChange={(e) => set("address", e.target.value)} />
              </FormField>
            </div>
          </Section>

          <Section title={f.sections.pledge}>
            {isEdit ? (
              <p className="rounded-xl border border-teal-100 bg-teal-50/60 px-4 py-3 text-sm text-teal-900 dark:border-teal-900/50 dark:bg-teal-950/20 dark:text-teal-200">
                {f.pledgeEditHint}
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField label={f.pledgeAmount} error={errors.pledgeAmount}>
                  <input
                    className={`${field.input} ${errors.pledgeAmount ? field.invalid : ""}`}
                    inputMode="decimal"
                    value={localizeDigits(form.pledgeAmount, lang)}
                    onChange={(e) => set("pledgeAmount", localizeDigits(e.target.value, "en").replace(/[^\d.]/g, ""))}
                  />
                </FormField>
                <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                  <span>{f.pledgeFrequency}</span>
                  <SelectField value={form.pledgeFrequency} onChange={(v) => set("pledgeFrequency", v as DonorFrequency)} ariaLabel={f.pledgeFrequency}>
                    {DONOR_FREQUENCIES.map((freq) => (
                      <option key={freq} value={freq}>
                        {t.common.frequency[freq]}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <FormField label={f.pledgeStart} hint={f.pledgeStartHint}>
                  <input
                    type="month"
                    className={field.input}
                    value={form.pledgeStart}
                    onChange={(e) => {
                      setStartTouched(true);
                      set("pledgeStart", e.target.value);
                    }}
                  />
                </FormField>
              </div>
            )}
          </Section>

          <Section title={f.sections.other}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                <span>{f.status}</span>
                <SelectField value={form.status} onChange={(v) => set("status", v as DonorMemberStatus)} ariaLabel={f.status}>
                  {DONOR_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t.common.memberStatus[s]}
                    </option>
                  ))}
                </SelectField>
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{f.statusHint}</span>
              </div>
              <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{f.smsOptIn}</span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{f.smsOptInHint}</span>
                </span>
                <ToggleSwitch checked={form.smsOptIn} onChange={(v) => set("smsOptIn", v)} label={f.smsOptIn} />
              </div>
              <FormField label={f.note} className="sm:col-span-2">
                <textarea
                  className={`${field.input} h-auto min-h-[88px] py-2.5`}
                  value={form.note}
                  maxLength={500}
                  onChange={(e) => set("note", e.target.value)}
                />
              </FormField>
            </div>
          </Section>

          <div className="flex flex-wrap justify-end gap-2">
            <Link to={backTo} className={btn.secondary}>
              {t.common.cancel}
            </Link>
            <button type="submit" className={btn.primary} disabled={saving}>
              {saving && <Spinner light />}
              {saving ? t.common.saving : isEdit ? f.submitEdit : f.submitNew}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${panel} p-4 sm:p-5`}>
      <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
      {children}
    </section>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-5">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className={`${panel} space-y-4 p-5`}>
          <div className="h-5 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((__, j) => (
              <div key={j} className="h-11 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
