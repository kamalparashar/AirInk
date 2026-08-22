/**
 * Generates a valid multi-page PDF binary (ArrayBuffer) client-side.
 * Used for instant testing and demonstration without requiring a local PDF upload.
 */

export function createSamplePdf(): ArrayBuffer {
  const pdfString = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj

2 0 obj
<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>
endobj

3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 6 0 R >> >> /Contents 7 0 R >>
endobj

4 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 6 0 R >> >> /Contents 8 0 R >>
endobj

5 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 6 0 R >> >> /Contents 9 0 R >>
endobj

6 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj

7 0 obj
<< /Length 285 >>
stream
BT
/F1 24 Tf
72 720 Td
(AirInk Project Demo — Page 1) Tj
0 -40 Td
/F1 14 Tf
(Welcome to AirInk: Contactless PDF Annotation System) Tj
0 -30 Td
/F1 12 Tf
(Try drawing over this document using hand gestures:) Tj
0 -25 Td
(- Pinch [index + thumb] to write or draw annotations) Tj
0 -20 Td
(- Fist [make a fist] to open the radial color & tool menu) Tj
0 -20 Td
(- Victory sign [V-sign] to erase existing strokes) Tj
0 -20 Td
(- Wave hand left-to-right to clear page annotations) Tj
ET
endstream
endobj

8 0 obj
<< /Length 260 >>
stream
BT
/F1 24 Tf
72 720 Td
(Technical Architecture — Page 2) Tj
0 -40 Td
/F1 14 Tf
(System Performance Targets) Tj
0 -30 Td
/F1 12 Tf
(Rendering Loop: 60 FPS requestAnimationFrame loop) Tj
0 -20 Td
(Inference Speed: GPU-accelerated MediaPipe HandLandmarker) Tj
0 -20 Td
(Signal Filtering: EMA Exponential Moving Average [alpha = 0.3]) Tj
0 -20 Td
(Debounce Filter: 8-frame hysteresis gesture state machine) Tj
0 -20 Td
(Coordinate Matrix: Inverse transform mapping for Zoom & Pan) Tj
ET
endstream
endobj

9 0 obj
<< /Length 240 >>
stream
BT
/F1 24 Tf
72 720 Td
(Multimodal AI Features — Page 3) Tj
0 -40 Td
/F1 14 Tf
(Circle to Explain Engine [Phase 4 Preview]) Tj
0 -30 Td
/F1 12 Tf
(Draw a closed loop gesture around any chart or formula.) Tj
0 -20 Td
(AirInk crops the region using inverse coordinate transform,) Tj
0 -20 Td
(encodes the canvas crop as a PNG image, and streams an) Tj
0 -20 Td
(explanation from Gemini Vision into the AI sidebar.) Tj
ET
endstream
endobj

xref
0 10
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000125 00000 n 
0000000253 00000 n 
0000000381 00000 n 
0000000509 00000 n 
0000000578 00000 n 
0000000914 00000 n 
0000001225 00000 n 
trailer
<< /Size 10 /Root 1 0 R >>
startxref
1516
%%EOF`;

  const buf = new ArrayBuffer(pdfString.length);
  const bufView = new Uint8Array(buf);
  for (let i = 0; i < pdfString.length; i++) {
    bufView[i] = pdfString.charCodeAt(i);
  }
  return buf;
}
