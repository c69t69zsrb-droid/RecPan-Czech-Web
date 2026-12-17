import { useState, useEffect, useRef } from "react";
import { animate } from "framer-motion";

// ── Live counter configuration ──────────────────────────────
// Counter starts at exactly 37.5 t at START_DATE (Czech local time).
// Increases continuously at 1 tonne per hour during operating hours.
// Operating hours: Mon–Fri, 07:00–21:00 (Europe/Prague).
// Outside operating hours (nights & weekends): value stays fixed.
const START_DATE = "2026-09-25 22:42";
const BASE_TONNES = 37.5;

// ── Pause windows ───────────────────────────────────────────
// Inside a pause window the displayed value stays frozen at its value at the
// window start. Paused periods do not count as operating time, so when a
// window ends the counter continues from the same value (it does not jump
// forward). The current pause runs until 1 Feb 2027.
const PAUSE_WINDOWS = [
  ["2026-10-17 12:00", "2026-11-16 12:00"],
  ["2026-12-17 11:25", "2027-02-01 00:00"],
];

function parsePragueDate(str) {
  const [datePart, timePart] = str.split(" ");
  const [y, mo, d] = datePart.split("-").map(Number);
  const [h, mi] = timePart.split(":").map(Number);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Prague", hour: "2-digit", day: "2-digit", hour12: false,
  });
  const toParts = (date) => {
    const p = {};
    fmt.formatToParts(date).forEach((x) => { if (x.type !== "literal") p[x.type] = x.value; });
    return p;
  };
  // Try CET (UTC+1)
  const cet = new Date(Date.UTC(y, mo - 1, d, h - 1, mi));
  const cp = toParts(cet);
  if (parseInt(cp.hour, 10) % 24 === h && parseInt(cp.day, 10) === d) return cet;
  // Otherwise CEST (UTC+2)
  return new Date(Date.UTC(y, mo - 1, d, h - 2, mi));
}

function getPragueParts(date) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Prague", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const p = {};
  fmt.formatToParts(date).forEach((x) => { if (x.type !== "literal") p[x.type] = x.value; });
  return {
    weekday: p.weekday,
    hour: parseInt(p.hour, 10) % 24,
    minute: parseInt(p.minute, 10),
  };
}

function calculateTonnes() {
  const start = parsePragueDate(START_DATE).getTime();
  const now = Date.now();
  if (start > now) return BASE_TONNES;
  const windows = PAUSE_WINDOWS.map(([from, to]) => [
    parsePragueDate(from).getTime(),
    parsePragueDate(to).getTime(),
  ]);
  const HOUR = 3600000;
  let operatingMs = 0;
  let cursor = start;
  while (cursor < now) {
    // Skip paused windows entirely (no operating time is counted inside them).
    const paused = windows.find(([from, to]) => cursor >= from && cursor < to);
    if (paused) {
      cursor = Math.min(paused[1], now);
      continue;
    }
    const parts = getPragueParts(new Date(cursor));
    const isOperating = parts.weekday !== "Sat" && parts.weekday !== "Sun" && parts.hour >= 7 && parts.hour < 21;
    const msToNextHour = (60 - parts.minute) * 60000;
    if (isOperating) {
      const nextPause = windows.find(([from]) => from > cursor);
      const segmentEnd = Math.min(cursor + msToNextHour, now, nextPause ? nextPause[0] : Infinity);
      operatingMs += segmentEnd - cursor;
      cursor = segmentEnd;
    } else {
      cursor += msToNextHour;
    }
  }
  return BASE_TONNES + operatingMs / HOUR;
}

export function useTonnesCounter() {
  const [displayValue, setDisplayValue] = useState(0);
  const displayRef = useRef(0);

  useEffect(() => {
    let controls;
    let interval;
    const startContinuous = () => {
      interval = setInterval(() => {
        const val = calculateTonnes();
        displayRef.current = val;
        setDisplayValue(val);
      }, 200);
    };
    const target = calculateTonnes();
    controls = animate(0, target, {
      duration: 1.5,
      ease: "easeOut",
      onUpdate: (v) => {
        displayRef.current = v;
        setDisplayValue(v);
      },
      onComplete: startContinuous,
    });
    return () => {
      if (controls) controls.stop();
      if (interval) clearInterval(interval);
    };
  }, []);

  return displayValue;
}