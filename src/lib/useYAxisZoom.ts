import { useCallback, useEffect, useRef, useState } from 'react';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 25;

function clampZoom(z: number): number {
  if (!Number.isFinite(z)) return 1;
  const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  return Math.abs(clamped - 1) < 0.04 ? 1 : clamped;
}

/**
 * Provides Y-axis-only zoom for a column chart:
 * - Ctrl/Cmd + mouse wheel (and laptop trackpad pinch)
 * - Two-finger touch pinch on phones/tablets (does not zoom page or X-axis)
 * - Double-click / reset button returns to 1x auto-fit
 */
export function useYAxisZoom() {
  const [yZoom, setYZoom] = useState(1);
  const [plotEl, setPlotEl] = useState<HTMLDivElement | null>(null);
  const zoomRef = useRef(1);
  zoomRef.current = yZoom;

  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const lastPinchEndRef = useRef(0);

  const resetZoom = useCallback(() => {
    setYZoom(1);
  }, []);

  const stepZoom = useCallback((factor: number) => {
    setYZoom((cur) => clampZoom(cur * factor));
  }, []);

  const recentlyPinched = useCallback(() => {
    return pinchRef.current !== null || Date.now() - lastPinchEndRef.current < 320;
  }, []);

  useEffect(() => {
    if (!plotEl) return;

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
      const factor = Math.exp(-e.deltaY * 0.006);
      setYZoom((cur) => clampZoom(cur * factor));
    };

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        if (dist > 8) {
          pinchRef.current = { startDist: dist, startZoom: zoomRef.current };
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchRef.current) {
        e.preventDefault();
        e.stopPropagation();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        if (dist > 8 && pinchRef.current.startDist > 8) {
          const ratio = dist / pinchRef.current.startDist;
          setYZoom(clampZoom(pinchRef.current.startZoom * ratio));
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinchRef.current && e.touches.length < 2) {
        pinchRef.current = null;
        lastPinchEndRef.current = Date.now();
      }
    };

    plotEl.addEventListener('wheel', onWheel, { passive: false });
    plotEl.addEventListener('touchstart', onTouchStart, { passive: true });
    plotEl.addEventListener('touchmove', onTouchMove, { passive: false });
    plotEl.addEventListener('touchend', onTouchEnd, { passive: true });
    plotEl.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      plotEl.removeEventListener('wheel', onWheel);
      plotEl.removeEventListener('touchstart', onTouchStart);
      plotEl.removeEventListener('touchmove', onTouchMove);
      plotEl.removeEventListener('touchend', onTouchEnd);
      plotEl.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [plotEl]);

  return {
    yZoom,
    isZoomed: Math.abs(yZoom - 1) >= 0.04,
    setPlotRef: setPlotEl,
    resetZoom,
    stepZoom,
    recentlyPinched,
  };
}
