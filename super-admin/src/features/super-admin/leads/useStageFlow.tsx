import { useCallback, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import ConvertChoiceDialog from "./ConvertChoiceDialog";
import LostReasonDialog from "./LostReasonDialog";
import { type Lead, type LeadStatus } from "./lead.types";
import { type LeadPatch, patchLead } from "./useLeads";

type Hooks = {
  /** Called right before the PATCH (optimistic UI). */
  onOptimistic?: (lead: Lead, to: LeadStatus) => void;
  /** Called if the PATCH fails, to undo the optimistic change. */
  onRollback?: (lead: Lead, to: LeadStatus) => void;
  /** Called with the server copy after success. */
  onSaved: (updated: Lead) => void;
};

/**
 * One place for "move lead to stage X": LOST asks for a reason first,
 * CONVERTED offers to create the institution. Shared by board and drawer.
 */
export function useStageFlow(bn: boolean, hooks: Hooks) {
  const navigate = useNavigate();
  const [pending, setPending] = useState<{ lead: Lead; to: "LOST" | "CONVERTED" } | null>(null);

  const commit = useCallback(async (lead: Lead, to: LeadStatus, extra: LeadPatch = {}) => {
    hooks.onOptimistic?.(lead, to);
    try {
      const updated = await patchLead(lead.id, { status: to, ...extra });
      hooks.onSaved(updated);
      return true;
    } catch {
      hooks.onRollback?.(lead, to);
      return false;
    }
  }, [hooks]);

  const request = useCallback((lead: Lead, to: LeadStatus) => {
    if (lead.status === to) return;
    if (to === "LOST" || to === "CONVERTED") { setPending({ lead, to }); return; }
    void commit(lead, to);
  }, [commit]);

  let dialog: ReactNode = null;
  if (pending?.to === "LOST") {
    dialog = <LostReasonDialog bn={bn} institution={pending.lead.institution} initialReason={pending.lead.lostReason} initialNote={pending.lead.lostNote}
      onCancel={() => setPending(null)}
      onConfirm={async (reason, note) => { const lead = pending.lead; setPending(null); await commit(lead, "LOST", { lostReason: reason, lostNote: note }); }} />;
  } else if (pending?.to === "CONVERTED") {
    dialog = <ConvertChoiceDialog bn={bn} institution={pending.lead.institution}
      onCancel={() => setPending(null)}
      onCreate={() => { const id = pending.lead.id; setPending(null); navigate(`/madrasas/new?fromLead=${id}`); }}
      onMarkOnly={async () => { const lead = pending.lead; setPending(null); await commit(lead, "CONVERTED"); }} />;
  }

  return { request, dialog, busy: !!pending };
}
