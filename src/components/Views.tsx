import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addToPlaylist,
  CopiesLostError,
  getAlbum,
  getAlbumSongs,
  getArtistSongs,
  getLikedSongs,
  getPlaylistSongs,
  isListingNotAllowed,
  getAllSongs,
  playlistPositions,
  playlistSongCount,
  removeFromPlaylist,
  reorderPlaylist,
  type AlbumInfo,
  type Playlist,
  type Track,
} from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { ActionMenu, type Action } from './ActionMenu';
import { useDropZone } from './DragDrop';
import { BackIcon, PencilIcon, QueueIcon, TrashIcon } from './icons';
import { useSongActions } from './SongActions';
import { SongList } from './SongList';
import type { RowContext } from './TrackRow';
import { usePagedList, type PagedList } from './usePagedList';

function ViewHeader({
  kicker,
  title,
  meta,
  onPlay,
  playDisabled,
  onBack,
  actions,
  menuLabel,
}: {
  kicker: string;
  title: string;
  meta?: string;
  onPlay: () => void;
  playDisabled?: boolean;
  onBack?: () => void;
  /** What the ... beside Play offers (add to queue, rename, delete). */
  actions?: Action[];
  menuLabel?: string;
}) {
  return (
    <header className="view-head">
      {onBack && (
        <button type="button" className="btn btn--ghost view-head__back" onClick={onBack}>
          <BackIcon size={22} /> Back
        </button>
      )}
      <p className="view-head__kicker">{kicker}</p>
      <h2 className="view-head__title">{title}</h2>
      <div className="view-head__row">
        {meta && <p className="view-head__meta">{meta}</p>}
        <div className="view-head__buttons">
          {actions && actions.length > 0 && (
            <ActionMenu label={menuLabel ?? `More for ${title}`} actions={actions} className="head-more" />
          )}
          <button type="button" className="stamp-btn" onClick={onPlay} disabled={playDisabled}>
            Play
          </button>
        </div>
      </div>
    </header>
  );
}

function songs(n: number | null) {
  return n == null ? undefined : `${n} ${n === 1 ? 'song' : 'songs'}`;
}

export function LikedView({ liked }: { liked: PagedList<Track> }) {
  const { playTracks } = usePlayer();
  const { toggleLike, queueList, isLiked } = useSongActions();
  const uris = useMemo(() => liked.items.map((t) => t.uri), [liked.items]);
  // A song dragged here from her queue or Next up is liked (it goes to the top, newest first).
  useDropZone('liked', {
    whole: true,
    accepts: (item) => item.list !== 'liked' && isLiked(item.track.uri) !== true,
    drop: (item) => toggleLike(item.track),
  });
  const actions: Action[] = [
    { key: 'queue', label: 'Add to queue', icon: <QueueIcon />, tone: 'queue', run: () => queueList('Liked Songs', getLikedSongs) },
  ];
  // Only the songs scrolled to are on screen. The rest load quietly, so Play means all of Liked Songs.
  const rest = useRef<Promise<string[]> | null>(null);
  const loadRest = useCallback((from: number) => {
    rest.current ??= getAllSongs(getLikedSongs, 1000, from)
      .then((r) => r.songs.map((t) => t.uri))
      .catch(() => {
        rest.current = null; // try again on the next tap
        return [];
      });
    return rest.current;
  }, []);
  const loaded = uris.length;
  const { hasMore } = liked;
  useEffect(() => {
    if (!loaded || !hasMore || rest.current) return;
    const t = setTimeout(() => void loadRest(loaded), 1500);
    return () => clearTimeout(t);
  }, [loaded, hasMore, loadRest]);
  const play = useCallback(
    (i: number) => {
      if (!hasMore && !rest.current) return playTracks(uris, i);
      const have = new Set(uris);
      playTracks(
        uris,
        i,
        loadRest(uris.length).then((more) => more.filter((u) => !have.has(u) && isLiked(u) !== false)),
      );
    },
    [playTracks, uris, hasMore, loadRest, isLiked],
  );
  const context = useMemo<RowContext>(
    () => ({ remove: { label: 'Remove from Liked Songs', run: (t) => toggleLike(t) }, removeIsUnlike: true }),
    [toggleLike],
  );
  return (
    <div className="screen" data-drop="liked">
      <ViewHeader
        kicker="Your library"
        title="Liked Songs"
        meta={songs(liked.total)}
        onPlay={() => play(0)}
        playDisabled={uris.length === 0}
        actions={uris.length ? actions : undefined}
        menuLabel="More for Liked Songs"
      />
      <SongList
        list={liked}
        onPlay={play}
        context={context}
        dragList="liked"
        emptyText="You have no liked songs yet."
        errorText="Your liked songs didn't load. Check your internet connection."
      />
    </div>
  );
}

export function PlaylistView({ playlist, onBack }: { playlist: Playlist; onBack?: () => void }) {
  const { playContext } = usePlayer();
  const { canEdit, toast, fail, queueList, renamePlaylist, deletePlaylist, isOwner, inLibrary } = useSongActions();
  // Changes to the playlist go to Spotify one at a time, since each one shifts the songs below it.
  const lastChange = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback(<T,>(change: () => Promise<T>): Promise<T> => {
    const done = lastChange.current.then(change);
    lastChange.current = done.catch(() => {});
    return done;
  }, []);
  const fetchPage = useCallback((offset: number) => inTurn(() => getPlaylistSongs(playlist.id, offset)), [inTurn, playlist.id]);
  const [reloads, setReloads] = useState(0);
  const list = usePagedList(fetchPage, `${playlist.id}:${reloads}`);
  const itemsRef = useRef(list.items);
  itemsRef.current = list.items;
  const notAllowed = isListingNotAllowed(list.errorDetail);
  const count = playlistSongCount(playlist) ?? list.total;

  const playAt = useCallback(
    (i: number) => {
      const t = list.items[i];
      if (!t) return;
      // Spotify starts at the first copy of a song unless it is told the exact place.
      const repeated = list.items.slice(0, i).some((x) => x.uri === t.uri);
      const position = repeated ? inTurn(() => playlistPositions(playlist.id, [i])).then(([p]) => p) : undefined;
      playContext(playlist.uri, { uri: t.uri, position });
    },
    [list.items, playContext, playlist.uri, playlist.id, inTurn],
  );

  const editable = canEdit(playlist);
  const mine = isOwner(playlist);
  const actions: Action[] = [];
  // Spotify only shares the songs of playlists she made or collaborates on.
  if (!notAllowed && count !== 0) {
    actions.push({
      key: 'queue',
      label: 'Add to queue',
      icon: <QueueIcon />,
      tone: 'queue',
      run: () => queueList(playlist.name, fetchPage),
    });
  }
  if (mine) {
    actions.push({ key: 'rename', label: 'Rename', icon: <PencilIcon />, tone: 'edit', run: () => renamePlaylist(playlist) });
  }
  if (mine || inLibrary(playlist)) {
    actions.push({
      key: 'delete',
      label: mine ? 'Delete playlist' : 'Remove from your library',
      icon: <TrashIcon />,
      tone: 'remove',
      run: () => deletePlaylist(playlist),
    });
  }
  const { removeWhere, removeAt, insertAt, move, hasMore } = list;
  const listId = `playlist:${playlist.id}`;
  // Her own playlists take songs dragged in from her queue or Next up, and their songs can be moved.
  useDropZone(editable && !notAllowed ? listId : null, {
    accepts: (item) => item.list === listId || item.list === 'queue' || item.list === 'nextup',
    drop: (item, gap) => {
      if (item.list === listId) {
        const from = item.index;
        if (gap === from || gap === from + 1) return;
        move(from, gap);
        const to = gap > from ? gap - 1 : gap;
        inTurn(async () => {
          const [f, g] = await playlistPositions(playlist.id, [from, gap]);
          await reorderPlaylist(playlist.id, f, g);
        }).catch((err) => {
          move(to, from < to ? from : from + 1);
          fail(err);
        });
        return;
      }
      const t = item.track;
      insertAt(gap, t);
      inTurn(async () => {
        const [g] = await playlistPositions(playlist.id, [gap]);
        await addToPlaylist(playlist.id, [t.uri], g);
      })
        .then(() => toast(`Added "${t.name}" to ${playlist.name}.`))
        .catch((err) => {
          removeWhere((x) => x === t);
          fail(err);
        });
    },
  });
  const context = useMemo<RowContext | undefined>(
    () =>
      editable
        ? {
            remove: {
              label: 'Remove from this playlist',
              run: (t, i) => {
                const shown = itemsRef.current;
                const copy = shown.slice(0, i).filter((x) => x.uri === t.uri).length;
                const onlyCopy = !hasMore && shown.filter((x) => x.uri === t.uri).length === 1;
                removeAt(i);
                inTurn(() => removeFromPlaylist(playlist.id, t, copy, onlyCopy))
                  .then(() =>
                    toast(`Removed from ${playlist.name}.`, {
                      label: 'Undo',
                      run: () => {
                        insertAt(i, t);
                        inTurn(async () => {
                          const [g] = await playlistPositions(playlist.id, [i]);
                          await addToPlaylist(playlist.id, [t.uri], g);
                        }).catch((err) => {
                          setReloads((n) => n + 1);
                          fail(err);
                        });
                      },
                    }),
                  )
                  .catch((err) => {
                    if (err instanceof CopiesLostError) {
                      setReloads((n) => n + 1);
                      toast(`Spotify also removed other copies of "${t.name}". Add it again to get them back.`);
                      return;
                    }
                    insertAt(i, t);
                    fail(err);
                  });
              },
            },
          }
        : undefined,
    [editable, removeAt, insertAt, hasMore, inTurn, playlist.id, playlist.name, toast, fail],
  );

  return (
    <div className="screen" data-drop={editable && !notAllowed ? listId : undefined}>
      <ViewHeader
        kicker="Playlist"
        title={playlist.name}
        meta={songs(count)}
        onPlay={() => playContext(playlist.uri)}
        onBack={onBack}
        actions={actions}
        menuLabel={`More for ${playlist.name}`}
      />
      {notAllowed ? (
        <div className="status status--note">
          <p>Spotify only shares the song list for playlists you made yourself.</p>
          <p>Tap Play above to listen to this one from the start.</p>
        </div>
      ) : (
        <SongList
          list={list}
          onPlay={playAt}
          context={context}
          dragList={listId}
          emptyText="This playlist has no songs yet."
          errorText="This playlist didn't load. Check your internet connection."
        />
      )}
    </div>
  );
}

/** An album's songs. The album's name is the page title; its cover art is never shown. */
export function AlbumView({ albumId, onBack }: { albumId: string; onBack?: () => void }) {
  const { playContext } = usePlayer();
  const [info, setInfo] = useState<AlbumInfo | null>(null);
  const [infoFailed, setInfoFailed] = useState(false);
  useEffect(() => {
    let live = true;
    getAlbum(albumId)
      .then((a) => live && setInfo(a))
      .catch(() => live && setInfoFailed(true));
    return () => {
      live = false;
    };
  }, [albumId]);

  const fetchPage = useCallback((offset: number) => getAlbumSongs(albumId, offset), [albumId]);
  const list = usePagedList(fetchPage, albumId);
  const uri = `spotify:album:${albumId}`;
  const playAt = useCallback(
    (i: number) => {
      const t = list.items[i];
      if (t) playContext(uri, { uri: t.uri });
    },
    [list.items, playContext, uri],
  );
  const context = useMemo<RowContext>(() => ({ hideAlbum: true }), []);
  const by = info?.artists.map((a) => a.name).join(', ');
  const count = info?.total_tracks ?? list.total;

  return (
    <div className="screen">
      <ViewHeader
        kicker="Album"
        title={info?.name ?? (infoFailed ? 'Album' : ' ')}
        meta={[by && `by ${by}`, songs(count)].filter(Boolean).join(' · ') || undefined}
        onPlay={() => playContext(uri)}
        onBack={onBack}
      />
      <SongList
        list={list}
        onPlay={playAt}
        context={context}
        dragList={`album:${albumId}`}
        emptyText="This album has no songs."
        errorText="This album didn't load. Check your internet connection."
      />
    </div>
  );
}

/** Songs by one artist, found through search (Spotify no longer lists an artist's top songs). */
export function ArtistView({ artist, onBack }: { artist: { id: string; name: string }; onBack?: () => void }) {
  const { playContext, playTracks } = usePlayer();
  const fetchPage = useCallback((offset: number) => getArtistSongs(artist, offset), [artist]);
  const list = usePagedList(fetchPage, artist.id);
  const uris = useMemo(() => list.items.map((t) => t.uri), [list.items]);
  const playAt = useCallback((i: number) => playTracks(uris, i), [playTracks, uris]);
  const context = useMemo<RowContext>(() => ({ hideArtistId: artist.id }), [artist.id]);

  return (
    <div className="screen">
      <ViewHeader
        kicker="Artist"
        title={artist.name}
        meta="Play mixes their best-known songs"
        onPlay={() => playContext(`spotify:artist:${artist.id}`)}
        onBack={onBack}
      />
      <SongList
        list={list}
        onPlay={playAt}
        context={context}
        dragList={`artist:${artist.id}`}
        emptyText="No songs found for this artist."
        errorText="This artist's songs didn't load. Check your internet connection."
      />
    </div>
  );
}
