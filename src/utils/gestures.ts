/**
 * Gesture classifier with N-frame hysteresis debounce.
 *
 * Classifies 5 gestures from 21 MediaPipe hand landmarks:
 *   - pinch: thumb tip close to index tip → draw mode
 *   - open_palm: all fingers extended → move/cursor mode
 *   - victory: index + middle extended, others curled → eraser
 *   - fist: all fingers curled → voice dictation trigger
 *   - wave: open palm with significant lateral hand movement → clear canvas
 *
 * Hysteresis: requires N consecutive identical classifications before
 * committing a state change, preventing flickering on marginal gestures.
 */

import type { Point, GestureType } from '../types';
import { distance } from './math';

const DEBOUNCE_FRAMES = 8;

/**
 * Landmark indices (MediaPipe hand model convention):
 *   0  = wrist
 *   4  = thumb tip
 *   8  = index tip
 *   12 = middle tip
 *   16 = ring tip
 *   20 = pinky tip
 *
 * "Extended" = fingertip y is above (less than) its MCP joint y.
 * For thumb, we check x-distance from the wrist instead (it extends laterally).
 */

/** Check if a finger is extended by comparing tip to its PIP joint. */
function isFingerExtended(landmarks: Point[], tipIdx: number, pipIdx: number): boolean {
  // Tip should be further from wrist than PIP joint (in y-axis, lower y = higher on screen)
  return landmarks[tipIdx].y < landmarks[pipIdx].y;
}

/** Check if thumb is extended (uses x-axis since thumb moves laterally). */
function isThumbExtended(landmarks: Point[]): boolean {
  // Thumb tip (4) should be further from palm center than thumb IP (3)
  // We compare against index MCP (5) as a reference
  const tipDist = Math.abs(landmarks[4].x - landmarks[5].x);
  const ipDist = Math.abs(landmarks[3].x - landmarks[5].x);
  return tipDist > ipDist;
}

function classifyRaw(landmarks: Point[]): GestureType {
  if (landmarks.length < 21) return 'unknown';

  const thumbExt = isThumbExtended(landmarks);
  const indexExt = isFingerExtended(landmarks, 8, 6);
  const middleExt = isFingerExtended(landmarks, 12, 10);
  const ringExt = isFingerExtended(landmarks, 16, 14);
  const pinkyExt = isFingerExtended(landmarks, 20, 18);

  // Pinch: thumb and index tips are close together
  const pinchDist = distance(landmarks[4], landmarks[8]);
  const handSize = distance(landmarks[0], landmarks[9]); // wrist to middle MCP
  if (pinchDist < handSize * 0.22) {
    return 'pinch';
  }

  // Fist: all fingers curled
  if (!indexExt && !middleExt && !ringExt && !pinkyExt && !thumbExt) {
    return 'fist';
  }

  // Victory: index + middle extended, ring + pinky curled
  if (indexExt && middleExt && !ringExt && !pinkyExt) {
    return 'victory';
  }

  // Open palm: all fingers extended
  if (indexExt && middleExt && ringExt && pinkyExt) {
    return 'open_palm';
  }

  return 'unknown';
}

/**
 * Stateful gesture classifier with hysteresis debounce.
 *
 * Call `classify()` every frame. It returns the committed gesture,
 * which only changes after N consecutive frames of the same raw classification.
 */
export class GestureClassifier {
  private committed: GestureType = 'unknown';
  private candidate: GestureType = 'unknown';
  private candidateCount = 0;
  private waveHistory: number[] = [];

  classify(landmarks: Point[]): GestureType {
    // Wave detection: check for rapid lateral oscillation of wrist
    const waveDetected = this.detectWave(landmarks);
    if (waveDetected) return 'wave';

    const raw = classifyRaw(landmarks);

    if (raw === this.candidate) {
      this.candidateCount++;
    } else {
      this.candidate = raw;
      this.candidateCount = 1;
    }

    if (this.candidateCount >= DEBOUNCE_FRAMES && this.candidate !== this.committed) {
      this.committed = this.candidate;
    }

    return this.committed;
  }

  /**
   * Detect wave: wrist x-coordinate oscillates significantly over recent frames.
   * We track the last 15 wrist x positions and look for direction changes.
   */
  private detectWave(landmarks: Point[]): boolean {
    const wristX = landmarks[0].x;
    this.waveHistory.push(wristX);

    if (this.waveHistory.length > 15) {
      this.waveHistory.shift();
    }

    if (this.waveHistory.length < 10) return false;

    // Count direction changes
    let dirChanges = 0;
    for (let i = 2; i < this.waveHistory.length; i++) {
      const prevDir = this.waveHistory[i - 1] - this.waveHistory[i - 2];
      const currDir = this.waveHistory[i] - this.waveHistory[i - 1];
      if (prevDir * currDir < 0 && Math.abs(currDir) > 0.005) {
        dirChanges++;
      }
    }

    // Need at least 3 direction reversals in the window = waving
    if (dirChanges >= 3) {
      this.waveHistory = [];
      return true;
    }

    return false;
  }

  reset(): void {
    this.committed = 'unknown';
    this.candidate = 'unknown';
    this.candidateCount = 0;
    this.waveHistory = [];
  }
}
