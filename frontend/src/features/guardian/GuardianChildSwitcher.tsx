import { CheckCircle2, UserRound, UsersRound } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import type { GuardianChild } from "../../store/guardianAuthStore";
import { guardianText } from "./guardian.text";

/** Every linked child as a visible card: how many there are, whose data is open, one tap to switch. */
export default function GuardianChildSwitcher({
  items,
  selectedId,
  onSelect,
  compact = false,
}: {
  items: GuardianChild[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** Phones only: one swipeable row, so the page's own content stays near the top. */
  compact?: boolean;
}) {
  const t = useText(guardianText);
  const lang = useLang();
  if (items.length < 2) return null;
  const n = (value: number) => localizeDigits(value, lang);

  return (
    <section className={`guardian-children ${compact ? "is-compact" : ""}`} aria-labelledby="guardian-children-title">
      <div className="guardian-children-heading">
        <UsersRound size={19} aria-hidden="true" />
        <h2 id="guardian-children-title">{t.childrenCount(n(items.length))}</h2>
        <p>{t.switchChildHint}</p>
      </div>
      <div className="guardian-children-list">
        {items.map((item) => {
          const selected = item.id === selectedId;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              className={`guardian-child-card ${selected ? "is-selected" : ""}`}
              onClick={() => {
                if (!selected) onSelect(item.id);
              }}
            >
              <span className="guardian-child-photo" aria-hidden="true">
                {item.image ? <img src={item.image} alt="" /> : <UserRound size={22} strokeWidth={1.5} />}
              </span>
              <span className="guardian-child-text">
                <strong>{item.nameBn}</strong>
                <span>
                  {[item.className, item.roll != null ? `${t.roll}: ${n(item.roll)}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <em>
                  {selected && <CheckCircle2 size={14} aria-hidden="true" />}
                  {selected ? t.viewingChild : t.viewThisChild}
                </em>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
