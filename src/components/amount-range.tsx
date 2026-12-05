import { useCallback, useRef, type CSSProperties } from "react";

/**
 * Range control that tracks horizontal finger position even when the drag
 * goes diagonal — native range inputs often drop the gesture on mobile.
 */
export function AmountRange({
  value,
  min,
  max,
  step,
  "aria-label": ariaLabel,
  onChange,
  className = "",
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  "aria-label": string;
  onChange: (value: number) => void;
  className?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const fill = max > min ? ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100 : 0;

  const valueFromClientX = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track) return value;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return value;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const raw = min + ratio * (max - min);
      const stepped = Math.round(raw / step) * step;
      return Math.min(max, Math.max(min, stepped));
    },
    [max, min, step, value],
  );

  function startDrag(clientX: number, target: HTMLElement, pointerId: number) {
    draggingRef.current = true;
    target.setPointerCapture?.(pointerId);
    onChange(valueFromClientX(clientX));
  }

  function moveDrag(clientX: number) {
    if (!draggingRef.current) return;
    onChange(valueFromClientX(clientX));
  }

  function endDrag(target: HTMLElement, pointerId: number) {
    draggingRef.current = false;
    if (target.hasPointerCapture?.(pointerId)) {
      target.releasePointerCapture(pointerId);
    }
  }

  return (
    <div
      ref={trackRef}
      className={`amount-range ${className}`.trim()}
      style={
        {
          ["--amount-range-fill"]: `linear-gradient(90deg, #ff9a2e 0%, #ee3d96 ${fill}%, #e8e8ed ${fill}%)`,
        } as CSSProperties
      }
      onPointerDown={(event) => {
        if (event.button !== 0 && event.pointerType === "mouse") return;
        event.preventDefault();
        startDrag(event.clientX, event.currentTarget, event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!draggingRef.current) return;
        event.preventDefault();
        moveDrag(event.clientX);
      }}
      onPointerUp={(event) => endDrag(event.currentTarget, event.pointerId)}
      onPointerCancel={(event) => endDrag(event.currentTarget, event.pointerId)}
    >
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        aria-label={ariaLabel}
        onChange={(event) => onChange(Number(event.target.value))}
        className="amount-range-input"
      />
      <span className="amount-range-thumb" style={{ left: `${fill}%` }} aria-hidden="true" />
    </div>
  );
}
