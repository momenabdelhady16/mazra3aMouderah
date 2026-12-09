import { forwardRef, useId } from "react";
import { ChevronDownIcon } from "./Icons";

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

const fieldBase =
  "min-h-11 w-full appearance-none rounded-[9px] border py-2 pl-3 pr-10 text-[15px] text-ink transition-colors focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-muted";

const Select = forwardRef(function Select(
  {
    id,
    label,
    error,
    hint,
    options,
    placeholder,
    required = false,
    className,
    wrapperClassName,
    children,
    ...rest
  },
  ref
) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;
  const hintId = `${selectId}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <div className={cx("flex w-full flex-col gap-1.5", wrapperClassName)}>
      {label ? (
        <label htmlFor={selectId} className="text-[12px] font-bold text-ink">
          {label}
          {required ? (
            <span className="text-danger" aria-hidden="true">
              {" "}
              *
            </span>
          ) : null}
        </label>
      ) : null}
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cx(fieldBase, error ? "border-danger bg-dangerSoft" : "border-line bg-white", className)}
          {...rest}
        >
          {placeholder ? <option value="">{placeholder}</option> : null}
          {Array.isArray(options)
            ? options.map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}
                </option>
              ))
            : null}
          {children}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-[12px] font-semibold text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-[12px] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export default Select;
