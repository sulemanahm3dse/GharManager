import { APP_NAME } from '@/config/constants';
import { cn } from '@/lib/utils';

type Props = {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
};

const ICON_SIZES = {
  sm: 'h-6 w-6',
  md: 'h-7 w-7',
  lg: 'h-9 w-9',
};

const TEXT_SIZES = {
  sm: 'text-lg',
  md: 'text-xl',
  lg: 'text-2xl',
};

export function BrandLogo({ className, size = 'md' }: Props) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 font-display font-semibold tracking-tight text-foreground', className)}>
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm',
          ICON_SIZES[size],
        )}
        aria-hidden
      >
        <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5.5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h10A1.5 1.5 0 0 0 18.5 19V9.5" />
          <path d="M9.5 14.5h5" />
          <path d="M9.5 17.5h3" />
        </svg>
      </span>
      <span className={TEXT_SIZES[size]}>{APP_NAME}</span>
    </span>
  );
}
