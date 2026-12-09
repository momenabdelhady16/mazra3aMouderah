import { Link } from "react-router";
import { ChevronRightIcon } from "./Icons";

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

export default function Breadcrumb({ items = [], className, ...rest }) {
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className={cx("w-full", className)} {...rest}>
      <ol className="flex flex-wrap items-center gap-1 text-[12px] font-bold text-muted">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          const key = `${item.label ?? "item"}-${index}`;
          return (
            <li key={key} className="flex items-center gap-1">
              {index > 0 ? (
                <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-line" />
              ) : null}
              {isLast || (!item.to && typeof item.onClick !== "function") ? (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={cx("px-1 py-2", isLast ? "text-ink" : "text-muted")}
                >
                  {item.label}
                </span>
              ) : item.to ? (
                <Link
                  to={item.to}
                  className="rounded-[6px] px-1 py-2 text-greenDeep hover:underline focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px]"
                >
                  {item.label}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={item.onClick}
                  className="rounded-[6px] px-1 py-2 text-greenDeep hover:underline focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px]"
                >
                  {item.label}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
