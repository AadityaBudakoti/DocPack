import { useId, useRef, useState, type ReactNode } from "react";
import { Checkbox } from "../../checkbox/Checkbox";
import { useControllableState, useFormReset } from "../../hooks";
import { cx } from "../../utils";
import { FieldMessages } from "../field/Field";
import { joinIds } from "../shared/text";
import "../field/field.css";
import "./checkbox-group.css";

export interface CheckboxGroupOption<V extends string = string> {
  value: V;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export interface CheckboxGroupProps<V extends string = string> {
  options: CheckboxGroupOption<V>[];
  /** Checked values (controlled), in option order. */
  value?: V[];
  defaultValue?: V[];
  onValueChange?: (value: V[]) => void;
  /** Group label, rendered as the <legend>. */
  label: ReactNode;
  hideLabel?: boolean;
  hint?: ReactNode;
  /** Error under the group; marks it invalid. */
  error?: ReactNode;
  invalid?: boolean;
  /** Every checked box submits `name=value`. */
  name?: string;
  disabled?: boolean;
  /** Fewest picks. Shown in the counter line (“Choose at least 2”); enforce it on submit. */
  min?: number;
  /** Most picks. Once reached, the other boxes are unavailable and say why. */
  max?: number;
  /** Adds a “Select all” box with a mixed state. Pass a string to change its text. Ignored when `max` is below the number of options. */
  selectAll?: boolean | string;
  orientation?: "vertical" | "horizontal";
  /** id of the fieldset (ErrorSummary focuses the first box). */
  id?: string;
  className?: string;
}

/** A labelled group of checkboxes with optional select-all and min/max limits. */
export function CheckboxGroup<V extends string = string>({ options, value: valueProp, defaultValue = [], onValueChange, label, hideLabel, hint, error, invalid, name, disabled, min, max, selectAll, orientation = "vertical", id, className }: CheckboxGroupProps<V>) {
  const [value, setValue] = useControllableState(valueProp, defaultValue, onValueChange, "CheckboxGroup");
  const auto = useId();
  const ref = useRef<HTMLFieldSetElement>(null);
  const [notice, setNotice] = useState("");
  useFormReset(ref, () => {
    setValue(defaultValue);
    setNotice("");
  });
  const hasError = error != null && error !== false && error !== "";
  const hintId = hint ? `${auto}-hint` : undefined;
  const errorId = hasError ? `${auto}-err` : undefined;
  const limitId = min != null || max != null ? `${auto}-limit` : undefined;
  const reasonId = `${auto}-reason`;
  const full = max != null && value.length >= max;
  const enabledOpts = options.filter((o) => !o.disabled);
  const showAll = !!selectAll && (max == null || max >= enabledOpts.length);
  const checkedEnabled = enabledOpts.filter((o) => value.includes(o.value)).length;
  const inOrder = (vals: V[]) => options.map((o) => o.value).filter((v) => vals.includes(v));

  const limitText =
    min != null && max != null
      ? min === max
        ? `Choose ${min}`
        : `Choose ${min}–${max}`
      : min != null
        ? `Choose at least ${min}`
        : max != null
          ? `Choose up to ${max}`
          : "";

  return (
    <fieldset ref={ref} id={id} className={cx("lk-fieldset lk-cgroup", className)} aria-describedby={joinIds(errorId, hintId, limitId)} disabled={disabled} data-invalid={hasError || invalid || undefined}>
      <legend className={hideLabel ? "lk-sr-only" : undefined}>{label}</legend>
      {showAll && (
        <Checkbox
          className="lk-cgroup__all"
          checked={checkedEnabled === enabledOpts.length && enabledOpts.length > 0}
          indeterminate={checkedEnabled > 0 && checkedEnabled < enabledOpts.length}
          onCheckedChange={() => {
            const allOn = checkedEnabled === enabledOpts.length;
            const keep = value.filter((v) => options.find((o) => o.value === v)?.disabled);
            setValue(inOrder(allOn ? keep : [...keep, ...enabledOpts.map((o) => o.value)]));
            setNotice("");
          }}
        >
          {typeof selectAll === "string" ? selectAll : "Select all"}
        </Checkbox>
      )}
      <div className="lk-cgroup__list" data-orientation={orientation} data-indent={showAll || undefined}>
        {options.map((o) => {
          const on = value.includes(o.value);
          const blocked = full && !on && !o.disabled;
          return (
            <Checkbox
              key={o.value}
              name={name}
              value={o.value}
              checked={on}
              disabled={o.disabled}
              aria-disabled={blocked || undefined}
              aria-describedby={blocked ? reasonId : undefined}
              aria-invalid={hasError || invalid || undefined}
              data-blocked={blocked || undefined}
              description={o.description}
              onCheckedChange={(c) => {
                if (c && full) {
                  setNotice(`You can choose up to ${max}. Untick one to choose another.`);
                  return;
                }
                setNotice("");
                setValue(inOrder(c ? [...value, o.value] : value.filter((v) => v !== o.value)));
              }}
            >
              {o.label}
            </Checkbox>
          );
        })}
      </div>
      {limitText && (
        <p id={limitId} className="lk-cgroup__limit" data-full={full || undefined}>
          {limitText}
          {max != null && <span aria-hidden="true"> · {value.length}/{max}</span>}
        </p>
      )}
      <span id={reasonId} className="lk-sr-only">
        {full ? `Limit reached: ${max} chosen.` : ""}
      </span>
      <p className="lk-cgroup__notice" role="status">
        {notice}
      </p>
      <FieldMessages hint={hint} hintId={hintId} error={error} errorId={errorId} />
    </fieldset>
  );
}
