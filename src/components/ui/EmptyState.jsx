function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  ...rest
}) {
  return (
    <div
      role="status"
      className={cx(
        "flex flex-col items-center justify-center gap-3 rounded-[14px] border border-line bg-surface-raised px-6 py-12 text-center",
        className
      )}
      {...rest}
    >
      {Icon ? (
        <span className="grid h-14 w-14 place-items-center rounded-full bg-surface text-greenDeep">
          <Icon className="h-7 w-7" />
        </span>
      ) : null}
      {title ? <p className="text-[16px] font-extrabold text-ink">{title}</p> : null}
      {description ? (
        <p className="max-w-[42ch] text-[14px] leading-relaxed text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
