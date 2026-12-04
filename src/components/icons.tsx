// Inline icons. Decorative: every button using one also has a text label or aria-label.

type P = { size?: number };
const svg = (size: number, path: React.ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    {path}
  </svg>
);

export const PlayIcon = ({ size = 28 }: P) => svg(size, <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />);
export const PauseIcon = ({ size = 28 }: P) =>
  svg(size, <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h2A1.5 1.5 0 0 1 11 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-2A1.5 1.5 0 0 1 6 19.5v-15zm7 0A1.5 1.5 0 0 1 14.5 3h2A1.5 1.5 0 0 1 18 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5v-15z" />);
export const NextIcon = ({ size = 28 }: P) => svg(size, <path d="M5 5.6v12.8a1 1 0 0 0 1.53.85L16 13.1V18a1 1 0 0 0 2 0V6a1 1 0 0 0-2 0v4.9L6.53 4.75A1 1 0 0 0 5 5.6z" />);
export const PrevIcon = ({ size = 28 }: P) => svg(size, <path d="M19 5.6v12.8a1 1 0 0 1-1.53.85L8 13.1V18a1 1 0 0 1-2 0V6a1 1 0 0 1 2 0v4.9l9.47-6.15A1 1 0 0 1 19 5.6z" />);
export const HomeIcon = ({ size = 26 }: P) => svg(size, <path d="M12.7 2.3a1 1 0 0 0-1.4 0l-9 8.5A1 1 0 0 0 3 12.5h1V20a1 1 0 0 0 1 1h5v-6h4v6h5a1 1 0 0 0 1-1v-7.5h1a1 1 0 0 0 .7-1.7l-9-8.5z" />);
export const SearchIcon = ({ size = 26 }: P) =>
  svg(size, <path d="M10.5 3a7.5 7.5 0 0 1 5.96 12.05l4.25 4.24a1 1 0 0 1-1.42 1.42l-4.24-4.25A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z" />);
export const LikedIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M12 20.5s-7.5-4.6-9.3-9.6C1.6 7.6 3.7 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.3 0 5.4 3.1 4.3 6.4-1.8 5-9.3 9.6-9.3 9.6zm0-2.4c2.3-1.5 6-4.6 7.4-7.8.8-2-.4-3.8-2.4-3.8-1.4 0-2.6.9-4 2.9L12 10.7l-1-1.3C9.6 7.4 8.4 6.5 7 6.5c-2 0-3.2 1.8-2.4 3.8 1.4 3.2 5.1 6.3 7.4 7.8z" />);
export const MenuIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M3 6.5A1 1 0 0 1 4 5.5h16a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1zm0 5.5a1 1 0 0 1 1-1h16a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1zm1 4.5a1 1 0 1 0 0 2h10a1 1 0 1 0 0-2H4z" />);
export const CloseIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M5.3 5.3a1 1 0 0 1 1.4 0L12 10.6l5.3-5.3a1 1 0 1 1 1.4 1.4L13.4 12l5.3 5.3a1 1 0 0 1-1.4 1.4L12 13.4l-5.3 5.3a1 1 0 0 1-1.4-1.4l5.3-5.3-5.3-5.3a1 1 0 0 1 0-1.4z" />);
export const LikedFilledIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M12 20.5s-7.5-4.6-9.3-9.6C1.6 7.6 3.7 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.3 0 5.4 3.1 4.3 6.4-1.8 5-9.3 9.6-9.3 9.6z" />);
export const DotsIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M5 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" />);
export const AddToListIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M3 6a1 1 0 0 1 1-1h11a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1zm0 5a1 1 0 0 1 1-1h11a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1zm1 4a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H4zm14-2a1 1 0 0 1 1 1v2h2a1 1 0 1 1 0 2h-2v2a1 1 0 1 1-2 0v-2h-2a1 1 0 1 1 0-2h2v-2a1 1 0 0 1 1-1z" />);
export const QueueIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M3 6a1 1 0 0 1 1-1h16a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1zm0 5a1 1 0 0 1 1-1h16a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1zm1 4a1 1 0 1 0 0 2h9a1 1 0 1 0 0-2H4zm13-1.3v5.6a.7.7 0 0 0 1.07.6l4.5-2.8a.7.7 0 0 0 0-1.2l-4.5-2.8a.7.7 0 0 0-1.07.6z" />);
export const TrashIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M9 3a1 1 0 0 0-1 1v1H4a1 1 0 0 0 0 2h1l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13h1a1 1 0 1 0 0-2h-4V4a1 1 0 0 0-1-1H9zm1 2h4v0h-4zm-2.98 2h9.96l-.98 13H8L7.02 7zM10 9.5a1 1 0 0 1 1 1v6a1 1 0 1 1-2 0v-6a1 1 0 0 1 1-1zm4 0a1 1 0 0 1 1 1v6a1 1 0 1 1-2 0v-6a1 1 0 0 1 1-1z" />);
export const AlbumIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm0 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z" />);
export const ArtistIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4 20c0-3.9 3.6-6.5 8-6.5s8 2.6 8 6.5a1 1 0 1 1-2 0c0-2.6-2.6-4.5-6-4.5s-6 1.9-6 4.5a1 1 0 1 1-2 0z" />);
export const BackIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M14.7 5.3a1 1 0 0 1 0 1.4L9.4 12l5.3 5.3a1 1 0 0 1-1.4 1.4l-6-6a1 1 0 0 1 0-1.4l6-6a1 1 0 0 1 1.4 0z" />);
export const ShuffleIcon = ({ size = 24 }: P) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M3 7h3.5c2.2 0 3.6 1 4.8 2.8l2.4 4.4c1.2 1.8 2.6 2.8 4.8 2.8H21" />
    <path d="M3 17h3.5c1.5 0 2.6-.5 3.5-1.4M14 8.4c.9-.9 2-1.4 3.5-1.4H21" />
    <path d="M18 4l3 3-3 3M18 14l3 3-3 3" />
  </svg>
);
export const PencilIcon = ({ size = 24 }: P) =>
  svg(size, <path d="M16.3 3.3a2.4 2.4 0 0 1 3.4 0l1 1a2.4 2.4 0 0 1 0 3.4L9.4 19a1 1 0 0 1-.46.26l-4.7 1.2a1 1 0 0 1-1.21-1.21l1.2-4.7A1 1 0 0 1 4.5 14.1L16.3 3.3zm2 1.4a.4.4 0 0 0-.56 0L6.2 15.5l-.66 2.62 2.62-.67L19.3 6.3a.4.4 0 0 0 0-.57l-1-1z" />);
const strokeSvg = (size: number, children: React.ReactNode) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
);
export const RepeatIcon = ({ size = 24 }: P) =>
  strokeSvg(
    size,
    <>
      <path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19" />
      <path d="M16 3l3 3-3 3" />
      <path d="M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5" />
      <path d="M8 21l-3-3 3-3" />
    </>,
  );
/** Loop one song: the loop with a small "1" in the middle. */
export const RepeatOneIcon = ({ size = 24 }: P) =>
  strokeSvg(
    size,
    <>
      <path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19" />
      <path d="M16 3l3 3-3 3" />
      <path d="M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5" />
      <path d="M8 21l-3-3 3-3" />
      <path d="M10.4 10.2l2-1.5v6.6" strokeWidth={2.2} />
    </>,
  );
export const ComputerIcon = ({ size = 24 }: P) =>
  strokeSvg(
    size,
    <>
      <rect x="4" y="5" width="16" height="11" rx="1.5" />
      <path d="M2 19h20" />
    </>,
  );
export const PhoneIcon = ({ size = 24 }: P) =>
  strokeSvg(
    size,
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2" />
      <path d="M11 18h2" />
    </>,
  );
export const SpeakerIcon = ({ size = 24 }: P) =>
  strokeSvg(
    size,
    <>
      <rect x="6" y="2.5" width="12" height="19" rx="2" />
      <circle cx="12" cy="14" r="3.2" />
      <path d="M12 6.5h.01" />
    </>,
  );
export const HeadphonesIcon = ({ size = 24 }: P) =>
  strokeSvg(
    size,
    <>
      <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
      <rect x="3.5" y="14" width="4" height="6.5" rx="1.5" />
      <rect x="16.5" y="14" width="4" height="6.5" rx="1.5" />
    </>,
  );
export const CheckIcon = ({ size = 24 }: P) => strokeSvg(size, <path d="M5 12.5l4.5 4.5L19 7.5" />);
