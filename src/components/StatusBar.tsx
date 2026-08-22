/**
 * StatusBar — real-time HUD showing current gesture, mode, and FPS.
 *
 * Polls `trackingState` at 4 Hz (every 250ms) to keep the display current
 * without triggering 60fps React re-renders.
 */

import { useState, useEffect } from 'react';
import { useAppStore, trackingState } from '../store/appStore';
import type { ToolMode } from '../types';

const MODE_LABELS: Record<ToolMode, string> = {
  draw: '✏️ Drawing',
  move: '👆 Moving',
  erase: '🧹 Erasing',
  clear: '💨 Clearing',
  dictate: '🎨 Menu',
};

const MODE_DESCRIPTIONS: Record<ToolMode, string> = {
  draw: 'Pinch to draw',
  move: 'Open palm to move',
  erase: 'Victory sign to erase',
  clear: 'Wave to clear',
  dictate: 'Fist for menu',
};

export default function StatusBar() {
  const isTracking = useAppStore((s) => s.isTracking);
  const displayMode = useAppStore((s) => s.displayMode);
  const [fps, setFps] = useState(0);
  const [latency, setLatency] = useState(0);

  // Poll fast state at 4 Hz for FPS/latency display
  useEffect(() => {
    if (!isTracking) return;
    const id = setInterval(() => {
      setFps(trackingState.fps);
      setLatency(Math.round(trackingState.workerLatency));
    }, 250);
    return () => clearInterval(id);
  }, [isTracking]);

  if (!isTracking) {
    return (
      <div className="status-bar" id="status-bar">
        <div className="status-idle">
          <span className="status-dot idle" />
          <span>Camera not active — click Start to begin</span>
        </div>
      </div>
    );
  }

  return (
    <div className="status-bar" id="status-bar">
      <div className="status-mode">
        <span className={`status-dot ${displayMode}`} />
        <span className="mode-label">{MODE_LABELS[displayMode]}</span>
        <span className="mode-hint">{MODE_DESCRIPTIONS[displayMode]}</span>
      </div>

      <div className="status-metrics">
        <span className={`metric fps ${fps >= 30 ? 'good' : 'warn'}`}>
          {fps} FPS
        </span>
        <span className={`metric latency ${latency < 33 ? 'good' : 'warn'}`}>
          {latency}ms
        </span>
      </div>
    </div>
  );
}
