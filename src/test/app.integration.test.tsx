import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

function installMockBrowserApis() {
  const releaseListeners: Array<() => void> = [];
  let released = false;

  const releaseMock = vi.fn(async () => {
    released = true;
    releaseListeners.forEach((fn) => fn());
  });

  const wakeRequestMock = vi.fn(async () => {
    released = false;
    return {
      get released() {
        return released;
      },
      type: 'screen',
      addEventListener: (_evt: string, cb: () => void) => {
        releaseListeners.push(cb);
      },
      removeEventListener: vi.fn(),
      release: releaseMock,
      onrelease: null,
    };
  });

  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request: wakeRequestMock },
  });

  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: vi.fn((_name: string, cb: () => Promise<void>) => cb()),
    },
  });

  return { wakeRequestMock, releaseMock };
}

describe('Mouse Jiggler Integration & Flow Tests', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'wakeLock');
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('Use Case 1 & 2: User configures Mouse + 10s + 1h, turns on, pulses fire on schedule, then turns off', async () => {
    const { wakeRequestMock, releaseMock } = installMockBrowserApis();

    render(<App />);

    expect(screen.getByRole('status')).toHaveTextContent('Standby');

    // Select Mouse mode
    fireEvent.click(screen.getByRole('button', { name: 'Mouse' }));
    // Select 10s interval
    fireEvent.click(screen.getByRole('button', { name: '10s' }));
    // Disable jitter for deterministic pulse timing
    fireEvent.click(screen.getByLabelText(/Natural random jitter/i));
    // Select 1h limit
    fireEvent.click(screen.getByRole('button', { name: '1h' }));

    const mouseMoveListener = vi.fn();
    screen.getByTestId('jiggle-stage').addEventListener('mousemove', mouseMoveListener);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Turn On' }));
    });

    expect(screen.getByRole('status')).toHaveTextContent('Active & Awake');
    expect(wakeRequestMock).toHaveBeenCalledWith('screen');
    expect(screen.getByTestId('pulse-count')).toHaveTextContent('1');
    expect(mouseMoveListener).toHaveBeenCalledTimes(1);

    // Advance 10.5 seconds -> second scheduled pulse fires
    await act(async () => {
      vi.advanceTimersByTime(10_500);
    });
    expect(screen.getByTestId('pulse-count')).toHaveTextContent('2');
    expect(mouseMoveListener).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('elapsed-time')).toHaveTextContent('00:10');

    // Turn off manually
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Turn Off' }));
    });

    expect(releaseMock).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Standby');
  });

  it('Use Case 3: Auto-stops and completes cleanly when session time limit expires', async () => {
    const { releaseMock } = installMockBrowserApis();
    render(<App />);

    // Set custom 1 minute time limit and 30s interval without jitter
    fireEvent.change(screen.getByLabelText('Custom duration hours'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Custom duration minutes'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set Limit' }));
    fireEvent.click(screen.getByRole('button', { name: '30s' }));
    fireEvent.click(screen.getByLabelText(/Natural random jitter/i));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Turn On' }));
    });

    expect(screen.getByRole('status')).toHaveTextContent('Active & Awake');

    await act(async () => {
      vi.advanceTimersByTime(61_000);
    });

    expect(screen.getByRole('status')).toHaveTextContent('Timer Completed');
    expect(screen.getByTestId('remaining-time')).toHaveTextContent('00:00');
    expect(releaseMock).toHaveBeenCalled();
  });

  it('Use Case 4: Keyboard and Both modes dispatch selected safe keys', async () => {
    installMockBrowserApis();
    render(<App />);

    const keyEvents: string[] = [];
    document.body.addEventListener('keydown', (e) => keyEvents.push(e.key));

    fireEvent.click(screen.getByRole('button', { name: 'Keyboard' }));
    fireEvent.change(screen.getByLabelText('Safe key'), { target: { value: 'ScrollLock' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Test Pulse' }));
    });

    expect(keyEvents).toContain('ScrollLock');
    expect(screen.getByTestId('jiggle-stage')).toHaveTextContent('Key [ScrollLock]');
  });

  it('Use Case 5: Persists configuration in localStorage and generates OS helper scripts', async () => {
    installMockBrowserApis();
    const { unmount } = render(<App />);
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole('button', { name: '15m' }));
    fireEvent.click(screen.getByRole('button', { name: '2h' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show OS-Level Script' }));

    expect(screen.getByText(/SetThreadExecutionState/)).toBeInTheDocument();
    expect(screen.getByText(/Start-Sleep -Seconds 900/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'macOS' }));
    expect(screen.getByText(/caffeinate -dimsu -t 7200/)).toBeInTheDocument();

    unmount();

    // Re-render verifies saved settings survive reload
    render(<App />);
    expect(screen.getByRole('button', { name: '15m' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '2h' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('Use Case 6: Supports custom interval input and live mode switching while active', async () => {
    installMockBrowserApis();
    render(<App />);

    // Set custom 15s interval and disable jitter
    fireEvent.change(screen.getByLabelText('Custom interval value'), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText('Custom interval unit'), { target: { value: 's' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set Interval' }));
    fireEvent.click(screen.getByLabelText(/Natural random jitter/i));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Turn On' }));
    });
    expect(screen.getByTestId('pulse-count')).toHaveTextContent('1');

    // Switch live from Both -> Keyboard while active
    fireEvent.click(screen.getByRole('button', { name: 'Keyboard' }));

    await act(async () => {
      vi.advanceTimersByTime(15_500);
    });

    expect(screen.getByTestId('pulse-count')).toHaveTextContent('2');
    expect(screen.getByTestId('jiggle-stage')).toHaveTextContent('Key [F15]');
  });

  it('Use Case 7: Connects to local Cross-OS Bridge and delegates start/stop for physical OS cursor control', async () => {
    installMockBrowserApis();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/health')) {
        return new Response(
          JSON.stringify({
            ok: true,
            driverName: 'Windows Win32 (SendInput + ExecutionState)',
            platform: 'win32',
            driverReady: true,
            driverError: null,
            status: 'idle',
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          status: 'running',
          stats: {
            pulseCount: 1,
            lastPulse: { osMethod: 'win32-SendInput + win32-SendInput-Key' },
          },
          lastError: null,
          driver: {
            driverName: 'Windows Win32 (SendInput + ExecutionState)',
            platform: 'win32',
            driverReady: true,
            driverError: null,
          },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText('OS Agent Connected')).toBeInTheDocument();
    expect(screen.getByText(/Physical OS cursor mode is active/i)).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Turn On' }));
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/start'),
      expect.objectContaining({ method: 'POST' }),
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Turn Off' }));
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/stop'),
      expect.objectContaining({ method: 'POST' }),
    );

    vi.unstubAllGlobals();
  });

  it('Use Case 8: Switches between Random Axis Walk and Micro Jiggle patterns', async () => {
    installMockBrowserApis();
    render(<App />);
    await act(async () => {
      await Promise.resolve();
    });

    const randomBtn = screen.getByRole('button', { name: 'Random Axis Walk' });
    const microBtn = screen.getByRole('button', { name: 'Micro Jiggle' });
    expect(randomBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(microBtn);
    expect(microBtn).toHaveAttribute('aria-pressed', 'true');
    expect(randomBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('Use Case 9: Shows actionable alert when clicking Reconnect OS Agent while bridge is unreachable', async () => {
    installMockBrowserApis();
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('Failed to fetch');
    }));

    render(<App />);
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect OS Agent' }));
      await Promise.resolve();
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/127\.0\.0\.1:47891/i);
    vi.unstubAllGlobals();
  });
});
