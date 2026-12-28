import { ReactNode } from "react";
import { Eraser, Loader2, Mail, MessageSquare, Send } from "lucide-react";
import { type NotificationChannel } from "../../services/phase4Api";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { notificationsText } from "./notifications.text";

/** Stands out from the lists and chips around it, so it is clear where to type. */
export const composeFieldClass =
  "rounded-xl border border-indigo-400 bg-white text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-500 focus:border-indigo-600 dark:border-indigo-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-indigo-400";

interface NotificationComposeFormProps {
  channel: NotificationChannel;
  onChannelChange: (channel: NotificationChannel) => void;
  subject: string;
  onSubjectChange: (subject: string) => void;
  message: string;
  onMessageChange: (message: string) => void;
  messageLabel?: string;
  messageHint?: ReactNode;
  recipientCount: number;
  sending: boolean;
  onSend: () => void;
  sendLabel?: string;
  children?: ReactNode;
  creditNotice?: ReactNode;
  sendDisabled?: boolean;
  /** Rendered between the message label and the textarea (e.g. saved texts). */
  messageTools?: ReactNode;
  /** Shows a clear button beside the message label. */
  onClearMessage?: () => void;
}

/** Channel toggle + subject/message fields shared by Single Send and Bulk
 * Send - recipient selection differs per page, so it's passed in as
 * `children` (rendered above the message field) instead of living here. */
const NotificationComposeForm = ({
  channel,
  onChannelChange,
  subject,
  onSubjectChange,
  message,
  onMessageChange,
  messageLabel,
  messageHint,
  recipientCount,
  sending,
  onSend,
  sendLabel,
  children,
  creditNotice,
  sendDisabled = false,
  messageTools,
  onClearMessage,
}: NotificationComposeFormProps) => {
  const t = useText(notificationsText);
  const lang = useLang();
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
        {([
          ["SMS", "SMS", MessageSquare],
          ["EMAIL", t.email, Mail],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            aria-pressed={channel === key}
            onClick={() => onChannelChange(key)}
            className={`flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition ${
              channel === key
                ? "bg-white text-indigo-700 shadow-sm dark:bg-slate-950 dark:text-indigo-300"
                : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <Icon size={17} aria-hidden /> {label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-5">
        {children}

        {channel === "EMAIL" && (
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-200">{t.subject}</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => onSubjectChange(e.target.value)}
              className={`h-11 w-full px-3.5 ${composeFieldClass}`}
            />
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              {messageLabel ?? t.message}
            </label>
            {onClearMessage && message && (
              <button
                type="button"
                onClick={onClearMessage}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs max-sm:min-h-10 font-medium text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/30"
              >
                <Eraser size={14} aria-hidden />
                {t.clearMessage}
              </button>
            )}
          </div>
          {messageTools}
          <textarea
            value={message}
            onChange={(e) => onMessageChange(e.target.value)}
            rows={5}
            className={`block w-full p-3.5 leading-relaxed ${composeFieldClass}`}
          />
          {messageHint && <p className="mt-1 text-xs text-gray-400 dark:text-slate-500">{messageHint}</p>}
        </div>

        <button
          type="button"
          disabled={sending || recipientCount === 0 || sendDisabled}
          onClick={onSend}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-base font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
        >
          {sending ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Send size={18} aria-hidden />}
          {sending
            ? t.sending
            : sendLabel || recipientCount > 1
              ? t.sendWithCount(sendLabel ?? t.send, localizeDigits(recipientCount, lang))
              : t.send}
        </button>

        {creditNotice}
      </div>
    </div>
  );
};

export default NotificationComposeForm;
