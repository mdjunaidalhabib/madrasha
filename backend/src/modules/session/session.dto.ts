export interface CreateSessionRequestDto {
  name: string;
  start_date: string;
  end_date: string;
  is_active?: boolean;
  /** বিভাগ this session covers; empty/omitted = সকল বিভাগ. */
  division_ids?: Array<number | string> | null;
  /** Legacy single-বিভাগ field, still accepted (= division_ids: [id]). */
  division_id?: number | string | null;
}

// isActive is never settable through a generic update - becoming "the"
// current session for its বিভাগ only happens through the dedicated
// set-current transaction (see SessionService.setCurrent), which also
// unsets whichever session was current before it.
export type UpdateSessionRequestDto = Omit<Partial<CreateSessionRequestDto>, "is_active">;
