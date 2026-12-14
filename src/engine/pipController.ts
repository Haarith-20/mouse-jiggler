interface DocumentPictureInPictureApi {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
}

export interface PipState {
  pipSupported: boolean;
  documentPipSupported: boolean;
  pipActive: boolean;
}

/**
 * Manages floating Picture-in-Picture mini-window (Document PiP preferred, Video PiP fallback)
 * so the app stays visible and keeps Wake Lock alive while working in other tabs/apps.
 */
export class PipController {
  private pipWindow: Window | null = null;
  private pipVideoActive = false;
  private onStateChange: (state: PipState) => void;
  private onStopRequested?: () => void;

  constructor(onStateChange: (state: PipState) => void, onStopRequested?: () => void) {
    this.onStateChange = onStateChange;
    this.onStopRequested = onStopRequested;
  }

  public isDocumentPipSupported(): boolean {
    return typeof window !== 'undefined' && 'documentPictureInPicture' in window;
  }

  public isVideoPipSupported(): boolean {
    return (
      typeof document !== 'undefined' &&
      'pictureInPictureEnabled' in document &&
      Boolean(document.pictureInPictureEnabled)
    );
  }

  public getState(): PipState {
    return {
      pipSupported: this.isDocumentPipSupported() || this.isVideoPipSupported(),
      documentPipSupported: this.isDocumentPipSupported(),
      pipActive: this.pipWindow !== null || this.pipVideoActive,
    };
  }

  public async open(
    videoEl: HTMLVideoElement | null,
    statusText: string,
  ): Promise<boolean> {
    if (this.pipWindow || this.pipVideoActive) return true;

    if (this.isDocumentPipSupported()) {
      try {
        const api = (
          window as unknown as { documentPictureInPicture: DocumentPictureInPictureApi }
        ).documentPictureInPicture;
        const win = await api.requestWindow({ width: 280, height: 150 });
        this.pipWindow = win;
        this.renderDocumentPip(win, statusText);
        win.addEventListener('pagehide', () => {
          this.pipWindow = null;
          this.onStateChange(this.getState());
        });
        this.onStateChange(this.getState());
        return true;
      } catch {
        // Fall through to video PiP if Document PiP fails.
      }
    }

    if (this.isVideoPipSupported() && videoEl && typeof videoEl.requestPictureInPicture === 'function') {
      try {
        await videoEl.requestPictureInPicture();
        this.pipVideoActive = true;
        videoEl.addEventListener(
          'leavepictureinpicture',
          () => {
            this.pipVideoActive = false;
            this.onStateChange(this.getState());
          },
          { once: true },
        );
        this.onStateChange(this.getState());
        return true;
      } catch {
        return false;
      }
    }

    return false;
  }

  public updateStatus(statusText: string): void {
    if (!this.pipWindow) return;
    const el = this.pipWindow.document.getElementById('mj-pip-status');
    if (el) {
      el.textContent = statusText;
    }
  }

  public async close(): Promise<void> {
    if (this.pipWindow) {
      try {
        this.pipWindow.close();
      } catch {
        // Ignore close errors.
      }
      this.pipWindow = null;
    }

    if (
      this.pipVideoActive &&
      typeof document !== 'undefined' &&
      document.pictureInPictureElement &&
      typeof document.exitPictureInPicture === 'function'
    ) {
      try {
        await document.exitPictureInPicture();
      } catch {
        // Ignore exit errors.
      }
    }
    this.pipVideoActive = false;
    this.onStateChange(this.getState());
  }

  private renderDocumentPip(win: Window, statusText: string): void {
    const doc = win.document;
    doc.body.style.margin = '0';
    doc.body.style.padding = '14px';
    doc.body.style.background = '#0b0f17';
    doc.body.style.color = '#e2e8f0';
    doc.body.style.fontFamily = 'system-ui, -apple-system, sans-serif';
    doc.body.style.display = 'flex';
    doc.body.style.flexDirection = 'column';
    doc.body.style.justifyContent = 'space-between';
    doc.body.style.height = '100vh';
    doc.body.style.boxSizing = 'border-box';

    const title = doc.createElement('div');
    title.textContent = 'Mouse Jiggler • Active';
    title.style.fontSize = '13px';
    title.style.fontWeight = '700';
    title.style.color = '#38bdf8';

    const status = doc.createElement('div');
    status.id = 'mj-pip-status';
    status.textContent = statusText;
    status.style.fontSize = '12px';
    status.style.color = '#cbd5e1';
    status.style.margin = '8px 0';

    const stopBtn = doc.createElement('button');
    stopBtn.textContent = 'Stop Jiggler';
    stopBtn.style.padding = '8px 12px';
    stopBtn.style.borderRadius = '8px';
    stopBtn.style.border = 'none';
    stopBtn.style.background = '#ef4444';
    stopBtn.style.color = '#ffffff';
    stopBtn.style.fontWeight = '600';
    stopBtn.style.cursor = 'pointer';
    stopBtn.addEventListener('click', () => {
      this.onStopRequested?.();
      void this.close();
    });

    doc.body.append(title, status, stopBtn);
  }
}
