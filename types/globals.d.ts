interface JQuerySelection {
  addClass(className: string): JQuerySelection;
  removeClass(classNames: string): JQuerySelection;
  attr(attributes: Record<string, string | number>): JQuerySelection;
  resize(handler: () => void): JQuerySelection;
}

interface ChessboardConfig {
  position: Record<string, string>;
  draggable?: boolean;
  pieceTheme?: (piece: string) => string;
  onDragStart?: (source: string, piece: string) => boolean | undefined;
  onDrop?: (source: string, target: string) => string | undefined;
  onDragMove?: () => void;
}

interface ChessboardInstance {
  position(position: Record<string, string>, useAnimation?: boolean): void;
  move(move: string, useAnimation?: boolean): void;
  resize(): void;
}

declare global {
  // Loaded by index.html via vendored jquery.min.js.
  function $(selector: string | Window): JQuerySelection;

  // Loaded by index.html via vendored chessboard.js.
  function Chessboard(elementId: string, config: ChessboardConfig): ChessboardInstance;

  // Set by the inline launch script in index.html.
  var launchExit: ((play: (overlay: HTMLElement) => Animation[]) => void) | undefined;

  interface Window {
    // Loaded on demand from the shared ad loader (https://ihtfy.com/ads/v1.js).
    ihtfyAds?: {
      show(box: HTMLElement, key: string): void;
      adFree(): Promise<boolean>;
    };
  }
}

export {};
