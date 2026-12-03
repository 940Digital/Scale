import type { PagedList } from './usePagedList';

/** Loading / empty / error line shown under a list. */
export function ListStatus({
  list,
  emptyText,
  errorText,
  moreLabel,
}: {
  list: Pick<PagedList<unknown>, "items" | "total" | "loading" | "error" | "hasMore" | "loadMore">;
  emptyText: string;
  errorText: string;
  /** When set, shows a "load more" button instead of relying on scrolling. */
  moreLabel?: string;
}) {
  if (list.error) {
    return (
      <div className="status" role="alert">
        <p>{errorText}</p>
        <button type="button" className="btn" onClick={list.loadMore}>
          Try again
        </button>
      </div>
    );
  }
  if (list.loading) {
    return (
      <p className="status" role="status">
        Loading...
      </p>
    );
  }
  if (!list.hasMore && list.items.length === 0 && list.total !== null) {
    return <p className="status">{emptyText}</p>;
  }
  if (moreLabel && list.hasMore && list.items.length > 0) {
    return (
      <div className="status">
        <button type="button" className="btn" onClick={list.loadMore}>
          {moreLabel}
        </button>
      </div>
    );
  }
  return null;
}
