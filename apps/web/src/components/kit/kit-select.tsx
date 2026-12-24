import type { ReactNode } from "react";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const NONE = "__none";

export interface KitSelectOption {
  value: string;
  label: ReactNode;
}

/**
 * A picker for one of the account's brands, taste sessions or boards, with
 * a "none" entry first. `value` null is none.
 */
export const KitSelect = ({
  id,
  value,
  onChange,
  options,
  noneLabel,
  disabled,
}: {
  id: string;
  value: string | null;
  onChange: (value: string | null) => void;
  options: readonly KitSelectOption[];
  noneLabel: ReactNode;
  disabled?: boolean;
}) => {
  const selected = options.find((option) => option.value === value);
  return (
    <Select
      value={selected ? selected.value : NONE}
      disabled={disabled}
      onValueChange={(next) => {
        if (next) {
          onChange(next === NONE ? null : next);
        }
      }}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue>{selected ? selected.label : noneLabel}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value={NONE}>{noneLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
};

/** A stored timestamp as a date, in UTC so server and browser agree. */
export const kitDate = (time: number, locale: string) =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(time);
