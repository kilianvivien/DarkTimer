import React, { useState, useEffect, useRef } from 'react';
import { BellIcon, BellOffIcon, CloseIcon, CollapseIcon, ExpandIcon, PauseIcon, PlayIcon, ResetIcon, SkipIcon } from './icons';
import { RunDialog } from './RunDialog';
import { useAwayAlerts } from '../hooks/useAwayAlerts';
import { useLockScreen } from '../hooks/useLockScreen';
import { SafelightIcon } from './SafelightIcon';
import { motion, AnimatePresence } from 'motion/react';
import { formatTime, cn } from '../lib/utils';
import { ENTER, EXIT, SETTLE } from '../lib/motion';
import { PhaseBar } from './PhaseBar';
import { Segmented } from './Segmented';
import { TimerDial } from './TimerDial';
import {
  type ActiveTimerSession,
  AgitationMode,
  DevPhase,
  getAgitationDescription,
  getAgitationInterval,
  type SessionStatus,
  type PhaseOutcome,
  type RunDetails,
  type BatchSnapshot,
} from '../services/recipe';
import { phaseClock, nextAgitation } from '../services/timerClock';
import { showNotification } from '../services/notifications';
import { crossedAgitationPoint, getPhaseCues } from '../services/cueSchedule';
import { clearStoredActiveTimerSession, saveStoredActiveTimerSession } from '../services/storage';
import type { UserSettings } from '../services/userSettings';

export interface TimerSessionResult {
  id: string;
  run: RunDetails;
  startTime: number;
  endTime: number;
  status: SessionStatus;
  phasesCompleted: number;
}

interface TimerProps {
  batch?: BatchSnapshot;
  onLock?: (locked: boolean) => void;
  exitRef?: React.Ref<{ exit: () => void }>;
  needsSelection?: boolean;
  recipeSnapshot: ActiveTimerSession['recipe'];
  phases: DevPhase[];
  compensationAddedSeconds?: number;
  initialSession?: ActiveTimerSession | null;
  onComplete: () => void;
  onExitSession: () => void;
  onSessionEnd: (result: TimerSessionResult) => Promise<void> | void;
  onToggleTheme?: () => void;
  settings: UserSettings;
}

const AGITATION_CHOICES: { value: AgitationMode; label: string }[] = [
  { value: 'every-60s', label: '1 min' },
  { value: 'every-30s', label: '30 sec' },
  { value: 'stand', label: 'Stand' },
];

export const Timer: React.FC<TimerProps> = ({
  recipeSnapshot,
  onLock, exitRef, needsSelection,
  batch: setupBatch,
  phases: setupPhases,
  compensationAddedSeconds: setupSeconds = 0,
  initialSession = null,
  onComplete,
  onExitSession,
  onSessionEnd,
  onToggleTheme,
  settings,
}) => {
  const [frozen, setFrozen] = useState<RunDetails | null>(() => initialSession ? {
    timerPhases: initialSession.timerPhases, compensationAddedSeconds: initialSession.compensationAddedSeconds,
    batch: initialSession.batch, outcomes: initialSession.outcomes ?? [],
  } : null);
  const phases = frozen?.timerPhases ?? setupPhases;
  const compensationAddedSeconds = frozen?.compensationAddedSeconds ?? setupSeconds;
  const runId = useRef(initialSession ? initialSession.runId ?? 'legacy-' + (initialSession.startedAt ?? initialSession.updatedAt) : undefined);
  const outcomes = useRef(initialSession?.outcomes ?? []);
  const [prompt, setPrompt] = useState<'exit' | 'reset' | 'skip' | null>(null);
  const [warning, setWarning] = useState(false);
  const [pending, setPending] = useState(initialSession?.pendingEnd);
  const [failed, setFailed] = useState(!!initialSession?.pendingEnd);
  const [saving, setSaving] = useState(false);
  const [overrun, setOverrun] = useState(initialSession?.overrunSince);
  const [now, setNow] = useState(Date.now);
  const interrupted = useRef(!!initialSession?.isActive || initialSession?.countdownRemaining != null || document.hidden);
  const [pausedCountdown, setPausedCountdown] = useState(initialSession?.pausedCountdown);
  const [tested, setTested] = useState(false);
  const testCue = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(testCue.current), []);
  const [audioFailed, setAudioFailed] = useState(false);
  const notificationsEnabled = settings.notificationsEnabled;
  const countdownFrom = settings.phaseCountdown;
  const yoloRunEnabled = settings.yoloRun;
  const initialPhaseIndex = initialSession?.currentPhaseIndex ?? 0;
  const initialPhase = phases[initialPhaseIndex] ?? phases[0];
  const [currentPhaseIndex, setCurrentPhaseIndex] = useState(initialPhaseIndex);
  const [timeLeft, setTimeLeft] = useState(initialSession?.timeLeft ?? initialPhase?.duration ?? 0);
  const [isActive, setIsActive] = useState(initialSession?.isActive ?? false);
  const [isMuted, setIsMuted] = useState(false);
  const [isAgitating, setIsAgitating] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(initialSession?.countdownRemaining ?? null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isImmersiveFallback, setIsImmersiveFallback] = useState(false);
  const [wakeLockUnavailable, setWakeLockUnavailable] = useState(false);
  const [agitationOverride, setAgitationOverride] = useState<AgitationMode | null>(
    initialSession?.agitationOverride ?? null,
  );
  const isMutedRef = useRef(isMuted);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const ownsFullscreenRef = useRef(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const lastAgitationCueRef = useRef<string | null>(null);
  const lastElapsedRef = useRef<{ phaseIndex: number; elapsed: number } | null>(null);
  // True while the running phase's beeps are queued on the audio clock, so the
  // tick-driven fallbacks stay silent.
  const cuesScheduledRef = useRef(false);
  const [audioEpoch, setAudioEpoch] = useState(0);
  const phaseStartedAtRef = useRef<number | null>(initialSession?.phaseStartedAt ?? null);
  const countdownEndsAtRef = useRef<number | null>(initialSession?.countdownEndsAt ?? null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const lastPersistedSignatureRef = useRef('');
  const sessionClosedRef = useRef(!!initialSession?.pendingEnd);
  const sessionStartTimeRef = useRef<number | null>(initialSession?.startedAt ?? null);
  const hasProgressRef = useRef(!!initialSession && (initialPhaseIndex > 0 || timeLeft < initialPhase.duration));
  const phasesCompletedRef = useRef(initialSession?.currentPhaseIndex ?? 0);
  const sessionReportedRef = useRef(false);
  const lastCountdownCueRef = useRef<number | null>(null);

  // How late a throttled tab may still sound a cue, and how long the cue shows:
  // about as long as one round of inversions.
  const AGITATION_LATE_SECONDS = 5;
  const AGITATION_SHOW_SECONDS = 10;
  const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  const isImmersiveMode = isFullscreen || isImmersiveFallback;

  const canUseImmersiveFallback = () => {
    if (typeof window === 'undefined') {
      return false;
    }

    const navigatorWithStandalone =
      typeof navigator === 'undefined'
        ? undefined
        : (navigator as Navigator & { standalone?: boolean });
    const isStandaloneDisplay =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      navigatorWithStandalone?.standalone === true;

    return window.innerWidth < 768 || isStandaloneDisplay;
  };

  const getAudioContext = () => {
    const AudioCtx =
      window.AudioContext ||
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
      return null;
    }

    if (!audioContextRef.current) {
      let ctx: AudioContext;
      try { ctx = new AudioCtx(); } catch { setAudioFailed(true); return null; }
      // A suspended context freezes its clock, so queued cues must be rebuilt.
      ctx.onstatechange = () => setAudioEpoch((current) => current + 1);
      audioContextRef.current = ctx;
    }

    return audioContextRef.current;
  };

  const primeAudio = () => {
    const ctx = getAudioContext();
    if (!ctx || ctx.state !== 'suspended') {
      return;
    }

    void ctx.resume().catch((error) => {
      setAudioFailed(true);
      console.error('Failed to resume audio context:', error);
    });
  };

  const exitFullscreen = async () => {
    setIsImmersiveFallback(false);

    if (!ownsFullscreenRef.current) {
      ownsFullscreenRef.current = false;
      return;
    }

    try {
      if (typeof document !== 'undefined' && document.exitFullscreen && document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch (error) {
      console.error('Failed to exit fullscreen:', error);
    } finally {
      ownsFullscreenRef.current = false;
    }
  };

  const requestFullscreen = async () => {
    if (typeof document === 'undefined' || document.fullscreenElement) {
      return;
    }

    if (!containerRef.current?.requestFullscreen) {
      if (canUseImmersiveFallback()) {
        setIsImmersiveFallback(true);
      }
      return;
    }

    try {
      await containerRef.current.requestFullscreen();
      ownsFullscreenRef.current = true;
      setIsImmersiveFallback(false);
    } catch (error) {
      if (canUseImmersiveFallback()) {
        setIsImmersiveFallback(true);
        return;
      }

      console.error('Failed to enter fullscreen:', error);
    }
  };

  const handleFullscreenButtonPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
  };

  const handleFullscreenButtonClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    void requestFullscreen();
  };

  const isFreshSessionStart = () =>
    !isActive &&
    countdown === null &&
    phaseStartedAtRef.current === null &&
    sessionStartTimeRef.current === null &&
    !hasProgressRef.current;

  const isFreshPhaseStart = () => {
    const currentPhase = phases[currentPhaseIndex];

    return (
      !isActive &&
      countdown === null &&
      phaseStartedAtRef.current === null &&
      currentPhase !== undefined &&
      timeLeft === currentPhase.duration
    );
  };

  // Map the 0–1 cue volume setting onto a usable Web Audio gain range for a
  // square wave: quiet-but-audible at the bottom, loud enough for running
  // water and fans at the top.
  const cueGain = () => 0.02 + settings.cueVolume * 0.28;

  const playBeep = (freq: number, duration: number) => {
    if (isMutedRef.current) return;
    const ctx = getAudioContext();
    if (!ctx || ctx.state !== 'running') {
      return;
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(cueGain(), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + duration);
  };

  const triggerVibration = (pattern: number | number[]) => {
    if (!settings.agitationVibrationEnabled || !canVibrate) {
      return;
    }

    navigator.vibrate(pattern);
  };

  const startSession = () => {
    if (sessionStartTimeRef.current !== null) return;
    if (runId.current) {
      sessionStartTimeRef.current = Date.now();
      return;
    }

    sessionClosedRef.current = false;
    runId.current = crypto.randomUUID();
    if (agitationOverride) record(agitationOverride, 0);
    setFrozen({ timerPhases: phases, compensationAddedSeconds, batch: setupBatch, outcomes: outcomes.current });
    onLock?.(true);
    sessionStartTimeRef.current = Date.now();
    hasProgressRef.current = false;
    phasesCompletedRef.current = 0;
    sessionReportedRef.current = false;
  };

  const queuePhaseStart = () => {
    sessionClosedRef.current = false;

    if (countdownFrom > 0) {
      setCountdown(countdownFrom);
      countdownEndsAtRef.current = Date.now() + countdownFrom * 1000;
      return;
    }

    setCountdown(null);
    countdownEndsAtRef.current = null;
    phaseStartedAtRef.current = Date.now();
    setIsActive(true);
  };

  function record(action: PhaseOutcome['action'], elapsed = elapsedSeconds()) {
    outcomes.current = [...outcomes.current, { index: currentPhaseIndex, action, elapsed }];
  }

  function elapsedSeconds() {
    if (overrun != null) return phases[currentPhaseIndex].duration + Math.floor((Date.now() - overrun) / 1000);
    if (phaseStartedAtRef.current != null) return Math.max(0, Math.floor((Date.now() - phaseStartedAtRef.current) / 1000));
    return phases[currentPhaseIndex].duration - timeLeft;
  }

  const syncTimeLeftFromNow = () => {
    const startedAt = phaseStartedAtRef.current;
    const current = phases[currentPhaseIndex];
    if (!isActive || !current || startedAt === null || sessionClosedRef.current || document.hidden) return;
    const clock = phaseClock(startedAt, current.duration, Date.now(), interrupted.current);
    interrupted.current = false;
    if (clock.left < current.duration) hasProgressRef.current = true;
    setTimeLeft(clock.left);
    if (clock.transition === 'tick') return;
    setPrompt(null);
    if (clock.transition === 'review') {
      phaseStartedAtRef.current = null;
      setIsActive(false);
      setOverrun(clock.deadline);
      setNow(Date.now());
      return;
    }
    advance();
  };

  function advance() {
    const current = phases[currentPhaseIndex];
    record('finished');
    setOverrun(undefined);
    const nextPhaseIndex = currentPhaseIndex + 1;
    if (overrun == null && !cuesScheduledRef.current) {
      playBeep(880, 0.5);
    }

    if (nextPhaseIndex < phases.length) {
      const nextPhase = phases[nextPhaseIndex];
      phasesCompletedRef.current = nextPhaseIndex;
      if (notificationsEnabled) {
        showNotification(`${current.name} complete`, `Next: ${nextPhase.name}`);
      }
      // One long pulse for phase-end, distinct from the short-double agitation cue.
      triggerVibration(400);
      phaseStartedAtRef.current = null;
      setCurrentPhaseIndex(nextPhaseIndex);
      setTimeLeft(nextPhase.duration);
      setIsActive(false);
      setCountdown(null);
      countdownEndsAtRef.current = null;
      if (yoloRunEnabled) {
        queuePhaseStart();
      }
      return;
    }

    phasesCompletedRef.current = phases.length;
    if (notificationsEnabled) showNotification('Development complete', 'All phases finished.');
    triggerVibration([400, 150, 400]);
    void finish('completed');
  }

  function buildSnapshot(): ActiveTimerSession {
    return {
      runId: runId.current, recipe: recipeSnapshot, timerPhases: phases,
      batch: frozen?.batch, outcomes: outcomes.current, compensationAddedSeconds,
      currentPhaseIndex, timeLeft, isActive, countdownRemaining: countdown,
      countdownEndsAt: countdownEndsAtRef.current, phaseStartedAt: phaseStartedAtRef.current,
      startedAt: sessionStartTimeRef.current, agitationOverride, updatedAt: Date.now(),
      overrunSince: overrun, pausedCountdown,
    };
  }

  async function finish(status: SessionStatus) {
    if (sessionReportedRef.current || !runId.current) return;
    sessionReportedRef.current = true;
    sessionClosedRef.current = true;
    setPrompt(null);
    setFailed(false);
    setIsActive(false);
    setCountdown(null);
    if (!pending && status !== 'completed') record('ended');
    const end = pending ?? { status, endTime: Date.now() };
    setPending(end);
    const final = { ...buildSnapshot(), isActive: false, countdownRemaining: null,
      phaseStartedAt: null, countdownEndsAt: null, pendingEnd: end };
    phaseStartedAtRef.current = null;
    countdownEndsAtRef.current = null;
    // Keep an exact retry point even if the page closes during a failed commit.
    await saveStoredActiveTimerSession(final).catch(() => setWarning(true));
    try {
      await onSessionEnd({
        id: runId.current, startTime: sessionStartTimeRef.current ?? end.endTime,
        ...end, phasesCompleted: status === 'completed' ? phases.length : phasesCompletedRef.current,
        run: { timerPhases: phases, compensationAddedSeconds, batch: frozen?.batch, outcomes: outcomes.current },
      });
    } catch {
      sessionReportedRef.current = false;
      setFailed(true);
      return;
    }
    await exitFullscreen();
    if (status === 'completed') onComplete();
    else onExitSession();
  }

  useEffect(() => {
    if (overrun == null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [overrun]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Fullscreen is a fixed face: nothing behind or inside it may scroll, except
  // controls that genuinely overflow on very short screens.
  useEffect(() => {
    const shell = containerRef.current;
    if (!isImmersiveMode || !shell) return;

    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';

    const holdStill = (event: TouchEvent) => {
      for (let el = event.target as HTMLElement | null; el && el !== shell; el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return;
      }
      if (event.cancelable) event.preventDefault();
    };

    shell.addEventListener('touchmove', holdStill, { passive: false });
    return () => {
      root.style.overflow = previousOverflow;
      shell.removeEventListener('touchmove', holdStill);
    };
  }, [isImmersiveMode]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
      if (document.fullscreenElement === containerRef.current) {
        setIsImmersiveFallback(false);
      }
      if (document.fullscreenElement !== containerRef.current) {
        ownsFullscreenRef.current = false;
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    handleFullscreenChange();

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      void exitFullscreen();
    };
  }, []);

  useEffect(() => {
    if (!phases[currentPhaseIndex]) {
      return;
    }

    if (!frozen || currentPhaseIndex !== initialPhaseIndex) {
      if (!frozen) setTimeLeft(phases[currentPhaseIndex].duration);
      setAgitationOverride(null);
    }
    setIsAgitating(false);
    lastAgitationCueRef.current = null;
  }, [currentPhaseIndex, initialSession, phases]);

  useEffect(() => {
    let interval: number | undefined;

    if (isActive) {
      syncTimeLeftFromNow();
      interval = window.setInterval(() => {
        syncTimeLeftFromNow();
      }, 250);
    }

    return () => clearInterval(interval);
  }, [countdownFrom, currentPhaseIndex, isActive, notificationsEnabled, onComplete, phases, yoloRunEnabled]);

  // Agitation Logic
  useEffect(() => {
    if (!isActive || timeLeft <= 0) {
      setIsAgitating(false);
      return;
    }

    const currentPhase = phases[currentPhaseIndex];
    const effectiveMode = agitationOverride ?? currentPhase.agitationMode;
    const agitationInterval = getAgitationInterval(effectiveMode);
    const elapsed = currentPhase.duration - timeLeft;
    const previous = lastElapsedRef.current;
    const previousElapsed = previous?.phaseIndex === currentPhaseIndex ? previous.elapsed : null;
    lastElapsedRef.current = { phaseIndex: currentPhaseIndex, elapsed };

    if (!agitationInterval) {
      setIsAgitating(false);
      return;
    }

    const cycleTime = elapsed % agitationInterval;
    const agitating = elapsed >= agitationInterval && cycleTime < AGITATION_SHOW_SECONDS;
    const agitationDetails = getAgitationDescription(effectiveMode);

    // A throttled tab can skip the exact second; still cue while agitation is due.
    if (crossedAgitationPoint(previousElapsed, elapsed, agitationInterval) && cycleTime < AGITATION_LATE_SECONDS) {
      const cueKey = `${currentPhaseIndex}:${Math.floor(elapsed / agitationInterval)}`;

      if (lastAgitationCueRef.current !== cueKey) {
        lastAgitationCueRef.current = cueKey;
        if (!cuesScheduledRef.current) {
          playBeep(440, 0.2); // Agitation start beep
        }
        // Short double pulse — tells agitation apart from phase-end by feel alone.
        triggerVibration([90, 60, 90]);
        if (notificationsEnabled) {
          showNotification('Agitate now', agitationDetails || undefined);
        }
      }
    }

    setIsAgitating(agitating);

  }, [agitationOverride, currentPhaseIndex, isActive, notificationsEnabled, phases, timeLeft]);

  // Queue the phase's beeps on the audio clock, which keeps time when timers
  // are throttled. Flash, vibration and notifications stay tick-driven.
  useEffect(() => {
    const startedAt = phaseStartedAtRef.current;
    const phase = phases[currentPhaseIndex];
    const ctx = audioContextRef.current;

    if (!isActive || isMuted || !phase || startedAt === null || !ctx || ctx.state !== 'running') {
      return;
    }

    const agitationInterval = getAgitationInterval(agitationOverride ?? phase.agitationMode);
    const now = Date.now();
    const volume = cueGain();
    const queued: { osc: OscillatorNode; startsAt: number }[] = [];

    for (const cue of getPhaseCues(phase.duration, agitationInterval)) {
      const delay = (startedAt + cue.atSeconds * 1000 - now) / 1000;

      if (delay <= 0) {
        continue;
      }

      const startsAt = ctx.currentTime + delay;
      const duration = cue.kind === 'phase-end' ? 0.5 : 0.2;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(cue.kind === 'phase-end' ? 880 : 440, startsAt);
      gain.gain.setValueAtTime(volume, startsAt);
      gain.gain.exponentialRampToValueAtTime(0.001, startsAt + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startsAt);
      osc.stop(startsAt + duration);
      queued.push({ osc, startsAt });
    }

    cuesScheduledRef.current = true;

    return () => {
      cuesScheduledRef.current = false;

      for (const { osc, startsAt } of queued) {
        // Leave a cue that is already sounding to finish.
        if (startsAt <= ctx.currentTime) {
          continue;
        }

        try {
          osc.stop();
        } catch {
          // Already stopped.
        }
      }
    };
  }, [agitationOverride, audioEpoch, currentPhaseIndex, isActive, isMuted, phases, settings.cueVolume]);

  // Pre-start countdown
  useEffect(() => {
    if (countdown === null) {
      lastCountdownCueRef.current = null;
      return;
    }

    if (lastCountdownCueRef.current !== countdown) {
      playBeep(countdown === 0 ? 880 : countdown <= 3 ? 660 : 440, countdown === 0 ? 0.5 : 0.08);
      lastCountdownCueRef.current = countdown;
    }

    if (countdown === 0) {
      setCountdown(null);
      phaseStartedAtRef.current = countdownEndsAtRef.current ?? Date.now();
      countdownEndsAtRef.current = null;
      startSession();
      setIsActive(true);
      return;
    }

    if (countdownEndsAtRef.current === null) {
      countdownEndsAtRef.current = Date.now() + countdown * 1000;
    }

    const syncCountdown = () => {
      const endsAt = countdownEndsAtRef.current;
      if (endsAt === null || document.hidden) {
        return;
      }

      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setCountdown(remaining);
    };

    const t = window.setInterval(syncCountdown, 250);
    syncCountdown();
    return () => clearInterval(t);
  }, [countdown]);

  useEffect(() => {
    const persistSession = async () => {
      if (sessionClosedRef.current || !runId.current || !frozen || saving) return;
      const snapshot = buildSnapshot();
      const signature = JSON.stringify(snapshot);
      if (signature === lastPersistedSignatureRef.current) {
        return;
      }

      lastPersistedSignatureRef.current = signature;
      await saveStoredActiveTimerSession(snapshot);
    };

    void persistSession().catch((error) => {
      setWarning(true);
      console.error('Failed to persist active timer session:', error);
    });
  }, [frozen, overrun, pausedCountdown, saving, agitationOverride, compensationAddedSeconds, countdown, currentPhaseIndex, isActive, phases, recipeSnapshot, timeLeft]);

  useEffect(() => {
    const acquireWakeLock = async () => {
      if (
        typeof navigator === 'undefined' ||
        !('wakeLock' in navigator) ||
        !isActive ||
        document.visibilityState !== 'visible'
      ) {
        return;
      }

      try {
        const navigatorWithWakeLock = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
        };
        wakeLockRef.current = await navigatorWithWakeLock.wakeLock?.request('screen')!;
        setWakeLockUnavailable(false);
      } catch (error) {
        console.error('Failed to acquire wake lock:', error);
        setWakeLockUnavailable(true);
      }
    };

    const releaseWakeLock = async () => {
      try {
        await wakeLockRef.current?.release();
      } catch (error) {
        console.error('Failed to release wake lock:', error);
      } finally {
        wakeLockRef.current = null;
      }
    };

    const reacquire = () => {
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      void acquireWakeLock();
    };
    document.addEventListener('visibilitychange', reacquire);
    if (isActive) {
      if (typeof navigator !== 'undefined' && !('wakeLock' in navigator)) {
        // Older iOS Safari — the screen can auto-lock mid-session.
        setWakeLockUnavailable(true);
      } else {
        void acquireWakeLock();
      }
    } else {
      void releaseWakeLock();
    }

    return () => {
      document.removeEventListener('visibilitychange', reacquire);
      void releaseWakeLock();
    };
  }, [isActive]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        interrupted.current = true;
        return;
      }

      if (audioContextRef.current) setAudioEpoch(epoch => epoch + 1);
      if (countdown !== null && countdownEndsAtRef.current !== null) {
        const remaining = Math.max(0, Math.ceil((countdownEndsAtRef.current - Date.now()) / 1000));
        setCountdown(remaining);
      }

      syncTimeLeftFromNow();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [countdown, currentPhaseIndex, isActive, phases]);

  const toggleTimer = () => {
    if (pending || saving || overrun != null || (!frozen && needsSelection)) return;
    clearTimeout(testCue.current);
    if (pausedCountdown != null) {
      primeAudio();
      primeLockScreen();
      countdownEndsAtRef.current = Date.now() + pausedCountdown * 1000;
      setCountdown(pausedCountdown);
      setPausedCountdown(undefined);
    } else if (countdown !== null) {
      setCountdown(null);
      setPausedCountdown(undefined);
      countdownEndsAtRef.current = null;
      if (!hasProgressRef.current && currentPhaseIndex === 0 && outcomes.current.every(event =>
        event.action === 'stand' || event.action === 'every-30s' || event.action === 'every-60s')) {
        outcomes.current = [];
        void clearStoredActiveTimerSession(runId.current).catch(() => setWarning(true));
        sessionStartTimeRef.current = null;
        runId.current = undefined;
        setFrozen(null);
        onLock?.(false);
        setPrompt(null);
        void exitFullscreen();
      }
    } else if (isActive) {
      syncTimeLeftFromNow();
      if (document.hidden) {
        // Paused from the lock screen, where the display is not being synced.
        const left = phases[currentPhaseIndex].duration - elapsedSeconds();
        if (left <= 0) return;
        hasProgressRef.current = true;
        setTimeLeft(left);
      }
      if (phaseStartedAtRef.current !== null) {
        phaseStartedAtRef.current = null;
        setIsActive(false);
      }
    } else {
      primeAudio();
      primeLockScreen();
      if (isFreshSessionStart()) {
        void requestFullscreen();
        startSession();
      }
      if (isFreshPhaseStart()) queuePhaseStart();
      else {
        phaseStartedAtRef.current = Date.now() - (phases[currentPhaseIndex].duration - timeLeft) * 1000;
        setIsActive(true);
      }
    }
  };

  const toggleMute = () => {
    if (isMuted) {
      primeAudio();
    }

    setIsMuted((value) => !value);
  };

  const resetTimer = () => {
    record('reset');
    setPausedCountdown(undefined);
    setPrompt(null);
    setIsActive(false);
    setCountdown(null);
    countdownEndsAtRef.current = null;
    phaseStartedAtRef.current = null;
    setIsAgitating(false);
    lastAgitationCueRef.current = null;
    setTimeLeft(phases[currentPhaseIndex].duration);
  };
  const skipPhase = () => {
    if (currentPhaseIndex < phases.length - 1) {
      record('skipped');
      hasProgressRef.current = true;
      phasesCompletedRef.current = currentPhaseIndex + 1;
      setPrompt(null);
      setPausedCountdown(undefined);
      setTimeLeft(phases[currentPhaseIndex + 1].duration);
      setCurrentPhaseIndex((prev) => prev + 1);
      setIsActive(false);
      setCountdown(null);
       countdownEndsAtRef.current = null;
      phaseStartedAtRef.current = null;
      setIsAgitating(false);
    }
  };

  const handleExitSession = () => {
    if (pending || saving) return;
    if (runId.current) setPrompt('exit');
    else void exitFullscreen().then(onExitSession);
  };
  React.useImperativeHandle(exitRef, () => ({ exit: handleExitSession }));

  async function saveAndLeave() {
    const left = isActive ? Math.max(0, phases[currentPhaseIndex].duration - elapsedSeconds()) : timeLeft;
    const missed = isActive && left === 0 ? (phaseStartedAtRef.current ?? Date.now()) + phases[currentPhaseIndex].duration * 1000 : overrun;
    setOverrun(missed);
    const paused = { ...buildSnapshot(), overrunSince: missed, timeLeft: left, isActive: false, phaseStartedAt: null,
      pausedCountdown: countdown ?? pausedCountdown, countdownRemaining: null, countdownEndsAt: null };
    setSaving(true);
    setIsActive(false);
    setTimeLeft(left);
    setPausedCountdown(paused.pausedCountdown);
    setCountdown(null);
    phaseStartedAtRef.current = null;
    countdownEndsAtRef.current = null;
    try {
      await saveStoredActiveTimerSession(paused);
      await exitFullscreen();
      onExitSession();
    } catch {
      setWarning(true);
      setSaving(false);
      setPrompt(null);
    }
  }

  const handleLeaveFullscreen = async () => {
    await exitFullscreen();
  };

  const currentPhase = phases[currentPhaseIndex];
  const nextPhase = phases[currentPhaseIndex + 1] ?? null;
  const effectiveAgitationMode = agitationOverride ?? currentPhase?.agitationMode ?? null;
  const agitationDetails = getAgitationDescription(effectiveAgitationMode);

  const nextCue = nextAgitation(currentPhase?.duration ?? 0, timeLeft, getAgitationInterval(effectiveAgitationMode));
  const noAudio = audioFailed || !(window.AudioContext || 'webkitAudioContext' in window);
  const changeAgitation = (next: AgitationMode) => {
    if (next === (effectiveAgitationMode ?? 'stand')) return;
    lastAgitationCueRef.current = null; // reset so next cycle fires fresh
    if (frozen) record(next);
    setAgitationOverride(next);
  };
  const isCountingDown = countdown !== null;

  useAwayAlerts({
    enabled: notificationsEnabled,
    isActive,
    phase: currentPhase,
    nextPhase,
    agitationInterval: getAgitationInterval(effectiveAgitationMode),
    startedAt: phaseStartedAtRef,
  });

  const primeLockScreen = useLockScreen({
    enabled: settings.lockScreenControls,
    running: isActive || isCountingDown,
    title: currentPhase?.name ?? 'DarkTimer',
    subtitle: nextPhase ? `Next: ${nextPhase.name}` : 'Last phase',
    film: recipeSnapshot.film,
    duration: currentPhase?.duration ?? 0,
    elapsed: isActive ? elapsedSeconds() : (currentPhase?.duration ?? 0) - timeLeft,
    // Only a bath that was paused midway resumes from the lock screen; starting
    // the next one needs someone at the tank.
    onPlay: () => {
      if (!isActive && !isCountingDown && overrun == null && timeLeft > 0 && timeLeft < (currentPhase?.duration ?? 0)) toggleTimer();
    },
    onPause: () => {
      if (isActive) toggleTimer();
    },
  });
  const phaseElapsed = currentPhase && currentPhase.duration > 0 ? 1 - timeLeft / currentPhase.duration : 0;
  const isSafelight = settings.theme === 'safelight';
  const audioStatus = isMuted
    ? 'Sound is muted'
    : noAudio
      ? 'Audio unavailable. Watch the screen for cues.'
      : frozen
        ? null
        : tested ? 'Test sent. Did you hear both tones?' : 'Check that you can hear the cues.';
  const iconButton = (
    label: string,
    text: string,
    icon: React.ReactNode,
    props: React.ButtonHTMLAttributes<HTMLButtonElement>,
  ) => (
    <button
      type="button"
      {...props}
      className={cn(
        'press-feedback flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-xl text-ui-gray hover:text-white disabled:opacity-35',
        props.className,
      )}
      aria-label={label}
    >
      {icon}
      <span className="timer-icon-label text-xs font-medium leading-none">{text}</span>
    </button>
  );

  // Dialogs keep the normal colours, so the cue steps aside while one is open.
  const cue = !isAgitating || prompt || pending ? undefined
    : settings.agitationFlashMode === 'full' ? 'screen'
      : settings.agitationFlashMode === 'border' ? 'border' : 'dial';

  return (
    <motion.div
      ref={containerRef}
      // The view itself never follows the finger; only the gesture is read.
      onPanEnd={(_event, info) => {
        const left = -info.offset.x;
        if (left > 90 && left > 2 * Math.abs(info.offset.y) &&
          frozen && nextPhase && !pending && !overrun && !prompt) setPrompt('skip');
      }}
      data-cue={cue}
      data-immersive={isImmersiveMode}
      className={cn(
        'timer-shell relative flex w-full flex-col landscape:flex-row',
        isImmersiveMode
          ? 'fixed inset-0 z-[70] h-[100dvh] w-screen max-w-none bg-dark-bg'
          : 'panel overflow-hidden',
      )}
      style={
        isImmersiveMode
          ? {
              paddingTop: 'env(safe-area-inset-top)',
              paddingBottom: 'env(safe-area-inset-bottom)',
              paddingLeft: 'env(safe-area-inset-left)',
              paddingRight: 'env(safe-area-inset-right)',
            }
          : undefined
      }
    >
      {pending ? (
        <RunDialog>
          {failed ? <>
            <p role="alert" className="pb-2 font-semibold">Run could not be saved.{warning && ' Recovery is unavailable.'}</p>
            <button className="btn btn-primary min-h-14 text-base" onClick={() => void finish(pending.status)}>Retry</button>
          </> : <p className="text-center font-semibold">Saving run…</p>}
        </RunDialog>
      ) : prompt ? (
        <RunDialog close={() => setPrompt(null)}>
          <p className="nums pb-2 text-lg font-bold">{currentPhase.name} · {formatTime(timeLeft)} {isActive && '· running'}</p>
          <button className="btn btn-primary min-h-14 text-base" onClick={() => setPrompt(null)}>Continue</button>
          {isActive && <button className="btn min-h-12" onClick={toggleTimer}>Pause</button>}
          {prompt === 'exit' ? <>
            <button disabled={saving} className="btn min-h-12" onClick={() => void saveAndLeave()}>Save and leave</button>
            <button disabled={saving} className="btn btn-danger min-h-12" onClick={() => void finish(hasProgressRef.current || elapsedSeconds() > 0 ? 'partial' : 'aborted')}>End run</button>
          </> : <button className="btn btn-danger min-h-12" onClick={prompt === 'skip' ? skipPhase : resetTimer}>
            Confirm {prompt}
          </button>}
        </RunDialog>
      ) : null}
      {cue === 'border' ? <div className="timer-cue-border" aria-hidden="true" /> : null}

      <div className="timer-main relative flex min-w-0 flex-1 flex-col items-center justify-center gap-4 p-4 md:p-6">
        <div className={cn('flex w-full max-w-xl items-center gap-3', isImmersiveMode && 'timer-immersive-exit')}>
          {isImmersiveMode ? (
            <button
              type="button"
              onClick={() => void handleExitSession()}
              className="icon-btn"
              aria-label="Exit session"
            >
              <CloseIcon size={22} />
            </button>
          ) : null}
          <PhaseBar phases={phases} current={{ index: currentPhaseIndex, elapsed: phaseElapsed }} />
          {isImmersiveMode ? (
            <button
              type="button"
              onClick={() => void handleLeaveFullscreen()}
              className="icon-btn"
              aria-label="Leave fullscreen"
            >
              <CollapseIcon size={20} />
            </button>
          ) : null}
        </div>

        <div aria-live="polite" className="text-center">
          <p className="field-label nums">
            {isCountingDown ? 'Starting in' : `Phase ${currentPhaseIndex + 1}/${phases.length}`}
          </p>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.h1
              key={currentPhaseIndex}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0, transition: SETTLE }}
              exit={{ opacity: 0, x: -40, transition: EXIT }}
              className="text-3xl font-bold leading-tight tracking-tight md:text-4xl"
            >
              {currentPhase?.name || 'Ready'}
            </motion.h1>
          </AnimatePresence>
        </div>

        <TimerDial
          duration={currentPhase?.duration ?? 0}
          timeLeft={timeLeft}
          agitationInterval={getAgitationInterval(effectiveAgitationMode)}
          isRunning={isActive}
          isAgitating={isAgitating}
          phaseKey={currentPhaseIndex}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {isCountingDown ? (
              <motion.div
                key={countdown}
                initial={{ scale: 1.35, opacity: 0 }}
                animate={{ scale: 1, opacity: 1, transition: SETTLE }}
                exit={{ scale: 0.7, opacity: 0, transition: EXIT }}
                className={cn(
                  'timer-time display-nums whitespace-nowrap',
                  countdown <= 3 ? 'text-accent-red' : 'text-white',
                )}
              >
                {countdown === 0 ? 'Go' : countdown}
              </motion.div>
            ) : (
              <motion.div
                key="timer"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1, transition: ENTER }}
                exit={{ opacity: 0, transition: EXIT }}
                className="timer-time display-nums whitespace-nowrap"
                data-long={timeLeft >= 6000}
                role="timer"
              >
                {formatTime(timeLeft)}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Fixed height, so the time never shifts as cues come and go. */}
          <div className="timer-cue-label nums flex items-center font-semibold">
            {isAgitating ? (
              <span className="timer-cue-now font-extrabold">Agitate now</span>
            ) : nextCue !== null && !isCountingDown ? (
              <span className={isActive && nextCue <= 10 ? 'text-lg font-bold text-white' : 'text-ui-gray'}>Agitate in {formatTime(nextCue)}</span>
            ) : null}
          </div>
        </TimerDial>

        {/* Two lines are reserved, so late notices do not push the dial. */}
        <div className="nums min-h-12 space-y-1 text-center">
          {overrun != null ? (
            <p className="text-lg font-bold text-accent-red">Over by {formatTime(Math.max(0, Math.floor((now - overrun) / 1000)))}</p>
          ) : null}
          {compensationAddedSeconds > 0 && currentPhase?.name.toLowerCase() === 'developer' && !isCountingDown ? (
            <p className="text-sm text-ui-gray">Includes +{formatTime(compensationAddedSeconds)} for developer reuse</p>
          ) : null}
          {/* Always visible, so the next chemical can be readied early. */}
          <p className="font-medium text-ui-gray">
            {nextPhase
              ? `Next: ${nextPhase.name} ${formatTime(nextPhase.duration)}`
              : 'Last phase'}
          </p>
          {warning && <p role="alert" className="text-sm">Recovery unavailable. Keep this timer open.</p>}
          {(wakeLockUnavailable || !('wakeLock' in navigator)) && isActive ? (
            <p className="text-sm text-ui-gray">Your screen may sleep. Keep the display awake.</p>
          ) : null}
        </div>
      </div>

      <div
        className={cn(
          'timer-sidebar relative flex w-full flex-col gap-4 p-4 md:p-6 landscape:w-72 landscape:shrink-0 landscape:justify-center xl:landscape:w-80',
          isImmersiveMode && 'mx-auto max-w-xl landscape:mx-0 xl:landscape:w-96',
        )}
      >
        {overrun != null ? (
          <button className="btn btn-primary min-h-16 w-full text-lg" onClick={advance}>
            Acknowledge and {nextPhase ? 'advance to ' + nextPhase.name : 'finish'}
          </button>
        ) : (
          <button
            disabled={(!frozen && needsSelection) || !!pending || saving}
            onClick={toggleTimer}
            className={cn(
              'btn min-h-16 w-full text-lg font-bold',
              // During setup on phones the recipe card pushes the dial down;
              // pin Start to the thumb instead of below the fold.
              !frozen && !isImmersiveMode && 'timer-start-pinned',
              !isCountingDown && !isActive && 'btn-primary',
            )}
          >
            {isCountingDown ? <><CloseIcon size={20} /><span>Cancel</span></>
              : isActive ? <><PauseIcon size={20} /><span>Pause</span></>
                : <><PlayIcon size={20} /><span>Start</span></>}
          </button>
        )}

        {currentPhase ? (
          <div className="space-y-2">
            <Segmented
              label="Agitation"
              value={effectiveAgitationMode ?? 'stand'}
              onChange={changeAgitation}
              options={AGITATION_CHOICES}
            />
            {/* Mid-run a sound warning takes this line, so nothing is pushed off screen. */}
            <p className="timer-agitation-detail text-center text-sm text-ui-gray" role="status">
              {(frozen && audioStatus) || (agitationDetails ?? 'Stand, no agitation.')}
            </p>
          </div>
        ) : null}

        <div className="timer-icon-controls flex gap-1">
          {iconButton(isMuted ? 'Unmute timer sounds' : 'Mute timer sounds', isMuted ? 'Unmute' : 'Mute',
            isMuted ? <BellOffIcon size={20} /> : <BellIcon size={20} />, { onClick: toggleMute })}
          {iconButton('Reset current phase', 'Reset', <ResetIcon size={20} />, {
            disabled: !frozen || !!pending || !!overrun,
            onClick: () => setPrompt('reset'),
          })}
          {iconButton('Skip current phase', 'Skip', <SkipIcon size={20} />, {
            disabled: !frozen || !nextPhase || !!pending || !!overrun,
            onClick: () => setPrompt('skip'),
          })}
          {onToggleTheme ? iconButton(
            isSafelight ? 'Switch to standard theme' : 'Switch to safelight theme',
            isSafelight ? 'Standard' : 'Safelight',
            <SafelightIcon size={20} lit={isSafelight} />,
            { onClick: onToggleTheme, 'aria-pressed': isSafelight, className: isSafelight ? 'text-accent-red' : undefined },
          ) : null}
          {!isImmersiveMode ? iconButton('Enter fullscreen', 'Full', <ExpandIcon size={20} />, {
            onPointerDown: handleFullscreenButtonPointerDown,
            onClick: handleFullscreenButtonClick,
          }) : null}
        </div>

        {audioStatus && !frozen ? (
          <div className="flex min-h-11 items-center justify-center gap-3 text-sm text-ui-gray">
            <span>{audioStatus}</span>
            {!isMuted && !noAudio ? <button className="btn shrink-0" onClick={() => {
              primeAudio();
              playBeep(440, 0.2);
              clearTimeout(testCue.current);
              testCue.current = window.setTimeout(() => playBeep(880, 0.5), 400);
              setTested(true);
            }}>Test cues</button> : null}
          </div>
        ) : null}

        <div className="timer-upcoming hidden space-y-2 border-t border-dark-border pt-4 landscape:block">
          {phases.slice(currentPhaseIndex + 1, currentPhaseIndex + 5).map((phase, i) => (
            <div key={i} className="flex justify-between gap-3 text-sm text-ui-gray">
              <span className="min-w-0 truncate">{phase.name}</span>
              <span className="nums">{formatTime(phase.duration)}</span>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
};
