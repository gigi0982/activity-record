'use client';

import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';

export function SignaturePad({
  value,
  onChange,
  resetKey,
}: {
  value: string;
  onChange: (value: string) => void;
  /** 簽署的內容。簽到一半內容變了（另一個分頁改的），這一筆作廢。 */
  resetKey?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef({ x: 0, y: 0 });
  // 清除後累積的筆跡長度：只點一下沒有畫線，canvas 仍是空白，不能算完成簽名。
  const inkRef = useRef(0);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = false;

    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111827';

    if (!value) {
      inkRef.current = 0;
      ctx.clearRect(0, 0, rect.width, rect.height);
      return;
    }

    const image = new Image();
    image.onload = () => {
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.drawImage(image, 0, 0, rect.width, rect.height);
      // 改版前只點一下也會存成簽名：載入後整張沒有任何筆跡就清掉，要重簽。
      if (canvas.width && canvas.height) {
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        if (!pixels.some((alpha, index) => index % 4 === 3 && alpha > 0)) onChangeRef.current('');
      }
    };
    image.src = value;
    // 值已經換掉時，舊圖晚到的 onload 不能蓋到新簽名上。
    return () => {
      image.onload = null;
    };
  }, [value, resetKey]);

  function getPoint(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const point = getPoint(event);
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    lastPointRef.current = point;
    canvas.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const point = getPoint(event);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    inkRef.current += Math.hypot(point.x - lastPointRef.current.x, point.y - lastPointRef.current.y);
    lastPointRef.current = point;
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.releasePointerCapture(event.pointerId);
    if (!value && inkRef.current < 10) return;
    onChange(canvas.toDataURL('image/png'));
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    inkRef.current = 0;
    onChange('');
  }

  return (
    <div className="rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-3">
      <canvas
        ref={canvasRef}
        className="h-48 w-full touch-none rounded-xl bg-white"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      />
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="text-xs text-gray-500">請直接在上方簽名；若要重簽可清除後再寫。</div>
        <button
          type="button"
          onClick={clearSignature}
          className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          清除簽名
        </button>
      </div>
    </div>
  );
}
