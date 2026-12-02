import AdmissionFormSheet from "./AdmissionFormSheet";

type AdmissionFormListProps = {
  rows: Record<string, any>[];
  /** true = ফাঁকা ফরম (হাতে পূরণের জন্য), false = শিক্ষার্থীর তথ্যসহ। */
  blank?: boolean;
};

/** Report-page adapter ("ডকুমেন্ট সমূহ"): one form per record. The design itself lives in AdmissionFormSheet. */
const AdmissionFormList = ({ rows, blank = false }: AdmissionFormListProps) => (
  <AdmissionFormSheet row={rows[0] || {}} blank={blank} />
);

export default AdmissionFormList;
