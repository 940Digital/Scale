import { useCallback, useEffect, useState } from 'react';

/**
 * Which speakers or headphones this computer or phone plays through.
 *
 * Browsers keep the names of headphones and speakers private until the page has been allowed to use
 * the microphone (Chrome and Edge). Broskify never records anything: it asks once, closes the
 * microphone straight away, and from then on can read the name ("AirPods Pro"). Safari and iPhones
 * never share it, so there the name simply isn't shown.
 */
export interface AudioOutput {
  /** The headphones or speakers in use, e.g. "AirPods Pro". Null when the browser doesn't say. */
  name: string | null;
  /** True for headphones, earbuds and other Bluetooth listening gear, false for built-in speakers. */
  isHeadphones: boolean;
  /** The browser would tell us the name once she allows it. */
  canAsk: boolean;
  /** Asks the browser to share the headphone name (shows the browser's own microphone question). */
  ask: () => Promise<void>;
}

const HEADPHONES = /airpods|beats|headphone|headset|earbud|earphone|buds|jabra|bose|wh-|wf-|powerbeats|soundcore|skullcandy/i;
const SPEAKERS = /speakers?\b|built-?in|internal|display audio|hdmi|displayport/i;

/** "Default - AirPods Pro (Bluetooth)" becomes "AirPods Pro". */
export function cleanOutputName(label: string): string {
  return label
    .replace(/^(default|communications)\s*-\s*/i, '')
    .replace(/\s*\((bluetooth|built-in|virtual|[0-9a-f]{4}:[0-9a-f]{4})\)\s*$/i, '')
    .trim();
}

export function looksLikeHeadphones(label: string): boolean {
  const clean = cleanOutputName(label);
  if (HEADPHONES.test(clean)) return true;
  if (SPEAKERS.test(clean)) return false;
  return /\(bluetooth\)/i.test(label);
}

function hasMediaDevices(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.enumerateDevices;
}

/** Calls `fn` whenever headphones or speakers are plugged in, paired or taken away. */
export function onOutputChange(fn: () => void): () => void {
  if (!hasMediaDevices()) return () => {};
  navigator.mediaDevices.addEventListener('devicechange', fn);
  return () => navigator.mediaDevices.removeEventListener('devicechange', fn);
}

export function useAudioOutput(): AudioOutput {
  const [name, setName] = useState<string | null>(null);
  const [isHeadphones, setIsHeadphones] = useState(false);
  const [canAsk, setCanAsk] = useState(false);

  const refresh = useCallback(async () => {
    if (!hasMediaDevices()) return;
    try {
      const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
      // Chrome lists the one in use as "default"; other browsers list it first.
      const current = outs.find((d) => d.deviceId === 'default' && d.label) ?? outs.find((d) => d.label);
      if (current) {
        setName(cleanOutputName(current.label) || null);
        setIsHeadphones(looksLikeHeadphones(current.label));
        setCanAsk(false);
        return;
      }
      setName(null);
      setIsHeadphones(false);
      // Speakers are listed without names: the browser would name them after the microphone question,
      // unless she already said no.
      let denied = false;
      try {
        const p = await navigator.permissions?.query({ name: 'microphone' as PermissionName });
        denied = p?.state === 'denied';
      } catch {
        // this browser can't say
      }
      setCanAsk(outs.length > 0 && !denied && !!navigator.mediaDevices.getUserMedia);
    } catch {
      // leave it unknown
    }
  }, []);

  useEffect(() => {
    void refresh();
    const off = onOutputChange(() => void refresh());
    // Pairing AirPods can take a moment to show up in the list.
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      off();
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  const ask = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Close the microphone at once: only the headphone name was wanted.
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      // she said no, or there is no microphone
    }
    await refresh();
  }, [refresh]);

  return { name, isHeadphones, canAsk, ask };
}
