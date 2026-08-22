/**
 * Toolbar — floating control panel for pen settings, PDF navigation, zoom, PDF save/export, and document management.
 */

import { useRef, useState } from 'react';
import { useAppStore } from '../store/appStore';
import { createSamplePdf } from '../utils/samplePdf';
import { exportAnnotatedPdf } from '../utils/exportPdf';

const COLORS = [
  '#ff6b35', // warm orange
  '#f72585', // hot pink
  '#7209b7', // deep purple
  '#4cc9f0', // cyan
  '#06d6a0', // mint
  '#ffd166', // golden
  '#ef476f', // coral red
  '#ffffff', // white
];

type ToolbarProps = {
  onStartTracking: () => void;
  onStopTracking: () => void;
};

export default function Toolbar({ onStartTracking, onStopTracking }: ToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExporting, setIsExporting] = useState(false);

  const strokeColor = useAppStore((s) => s.strokeColor);
  const strokeWidth = useAppStore((s) => s.strokeWidth);
  const isTracking = useAppStore((s) => s.isTracking);
  const showWebcam = useAppStore((s) => s.showWebcam);

  const pdfInfo = useAppStore((s) => s.pdfInfo);
  const pages = useAppStore((s) => s.pages);
  const scale = useAppStore((s) => s.scale);

  const setStrokeColor = useAppStore((s) => s.setStrokeColor);
  const setStrokeWidth = useAppStore((s) => s.setStrokeWidth);
  const setShowWebcam = useAppStore((s) => s.setShowWebcam);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const clearStrokes = useAppStore((s) => s.clearStrokes);

  const setPdfDocument = useAppStore((s) => s.setPdfDocument);
  const nextPage = useAppStore((s) => s.nextPage);
  const prevPage = useAppStore((s) => s.prevPage);
  const zoomIn = useAppStore((s) => s.zoomIn);
  const zoomOut = useAppStore((s) => s.zoomOut);
  const resetTransform = useAppStore((s) => s.resetTransform);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        if (evt.target?.result instanceof ArrayBuffer) {
          setPdfDocument(file.name, 1, evt.target.result);
        }
      };
      reader.readAsArrayBuffer(file);
    }
  };

  const handleLoadSample = () => {
    const sampleData = createSamplePdf();
    setPdfDocument('AirInk_Sample_Document.pdf', 3, sampleData);
  };

  const handleExportPdf = async () => {
    if (!pdfInfo || !pdfInfo.fileData) return;
    try {
      setIsExporting(true);
      await exportAnnotatedPdf(pdfInfo.fileData, pdfInfo.fileName, pages);
      setIsExporting(false);
    } catch (err) {
      console.error('[Toolbar] PDF export failed:', err);
      setIsExporting(false);
    }
  };

  return (
    <div className="toolbar" id="toolbar">
      {/* Tracking toggle */}
      <button
        className={`toolbar-btn tracking-btn ${isTracking ? 'active' : ''}`}
        id="btn-tracking"
        onClick={isTracking ? onStopTracking : onStartTracking}
        title={isTracking ? 'Stop tracking' : 'Start tracking'}
      >
        <span className="btn-icon">{isTracking ? '⏹' : '✋'}</span>
        <span className="btn-label">{isTracking ? 'Stop' : 'Start'}</span>
      </button>

      <div className="toolbar-divider" />

      {/* PDF Document Controls */}
      <div className="pdf-controls">
        <input
          type="file"
          ref={fileInputRef}
          accept="application/pdf"
          style={{ display: 'none' }}
          onChange={handleFileUpload}
        />
        <button
          className="toolbar-btn"
          onClick={() => fileInputRef.current?.click()}
          title="Upload PDF Document"
        >
          <span className="btn-icon">📄</span>
          <span className="btn-label">Open</span>
        </button>

        <button
          className="toolbar-btn"
          onClick={handleLoadSample}
          title="Load Sample PDF"
        >
          <span className="btn-icon">✨</span>
          <span className="btn-label">Demo</span>
        </button>

        {pdfInfo && (
          <button
            className="toolbar-btn save-btn"
            onClick={handleExportPdf}
            disabled={isExporting}
            title="Save & Export Annotated PDF"
          >
            <span className="btn-icon">{isExporting ? '⏳' : '💾'}</span>
            <span className="btn-label">{isExporting ? 'Saving...' : 'Save'}</span>
          </button>
        )}

        {pdfInfo && (
          <div className="page-nav">
            <button
              className="toolbar-btn"
              onClick={prevPage}
              disabled={pdfInfo.currentPage <= 1}
              title="Previous Page"
            >
              <span className="btn-icon">◀</span>
            </button>
            <span className="page-indicator">
              {pdfInfo.currentPage} / {pdfInfo.numPages}
            </span>
            <button
              className="toolbar-btn"
              onClick={nextPage}
              disabled={pdfInfo.currentPage >= pdfInfo.numPages}
              title="Next Page"
            >
              <span className="btn-icon">▶</span>
            </button>
          </div>
        )}
      </div>

      <div className="toolbar-divider" />

      {/* Zoom Controls */}
      <div className="zoom-controls">
        <button className="toolbar-btn" onClick={zoomOut} title="Zoom Out">
          <span className="btn-icon">➖</span>
        </button>
        <button className="toolbar-btn" onClick={resetTransform} title="Reset Zoom">
          <span className="zoom-level">{Math.round(scale * 100)}%</span>
        </button>
        <button className="toolbar-btn" onClick={zoomIn} title="Zoom In">
          <span className="btn-icon">➕</span>
        </button>
      </div>

      <div className="toolbar-divider" />

      {/* Color swatches */}
      <div className="color-swatches" id="color-swatches">
        {COLORS.map((c) => (
          <button
            key={c}
            className={`swatch ${strokeColor === c ? 'active' : ''}`}
            style={{ '--swatch-color': c } as React.CSSProperties}
            onClick={() => setStrokeColor(c)}
            title={c}
          />
        ))}
      </div>

      <div className="toolbar-divider" />

      {/* Stroke width */}
      <div className="width-control">
        <label className="width-label">Width</label>
        <input
          type="range"
          id="stroke-width"
          min={1}
          max={12}
          step={1}
          value={strokeWidth}
          onChange={(e) => setStrokeWidth(Number(e.target.value))}
          className="width-slider"
        />
        <span className="width-value">{strokeWidth}px</span>
      </div>

      <div className="toolbar-divider" />

      {/* Actions */}
      <button className="toolbar-btn" id="btn-undo" onClick={undo} title="Undo">
        <span className="btn-icon">↩</span>
      </button>
      <button className="toolbar-btn" id="btn-redo" onClick={redo} title="Redo">
        <span className="btn-icon">↪</span>
      </button>
      <button className="toolbar-btn" id="btn-clear" onClick={clearStrokes} title="Clear Page Annotations">
        <span className="btn-icon">🗑</span>
      </button>

      <div className="toolbar-divider" />

      {/* Webcam preview toggle */}
      <button
        className={`toolbar-btn ${showWebcam ? 'active' : ''}`}
        id="btn-webcam-toggle"
        onClick={() => setShowWebcam(!showWebcam)}
        title={showWebcam ? 'Hide webcam' : 'Show webcam'}
      >
        <span className="btn-icon">{showWebcam ? '📹' : '🚫'}</span>
      </button>
    </div>
  );
}
