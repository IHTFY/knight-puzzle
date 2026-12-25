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
  cancelDrag(): void;
}

declare global {
  // Missing from TypeScript's DOM library.
  interface LayoutShift extends PerformanceEntry {
    readonly value: number;
    readonly sources: readonly { readonly node: Node | null }[];
  }

  // Loaded by index.html via vendored jquery.min.js.
  function $(selector: string | Window): JQuerySelection;

  // Loaded by index.html via vendored chessboard.js.
  function Chessboard(elementId: string, config: ChessboardConfig): ChessboardInstance;

  // Set by the inline launch script in index.html.
  var launchExit: ((play: (overlay: HTMLElement) => Animation[]) => void) | undefined;

  // Page globals from main.js that browser tests read inside page.evaluate().
  var cachedRoute: string[];
  var currentSquare: string;
  var flowGeometry: { steps: { start: number }[] } | null;
  var nextTarget: string;
  var t_start: number | null;
  var targets: { square: string; optimal: number }[];
  var tipPinned: boolean;
  function inQVision(square: string): boolean;
  function legalKnight(source: string, target: string): boolean;
  function moveTo(square: string): void;

  interface Window {
    // Loaded on demand from the shared ad loader (https://ihtfy.com/ads/v1.js).
    ihtfyAds?: {
      show(box: HTMLElement, key: string): void;
      adFree(): Promise<boolean>;
    };
  }
}

export {};
