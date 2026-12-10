"use client";

import { useId, type Ref } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export function PeopleSelect<Value extends string>({ label, options, value, onChange, disabled, inline, triggerRef }: {
  label: string;
  options: ReadonlyArray<{ value: Value; label: string }>;
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean;
  inline?: boolean;
  triggerRef?: Ref<HTMLButtonElement>;
}) {
  const labelId = useId();

  return (
    <div className={cn("min-w-0 text-sm", inline ? "flex items-center gap-2" : "grid gap-2 font-medium")}>
      <span id={labelId}>{label}</span>
      <Select items={options} value={value} disabled={disabled} onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next);
      }}>
        <SelectTrigger ref={triggerRef} aria-labelledby={labelId} className={cn(
          "min-h-11 w-full min-w-0 gap-3 px-3 font-normal text-foreground",
          inline && "w-28 shrink-0",
        )}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="start" alignItemWithTrigger={false} sideOffset={6} className="radar-dialog min-w-0 p-1">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} className="min-h-11 py-2 pr-8 pl-2.5">
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
