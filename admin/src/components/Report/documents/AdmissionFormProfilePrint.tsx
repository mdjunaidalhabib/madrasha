import AdmissionFormSheet from "./AdmissionFormSheet";

type Props = {
  row: Record<string, any>;
  madrasaName?: string;
};

/**
 * Student-profile / pending / rejected admission-form print. Rendered via
 * AdmissionFormPrintButton inside a `.print-area`. Same design as the
 * "ডকুমেন্ট সমূহ" report - both use AdmissionFormSheet, edit it there.
 */
const AdmissionFormProfilePrint = ({ row, madrasaName }: Props) => (
  <div className="print-page-break">
    <AdmissionFormSheet row={row} madrasaName={madrasaName} size="a4" />
  </div>
);

export default AdmissionFormProfilePrint;
