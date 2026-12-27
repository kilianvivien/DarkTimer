import React, { useState, useEffect, useRef } from 'react';
import { RotateCcw, SkipForward, Bell, BellOff, Minimize, Maximize, X, Play, Pause, Lamp } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { formatTime, cn } from '../lib/utils';
import {
  type ActiveTimerSession,
  AgitationMode,
  DevPhase,
  getAgitationDescription,
  getAgitationLabel,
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

function RunDialog({ children, close }: { children: React.ReactNode; close?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal?.();
    if (!dialog.open) dialog.open = true;
    return () => dialog.close?.();
  }, []);
  return <dialog ref={ref} aria-label="Run controls" onCancel={event => {
    event.preventDefault();
    close?.();
  }} className="m-auto w-80 max-w-[94vw] bg-dark-panel text-white p-5 utilitarian-border backdrop:bg-black/70">
    <div className="grid gap-3 text-center">{children}</div>
  </dialog>;
}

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
  const [flashVisible, setFlashVisible] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isImmersiveFallback, setIsImmersiveFallback] = useState(false);
  const [wakeLockUnavailable, setWakeLockUnavailable] = useState(false);
  const [agitationOverride, setAgitationOverride] = useState<AgitationMode | null>(
    initialSession?.agitationOverride ?? null,
  );
  const isMutedRef = useRef(isMuted);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const ownsFullscreenRef = useRef(false);
  const reduceMotion = useReducedMotion();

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

  const AGITATION_ALERT_SECONDS = 5;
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

  const triggerFlash = () => {
    if (settings.agitationFlashMode === 'off') {
      return;
    }

    setFlashVisible(false);
    setFlashKey((current) => current + 1);
    setFlashVisible(true);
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
    setFlashVisible(false);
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
    const agitating = elapsed > 0 && cycleTime < AGITATION_ALERT_SECONDS;
    const agitationDetails = getAgitationDescription(effectiveMode);

    // A throttled tab can skip the exact second; still cue while agitation is due.
    if (crossedAgitationPoint(previousElapsed, elapsed, agitationInterval) && cycleTime < AGITATION_ALERT_SECONDS) {
      const cueKey = `${currentPhaseIndex}:${Math.floor(elapsed / agitationInterval)}`;

      if (lastAgitationCueRef.current !== cueKey) {
        lastAgitationCueRef.current = cueKey;
        triggerFlash();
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
      if (phaseStartedAtRef.current !== null) {
        phaseStartedAtRef.current = null;
        setIsActive(false);
      }
    } else {
      primeAudio();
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
    setFlashVisible(false);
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
  const progress = currentPhase && currentPhase.duration > 0 ? (timeLeft / currentPhase.duration) * 100 : 0;
  const effectiveAgitationMode = agitationOverride ?? currentPhase?.agitationMode ?? null;
  const agitationDetails = getAgitationDescription(effectiveAgitationMode);

  const nextCue = nextAgitation(currentPhase?.duration ?? 0, timeLeft, getAgitationInterval(effectiveAgitationMode));
  const noAudio = audioFailed || !(window.AudioContext || 'webkitAudioContext' in window);
  const AGITATION_CYCLE: AgitationMode[] = ['every-60s', 'every-30s', 'stand'];
  const cycleAgitation = () => {
    const current = effectiveAgitationMode ?? 'stand';
    const idx = AGITATION_CYCLE.indexOf(current);
    const next = AGITATION_CYCLE[(idx + 1) % AGITATION_CYCLE.length];
    lastAgitationCueRef.current = null; // reset so next cycle fires fresh
    if (frozen) record(next);
    setAgitationOverride(next);
  };
  return (
    <motion.div
      ref={containerRef}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.14}
      whileDrag={reduceMotion ? undefined : { scale: 0.995 }}
      onDragEnd={(_event, info) => {
        if (info.offset.x < -90) {
          if (frozen && nextPhase && !pending && !overrun) setPrompt('skip');
        }
      }}
      onPanEnd={(_event, info) => {
        // Swipe down exits immersive mode without hunting for a button.
        if (
          isImmersiveMode &&
          info.offset.y > 90 &&
          Math.abs(info.offset.y) > Math.abs(info.offset.x)
        ) {
          void exitFullscreen();
        }
      }}
      className={cn(
        "timer-shell relative overflow-hidden flex flex-col landscape:flex-row bg-dark-panel utilitarian-border w-full transition-colors duration-500 shadow-[0_0_0_1px_rgba(255,255,255,0.02)]",
        isImmersiveMode && "fixed inset-0 z-[70] h-[100dvh] w-screen max-w-none justify-between border-0 bg-dark-bg shadow-none",
        isAgitating ? "border-accent-red" : "border-dark-border"
      )}
      style={
        isImmersiveMode
          ? {
              paddingTop: 'env(safe-area-inset-top)',
              paddingBottom: 'env(safe-area-inset-bottom)',
            }
          : undefined
      }
    >
      {pending ? (
        <RunDialog>
          {failed ? <>
            <p role="alert">Run could not be saved.{warning && ' Recovery is unavailable.'}</p>
            <button className="utilitarian-button" onClick={() => void finish(pending.status)}>Retry</button>
          </> : 'Saving run…'}
        </RunDialog>
      ) : prompt ? (
        <RunDialog close={() => setPrompt(null)}>
          <p>{currentPhase.name} · {formatTime(timeLeft)} {isActive && '· running'}</p>
          <button className="utilitarian-button" onClick={() => setPrompt(null)}>Continue</button>
          {isActive && <button className="utilitarian-button" onClick={toggleTimer}>Pause</button>}
          {prompt === 'exit' ? <>
            <button disabled={saving} className="utilitarian-button" onClick={() => void saveAndLeave()}>Save and leave</button>
            <button disabled={saving} className="utilitarian-button" onClick={() => void finish(hasProgressRef.current || elapsedSeconds() > 0 ? 'partial' : 'aborted')}>End run</button>
          </> : <button className="utilitarian-button" onClick={prompt === 'skip' ? skipPhase : resetTimer}>
            Confirm {prompt}
          </button>}
        </RunDialog>
      ) : null}
      <AnimatePresence>
        {flashVisible ? (
          settings.agitationFlashMode === 'border' ? (
            // Reduced-flash variant for photosensitive users: a border pulse
            // instead of lighting up the whole screen.
            <motion.div
              key={flashKey}
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.85, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0.18 : 0.5, ease: 'easeOut' }}
              onAnimationComplete={() => setFlashVisible(false)}
              className="pointer-events-none absolute inset-0 border-4 border-accent-red"
            />
          ) : (
            <motion.div
              key={flashKey}
              initial={{ opacity: 0 }}
              animate={reduceMotion ? { opacity: [0, 0.14, 0] } : { opacity: [0, 0.22, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0.18 : 0.5, ease: 'easeOut' }}
              onAnimationComplete={() => setFlashVisible(false)}
              className="pointer-events-none absolute inset-0 bg-accent-red"
            />
          )
        ) : null}
      </AnimatePresence>

      {/* Left / main: phase header + time + progress */}
      <div
        className={cn(
          "timer-main relative flex flex-col items-center landscape:justify-center landscape:flex-1 p-5 sm:p-6 md:p-8 xl:p-10 space-y-5 sm:space-y-6 landscape:space-y-4",
          isImmersiveMode && "flex-1 justify-center"
        )}
      >
        <div aria-live="polite" className="text-center space-y-1">
          <p className="mono-label">
            {countdown !== null ? 'Starting in' : `Phase ${currentPhaseIndex + 1}/${phases.length}`}
          </p>
          <motion.h1
            key={countdown !== null ? '__countdown__' : currentPhase?.name}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-2xl font-bold text-white uppercase tracking-widest"
          >
            {countdown !== null ? currentPhase?.name : (currentPhase?.name || 'Ready')}
          </motion.h1>
        </div>

        {/* Portrait-only Start/Pause — sits above the countdown so it's always in thumb reach */}
        <button
          disabled={(!frozen && needsSelection) || !!pending || saving || !!overrun} onClick={toggleTimer}
          className={cn(
            "press-feedback landscape:hidden w-full py-5 font-bold uppercase tracking-[0.2em] text-base transition-all flex items-center justify-center gap-3",
            countdown !== null
              ? "border border-dark-border text-ui-gray hover:text-white hover:border-white"
              : isActive
                ? "border border-white/20 bg-white/5 text-white hover:bg-white/10"
                : "bg-white text-black hover:bg-accent-red hover:text-white hover:border-accent-red"
          )}
        >
          {countdown !== null ? (
            <>
              <X size={16} />
              <span>Cancel</span>
            </>
          ) : isActive ? (
            <>
              <Pause size={16} fill="currentColor" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play size={16} fill="currentColor" />
              <span>Start</span>
            </>
          )}
        </button>

        <div className="flex flex-col items-center justify-center w-full">
          {/* Reserved row for "AGITATING" so it never overlaps the button above */}
          <div className="h-5 flex items-center justify-center">
            <AnimatePresence>
              {isAgitating && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.2 }}
                  className="text-accent-red font-mono text-[10px] uppercase tracking-[0.4em] font-bold"
                >
                  Agitating
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <AnimatePresence mode="wait">
            {countdown !== null ? (
              <motion.div
                key={countdown}
                initial={{ y: -16, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 16, opacity: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className={cn(
                  "whitespace-nowrap font-mono font-bold tabular-nums py-3",
                  "text-[clamp(4.8rem,24vw,8.6rem)] md:text-[clamp(5.8rem,18vw,10rem)] landscape:text-[clamp(4rem,18vh,8rem)]",
                  countdown <= 3 ? "text-accent-red red-glow-strong" : "text-white"
                )}
              >
                {countdown === 0 ? 'GO' : countdown}
              </motion.div>
            ) : (
              <motion.div
                key="timer"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className={cn(
                  "whitespace-nowrap font-mono font-bold tabular-nums transition-colors duration-300 py-3",
                  "text-[clamp(4.8rem,24vw,8.6rem)] md:text-[clamp(5.8rem,18vw,10rem)] landscape:text-[clamp(4rem,18vh,8rem)]",
                  isAgitating ? "text-accent-red red-glow-strong" : "text-white"
                )}
                role="timer"
              >
                {formatTime(timeLeft)}
              </motion.div>
            )}
          </AnimatePresence>

          {overrun != null && <div className="text-center">
            <p>Over by {formatTime(Math.max(0, Math.floor((now - overrun) / 1000)))}</p>
            <button className="utilitarian-button" onClick={advance}>Acknowledge and {nextPhase ? 'advance to ' + nextPhase.name : 'finish'}</button>
          </div>}
          {warning && <p role="alert" className="text-xs">Recovery unavailable. Keep this timer open.</p>}
          {nextCue !== null && <p className="mono-label">Agitate in {formatTime(nextCue)}</p>}
          {compensationAddedSeconds > 0 && currentPhase?.name.toLowerCase() === 'developer' && countdown === null && (
            <p className="font-mono text-[10px] uppercase tracking-widest text-ui-gray -mt-2 mb-1">
              +{formatTime(compensationAddedSeconds)} reuse comp.
            </p>
          )}

          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-dark-border">
            <motion.div
              className={cn("absolute top-0 left-0 h-full", isAgitating ? "bg-white" : "bg-accent-red")}
              animate={{ width: countdown !== null ? '100%' : `${progress}%` }}
              transition={{ duration: countdown !== null ? 10 : 1, ease: "linear" }}
            />
          </div>

          {/* Always-visible next-phase preview: pre-position the next chemical
              without touching the screen. */}
          <p className="mono-label tabular-nums mt-3">
            {nextPhase
              ? `Next: ${nextPhase.name} ${formatTime(nextPhase.duration)}`
              : 'Last phase'}
          </p>

          {(wakeLockUnavailable || !('wakeLock' in navigator)) && isActive ? (
            <p className="mt-1 font-mono text-[10px] uppercase tracking-widest text-ui-gray/80">
              Screen may sleep — keep your display awake
            </p>
          ) : null}
        </div>
      </div>

      {/* Right / sidebar: agitation + controls + upcoming */}
      <div className="timer-sidebar relative flex flex-col landscape:justify-between landscape:w-56 xl:landscape:w-60 landscape:border-l landscape:border-dark-border p-4 sm:p-6 landscape:p-5 space-y-5 sm:space-y-6 landscape:space-y-4 border-t landscape:border-t-0 border-dark-border">

        {currentPhase && (
          <button
            type="button"
            onClick={cycleAgitation}
            className={cn(
              "timer-agitation",
              "w-full text-left px-4 py-4 utilitarian-border transition-colors",
              isAgitating ? "bg-accent-red/10 border-accent-red/50" : "bg-dark-bg border-dark-border"
            )}
          >
            <div className="flex items-center justify-between mb-1.5">
              <p className="mono-label">Agitation</p>
              <span className="font-mono text-xs uppercase tracking-wider text-ui-gray">
                {getAgitationLabel(AGITATION_CYCLE[(AGITATION_CYCLE.indexOf(effectiveAgitationMode ?? 'stand') + 1) % AGITATION_CYCLE.length])} →
              </span>
            </div>
            <p className="text-sm text-ui-gray italic leading-relaxed" role="alert">
              {agitationDetails ?? 'Stand — no agitation.'}
            </p>
          </button>
        )}

        <div className="text-xs text-ui-gray text-center">
          {isMuted ? 'Muted' : noAudio ? 'Audio unavailable' : tested ? 'Test sent · check both tones' : 'Audio unconfirmed'}
          {!frozen && !isMuted && !noAudio && <button className="utilitarian-button ml-2" onClick={() => {
            primeAudio();
            playBeep(440, 0.2);
            clearTimeout(testCue.current);
            testCue.current = window.setTimeout(() => playBeep(880, 0.5), 400);
            setTested(true);
          }}>Test cues</button>}
        </div>
        {/* Controls */}
        <div className="timer-controls flex flex-col gap-2">
          {/* Landscape-only Start button */}
          <button
            disabled={(!frozen && needsSelection) || !!pending || saving || !!overrun} onClick={toggleTimer}
            className={cn(
              "press-feedback w-full py-3 font-bold uppercase tracking-[0.2em] text-sm transition-all hidden landscape:flex items-center justify-center gap-2",
              countdown !== null
                ? "border border-dark-border text-ui-gray hover:text-white hover:border-white"
                : isActive
                  ? "border border-white/20 bg-white/5 text-white hover:bg-white/10"
                  : "bg-white text-black hover:bg-accent-red hover:text-white"
            )}
          >
            {countdown !== null ? <><X size={14} /><span>Cancel</span></> : isActive ? <><Pause size={14} fill="currentColor" /><span>Pause</span></> : <><Play size={14} fill="currentColor" /><span>Start</span></>}
          </button>

          {/* Icon buttons — portrait and landscape */}
          <div className="timer-icon-controls flex flex-wrap items-center justify-center gap-3 landscape:gap-2">
            <button
              onClick={toggleMute}
              className="utilitarian-button flex h-12 w-12 min-w-0 items-center justify-center px-0 py-0"
              aria-label={isMuted ? 'Unmute timer sounds' : 'Mute timer sounds'}
            >
              {isMuted ? <BellOff size={16} /> : <Bell size={16} />}
            </button>
            <button
              disabled={!frozen || !!pending || !!overrun}
              onClick={() => setPrompt('reset')}
              className="utilitarian-button flex h-12 w-12 min-w-0 items-center justify-center px-0 py-0"
              aria-label="Reset current phase"
            >
              <RotateCcw size={16} />
            </button>
            <button
              disabled={!frozen || !nextPhase || !!pending || !!overrun}
              onClick={() => setPrompt('skip')}
              className="utilitarian-button flex h-12 w-12 min-w-0 items-center justify-center px-0 py-0"
              aria-label="Skip current phase"
            >
              <SkipForward size={16} />
            </button>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className={cn(
                  "utilitarian-button flex h-12 w-12 min-w-0 items-center justify-center px-0 py-0",
                  settings.theme === 'safelight' && "border-accent-red text-accent-red"
                )}
                aria-label={settings.theme === 'safelight' ? 'Switch to standard theme' : 'Switch to safelight theme'}
                aria-pressed={settings.theme === 'safelight'}
              >
                <Lamp size={16} />
              </button>
            )}
            {!isImmersiveMode && (
              <button
                type="button"
                onPointerDown={handleFullscreenButtonPointerDown}
                onClick={handleFullscreenButtonClick}
                className="utilitarian-button flex h-12 w-12 min-w-0 items-center justify-center px-0 py-0"
                aria-label="Enter fullscreen"
              >
                <Maximize size={16} />
              </button>
            )}
          </div>
        </div>

        <div className="timer-upcoming space-y-3 pt-4 landscape:pt-0 border-t landscape:border-t-0 border-dark-border landscape:border-none">
          <p className="mono-label">
            {isImmersiveMode ? 'Swipe left to skip · down to exit' : 'Swipe left to skip'}
          </p>
          {phases.slice(currentPhaseIndex + 1, currentPhaseIndex + 5).map((phase, i) => (
            <div key={i} className="flex justify-between items-center text-xs font-mono text-ui-gray uppercase">
              <span>{phase.name}</span>
              <span className="tabular-nums">{formatTime(phase.duration)}</span>
            </div>
          ))}
        </div>

        {isImmersiveMode && (
          <div className="timer-immersive-exit flex justify-center pt-2 sm:pt-3">
            <div className="flex items-center gap-0.5 p-1 rounded-[1.5rem] bg-black/60 backdrop-blur-2xl border border-white/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_8px_32px_rgba(0,0,0,0.6)]">
              <button
                type="button"
                onClick={() => void handleLeaveFullscreen()}
                className="flex items-center gap-2 px-5 py-2.5 rounded-[1.2rem] font-mono text-[10px] uppercase tracking-widest text-white/45 hover:text-white/75 transition-colors"
                aria-label="Leave fullscreen"
              >
                <Minimize size={12} />
                <span>Windowed</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExitSession()}
                className="flex items-center gap-2 px-5 py-2.5 rounded-[1.2rem] font-mono text-[10px] uppercase tracking-widest text-white/45 hover:text-white/75 transition-colors"
                aria-label="Exit session"
              >
                <X size={12} />
                <span>Exit</span>
              </button>
            </div>
          </div>
        )}

      </div>
    </motion.div>
  );
};
