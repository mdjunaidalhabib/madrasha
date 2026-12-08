import { useCallback } from "react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { onlineClassApi } from "../../../services/onlineClassApi";
import { onlineClassText } from "../onlineClass.text";
import { copyText, openInNewTab } from "../onlineClassFormat";
import type { OnlineClassDTO } from "../onlineClass.types";

/** Join / copy-link / restore - the same behaviour on the list and detail pages. */
export function useClassActions(onChanged?: () => void) {
  const t = useText(onlineClassText);

  const join = useCallback((cls: OnlineClassDTO) => {
    if (cls.meeting_url) openInNewTab(cls.meeting_url);
  }, []);

  const copyLink = useCallback(
    async (cls: OnlineClassDTO) => {
      const text = cls.meeting_password ? `${cls.meeting_url}\n${t.common.password(cls.meeting_password)}` : cls.meeting_url;
      const ok = await copyText(text);
      useToastStore.getState().show(ok ? t.common.linkCopied : t.common.copyFailed, ok ? "success" : "error");
    },
    [t],
  );

  const restore = useCallback(
    async (cls: OnlineClassDTO) => {
      try {
        await onlineClassApi.restore(cls.id);
        useToastStore.getState().show(t.list.restored, "success");
        onChanged?.();
      } catch {
        // interceptor toasts the server message
      }
    },
    [t, onChanged],
  );

  return { join, copyLink, restore };
}
