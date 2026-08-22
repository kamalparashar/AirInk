/**
 * Vision Web Worker — runs MediaPipe HandLandmarker inference off the main thread.
 *
 * Protocol:
 *   Main → Worker:
 *     { type: 'init', modelAssetPath }  — load model
 *     { type: 'detect', frame: ImageBitmap, timestamp }  — run inference
 *
 *   Worker → Main:
 *     { type: 'ready' }   — model loaded
 *     { type: 'result', landmarks, handedness, timestamp }
 *     { type: 'error', message }
 *
 * Frames are transferred as ImageBitmap (zero-copy) via the transfer list.
 */

import {
  FilesetResolver,
  HandLandmarker,
} from '@mediapipe/tasks-vision';

let handLandmarker: HandLandmarker | null = null;

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data;

  if (msg.type === 'init') {
    try {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
      );

      handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: msg.modelAssetPath,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.5,
      });

      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({
        type: 'error',
        message: `Failed to init HandLandmarker: ${err}`,
      });
    }
    return;
  }

  if (msg.type === 'detect') {
    if (!handLandmarker) {
      self.postMessage({ type: 'error', message: 'HandLandmarker not initialized' });
      return;
    }

    try {
      const result = handLandmarker.detectForVideo(msg.frame, msg.timestamp);

      // Close the ImageBitmap to free GPU memory
      msg.frame.close();

      const landmarks = result.landmarks.map((hand: Array<{ x: number; y: number; z: number }>) =>
        hand.map((lm: { x: number; y: number; z: number }) => ({ x: lm.x, y: lm.y, z: lm.z }))
      );

      const handedness = result.handednesses.map(
        (h: Array<{ categoryName: string }>) => h[0]?.categoryName ?? 'Unknown'
      );

      self.postMessage({
        type: 'result',
        landmarks,
        handedness,
        timestamp: msg.timestamp,
      });
    } catch (err) {
      msg.frame.close();
      self.postMessage({
        type: 'error',
        message: `Detection error: ${err}`,
      });
    }
  }
};
