import { act, render, screen } from '@testing-library/react';
import { SUMMARY_POLL_MS, SUMMARY_WAIT_MS, TranscriptPanel, expectsSummary, summaryPending } from './DemoTranscript';

const NOW = Date.parse('2026-12-23T10:00:00Z');
const call = (overrides) => ({
  attempt_number: 1, attempts: 1, status: 'ended', outcome: 'answered', duration_seconds: 120,
  ended_at: '2026-12-20T10:00:00Z', transcript: 'AI: Hello\nUser: Hi', summary: null, has_recording: true, ...overrides,
});
const answer = (calls) => Promise.resolve({ data: { calls } });

describe('summary helpers', () => {
  it('expects a summary only for an answered call', () => {
    expect(expectsSummary(call())).toBe(true);
    expect(expectsSummary(call({ transcript: null, has_recording: false }))).toBe(false);
  });

  it('waits for a summary only shortly after the call ends', () => {
    expect(summaryPending(call({ ended_at: new Date(NOW - 60_000).toISOString() }), NOW)).toBe(true);
    expect(summaryPending(call({ ended_at: new Date(NOW - SUMMARY_WAIT_MS - 1).toISOString() }), NOW)).toBe(false);
    expect(summaryPending(call({ ended_at: new Date(NOW).toISOString(), summary: 'Done' }), NOW)).toBe(false);
    expect(summaryPending(call({ ended_at: null }), NOW)).toBe(false);
  });
});

describe('TranscriptPanel summary', () => {
  afterEach(() => jest.useRealTimers());

  it('shows the summary of a recorded call', async () => {
    render(<TranscriptPanel load={() => answer([call({ summary: 'Agreed to a walkthrough on Thursday.' })])}
      loadRecording={jest.fn()} />);
    expect(await screen.findByTestId('call-summary')).toHaveTextContent('Agreed to a walkthrough on Thursday.');
  });

  it('says so when an older recorded call has no summary', async () => {
    render(<TranscriptPanel load={() => answer([call()])} loadRecording={jest.fn()} />);
    expect(await screen.findByTestId('call-summary')).toHaveTextContent('No summary is available for this call.');
  });

  it('shows no summary box for a call that was never answered', async () => {
    render(<TranscriptPanel load={() => answer([call({ transcript: null, has_recording: false, summary: null }),
      call({ attempt_number: 2, summary: 'Second try answered.' })])} loadRecording={jest.fn()} />);
    expect(await screen.findAllByTestId('call-summary')).toHaveLength(1);
  });

  it('shows no summary on a Receptionist call (no recording loader), and does not wait for one', async () => {
    jest.useFakeTimers({ now: NOW });
    const load = jest.fn(() => answer([call({ has_recording: false, summary: 'Booked a demo.',
      ended_at: new Date(NOW - 30_000).toISOString() })]));
    render(<TranscriptPanel load={load} />);
    expect(await screen.findByLabelText('Conversation')).toBeInTheDocument();
    expect(screen.queryByTestId('call-summary')).not.toBeInTheDocument();
    expect(screen.queryByText('Booked a demo.')).not.toBeInTheDocument();
    await act(async () => { jest.advanceTimersByTime(SUMMARY_POLL_MS * 2); });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reloads quietly until a just-ended call gets its summary', async () => {
    jest.useFakeTimers({ now: NOW });
    const justEnded = call({ ended_at: new Date(NOW - 30_000).toISOString() });
    const load = jest.fn()
      .mockReturnValueOnce(answer([justEnded]))
      .mockReturnValueOnce(answer([justEnded]))
      .mockReturnValue(answer([{ ...justEnded, summary: 'Asked about pricing.' }]));
    render(<TranscriptPanel load={load} loadRecording={jest.fn()} />);
    expect(await screen.findByTestId('call-summary')).toHaveTextContent('Preparing the summary');

    await act(async () => { jest.advanceTimersByTime(SUMMARY_POLL_MS); });
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('call-summary')).toHaveTextContent('Preparing the summary');
    expect(screen.queryByText('Loading the recording and transcript…')).not.toBeInTheDocument();

    await act(async () => { jest.advanceTimersByTime(SUMMARY_POLL_MS); });
    expect(screen.getByTestId('call-summary')).toHaveTextContent('Asked about pricing.');

    await act(async () => { jest.advanceTimersByTime(SUMMARY_POLL_MS * 3); });
    expect(load).toHaveBeenCalledTimes(3);
  });
});
