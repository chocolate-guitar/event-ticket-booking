/** Server (or form-level) problems, one line each, announced to screen readers. */
export function ServerErrors({ lines }: { lines: string[] | null }) {
  if (!lines) return null;
  return (
    <div
      role="alert"
      className="card mb-4 border-accent bg-accent/10 font-semibold text-accent-dark"
    >
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}
