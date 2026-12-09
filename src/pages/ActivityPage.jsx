import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { usePermissions } from "../contexts/PermissionsContext";
import { useWorkspace } from "../components/layout/AppShell";
import { useStaleFocusRefresh } from "../hooks/useStaleFocusRefresh";
import {
  HistoryErrorAlert,
  HistoryEventCard,
  HistoryLoadingSkeleton,
  formatHistoryError
} from "../components/inventory/ItemHistoryDrawer";
import Badge from "../components/ui/Badge";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import Select from "../components/ui/Select";
import { HistoryIcon } from "../components/ui/Icons";
import { getUserActivity } from "../services/inventoryQueries";
import { listUsersForReports } from "../services/userService";

const PAGE_SIZE = 50;

function formatUserOption(user) {
  const displayName = user.displayName?.trim() ?? "";
  const email = user.email?.trim() ?? "";
  if (displayName && email) return `${displayName} (${email})`;
  return displayName || email || user.uid;
}

export default function ActivityPage() {
  const { user } = useAuth();
  const { profile, can } = usePermissions();
  const { refreshToken, requestRefresh, finishRefresh, hasBlockingOverlay } = useWorkspace();

  const canReports = can("reports");
  const canViewCost = can("viewCost");

  const [staffUsers, setStaffUsers] = useState([]);
  const [isStaffLoading, setIsStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState(null);
  const [staffRetryToken, setStaffRetryToken] = useState(0);

  const [selectedActorUid, setSelectedActorUid] = useState(user?.uid ?? "");
  const [events, setEvents] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [retryToken, setRetryToken] = useState(0);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);

  const requestSeq = useRef(0);
  const staffSeq = useRef(0);

  const actorUid = canReports ? selectedActorUid : user?.uid ?? "";

  useEffect(() => {
    document.title = "Activity Log — Farm Manager's Inventory";
  }, []);

  useEffect(() => {
    setSelectedActorUid(user?.uid ?? "");
  }, [user?.uid]);

  useEffect(() => {
    if (!canReports) {
      staffSeq.current += 1;
      setStaffUsers([]);
      setIsStaffLoading(false);
      setStaffError(null);
      return;
    }

    const seq = ++staffSeq.current;
    setIsStaffLoading(true);
    setStaffError(null);

    listUsersForReports()
      .then((users) => {
        if (seq !== staffSeq.current) return;
        setStaffUsers(users);
      })
      .catch((loadError) => {
        if (seq !== staffSeq.current) return;
        setStaffError(formatHistoryError(loadError, "staff"));
      })
      .finally(() => {
        if (seq !== staffSeq.current) return;
        setIsStaffLoading(false);
      });

    return () => {
      staffSeq.current += 1;
    };
  }, [canReports, staffRetryToken]);

  useEffect(() => {
    if (!actorUid) {
      requestSeq.current += 1;
      setEvents([]);
      setCursor(null);
      setHasMore(false);
      setIsLoading(false);
      setIsLoadingMore(false);
      setError(null);
      setLastFetchedAt(null);
      finishRefresh();
      return undefined;
    }

    const seq = ++requestSeq.current;
    setEvents([]);
    setCursor(null);
    setHasMore(false);
    setIsLoading(true);
    setIsLoadingMore(false);
    setError(null);
    setLastFetchedAt(null);

    getUserActivity({ actorUid, limitCount: PAGE_SIZE })
      .then((page) => {
        if (seq !== requestSeq.current) return;
        setEvents(page.events);
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
        setLastFetchedAt(Date.now());
      })
      .catch((loadError) => {
        if (seq !== requestSeq.current) return;
        setError(formatHistoryError(loadError));
      })
      .finally(() => {
        if (seq !== requestSeq.current) return;
        setIsLoading(false);
        finishRefresh();
      });

    return () => {
      requestSeq.current += 1;
    };
  }, [actorUid, refreshToken, retryToken, finishRefresh]);

  const loadMore = useCallback(async () => {
    if (!actorUid || !cursor || !hasMore || isLoading || isLoadingMore) return;

    const seq = requestSeq.current;
    setIsLoadingMore(true);
    setError(null);

    try {
      const page = await getUserActivity({
        actorUid,
        limitCount: PAGE_SIZE,
        cursor
      });
      if (seq !== requestSeq.current) return;

      setEvents((previous) => {
        const seen = new Set(previous.map((event) => event.id));
        return [...previous, ...page.events.filter((event) => !seen.has(event.id))];
      });
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      setLastFetchedAt(Date.now());
    } catch (loadError) {
      if (seq !== requestSeq.current) return;
      setError(formatHistoryError(loadError));
    } finally {
      if (seq === requestSeq.current) {
        setIsLoadingMore(false);
      }
    }
  }, [actorUid, cursor, hasMore, isLoading, isLoadingMore]);

  useStaleFocusRefresh({
    lastFetchedAt,
    isBusy: isLoading || isLoadingMore,
    isBlocked: hasBlockingOverlay,
    onRefresh: requestRefresh
  });

  const handleActorChange = (event) => {
    setSelectedActorUid(event.target.value);
  };

  const retry = () => setRetryToken((token) => token + 1);

  const currentUserOption = user?.uid
    ? {
        uid: user.uid,
        displayName:
          profile?.displayName || user.displayName || user.email || "Current user",
        email: profile?.email || user.email || ""
      }
    : null;

  const userOptions =
    canReports && currentUserOption && !staffUsers.some((entry) => entry.uid === currentUserOption.uid)
      ? [currentUserOption, ...staffUsers]
      : staffUsers;

  const selectedUser = userOptions.find((entry) => entry.uid === selectedActorUid);
  const feedLabel = !canReports
    ? "Your activity"
    : selectedUser?.displayName
      ? `${selectedUser.displayName}'s activity`
      : "Selected user activity";

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-extrabold tracking-[-0.03em] text-greenDeep sm:text-[29px]">
            Activity Log
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            {canReports
              ? "Review recorded inventory operations by staff member."
              : "Review your recorded inventory operations."}
          </p>
        </div>
        <Badge tone="neutral">
          {events.length} {events.length === 1 ? "event" : "events"}
        </Badge>
      </header>

      {canReports ? (
        <section
          aria-label="Activity filters"
          className="rounded-[12px] border border-line bg-surface-raised p-3 sm:p-4"
        >
          <Select
            label="View activity for"
            value={selectedActorUid}
            onChange={handleActorChange}
            options={userOptions.map((staffUser) => ({
              value: staffUser.uid,
              label: formatUserOption(staffUser)
            }))}
            disabled={isStaffLoading}
            hint={isStaffLoading ? "Loading staff accounts…" : undefined}
            wrapperClassName="max-w-xl"
          />
          {staffError ? (
            <div className="mt-3">
              <HistoryErrorAlert
                message={staffError}
                onRetry={() => setStaffRetryToken((token) => token + 1)}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="activity-feed-title" aria-busy={isLoading}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2
            id="activity-feed-title"
            className="text-[16px] font-extrabold text-greenDeep sm:text-[18px]"
          >
            {feedLabel}
          </h2>
          {canReports && selectedUser ? (
            <span className="text-[12px] text-muted">{selectedUser.email}</span>
          ) : null}
        </div>

        {error ? (
          <div className="mb-3">
            <HistoryErrorAlert message={error} onRetry={retry} />
          </div>
        ) : null}

        {isLoading && events.length === 0 ? (
          <HistoryLoadingSkeleton label="Loading activity" />
        ) : events.length > 0 ? (
          <ul className="flex list-none flex-col gap-2 p-0" aria-label="Activity entries">
            {events.map((event) => (
              <li key={event.id}>
                <HistoryEventCard event={event} canViewCost={canViewCost} />
              </li>
            ))}
          </ul>
        ) : !error && !isLoading ? (
          <EmptyState
            icon={HistoryIcon}
            title="No activity yet"
            description={
              canReports
                ? "No inventory operations have been recorded for this user."
                : "Your recorded inventory operations will appear here."
            }
          />
        ) : null}

        {hasMore ? (
          <div className="mt-3">
            <Button variant="secondary" onClick={loadMore} isLoading={isLoadingMore}>
              Load More
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
