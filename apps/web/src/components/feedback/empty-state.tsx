import { t } from '@/lib/i18n/t';

type Props = {
  title?: string;
  body?: string;
};

export function EmptyState({
  title = t('empty.default.title'),
  body = t('empty.default.body'),
}: Props) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-border bg-muted/40 p-6">
      <h2 className="font-display text-xl text-foreground">{title}</h2>
      <p className="text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
