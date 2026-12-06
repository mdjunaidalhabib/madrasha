import { useEffect, useState } from "react";
import StudentInfoProfile from "./StudentInfoProfile";
import ParentInfoProfile from "./ParentInfoProfile";
import AlternateGuardianInfoProfile from "./AlternateGuardianInfoProfile";
import AddressInfoProfile from "./AddressInfoProfile";

const noop = () => {};

/** Keep the read-only profile in the same field order and grid as the edit form.
 * Session / admission date / reg no / roll live in the header card above. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default function StudentProfileOverview({ student, summary: _summary }: { student: any; summary?: any }) {
  const [details, setDetails] = useState(student);
  useEffect(() => setDetails(student), [student]);
  const readOnlyProps = { student: details, handleChange: noop, editableField: null, setEditableField: noop, isEditMode: false };
  return <div>
    <StudentInfoProfile {...readOnlyProps} setStudent={setDetails} />
    <ParentInfoProfile {...readOnlyProps} />
    <AlternateGuardianInfoProfile {...readOnlyProps} />
    <AddressInfoProfile {...readOnlyProps} />
  </div>;
}
