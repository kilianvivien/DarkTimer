import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HistoryView } from './HistoryView';
import type { Session } from '../services/recipe';

const sessions: Session[] = [
  {
    id: 'completed-session',
    recipe: {
      film: 'Tri-X 400',
      developer: 'HC-110',
      dilution: 'B',
      iso: 400,
      tempC: 20,
      processMode: 'bw',
      phases: [
        { name: 'Developer', duration: 420, agitationMode: 'every-60s', agitation: 'Agitate every minute.' },
        { name: 'Fixer', duration: 240, agitationMode: 'stand', agitation: 'Stand.' },
      ],
      notes: 'Strong negatives.',
      source: 'Massive Dev Chart',
    },
    startTime: new Date('2026-03-31T10:00:00Z').getTime(),
    endTime: new Date('2026-03-31T10:11:00Z').getTime(),
    status: 'completed',
    phasesCompleted: 2,
  },
  {
    id: 'partial-session',
    recipe: {
      film: 'HP5 Plus',
      developer: 'ID-11',
      dilution: '1+1',
      iso: 400,
      tempC: 20,
      processMode: 'bw',
      phases: [{ name: 'Developer', duration: 360, agitationMode: 'every-60s', agitation: 'Agitate every minute.' }],
      notes: '',
    },
    startTime: new Date('2026-03-30T10:00:00Z').getTime(),
    endTime: new Date('2026-03-30T10:03:00Z').getTime(),
    status: 'partial',
    phasesCompleted: 0,
  },
];

describe('HistoryView', () => {
  it('renders an empty state when no sessions exist', () => {
    render(<HistoryView sessions={[]} />);

    expect(screen.getByText(/no session history yet/i)).toBeInTheDocument();
  });

  it('renders session summaries in order with status badges', () => {
    render(<HistoryView sessions={sessions} />);

    const headings = screen.getAllByRole('heading', { level: 3 });
    expect(headings[0]).toHaveTextContent('Tri-X 400');
    expect(headings[1]).toHaveTextContent('HP5 Plus');
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('Partial')).toBeInTheDocument();
  });

  it('expands a session to reveal recipe and phase details', async () => {
    const user = userEvent.setup();

    render(<HistoryView sessions={sessions} />);

    await user.click(screen.getByRole('button', { name: /tri-x 400/i }));

    expect(screen.getByText(/recipe notes/i)).toBeInTheDocument();
    expect(screen.getByText('Strong negatives.')).toBeInTheDocument();
    expect(screen.getByText('Massive Dev Chart')).toBeInTheDocument();
    expect(screen.getByText('Developer')).toBeInTheDocument();
    expect(screen.getByText('Fixer')).toBeInTheDocument();
  });

  it('records the negative outcome and roll notes', async () => {
    const user = userEvent.setup();
    const onUpdateLog = vi.fn().mockResolvedValue(undefined);

    render(<HistoryView sessions={sessions} onUpdateLog={onUpdateLog} />);

    await user.click(screen.getByRole('button', { name: /tri-x 400/i }));
    await user.click(screen.getByRole('button', { name: 'Dense' }));

    expect(onUpdateLog).toHaveBeenLastCalledWith('completed-session', { outcome: 'dense' });

    await user.type(screen.getByLabelText(/roll notes/i), 'Cut 10%');
    await user.tab();

    expect(onUpdateLog).toHaveBeenLastCalledWith('completed-session', { logNotes: 'Cut 10%' });
  });

  it('shows a saved outcome and can re-run a session recipe', async () => {
    const user = userEvent.setup();
    const onRunAgain = vi.fn();

    render(
      <HistoryView
        sessions={[{ ...sessions[0], outcome: 'thin' }, sessions[1]]}
        onRunAgain={onRunAgain}
      />,
    );

    expect(screen.getByText('Thin')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /tri-x 400/i }));
    await user.click(screen.getByRole('button', { name: /run again/i }));

    expect(onRunAgain).toHaveBeenCalledWith(sessions[0].recipe);
  });
});

it('filters 500 long-name sessions and separates repeat from recalculation', async () => {
  const user = userEvent.setup();
  const onRunAgain = vi.fn();
  const run = { timerPhases: [{ name: 'Developer', duration: 660 }], compensationAddedSeconds: 60, outcomes: [] };
  const rows = Array.from({ length: 500 }, (_, i) => ({
    ...sessions[0], id: String(i), run,
    recipe: { ...sessions[0].recipe, phases: [{ name: 'Developer', duration: 600 }],
      film: 'Long'.repeat(30) + i, developer: 'Test' },
  }));
  render(<HistoryView sessions={rows} onRunAgain={onRunAgain} />);
  await user.type(screen.getByLabelText('Filter by film'), '499');
  await user.type(screen.getByLabelText('Filter by developer'), 'z');
  expect(screen.getByText('No matching sessions')).toBeInTheDocument();
  await user.clear(screen.getByLabelText('Filter by developer'));
  await user.click(screen.getByRole('button', { name: /499/ }));
  expect(screen.getByText('10:00 → 11:00')).toBeInTheDocument();
  await user.click(screen.getByText('Repeat these times'));
  expect(onRunAgain).toHaveBeenCalledWith(rows[499].recipe, run);
  await user.click(screen.getByText('Recalculate from recipe'));
  expect(onRunAgain).toHaveBeenLastCalledWith(rows[499].recipe);
});

it('keeps unsaved notes and retries a failed write', async () => {
  const user = userEvent.setup();
  const update = vi.fn().mockRejectedValueOnce(new Error('quota')).mockResolvedValue(undefined);
  render(<HistoryView sessions={sessions} onUpdateLog={update} />);
  await user.click(screen.getByRole('button', { name: /tri-x 400/i }));
  await user.type(screen.getByLabelText('Roll Notes'), 'Print');
  expect(screen.getByText('Unsaved edits')).toBeInTheDocument();
  await user.tab();
  await user.click(await screen.findByText('Retry'));
  expect(update).toHaveBeenLastCalledWith(sessions[0].id, { logNotes: 'Print' });
  expect(update).toHaveBeenCalledTimes(2);
});
