export function CategoryTag({
  name,
  color,
}: {
  name: string;
  color?: string;
}) {
  return (
    <span
      className="category-tag"
      style={{
        background: color ? `${color}22` : "var(--primary-soft)",
        // Darkened so pale category colours stay readable.
        color: color ? `color-mix(in srgb, ${color} 60%, var(--ink))` : "var(--primary)",
      }}
    >
      {name}
    </span>
  );
}
