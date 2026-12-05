/*
 * Rare UI (https://rareui.com) - duration-picker bileşeninden uyarlandı.
 * Copyright (c) 2026 Swami Malode. Lisans: MIT + Commons Clause + Attribution.
 * Değişiklikler: flubber, figma-squircle, react-use-measure ve radix-slot bağımlılıkları çıkarıldı (kalem ↔ tik
 * simgesi çapraz geçişle, köşeler yuvarlak köşeyle), `m`, uygulama renkleri, Türkçe etiketler, 44 px dokunma alanı.
 */
"use client";

import { Check, Pencil } from "lucide-react";
import { animate, useMotionValue, useReducedMotion, useSpring, useTransform, useVelocity } from "motion/react";
import { useEffect, useRef, useState, type ComponentProps, type ChangeEvent } from "react";
import { AnimatePresence, m } from "../motion";
import { cn } from "@/lib/cn";

const OPEN_GAP = 8;
const CORNER_RADIUS = 14;
const GAP_SPRING = { stiffness: 200, damping: 28, mass: 1 };
const WIDTH_SPRING = { stiffness: 250, damping: 31 };
const SWAY_SPRING = { stiffness: 200, damping: 24 };
const ERROR_SPRING = { stiffness: 700, damping: 9 };

export type DurationValue = { hours: number; minutes: number };

export type DurationPickerProps = Omit<
  ComponentProps<"div">,
  "onChange" | "defaultValue" | "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart" | "onAnimationEnd"
> & {
  value?: DurationValue;
  defaultValue?: DurationValue;
  onChange?: (value: DurationValue) => void;
  onConfirm?: (value: DurationValue) => void;
  onEditingChange?: (editing: boolean) => void;
  defaultEditing?: boolean;
  maxHours?: number;
  maxMinutes?: number;
  hoursLabel?: string;
  minutesLabel?: string;
  disabled?: boolean;
};

const SEG = "flex h-12 items-center gap-1 bg-[var(--panel-2)]";

function Field({
  value,
  onValueChange,
  max,
  isEditing,
  reduced,
  disabled,
  label,
  swayX,
  inputRef,
}: {
  value: string;
  onValueChange: (v: string) => void;
  max: number;
  isEditing: boolean;
  reduced: boolean;
  disabled?: boolean;
  label: string;
  swayX: ReturnType<typeof useMotionValue<number>>;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const measure = useRef<HTMLSpanElement>(null);
  const [textWidth, setTextWidth] = useState(0);
  const errorX = useSpring(0, ERROR_SPRING);
  const x = useTransform(() => swayX.get() + errorX.get());

  useEffect(() => {
    if (measure.current) setTextWidth(measure.current.offsetWidth);
  }, [value]);

  const change = (e: ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    if (next !== "" && (Number(next) > max || Number(next) < 0)) {
      onValueChange(String(Math.min(max, Math.max(0, Number(next)))));
      if (!reduced) {
        errorX.jump(6);
        errorX.set(0);
      }
      return;
    }
    onValueChange(next);
  };

  const width = isEditing ? 44 : Math.max(textWidth + 12, 22);
  return (
    <>
      <m.input
        ref={inputRef}
        type="number"
        inputMode="numeric"
        aria-label={label}
        value={value}
        onChange={change}
        placeholder={isEditing ? "" : "0"}
        readOnly={!isEditing}
        disabled={disabled}
        tabIndex={isEditing ? 0 : -1}
        style={{ x, width }}
        animate={{ width }}
        transition={reduced ? { duration: 0 } : { type: "spring", ...WIDTH_SPRING }}
        className="h-full bg-transparent text-center font-semibold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <span ref={measure} aria-hidden className="invisible absolute whitespace-pre font-semibold">
        {value || "0"}
      </span>
    </>
  );
}

const clampField = (raw: number, max: number) => Math.min(max, Math.max(0, Math.trunc(raw) || 0));
const fieldText = (v: DurationValue | undefined, f: keyof DurationValue) => (v?.[f] ? String(v[f]) : "");

export function DurationPicker({
  value,
  defaultValue,
  onChange,
  onConfirm,
  onEditingChange,
  defaultEditing = false,
  maxHours = 24,
  maxMinutes = 59,
  hoursLabel = "sa",
  minutesLabel = "dk",
  disabled = false,
  className,
  ...props
}: DurationPickerProps) {
  const isControlled = value !== undefined;
  const [isEditing, setIsEditing] = useState(defaultEditing);
  const [hoursText, setHoursText] = useState(() => fieldText(value ?? defaultValue, "hours"));
  const [minutesText, setMinutesText] = useState(() => fieldText(value ?? defaultValue, "minutes"));

  useEffect(() => {
    if (!isControlled) return;
    if (clampField(Number(hoursText), maxHours) !== clampField(value.hours, maxHours)) setHoursText(fieldText(value, "hours"));
    if (clampField(Number(minutesText), maxMinutes) !== clampField(value.minutes, maxMinutes)) setMinutesText(fieldText(value, "minutes"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isControlled, value?.hours, value?.minutes, maxHours, maxMinutes]);

  const toValue = (h: string, mi: string): DurationValue => ({ hours: clampField(Number(h), maxHours), minutes: clampField(Number(mi), maxMinutes) });

  const reduced = useReducedMotion() ?? false;
  const gap = useSpring(defaultEditing ? OPEN_GAP : 0, GAP_SPRING);
  const openness = (v: number) => Math.min(OPEN_GAP, Math.max(0, v)) / OPEN_GAP;
  const segmentSpacing = useTransform(gap, (v) => `${Math.min(OPEN_GAP, Math.max(0, v)) - (1 - openness(v))}px`);
  const innerRadius = useTransform(gap, (v) => CORNER_RADIUS * openness(v));
  const innerPadRight = useTransform(gap, (v) => `${3 + 9 * openness(v)}px`);
  const innerPadLeft = useTransform(gap, (v) => `${9 * openness(v)}px`);
  const midRadius = useTransform(innerRadius, (r) => `${r}px`);
  const leftSeg = useTransform(innerRadius, (r) => `${CORNER_RADIUS}px ${r}px ${r}px ${CORNER_RADIUS}px`);
  const rightSeg = useTransform(innerRadius, (r) => `${r}px ${CORNER_RADIUS}px ${CORNER_RADIUS}px ${r}px`);
  const swayRaw = useTransform(useVelocity(gap), [-70, 0, 70], [-3, 0, 3], { clamp: true });
  const swayX = useSpring(swayRaw, SWAY_SPRING);
  const hoursRef = useRef<HTMLInputElement>(null);

  const toggle = () => {
    if (disabled) return;
    const next = !isEditing;
    if (reduced) gap.jump(next ? OPEN_GAP : 0);
    else animate(gap, next ? OPEN_GAP : 0, { type: "spring", ...GAP_SPRING });
    setIsEditing(next);
    onEditingChange?.(next);
    if (next) setTimeout(() => hoursRef.current?.focus(), 0);
    else onConfirm?.(toValue(hoursText, minutesText));
  };

  return (
    <m.div
      data-slot="duration-picker"
      data-editing={isEditing || undefined}
      role="group"
      aria-label="Süre"
      className={cn("flex flex-row items-center", disabled && "opacity-50", className)}
      {...props}
    >
      <m.div style={{ borderRadius: leftSeg, paddingRight: innerPadRight }} className={cn(SEG, "pl-3")}>
        <Field
          value={hoursText}
          onValueChange={(t) => {
            setHoursText(t);
            onChange?.(toValue(t, minutesText));
          }}
          max={maxHours}
          isEditing={isEditing}
          reduced={reduced}
          disabled={disabled}
          label="Saat"
          swayX={swayX}
          inputRef={hoursRef}
        />
        <m.span style={{ x: swayX }} className="muted font-semibold">
          {hoursLabel}
        </m.span>
      </m.div>
      <m.div style={{ borderRadius: midRadius, marginLeft: segmentSpacing, paddingLeft: innerPadLeft, paddingRight: innerPadRight }} className={SEG}>
        <Field
          value={minutesText}
          onValueChange={(t) => {
            setMinutesText(t);
            onChange?.(toValue(hoursText, t));
          }}
          max={maxMinutes}
          isEditing={isEditing}
          reduced={reduced}
          disabled={disabled}
          label="Dakika"
          swayX={swayX}
        />
        <m.span style={{ x: swayX }} className="muted font-medium">
          {minutesLabel}
        </m.span>
      </m.div>
      <m.button
        type="button"
        data-slot="duration-picker-toggle"
        onClick={toggle}
        disabled={disabled}
        aria-label={isEditing ? "Süreyi kaydet" : "Süreyi düzenle"}
        style={{ borderRadius: rightSeg, marginLeft: segmentSpacing }}
        className="relative grid h-12 w-12 place-items-center bg-[var(--panel-2)] transition-transform active:scale-90 disabled:active:scale-100"
      >
        <AnimatePresence mode="wait" initial={false}>
          <m.span
            key={isEditing ? "tik" : "kalem"}
            initial={reduced ? false : { opacity: 0, scale: 0.6, rotate: -20 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={reduced ? undefined : { opacity: 0, scale: 0.6, rotate: 20 }}
            transition={{ duration: reduced ? 0 : 0.16 }}
            className="muted grid place-items-center"
          >
            {isEditing ? <Check size={18} strokeWidth={2.75} /> : <Pencil size={16} strokeWidth={2.25} />}
          </m.span>
        </AnimatePresence>
      </m.button>
    </m.div>
  );
}

export default DurationPicker;
