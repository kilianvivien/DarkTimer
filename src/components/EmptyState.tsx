import type { LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  className?: string;
  action?: React.ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  subtitle,
  className,
  action,
}: EmptyStateProps) {
  return (
    <div className={cn('panel mx-auto w-full px-6 py-12 text-center', className)}>
      <Icon size={32} strokeWidth={1.5} className="mx-auto text-accent-red" />
      <p className="mt-4 text-lg font-bold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm leading-relaxed text-ui-gray">{subtitle}</p>
      {action ? <div className="mt-6 flex justify-center">{action}</div> : null}
    </div>
  );
}
