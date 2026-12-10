export function TypingIndicator({ name }: { name: string }) {
  return (
    <div className="mt-3 flex px-3 sm:px-6" role="status" aria-label={`${name} is typing`}>
      <div className="flex items-center gap-1 rounded-2xl rounded-bl-md border border-border bg-bubble-in px-4 py-3 shadow-sm">
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-1.5 animate-typing rounded-full bg-muted-fg" style={{ animationDelay: `${i * 150}ms` }} />
        ))}
      </div>
    </div>
  );
}
