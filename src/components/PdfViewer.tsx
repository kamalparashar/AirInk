/**
 * PdfViewer — renders PDF pages onto a background HTML5 canvas using Mozilla PDF.js.
 *
 * Responsibilities:
 *   1. Configures PDF.js worker
 *   2. Loads ArrayBuffer PDF document
 *   3. Renders the target page at high DPI (1.5x devicePixelRatio)
 *   4. Applies Zoom scale and Pan translation matrix
 *   5. Implements LRU eviction cache to destroy page objects on eviction
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { useAppStore } from '../store/appStore';
import { createSamplePdf } from '../utils/samplePdf';

// Configure PDF.js worker via cdnjs matching installed version
pdfjsLib.GlobalWorkerOptions.workerSrc =
  `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

type PdfViewerProps = {
  width: number;
  height: number;
};

// LRU Cache for PDF Page objects (max 5 pages)
const MAX_LRU_PAGES = 5;

export default function PdfViewer({ width, height }: PdfViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const pageCacheRef = useRef<Map<number, pdfjsLib.PDFPageProxy>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pdfInfo = useAppStore((s) => s.pdfInfo);
  const scale = useAppStore((s) => s.scale);
  const panX = useAppStore((s) => s.panX);
  const panY = useAppStore((s) => s.panY);
  const setPdfDocument = useAppStore((s) => s.setPdfDocument);

  /** Load sample PDF by default on first mount if none is loaded */
  useEffect(() => {
    if (!pdfInfo) {
      const sampleData = createSamplePdf();
      loadPdfArrayBuffer(sampleData, 'AirInk_Sample_Document.pdf');
    }
  }, []);

  /** Load PDF ArrayBuffer into pdfjsLib */
  const loadPdfArrayBuffer = useCallback(async (data: ArrayBuffer, fileName: string) => {
    try {
      setLoading(true);
      setError(null);

      // Destroy old cache & doc
      pageCacheRef.current.forEach((page) => page.cleanup());
      pageCacheRef.current.clear();
      if (pdfDocRef.current) {
        pdfDocRef.current.destroy();
      }

      const loadingTask = pdfjsLib.getDocument({ data: data.slice(0) });
      const pdfDoc = await loadingTask.promise;
      pdfDocRef.current = pdfDoc;

      setPdfDocument(fileName, pdfDoc.numPages, data);
      setLoading(false);
    } catch (err) {
      console.error('[PdfViewer] Failed to parse PDF:', err);
      setError('Failed to load PDF file');
      setLoading(false);
    }
  }, [setPdfDocument]);

  /** Get page object with LRU caching */
  const getPage = useCallback(async (pageNum: number): Promise<pdfjsLib.PDFPageProxy | null> => {
    const pdfDoc = pdfDocRef.current;
    if (!pdfDoc) return null;

    const cache = pageCacheRef.current;
    if (cache.has(pageNum)) {
      // LRU refresh position
      const page = cache.get(pageNum)!;
      cache.delete(pageNum);
      cache.set(pageNum, page);
      return page;
    }

    try {
      const page = await pdfDoc.getPage(pageNum);

      // LRU Eviction if over capacity
      if (cache.size >= MAX_LRU_PAGES) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) {
          const evictedPage = cache.get(oldestKey);
          evictedPage?.cleanup();
          cache.delete(oldestKey);
        }
      }

      cache.set(pageNum, page);
      return page;
    } catch (err) {
      console.error(`[PdfViewer] Failed to load page ${pageNum}:`, err);
      return null;
    }
  }, []);

  /** Render current PDF page on canvas */
  const renderCurrentPage = useCallback(async () => {
    if (!pdfInfo || !pdfDocRef.current || !canvasRef.current) return;

    const page = await getPage(pdfInfo.currentPage);
    if (!page) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const renderQualityFactor = 1.5;

    // Viewport calculation with scale & DPR
    const viewport = page.getViewport({ scale: scale * renderQualityFactor });

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Fill canvas background
    ctx.fillStyle = '#12121a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Apply pan offset & scale ratio
    ctx.translate(panX * dpr, panY * dpr);

    // Center PDF page on canvas if smaller than container
    const offsetX = Math.max(0, (canvas.width - viewport.width * (dpr / (renderQualityFactor * scale))) / 2);
    const offsetY = Math.max(0, (canvas.height - viewport.height * (dpr / (renderQualityFactor * scale))) / 2);

    const renderContext = {
      canvasContext: ctx,
      viewport: viewport,
      transform: [dpr / renderQualityFactor, 0, 0, dpr / renderQualityFactor, offsetX, offsetY],
    };

    try {
      await page.render(renderContext).promise;
    } catch (err) {
      // Rendering cancelled or interrupted
    }

    ctx.restore();
  }, [pdfInfo, scale, panX, panY, width, height, getPage]);

  // Re-render PDF page whenever page number, zoom, pan, or dimensions change
  useEffect(() => {
    renderCurrentPage();
  }, [renderCurrentPage]);

  // Handle local PDF File Drop
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
        const reader = new FileReader();
        reader.onload = (evt) => {
          if (evt.target?.result instanceof ArrayBuffer) {
            loadPdfArrayBuffer(evt.target.result, file.name);
          }
        };
        reader.readAsArrayBuffer(file);
      }
    }
  };

  return (
    <div
      className="pdf-viewer-container"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: `${width}px`,
        height: `${height}px`,
        zIndex: 1,
      }}
    >
      <canvas ref={canvasRef} id="pdf-canvas" />

      {loading && (
        <div className="pdf-loading-overlay">
          <span className="pdf-spinner" />
          <span>Rendering PDF Page...</span>
        </div>
      )}

      {error && (
        <div className="pdf-error-overlay">
          <span>⚠️ {error}</span>
        </div>
      )}
    </div>
  );
}
