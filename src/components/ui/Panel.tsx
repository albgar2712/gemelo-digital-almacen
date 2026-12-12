import type { HTMLAttributes, ReactNode } from 'react';

export function Panel({
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={`rounded-xl border border-slate-800/80 bg-[#0B1120] shadow-panel ${className}`}
    >
      {children}
    </div>
  );
}

export function PanelHeader({
  title,
  subtitle,
  icon,
  actions,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 border-b border-slate-800/80 px-3.5 py-3">
      {icon ? <div className="mt-0.5 text-slate-400">{icon}</div> : null}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-slate-100">{title}</div>
        {subtitle ? (
          <div className="mt-0.5 truncate text-[11px] text-slate-500">{subtitle}</div>
        ) : null}
      </div>
      {actions}
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
      {children}
    </div>
  );
}
