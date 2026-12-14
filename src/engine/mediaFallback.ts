export interface MediaFallbackSnapshot {
  mediaFallbackActive: boolean;
  mediaVideoActive: boolean;
  mediaAudioActive: boolean;
}

type MediaListener = (snapshot: MediaFallbackSnapshot) => void;

/**
 * Low-overhead silent media keep-alive fallback (tiny 1 FPS video + silent AudioBuffer loop).
 * Keeps OS/mobile devices awake when Screen Wake Lock API is unsupported or released.
 */
export class MediaFallbackManager {
  private videoEl: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private audioSource: AudioBufferSourceNode | null = null;
  private videoActive = false;
  private audioActive = false;
  private listeners = new Set<MediaListener>();

  public subscribe(listener: MediaListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): MediaFallbackSnapshot {
    return {
      mediaFallbackActive: this.videoActive || this.audioActive,
      mediaVideoActive: this.videoActive,
      mediaAudioActive: this.audioActive,
    };
  }

  public getVideoElement(): HTMLVideoElement | null {
    return this.videoEl;
  }

  public async start(): Promise<void> {
    await Promise.allSettled([this.startSilentVideo(), this.startSilentAudio()]);
    this.emit();
  }

  public stop(): void {
    this.stopSilentVideo();
    this.stopSilentAudio();
    this.emit();
  }

  private async startSilentVideo(): Promise<void> {
    if (this.videoActive || typeof document === 'undefined') return;

    try {
      const canvas = document.createElement('canvas');
      const captureFn = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream })
        .captureStream;
      if (typeof captureFn !== 'function') {
        return;
      }

      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0b0f17';
        ctx.fillRect(0, 0, 16, 16);
      }

      const stream = captureFn.call(canvas, 1);
      const video = document.createElement('video');
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-hidden', 'true');
      video.style.position = 'fixed';
      video.style.width = '1px';
      video.style.height = '1px';
      video.style.opacity = '0.001';
      video.style.pointerEvents = 'none';
      video.style.bottom = '0';
      video.style.right = '0';
      video.srcObject = stream;

      document.body.appendChild(video);
      await video.play();

      this.stream = stream;
      this.videoEl = video;
      this.videoActive = true;
    } catch {
      this.stopSilentVideo();
    }
  }

  private stopSilentVideo(): void {
    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.srcObject = null;
        this.videoEl.remove();
      } catch {
        // Ignore cleanup errors.
      }
      this.videoEl = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    this.videoActive = false;
  }

  private async startSilentAudio(): Promise<void> {
    if (this.audioActive || typeof window === 'undefined') return;

    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      // 1-second zeroed buffer produces zero audible sound and negligible CPU load.
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      source.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.audioCtx = ctx;
      this.audioSource = source;
      this.audioActive = true;
    } catch {
      this.stopSilentAudio();
    }
  }

  private stopSilentAudio(): void {
    if (this.audioSource) {
      try {
        this.audioSource.stop();
        this.audioSource.disconnect();
      } catch {
        // Ignore stop errors if already stopped.
      }
      this.audioSource = null;
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // Ignore close errors.
      }
      this.audioCtx = null;
    }
    this.audioActive = false;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((listener) => listener(snap));
  }
}
