export interface AddClassRequestDto {
  division_id: number | string;
  name_bn: string;
}

export interface UpdateClassRequestDto {
  name_bn: string;
}

/** Both empty/null clears the class's registration-number block. */
export interface UpdateClassRegistrationBlockRequestDto {
  reg_no_start: number | string | null;
  reg_no_end: number | string | null;
}

/** Saves several classes' blocks at once (cascaded layout). Classes not
 * listed keep their block. */
export interface UpdateClassRegistrationBlocksRequestDto {
  blocks: Array<{ class_id: number | string } & UpdateClassRegistrationBlockRequestDto>;
}

/** অতিরিক্ত ব্লক: either `size` (placed at the next free number after every
 * block and issued number) or an explicit `reg_no_start` + `reg_no_end`. */
export interface AddClassRegistrationExtraBlockRequestDto {
  size?: number | string | null;
  reg_no_start?: number | string | null;
  reg_no_end?: number | string | null;
}

export interface AddDivisionRequestDto {
  name_bn: string;
}

export interface AddSubjectRequestDto {
  class_id: number | string;
  name_bn: string;
  /** Optional on create - defaults to 100 / no override (global fail mark). */
  full_marks?: number | string;
  pass_mark?: number | string | null;
}

export interface UpdateSubjectRequestDto {
  name_bn: string;
  full_marks?: number | string;
  /** Per-subject pass mark override. Send `null` (or an empty string) to
   * clear the override and fall back to the madrasa's global fail mark. */
  pass_mark?: number | string | null;
}

export interface UpdateMiyariSubjectsRequestDto {
  class_id: number | string;
  book_ids: Array<number | string>;
}

export interface ReorderSubjectsRequestDto {
  class_id: number | string;
  book_ids: Array<number | string>;
}

export interface ReorderClassesRequestDto {
  division_id: number | string;
  class_ids: Array<number | string>;
}

export interface UpdateDivisionRequestDto {
  name_bn: string;
}

export interface ReorderDivisionsRequestDto {
  division_ids: Array<number | string>;
}
