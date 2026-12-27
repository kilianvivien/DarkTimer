import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SessionView } from './SessionView';
import { initStorage } from '../services/storage';
import { DEFAULT_SETTINGS } from '../services/userSettings';

const recipe = {
  film: 'HP5 Plus',
  developer: 'ID-11',
  dilution: '1+1',
  iso: 400,
  tempC: 20,
  processMode: 'bw' as const,
  phases: [{ name: 'Developer', duration: 360, agitationMode: 'every-60s' as const }],
  notes: '',
};

describe('SessionView compensation flow', () => {
  it('starts the timer and enters immersive mode after enabling reuse compensation', async () => {
    await initStorage();
    const user = userEvent.setup();

    render(
      <SessionView
        recipe={recipe}
        onExit={vi.fn()}
        onSaveSession={vi.fn().mockResolvedValue(undefined)}
        settings={DEFAULT_SETTINGS}
      />,
    );

    await user.click(screen.getByRole('button', { name: /reuse compensation/i }));
    await user.click(screen.getByRole('button', { name: /custom/i }));
    await user.click(screen.getByRole('button', { name: '5%' }));

    const start = screen.getAllByRole('button', { name: /start/i })[0];
    await waitFor(() => expect(start).toBeEnabled());
    await user.click(start);

    expect(screen.queryByText(/reuse compensation/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Exit Session'));
    expect(screen.getByText('Save and leave')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Continue'));
    expect(screen.getByText('Starting in')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /leave fullscreen/i })).toBeInTheDocument();
  });
});
