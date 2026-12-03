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
