/**
 * Math utilities for coordinate transforms, signal filtering, and pressure sensitivity.
 */

import type { Point } from '../types';

/**
 * Mirror-flip and scale a normalised landmark (0–1 range) to canvas pixel coordinates.
 */
export function mirrorAndScale(
  landmark: Point,
  canvasWidth: number,
  canvasHeight: number,
): Point {
  return {
    x: (1 - landmark.x) * canvasWidth,
    y: landmark.y * canvasHeight,
    z: landmark.z,
  };
}

/**
 * Inverse transform matrix: Convert screen pixel coordinates into document space.
 * Corrects for zoom scale and pan translation offsets.
 *
 * docX = (screenX - panX) / scale
 * docY = (screenY - panY) / scale
 */
export function screenToDocumentCoords(
  screenPoint: Point,
  scale: number,
  panX: number,
  panY: number,
): Point {
  return {
    x: (screenPoint.x - panX) / scale,
    y: (screenPoint.y - panY) / scale,
    z: screenPoint.z,
  };
}

/**
 * Transform matrix: Convert document space coordinates to screen pixel coordinates.
 *
 * screenX = docX * scale + panX
 * screenY = docY * scale + panY
 */
export function documentToScreenCoords(
  docPoint: Point,
  scale: number,
  panX: number,
  panY: number,
): Point {
  return {
    x: docPoint.x * scale + panX,
    y: docPoint.y * scale + panY,
    z: docPoint.z,
  };
}

/**
 * Dynamic stroke pressure calculation based on MediaPipe Z-depth.
 * MediaPipe z-coordinate: negative = closer to camera, positive = further away.
 * Clamps result between 0.5x baseWidth and 2.5x baseWidth.
 */
export function calculatePressureWidth(baseWidth: number, zDepth?: number): number {
  if (zDepth === undefined) return baseWidth;

  // Typical hand depth ranges between -0.15 (very close) and +0.05 (far)
  const normalizedDepth = Math.max(-0.15, Math.min(0.05, zDepth));
  // Inverse depth mapping: closer (negative z) -> thicker stroke
  const factor = 1.0 - normalizedDepth * 4.0;
  const clampedFactor = Math.max(0.5, Math.min(2.5, factor));

  return Math.round(baseWidth * clampedFactor * 10) / 10;
}

/**
 * Euclidean distance between two 2D points.
 */
export function distance(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Exponential Moving Average filter for smoothing a stream of Points.
 */
export class EMAFilter {
  private alpha: number;
  private prev: Point | null = null;

  constructor(alpha = 0.3) {
    this.alpha = alpha;
  }

  next(raw: Point): Point {
    if (this.prev === null) {
      this.prev = { ...raw };
      return { ...raw };
    }

    const smoothed: Point = {
      x: this.alpha * raw.x + (1 - this.alpha) * this.prev.x,
      y: this.alpha * raw.y + (1 - this.alpha) * this.prev.y,
    };

    if (raw.z !== undefined && this.prev.z !== undefined) {
      smoothed.z = this.alpha * raw.z + (1 - this.alpha) * this.prev.z;
    }

    this.prev = { ...smoothed };
    return smoothed;
  }

  reset(): void {
    this.prev = null;
  }
}
