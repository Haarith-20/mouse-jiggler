import { useState } from 'react';
import type { JigglerConfig } from '../types/jiggler';
import { buildNativeHelperScript, type OsPlatform } from '../utils/nativeScripts';

interface NativeHelperModalProps {
  config: JigglerConfig;
}

export function NativeHelperModal({ config }: NativeHelperModalProps) {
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
        <h2 id="sandbox-note-heading">Browser Scope &amp; Optional OS Helper</h2>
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
        Browser security sandboxes prevent any website from moving your physical OS mouse cursor
        outside the browser. This app keeps your device awake using native{' '}
        <strong>Screen Wake Lock</strong>, <strong>Silent Media</strong>, and{' '}
        <strong>Picture-in-Picture</strong> while simulating in-tab mouse/keyboard activity. If a
        strict corporate policy forces sleep or a desktop app requires physical cursor movement, use
        the free generated local script below.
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
