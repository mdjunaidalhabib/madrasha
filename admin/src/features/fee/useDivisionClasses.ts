import { useEffect, useState } from "react";
import { cachedGet } from "../../services/api";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import type { MatrixDivision } from "./feeMatrix";
import { normalizeArray, type ClassItem, type Division } from "./feeStructure.types";

/** Every বিভাগ with its classes (in the madrasa's own order) - for the
 * শ্রেণিভিত্তিক সারাংশ and the ফি কপি dialog. */
export function useDivisionClasses(divisions: Division[]) {
  const [list, setList] = useState<MatrixDivision[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all(
      divisions.map((d) =>
        cachedGet(`/madrasa-classes?division_id=${d.division_id}`)
          .then((res) => normalizeArray(res) as ClassItem[])
          .catch((err) => {
            logger.error("DIVISION CLASS LOAD ERROR:", err);
            return [] as ClassItem[];
          })
          .then((classes) => ({
            id: d.division_id,
            name: d.division_name_bn,
            classes: classes.map((cl) => ({ classId: cl.class_id, name: cl.class_name_bn })),
          })),
      ),
    ).then((result) => {
      if (!alive) return;
      setList(result);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [divisions]);

  return { divisionClasses: list, loading };
}
