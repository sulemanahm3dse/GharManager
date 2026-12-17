import { t } from '@/lib/i18n/t';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Props = {
  title?: string;
  body?: string;
  action?: React.ReactNode;
};

export function EmptyState({
  title = t('empty.default.title'),
  body = t('empty.default.body'),
  action,
}: Props) {
  return (
    <Card className="border-dashed bg-muted/30 shadow-none">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{body}</CardDescription>
      </CardHeader>
      {action ? <CardContent>{action}</CardContent> : null}
    </Card>
  );
}
