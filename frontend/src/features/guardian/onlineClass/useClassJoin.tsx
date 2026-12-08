import { useCallback, useRef, useState } from "react";
import { Check, CircleAlert, Copy, ExternalLink, EyeOff, Video } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { guardianText } from "../guardian.text";
import { apiErrorMessage, joinGuardianClass } from "./onlineClassApi";
import { classHeading, safeHttpUrl } from "./onlineClassTime";
import type { GuardianClassDTO } from "./onlineClass.types";
import "./onlineClass.css";

type Outcome =
  | { kind: "error"; item: GuardianClassDTO; message: string }
  | { kind: "opened"; item: GuardianClassDTO; url: string; password: string | null; blocked: boolean };

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/**
 * Opens a blank tab synchronously inside the click handler - popup blockers
 * allow that, but not a window.open() after the async join request. The tab
 * is pointed at the meeting once the server returns the link; if the browser
 * still refused, the result dialog shows a plain link instead.
 */
function openPlaceholder(message: string): Window | null {
  let win: Window | null = null;
  try {
    win = window.open("", "_blank");
  } catch {
    return null;
  }
  if (!win) return null;
  try {
    win.opener = null;
    win.document.title = message;
    win.document.body.innerHTML = `<p style="font:16px/1.6 system-ui,sans-serif;color:#19352c;text-align:center;margin-top:30vh">${escapeHtml(message)}</p>`;
  } catch {
    // Cross-origin quirks - the tab still works as a navigation target.
  }
  return win;
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

function PasswordRow({ password }: { password: string }) {
  const t = useText(guardianText).oc;
  const [copied, setCopied] = useState(false);
  return (
    <div className="goc-password">
      <span className="goc-password-label">{t.meetingPassword}</span>
      <div className="goc-password-box">
        <code>{password}</code>
        <button
          type="button"
          onClick={() =>
            void copyText(password).then((ok) => {
              if (!ok) return;
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            })
          }
        >
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          {copied ? t.copied : t.copy}
        </button>
      </div>
      <p>{t.passwordHint}</p>
    </div>
  );
}

/** Join flow shared by the online-class page and the dashboard card. */
export function useClassJoin(studentId: number | null, onJoined?: () => void) {
  const t = useText(guardianText).oc;
  const push = useToastStore((s) => s.push);
  const [purdahFor, setPurdahFor] = useState<GuardianClassDTO | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [joiningId, setJoiningId] = useState<number | null>(null);
  const busy = useRef(false);

  // Must run synchronously inside a click handler (see openPlaceholder).
  const run = useCallback(
    (item: GuardianClassDTO) => {
      if (!studentId || busy.current) return;
      busy.current = true;
      const win = openPlaceholder(t.openingClass);
      setJoiningId(item.id);
      joinGuardianClass(studentId, item.id)
        .then((res) => {
          const url = safeHttpUrl(res?.meeting_url);
          if (!url) {
            win?.close();
            setOutcome({ kind: "error", item, message: t.badLink });
            return;
          }
          let opened = false;
          if (win && !win.closed) {
            try {
              win.location.replace(url);
              opened = true;
            } catch {
              win.close();
            }
          }
          const password = res.meeting_password?.trim() || null;
          if (opened && !password) push("success", t.openedInNewTab);
          else setOutcome({ kind: "opened", item, url, password, blocked: !opened });
          onJoined?.();
        })
        .catch((error) => {
          win?.close();
          setOutcome({ kind: "error", item, message: apiErrorMessage(error) || t.joinFailedHint });
        })
        .finally(() => {
          busy.current = false;
          setJoiningId(null);
        });
    },
    [studentId, t, push, onJoined],
  );

  const join = useCallback(
    (item: GuardianClassDTO) => {
      if (item.purdah_notice) setPurdahFor(item);
      else run(item);
    },
    [run],
  );

  const dialogs = (
    <>
      <Modal
        open={!!purdahFor}
        title={t.purdahTitle}
        onClose={() => setPurdahFor(null)}
        maxWidthClassName="max-w-md"
      >
        <div className="goc-dialog">
          <span className="goc-dialog-icon is-calm" aria-hidden="true">
            <EyeOff size={24} strokeWidth={1.7} />
          </span>
          {purdahFor && <strong className="goc-dialog-class">{classHeading(purdahFor).name}</strong>}
          <p>{t.purdahBody}</p>
          <div className="goc-dialog-actions">
            <button type="button" className="goc-ghost-btn" onClick={() => setPurdahFor(null)}>
              {t.notNow}
            </button>
            <button
              type="button"
              className="goc-join-btn"
              onClick={() => {
                const item = purdahFor;
                setPurdahFor(null);
                if (item) run(item);
              }}
            >
              <Video size={18} aria-hidden="true" />
              {t.purdahContinue}
            </button>
          </div>
        </div>
      </Modal>
      <Modal
        open={!!outcome}
        title={outcome?.kind === "error" ? t.joinFailed : t.openedTitle}
        onClose={() => setOutcome(null)}
        maxWidthClassName="max-w-md"
      >
        {outcome?.kind === "error" && (
          <div className="goc-dialog">
            <span className="goc-dialog-icon is-warn" aria-hidden="true">
              <CircleAlert size={24} strokeWidth={1.7} />
            </span>
            <strong className="goc-dialog-class">{classHeading(outcome.item).name}</strong>
            <p role="alert">{outcome.message}</p>
            <div className="goc-dialog-actions">
              <button type="button" className="goc-ghost-btn" onClick={() => setOutcome(null)}>
                {t.close}
              </button>
            </div>
          </div>
        )}
        {outcome?.kind === "opened" && (
          <div className="goc-dialog">
            <span className="goc-dialog-icon" aria-hidden="true">
              <Video size={24} strokeWidth={1.7} />
            </span>
            <strong className="goc-dialog-class">{classHeading(outcome.item).name}</strong>
            <p>{outcome.blocked ? t.popupBlocked : t.openedInNewTab}</p>
            {outcome.password && <PasswordRow password={outcome.password} />}
            <div className="goc-dialog-actions">
              <button type="button" className="goc-ghost-btn" onClick={() => setOutcome(null)}>
                {t.close}
              </button>
              <a
                className="goc-join-btn"
                href={outcome.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOutcome(null)}
              >
                <ExternalLink size={18} aria-hidden="true" />
                {t.enterMeeting}
              </a>
            </div>
          </div>
        )}
      </Modal>
    </>
  );

  return { join, joiningId, dialogs };
}
