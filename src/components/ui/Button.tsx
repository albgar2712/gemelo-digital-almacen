import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle';
type Size = 'sm' | 'md' | 'icon';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-sky-500 text-slate-950 border-sky-400 hover:bg-sky-400 shadow-[0_8px_24px_-12px_rgba(14,165,233,0.8)]',
  secondary:
    'bg-slate-900/80 text-slate-200 border-slate-700/80 hover:border-slate-500 hover:bg-slate-800/80',
  ghost:
    'bg-transparent text-slate-300 border-transparent hover:bg-slate-800/60 hover:text-white',
  danger:
    'bg-rose-500/10 text-rose-300 border-rose-500/40 hover:bg-rose-500/20 hover:text-rose-200',
  subtle:
    'bg-slate-950/60 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white',
};

const SIZES: Record<Size, string> = {
  sm: 'px-2.5 py-1.5 text-xs gap-1.5',
  md: 'px-3 py-2 text-sm gap-2',
  icon: 'h-8 w-8 justify-center',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  active?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  active = false,
  icon,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={[
        'inline-flex items-center rounded-lg border font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 disabled:cursor-not-allowed disabled:opacity-40',
        VARIANTS[variant],
        SIZES[size],
        active
          ? 'border-sky-400/70 bg-sky-500/15 text-sky-200 shadow-[0_0_0_1px_rgba(56,189,248,0.18)]'
          : '',
        className,
      ].join(' ')}
    >
      {icon}
      {children}
    </button>
  );
}
