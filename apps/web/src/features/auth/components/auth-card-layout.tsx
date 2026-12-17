import { BrandLogo } from '@/components/layout/brand-logo';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Props = {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
};

export function AuthCardLayout({ title, description, children, footer }: Props) {
  return (
    <div className="mx-auto flex min-h-[75vh] w-full max-w-md flex-col justify-center py-8">
      <Card className="border-border/80 bg-card/95 shadow-sm">
        <CardHeader className="space-y-3 pb-4">
          <BrandLogo size="sm" />
          <div className="space-y-1">
            <CardTitle className="font-display text-2xl">{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {children}
          {footer ? <div className="border-t border-border pt-4 text-sm text-muted-foreground">{footer}</div> : null}
        </CardContent>
      </Card>
    </div>
  );
}
