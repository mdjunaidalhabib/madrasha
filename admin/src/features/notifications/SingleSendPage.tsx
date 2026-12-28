import { localizeDigits, toAsciiDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { notificationsText } from "./notifications.text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AtSign, BookmarkPlus, BookUser, GraduationCap, Phone, UserRound } from "lucide-react";
import {
  notificationApi,
  type AudienceStudent,
  type AudienceTeacher,
  type NotificationChannel,
} from "../../services/phase4Api";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import NotificationComposeForm, { composeFieldClass } from "./NotificationComposeForm";
import MessageCreditNotice from "../billing/MessageCreditNotice";
import SearchInput from "../../components/common/SearchInput";
import { searchPeople } from "../../utils/personSearch";
import MessageTemplates from "./MessageTemplates";
import RecipientRow, { RecipientAvatar } from "./RecipientRow";
import RecentSends from "./RecentSends";
import SavedNumbers, { ContactModal } from "./SavedNumbers";

type AudienceType = "student" | "teacher" | "custom" | "saved";
type SelectedRecipient = { label: string; to: string; name?: string } | null;

/** crypto.randomUUID only exists on https/localhost. */
const newRequestId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;

const listNote = "p-5 text-center text-sm text-slate-500 dark:text-slate-400";

const SingleSendPage = () => {
  const t = useText(notificationsText);
  const lang = useLang();
  const [audienceType, setAudienceType] = useState<AudienceType>("custom");
  const [students, setStudents] = useState<AudienceStudent[]>([]);
  const [teachers, setTeachers] = useState<AudienceTeacher[]>([]);
  const [loadingAudience, setLoadingAudience] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<SelectedRecipient>(null);
  const [customTo, setCustomTo] = useState("");

  const [channel, setChannel] = useState<NotificationChannel>("SMS");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [creditBlocked, setCreditBlocked] = useState(false);
  const [savingNumber, setSavingNumber] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [balanceKey, setBalanceKey] = useState(0);
  // The SMS is charged in the background, so re-read the balance with the list.
  const refreshBalance = useCallback(() => setBalanceKey((k) => k + 1), []);

  // State updates are async, so a fast double click needs a ref to be stopped.
  const sendLock = useRef(false);
  // Id of an SMS whose outcome is unknown (network error): sending the same
  // content again reuses it, so the server never sends it twice.
  const unconfirmed = useRef<{ key: string; id: string } | null>(null);

  useEffect(() => {
    setSelected(null);
    setSearch("");
    setCustomTo("");
    if (audienceType === "custom" || audienceType === "saved") return;
    (async () => {
      try {
        setLoadingAudience(true);
        if (audienceType === "student") {
          const res = await notificationApi.audienceStudents();
          setStudents(res.data.data || []);
        } else {
          const res = await notificationApi.audienceTeachers();
          setTeachers(res.data.data || []);
        }
      } catch (err) {
        logger.error("LOAD AUDIENCE ERROR:", err);
      } finally {
        setLoadingAudience(false);
      }
    })();
  }, [audienceType]);

  // Custom-number mode has no "pick from list" step - selection follows
  // the typed value directly instead of a button click.
  useEffect(() => {
    if (audienceType !== "custom") return;
    const trimmed = customTo.trim();
    setSelected(trimmed ? { label: trimmed, to: trimmed } : null);
  }, [audienceType, customTo]);

  const filteredStudents = useMemo(
    () =>
      searchPeople(students, search),
    [students, search],
  );
  const filteredTeachers = useMemo(
    () => searchPeople(teachers, search),
    [teachers, search],
  );

  const pick = (label: string, to: string | null, name?: string) => {
    if (!to) {
      useToastStore.getState().show(channel === "SMS" ? t.numberNotFound : t.emailNotFound, "error");
      return;
    }
    setSelected({ label, to, name });
  };

  const changeChannel = (next: NotificationChannel) => {
    if (next === channel) return;
    setChannel(next);
    // A picked phone number is not a valid email recipient, and vice versa.
    setSelected(null);
    setCustomTo("");
    if (next === "EMAIL" && audienceType === "saved") setAudienceType("custom");
  };

  const sendSms = async (recipient: NonNullable<SelectedRecipient>, text: string) => {
    const to = toAsciiDigits(recipient.to);
    const key = JSON.stringify([to, text]);
    const id = unconfirmed.current?.key === key ? unconfirmed.current.id : newRequestId();
    unconfirmed.current = { key, id };
    try {
      await notificationApi.queueSms({ recipient: to, recipientName: recipient.name, message: text, clientRequestId: id });
      unconfirmed.current = null;
    } catch (err: any) {
      const status = err?.response?.status;
      // 4xx = definitely not queued. No response / 5xx = unknown, keep the id.
      if (status && status < 500) unconfirmed.current = null;
      throw err;
    }
    useToastStore.getState().show(t.smsQueued, "success");
  };

  const sendEmail = async (to: string, text: string) => {
    const res = await notificationApi.send({
      channel: "EMAIL",
      recipients: [to],
      subject: subject.trim(),
      message: text,
    });
    const data = (res.data as any)?.data;
    useToastStore
      .getState()
      .show(
        t.sentSummary(localizeDigits(data?.sent ?? 0, lang), localizeDigits(data?.failed ?? 0, lang)),
        data?.failed ? "error" : "success",
      );
    setMessage("");
    setSubject("");
  };

  const handleSend = async () => {
    if (!selected || sendLock.current) return;
    const text = message.trim();
    if (!text) {
      useToastStore.getState().show(t.writeMessage, "error");
      return;
    }
    if (channel === "EMAIL" && !subject.trim()) {
      useToastStore.getState().show(t.enterSubject, "error");
      return;
    }

    sendLock.current = true;
    setSending(true);
    try {
      // The SMS text stays, so the same message can go to the next number.
      if (channel === "SMS") await sendSms(selected, text);
      else await sendEmail(selected.to, text);
      setSelected(null);
      setCustomTo("");
    } catch (err: any) {
      useToastStore.getState().show(err?.response?.data?.message || t.sendFailed, "error");
    } finally {
      sendLock.current = false;
      setSending(false);
      setRefreshKey((k) => k + 1);
    }
  };

  const isSms = channel === "SMS";
  const tabs = [
    { key: "custom" as const, label: isSms ? t.enterNumber : t.enterEmail, Icon: isSms ? Phone : AtSign },
    ...(isSms ? [{ key: "saved" as const, label: t.savedNumbers, Icon: BookUser }] : []),
    { key: "student" as const, label: t.student, Icon: GraduationCap },
    { key: "teacher" as const, label: t.teacher, Icon: UserRound },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 sm:p-4 md:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-5">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">{t.singleSend}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t.singleSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
        <NotificationComposeForm
          channel={channel}
          onChannelChange={changeChannel}
          subject={subject}
          onSubjectChange={setSubject}
          message={message}
          onMessageChange={setMessage}
          recipientCount={selected ? 1 : 0}
          sending={sending}
          onSend={handleSend}
          sendDisabled={creditBlocked}
          onClearMessage={() => setMessage("")}
          messageTools={<MessageTemplates message={message} onPick={setMessage} />}
          creditNotice={
            <MessageCreditNotice
              channel={channel}
              message={message}
              refreshKey={balanceKey}
              onDisabledChange={setCreditBlocked}
            />
          }
        >
          <div>
            <p className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">{t.sendTo}</p>
            <div className={`mb-3 grid grid-cols-2 gap-2 ${isSms ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
              {tabs.map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={audienceType === key}
                  onClick={() => setAudienceType(key)}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-2 py-2 text-sm font-medium transition ${
                    audienceType === key
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                      : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon size={17} className="shrink-0" aria-hidden /> {label}
                </button>
              ))}
            </div>

            {audienceType === "custom" ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  placeholder={channel === "SMS" ? t.phonePlaceholder : t.emailPlaceholder}
                  inputMode={isSms ? "tel" : "email"}
                  className={`h-11 w-full min-w-0 px-3.5 ${composeFieldClass}`}
                />
                {channel === "SMS" && customTo.trim() && (
                  <button
                    type="button"
                    onClick={() => setSavingNumber(customTo.trim())}
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300"
                  >
                    <BookmarkPlus size={16} aria-hidden />
                    {t.saveNumber}
                  </button>
                )}
              </div>
            ) : selected ? (
              <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 dark:border-indigo-900 dark:bg-indigo-950/30">
                <RecipientAvatar name={selected.name ?? selected.label} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{selected.label}</p>
                  <p className="truncate text-sm tabular-nums text-slate-600 dark:text-slate-400">{selected.to}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-indigo-700 transition hover:bg-white dark:text-indigo-300 dark:hover:bg-slate-800"
                >
                  {t.change}
                </button>
              </div>
            ) : audienceType === "saved" ? (
              <SavedNumbers onPick={(name, phone) => pick(name, phone, name)} />
            ) : (
              <>
                <SearchInput value={search} onChange={setSearch} className="mb-2" />
                <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  {loadingAudience ? (
                    <div className={listNote}>{t.loading}</div>
                  ) : (audienceType === "student" ? filteredStudents : filteredTeachers).length === 0 ? (
                    <div className={listNote}>{t.noneFound}</div>
                  ) : audienceType === "student" ? (
                    filteredStudents.map((s) => (
                      <RecipientRow
                        key={s.id}
                        name={s.name}
                        detail={`${t.roll} ${s.roll} · ${s.phone}`}
                        onPick={() => pick(`${s.name} (${t.roll} ${s.roll})`, isSms ? s.phone : null, s.name)}
                      />
                    ))
                  ) : (
                    filteredTeachers.map((teacher) => {
                      const to = isSms ? teacher.phone : teacher.email;
                      return (
                        <RecipientRow
                          key={teacher.id}
                          name={teacher.name}
                          detail={to || "—"}
                          onPick={() => pick(teacher.name, to, teacher.name)}
                        />
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </NotificationComposeForm>

        <RecentSends channel={channel} refreshKey={refreshKey} onLoaded={refreshBalance} />
        </div>

        {savingNumber !== null && (
          <ContactModal contact={{ id: null, name: "", phone: savingNumber }} onClose={() => setSavingNumber(null)} />
        )}
      </div>
    </div>
  );
};

export default SingleSendPage;
