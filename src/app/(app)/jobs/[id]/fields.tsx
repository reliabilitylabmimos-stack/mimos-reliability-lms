"use client";

import { useId } from "react";
import { Input, Label, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface UserOption {
  id: string;
  name: string;
  role: string;
}

export function TextField({
  label,
  value,
  onChange,
  type = "text",
  inputMode,
  error,
  className,
  hint,
}: {
  label: string;
  value: string | null;
  onChange: (v: string) => void;
  type?: "text" | "date" | "datetime-local";
  inputMode?: "decimal" | "numeric" | "text";
  error?: string;
  className?: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} inputMode={inputMode} value={value ?? ""} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} />
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
}

/** Numbers stay as text in the form; only digits, one dot and a leading minus are accepted. */
export function NumberField(props: { label: string; value: string; onChange: (v: string) => void; integer?: boolean; className?: string; hint?: string }) {
  const re = props.integer ? /^\d*$/ : /^-?\d*(\.\d*)?$/;
  return (
    <TextField
      {...props}
      inputMode={props.integer ? "numeric" : "decimal"}
      onChange={(v) => {
        if (re.test(v)) props.onChange(v);
      }}
    />
  );
}

export function AreaField({ label, value, onChange, className, rows = 3 }: { label: string; value: string; onChange: (v: string) => void; className?: string; rows?: number }) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
  placeholder = "—",
}: {
  label: string;
  value: T | null;
  onChange: (v: T | null) => void;
  options: { value: T; label: string }[];
  className?: string;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} value={value ?? ""} onChange={(e) => onChange((e.target.value || null) as T | null)}>
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

export function UserField({ label, value, onChange, users, className }: { label: string; value: string | null; onChange: (v: string | null) => void; users: UserOption[]; className?: string }) {
  return <SelectField label={label} value={value} onChange={onChange} options={users.map((u) => ({ value: u.id, label: u.name }))} className={className} />;
}

/** Y / N toggle as on the paper form; tapping the selected value clears it. */
export function YesNo({ label, value, onChange, className }: { label: string; value: boolean | null; onChange: (v: boolean | null) => void; className?: string }) {
  const btn = (v: boolean, text: string) => (
    <button
      type="button"
      aria-pressed={value === v}
      aria-label={`${label}: ${text}`}
      onClick={() => onChange(value === v ? null : v)}
      className={cn(
        "h-10 min-w-12 rounded-md border px-3 text-sm font-semibold",
        value === v ? (v ? "border-green-700 bg-green-700 text-white" : "border-red-700 bg-red-700 text-white") : "border-border bg-background",
      )}
    >
      {text}
    </button>
  );
  return (
    <div className={cn("flex items-center justify-between gap-3 border-b border-border py-2", className)}>
      <span className="text-sm">{label}</span>
      <span className="flex gap-2">
        {btn(true, "Y")}
        {btn(false, "N")}
      </span>
    </div>
  );
}

export function SectionTitle({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <div className="mb-3 mt-2">
      <h3 className="text-base font-semibold">{children}</h3>
      {note && <p className="text-xs font-medium text-purple-700">{note}</p>}
    </div>
  );
}
