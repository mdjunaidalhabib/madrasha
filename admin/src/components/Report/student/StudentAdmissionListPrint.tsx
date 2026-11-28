import { printCell, printValue } from "../printFormat";
import { usePrintText } from "@madrasha/shared-ui/src/i18n";
import { reportText } from "../report.text";

type StudentAdmissionListPrintProps = {
  rows: Record<string, any>[];
  hideRegistrationColumn?: boolean;
  selectedDivisionName?: string;
  selectedClassName?: string;
  startIndex?: number;
  isFirstPage?: boolean;
};

const rawValue = (row: Record<string, any>, keys: string[]) => {
  for (const key of keys) {
    const value = row?.[key];
    if (value !== null && value !== undefined && value !== "") return printValue(value, key);
  }
  return "";
};

const StudentAdmissionListPrint = ({
  hideRegistrationColumn = true,
  rows,
  selectedDivisionName = "",
  selectedClassName = "",
  startIndex = 0,
  isFirstPage = true,
}: StudentAdmissionListPrintProps) => {
  const t = usePrintText(reportText);
  const firstRow = rows[0] || {};
  const divisionName =
    selectedDivisionName ||
    rawValue(firstRow, ["division_name", "division_name_bn"]) ||
    t.allDivisions;
  const className =
    selectedClassName || rawValue(firstRow, ["class_name", "class_name_bn"]) || t.allClasses;
  const academicYear = rawValue(firstRow, ["academic_year", "exam_year"]) || "................";
  const contextLine = `${className} | ${divisionName} | ${academicYear}`;

  return (
    <div className="mx-auto w-full bg-white text-black">
      {isFirstPage && (
      <>
      <div className="student-report-heading report-block-heading mb-3 text-center">
        <h1 className="student-report-title text-xl font-bold">{t.title.admissionList}</h1>
        <p className="student-report-subtitle mt-1 text-base font-bold text-black">
          {contextLine}
        </p>
      </div>
      </>
      )}

      <table
        className={`w-full table-fixed border-collapse border border-black text-center ${isFirstPage ? "" : "mt-6"}`}
      >
        {isFirstPage && (
        <thead>
          <tr>
            <th className="w-11 border border-black px-1 py-2 text-base font-bold">{t.col.roll}</th>
            {!hideRegistrationColumn && (<th className="w-20 border border-black px-1 py-2 text-base font-bold">{t.col.regNo}</th>)}
            <th className="border border-black px-1 py-2 text-base font-bold">{t.col.studentName}</th>
            <th className="border border-black px-1 py-2 text-base font-bold">{t.col.fatherName}</th>
            <th className="border border-black px-1 py-2 text-base font-bold">{t.col.district}</th>
            <th className="border border-black px-1 py-2 text-base font-bold">{t.col.mobileNo}</th>
          </tr>
        </thead>
        )}
        <tbody>
          {rows.map((row, index) => (
            <tr key={`student-admission-${startIndex + index}-${row.id || row.student_id || index}`}>
              <td className="h-8 border border-black px-1 text-base">{printCell(row, "roll")}</td>
              {!hideRegistrationColumn && (<td className="h-8 border border-black px-1 text-base">
                {printCell(row, "registration_no")}
              </td>)}
              <td className={`h-8 border border-black px-1 pl-2 text-base font-semibold ${row.student_name ? "text-start" : "text-center"}`}>
                {printCell(row, "student_name")}
              </td>
              <td className={`h-8 border border-black px-1 text-base ${row.father_name ? "text-start" : "text-center"}`}>
                {printCell(row, "father_name")}
              </td>
              <td className={`h-8 border border-black px-1 text-base ${row.district ? "text-start" : "text-center"}`}>
                {printCell(row, "district")}
              </td>
              <td className="h-8 border border-black px-1 text-base">
                {printCell(row, "guardian_phone")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default StudentAdmissionListPrint;
