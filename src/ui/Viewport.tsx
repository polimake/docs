"use client";

import * as React from "react";

/**
 * Una capa del tamaño de lo que se ve de la hoja, que no se va al desplazarla: para
 * el buscador y el índice. Va al final del contenedor; no ocupa ni tapa los clics.
 */
export function Viewport({
  containerRef,
  children,
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  children: (size: { width: number; height: number }) => React.ReactNode;
}) {
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  React.useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setSize({ width: container.clientWidth, height: container.clientHeight }));
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef]);
  return (
    <div className="pointer-events-none sticky bottom-0 z-20 h-0">
      <div className="absolute inset-x-0 bottom-0" style={{ height: size.height }}>
        {children(size)}
      </div>
    </div>
  );
}
