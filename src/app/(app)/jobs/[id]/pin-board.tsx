"use client";

import { useRef } from "react";
import type { TestPointForm } from "@/lib/jis/payload";
import { cn } from "@/lib/utils";

/**
 * Drawing with numbered test-point pins. Tap/click the drawing to add a pin;
 * drag a pin to move it. Positions are stored relative (0..1) so they survive
 * any screen size and print layout.
 */
export function PinBoard({
  src,
  alt,
  pins,
  editable,
  onAdd,
  onMove,
  color,
}: {
  src: string;
  alt: string;
  pins: TestPointForm[];
  editable: boolean;
  onAdd?: (x: number, y: number) => void;
  onMove?: (id: string, x: number, y: number) => void;
  color: "blue" | "red";
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; moved: boolean } | null>(null);

  const rel = (clientX: number, clientY: number) => {
    const r = boxRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (clientY - r.top) / r.height)),
    };
  };

  return (
    <div
      ref={boxRef}
      className={cn("relative w-full select-none overflow-hidden rounded border border-border bg-white", editable && "cursor-crosshair")}
      data-testid="pin-board"
      onClick={(e) => {
        if (!editable || !onAdd) return;
        if ((e.target as HTMLElement).dataset.pin) return;
        const p = rel(e.clientX, e.clientY);
        onAdd(p.x, p.y);
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="block h-auto w-full" draggable={false} />
      {pins.map((p) => (
        <button
          key={p.id}
          type="button"
          data-pin={p.id}
          aria-label={`${p.type}${p.number}`}
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, touchAction: "none" }}
          className={cn(
            "absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white px-1.5 py-0.5 text-xs font-bold text-white shadow",
            color === "blue" ? "bg-blue-700" : "bg-red-700",
            editable ? "cursor-grab" : "cursor-default",
          )}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (!editable) return;
            e.stopPropagation();
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            drag.current = { id: p.id, moved: false };
          }}
          onPointerMove={(e) => {
            if (!drag.current || drag.current.id !== p.id) return;
            drag.current.moved = true;
            const r = rel(e.clientX, e.clientY);
            onMove?.(p.id, r.x, r.y);
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
        >
          {p.type}
          {p.number}
        </button>
      ))}
    </div>
  );
}
