/**
 * Core type definitions for AirInk hand tracking, gesture system, and PDF engine.
 */

/** A 2D or 3D point from MediaPipe landmarks */
export type Point = {
  x: number;
  y: number;
  z?: number;
};

/** The 5 recognized gestures */
export type GestureType = 'pinch' | 'open_palm' | 'victory' | 'wave' | 'fist' | 'unknown';

/** Drawing tool modes derived from gestures */
export type ToolMode = 'draw' | 'move' | 'erase' | 'clear' | 'dictate';

/** Gesture → ToolMode mapping */
export const GESTURE_TO_MODE: Record<GestureType, ToolMode> = {
  pinch: 'draw',
  open_palm: 'move',
  victory: 'erase',
  wave: 'clear',
  fist: 'dictate',
  unknown: 'move',
};

/** Messages sent from main thread → vision worker */
export type WorkerInMessage = {
  type: 'init';
  modelAssetPath: string;
} | {
  type: 'detect';
  frame: ImageBitmap;
  timestamp: number;
};

/** Messages sent from vision worker → main thread */
export type WorkerOutMessage = {
  type: 'ready';
} | {
  type: 'result';
  landmarks: Point[][];  // one array of 21 landmarks per detected hand
  handedness: string[];
  timestamp: number;
} | {
  type: 'error';
  message: string;
};

/** A single stroke being actively drawn */
export type ActiveStroke = {
  points: Point[];
  color: string;
  width: number;
};

/** A completed stroke stored in the annotation layer */
export type StrokeAnnotation = {
  id: string;
  type: 'stroke';
  points: Point[];
  color: string;
  width: number;
  timestamp: number;
};

/** Document transform state (zoom & pan) */
export type TransformState = {
  scale: number;      // 0.5 to 2.5
  panX: number;       // horizontal offset in pixels
  panY: number;       // vertical offset in pixels
};

/** PDF document metadata & status */
export type PdfDocInfo = {
  fileName: string;
  numPages: number;
  currentPage: number;
  fileData?: ArrayBuffer;
};
