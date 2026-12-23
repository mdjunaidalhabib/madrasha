import { RefreshCw } from "lucide-react";
import Badge, { type BadgeTone } from "@madrasha/shared-ui/src/components/ui/Badge";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { teacherPortalText } from "./teacherPortal.text";
import type { SubmissionStatus } from "./teacherPortal.types";

const SUBMISSION_TONE: Record<SubmissionStatus, BadgeTone> = {
  NOT_STARTED: "slate",
  DRAFT: "yellow",
  SUBMITTED: "blue",
  VERIFIED: "green",
  REJECTED: "red",
};

export function SubmissionChip({ status }: { status: SubmissionStatus | string | null | undefined }) {
  const t = useText(teacherPortalText);
  const key = (status || "NOT_STARTED") as SubmissionStatus;
  return <Badge tone={SUBMISSION_TONE[key] || "slate"}>{t.submissionStatus[key] || key}</Badge>;
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useText(teacherPortalText);
  return (
    <div className="guardian-error" role="alert">
      <span>{t.loadError}</span>
      <button onClick={onRetry}>
        <RefreshCw size={15} />
        {t.tryAgain}
      </button>
    </div>
  );
}

export function LoadingBlock() {
  const t = useText(teacherPortalText);
  return (
    <div className="guardian-loading" role="status">
      <span />
      {t.loading}
    </div>
  );
}
