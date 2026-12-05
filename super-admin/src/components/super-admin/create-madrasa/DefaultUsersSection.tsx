import React, { useState } from "react";
import { Eye, EyeOff, Info, UserRound } from "lucide-react";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { createMadrasaText } from "./createMadrasa.text";
import { FieldError, hintCls, labelCls } from "./formUi";

type DefaultUser = {
  role: "muhtamim" | "talimat" | "accountant";
  enabled: boolean;
  name: string;
  email: string;
  password: string;
};

type Props = {
  defaultUsers: DefaultUser[];
  setDefaultUsers: React.Dispatch<React.SetStateAction<DefaultUser[]>>;
  errors: Record<string, string>;
};

export default function DefaultUsersSection({ defaultUsers, setDefaultUsers, errors }: Props) {
  const t = useText(createMadrasaText);
  const [visibleRoles, setVisibleRoles] = useState<Record<string, boolean>>({});

  const toggleVisible = (role: string) =>
    setVisibleRoles((prev) => ({ ...prev, [role]: !prev[role] }));

  const updateUser = (index: number, field: keyof DefaultUser, value: string | boolean) => {
    const updated = [...defaultUsers];
    updated[index] = { ...updated[index], [field]: value };
    setDefaultUsers(updated);
  };

  const roleLabel = (role: string) => {
    if (role === "muhtamim") return t.roleHead;
    if (role === "talimat") return t.roleTalimat;
    if (role === "accountant") return t.roleAccountant;
    return role;
  };

  // 16px text on phones: iOS Safari zooms into inputs smaller than that.
  const inputCls = "text-base sm:text-sm";

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" aria-hidden="true" />
        {t.loginHint}
      </p>

      {defaultUsers.map((user, index) => {
        const err = (field: string) => errors[`${user.role}_${field}`];
        const fid = (field: string) => `create-${user.role}-${field}`;
        return (
          <section
            key={user.role}
            className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/80 dark:bg-slate-900 sm:p-5"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
                  <UserRound size={20} />
                </span>
                <span className="truncate font-semibold text-slate-900 dark:text-slate-100">{roleLabel(user.role)}</span>
              </div>

              {/* The institution head is always created. */}
              {user.role === "muhtamim" ? (
                <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900">
                  {t.required}
                </span>
              ) : (
                <ToggleSwitch
                  checked={user.enabled}
                  label={roleLabel(user.role)}
                  onChange={() => updateUser(index, "enabled", !user.enabled)}
                />
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor={fid("name")} className={labelCls}>{t.name}</label>
                <Input
                  id={fid("name")}
                  type="text"
                  autoComplete="off"
                  value={user.name}
                  disabled={!user.enabled}
                  invalid={!!err("name")}
                  aria-invalid={!!err("name")}
                  className={inputCls}
                  onChange={(e) => updateUser(index, "name", e.target.value)}
                />
                <FieldError>{err("name")}</FieldError>
              </div>

              <div>
                <label htmlFor={fid("email")} className={labelCls}>{t.email}</label>
                <Input
                  id={fid("email")}
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="name@example.com"
                  value={user.email}
                  disabled={!user.enabled}
                  invalid={!!err("email")}
                  aria-invalid={!!err("email")}
                  className={inputCls}
                  onChange={(e) => updateUser(index, "email", e.target.value)}
                />
                <FieldError>{err("email")}</FieldError>
              </div>

              <div>
                <label htmlFor={fid("password")} className={labelCls}>{t.password}</label>
                <div className="relative">
                  <Input
                    id={fid("password")}
                    type={visibleRoles[user.role] ? "text" : "password"}
                    autoComplete="new-password"
                    value={user.password}
                    disabled={!user.enabled}
                    invalid={!!err("password")}
                    aria-invalid={!!err("password")}
                    className={`${inputCls} pe-12`}
                    onChange={(e) => updateUser(index, "password", e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => toggleVisible(user.role)}
                    disabled={!user.enabled}
                    className="absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-e-xl text-slate-400 hover:text-slate-700 disabled:opacity-40 dark:hover:text-slate-200"
                    aria-label={visibleRoles[user.role] ? t.hidePassword : t.showPassword}
                  >
                    {visibleRoles[user.role] ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {err("password") ? <FieldError>{err("password")}</FieldError> : <p className={hintCls}>{t.passwordHint}</p>}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
        checked ? "bg-indigo-600" : "bg-slate-300 dark:bg-slate-600"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[22px] rtl:-translate-x-[22px]" : "translate-x-0.5 rtl:-translate-x-0.5"
        }`}
      />
    </button>
  );
}
