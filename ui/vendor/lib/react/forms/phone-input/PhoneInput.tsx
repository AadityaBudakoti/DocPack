import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useControllableState, useFormReset, useIsoLayoutEffect } from "../../hooks";
import { cx } from "../../utils";
import { useField, useFieldControl } from "../field/Field";
import { useDefaultLocale } from "../calendar/dates";
import { Icons } from "../shared/icons";
import { ListPopover, OptionList, optionId, step, type ListOption } from "../shared/listbox";
import { matches } from "../shared/text";
import type { FieldSize } from "../text-input/TextInput";
import "../shared/control.css";
import "../input-group/input-group.css";
import "./phone-input.css";

export interface PhoneCountry {
  /** ISO 3166 code, e.g. "IN". "ZZ" means “Other” (type the full +code). */
  iso: string;
  /** Dial code without "+", e.g. "91". */
  dial: string;
  /** National number grouping, # = digit. */
  pattern?: string;
  /** Valid national number lengths (digits). */
  lengths?: number[];
  /** Drop this leading digit people often type (the trunk prefix "0"). */
  trunk?: string;
}

/** A short list of common countries (no flags). Pass your own `countries` for more. */
export const PHONE_COUNTRIES: PhoneCountry[] = [
  { iso: "IN", dial: "91", pattern: "##### #####", lengths: [10], trunk: "0" },
  { iso: "US", dial: "1", pattern: "(###) ###-####", lengths: [10], trunk: "1" },
  { iso: "CA", dial: "1", pattern: "(###) ###-####", lengths: [10], trunk: "1" },
  { iso: "GB", dial: "44", pattern: "#### ######", lengths: [10], trunk: "0" },
  { iso: "AE", dial: "971", pattern: "## ### ####", lengths: [9], trunk: "0" },
  { iso: "SA", dial: "966", pattern: "## ### ####", lengths: [9], trunk: "0" },
  { iso: "QA", dial: "974", pattern: "#### ####", lengths: [8] },
  { iso: "KW", dial: "965", pattern: "#### ####", lengths: [8] },
  { iso: "OM", dial: "968", pattern: "#### ####", lengths: [8] },
  { iso: "SG", dial: "65", pattern: "#### ####", lengths: [8] },
  { iso: "MY", dial: "60", pattern: "## ### ####", lengths: [9, 10], trunk: "0" },
  { iso: "AU", dial: "61", pattern: "### ### ###", lengths: [9], trunk: "0" },
  { iso: "NZ", dial: "64", pattern: "## ### ####", lengths: [8, 9, 10], trunk: "0" },
  { iso: "DE", dial: "49", pattern: "#### #######", lengths: [10, 11], trunk: "0" },
  { iso: "FR", dial: "33", pattern: "# ## ## ## ##", lengths: [9], trunk: "0" },
  { iso: "IE", dial: "353", pattern: "## ### ####", lengths: [9], trunk: "0" },
  { iso: "NP", dial: "977", pattern: "### ### ####", lengths: [10], trunk: "0" },
  { iso: "BD", dial: "880", pattern: "#### ######", lengths: [10], trunk: "0" },
  { iso: "LK", dial: "94", pattern: "## ### ####", lengths: [9], trunk: "0" },
  { iso: "PK", dial: "92", pattern: "### #######", lengths: [10], trunk: "0" },
  { iso: "JP", dial: "81", pattern: "## #### ####", lengths: [10], trunk: "0" },
  { iso: "ZA", dial: "27", pattern: "## ### ####", lengths: [9], trunk: "0" },
  { iso: "ZZ", dial: "" },
];

/** Groups digits by a pattern: ("9876543210", "##### #####") → "98765 43210". Extra digits are appended. */
export function formatNational(digits: string, pattern?: string): string {
  if (!pattern || !digits) return digits;
  let out = "";
  let i = 0;
  for (const ch of pattern) {
    if (i >= digits.length) break;
    if (ch === "#") out += digits[i++];
    else out += ch;
  }
  return out + digits.slice(i);
}

export interface PhoneValueDetails {
  country: string;
  /** Digits of the national number. */
  national: string;
  /** True when the length fits the country (no carrier check). */
  valid: boolean;
}

export interface PhoneInputProps {
  /** E.164 number, e.g. "+919876543210" (controlled). "" when empty. */
  value?: string;
  defaultValue?: string;
  /** Called with the E.164 number and details (country, national digits, whether the length is valid). */
  onValueChange?: (e164: string, details: PhoneValueDetails) => void;
  /** Selected country ISO code (controlled). */
  country?: string;
  /** Starting country. Default "IN". */
  defaultCountry?: string;
  onCountryChange?: (iso: string) => void;
  /** Countries offered, in order. Default PHONE_COUNTRIES (common ones + Other). */
  countries?: PhoneCountry[];
  /** Locale for country names (Intl.DisplayNames). Default: the browser's language. */
  locale?: string;
  /** Submitted as E.164. */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  size?: FieldSize;
  id?: string;
  placeholder?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  className?: string;
}

const digitsOf = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/\D/g, "");

/**
 * Phone number with a searchable country picker (names and dial codes, no flags),
 * grouping as you type, and E.164 output. Pasting “+1 415…” switches the country.
 */
export function PhoneInput({
  value: valueProp,
  defaultValue = "",
  onValueChange,
  country: countryProp,
  defaultCountry = "IN",
  onCountryChange,
  countries = PHONE_COUNTRIES,
  locale: localeProp,
  name,
  required,
  disabled,
  invalid,
  size = "md",
  id,
  placeholder,
  className,
  ...aria
}: PhoneInputProps) {
  const locale = useDefaultLocale(localeProp);
  const field = useField();
  const findByDial = (all: string, prefer?: string): { c: PhoneCountry; rest: string } | null => {
    let best: PhoneCountry | null = null;
    for (const c of countries) {
      if (!c.dial || !all.startsWith(c.dial)) continue;
      if (!best || c.dial.length > best.dial.length || (c.dial === best.dial && c.iso === prefer)) best = c;
    }
    return best ? { c: best, rest: all.slice(best.dial.length) } : null;
  };
  const initial = useMemo(() => {
    const d = digitsOf(defaultValue);
    const hit = defaultValue.startsWith("+") ? findByDial(d, countryProp ?? defaultCountry) : null;
    return { country: hit?.c.iso ?? countryProp ?? defaultCountry, national: hit ? hit.rest : d };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [iso, setIso] = useControllableState(countryProp, initial.country, onCountryChange, "PhoneInput");
  const c = countries.find((x) => x.iso === iso) ?? countries[0]!;
  const [national, setNational] = useState(initial.national);
  const e164 = (cc: PhoneCountry, n: string) => (n ? (cc.dial ? `+${cc.dial}${n}` : `+${n}`) : "");
  const [value, setValue] = useControllableState(valueProp, e164(c, initial.national), undefined, "PhoneInput");
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": aria["aria-describedby"], invalid, required, disabled });
  const input = useRef<HTMLInputElement | null>(null);
  const caretDigits = useRef<number | null>(null);
  useFormReset(input, () => {
    setIso(initial.country);
    setNational(initial.national);
  });

  // Controlled value from outside: split it back into country + national digits.
  useEffect(() => {
    if (valueProp === undefined) return;
    if (valueProp === e164(c, national)) return;
    const d = digitsOf(valueProp);
    const hit = valueProp.startsWith("+") ? findByDial(d, iso) : null;
    if (hit) {
      if (hit.c.iso !== iso) setIso(hit.c.iso);
      setNational(hit.rest);
    } else setNational(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueProp]);

  const emit = (cc: PhoneCountry, n: string) => {
    setNational(n);
    const v = e164(cc, n);
    setValue(v);
    onValueChange?.(v, { country: cc.iso, national: n, valid: cc.lengths ? cc.lengths.includes(n.length) : n.length >= 6 && n.length <= 15 });
  };

  const onText = (raw: string, caret: number | null) => {
    const trimmed = raw.trim();
    // Full international number (typed, pasted or autofilled): pick the country from the code.
    if ((trimmed.startsWith("+") || trimmed.startsWith("00")) && c.iso !== "ZZ") {
      const all = digitsOf(trimmed).replace(/^00/, "");
      const hit = findByDial(all, iso);
      if (hit) {
        if (hit.c.iso !== iso) setIso(hit.c.iso);
        caretDigits.current = null;
        return emit(hit.c, hit.rest.slice(0, 15));
      }
    }
    let d = digitsOf(raw);
    if (c.trunk && d.length > (c.lengths ? Math.max(...c.lengths) : 15) - 0 && d.startsWith(c.trunk)) d = d.slice(c.trunk.length);
    else if (c.trunk === "0" && d.startsWith("0")) d = d.slice(1);
    const maxLen = c.lengths ? Math.max(...c.lengths) : 15;
    d = d.slice(0, maxLen);
    caretDigits.current = caret == null ? null : digitsOf(raw.slice(0, caret)).length - (raw.slice(0, caret).match(/^\s*0/) && c.trunk === "0" ? 1 : 0);
    emit(c, d);
  };

  const shown = formatNational(national, c.pattern);
  // Put the caret back after the same number of digits once the grouping is re-applied.
  useIsoLayoutEffect(() => {
    const el = input.current;
    const n = caretDigits.current;
    if (!el || n == null || document.activeElement !== el) return;
    let pos = 0;
    let seen = 0;
    while (pos < shown.length && seen < n) {
      if (/\d/.test(shown[pos]!)) seen++;
      pos++;
    }
    el.setSelectionRange(pos, pos);
    caretDigits.current = null;
  }, [shown]);

  const names = useMemo(() => {
    let dn: Intl.DisplayNames | null = null;
    try {
      dn = new Intl.DisplayNames([locale], { type: "region" });
    } catch {
      /* old browser */
    }
    return (code: string) => (code === "ZZ" ? "Other" : (dn?.of(code) ?? code));
  }, [locale]);

  const sample = c.pattern ? formatNational("9".repeat(c.lengths?.[0] ?? 10), c.pattern).replace(/9/g, "0") : "Number with country code";
  return (
    <div className={cx("lk-igroup lk-phone", className)} data-size={size} data-variant="segment">
      <span className="lk-igroup__addon" data-side="pre" data-kind="control">
        <CountryPicker
          countries={countries}
          value={iso}
          nameOf={names}
          disabled={ctl.disabled}
          labelledBy={field?.labelId}
          onChange={(next) => {
            setIso(next);
            const nc = countries.find((x) => x.iso === next)!;
            emit(nc, national.slice(0, nc.lengths ? Math.max(...nc.lengths) : 15));
            requestAnimationFrame(() => input.current?.focus());
          }}
        />
      </span>
      <div className="lk-control lk-phone__field" data-size={size} data-invalid={isInvalid || undefined} data-disabled={ctl.disabled || undefined}>
        {c.iso === "ZZ" && <span className="lk-phone__plus" aria-hidden="true">+</span>}
        <input
          ref={input}
          {...ctl}
          aria-label={aria["aria-label"]}
          className="lk-control__input"
          type="tel"
          dir="ltr"
          inputMode="tel"
          autoComplete={c.iso === "ZZ" ? "tel" : "tel-national"}
          placeholder={placeholder ?? sample}
          value={shown}
          onChange={(e) => onText(e.target.value, e.target.selectionStart)}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (/^\s*(\+|00)/.test(t)) {
              e.preventDefault();
              onText(t, null);
            }
          }}
        />
      </div>
      <span className="lk-sr-only">{c.dial ? `Country code plus ${c.dial}` : ""}</span>
      {name && <input type="hidden" name={name} value={value} disabled={ctl.disabled} />}
    </div>
  );
}

function CountryPicker({ countries, value, nameOf, onChange, disabled, labelledBy }: { countries: PhoneCountry[]; value: string; nameOf: (iso: string) => string; onChange: (iso: string) => void; disabled?: boolean; labelledBy?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(-1);
  const [scrollKey, setScrollKey] = useState(0);
  const btn = useRef<HTMLButtonElement | null>(null);
  const search = useRef<HTMLInputElement | null>(null);
  const listId = useId();
  const btnId = useId();
  const current = countries.find((c) => c.iso === value);
  const opts: ListOption[] = useMemo(
    () => countries.map((c) => ({ value: c.iso, label: nameOf(c.iso), aside: c.dial ? `+${c.dial}` : "", keywords: [c.iso, c.dial, `+${c.dial}`] })),
    [countries, nameOf],
  );
  const shown = useMemo(() => (q.trim() ? opts.filter((o) => matches([o.label, ...(o.keywords ?? [])].join(" "), q.replace(/^\+/, ""))) : opts), [opts, q]);
  const order = shown.map((_, i) => i);
  const all = () => true;
  const move = (i: number) => {
    setActive(i);
    setScrollKey((k) => k + 1);
  };
  const openList = () => {
    setQ("");
    setOpen(true);
    move(Math.max(0, opts.findIndex((o) => o.value === value)));
    setTimeout(() => search.current?.focus(), 0);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };
  const pick = (i: number) => {
    const o = shown[i];
    if (!o) return;
    setOpen(false);
    onChange(o.value);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(step(order, all, active, e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") close(false);
  };
  return (
    <ListPopover
      open={open}
      onOpenChange={(o) => (o ? openList() : setOpen(false))}
      anchorRef={btn}
      takeFocus
      className="lk-phone__pop"
      anchor={
        <button
          ref={btn}
          id={btnId}
          type="button"
          className="lk-phone__country"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${value === "ZZ" ? "Other" : value}${current?.dial ? ` +${current.dial}` : ""}, country: ${nameOf(value)}`}
          aria-describedby={labelledBy}
          disabled={disabled}
          onClick={() => (open ? close() : openList())}
          onKeyDown={(e) => {
            if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !open) {
              e.preventDefault();
              openList();
            }
          }}
        >
          <span className="lk-phone__iso">{value === "ZZ" ? "Other" : value}</span>
          {current?.dial && <span className="lk-phone__dial">+{current.dial}</span>}
          <span className="lk-phone__chev">{Icons.chevronDown}</span>
        </button>
      }
    >
      <div className="lk-listsearch">
        <div className="lk-control" data-size="sm">
          <span className="lk-control__icon">{Icons.search}</span>
          <input
            ref={search}
            className="lk-control__input"
            type="text"
            role="combobox"
            aria-label="Search countries"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={active >= 0 && shown[active] ? optionId(listId, active) : undefined}
            autoComplete="off"
            placeholder="Country or code"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              move(0);
            }}
            onKeyDown={onKey}
          />
        </div>
      </div>
      <OptionList
        id={listId}
        options={shown}
        active={active}
        scrollKey={scrollKey}
        isSelected={(v) => v === value}
        onActive={setActive}
        onPick={pick}
        query={q.replace(/^\+/, "")}
        label="Countries"
        empty={<div className="lk-listmsg" role="presentation">No country matches “{q}”. Choose Other to type the code.</div>}
      />
    </ListPopover>
  );
}
