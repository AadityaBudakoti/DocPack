import { useEffect, useMemo, useState } from "react";
import { cx } from "../../utils";
import { Icons } from "../shared/icons";
import "./password-strength.css";

export interface PasswordRule {
  id: string;
  /** Shown in the list, e.g. "At least 12 characters". */
  label: string;
  test: (password: string) => boolean;
}

const COMMON = ["password", "123456", "12345678", "qwerty", "iloveyou", "admin", "welcome", "letmein", "india123", "abc123", "111111", "password1"];

/** Length, mixed case, a number, a symbol, not a common password. */
export const defaultPasswordRules: PasswordRule[] = [
  { id: "length", label: "At least 8 characters", test: (p) => [...p].length >= 8 },
  { id: "case", label: "Upper and lower case letters", test: (p) => /\p{Lu}/u.test(p) && /\p{Ll}/u.test(p) },
  { id: "number", label: "A number", test: (p) => /\d/.test(p) },
  { id: "symbol", label: "A symbol (like ! or #)", test: (p) => /[^\p{L}\p{N}\s]/u.test(p) },
  { id: "common", label: "Not a common password", test: (p) => p.length > 0 && !COMMON.some((c) => p.toLowerCase().includes(c)) },
];

const LEVELS = ["Too weak", "Weak", "Fair", "Good", "Strong"] as const;

/** 0–4 from the rules met plus length (long passphrases count as strong even without symbols). */
export function scorePassword(password: string, rules: PasswordRule[] = defaultPasswordRules): number {
  if (!password) return 0;
  const met = rules.filter((r) => r.test(password)).length;
  let s = Math.round((met / rules.length) * 4);
  const len = [...password].length;
  if (len >= 16 && met >= rules.length - 2) s = Math.max(s, 4);
  if (len < 8) s = Math.min(s, 1);
  if (!rules.find((r) => r.id === "common")?.test(password) && rules.some((r) => r.id === "common")) s = Math.min(s, 1);
  return s;
}

export interface PasswordStrengthProps {
  /** The password being typed. */
  password: string;
  /** Requirements to list. Default: length, case, number, symbol, not common. */
  rules?: PasswordRule[];
  /** Custom score 0–4 (e.g. from zxcvbn). Default: from the rules. */
  score?: number;
  /** Words for scores 0–4. */
  labels?: [string, string, string, string, string];
  /** Hide the rules list (meter only). */
  hideRules?: boolean;
  /** id for the rules list, to link it from the password input with aria-describedby. */
  id?: string;
  className?: string;
}

/**
 * Strength meter with a checklist. The meter and ticks are visual; screen readers get
 * the list (each rule “met” or “not met”) and a calm, delayed update of the strength.
 */
export function PasswordStrength({ password, rules = defaultPasswordRules, score: scoreProp, labels = [...LEVELS] as PasswordStrengthProps["labels"] & {}, hideRules, id, className }: PasswordStrengthProps) {
  const score = scoreProp ?? scorePassword(password, rules);
  const results = useMemo(() => rules.map((r) => ({ ...r, ok: r.test(password) })), [rules, password]);
  const word = password ? labels[score] : "";
  const [spoken, setSpoken] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSpoken(password ? `Password strength: ${word}.` : ""), 1200);
    return () => clearTimeout(t);
  }, [word, password]);
  return (
    <div className={cx("lk-pwstrength", className)} data-score={password ? score : undefined}>
      <div className="lk-pwstrength__row">
        <div className="lk-pwstrength__meter" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={password ? score : 0} aria-valuetext={word || "Empty"}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} data-on={(password && i < Math.max(1, score)) || undefined} />
          ))}
        </div>
        <span className="lk-pwstrength__word" aria-hidden="true">{word}</span>
      </div>
      {!hideRules && (
        <ul id={id} className="lk-pwstrength__rules" aria-label="Password requirements">
          {results.map((r) => (
            <li key={r.id} data-ok={r.ok || undefined}>
              <span className="lk-pwstrength__tick" aria-hidden="true">{r.ok ? Icons.check : Icons.dot}</span>
              {r.label}
              <span className="lk-sr-only">{r.ok ? ", met" : ", not met"}</span>
            </li>
          ))}
        </ul>
      )}
      <span className="lk-sr-only" aria-live="polite">{spoken}</span>
    </div>
  );
}
