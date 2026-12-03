# Broskify

A minimal, distraction-free Spotify player for one person, styled like sumi ink on smooth sand-colored paper, with a vermilion seal for accents. It never shows album art or cover images. It shows only three things:

1. **Library on the left**: Search, Liked Songs, then every playlist. On phones it slides in from the left when you tap **Playlists**.
2. **The open list in the middle**: whatever you picked on the left (Liked Songs, a playlist, or Search) fills most of the screen, with a big title and a Play button.
3. **Now Playing sheet** at the bottom: song, artist, shuffle, previous, play/pause, next, loop, the Up next button, a progress bar and the Listening on button.
4. **Song actions.** On a computer, point at a song and click the **...** that appears. On a phone, swipe a song right for Like, Add to playlist and Add to queue, or left for Remove, Go to album and Go to artist.

No podcasts, audiobooks, "Made for you", feeds, friend activity, ads, upsells, album art or playlist covers. High-contrast ink-on-paper theme, large text (18px minimum) and large buttons (44px minimum). It can be added to a phone's home screen like an app.

Built with Vite, React and TypeScript. It is a static site with no server and no client secret.

---

## What you need

- A **Spotify Premium** account for the person who will listen. Spotify's player only streams on Premium; mobile-only Premium plans are excluded by Spotify.
- The person who creates the Spotify app (below) must **also** have Premium. Spotify requires this for apps in Development Mode since February 2026.
- Node.js 20 or newer for local development.

## 1. Create the Spotify app

1. Go to <https://developer.spotify.com/dashboard> and log in.
2. Click **Create app**.
3. Fill in a name (for example "Broskify") and a short description.
4. Under **Redirect URIs**, add:
   - `http://127.0.0.1:5173/callback` (for running it on your computer)
   - `https://YOUR-VERCEL-DOMAIN/callback` (add this after you deploy, see step 5)

   Spotify does not accept `localhost`; use `127.0.0.1` exactly as shown.
5. Under **Which API/SDKs are you planning to use?**, tick **Web API** and **Web Playback SDK**.
6. Accept the terms and click **Save**.
7. Open the app's **Settings** and copy the **Client ID**. You will not need the Client Secret.

## 2. Add the listener's Spotify account

New Spotify apps are in Development Mode, which only allows people you list.

1. In the app's dashboard, open **User Management** (shown as **Users** in some versions of the dashboard).
2. Add the listener's name and the **email address of their Spotify account**.
3. Save. (Development Mode allows up to 5 users.)

If this step is skipped, sign-in works but Spotify answers every request with an error.

## 3. Set the environment variables

Copy `.env.example` to `.env.local` and fill it in:

```
VITE_SPOTIFY_CLIENT_ID=paste_the_client_id_here
VITE_SPOTIFY_REDIRECT_URI=http://127.0.0.1:5173/callback
```

`VITE_SPOTIFY_REDIRECT_URI` is optional locally; it defaults to `http://127.0.0.1:5173/callback`. It must match a Redirect URI in the dashboard character for character.

## 4. Run it locally

```bash
npm install
```

```bash
npm run dev
```

Open <http://127.0.0.1:5173> (use this address, not `localhost`, or sign-in will fail). Click **Sign in with Spotify**.

Other commands:

```bash
npm test
```

```bash
npm run build
```

`npm run icons` regenerates the app icons and `public/logo.png` from `branding/logo-source.webp` (needs Python 3 with Pillow: `pip install pillow`).

## 5. Deploy to Vercel

1. Push this repository to GitHub.
2. In Vercel, click **Add New > Project** and import the repository. Vercel detects Vite automatically (build command `npm run build`, output folder `dist`).
3. Under **Environment Variables**, add:
   - `VITE_SPOTIFY_CLIENT_ID` = your Client ID
   - `VITE_SPOTIFY_REDIRECT_URI` = `https://YOUR-VERCEL-DOMAIN/callback`
4. Deploy.
5. Back in the Spotify dashboard, add `https://YOUR-VERCEL-DOMAIN/callback` to **Redirect URIs** and save.
6. If you change an environment variable later, redeploy. Vite bakes these values into the build.

`vercel.json` sends every path (including `/callback`) to the app.

If the project has Vercel's **Deployment Protection** turned on, the listener will hit a Vercel login page. Turn it off for Production, or give them the production domain.

## 6. Put it on the phone's home screen

- **iPhone (Safari):** open the site, tap the **Share** button, then **Add to Home Screen**.
- **Android (Chrome):** open the site, tap the **⋮** menu, then **Install app** or **Add to Home screen**.

Sign in once; the app stays signed in after that.

---

## How it works

| Piece | File |
| --- | --- |
| PKCE helpers (verifier, S256 challenge) | `src/auth/pkce.ts` |
| Token parsing, expiry checks, storage, request builders | `src/auth/tokens.ts` |
| Login redirect, callback, auto refresh, sign out | `src/auth/session.ts` |
| Spotify Web API calls | `src/api/spotify.ts` |
| Web Playback SDK player ("Broskify") | `src/player/PlayerProvider.tsx` |
| Screens | `src/App.tsx` (layout), `src/components/Sidebar.tsx`, `Views.tsx`, `Search.tsx`, `NowPlayingBar.tsx` |
| PWA | `public/manifest.webmanifest`, `public/sw.js` |

**Sign-in.** Authorization Code flow with PKCE. The app creates a random verifier, sends its SHA-256 challenge to Spotify, and exchanges the returned code using the verifier. No client secret exists anywhere in the app. Tokens are stored in `localStorage`.

**Staying signed in.** The access token is refreshed 5 minutes before it expires, on a timer and also whenever the app comes back to the foreground (phones pause timers in the background). Every API call also checks the expiry first, and a `401` triggers one forced refresh and a retry. If a refresh fails, tokens are cleared and the sign-in screen appears with "You were signed out. Please sign in again."

**Playback.** The app loads `https://sdk.scdn.co/spotify-player.js` and creates a `Spotify.Player` named "Broskify" whose `getOAuthToken` always hands back a fresh token. On `ready` it transfers playback to that device. Songs start with `PUT /v1/me/player/play` using `uris` (liked songs, search songs) or `context_uri` (playlists).

**Not Premium.** Spotify reports this through the player's `account_error` event or a `PREMIUM_REQUIRED` error from the play endpoint. Either one shows: "This player only works with Spotify Premium. This account can't play music here, but you can still listen in the regular Spotify app."

**Tests.** `npm test` runs Vitest on the auth helpers: PKCE output (checked against the RFC 7636 example), token parsing, expiry math, storage, request builders, refresh de-duplication, sign-out on refresh failure, and callback state checking.

---

## Choices made where the spec was silent

1. **Tapping a playlist opens it in the middle.** Its songs fill the page; tap any song to start there, or tap Play for the top. Since February 2026 Spotify only returns the song list for playlists the user made (or collaborates on). For playlists they only follow, the page says so in plain English and the Play button still works, because playback uses the playlist itself (`context_uri`).
2. **Playlists always visible.** On screens 760px and wider the library is a fixed left column, so playlists are never buried under a long Liked Songs list. On phones there is no room for two columns, so the same list is a drawer behind the **Playlists** button and closes as soon as you pick something.
3. **Continuing through Liked Songs and search results.** Spotify has no public way to play "Liked Songs" as a whole, so the app sends a list of songs: up to 50 before the tapped song and 250 after it, from what has loaded so far. Previous/next work within that list.
4. **Search** runs automatically 0.45 seconds after you stop typing, and also on Enter (which also closes the phone keyboard). Spotify now caps search at 10 results per request, so each result list has a **Show more** button.
5. **Navigation.** Everything is chosen from the left column. Liked Songs and Search stay loaded, so switching back keeps your place and your search. Search results that are playlists open in the middle like any other playlist.
6. **Progress bar** can be dragged to jump within a song. It has a large invisible touch area.
7. **Messages** appear in a box above the Now Playing bar with an OK button, written in plain English (not Premium, unsupported browser, connection lost, song unavailable).
8. **Sign out** sits at the very bottom of the left column, out of the way, so it is hard to tap by accident.
9. **Headphone, AirPod, speaker and lock-screen buttons.** Spotify's player makes its sound inside a hidden frame, so the browser sends those buttons there and they never reach the app. While music plays, the app also plays an inaudible 20-second loop (`public/keepalive.wav`, about -90 dB, placed in the page because Safari only counts audio that is part of the page) so the browser treats this page as the one playing. Play, pause, next, previous and scrubbing then come to the app through the Media Session API. If the phone pauses the loop itself (AirPods taken out, headphones unplugged), the music pauses too. On a computer keyboard, **Space** plays or pauses and **Shift + Right / Left arrow** skips forward or back (Space never restarts a focused song, and typing in the search box is left alone).
10. **Premium detection** relies on the player and the play endpoint. Spotify removed the `product` field from the profile endpoint in February 2026, so the app cannot check the plan in advance.
11. **Service worker** caches only the app's own files so it opens fast. Spotify data, the Spotify player script and album art always come from the network.
12. **Look.** Sumi ink on smooth sand-colored paper. Headings use Shippori Mincho and body text uses Zen Kaku Gothic New (bundled, so they work offline). Songs are laid out like a numbered contents page with a hairline running to each song's length. Vermilion, the red of a Japanese artist's seal, marks the song that is playing, and the play button is drawn as a carved seal. Contrast on the paper: ink 15:1, grey ink 7.3:1, vermilion 4.9:1.
13. **Scopes.** Every scope in the spec is requested, including ones the app does not use yet (email, recently played). Song actions added `user-library-modify`, `playlist-read-collaborative`, `playlist-modify-public` and `playlist-modify-private`. Anyone who signed in before that change gets a "Sign in again" button the first time an action needs the new permission.
14. **Opening the app takes over playback.** On `ready` the app transfers playback to itself, as specified, so music playing on another device pauses when the app opens.
15. **Player name.** The spec named the player "Simple Player"; it is now "Broskify" to match the app, so that is what shows in Spotify's device list.
16. **Logo.** The dragon logo is kept as the original in `branding/logo-source.webp`. `npm run icons` (Python 3 with Pillow) draws it in sumi ink for the sign-in screen, the header, the home-screen icons and a faint watermark on the page. The browser-tab icon is a vermilion seal with the dragon cut out in paper colour, so it stands out among other tabs; `favicon.ico` carries 16, 32 and 48px versions, and the links use `?v=seal` so browsers drop the old cached icon.
17. **No artwork, ever.** Album art and playlist covers are never shown, and album names never appear beside songs (only as the title of an album page she chose to open). The app's data types do not even include those fields, so they cannot appear by accident. The phone's lock screen also gets only the song title and artist, with no artwork.
18. **Song actions.** Remove and Like/Unlike show a message with **Undo** for 7 seconds. "Remove" only appears in Liked Songs and in playlists she made or collaborates on. In a playlist it removes every copy of that song, because Spotify no longer lets an app remove just one. "Add to queue" uses Spotify's queue. Spotify's public API has no "dislike" (hiding a song), so the heart toggles between Add to Liked Songs and Remove from Liked Songs. On a computer the heart also appears next to the ... when you point at a song, for one-click adding and removing. The artist page lists songs found by searching for the artist, because Spotify removed "artist top tracks" in February 2026; its Play button plays the artist's own mix. The album page shows the album's name as its title but never its cover.
19. **Shuffle and Up next.** The shuffle button (left of previous) turns Spotify's shuffle on or off and turns vermilion with a small mark while it is on. The Up next button (right of next) opens the song playing now, then **Your queue** in its own bordered card, then **Next up** (the rest of the playlist, album or list; Spotify's shuffle reorders only this part). On screens 1100px and wider it is a third column on the right and stays open between visits if you leave it open; on smaller screens it slides in from the right and closes with Close, Escape or a tap outside. Tapping a song in Next up plays it without losing the rest of the list (same list at that song, or the playlist/album at that song, or skipping forward for an artist mix). Song names there wrap to two lines and leave out the length. It never shows artwork, even though Spotify's queue includes it.
20. **Your queue is kept by Broskify.** Spotify's API can add to its queue but cannot remove, reorder or clear it, so shuffling the queue would be impossible if songs went straight to Spotify. Instead the queue lives in the app (`src/player/userQueue.ts`, saved in `broskify.queue`, up to 1,000 songs) and Spotify is handed one song at a time: the next queued song is sent 15 seconds before the current song ends, or straight away when Next is pressed (on screen, keyboard or headphones). Everything behind that one song can be shuffled. If Spotify loses the song it was handed (for example the page was closed), the app notices from Spotify's queue and hands it over again. Tapping a queued song plays it and skips the queued songs above it, as in Spotify. The queue's **...** menu has **Add a playlist** (Liked Songs or one of her own playlists, up to 500 songs; Spotify only shares the songs of playlists she made or collaborates on), **Shuffle queue** and **Make a playlist from queue** (a new private playlist, named in a small box, created with `POST /me/playlists`). Because the music only continues while Broskify is open, a closed tab stops the queue too, the same as the music.
21. **Playlist menu.** The **...** beside a playlist's Play button offers **Add to queue**, **Rename** (`PUT /playlists/{id}`; only for playlists she made) and **Delete playlist** (playlists she made) or **Remove from your library** (ones she follows). Delete asks first, then shows **Undo**: Spotify's "delete" only takes the playlist out of her library (`DELETE /me/library`), so Undo puts it back (`PUT /me/library`). Liked Songs has the same **...** with Add to queue.
22. **Listening on (device picker).** The button at the right of the Now Playing sheet (under the controls on phones) shows where the music plays and opens a list of her Spotify devices (`GET /me/player/devices`): This browser, the Spotify app on the computer, a phone, a speaker. Picking one moves the music there (`PUT /me/player`); restricted devices (some TVs and cars) are shown but greyed out. When another device plays, the button turns vermilion and every control (play, pause, next, previous, scrubbing, shuffle, loop, tapping a song) goes to that device through the Web API, with the screen checking what it plays every 3 seconds (15 when the tab is hidden). The inaudible loop is unloaded and the lock-screen info cleared in that mode, so **headphone buttons go to the Spotify app** instead of fighting over them with this page. Opening Broskify no longer takes the music from a device that is already playing, or from the device she last picked (`broskify.device`); after a reload mid-song the new tab takes over from its old self (`broskify.ownDevice` in sessionStorage). Queued songs go to another device straight away so its own buttons play them next. If a device stops answering, the music falls back to this browser.
23. **Loop.** The loop button (right of next) cycles off, whole playlist, this one song (shown with a small 1), using `PUT /me/player/repeat`. Queued songs aren't handed over while one song loops.
24. **Explicit songs can't be played.** Every song Spotify marks explicit shows an outlined **Explicit** label, is faded, and tapping it only explains why (`src/player/explicit.ts` remembers the flag for every song the app has loaded). Explicit songs are left out of the list sent to Spotify when a song is tapped, out of Add to queue (single songs and whole playlists, with a count of how many were left out), and out of Next up taps. If Spotify starts one anyway (Play on a playlist, an artist mix, a followed playlist whose songs can't be listed), the app skips it the way she was going, with a short note; a song it hasn't seen before is checked with Spotify while this browser's player is muted. After 9 skips in 15 seconds it pauses instead. For a block that also covers the regular Spotify app, turn off **Allow explicit content** in that account's Spotify settings.

## Troubleshooting

- **"INVALID_CLIENT: Invalid redirect URI"**: the Redirect URI in the dashboard must match `VITE_SPOTIFY_REDIRECT_URI` exactly, including `http` vs `https` and the `/callback` path.
- **Sign-in works, then nothing loads (403 errors)**: the listener's Spotify email is missing under User Management, or the app owner's account is not Premium.
- **iPhone plays nothing after opening**: tap a song or the play button. iOS only allows audio to start after a tap.
- **Browser ad or privacy blockers** can block the Spotify player script. Try with them turned off.
