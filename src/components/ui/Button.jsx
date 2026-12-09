import { forwardRef } from "react";
import { SpinnerIcon } from "./Icons";

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

const base =
  "inline-flex select-none items-center justify-center gap-2 rounded-[10px] border text-[14px] font-bold leading-none transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] motion-reduce:transform-none";

const variants = {
  primary: "border-greenDeep bg-greenDeep text-white hover:border-green hover:bg-green",
  secondary: "border-line bg-surface-raised text-greenDeep hover:bg-surface-hover",
  mint: "border-greenDeep/20 bg-surface3 text-greenDeep hover:bg-mint-hover",
  quiet: "border-transparent bg-transparent text-greenDeep hover:bg-surface-hover",
  ghost: "border-transparent bg-transparent text-muted hover:bg-surface-hover hover:text-ink",
  danger: "border-danger bg-danger text-white hover:brightness-95"
};

const sizes = {
  sm: "min-h-11 px-3 text-[13px] sm:min-h-9",
  md: "min-h-11 px-4",
  lg: "min-h-12 px-5 text-[15px]"
};

const Button = forwardRef(function Button(
  {
    as: Comp = "button",
    variant = "primary",
    size = "md",
    type,
    isLoading = false,
    leftIcon,
    rightIcon,
    className,
    children,
    disabled,
    ...rest
  },
  ref
) {
  const isNativeButton = Comp === "button";

  return (
    <Comp
      ref={ref}
      type={isNativeButton ? type ?? "button" : undefined}
      disabled={isNativeButton ? disabled || isLoading : undefined}
      aria-busy={isLoading || undefined}
      className={cx(
        base,
        variants[variant] ?? variants.primary,
        sizes[size] ?? sizes.md,
        className
      )}
      {...rest}
    >
      {isLoading ? <SpinnerIcon className="h-4 w-4 animate-spin" /> : leftIcon}
      {children}
      {!isLoading ? rightIcon : null}
    </Comp>
  );
});

export default Button;
