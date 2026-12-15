import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { useControllableState, useFormReset } from "../../hooks";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { useField, useFieldControl } from "../field/Field";
import "./otp-input.css";

export interface OTPInputProps {
  /** Number of boxes. Default 6. */
  length?: number;
  /** The code typed so far (controlled). */
  value?: string;
  defaultValue?: string;
  /** Called on every change with the code so far. */
  onValueChange?: (code: string) => void;
  /** Called once all boxes are filled (typed, pasted or autofilled from SMS). */
  onComplete?: (code: string) => void;
  /** "numeric" (default) accepts digits only and shows the number keypad; "alphanumeric" accepts A–Z and 0–9 (upper-cased). */
  type?: "numeric" | "alphanumeric";
  /** Hide the characters like a password. */
  masked?: boolean;
  /** Submitted as one value. */
  name?: string;
  disabled?: boolean;
  /** Red boxes. Changing it to true (or bumping `errorKey`) shakes the boxes, unless Reduce Motion is on. */
  invalid?: boolean;
  /** Change this to shake again for a repeated wrong code. */
  errorKey?: number;
  /** Focus the first empty box on mount. */
  autoFocus?: boolean;
  /** Group name when not in a Field. Default "Verification code". */
  "aria-label"?: string;
  "aria-describedby"?: string;
  id?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * One-time code boxes: type and it moves on, Backspace goes back, paste (or SMS
 * autofill via autocomplete="one-time-code") fills every box at once.
 */
export function OTPInput({ length = 6, value: valueProp, defaultValue = "", onValueChange, onComplete, type = "numeric", masked, name, disabled, invalid, errorKey = 0, autoFocus, id, size = "md", className, ...aria }: OTPInputProps) {
  const [value, setValue] = useControllableState(valueProp, defaultValue, onValueChange, "OTPInput");
  const field = useField();
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": aria["aria-describedby"], invalid, disabled });
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const reduced = useReducedMotion();
  const [shake, setShake] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useFormReset(root, () => setValue(defaultValue));
  useEffect(() => {
    if (isInvalid && !reduced) setShake((s) => s + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInvalid, errorKey]);
  useEffect(() => {
    if (autoFocus) refs.current[Math.min(value.length, length - 1)]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clean = (s: string) => (type === "numeric" ? s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/\D/g, "") : s.toUpperCase().replace(/[^A-Z0-9]/g, ""));
  // Latest code, ahead of React's re-render: focus moves to the next box before it repaints.
  const live = useRef(value);
  live.current = value;
  const chars = Array.from({ length }, (_, i) => live.current[i] ?? "");
  const update = (next: string, focusAt?: number) => {
    const v = next.slice(0, length);
    const prev = live.current;
    live.current = v;
    setValue(v);
    if (focusAt != null) refs.current[Math.min(focusAt, length - 1)]?.focus();
    if (v.length === length && v !== prev) onComplete?.(v);
  };
  // Write characters starting at box i (typing, paste, SMS autofill all land here).
  const fill = (i: number, raw: string) => {
    const add = clean(raw);
    if (!add) return;
    const arr = Array.from({ length }, (_, k) => live.current[k] ?? "");
    for (let k = 0; k < add.length && i + k < length; k++) arr[i + k] = add[k]!;
    // Keep the code contiguous: no gaps before the last filled box.
    const firstGap = arr.findIndex((c) => !c);
    const joined = (firstGap < 0 ? arr : arr.slice(0, firstGap)).join("");
    update(joined, Math.min(i + add.length, length - 1));
  };

  const onKey = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    const value = live.current;
    if (e.key === "Backspace") {
      e.preventDefault();
      if (chars[i]) update(value.slice(0, i) + value.slice(i + 1), i);
      else if (i > 0) update(value.slice(0, i - 1) + value.slice(i), i - 1);
    } else if (e.key === "Delete") {
      e.preventDefault();
      update(value.slice(0, i) + value.slice(i + 1), i);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
      const d = (e.key === "ArrowRight" ? 1 : -1) * (rtl ? -1 : 1);
      refs.current[Math.max(0, Math.min(length - 1, i + d))]?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      refs.current[e.key === "Home" ? 0 : Math.min(value.length, length - 1)]?.focus();
    }
  };

  return (
    <div
      ref={root}
      role="group"
      dir="ltr"
      aria-label={field ? undefined : (aria["aria-label"] ?? "Verification code")}
      aria-labelledby={field ? field.labelId : undefined}
      aria-describedby={ctl["aria-describedby"]}
      className={cx("lk-otp", className)}
      data-size={size}
      data-invalid={isInvalid || undefined}
      data-shake={shake ? shake % 2 : undefined}
      onAnimationEnd={() => setShake(0)}
    >
      {chars.map((c, i) => (
        <input
          key={i}
          ref={(n) => {
            refs.current[i] = n;
          }}
          id={i === 0 ? ctl.id : undefined}
          className="lk-otp__box"
          type={masked ? "password" : "text"}
          inputMode={type === "numeric" ? "numeric" : "text"}
          pattern={type === "numeric" ? "[0-9]*" : undefined}
          autoComplete={i === 0 ? "one-time-code" : "off"}
          autoCapitalize={type === "alphanumeric" ? "characters" : "off"}
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint={i === length - 1 ? "done" : "next"}
          aria-label={`Character ${i + 1} of ${length}`}
          aria-describedby={i === 0 ? ctl["aria-describedby"] : ctl["aria-errormessage"]}
          aria-invalid={ctl["aria-invalid"]}
          aria-errormessage={ctl["aria-errormessage"]}
          disabled={ctl.disabled}
          value={c}
          data-filled={c ? "" : undefined}
          // Selecting on focus means typing over a box replaces it.
          onFocus={(e) => {
            // Never let focus land after a gap: jump to the first empty box.
            if (i > live.current.length) refs.current[live.current.length]?.focus();
            else e.currentTarget.select();
          }}
          onChange={(e) => {
            const v = e.target.value;
            // Typed over a selected char gives 1 char; SMS autofill gives the whole code.
            const cur = live.current[i] ?? "";
            fill(i, v.length > 1 && cur && v.startsWith(cur) ? v.slice(1) : v);
          }}
          onPaste={(e: ClipboardEvent<HTMLInputElement>) => {
            e.preventDefault();
            fill(Math.min(i, live.current.length), e.clipboardData.getData("text"));
          }}
          onKeyDown={onKey(i)}
        />
      ))}
      {name && <input type="hidden" name={name} value={value} disabled={ctl.disabled} />}
    </div>
  );
}

/**
 * Countdown for “Resend code in 0:30”. Returns seconds left and `restart()`.
 * Runs on the clock (not ticks), so a backgrounded tab still shows the right time.
 */
export function useResendTimer(seconds = 30, start = true) {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [left, setLeft] = useState(start ? seconds : 0);
  useEffect(() => {
    if (start) setEndsAt(Date.now() + seconds * 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (endsAt == null) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [endsAt]);
  return { secondsLeft: left, canResend: left === 0, restart: () => setEndsAt(Date.now() + seconds * 1000) };
}

export interface ResendCodeProps {
  /** Seconds to wait before another code can be sent. Default 30. */
  seconds?: number;
  /** Send a new code. The wait starts again afterwards. */
  onResend: () => void | Promise<void>;
  /** Button text. Default "Resend code". */
  label?: string;
  className?: string;
}

/** “Resend code in 0:27” → “Resend code”. The countdown is silent; screen readers hear only when it's ready. */
export function ResendCode({ seconds = 30, onResend, label = "Resend code", className }: ResendCodeProps) {
  const { secondsLeft, canResend, restart } = useResendTimer(seconds);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (canResend) setSaid(`You can now ${label.toLowerCase()}.`);
  }, [canResend, label]);
  const mm = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;
  return (
    <span className={cx("lk-resend", className)}>
      <button
        type="button"
        className="lk-resend__btn"
        aria-disabled={!canResend || busy || undefined}
        onClick={async () => {
          if (!canResend || busy) return;
          setBusy(true);
          setSaid("");
          try {
            await onResend();
            setSaid("A new code is on its way.");
          } finally {
            setBusy(false);
            restart();
          }
        }}
      >
        {label}
        {!canResend && (
          <span className="lk-resend__time" role="timer" aria-live="off">
            {" "}in {mm}
          </span>
        )}
      </button>
      <span className="lk-sr-only" role="status">
        {said}
      </span>
    </span>
  );
}
