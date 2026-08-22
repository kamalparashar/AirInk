/**
 * WebcamPreview — a small picture-in-picture view of the webcam feed.
 *
 * Renders the live webcam stream as a mirrored video element in the
 * bottom-right corner. Only visible when tracking is active and the
 * user hasn't toggled it off.
 */

import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/appStore';

type WebcamPreviewProps = {
  videoRef: React.RefObject<HTMLVideoElement | null>;
};

export default function WebcamPreview({ videoRef }: WebcamPreviewProps) {
  const showWebcam = useAppStore((s) => s.showWebcam);
  const isTracking = useAppStore((s) => s.isTracking);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (!showWebcam || !isTracking) return;

    const canvas = previewRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = 240;
    canvas.height = 180;

    const draw = () => {
      if (video.readyState >= 2) {
        ctx.save();
        // Mirror the preview to match the user's perspective
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();
      }
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafRef.current);
    };
  }, [showWebcam, isTracking, videoRef]);

  if (!showWebcam || !isTracking) return null;

  return (
    <div className="webcam-preview" id="webcam-preview">
      <canvas ref={previewRef} className="webcam-canvas" />
      <div className="webcam-label">Live</div>
    </div>
  );
}
