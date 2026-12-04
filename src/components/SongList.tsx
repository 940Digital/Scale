import type { Track } from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { ListStatus } from './ListStatus';
import { LoadMoreSentinel } from './LoadMoreSentinel';
import { TrackRow, type RowContext } from './TrackRow';
import type { PagedList } from './usePagedList';

/** Numbered contents list that loads more songs as you scroll. */
export function SongList({
  list,
  onPlay,
  emptyText,
  errorText,
  moreLabel,
  autoLoad = true,
  context,
  dragList,
}: {
  list: PagedList<Track>;
  onPlay: (index: number) => void;
  emptyText: string;
  errorText: string;
  /** Use a "show more" button instead of loading on scroll. */
  moreLabel?: string;
  autoLoad?: boolean;
  /** What songs in this list can do beyond the usual (e.g. be removed). */
  context?: RowContext;
  /** Lets songs be dragged out of this list (see DragDrop). */
  dragList?: string;
}) {
  const { playback } = usePlayer();
  const currentUri = playback?.track_window.current_track?.uri;
  return (
    <>
      <ol className="contents">
        {list.items.map((t, i) => (
          <TrackRow key={`${t.id}-${i}`} track={t} index={i} isCurrent={t.uri === currentUri} onPlay={onPlay} context={context} dragList={dragList} />
        ))}
      </ol>
      <ListStatus list={list} emptyText={emptyText} errorText={errorText} moreLabel={moreLabel} />
      {autoLoad && (
        <LoadMoreSentinel
          onVisible={() => {
            if (list.hasMore && !list.error) list.loadMore();
          }}
          armKey={`${list.items.length}-${list.loading}-${list.hasMore}`}
        />
      )}
    </>
  );
}
