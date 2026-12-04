import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getDevices, type Device } from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { useAudioOutput } from '../player/audioOutput';
import { CheckIcon, ComputerIcon, HeadphonesIcon, PhoneIcon, SpeakerIcon } from './icons';

function DeviceIcon({ type, size = 20 }: { type: string; size?: number }) {
  const t = type.toLowerCase();
  if (t === 'headphones') return <HeadphonesIcon size={size} />;
  if (t === 'computer') return <ComputerIcon size={size} />;
  if (t === 'smartphone' || t === 'tablet') return <PhoneIcon size={size} />;
  return <SpeakerIcon size={size} />;
}

/** Spotify's device types, in plain words. */
function typeWords(type: string): string {
  const t = type.toLowerCase();
  if (t === 'computer') return 'Computer';
  if (t === 'smartphone') return 'Phone';
  if (t === 'tablet') return 'Tablet';
  if (t === 'tv') return 'TV';
  if (t === 'automobile') return 'Car';
  if (t === 'gameconsole') return 'Game console';
  return 'Speaker';
}

/**
 * "Listening on": shows where the music plays and lets her move it, like Spotify's device button.
 * Picking the Spotify app on the computer hands the headphone buttons to that app.
 */
export function DevicePicker() {
  const { listeningOn, thisDeviceId, switchDevice, status, spotifyAppOpenOn } = usePlayer();
  const output = useAudioOutput();
  const [open, setOpen] = useState(false);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback((refocus = false) => {
    setOpen(false);
    setPos(null);
    if (refocus) btnRef.current?.focus();
  }, []);

  const load = useCallback(() => {
    setFailed(false);
    getDevices()
      .then(setDevices)
      .catch(() => setFailed(true));
  }, []);

  // Look again every few seconds while the list is open: a phone or the app can appear at any time.
  useEffect(() => {
    if (!open) return;
    load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, [open, load]);

  // Place the list above the button (the player sits at the bottom of the screen).
  useLayoutEffect(() => {
    if (!open) return;
    const b = btnRef.current?.getBoundingClientRect();
    const m = menuRef.current;
    if (!b || !m) return;
    const h = m.offsetHeight;
    const w = m.offsetWidth;
    const top = b.top - h - 8 >= 8 ? b.top - h - 8 : Math.min(b.bottom + 8, window.innerHeight - h - 8);
    const left = Math.min(Math.max(8, b.left + b.width / 2 - w / 2), window.innerWidth - w - 8);
    setPos({ top, left });
  }, [open, devices, failed]);

  const focusedOnce = useRef(false);
  useEffect(() => {
    if (!open) {
      focusedOnce.current = false;
      return;
    }
    if (pos && !focusedOnce.current) {
      focusedOnce.current = true;
      menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    }
  }, [open, pos]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
        items[next]?.focus();
      }
    };
    const onResize = () => close();
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open, close]);

  const here = !listeningOn || listeningOn.isThis;
  // In this browser, name the headphones or speakers when the browser shares them.
  const name = here ? (output.name ? `This browser · ${output.name}` : 'This browser') : listeningOn.name;
  const hereIcon = output.isHeadphones ? 'Headphones' : 'Computer';
  const others = (devices ?? []).filter((d) => d.id && d.id !== thisDeviceId);
  const activeId = listeningOn?.id ?? (here ? thisDeviceId : null);
  const thisDevice: Device | null = thisDeviceId
    ? { id: thisDeviceId, name: 'This browser', type: 'Computer', is_active: here, is_restricted: false }
    : null;

  const pick = (d: Device) => {
    close(true);
    switchDevice(d);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`device-btn${here ? '' : ' device-btn--away'}${open ? ' device-btn--open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Listening on ${name}. Change device`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <DeviceIcon type={here ? hereIcon : (listeningOn?.type ?? 'Computer')} size={20} />
        <span className="device-btn__text">
          <span className="device-btn__kicker">Listening on</span>
          <span className="device-btn__name">{name}</span>
        </span>
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="menu device-menu"
            role="menu"
            aria-label="Choose where the music plays"
            style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden', top: 0, left: 0 }}
          >
            <p className="device-menu__title">Play the music on</p>
            <DeviceItem
              device={thisDevice ?? { id: null, name: 'This browser', type: 'Computer', is_active: false, is_restricted: false }}
              icon={hereIcon}
              note={
                !thisDevice
                  ? status === 'error'
                    ? "Can't play here"
                    : 'Getting ready...'
                  : output.name
                    ? `Through ${output.name}`
                    : 'Broskify'
              }
              activeNote={output.name ? `Now playing through ${output.name}` : undefined}
              active={!!listeningOn?.isThis}
              disabled={!thisDevice}
              onPick={pick}
            />
            {output.canAsk && (
              <button
                type="button"
                role="menuitem"
                className="menu__item device-item"
                onClick={() => {
                  void output.ask();
                }}
              >
                <span className="menu__icon device-item__icon">
                  <HeadphonesIcon size={20} />
                </span>
                <span className="device-item__text">
                  <span className="device-item__name">Show my headphones</span>
                  <span className="device-item__note">
                    Your browser asks about the microphone. That's only how it shares the headphones' name: Broskify never
                    listens.
                  </span>
                </span>
              </button>
            )}
            {others.map((d) => (
              <DeviceItem
                key={d.id}
                device={d}
                note={d.is_restricted ? "Can't be controlled from here" : typeWords(d.type)}
                active={d.id === activeId && !here}
                disabled={d.is_restricted}
                onPick={pick}
              />
            ))}
            {spotifyAppOpenOn && listeningOn?.isThis && (
              <p className="device-menu__hint device-menu__hint--warn">
                The Spotify app is open on {spotifyAppOpenOn}. It can take over the headphone buttons, so Broskify keeps
                taking them back. If they still don't work, quit the Spotify app.
              </p>
            )}
            {devices === null && !failed && <p className="device-menu__hint">Looking for your devices...</p>}
            {failed && <p className="device-menu__hint">Couldn't look for devices. Check your internet connection.</p>}
            {devices !== null && (
              <p className="device-menu__hint">
                {others.length === 0 ? 'No other devices found. ' : ''}
                Don't see one? Open Spotify on it and it shows up here.
              </p>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

function DeviceItem({
  device,
  icon,
  note,
  activeNote = 'Now playing',
  active,
  disabled,
  onPick,
}: {
  device: Device;
  /** Overrides the icon picked from the device type. */
  icon?: string;
  note: string;
  activeNote?: string;
  active: boolean;
  disabled?: boolean;
  onPick: (d: Device) => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={active}
      className={`menu__item device-item${active ? ' device-item--on' : ''}`}
      disabled={disabled}
      onClick={() => onPick(device)}
    >
      <span className="menu__icon device-item__icon">
        <DeviceIcon type={icon ?? device.type} />
      </span>
      <span className="device-item__text">
        <span className="device-item__name">{device.name}</span>
        <span className="device-item__note">{active ? activeNote : note}</span>
      </span>
      {active && (
        <span className="device-item__check">
          <CheckIcon size={20} />
        </span>
      )}
    </button>
  );
}
