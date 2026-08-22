/**
 * GestureCanvas — the core rendering surface for AirInk.
 *
 * Runs a requestAnimationFrame loop that:
 *   1. Reads the fast `trackingState` (no React re-render)
 *   2. Converts screen coordinates into PDF document space (inverse matrix transform)
 *   3. Draws a cursor dot at the current index finger position
 *   4. When in 'draw' mode, accumulates points into active stroke with Z-depth pressure sensitivity
 *   5. When in 'erase' mode, uses `destination-out` composite to erase
 *   6. When 'wave' (clear) is detected, clears current page strokes
 *   7. Replays current page completed strokes from Zustand store
 *   8. When 'fist' (dictate) is detected, shows radial gesture menu
 */

import { useEffect, useRef, useCallback } from 'react';
import { useAppStore, trackingState } from '../store/appStore';
import { screenToDocumentCoords, documentToScreenCoords, calculatePressureWidth } from '../utils/math';
import type { Point, ActiveStroke, StrokeAnnotation, ToolMode } from '../types';

type GestureCanvasProps = {
  width: number;
  height: number;
};

function uuid(): string {
  return crypto.randomUUID();
}

/* ─── Radial Menu Config ─── */

const MENU_COLORS = [
  { color: '#ff6b35', label: 'Orange' },
  { color: '#f72585', label: 'Pink' },
  { color: '#7209b7', label: 'Purple' },
  { color: '#4cc9f0', label: 'Cyan' },
  { color: '#06d6a0', label: 'Mint' },
  { color: '#ffd166', label: 'Gold' },
  { color: '#ef476f', label: 'Red' },
  { color: '#ffffff', label: 'White' },
];

const MENU_TOOLS = [
  { id: 'pen-thin', label: '1px', width: 1 },
  { id: 'pen-med', label: '3px', width: 3 },
  { id: 'pen-thick', label: '6px', width: 6 },
  { id: 'pen-bold', label: '10px', width: 10 },
];

const MENU_RADIUS = 90;
const MENU_ITEM_RADIUS = 18;
const MENU_HOVER_DIST = 40;
const MENU_TIMEOUT = 3000;

type MenuState = {
  active: boolean;
  center: Point;
  openedAt: number;
  hoveredIndex: number;
  ring: 'colors' | 'widths';
};

/** Helper: commit a stroke to the store */
function commitStroke(
  stroke: ActiveStroke,
  addStroke: (s: StrokeAnnotation) => void,
) {
  if (stroke.points.length >= 3) {
    addStroke({
      id: uuid(),
      type: 'stroke',
      points: stroke.points,
      color: stroke.color,
      width: stroke.width,
      timestamp: Date.now(),
    });
  }
}

export default function GestureCanvas({ width, height }: GestureCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const activeStrokeRef = useRef<ActiveStroke | null>(null);
  const prevModeRef = useRef<ToolMode>('move');
  const lastClearTime = useRef(0);
  const drawStartPos = useRef<Point | null>(null);
  const isDrawingActive = useRef(false);
  const hadHandLastFrame = useRef(false);

  const menuRef = useRef<MenuState>({
    active: false,
    center: { x: 0, y: 0 },
    openedAt: 0,
    hoveredIndex: -1,
    ring: 'colors',
  });

  const addStroke = useAppStore((s) => s.addStroke);
  const clearStrokes = useAppStore((s) => s.clearStrokes);

  /**
   * Draw a single stroke as quadratic Bézier curves through rolling midpoints,
   * applying document-to-screen matrix transform.
   */
  const drawStroke = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      docPoints: Point[],
      color: string,
      lineWidth: number,
      scale: number,
      panX: number,
      panY: number,
      isEraser = false,
    ) => {
      if (docPoints.length < 2) return;

      // Transform document space points to current screen space
      const screenPoints = docPoints.map((pt) =>
        documentToScreenCoords(pt, scale, panX, panY),
      );

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = lineWidth * scale; // scale line width with zoom

      if (isEraser) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = color;
      }

      ctx.beginPath();
      ctx.moveTo(screenPoints[0].x, screenPoints[0].y);

      if (screenPoints.length === 2) {
        ctx.lineTo(screenPoints[1].x, screenPoints[1].y);
      } else {
        for (let i = 1; i < screenPoints.length - 1; i++) {
          const midX = (screenPoints[i].x + screenPoints[i + 1].x) / 2;
          const midY = (screenPoints[i].y + screenPoints[i + 1].y) / 2;
          ctx.quadraticCurveTo(screenPoints[i].x, screenPoints[i].y, midX, midY);
        }
        const last = screenPoints[screenPoints.length - 1];
        ctx.lineTo(last.x, last.y);
      }

      ctx.stroke();
      ctx.restore();
    },
    [],
  );

  /** Draw the cursor indicator at the current finger position. */
  const drawCursor = useCallback(
    (ctx: CanvasRenderingContext2D, pos: Point, mode: ToolMode) => {
      ctx.save();

      const radius = mode === 'erase' ? 16 : 8;
      const color =
        mode === 'draw' ? '#ff6b35'
        : mode === 'erase' ? '#ff3b5c'
        : mode === 'dictate' ? '#5ce1e6'
        : 'rgba(255,255,255,0.6)';

      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius + 6, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.restore();
    },
    [],
  );

  /** Draw the radial gesture menu */
  const drawRadialMenu = useCallback(
    (ctx: CanvasRenderingContext2D, menu: MenuState, cursorPos: Point | null) => {
      if (!menu.active) return;

      const { center } = menu;
      const items = menu.ring === 'colors' ? MENU_COLORS : MENU_TOOLS;
      const angleStep = (Math.PI * 2) / items.length;

      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();

      ctx.save();
      ctx.font = '600 11px "Syne", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillText(
        menu.ring === 'colors' ? 'SELECT COLOR' : 'SELECT WIDTH',
        center.x,
        center.y - 14,
      );
      ctx.font = '400 10px "Instrument Sans", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillText('pinch to select · palm to switch ring', center.x, center.y + 6);
      ctx.restore();

      let hoveredIdx = -1;
      if (cursorPos) {
        for (let i = 0; i < items.length; i++) {
          const angle = angleStep * i - Math.PI / 2;
          const ix = center.x + Math.cos(angle) * MENU_RADIUS;
          const iy = center.y + Math.sin(angle) * MENU_RADIUS;
          const dx = cursorPos.x - ix;
          const dy = cursorPos.y - iy;
          if (Math.sqrt(dx * dx + dy * dy) < MENU_HOVER_DIST) {
            hoveredIdx = i;
            break;
          }
        }
      }
      menu.hoveredIndex = hoveredIdx;

      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(center.x, center.y, MENU_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      for (let i = 0; i < items.length; i++) {
        const angle = angleStep * i - Math.PI / 2;
        const ix = center.x + Math.cos(angle) * MENU_RADIUS;
        const iy = center.y + Math.sin(angle) * MENU_RADIUS;
        const isHovered = i === hoveredIdx;
        const r = isHovered ? MENU_ITEM_RADIUS + 6 : MENU_ITEM_RADIUS;

        ctx.save();

        if (menu.ring === 'colors') {
          const item = items[i] as (typeof MENU_COLORS)[number];
          if (isHovered) {
            ctx.shadowColor = item.color;
            ctx.shadowBlur = 20;
          }

          ctx.beginPath();
          ctx.arc(ix, iy, r, 0, Math.PI * 2);
          ctx.fillStyle = item.color;
          ctx.fill();

          ctx.strokeStyle = isHovered ? '#ffffff' : 'rgba(255,255,255,0.2)';
          ctx.lineWidth = isHovered ? 2.5 : 1;
          ctx.stroke();

          if (isHovered) {
            ctx.shadowBlur = 0;
            ctx.font = '500 10px "Instrument Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#ffffff';
            ctx.fillText(item.label, ix, iy + r + 14);
          }
        } else {
          const item = items[i] as (typeof MENU_TOOLS)[number];

          ctx.beginPath();
          ctx.arc(ix, iy, r, 0, Math.PI * 2);
          ctx.fillStyle = isHovered ? 'rgba(255,107,53,0.3)' : 'rgba(255,255,255,0.08)';
          ctx.fill();
          ctx.strokeStyle = isHovered ? '#ff6b35' : 'rgba(255,255,255,0.15)';
          ctx.lineWidth = isHovered ? 2 : 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(ix, iy, item.width / 2 + 1, 0, Math.PI * 2);
          ctx.fillStyle = isHovered ? '#ff6b35' : 'rgba(255,255,255,0.6)';
          ctx.fill();

          ctx.font = '500 10px "Instrument Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = isHovered ? '#ffffff' : 'rgba(255,255,255,0.4)';
          ctx.fillText(item.label, ix, iy + r + 14);
        }

        ctx.restore();
      }

      const elapsed = Date.now() - menu.openedAt;
      const progress = Math.min(elapsed / MENU_TIMEOUT, 1);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(center.x, center.y, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - progress));
      ctx.stroke();
      ctx.restore();
    },
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const loop = () => {
      const { indexTip, mode } = trackingState;
      const storeState = useAppStore.getState();
      const { scale, panX, panY } = storeState;
      const currentStrokes = storeState.getCurrentStrokes();
      const menu = menuRef.current;

      ctx.clearRect(0, 0, width, height);

      // 1. Replay current page completed strokes in document space
      for (const stroke of currentStrokes) {
        drawStroke(
          ctx,
          stroke.points,
          stroke.color,
          stroke.width,
          scale,
          panX,
          panY,
        );
      }

      // Hand disappeared while drawing -> commit active stroke
      if (hadHandLastFrame.current && !indexTip) {
        if (activeStrokeRef.current) {
          commitStroke(activeStrokeRef.current, addStroke);
          activeStrokeRef.current = null;
        }
        drawStartPos.current = null;
        isDrawingActive.current = false;
      }
      hadHandLastFrame.current = !!indexTip;

      // 2. Handle mode transitions
      if (mode !== prevModeRef.current) {
        if (
          (prevModeRef.current === 'draw' || prevModeRef.current === 'erase') &&
          activeStrokeRef.current
        ) {
          commitStroke(activeStrokeRef.current, addStroke);
          activeStrokeRef.current = null;
        }
        drawStartPos.current = null;
        isDrawingActive.current = false;

        // Wave -> clear page strokes
        if (mode === 'clear') {
          const now = Date.now();
          if (now - lastClearTime.current > 1000) {
            clearStrokes();
            lastClearTime.current = now;
          }
        }

        // Fist -> open radial menu
        if (mode === 'dictate' && indexTip && !menu.active) {
          menu.active = true;
          menu.center = { x: indexTip.x, y: indexTip.y };
          menu.openedAt = Date.now();
          menu.hoveredIndex = -1;
          menu.ring = 'colors';
        }

        prevModeRef.current = mode;
      }

      // Radial Menu Logic
      if (menu.active) {
        if (Date.now() - menu.openedAt > MENU_TIMEOUT) {
          menu.active = false;
        }

        if (mode === 'draw' && menu.hoveredIndex >= 0) {
          if (menu.ring === 'colors') {
            const selected = MENU_COLORS[menu.hoveredIndex];
            useAppStore.getState().setStrokeColor(selected.color);
          } else {
            const selected = MENU_TOOLS[menu.hoveredIndex];
            useAppStore.getState().setStrokeWidth(selected.width);
          }
          menu.active = false;
          drawStartPos.current = null;
          isDrawingActive.current = false;
          activeStrokeRef.current = null;
        }

        if (mode === 'move' && menu.active) {
          if (prevModeRef.current !== 'move') {
            menu.ring = menu.ring === 'colors' ? 'widths' : 'colors';
            menu.openedAt = Date.now();
          }
        }

        drawRadialMenu(ctx, menu, indexTip);

        if (indexTip) {
          drawCursor(ctx, indexTip, 'dictate');
        }

        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      // 3. If hand detected, do drawing in Document Space using inverse matrix transform
      if (indexTip) {
        // Convert screen pixel position to Document Space coordinates
        const docPos = screenToDocumentCoords(indexTip, scale, panX, panY);

        // Dynamic stroke width with Z-depth pressure sensitivity
        const pressureWidth = calculatePressureWidth(storeState.strokeWidth, indexTip.z);

        if (mode === 'draw' || mode === 'erase') {
          const DEAD_ZONE = 5;

          if (!drawStartPos.current) {
            drawStartPos.current = { x: indexTip.x, y: indexTip.y };
          } else if (!isDrawingActive.current) {
            const dx = indexTip.x - drawStartPos.current.x;
            const dy = indexTip.y - drawStartPos.current.y;
            if (Math.sqrt(dx * dx + dy * dy) >= DEAD_ZONE) {
              isDrawingActive.current = true;
              const startDocPos = screenToDocumentCoords(drawStartPos.current, scale, panX, panY);
              activeStrokeRef.current = {
                points: [{ ...startDocPos }, { ...docPos }],
                color: mode === 'erase' ? '#000000' : storeState.strokeColor,
                width: mode === 'erase' ? 24 : pressureWidth,
              };
            }
          } else if (activeStrokeRef.current) {
            activeStrokeRef.current.points.push({ ...docPos });
          }

          // Render active stroke
          if (activeStrokeRef.current && activeStrokeRef.current.points.length >= 2) {
            drawStroke(
              ctx,
              activeStrokeRef.current.points,
              activeStrokeRef.current.color,
              activeStrokeRef.current.width,
              scale,
              panX,
              panY,
              mode === 'erase',
            );
          }
        }

        // Always draw cursor at screen position
        drawCursor(ctx, indexTip, mode);
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
    };
  }, [width, height, drawStroke, drawCursor, drawRadialMenu, addStroke, clearStrokes]);

  return (
    <canvas
      ref={canvasRef}
      id="gesture-canvas"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: `${width}px`,
        height: `${height}px`,
        zIndex: 10,
        cursor: 'none',
      }}
    />
  );
}
