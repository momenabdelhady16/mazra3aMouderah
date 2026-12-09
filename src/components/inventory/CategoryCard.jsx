import { Link } from "react-router";
import Badge from "../ui/Badge";
import { ArrowRightIcon, categoryIcons } from "../ui/Icons";

function formatCount(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "—";
  return numeric.toLocaleString("en-EG", { maximumFractionDigits: 0 });
}

export default function CategoryCard({ schema, count, isLoading = false }) {
  const Icon = categoryIcons[schema.icon];
  const numericCount = Number(count);
  const tone = Number.isFinite(numericCount) && numericCount > 0 ? "mint" : "neutral";

  return (
    <li>
      <Link
        to={`/category/${schema.id}`}
        className="group flex min-h-[92px] items-center gap-3 rounded-[14px] border border-line bg-surface-raised p-4 transition-colors hover:border-green/40 hover:bg-surface-hover focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px]"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-surface text-greenDeep">
          {Icon ? <Icon className="h-6 w-6" /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[15px] font-bold text-ink">
            {schema.title}
          </strong>
          <span className="mt-0.5 block text-[12px] text-muted">Open category</span>
        </span>
        <Badge tone={tone}>{isLoading ? "…" : `${formatCount(count)} available`}</Badge>
        <ArrowRightIcon className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none" />
      </Link>
    </li>
  );
}
