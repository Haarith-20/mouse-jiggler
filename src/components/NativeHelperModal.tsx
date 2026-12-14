import { useState } from 'react';
import type { JigglerConfig, OsBridgeState } from '../types/jiggler';
import { buildNativeHelperScript, type OsPlatform } from '../utils/nativeScripts';

interface NativeHelperModalProps {
  config: JigglerConfig;
  osBridge: OsBridgeState;
}

export function NativeHelperModal({ config, osBridge }: NativeHelperModalProps) {
  const [expanded, setExpanded] = useState(false);
  const [platform, setPlatform] = useState<OsPlatform>('windows');
  const [copied, setCopied] = useState(false);

  const script = buildNativeHelperScript(
    platform,
    config.inputMode,
    config.intervalMs,
    config.durationLimitMs,
    config.safeKey,
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const ext = platform === 'windows' ? 'ps1' : 'sh';
    const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mouse-jiggler-helper.${ext}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="card" aria-labelledby="sandbox-note-heading">
      <div className="card-header">
        <h2 id="sandbox-note-heading">Cross-OS Cursor Control &amp; Local Bridge</h2>
        <button
          type="button"
          className="btn-secondary"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? 'Hide OS Script' : 'Show OS-Level Script'}
        </button>
      </div>

      <p className="muted-note">
        {osBridge.connected ? (
          <>
            <strong>Physical OS cursor mode is active</strong> via{' '}
            <code>{osBridge.driverName}</code>. Turning On moves your actual system cursor and
            dispatches OS keys across Windows, macOS, and Linux.
          </>
        ) : (
          <>
            To move the <strong>physical OS mouse cursor</strong> across Windows, macOS, and Linux
            from this UI, run <code>npm run agent</code> (or <code>npm run desktop</code>) from the
            repo and click <strong>Reconnect OS Agent</strong>. Without the local agent, this site
            keeps your device awake using <strong>Screen Wake Lock</strong>,{' '}
            <strong>Silent Media</strong>, and <strong>Picture-in-Picture</strong>.
          </>
        )}
      </p>

      {expanded && (
        <div className="helper-box">
          <div className="helper-toolbar">
            <div className="segmented" role="group" aria-label="Operating system">
              {(['windows', 'macos', 'linux'] as const).map((os) => (
                <button
                  key={os}
                  type="button"
                  className={platform === os ? 'seg-btn active' : 'seg-btn'}
                  onClick={() => setPlatform(os)}
                >
                  {os === 'windows' ? 'Windows (PowerShell)' : os === 'macos' ? 'macOS' : 'Linux'}
                </button>
              ))}
            </div>

            <div className="helper-actions">
              <button type="button" className="btn-secondary" onClick={handleCopy}>
                {copied ? 'Copied!' : 'Copy Script'}
              </button>
              <button type="button" className="btn-secondary" onClick={handleDownload}>
                Download
              </button>
            </div>
          </div>

          <pre className="code-block">
            <code>{script}</code>
          </pre>
        </div>
      )}
    </section>
  );
}
