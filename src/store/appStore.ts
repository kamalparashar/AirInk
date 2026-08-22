/**
 * Zustand store for AirInk application state.
 *
 * Separates "fast" state (updated every frame — landmark positions, gesture)
 * from "slow" state (user-changed — color, width, annotations, PDF state) to avoid
 * unnecessary React re-renders on the 60fps tracking loop.
 */

import { create } from 'zustand';
import type { GestureType, ToolMode, StrokeAnnotation, Point, PdfDocInfo } from '../types';
import { GESTURE_TO_MODE } from '../types';

/* ─── Fast state (non-React, polled in rAF loop) ─── */

type TrackingState = {
  indexTip: Point | null;
  gesture: GestureType;
  mode: ToolMode;
  fps: number;
  workerLatency: number;
  confidence: number;
};

export const trackingState: TrackingState = {
  indexTip: null,
  gesture: 'unknown',
  mode: 'move',
  fps: 0,
  workerLatency: 0,
  confidence: 0,
};

/** Update fast state from the rAF loop. No React re-render triggered. */
export function updateTracking(patch: Partial<TrackingState>): void {
  Object.assign(trackingState, patch);
}

/* ─── Slow state (React-bound via Zustand) ─── */

type AppState = {
  // Tool settings
  strokeColor: string;
  strokeWidth: number;
  isDrawing: boolean;
  isTracking: boolean;
  showWebcam: boolean;

  // PDF Document & Viewport State
  pdfInfo: PdfDocInfo | null;
  scale: number;        // Zoom level: 0.5 to 2.5
  panX: number;         // Pan X offset in pixels
  panY: number;         // Pan Y offset in pixels

  // Per-page Annotations
  pages: Record<number, StrokeAnnotation[]>;
  undoStack: Record<number, StrokeAnnotation[][]>;
  redoStack: Record<number, StrokeAnnotation[][]>;

  // Gesture display
  displayGesture: GestureType;
  displayMode: ToolMode;

  // Actions
  setStrokeColor: (color: string) => void;
  setStrokeWidth: (width: number) => void;
  setIsTracking: (v: boolean) => void;
  setShowWebcam: (v: boolean) => void;
  setDisplayGesture: (g: GestureType) => void;

  // PDF Actions
  setPdfDocument: (fileName: string, numPages: number, fileData: ArrayBuffer) => void;
  setCurrentPage: (page: number) => void;
  nextPage: () => void;
  prevPage: () => void;
  setScale: (scale: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  setPan: (x: number, y: number) => void;
  resetTransform: () => void;

  // Annotation Actions
  getCurrentStrokes: () => StrokeAnnotation[];
  addStroke: (stroke: StrokeAnnotation) => void;
  clearStrokes: () => void;
  undo: () => void;
  redo: () => void;
};

export const useAppStore = create<AppState>((set, get) => ({
  strokeColor: '#ff6b35',
  strokeWidth: 3,
  isDrawing: false,
  isTracking: false,
  showWebcam: true,

  pdfInfo: null,
  scale: 1.0,
  panX: 0,
  panY: 0,

  pages: {},
  undoStack: {},
  redoStack: {},

  displayGesture: 'unknown',
  displayMode: 'move',

  setStrokeColor: (color) => set({ strokeColor: color }),
  setStrokeWidth: (width) => set({ strokeWidth: width }),
  setIsTracking: (v) => set({ isTracking: v }),
  setShowWebcam: (v) => set({ showWebcam: v }),

  setDisplayGesture: (g) => set({
    displayGesture: g,
    displayMode: GESTURE_TO_MODE[g],
  }),

  /* PDF Actions */
  setPdfDocument: (fileName, numPages, fileData) =>
    set({
      pdfInfo: {
        fileName,
        numPages,
        currentPage: 1,
        fileData,
      },
      scale: 1.0,
      panX: 0,
      panY: 0,
      pages: {},
      undoStack: {},
      redoStack: {},
    }),

  setCurrentPage: (page) => {
    const { pdfInfo } = get();
    if (!pdfInfo) return;
    const target = Math.max(1, Math.min(page, pdfInfo.numPages));
    set({ pdfInfo: { ...pdfInfo, currentPage: target } });
  },

  nextPage: () => {
    const { pdfInfo } = get();
    if (!pdfInfo || pdfInfo.currentPage >= pdfInfo.numPages) return;
    set({ pdfInfo: { ...pdfInfo, currentPage: pdfInfo.currentPage + 1 } });
  },

  prevPage: () => {
    const { pdfInfo } = get();
    if (!pdfInfo || pdfInfo.currentPage <= 1) return;
    set({ pdfInfo: { ...pdfInfo, currentPage: pdfInfo.currentPage - 1 } });
  },

  setScale: (scale) => {
    const clamped = Math.max(0.5, Math.min(2.5, scale));
    set({ scale: clamped });
  },

  zoomIn: () => {
    const { scale } = get();
    set({ scale: Math.min(2.5, Math.round((scale + 0.15) * 100) / 100) });
  },

  zoomOut: () => {
    const { scale } = get();
    set({ scale: Math.max(0.5, Math.round((scale - 0.15) * 100) / 100) });
  },

  setPan: (panX, panY) => set({ panX, panY }),

  resetTransform: () => set({ scale: 1.0, panX: 0, panY: 0 }),

  /* Annotation Actions */
  getCurrentStrokes: () => {
    const { pdfInfo, pages } = get();
    const currentPage = pdfInfo ? pdfInfo.currentPage : 1;
    return pages[currentPage] || [];
  },

  addStroke: (stroke) => {
    const { pdfInfo, pages, undoStack } = get();
    const pageNum = pdfInfo ? pdfInfo.currentPage : 1;
    const currentStrokes = pages[pageNum] || [];
    const pageUndo = undoStack[pageNum] || [];

    set({
      pages: {
        ...pages,
        [pageNum]: [...currentStrokes, stroke],
      },
      undoStack: {
        ...undoStack,
        [pageNum]: [...pageUndo, currentStrokes].slice(-20),
      },
      redoStack: {
        ...get().redoStack,
        [pageNum]: [],
      },
    });
  },

  clearStrokes: () => {
    const { pdfInfo, pages, undoStack } = get();
    const pageNum = pdfInfo ? pdfInfo.currentPage : 1;
    const currentStrokes = pages[pageNum] || [];
    const pageUndo = undoStack[pageNum] || [];

    set({
      pages: {
        ...pages,
        [pageNum]: [],
      },
      undoStack: {
        ...undoStack,
        [pageNum]: [...pageUndo, currentStrokes].slice(-20),
      },
      redoStack: {
        ...get().redoStack,
        [pageNum]: [],
      },
    });
  },

  undo: () => {
    const { pdfInfo, pages, undoStack, redoStack } = get();
    const pageNum = pdfInfo ? pdfInfo.currentPage : 1;
    const pageUndo = undoStack[pageNum] || [];
    if (pageUndo.length === 0) return;

    const currentStrokes = pages[pageNum] || [];
    const prevStrokes = pageUndo[pageUndo.length - 1];
    const pageRedo = redoStack[pageNum] || [];

    set({
      pages: {
        ...pages,
        [pageNum]: prevStrokes,
      },
      undoStack: {
        ...undoStack,
        [pageNum]: pageUndo.slice(0, -1),
      },
      redoStack: {
        ...redoStack,
        [pageNum]: [...pageRedo, currentStrokes],
      },
    });
  },

  redo: () => {
    const { pdfInfo, pages, undoStack, redoStack } = get();
    const pageNum = pdfInfo ? pdfInfo.currentPage : 1;
    const pageRedo = redoStack[pageNum] || [];
    if (pageRedo.length === 0) return;

    const currentStrokes = pages[pageNum] || [];
    const nextStrokes = pageRedo[pageRedo.length - 1];
    const pageUndo = undoStack[pageNum] || [];

    set({
      pages: {
        ...pages,
        [pageNum]: nextStrokes,
      },
      undoStack: {
        ...undoStack,
        [pageNum]: [...pageUndo, currentStrokes],
      },
      redoStack: {
        ...redoStack,
        [pageNum]: pageRedo.slice(0, -1),
      },
    });
  },
}));
