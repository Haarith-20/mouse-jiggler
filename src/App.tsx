import { useState } from 'react';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { NativeHelperModal } from './components/NativeHelperModal';
import { useMouseJiggler } from './hooks/useMouseJiggler';
import type { InputMode, MovementPattern, SafeKeyOption } from './types/jiggler';
import {
  DURATION_PRESETS_MS,
  INTERVAL_PRESETS_MS,
  formatClock,
  formatIntervalLabel,
} from './utils/timeFormat';

const INPUT_MODES: ReadonlyArray<{ value: InputMode; label: string }> = [
  { value: 'mouse', label: 'Mouse' },
  { value: 'keyboard', label: 'Keyboard' },
  { value: 'both', label: 'Both' },
];

const MOVEMENT_PATTERNS: ReadonlyArray<{ value: MovementPattern; label: string }> = [
  { value: 'random', label: 'Random Axis Walk' },
  { value: 'micro', label: 'Micro Jiggle' },
];

const SAFE_KEYS: ReadonlyArray<SafeKeyOption> = ['F15', 'Shift', 'ScrollLock'];

export function App() {
  const {
    config,
    stats,
    diagnostics,
    osBridge,
    osBridgeChecking,
    stageRef,
    scrollSentinelRef,
    toggle,
    updateConfig,
    triggerManualPulse,
    togglePip,
    refreshOsBridge,
  } = useMouseJiggler();

  const [customIntervalNum, setCustomIntervalNum] = useState('5');
  const [customIntervalUnit, setCustomIntervalUnit] = useState<'s' | 'm'>('m');
  const [customDurationHours, setCustomDurationHours] = useState('2');
  const [customDurationMins, setCustomDurationMins] = useState('0');

  const isRunning = stats.status === 'running';
  const isCompleted = stats.status === 'completed';

  const applyCustomInterval = () => {
    const raw = Number(customIntervalNum);
    if (!Number.isFinite(raw) || raw <= 0) return;
    const ms = customIntervalUnit === 'm' ? Math.round(raw * 60_000) : Math.round(raw * 1000);
    updateConfig({ intervalMs: Math.max(1000, ms) });
  };

  const applyCustomDuration = () => {
    const h = Math.max(0, Number(customDurationHours) || 0);
    const m = Math.max(0, Number(customDurationMins) || 0);
    const totalMs = Math.round((h * 60 + m) * 60_000);
    updateConfig({ durationLimitMs: totalMs > 0 ? totalMs : null });
  };

  const cursorX = stats.lastPulse ? Math.max(-16, Math.min(16, stats.lastPulse.dx)) : 0;
  const cursorY = stats.lastPulse ? Math.max(-16, Math.min(16, stats.lastPulse.dy)) : 0;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            MJ
          </div>
          <div>
            <h1>Mouse Jiggler</h1>
            <p className="subtitle">Keep laptop, PC &amp; mobile awake • 100% free browser tool</p>
          </div>
        </div>

        <div className="status-group">
          <span
            className={`status-badge ${
              isRunning ? 'badge-active' : isCompleted ? 'badge-done' : 'badge-idle'
            }`}
            role="status"
            aria-live="polite"
          >
            {isRunning ? 'Active & Awake' : isCompleted ? 'Timer Completed' : 'Standby'}
          </span>
        </div>
      </header>

      <main className="grid-layout">
        {/* Master Control & Live Telemetry */}
        <section className="card hero-card" aria-labelledby="control-heading">
          <div className="hero-top">
            <div>
              <h2 id="control-heading">Power &amp; Activity Monitor</h2>
              <p className="muted-note">
                Mode: <strong>{config.inputMode}</strong> • Every{' '}
                <strong>{formatIntervalLabel(config.intervalMs)}</strong>
                {config.jitterEnabled ? ' (±15% jitter)' : ''} • Limit:{' '}
                <strong>
                  {config.durationLimitMs ? formatClock(config.durationLimitMs) : 'Unlimited'}
                </strong>
              </p>
            </div>

            <div className="hero-actions">
              <button
                type="button"
                className={isRunning ? 'btn-power btn-stop' : 'btn-power btn-start'}
                onClick={toggle}
                aria-pressed={isRunning}
              >
                {isRunning ? 'Turn Off' : 'Turn On'}
              </button>

              {diagnostics.pipSupported && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void togglePip()}
                  title="Keep Wake Lock alive while switching tabs"
                >
                  {diagnostics.pipActive ? 'Close Mini-Window' : 'Pop Out (PiP)'}
                </button>
              )}

              <button type="button" className="btn-secondary" onClick={triggerManualPulse}>
                Test Pulse
              </button>
            </div>
          </div>

          <div className="telemetry-grid">
            <div className="metric-box">
              <span className="metric-label">Awake Elapsed</span>
              <span className="metric-value" data-testid="elapsed-time">
                {formatClock(stats.elapsedMs)}
              </span>
            </div>
            <div className="metric-box">
              <span className="metric-label">Time Remaining</span>
              <span className="metric-value" data-testid="remaining-time">
                {config.durationLimitMs === null
                  ? '∞'
                  : formatClock(stats.remainingMs ?? config.durationLimitMs)}
              </span>
            </div>
            <div className="metric-box">
              <span className="metric-label">Next Pulse</span>
              <span className="metric-value" data-testid="next-pulse">
                {stats.nextPulseInMs !== null ? formatClock(stats.nextPulseInMs) : '--:--'}
              </span>
            </div>
            <div className="metric-box">
              <span className="metric-label">Total Pulses</span>
              <span className="metric-value" data-testid="pulse-count">
                {stats.pulseCount}
              </span>
            </div>
          </div>

          {/* Interactive Micro-Jiggle Stage */}
          <div
            ref={stageRef}
            className={`jiggle-stage ${isRunning ? 'stage-running' : ''}`}
            data-testid="jiggle-stage"
          >
            <div className="stage-track">
              <div
                className="virtual-cursor"
                style={{ transform: `translate(${cursorX}px, ${cursorY}px)` }}
                aria-hidden="true"
              />
            </div>
            <div className="stage-meta">
              {stats.lastPulse ? (
                <span>
                  Last pulse #{stats.lastPulse.id}:{' '}
                  {stats.lastPulse.kind !== 'keyboard'
                    ? `Mouse (${stats.lastPulse.dx > 0 ? '+' : ''}${stats.lastPulse.dx}px, ${stats.lastPulse.dy > 0 ? '+' : ''}${stats.lastPulse.dy}px)`
                    : ''}
                  {stats.lastPulse.kind === 'both' ? ' + ' : ''}
                  {stats.lastPulse.key ? `Key [${stats.lastPulse.key}]` : ''}
                </span>
              ) : (
                <span>Press Turn On to acquire Wake Lock and start scheduled pulses.</span>
              )}
            </div>
            {/* Invisible 1px scroll sentinel for browser scroll activity without page shift */}
            <div
              ref={scrollSentinelRef}
              aria-hidden="true"
              style={{
                width: '1px',
                height: '1px',
                overflow: 'hidden',
                opacity: 0,
                pointerEvents: 'none',
              }}
            >
              <div style={{ height: '3px' }} />
            </div>
          </div>
        </section>

        {/* Configuration Controls */}
        <section className="card" aria-labelledby="options-heading">
          <h2 id="options-heading">Input &amp; Schedule Options</h2>

          <div className="control-group">
            <span className="field-label">Input Type</span>
            <div className="segmented" role="group" aria-label="Input mode">
              {INPUT_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className={config.inputMode === m.value ? 'seg-btn active' : 'seg-btn'}
                  aria-pressed={config.inputMode === m.value}
                  onClick={() => updateConfig({ inputMode: m.value })}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {config.inputMode !== 'keyboard' && (
            <div className="control-group">
              <span className="field-label">Cursor Movement Pattern</span>
              <div className="segmented" role="group" aria-label="Cursor movement pattern">
                {MOVEMENT_PATTERNS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    className={config.movementPattern === p.value ? 'seg-btn active' : 'seg-btn'}
                    aria-pressed={config.movementPattern === p.value}
                    onClick={() => updateConfig({ movementPattern: p.value })}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {config.inputMode !== 'mouse' && (
            <div className="control-group">
              <label className="field">
                <span className="field-label">Safe Key (Non-typing)</span>
                <select
                  aria-label="Safe key"
                  value={config.safeKey}
                  onChange={(e) => updateConfig({ safeKey: e.target.value as SafeKeyOption })}
                >
                  {SAFE_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="control-group">
            <span className="field-label">
              Frequency / Interval ({formatIntervalLabel(config.intervalMs)})
            </span>
            <div className="preset-grid" role="group" aria-label="Interval presets">
              {INTERVAL_PRESETS_MS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={config.intervalMs === preset.ms ? 'chip active' : 'chip'}
                  aria-pressed={config.intervalMs === preset.ms}
                  onClick={() => updateConfig({ intervalMs: preset.ms })}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="inline-custom">
              <input
                type="number"
                min={1}
                aria-label="Custom interval value"
                value={customIntervalNum}
                onChange={(e) => setCustomIntervalNum(e.target.value)}
              />
              <select
                aria-label="Custom interval unit"
                value={customIntervalUnit}
                onChange={(e) => setCustomIntervalUnit(e.target.value as 's' | 'm')}
              >
                <option value="s">Seconds</option>
                <option value="m">Minutes</option>
              </select>
              <button type="button" className="btn-secondary" onClick={applyCustomInterval}>
                Set Interval
              </button>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={config.jitterEnabled}
                onChange={(e) => updateConfig({ jitterEnabled: e.target.checked })}
              />
              <span>Natural random jitter (±15%)</span>
            </label>
          </div>

          <div className="control-group">
            <span className="field-label">
              Session Time Limit (
              {config.durationLimitMs === null ? 'Unlimited' : formatClock(config.durationLimitMs)})
            </span>
            <div className="preset-grid" role="group" aria-label="Duration limit presets">
              {DURATION_PRESETS_MS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={config.durationLimitMs === preset.ms ? 'chip active' : 'chip'}
                  aria-pressed={config.durationLimitMs === preset.ms}
                  onClick={() => updateConfig({ durationLimitMs: preset.ms })}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="inline-custom">
              <input
                type="number"
                min={0}
                aria-label="Custom duration hours"
                value={customDurationHours}
                onChange={(e) => setCustomDurationHours(e.target.value)}
              />
              <span className="unit-tag">hr</span>
              <input
                type="number"
                min={0}
                max={59}
                aria-label="Custom duration minutes"
                value={customDurationMins}
                onChange={(e) => setCustomDurationMins(e.target.value)}
              />
              <span className="unit-tag">min</span>
              <button type="button" className="btn-secondary" onClick={applyCustomDuration}>
                Set Limit
              </button>
            </div>
          </div>
        </section>

        <DiagnosticsPanel
          diagnostics={diagnostics}
          osBridge={osBridge}
          osBridgeChecking={osBridgeChecking}
          strategy={config.keepAwakeStrategy}
          antiFreezeEnabled={config.antiFreezeLockEnabled}
          onStrategyChange={(keepAwakeStrategy) => updateConfig({ keepAwakeStrategy })}
          onAntiFreezeChange={(antiFreezeLockEnabled) =>
            updateConfig({ antiFreezeLockEnabled })
          }
          onCheckOsBridge={() => void refreshOsBridge(true)}
        />

        <NativeHelperModal config={config} osBridge={osBridge} />
      </main>
    </div>
  );
}

export default App;
