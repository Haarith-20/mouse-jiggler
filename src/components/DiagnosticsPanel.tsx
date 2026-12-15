import type { EngineDiagnostics, KeepAwakeStrategy, OsBridgeState } from '../types/jiggler';

interface DiagnosticsPanelProps {
  diagnostics: EngineDiagnostics;
  osBridge: OsBridgeState;
  osBridgeChecking?: boolean;
  strategy: KeepAwakeStrategy;
  antiFreezeEnabled: boolean;
  onStrategyChange: (strategy: KeepAwakeStrategy) => void;
  onAntiFreezeChange: (enabled: boolean) => void;
  onCheckOsBridge: () => void;
}

const STRATEGIES: ReadonlyArray<{ value: KeepAwakeStrategy; label: string; hint: string }> = [
  { value: 'hybrid', label: 'Hybrid (Recommended)', hint: 'Wake Lock + Silent Media' },
  { value: 'auto', label: 'Auto Fallback', hint: 'Wake Lock, media if needed' },
  { value: 'wakelock', label: 'Wake Lock Only', hint: 'Native Screen Wake Lock' },
  { value: 'media', label: 'Media Fallback Only', hint: 'Silent video + audio loop' },
];

export function DiagnosticsPanel({
  diagnostics,
  osBridge,
  osBridgeChecking = false,
  strategy,
  antiFreezeEnabled,
  onStrategyChange,
  onAntiFreezeChange,
  onCheckOsBridge,
}: DiagnosticsPanelProps) {
  const badges: Array<{ label: string; active: boolean; detail: string }> = [
    {
      label: 'OS Cursor Agent',
      active: osBridge.connected && osBridge.driverReady,
      detail: osBridge.connected
        ? osBridge.driverReady
          ? osBridge.lastMethod || osBridge.driverName || 'Connected'
          : osBridge.driverError || 'Driver unavailable'
        : 'Offline (Browser-only mode)',
    },
    {
      label: 'Screen Wake Lock',
      active: diagnostics.wakeLockActive,
      detail: diagnostics.wakeLockSupported
        ? diagnostics.wakeLockActive
          ? 'Locked'
          : diagnostics.wakeLockError
            ? `Error: ${diagnostics.wakeLockError}`
            : 'Standby'
        : 'Unsupported (using fallback)',
    },
    {
      label: 'Silent Media',
      active: diagnostics.mediaFallbackActive,
      detail: diagnostics.mediaFallbackActive
        ? `${diagnostics.mediaVideoActive ? 'Video' : ''}${diagnostics.mediaVideoActive && diagnostics.mediaAudioActive ? ' + ' : ''}${diagnostics.mediaAudioActive ? 'Audio' : ''}`
        : 'Standby',
    },
    {
      label: 'Web Worker Timer',
      active: diagnostics.workerTimerActive,
      detail: diagnostics.workerTimerActive ? 'Unthrottled' : 'Main thread',
    },
    {
      label: 'Web Lock Guard',
      active: diagnostics.webLockActive,
      detail: diagnostics.webLockActive ? 'Anti-freeze on' : 'Off',
    },
    {
      label: 'Picture-in-Picture',
      active: diagnostics.pipActive,
      detail: diagnostics.pipSupported
        ? diagnostics.pipActive
          ? 'Floating'
          : diagnostics.documentPipSupported
            ? 'Doc PiP ready'
            : 'Video PiP ready'
        : 'Unavailable',
    },
  ];

  return (
    <section className="card" aria-labelledby="engine-heading">
      <div className="card-header">
        <h2 id="engine-heading">Keep-Awake Engine &amp; Diagnostics</h2>
        <button
          type="button"
          className="btn-secondary"
          disabled={osBridgeChecking}
          onClick={onCheckOsBridge}
        >
          {osBridgeChecking
            ? 'Checking...'
            : osBridge.connected
              ? 'OS Agent Connected'
              : 'Reconnect OS Agent'}
        </button>
      </div>

      {!osBridge.connected && osBridge.lastError && (
        <div className="bridge-alert" role="alert">
          {osBridge.lastError}
        </div>
      )}

      <div className="engine-controls">
        <label className="field">
          <span className="field-label">Keep-Awake Strategy</span>
          <select
            aria-label="Keep-Awake Strategy"
            value={strategy}
            onChange={(e) => onStrategyChange(e.target.value as KeepAwakeStrategy)}
          >
            {STRATEGIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label} — {item.hint}
              </option>
            ))}
          </select>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={antiFreezeEnabled}
            onChange={(e) => onAntiFreezeChange(e.target.checked)}
          />
          <span>Chromium Anti-Freeze Lock (`navigator.locks`)</span>
        </label>
      </div>

      <div className="diagnostics-grid" role="list" aria-label="Engine layer statuses">
        {badges.map((badge) => (
          <div
            key={badge.label}
            role="listitem"
            className={`diag-item ${badge.active ? 'diag-active' : ''}`}
          >
            <span className={`dot ${badge.active ? 'dot-on' : 'dot-off'}`} aria-hidden="true" />
            <div>
              <div className="diag-name">{badge.label}</div>
              <div className="diag-detail">{badge.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
