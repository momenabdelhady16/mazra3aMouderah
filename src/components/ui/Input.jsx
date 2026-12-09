import { forwardRef, useId } from "react";

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

const fieldBase =
  "min-h-11 w-full rounded-[9px] border px-3 text-[15px] text-ink transition-colors placeholder:text-[#6e7d71] focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-muted";

const Input = forwardRef(function Input(
  {
    id,
    label,
    error,
    hint,
    leadingIcon,
    trailing,
    required = false,
    type = "text",
    className,
    wrapperClassName,
    ...rest
  },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <div className={cx("flex w-full flex-col gap-1.5", wrapperClassName)}>
      {label ? (
        <label htmlFor={inputId} className="text-[12px] font-bold text-ink">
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
        {leadingIcon ? (
          <span className="pointer-events-none absolute inset-y-0 left-0 flex w-11 items-center justify-center text-muted">
            {leadingIcon}
          </span>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          type={type}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cx(
            fieldBase,
            type === "number" && "tabular-nums",
            leadingIcon && "pl-11",
            trailing && "pr-12",
            error ? "border-danger bg-dangerSoft" : "border-line bg-white",
            className
          )}
          {...rest}
        />
        {trailing ? (
          <span className="absolute inset-y-0 right-0 flex items-center pr-1">
            {trailing}
          </span>
        ) : null}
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

export default Input;
