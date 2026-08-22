/**
 * exportPdf — merges hand-drawn stroke annotations onto a PDF document using pdf-lib.
 *
 * Responsibilities:
 *   1. Loads the original PDF ArrayBuffer via pdf-lib PDFDocument
 *   2. Iterates over pages that contain stroke annotations
 *   3. Renders the annotations onto an offscreen canvas at page size
 *   4. Embeds the PNG overlay onto each page of the pdf-lib document
 *   5. Saves and triggers client-side download of `[filename]_annotated.pdf`
 */

import { PDFDocument } from 'pdf-lib';
import type { StrokeAnnotation, Point } from '../types';

/** Draw stroke on 2D context using quadratic Bézier curves */
function drawStrokeOnCtx(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  width: number,
) {
  if (points.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.globalCompositeOperation = 'source-over';

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
  } else {
    for (let i = 1; i < points.length - 1; i++) {
      const midX = (points[i].x + points[i + 1].x) / 2;
      const midY = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  ctx.stroke();
  ctx.restore();
}

export async function exportAnnotatedPdf(
  originalPdfData: ArrayBuffer,
  fileName: string,
  pagesAnnotations: Record<number, StrokeAnnotation[]>,
): Promise<void> {
  // Load PDF with pdf-lib
  const pdfDoc = await PDFDocument.load(originalPdfData.slice(0));
  const pages = pdfDoc.getPages();

  for (let i = 0; i < pages.length; i++) {
    const pageNum = i + 1;
    const annotations = pagesAnnotations[pageNum];
    if (!annotations || annotations.length === 0) continue;

    const page = pages[i];
    const { width, height } = page.getSize();

    // Create offscreen canvas matching PDF page aspect ratio (scaled 2x for crisp export)
    const exportScale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * exportScale;
    canvas.height = height * exportScale;

    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.scale(exportScale, exportScale);

    // Render page annotations
    for (const stroke of annotations) {
      drawStrokeOnCtx(ctx, stroke.points, stroke.color, stroke.width);
    }

    // Convert offscreen canvas to PNG Data URL
    const pngDataUrl = canvas.toDataURL('image/png');
    const pngImageBytes = await fetch(pngDataUrl).then((res) => res.arrayBuffer());

    // Embed PNG overlay onto PDF page
    const embeddedPng = await pdfDoc.embedPng(pngImageBytes);
    page.drawImage(embeddedPng, {
      x: 0,
      y: 0,
      width: width,
      height: height,
    });
  }

  // Save modified PDF as bytes
  const pdfBytes = await pdfDoc.save();

  // Create download link
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  const nameWithoutExt = fileName.replace(/\.pdf$/i, '');
  link.href = downloadUrl;
  link.download = `${nameWithoutExt}_annotated.pdf`;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(downloadUrl);
}
