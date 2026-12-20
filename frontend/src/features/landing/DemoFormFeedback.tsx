import { Mail } from "lucide-react";

export function RequiredMark() {
  return (
    <span aria-hidden="true" className="text-rose-600">
      {" "}
      *
    </span>
  );
}

export function FieldError({ name, message }: { name: string; message?: string }) {
  return message ? (
    <span
      id={`demo-${name}-error`}
      className="mt-1.5 block text-sm font-normal leading-5 text-rose-600"
    >
      {message}
    </span>
  ) : null;
}

export const invalidFieldClass =
  " !border-rose-500 !bg-rose-50 focus:!border-rose-500 focus:!ring-rose-500/15";

/** Small helper line under a field (shown while it has no error). */
export function FieldHint({ id, text, icon }: { id: string; text: string; icon?: "mail" }) {
  return (
    <span id={id} className="mt-1.5 flex items-start gap-1.5 text-sm font-normal leading-5 text-slate-500">
      {icon === "mail" && <Mail size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-600" />}
      {text}
    </span>
  );
}
