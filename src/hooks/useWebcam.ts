/**
 * useWebcam — hook to manage webcam capture and MediaPipe hand detection.
 *
 * Runs HandLandmarker on the main thread (MediaPipe uses WebGL internally,
 * so inference is GPU-accelerated and fast enough without a separate Worker).
 *
 * Responsibilities:
 *   1. Request getUserMedia and attach to a hidden <video> element
 *   2. Initialize HandLandmarker from MediaPipe Tasks Vision
 *   3. On each rAF tick, run detectForVideo on the current video frame
 *   4. Filter landmarks (EMA), classify gestures, update fast tracking state
 *
 * This hook does NOT trigger React re-renders on every frame.
 * It writes to the mutable `trackingState` object and only updates
 * Zustand's displayGesture on actual gesture changes.
 */

import { useEffect, useRef, useCallback } from 'react';
import { useAppStore, updateTracking } from '../store/appStore';
import { EMAFilter, mirrorAndScale } from '../utils/math';
import { GestureClassifier } from '../utils/gestures';
import {
  FilesetResolver,
  HandLandmarker,
} from '@mediapipe/tasks-vision';
import type { GestureType } from '../types';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export function useWebcam(canvasWidth: number, canvasHeight: number) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const rafRef = useRef<number>(0);
  const emaRef = useRef(new EMAFilter(0.3));
  const gestureRef = useRef(new GestureClassifier());
  const lastGestureRef = useRef<GestureType>('unknown');
  const fpsFrames = useRef<number[]>([]);
  const isRunning = useRef(false);
  const lastTimestamp = useRef(-1);

  const setIsTracking = useAppStore((s) => s.setIsTracking);
  const setDisplayGesture = useAppStore((s) => s.setDisplayGesture);

  const start = useCallback(async () => {
    if (isRunning.current) return;

    // 1. Get webcam stream
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });

    const video = document.createElement('video');
    video.srcObject = stream;
    video.playsInline = true;
    video.muted = true;
    await video.play();
    videoRef.current = video;

    // 2. Init MediaPipe HandLandmarker on the main thread
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
    );

    const handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_URL,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });

    handLandmarkerRef.current = handLandmarker;
    isRunning.current = true;
    setIsTracking(true);
    lastTimestamp.current = -1;

    // 3. Start the detection loop
    const detectLoop = () => {
      if (!isRunning.current) return;

      const v = videoRef.current;
      const hl = handLandmarkerRef.current;

      if (v && hl && v.readyState >= 2) {
        // MediaPipe requires strictly increasing timestamps
        const now = performance.now();
        if (now <= lastTimestamp.current) {
          rafRef.current = requestAnimationFrame(detectLoop);
          return;
        }
        lastTimestamp.current = now;

        const startTime = performance.now();
        const result = hl.detectForVideo(v, now);
        const inferenceTime = performance.now() - startTime;

        // FPS tracking
        fpsFrames.current.push(now);
        while (fpsFrames.current.length > 0 && fpsFrames.current[0] < now - 1000) {
          fpsFrames.current.shift();
        }

        if (result.landmarks.length > 0) {
          const hand = result.landmarks[0];
          const indexTip = hand[8]; // index finger tip

          // Mirror + scale to canvas coordinates
          const mapped = mirrorAndScale(indexTip, canvasWidth, canvasHeight);

          // Smooth with EMA
          const smoothed = emaRef.current.next(mapped);

          // Classify gesture on canvas-space landmarks
          const mappedLandmarks = hand.map((lm) =>
            mirrorAndScale(lm, canvasWidth, canvasHeight),
          );
          const gesture = gestureRef.current.classify(mappedLandmarks);

          // Update fast state (no React re-render)
          updateTracking({
            indexTip: smoothed,
            gesture,
            mode: gesture === 'pinch' ? 'draw'
              : gesture === 'victory' ? 'erase'
              : gesture === 'fist' ? 'dictate'
              : gesture === 'wave' ? 'clear'
              : 'move',
            fps: fpsFrames.current.length,
            workerLatency: inferenceTime,
          });

          // Only update React store on gesture change
          if (gesture !== lastGestureRef.current) {
            lastGestureRef.current = gesture;
            setDisplayGesture(gesture);
          }
        } else {
          updateTracking({ indexTip: null, gesture: 'unknown', mode: 'move' });
          if (lastGestureRef.current !== 'unknown') {
            lastGestureRef.current = 'unknown';
            setDisplayGesture('unknown');
          }
        }
      }

      rafRef.current = requestAnimationFrame(detectLoop);
    };

    rafRef.current = requestAnimationFrame(detectLoop);
  }, [canvasWidth, canvasHeight, setIsTracking, setDisplayGesture]);

  const stop = useCallback(() => {
    isRunning.current = false;
    cancelAnimationFrame(rafRef.current);

    if (videoRef.current?.srcObject) {
      const tracks = (videoRef.current.srcObject as MediaStream).getTracks();
      tracks.forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }

    handLandmarkerRef.current?.close();
    handLandmarkerRef.current = null;
    emaRef.current.reset();
    gestureRef.current.reset();
    setIsTracking(false);
  }, [setIsTracking]);

  // Cleanup on unmount
  useEffect(() => {
    return () => { stop(); };
  }, [stop]);

  return { videoRef, start, stop };
}
