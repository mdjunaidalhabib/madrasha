import TeacherAuthGuard from "../components/guards/TeacherAuthGuard";
import TeacherLayout from "./TeacherLayout";

// Keeps teacher auth + navigation out of the public website bundle.
export default function TeacherRoute() {
  return (
    <TeacherAuthGuard>
      <TeacherLayout />
    </TeacherAuthGuard>
  );
}
