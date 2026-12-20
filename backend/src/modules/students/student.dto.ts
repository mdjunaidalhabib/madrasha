export interface StudentAdmissionRequestDto {
  /** পুরাতন শিক্ষার্থী, সফটওয়্যারে নাম নেই: already studies here but was never
   * entered - saved as RE_ADMISSION so পুরাতন ভর্তি ফি applies. Admin form,
   * Excel ("হ্যাঁ"/"yes"/1) and the public website form all send it; a website
   * claim is checked by the office on পেন্ডিং ভর্তি (নতুন/পুরাতন switch). */
  is_old_student?: boolean | string | number | null;
  name_bn: string;
  arabic_name?: string;
  name_en?: string;
  nid?: string;
  gender?: number | string;
  dob?: string;
  age?: number | string;
  blood_group?: string;
  residency_type?: number | string;
  is_orphan?: number | string | boolean;
  division_id: number | string;
  class_id: number | string;
  academic_year: string;
  previous_class_id?: number | string;
  previous_institution?: string;
  previous_result?: string;
  admission_date?: string;
  father_name?: string;
  father_arabic_name?: string;
  father_name_en?: string;
  father_nid?: string;
  father_occupation?: string;
  mother_name?: string;
  mother_arabic_name?: string;
  mother_name_en?: string;
  mother_nid?: string;
  mother_occupation?: string;
  guardian_phone?: string;
  guardian_phone_2?: string;
  alt_guardian_name?: string;
  alt_guardian_arabic_name?: string;
  alt_guardian_name_en?: string;
  alt_guardian_relation?: string;
  alt_guardian_nid?: string;
  alt_guardian_address?: string;
  alt_guardian_phone?: string;
  reference_name?: string;
  reference_phone?: string;
  division?: string;
  district?: string;
  thana?: string;
  village?: string;
  image?: string;
  [key: string]: unknown;
}

export interface BulkAdmissionRequestDto {
  students: StudentAdmissionRequestDto[];
}

export type StudentUpdateRequestDto = Partial<StudentAdmissionRequestDto>;

export interface StudentBulkUpdateRowDto extends StudentUpdateRequestDto {
  id: number | string;
}

export interface BulkUpdateRequestDto {
  students: StudentBulkUpdateRowDto[];
}
