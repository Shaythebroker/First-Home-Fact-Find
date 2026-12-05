import { useEffect, useMemo, useRef, useState } from "react";
import { SlidingGroup } from "@/components/sliding-group";

const TIMEZONE = "Australia/Sydney";
const OPEN_MINUTES = 9 * 60;
const CLOSE_MINUTES = 17 * 60;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const QUARTER = 15 * 60 * 1000;

type Slot = { minutes: number; label: string; closed: boolean };

function sydneyKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addDays(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function zonedInstant(key: string, minutes: number): Date {
  const [year, month, day] = key.split("-").map(Number);
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(guess);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const shown = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"));
  return new Date(guess.getTime() - (shown - guess.getTime()));
}

function slotLabel(minutes: number): string {
  const hour24 = Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, "0");
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour = hour24 % 12 || 12;
  return `${hour}:${minute}${suffix}`;
}

/** One hour from now, rounded up to the next 15 minutes. */
function earliestStart(now: number): number {
  return Math.ceil((now + HOUR) / QUARTER) * QUARTER;
}

function slotsFor(key: string, now: number, earliest: number, latest: number): Slot[] {
  const slots: Slot[] = [];
  for (let minutes = OPEN_MINUTES; minutes < CLOSE_MINUTES; minutes += 15) {
    const start = zonedInstant(key, minutes).getTime();
    slots.push({
      minutes,
      label: slotLabel(minutes),
      closed: start < earliest || start > latest,
    });
  }
  return slots;
}

function dayBits(key: string): { name: string; date: string } {
  const instant = zonedInstant(key, 12 * 60);
  return {
    name: new Intl.DateTimeFormat("en-AU", { timeZone: TIMEZONE, weekday: "short" }).format(instant),
    date: new Intl.DateTimeFormat("en-AU", { timeZone: TIMEZONE, day: "numeric" }).format(instant),
  };
}

export function formatBooking(key: string, minutes: number): string {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(zonedInstant(key, minutes));
}

export function BookingCalendar({ onConfirm }: { onConfirm: (when: string) => void }) {
  const now = useMemo(() => Date.now(), []);
  const earliest = earliestStart(now);
  const latest = now + 7 * DAY;
  const days = useMemo(() => {
    const list: string[] = [];
    let key = sydneyKey(new Date(now));
    const last = sydneyKey(new Date(latest));
    while (key <= last) {
      list.push(key);
      key = addDays(key, 1);
    }
    return list;
  }, [now, latest]);
  const openDays = days.filter((key) => slotsFor(key, now, earliest, latest).some((slot) => !slot.closed));
  const [day, setDay] = useState(openDays[0] ?? "");
  const [chosen, setChosen] = useState<number | null>(null);
  const slots = day ? slotsFor(day, now, earliest, latest) : [];
  const picked = chosen === null || !day ? "" : formatBooking(day, chosen);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!picked) return;
    confirmRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [picked]);

  return (
    <section className="booking-calendar" aria-label="Choose a time">
      <p className="text-sm font-semibold">Pick a time</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        The next 7 days. Anything under an hour away is closed.
      </p>
      <SlidingGroup selection={day} thumb="day" className="booking-days" role="listbox" aria-label="Days">
        {days.map((key) => {
          const label = dayBits(key);
          const open = openDays.includes(key);
          return (
            <button
              key={key}
              type="button"
              role="option"
              aria-selected={key === day}
              className="booking-day"
              disabled={!open}
              onClick={() => {
                setDay(key);
                setChosen(null);
              }}
            >
              <span className="booking-day-name choice-label">{label.name}</span>
              <span className="booking-day-date choice-label">{label.date}</span>
            </button>
          );
        })}
      </SlidingGroup>
      {day ? (
        <SlidingGroup selection={chosen ?? ""} className="slot-grid" role="listbox" aria-label="Times">
          {slots.map((slot) => (
            <button
              key={slot.minutes}
              type="button"
              role="option"
              aria-selected={chosen === slot.minutes}
              className="slot"
              disabled={slot.closed}
              onClick={() => setChosen(slot.minutes)}
            >
              <span className="choice-label">{slot.label}</span>
            </button>
          ))}
        </SlidingGroup>
      ) : (
        <p className="mt-3 text-sm text-muted">No times left in the next 7 days.</p>
      )}
      {picked ? (
        <button ref={confirmRef} type="button" className="step-next booking-confirm mt-4" onClick={() => onConfirm(picked)}>
          Confirm {picked}
        </button>
      ) : null}
    </section>
  );
}
