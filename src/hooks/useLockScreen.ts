import { useCallback, useEffect, useRef } from 'react';

interface LockScreenOptions {
  enabled: boolean;
  running: boolean;
  title: string;
  subtitle: string;
  film: string;
  /** Bath length and time already elapsed, in seconds. */
  duration: number;
  elapsed: number;
  onPlay: () => void;
  onPause: () => void;
}

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

export function lockScreenSupported(): boolean {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator && typeof MediaMetadata !== 'undefined';
}

/**
 * Phones only offer lock screen controls to a playing audio element, and
 * Android ignores clips under five seconds, so this loops ten silent ones.
 */
function createSilence(): string {
  const rate = 8000;
  const samples = rate * 10;
  const bytes = new Uint8Array(44 + samples).fill(128); // 128 is silence in 8-bit PCM
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, samples, true);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
}

/** Shows the current bath, its progress and Pause on the phone's lock screen. */
export function useLockScreen(options: LockScreenOptions) {
  const { running, title, subtitle, film, duration } = options;
  const enabled = options.enabled && lockScreenSupported();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const latest = useRef(options);
  latest.current = options;

  // Has to be called from the tap that starts the timer: phones refuse
  // playback that does not come from a gesture.
  const prime = useCallback(() => {
    if (!enabled) return;
    if (!audioRef.current) {
      audioRef.current = new Audio(createSilence());
      audioRef.current.loop = true;
    }
    const session = (navigator as AudioSessionNavigator).audioSession;
    if (session) session.type = 'playback';
    void audioRef.current.play().catch((error) => console.error('Lock screen controls unavailable:', error));
  }, [enabled]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!enabled || !audio) return;
    if (running) void audio.play().catch(() => undefined);
    else audio.pause();
    navigator.mediaSession.playbackState = running ? 'playing' : 'paused';
  }, [enabled, running]);

  useEffect(() => {
    if (!enabled) return;
    const artwork = [{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }];
    const show = (heading: string) => {
      navigator.mediaSession.metadata = new MediaMetadata({ title: heading, artist: subtitle, album: film, artwork });
    };
    show(title);
    try {
      navigator.mediaSession.setPositionState?.({
        duration: Math.max(duration, 1),
        position: Math.min(Math.max(latest.current.elapsed, 0), Math.max(duration, 1)),
        playbackRate: 1,
      });
    } catch {
      // Progress is a nicety; the controls still work without it.
    }
    if (!running) return;
    const left = (duration - latest.current.elapsed) * 1000;
    const timeout = window.setTimeout(() => {
      if (document.hidden) show(`${title}: time is up`);
    }, left);
    return () => window.clearTimeout(timeout);
  }, [duration, enabled, film, running, subtitle, title]);

  useEffect(() => {
    if (!enabled) return;
    const media = navigator.mediaSession;
    media.setActionHandler('play', () => latest.current.onPlay());
    media.setActionHandler('pause', () => latest.current.onPause());
    return () => {
      media.setActionHandler('play', null);
      media.setActionHandler('pause', null);
      media.metadata = null;
      media.playbackState = 'none';
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        URL.revokeObjectURL(audio.src);
        audio.removeAttribute('src');
        audioRef.current = null;
      }
      const session = (navigator as AudioSessionNavigator).audioSession;
      if (session) session.type = 'auto';
    };
  }, [enabled]);

  return prime;
}
