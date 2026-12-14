import type { InputMode, SafeKeyOption } from '../types/jiggler';

export type OsPlatform = 'windows' | 'macos' | 'linux';

/**
 * Generates an optional zero-cost local OS script matching the user's web settings
 * for scenarios requiring true physical OS cursor/keyboard injection outside the browser.
 */
export function buildNativeHelperScript(
  platform: OsPlatform,
  mode: InputMode,
  intervalMs: number,
  durationLimitMs: number | null,
  safeKey: SafeKeyOption,
): string {
  const intervalSec = Math.max(1, Math.round(intervalMs / 1000));
  const durationSec = durationLimitMs ? Math.max(1, Math.round(durationLimitMs / 1000)) : 0;

  if (platform === 'windows') {
    const doMouse = mode === 'mouse' || mode === 'both';
    const doKey = mode === 'keyboard' || mode === 'both';
    const sendKeyToken = safeKey === 'F15' ? '{F15}' : safeKey === 'ScrollLock' ? '{SCROLLLOCK}' : '+';
    return `# Mouse Jiggler — Windows PowerShell Helper (Zero install, 100% free)
# Mode: ${mode} | Interval: ${intervalSec}s | Limit: ${durationSec > 0 ? `${durationSec}s` : 'Unlimited'}
Add-Type -AssemblyName System.Windows.Forms
$sig = '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
$power = Add-Type -MemberDefinition $sig -Name 'WinPower' -Namespace 'Win32' -PassThru
$endAt = ${durationSec > 0 ? `(Get-Date).AddSeconds(${durationSec})` : '$null'}
$step = 1
try {
  while ($null -eq $endAt -or (Get-Date) -lt $endAt) {
    [void]$power::SetThreadExecutionState(0x80000003) # ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
    ${doMouse ? '$pos = [System.Windows.Forms.Cursor]::Position; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(($pos.X + $step), $pos.Y); Start-Sleep -Milliseconds 60; [System.Windows.Forms.Cursor]::Position = $pos; $step = -$step' : ''}
    ${doKey ? `[System.Windows.Forms.SendKeys]::SendWait('${sendKeyToken}')` : ''}
    Start-Sleep -Seconds ${intervalSec}
  }
} finally {
  [void]$power::SetThreadExecutionState(0x80000000)
}`;
  }

  if (platform === 'macos') {
    const durationFlag = durationSec > 0 ? `-t ${durationSec}` : '';
    return `# Mouse Jiggler — macOS Terminal Helper (Built-in caffeinate, 100% free)
# Prevents display & system sleep${durationSec > 0 ? ` for ${durationSec}s` : ' until Ctrl+C'}:
caffeinate -dimsu ${durationFlag}`.trim();
  }

  return `# Mouse Jiggler — Linux Helper (Python + xdotool, 100% free)
# Mode: ${mode} | Interval: ${intervalSec}s | Limit: ${durationSec > 0 ? `${durationSec}s` : 'Unlimited'}
python3 -c "
import time, subprocess
end = ${durationSec > 0 ? `time.time() + ${durationSec}` : 'None'}
while end is None or time.time() < end:
    ${mode !== 'keyboard' ? "subprocess.run(['xdotool', 'mousemove_relative', '--', '1', '0'], check=False); subprocess.run(['xdotool', 'mousemove_relative', '--', '-1', '0'], check=False)" : ''}
    ${mode !== 'mouse' ? `subprocess.run(['xdotool', 'key', '${safeKey === 'ScrollLock' ? 'Scroll_Lock' : safeKey}'], check=False)` : ''}
    time.sleep(${intervalSec})
"`;
}
