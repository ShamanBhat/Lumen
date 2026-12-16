import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Address } from '@/lib/types';
import { cn, colorFor, initials } from '@/lib/utils';

export const modKey = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl+';

export function IconButton({
  label,
  shortcut,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; shortcut?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label}  ${shortcut}` : label}
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-40 [&_svg]:h-4 [&_svg]:w-4',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Button({
  variant = 'secondary',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-all active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-3.5 [&_svg]:w-3.5',
        variant === 'primary' && 'bg-accent text-accent-fg shadow-sm hover:brightness-110',
        variant === 'secondary' && 'border border-border bg-elevated text-fg shadow-sm hover:bg-hover',
        variant === 'ghost' && 'text-muted hover:bg-hover hover:text-fg',
        variant === 'danger' && 'bg-danger text-white hover:brightness-110',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-5 items-center justify-center rounded border border-border bg-surface px-1 font-sans text-[11px] leading-[18px] text-subtle">
      {children}
    </kbd>
  );
}

export function Avatar({ address, size = 32 }: { address: Address; size?: number }) {
  return (
    <div
      style={{ width: size, height: size, background: colorFor(address.email), fontSize: size * 0.38 }}
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white"
    >
      {initials(address)}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn('h-4 w-4 animate-spin', className)} />;
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('h-6 w-6', className)} aria-hidden>
      <defs>
        <linearGradient id="lumen-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c5cff" />
          <stop offset="0.55" stopColor="#2383e2" />
          <stop offset="1" stopColor="#2fd0c4" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#lumen-g)" />
      <path d="M8 11.5 16 17l8-5.5" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="7" y="9" width="18" height="14" rx="3" stroke="#fff" strokeWidth="2.2" fill="none" />
    </svg>
  );
}
