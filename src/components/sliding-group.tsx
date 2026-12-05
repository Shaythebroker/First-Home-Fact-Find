import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

type Box = { x: number; y: number; w: number; h: number };

export function SlidingGroup({
  selection,
  className,
  thumb = "pill",
  children,
  ...rest
}: {
  selection: string | number;
  className?: string;
  thumb?: "pill" | "day";
  children: ReactNode;
} & React.ComponentPropsWithoutRef<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [motion, setMotion] = useState(false);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;

    const measure = () => {
      const selected = root.querySelector<HTMLElement>('[aria-checked="true"], [aria-selected="true"]');
      if (!selected) {
        setBox(null);
        return;
      }
      setBox({
        x: selected.offsetLeft,
        y: selected.offsetTop,
        w: selected.offsetWidth,
        h: selected.offsetHeight,
      });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    const frame = requestAnimationFrame(() => setMotion(true));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [selection]);

  return (
    <div ref={ref} className={className ? `sliding-group ${className}` : "sliding-group"} {...rest}>
      {box ? (
        <span
          className={thumb === "day" ? "slide-thumb slide-thumb-day" : "slide-thumb"}
          data-motion={motion ? "on" : "off"}
          style={{ width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)` }}
          aria-hidden="true"
        />
      ) : null}
      {children}
    </div>
  );
}
