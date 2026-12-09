function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

const tones = {
  neutral: "border-line bg-surface text-ink",
  mint: "border-greenDeep/20 bg-surface3 text-greenDeep",
  success: "border-greenDeep/25 bg-surface3 text-greenDeep",
  warning: "border-[#eab308]/60 bg-[#fef9c3] text-[#7a5c00]",
  danger: "border-danger/40 bg-dangerSoft text-danger",
  info: "border-green/30 bg-surface-raised text-green-active",
  outline: "border-line bg-transparent text-muted"
};

const sizes = {
  sm: "px-2 py-0.5 text-[11px]",
  md: "px-2.5 py-0.5 text-[12px]"
};

export default function Badge({
  tone = "neutral",
  size = "md",
  className,
  children,
  ...rest
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border font-bold leading-tight tabular-nums",
        tones[tone] ?? tones.neutral,
        sizes[size] ?? sizes.md,
        className
      )}
      {...rest}
    >
      {children}
    </span>
  );
}
