import { useCallback, useEffect, useRef, useState } from 'react';
import { InputSimulator } from '../engine/inputSimulator';
import { MediaFallbackManager } from '../engine/mediaFallback';
import { PipController } from '../engine/pipController';
import { WakeLockManager } from '../engine/wakeLockManager';
import { WorkerTimer } from '../engine/workerTimer';
import type { EngineDiagnostics, JigglerConfig, JigglerStats } from '../types/jiggler';
import { computeNextDelayMs, formatClock } from '../utils/timeFormat';

const STORAGE_KEY = 'mouse-jiggler-config-v1';

export const DEFAULT_CONFIG: JigglerConfig = {
  inputMode: 'both',
  intervalMs: 300_000, // 5 minutes default
  durationLimitMs: null, // Unlimited default
  jitterEnabled: true,
  safeKey: 'F15',
  keepAwakeStrategy: 'hybrid',
  antiFreezeLockEnabled: true,
};

function loadSavedConfig(): JigglerConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<JigglerConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      intervalMs:
        typeof parsed.intervalMs === 'number' && parsed.intervalMs >= 1000
          ? parsed.intervalMs
          : DEFAULT_CONFIG.intervalMs,
      durationLimitMs:
        parsed.durationLimitMs === null ||
        (typeof parsed.durationLimitMs === 'number' && parsed.durationLimitMs >= 1000)
          ? parsed.durationLimitMs
          : DEFAULT_CONFIG.durationLimitMs,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function useMouseJiggler(initialOverride?: Partial<JigglerConfig>) {
  const [config, setConfig] = useState<JigglerConfig>(() => ({
    ...loadSavedConfig(),
    ...initialOverride,
  }));

  const [stats, setStats] = useState<JigglerStats>({
    status: 'idle',
    startedAt: null,
    elapsedMs: 0,
    remainingMs: null,
    nextPulseInMs: null,
    pulseCount: 0,
    lastPulse: null,
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const scrollSentinelRef = useRef<HTMLDivElement | null>(null);

  const wakeManagerRef = useRef<WakeLockManager | null>(null);
  const mediaManagerRef = useRef<MediaFallbackManager | null>(null);
  const pipControllerRef = useRef<PipController | null>(null);
  const workerTimerRef = useRef<WorkerTimer | null>(null);
  const simulatorRef = useRef<InputSimulator | null>(null);

  if (!wakeManagerRef.current) wakeManagerRef.current = new WakeLockManager();
  if (!mediaManagerRef.current) mediaManagerRef.current = new MediaFallbackManager();
  if (!workerTimerRef.current) workerTimerRef.current = new WorkerTimer();
  if (!simulatorRef.current) simulatorRef.current = new InputSimulator();

  const [diagnostics, setDiagnostics] = useState<EngineDiagnostics>(() => ({
    ...wakeManagerRef.current!.getSnapshot(),
    ...mediaManagerRef.current!.getSnapshot(),
    workerTimerActive: false,
    pipSupported: false,
    pipActive: false,
    documentPipSupported: false,
  }));

  const configRef = useRef(config);
  configRef.current = config;

  const runningRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const nextPulseAtRef = useRef<number | null>(null);

  const stopRef = useRef<(completed?: boolean) => Promise<void>>(async () => {});

  if (!pipControllerRef.current) {
    pipControllerRef.current = new PipController(
      (pipState) => {
        setDiagnostics((prev) => ({
          ...prev,
          pipSupported: pipState.pipSupported,
          pipActive: pipState.pipActive,
          documentPipSupported: pipState.documentPipSupported,
        }));
      },
      () => {
        void stopRef.current(false);
      },
    );
  }

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota or private mode failures.
    }
  }, [config]);

  useEffect(() => {
    const wakeMgr = wakeManagerRef.current!;
    const mediaMgr = mediaManagerRef.current!;
    const pipCtrl = pipControllerRef.current!;

    const unsubWake = wakeMgr.subscribe((wakeSnap) => {
      setDiagnostics((prev) => ({
        ...prev,
        ...wakeSnap,
      }));
    });

    const unsubMedia = mediaMgr.subscribe((mediaSnap) => {
      setDiagnostics((prev) => ({
        ...prev,
        ...mediaSnap,
      }));
    });

    const initialPip = pipCtrl.getState();
    setDiagnostics((prev) => ({
      ...prev,
      pipSupported: initialPip.pipSupported,
      pipActive: initialPip.pipActive,
      documentPipSupported: initialPip.documentPipSupported,
    }));

    return () => {
      unsubWake();
      unsubMedia();
      workerTimerRef.current?.stop();
      void wakeMgr.stop();
      mediaMgr.stop();
      void pipCtrl.close();
    };
  }, []);

  const stop = useCallback(async (completed = false) => {
    runningRef.current = false;
    startedAtRef.current = null;
    nextPulseAtRef.current = null;

    workerTimerRef.current?.stop();
    await wakeManagerRef.current?.stop();
    mediaManagerRef.current?.stop();
    await pipControllerRef.current?.close();

    if (typeof document !== 'undefined') {
      document.title = 'Mouse Jiggler — Keep Device Awake';
    }

    setDiagnostics((prev) => ({
      ...prev,
      workerTimerActive: false,
    }));

    setStats((prev) => ({
      ...prev,
      status: completed ? 'completed' : 'idle',
      startedAt: null,
      remainingMs: completed ? 0 : null,
      nextPulseInMs: null,
    }));
  }, []);

  stopRef.current = stop;

  const firePulse = useCallback((now: number) => {
    const cfg = configRef.current;
    const pulse = simulatorRef.current!.triggerPulse(
      cfg.inputMode,
      cfg.safeKey,
      stageRef.current,
      scrollSentinelRef.current,
    );
    const delay = computeNextDelayMs(cfg.intervalMs, cfg.jitterEnabled);
    nextPulseAtRef.current = now + delay;

    setStats((prev) => ({
      ...prev,
      pulseCount: prev.pulseCount + 1,
      lastPulse: pulse,
      nextPulseInMs: delay,
    }));
  }, []);

  const start = useCallback(async () => {
    if (runningRef.current) return;

    const cfg = configRef.current;
    const now = Date.now();
    runningRef.current = true;
    startedAtRef.current = now;
    simulatorRef.current!.reset();

    const firstDelay = computeNextDelayMs(cfg.intervalMs, cfg.jitterEnabled);
    nextPulseAtRef.current = now + firstDelay;

    setStats({
      status: 'running',
      startedAt: now,
      elapsedMs: 0,
      remainingMs: cfg.durationLimitMs,
      nextPulseInMs: firstDelay,
      pulseCount: 0,
      lastPulse: null,
    });

    const useWake =
      cfg.keepAwakeStrategy === 'auto' ||
      cfg.keepAwakeStrategy === 'wakelock' ||
      cfg.keepAwakeStrategy === 'hybrid';

    await wakeManagerRef.current!.start({
      useWakeLock: useWake,
      useAntiFreeze: cfg.antiFreezeLockEnabled,
    });

    const wakeSnap = wakeManagerRef.current!.getSnapshot();
    const shouldStartMedia =
      cfg.keepAwakeStrategy === 'media' ||
      cfg.keepAwakeStrategy === 'hybrid' ||
      (cfg.keepAwakeStrategy === 'auto' && !wakeSnap.wakeLockActive);

    if (shouldStartMedia) {
      await mediaManagerRef.current!.start();
    }

    // Immediate opening pulse confirms active simulation on start.
    firePulse(now);

    workerTimerRef.current!.start(500, (tickNow) => {
      if (!runningRef.current || startedAtRef.current === null) return;

      const latestCfg = configRef.current;
      const elapsed = Math.max(0, tickNow - startedAtRef.current);
      const remaining =
        latestCfg.durationLimitMs !== null
          ? Math.max(0, latestCfg.durationLimitMs - elapsed)
          : null;

      if (remaining !== null && remaining <= 0) {
        void stop(true);
        return;
      }

      if (nextPulseAtRef.current !== null && tickNow >= nextPulseAtRef.current) {
        firePulse(tickNow);
      }

      const nextIn =
        nextPulseAtRef.current !== null ? Math.max(0, nextPulseAtRef.current - tickNow) : null;

      setStats((prev) => ({
        ...prev,
        elapsedMs: elapsed,
        remainingMs: remaining,
        nextPulseInMs: nextIn,
      }));

      const titleTimer = remaining !== null ? `${formatClock(remaining)} left` : formatClock(elapsed);
      if (typeof document !== 'undefined') {
        document.title = `● ${titleTimer} — Mouse Jiggler`;
      }
      pipControllerRef.current?.updateStatus(
        `Awake: ${formatClock(elapsed)}${remaining !== null ? ` • Left: ${formatClock(remaining)}` : ''}`,
      );
    });

    setDiagnostics((prev) => ({
      ...prev,
      workerTimerActive: workerTimerRef.current!.isUsingWorker(),
    }));
  }, [firePulse, stop]);

  const toggle = useCallback(() => {
    if (runningRef.current) {
      void stop(false);
    } else {
      void start();
    }
  }, [start, stop]);

  const updateConfig = useCallback((patch: Partial<JigglerConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      configRef.current = next;

      if (runningRef.current && startedAtRef.current !== null) {
        const now = Date.now();
        if (patch.intervalMs !== undefined || patch.jitterEnabled !== undefined) {
          const delay = computeNextDelayMs(next.intervalMs, next.jitterEnabled);
          nextPulseAtRef.current = now + delay;
        }
        if (patch.durationLimitMs !== undefined) {
          const elapsed = now - startedAtRef.current;
          const remaining =
            next.durationLimitMs !== null ? Math.max(0, next.durationLimitMs - elapsed) : null;
          setStats((s) => ({ ...s, remainingMs: remaining }));
        }
        if (
          patch.keepAwakeStrategy !== undefined ||
          patch.antiFreezeLockEnabled !== undefined
        ) {
          const useWake =
            next.keepAwakeStrategy === 'auto' ||
            next.keepAwakeStrategy === 'wakelock' ||
            next.keepAwakeStrategy === 'hybrid';
          void wakeManagerRef.current!.updateOptions({
            useWakeLock: useWake,
            useAntiFreeze: next.antiFreezeLockEnabled,
          });
          const useMedia =
            next.keepAwakeStrategy === 'media' ||
            next.keepAwakeStrategy === 'hybrid' ||
            (next.keepAwakeStrategy === 'auto' && !wakeManagerRef.current!.getSnapshot().wakeLockActive);
          if (useMedia) {
            void mediaManagerRef.current!.start();
          } else {
            mediaManagerRef.current!.stop();
          }
        }
      }
      return next;
    });
  }, []);

  const triggerManualPulse = useCallback(() => {
    firePulse(Date.now());
  }, [firePulse]);

  const togglePip = useCallback(async () => {
    const pipCtrl = pipControllerRef.current!;
    if (pipCtrl.getState().pipActive) {
      await pipCtrl.close();
      return;
    }
    const videoEl = mediaManagerRef.current!.getVideoElement();
    await pipCtrl.open(
      videoEl,
      runningRef.current ? `Awake: ${formatClock(stats.elapsedMs)}` : 'Standby — Ready',
    );
  }, [stats.elapsedMs]);

  return {
    config,
    stats,
    diagnostics,
    stageRef,
    scrollSentinelRef,
    start,
    stop,
    toggle,
    updateConfig,
    triggerManualPulse,
    togglePip,
  };
}
