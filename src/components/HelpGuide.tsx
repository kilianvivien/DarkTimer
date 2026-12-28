import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { EXIT, SETTLE, SLIDE } from '../lib/motion';
import { cn, formatTime } from '../lib/utils';
import type { DevPhase } from '../services/recipe';
import { GithubIcon } from './GithubIcon';
import {
  BottleIcon, CloseIcon, DialIcon, FilmIcon, SearchIcon, TankIcon, ThermometerIcon, VolumeIcon, type Icon,
} from './icons';
import { PhaseBar } from './PhaseBar';
import { RecipeDial } from './RecipeDial';
import { SafelightIcon } from './SafelightIcon';
import { Sheet } from './Sheet';
import { TimerDial } from './TimerDial';

interface HelpGuideProps {
  onClose: () => void;
  isSafelight: boolean;
  onToggleTheme: () => void;
  /** 0–1, the volume chosen for timer cues. */
  volume: number;
}

const PHASES: DevPhase[] = [
  { name: 'Developer', duration: 240, agitationMode: 'every-60s' },
  { name: 'Stop Bath', duration: 60, agitationMode: 'stand' },
  { name: 'Fixer', duration: 180, agitationMode: 'every-60s' },
];

/** Demo clocks run ten times faster than a real bath. */
const SPEED = 10;
const TICKS = PHASES[0].duration / SPEED;
const MARK = 60 / SPEED;

/** Counts 0…length-1 once a second, over and over. Holds still on reduced motion. */
function useLoop(length: number, still: number): number {
  const reduceMotion = useReducedMotion();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (reduceMotion) return;
    const timer = setInterval(() => setTick((current) => current + 1), 1000);
    return () => clearInterval(timer);
  }, [reduceMotion]);

  return reduceMotion ? still : tick % length;
}

const Ingredient: React.FC<{ Icon: Icon; name: string; detail: string; order: number }> = ({ Icon, name, detail, order }) => (
  <motion.div
    initial={{ opacity: 0, x: -20 }}
    animate={{ opacity: 1, x: 0, transition: { ...SETTLE, delay: 0.12 + order * 0.12 } }}
    className="flex items-center gap-3 rounded-xl bg-dark-raised py-2 pl-3 pr-4"
  >
    <Icon size={24} className="shrink-0 text-accent-red" />
    <span className="min-w-0 leading-tight">
      <span className="block text-sm font-semibold">{name}</span>
      <span className="block text-xs text-ui-gray">{detail}</span>
    </span>
  </motion.div>
);

const RecipeScene: React.FC = () => (
  <div className="flex items-center justify-center gap-5">
    <div className="grid gap-2">
      <Ingredient Icon={FilmIcon} name="HP5 Plus" detail="ISO 400" order={0} />
      <Ingredient Icon={BottleIcon} name="ID-11" detail="1+1" order={1} />
      <Ingredient Icon={ThermometerIcon} name="20°C" detail="Temperature" order={2} />
    </div>
    <motion.div
      initial={{ opacity: 0, scale: 0.7 }}
      animate={{ opacity: 1, scale: 1, transition: { ...SETTLE, delay: 0.5 } }}
    >
      <RecipeDial phases={[{ ...PHASES[0], duration: 780 }, ...PHASES.slice(1)]} className="help-recipe-dial" />
    </motion.div>
  </div>
);

const DialScene: React.FC = () => {
  const elapsed = useLoop(TICKS, 9);
  const due = MARK - (elapsed % MARK);

  return (
    <div className="flex flex-col items-center gap-5">
      <PhaseBar phases={PHASES} current={{ index: 0, elapsed: elapsed / TICKS }} className="max-w-56" />
      <TimerDial
        duration={TICKS}
        timeLeft={TICKS - elapsed}
        agitationInterval={MARK}
        isRunning
        isAgitating={false}
        phaseKey={elapsed === 0 ? 'start' : 'run'}
      >
        <span className="timer-time display-nums">{formatTime((TICKS - elapsed) * SPEED)}</span>
        <span className="nums mt-1 text-sm font-semibold text-ui-gray">
          {elapsed > TICKS - MARK ? 'Developer' : `Agitate in ${formatTime(due * SPEED)}`}
        </span>
      </TimerDial>
    </div>
  );
};

const AgitateScene: React.FC = () => {
  const tick = useLoop(7, 3);
  const lit = tick >= 2;

  return (
    <div className="flex items-center justify-center gap-7">
      <div className="help-phone" data-cue={lit ? 'screen' : undefined}>
        <TimerDial
          duration={24}
          timeLeft={lit ? 18 - (tick - 2) * 0.1 : 18.2 - tick * 0.1}
          agitationInterval={6}
          isRunning={false}
          isAgitating={lit}
          phaseKey="agitate"
        >
          <span className="timer-time display-nums">{formatTime(182 - tick)}</span>
          <span className="timer-cue-now mt-1 font-extrabold">{lit ? 'Agitate now' : '\u00a0'}</span>
        </TimerDial>
      </div>
      <TankIcon size={96} className={cn('help-tank text-accent-red', lit && 'help-tank-invert')} />
    </div>
  );
};

const SafelightScene: React.FC<{ lit: boolean }> = ({ lit }) => (
  <div className="relative flex flex-col items-center">
    <SafelightIcon size={132} className={cn('relative transition-colors duration-300', lit ? 'text-accent-red' : 'text-ui-gray')} />
    <motion.div
      aria-hidden="true"
      initial={false}
      animate={{ opacity: lit ? 1 : 0, scaleY: lit ? 1 : 0.6 }}
      transition={SETTLE}
      className="help-beam"
    />
  </div>
);

const ShelfScene: React.FC = () => {
  const rolls = 4 + useLoop(5, 2);

  return (
    <div className="mx-auto grid w-full max-w-72 gap-2">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0, transition: SETTLE }}
        className="flex items-center gap-3 rounded-xl bg-dark-raised p-3"
      >
        <FilmIcon size={28} className="shrink-0 text-accent-red" />
        <span className="flex-1 leading-tight">
          <span className="block font-semibold">HP5 Plus</span>
          <span className="block text-xs text-ui-gray">ID-11 1+1, last run</span>
        </span>
        <span className="rounded-md bg-accent-red px-2 py-0.5 text-xs font-bold text-black">Good</span>
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0, transition: { ...SETTLE, delay: 0.12 } }}
        className="rounded-xl bg-dark-raised p-3"
      >
        <div className="flex items-center gap-3">
          <BottleIcon size={28} className="shrink-0 text-accent-red" />
          <span className="flex-1 font-semibold">ID-11</span>
          <span className="nums text-sm text-ui-gray"><b className="text-xl text-white">{rolls}</b> of 10 rolls</span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-dark-border">
          <div
            className="h-full origin-left rounded-full bg-accent-red transition-transform duration-500"
            style={{ transform: `scaleX(${rolls / 10})` }}
          />
        </div>
      </motion.div>
    </div>
  );
};

/** Five short scenes built from the real timer parts, so help looks like the app. */
export const HelpGuide: React.FC<HelpGuideProps> = ({ onClose, isSafelight, onToggleTheme, volume }) => {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const audioRef = useRef<AudioContext | null>(null);

  useEffect(() => () => void audioRef.current?.close?.().catch(() => undefined), []);

  const go = (next: number) => {
    if (next < 0 || next >= steps.length || next === step) return;
    setDirection(next > step ? 1 : -1);
    setStep(next);
  };

  const play = (frequency: number, seconds: number) => {
    try {
      const audio = (audioRef.current ??= new AudioContext());
      void audio.resume();
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.02 + volume * 0.28, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + seconds);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + seconds);
    } catch (error) {
      console.error('Could not play the sample cue:', error);
    }
  };

  const steps = [
    {
      title: 'Start with a recipe',
      body: <>
        Build it yourself in <Place Icon={DialIcon}>Manual</Place> or look up a starting time
        in <Place Icon={SearchIcon}>Find</Place>. Find times checks the chart and cache locally. Only Ask Gemini or Ask Mistral goes online.
      </>,
      scene: <RecipeScene />,
    },
    {
      title: 'Run the timer',
      body: 'The ring empties as the bath runs, and the bar shows the baths still to come. Agitate each time the hand crosses a mark.',
      scene: <DialScene />,
    },
    {
      title: 'Agitate when it lights up',
      body: 'The screen turns red and a low beep sounds. A higher beep means the bath is done.',
      scene: <AgitateScene />,
      action: (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn min-h-12" onClick={() => play(440, 0.35)}>
            <VolumeIcon size={18} /> Agitate
          </button>
          <button type="button" className="btn min-h-12" onClick={() => play(880, 0.6)}>
            <VolumeIcon size={18} /> Bath done
          </button>
        </div>
      ),
    },
    {
      title: 'Keep your night vision',
      body: 'Safelight turns the whole app deep red on black. Film still needs total darkness until it is inside the closed tank.',
      scene: <SafelightScene lit={isSafelight} />,
      action: (
        <button type="button" className="btn min-h-12 w-full" aria-pressed={isSafelight} onClick={onToggleTheme}>
          <SafelightIcon size={18} lit={isSafelight} /> {isSafelight ? 'Turn safelight off' : 'Try safelight'}
        </button>
      ),
    },
    {
      title: 'Keep what worked',
      body: <>
        Save recipes and rate negatives in <Place Icon={FilmIcon}>Library</Place>, and count the rolls through each bottle
        in <Place Icon={BottleIcon}>Chems</Place>. Recipes, chemistry, and session history stay on this device.
      </>,
      scene: <ShelfScene />,
      action: (
        <a
          href="https://github.com/kilianvivien/DarkTimer"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-quiet min-h-12 w-full"
        >
          <GithubIcon size={18} />
          Source code on GitHub
        </a>
      ),
    },
  ];
  const current = steps[step];
  const last = step === steps.length - 1;

  return (
    <Sheet label="How to use DarkTimer" onClose={onClose} className="help-modal-panel">
      <div className="help-modal-header flex items-center justify-between bg-dark-panel">
        <h2 className="text-sm font-semibold text-ui-gray">How to use DarkTimer</h2>
        <button type="button" onClick={onClose} className="icon-btn -mr-2" aria-label="Close help">
          <CloseIcon size={20} />
        </button>
      </div>

      <div className="flex gap-1" role="group" aria-label="Help steps">
        {steps.map(({ title }, index) => (
          <button
            key={title}
            type="button"
            aria-label={`${index + 1}. ${title}`}
            aria-current={index === step ? 'step' : undefined}
            onClick={() => go(index)}
            className="help-step-bar press-feedback relative flex-1 rounded-full"
          >
            <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-dark-border" />
            {index === step ? (
              <motion.span
                layoutId="help-step"
                transition={SLIDE}
                className="absolute inset-x-0 top-[calc(50%-0.1875rem)] h-1.5 rounded-full bg-accent-red"
              />
            ) : null}
          </button>
        ))}
      </div>

      <motion.div
        className="help-step"
        onPanEnd={(_event, { offset }) => {
          if (Math.abs(offset.x) > 50 && Math.abs(offset.x) > 1.5 * Math.abs(offset.y)) go(step + (offset.x < 0 ? 1 : -1));
        }}
      >
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={step}
            custom={direction}
            variants={{
              enter: (way: number) => ({ opacity: 0, x: way * 36 }),
              center: { opacity: 1, x: 0, transition: SETTLE },
              exit: (way: number) => ({ opacity: 0, x: way * -24, transition: EXIT }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            className="help-step-body"
          >
            <div className="help-stage" aria-hidden="true">{current.scene}</div>
            <div className="help-words">
              <div aria-live="polite">
                <h3 className="text-2xl font-bold leading-tight tracking-tight">{current.title}</h3>
                <p className="mt-2 leading-relaxed text-ui-gray">{current.body}</p>
              </div>
              {current.action ? <div className="mt-4">{current.action}</div> : null}
            </div>
          </motion.div>
        </AnimatePresence>
      </motion.div>

      <div className="help-nav flex gap-2">
        <button type="button" className="btn min-h-14 flex-1" disabled={step === 0} onClick={() => go(step - 1)}>Back</button>
        <button type="button" className="btn btn-primary min-h-14 flex-[2] text-base" onClick={() => (last ? onClose() : go(step + 1))}>
          {last ? 'Done' : 'Next'}
        </button>
      </div>
    </Sheet>
  );
};

/** Names a tab together with its icon, so it is easy to find in the bar. */
const Place: React.FC<{ Icon: Icon; children: string }> = ({ Icon, children }) => (
  <span className="whitespace-nowrap font-semibold text-white">
    <Icon size={18} className="-mt-0.5 mr-1 inline text-accent-red" />{children}
  </span>
);
