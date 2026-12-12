import type { ReactNode } from 'react';
import type { AlertSeverity, Family } from '../../types/warehouse';
import { FAMILY_TEXT_COLORS } from '../../data/constants';

type Tone = 'sky' | 'emerald' | 'amber' | 'rose' | 'slate' | 'violet';

const TONES: Record<Tone, string> = {
  sky: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  amber: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  rose: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  slate: 'border-slate-700 bg-slate-800/60 text-slate-300',
  violet: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
};

export function Badge({
  tone = 'slate',
  children,
  className = '',
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-4 ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function FamilyBadge({ family }: { family: Family }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium leading-4 ${FAMILY_TEXT_COLORS[family]}`}
    >
      {family}
    </span>
  );
}

export function SeverityDot({ severity }: { severity: AlertSeverity }) {
  const color =
    severity === 'crit'
      ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)]'
      : severity === 'warn'
        ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
        : 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.7)]';
  return <span className={`inline-block h-1.5 w-1.5 rounded-full ${color}`} />;
}
