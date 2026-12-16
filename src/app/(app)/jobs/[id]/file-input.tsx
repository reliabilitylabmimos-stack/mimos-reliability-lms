"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";

/** File picker with drag-and-drop and a camera button (opens the rear camera on phones/tablets). */
export function FileDrop({
  accept,
  onFiles,
  disabled,
  label,
  multiple = true,
}: {
  accept: string;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  label: string;
  multiple?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (list: FileList | null) => {
    if (list?.length) onFiles([...list]);
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) take(e.dataTransfer.files);
      }}
      className={cn("rounded-md border-2 border-dashed border-border p-4 text-center text-sm", over && "border-primary bg-blue-50")}
    >
      <p className="mb-2 text-muted-foreground">{label}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" disabled={disabled} onClick={() => camRef.current?.click()}>
          Take photo
        </Button>
        <Button type="button" variant="outline" disabled={disabled} onClick={() => fileRef.current?.click()}>
          Choose file
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        data-testid="file-input"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={camRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
