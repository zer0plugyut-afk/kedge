"use client";
import {
  Anchor, ArrowDown, ArrowLeft, ArrowRight, ArrowSquareOut, ArrowUp, ArrowsClockwise, ArrowsLeftRight, Binoculars, BookOpenText, Broadcast,
  CaretDown, ChartLineUp, Check, CheckCircle, Clock, ClockCounterClockwise, Coins, Copy, Crosshair, CurrencyCircleDollar, Drop, Eye, Flask,
  Gauge, Gear, House, Info, Key, Lightning, List, ListChecks, Lock, LockOpen, Moon, Pause, Play, Plug, Plus, Pulse, Robot, ShieldCheck,
  ShieldWarning, SignOut, SlidersHorizontal, Stack, Stop, Sun, Trash, TrendDown, TrendUp, Wallet, Warning, X, XCircle,
  type Icon as PIcon,
} from "@phosphor-icons/react";

const MAP = {
  home: House, overview: Gauge, position: ChartLineUp, guard: ShieldCheck, log: ListChecks, replay: ClockCounterClockwise, backtest: Flask,
  phoenix: Binoculars, docs: BookOpenText, faucet: Drop, list: List, settings: Gear, sliders: SlidersHorizontal, anchor: Anchor,
  plus: Plus, check: Check, "check-circle": CheckCircle, x: X, "x-circle": XCircle, "arrow-left": ArrowLeft, "arrow-right": ArrowRight,
  up: ArrowUp, down: ArrowDown, "trend-up": TrendUp, "trend-down": TrendDown, external: ArrowSquareOut, copy: Copy, eye: Eye, lock: Lock,
  unlock: LockOpen, key: Key, shield: ShieldCheck, "shield-warn": ShieldWarning, wallet: Wallet, logout: SignOut, clock: Clock,
  refresh: ArrowsClockwise, trash: Trash, info: Info, caret: CaretDown, bridge: ArrowsLeftRight, dollar: CurrencyCircleDollar, coins: Coins,
  sun: Sun, moon: Moon, stack: Stack, bolt: Lightning, warning: Warning, play: Play, pause: Pause, stop: Stop, plug: Plug, pulse: Pulse,
  robot: Robot, target: Crosshair, live: Broadcast,
} satisfies Record<string, PIcon>;

export type IconName = keyof typeof MAP;

/** Phosphor icons, regular weight, behind Kite's Icon API. */
export function Icon({ name, size = 20, className = "", weight = "regular" }: { name: IconName; size?: number; className?: string; weight?: "regular" | "bold" | "fill" | "duotone" }) {
  const C = MAP[name];
  return <C size={size} weight={weight} className={`shrink-0 ${className}`} aria-hidden="true" />;
}
