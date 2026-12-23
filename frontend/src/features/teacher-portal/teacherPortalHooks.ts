import { useCallback, useEffect, useRef, useState } from "react";
import { useRegisterRefresher } from "@madrasha/shared-ui/src/navigation/refreshStore";
import teacherPortalApi, { unwrap } from "../../services/teacherPortalApi";

/** GET a teacher-portal endpoint; re-fetches when url/params change and on the
 * page-nav refresh button. Errors are toasted by the api interceptor unless
 * `silent`. */
export function useTeacherQuery<T>(url: string | null, params?: Record<string, unknown>, silent = false) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!url);
  const [error, setError] = useState(false);
  const paramsKey = JSON.stringify(params || {});
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!url) return;
    const id = ++seq.current;
    setLoading(true);
    setError(false);
    try {
      const res = await teacherPortalApi.get(url, { params: JSON.parse(paramsKey), silent });
      if (id === seq.current) setData(unwrap<T>(res));
    } catch {
      if (id === seq.current) setError(true);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [url, paramsKey, silent]);

  useEffect(() => {
    void load();
  }, [load]);
  useRegisterRefresher(load);

  return { data, loading, error, reload: load, setData };
}
