'use client';

import { ErrorState } from '@/components/feedback/error-state';
import { Button } from '@/components/ui/button';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-lg flex-col justify-center gap-4 px-4">
      <ErrorState />
      <Button type="button" onClick={reset} variant="outline">
        Try again
      </Button>
    </div>
  );
}
