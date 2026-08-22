/**
 * App — root component for AirInk.
 *
 * Wires together:
 *   - useWebcam hook (camera + gesture detection pipeline)
 *   - PdfViewer (Layer 1: PDF.js document canvas)
 *   - GestureCanvas (Layer 2: rAF stroke annotation canvas)
 *   - Toolbar (PDF controls, page navigation, zoom, colors, save/export)
 *   - StatusBar (gesture mode + performance HUD)
 *   - WebcamPreview (PiP webcam feed)
 *   - PWA Install Prompt (beforeinstallprompt hook)
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useWebcam } from './hooks/useWebcam';
import PdfViewer from './components/PdfViewer';
import GestureCanvas from './components/GestureCanvas';
import Toolbar from './components/Toolbar';
import StatusBar from './components/StatusBar';
import WebcamPreview from './components/WebcamPreview';
import { useAppStore } from './store/appStore';
import './App.css';

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;

// Type for PWA install prompt event
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function App() {
  const [hasStarted, setHasStarted] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ w: CANVAS_WIDTH, h: CANVAS_HEIGHT });
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const pdfInfo = useAppStore((s) => s.pdfInfo);
  const { videoRef, start, stop } = useWebcam(canvasSize.w, canvasSize.h);

  // Catch PWA beforeinstallprompt event
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  // Responsive canvas sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setCanvasSize({ w: Math.floor(width), h: Math.floor(height) });
    });

    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleStart = useCallback(async () => {
    setHasStarted(true);
    await start();
  }, [start]);

  const handleStop = useCallback(() => {
    stop();
  }, [stop]);

  return (
    <div className="app" id="app-root">
      {/* Background atmospheric effects */}
      <div className="bg-grain" />
      <div className="bg-gradient" />

      {/* Header */}
      <header className="app-header" id="app-header">
        <div className="header-brand">
          <h1 className="logo">
            <span className="logo-air">Air</span>
            <span className="logo-ink">Ink</span>
          </h1>
          <span className="tagline">Contactless Annotation</span>
        </div>

        <div className="header-right">
          {pdfInfo && (
            <div className="header-doc-title">
              <span className="doc-icon">📄</span>
              <span className="doc-name">{pdfInfo.fileName}</span>
            </div>
          )}

          {installPrompt && (
            <button className="pwa-install-btn" onClick={handleInstallPwa} title="Install AirInk Desktop App">
              <span className="btn-icon">📲</span>
              <span>Install App</span>
            </button>
          )}
        </div>
      </header>

      {/* Main canvas area */}
      <main className="canvas-area" id="canvas-area">
        <div className="canvas-container" ref={containerRef}>
          {!hasStarted && (
            <div className="splash" id="splash-screen">
              <div className="splash-content">
                <div className="splash-icon">✋</div>
                <h2 className="splash-title">Draw on PDFs with your hands</h2>
                <p className="splash-desc">
                  AirInk turns your webcam into a contactless stylus. Render multi-page PDF documents,
                  navigate with gestures, and annotate in mid-air — 100% offline.
                </p>
                <div className="gesture-guide">
                  <div className="gesture-item">
                    <span className="gesture-emoji">🤏</span>
                    <span className="gesture-name">Pinch</span>
                    <span className="gesture-action">Draw</span>
                  </div>
                  <div className="gesture-item">
                    <span className="gesture-emoji">🖐️</span>
                    <span className="gesture-name">Open Palm</span>
                    <span className="gesture-action">Move</span>
                  </div>
                  <div className="gesture-item">
                    <span className="gesture-emoji">✌️</span>
                    <span className="gesture-name">Victory</span>
                    <span className="gesture-action">Erase</span>
                  </div>
                  <div className="gesture-item">
                    <span className="gesture-emoji">👋</span>
                    <span className="gesture-name">Wave</span>
                    <span className="gesture-action">Clear</span>
                  </div>
                  <div className="gesture-item">
                    <span className="gesture-emoji">✊</span>
                    <span className="gesture-name">Fist</span>
                    <span className="gesture-action">Menu</span>
                  </div>
                </div>
                <button className="start-btn" id="btn-start" onClick={handleStart}>
                  <span className="start-btn-glow" />
                  Enable Camera & Start
                </button>
                <p className="splash-note">
                  Requires camera permission. All PDF rendering, AI tracking, and export runs 100% locally in your browser.
                </p>
              </div>
            </div>
          )}

          {hasStarted && (
            <>
              {/* Layer 1: PDF Document Canvas */}
              <PdfViewer width={canvasSize.w} height={canvasSize.h} />

              {/* Layer 2: Gesture Stroke Annotation Canvas */}
              <GestureCanvas width={canvasSize.w} height={canvasSize.h} />
            </>
          )}
        </div>
      </main>

      {/* Controls */}
      {hasStarted && (
        <>
          <Toolbar onStartTracking={handleStart} onStopTracking={handleStop} />
          <StatusBar />
          <WebcamPreview videoRef={videoRef} />
        </>
      )}
    </div>
  );
}
