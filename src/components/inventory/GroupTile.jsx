import { Link } from "react-router";
import Badge from "../ui/Badge";
import { ChevronRightIcon } from "../ui/Icons";

function formatCount(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  return numeric.toLocaleString("en-EG", { maximumFractionDigits: 0 });
}

export default function GroupTile({ categoryId, group }) {
  const title = group.title || group.groupKey || "Group";
  const availableCount = Number(group.availableCount) || 0;
  const totalCount = Number(group.totalCount) || 0;
  const isEmpty = availableCount === 0 && totalCount > 0;

  return (
    <li>
      <Link
        to={`/category/${categoryId}?group=${encodeURIComponent(title)}`}
        className={
          isEmpty
            ? "flex min-h-[76px] items-center gap-3 rounded-[12px] border-2 border-danger bg-surface-clean p-4 transition-colors focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px]"
            : "flex min-h-[76px] items-center gap-3 rounded-[12px] border border-line bg-surface-raised p-4 transition-colors hover:border-green/40 hover:bg-surface-hover focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px]"
        }
      >
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[15px] font-bold text-ink">{title}</strong>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted tabular-nums">
            <span>{formatCount(availableCount)} available</span>
            <span>{formatCount(totalCount)} total</span>
          </span>
        </span>
        {isEmpty ? (
          <Badge tone="danger">0 available</Badge>
        ) : (
          <Badge tone={availableCount > 0 ? "mint" : "neutral"}>
            {formatCount(availableCount)} available
          </Badge>
        )}
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" />
      </Link>
    </li>
  );
}
