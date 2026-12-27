import PageHeader from "../../../components/ui/SaPageHeader";
import PlatformActivityPanel from "./PlatformActivityPanel";

export default function SuperAdminActivityPage() {
  return (
    <PlatformActivityPanel
      header={(refreshButton) => (
        <PageHeader
          title="কার্যক্রম লগ"
          subtitle="সুপার অ্যাডমিনরা কে, কখন, কোন প্রতিষ্ঠানে কী পরিবর্তন করেছেন তার বিস্তারিত ইতিহাস।"
          actions={refreshButton}
        />
      )}
    />
  );
}
