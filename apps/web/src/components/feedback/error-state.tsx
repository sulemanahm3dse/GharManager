type Props = {
  title?: string;
  body?: string;
};

export function ErrorState({
  title = 'Something went wrong',
  body = 'Please try again. If it keeps happening, check your connection.',
}: Props) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-2 rounded-lg border border-danger/30 bg-danger/5 p-6"
    >
      <h2 className="font-display text-xl text-danger">{title}</h2>
      <p className="text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
