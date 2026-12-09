import { useState } from "react";
import { Link, useLocation } from "react-router";
import { useAuth } from "../../contexts/AuthContext";
import { usePermissions } from "../../contexts/PermissionsContext";
import Button from "../ui/Button";
import { SproutIcon } from "../ui/Icons";

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

const navLinkBase =
  "inline-flex min-h-11 items-center justify-center rounded-[9px] px-3 text-[13px] font-bold transition-colors focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] sm:min-h-9";

const navLinkActive = "bg-surface2 text-greenDeep";
const navLinkIdle = "text-muted hover:bg-surface-hover hover:text-ink";

export default function Header() {
  const { user, signOut } = useAuth();
  const { profile } = usePermissions();
  const location = useLocation();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const identity = profile?.displayName || user?.email || "Signed in";
  const isHome = location.pathname === "/";
  const isInventorySection =
    location.pathname === "/" || location.pathname.startsWith("/category/");
  const isActivity = location.pathname === "/activity";

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <header className="border-b border-line bg-surface-raised">
      <div className="mx-auto flex w-full max-w-[1540px] flex-wrap items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-6">
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2 rounded-[10px] focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px]"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-greenDeep text-white">
            <SproutIcon className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <strong className="block truncate text-[13px] font-extrabold text-greenDeep sm:text-[15px]">
              Farm Manager's Inventory
            </strong>
            <small className="block text-[10px] text-muted sm:text-[11px]">Farm inventory</small>
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="order-3 flex w-full items-center gap-1 sm:order-none sm:w-auto"
        >
          <Link
            to="/"
            aria-current={isHome ? "page" : undefined}
            className={cx(navLinkBase, isInventorySection ? navLinkActive : navLinkIdle)}
          >
            Inventory
          </Link>
          <Link
            to="/activity"
            aria-current={isActivity ? "page" : undefined}
            className={cx(navLinkBase, isActivity ? navLinkActive : navLinkIdle)}
          >
            Activity Log
          </Link>
        </nav>

        <div className="ms-auto flex min-w-0 items-center gap-2">
          <span
            className="truncate max-w-[140px] text-[12px] text-muted sm:max-w-[260px]"
            title={identity}
          >
            {identity}
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleSignOut}
            disabled={isSigningOut}
            isLoading={isSigningOut}
          >
            {isSigningOut ? "Signing out…" : "Sign Out"}
          </Button>
        </div>
      </div>
    </header>
  );
}
