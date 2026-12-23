import { useCallback, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cachedGet } from "../../services/api";
import {
  examInvigilatorApi,
  ExamInvigilatorAssignmentRow,
  InvigilatorType,
} from "../../services/examOperationsApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { commonText, useText } from "@madrasha/shared-ui/src/i18n";
import { examOpsText } from "./examOperations.text";

type Person = { id: number; name_bn?: string; name?: string };

const normalizeArray = (payload: any) => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

const personLabel = (people: Person[], id: number) => {
  const person = people.find((p) => p.id === id);
  return person?.name_bn || person?.name || `#${id}`;
};

const ExamInvigilatorPanel = ({ examRoutineId }: { examRoutineId: number }) => {
  const t = useText(examOpsText);
  const c = useText(commonText);
  const [teachers, setTeachers] = useState<Person[]>([]);
  const [staff, setStaff] = useState<Person[]>([]);
  const [assignments, setAssignments] = useState<ExamInvigilatorAssignmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState<InvigilatorType>("TEACHER");
  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState<"CHIEF" | "ASSISTANT">("ASSISTANT");
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [teacherRes, staffRes, assignmentRes] = await Promise.all([
        cachedGet("/teachers"),
        cachedGet("/staff"),
        examInvigilatorApi.listByRoutine(examRoutineId),
      ]);
      setTeachers(normalizeArray(teacherRes));
      setStaff(normalizeArray(staffRes));
      setAssignments(normalizeArray(assignmentRes));
    } catch (err) {
      logger.error("LOAD INVIGILATOR PANEL ERROR:", err);
    } finally {
      setLoading(false);
    }
  }, [examRoutineId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const people = type === "TEACHER" ? teachers : staff;

  const handleAssign = async () => {
    if (!personId) {
      useToastStore.getState().show(t.pickInvigilator, "error");
      return;
    }
    try {
      setSaving(true);
      await examInvigilatorApi.assign({
        exam_routine_id: examRoutineId,
        invigilator_type: type,
        invigilator_id: Number(personId),
        role,
      });
      useToastStore.getState().show(t.invigilatorAssigned, "success");
      setPersonId("");
      loadAll();
    } catch (err: any) {
      const msg = err?.response?.data?.message || t.assignFailed;
      useToastStore.getState().show(msg, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (id: number) => {
    try {
      await examInvigilatorApi.remove(id);
      setAssignments((prev) => prev.filter((a) => a.id !== id));
    } catch (err: any) {
      const msg = err?.response?.data?.message || t.removeFailed;
      useToastStore.getState().show(msg, "error");
    }
  };

  return (
    <div className="mt-2 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
      <h3 className="mb-2 text-xs font-semibold text-gray-600 dark:text-slate-400">{t.invigilators}</h3>

      {loading ? (
        <div className="text-xs text-gray-400">{c.loading}</div>
      ) : (
        <>
          {assignments.length > 0 && (
            <div className="mb-2 flex flex-col gap-1">
              {assignments.map((a) => (
                <div key={a.id} className="flex items-center justify-between text-xs">
                  <span>
                    {personLabel(a.invigilatorType === "TEACHER" ? teachers : staff, a.invigilatorId)}{" "}
                    <span className="text-gray-500 dark:text-slate-400">
                      ({a.invigilatorType === "TEACHER" ? t.teacher : t.staff} · {a.role === "CHIEF" ? t.chief : t.assistant})
                    </span>{" "}
                    {a.status === "CONFIRMED" ? (
                      <span
                        title={t.dutyConfirmedHint}
                        className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        {t.dutyConfirmed}
                      </span>
                    ) : a.status === "CANCELLED" ? (
                      <span className="ml-1 inline-flex rounded-full bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-700 dark:bg-red-900/40 dark:text-red-300">
                        {t.dutyCancelled}
                      </span>
                    ) : (
                      <span className="ml-1 inline-flex rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                        {t.dutyAssigned}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemove(a.id)}
                    className="text-red-600 hover:underline dark:text-red-400"
                  >
                    {t.remove}
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value as InvigilatorType);
                setPersonId("");
              }}
              className="h-8 w-full rounded-md border border-gray-300 px-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[110px]"
            >
              <option value="TEACHER">{t.teacher}</option>
              <option value="STAFF">{t.staff}</option>
            </select>
            <select
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
              className="h-8 w-full rounded-md border border-gray-300 px-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[160px]"
            >
              <option value="">{c.select}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name_bn || p.name}
                </option>
              ))}
            </select>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as "CHIEF" | "ASSISTANT")}
              className="h-8 w-full rounded-md border border-gray-300 px-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[110px]"
            >
              <option value="ASSISTANT">{t.assistant}</option>
              <option value="CHIEF">{t.chief}</option>
            </select>
            <button
              type="button"
              disabled={saving}
              onClick={handleAssign}
              className="h-8 w-full rounded-md bg-blue-600 px-3 text-xs font-medium text-white disabled:opacity-60 sm:w-auto"
            >
              {t.assign}
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default ExamInvigilatorPanel;
