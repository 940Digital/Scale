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
export const MusicIcon = ({ size = 28 }: P) => svg(size, <path d="M20 3v12.5a3.5 3.5 0 1 1-2-3.16V7.3l-8 1.6v8.6A3.5 3.5 0 1 1 8 14.34V5.2a1 1 0 0 1 .8-.98l10-2A1 1 0 0 1 20 3z" />);
