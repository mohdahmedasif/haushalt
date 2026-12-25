import { Money } from "./Money";
import { formatEur } from "../lib/money";
import type { Worth, WorthKey } from "../lib/worth";

const COLORS: Record<WorthKey, string> = {
  bank: "#2b6cb0",
  cash: "#2f855a",
  savings: "#276749",
  owed: "#b7791f",
  refunds: "#c05621",
  gold: "#d69e2e",
};

/** Big total of everything you have, split into its parts. */
export function WorthBanner({
  worth,
  asOf,
  onOpen,
}: {
  worth: Worth;
  asOf?: string;
  onOpen: (path: string) => void;
}) {
  const positive = worth.parts.filter((part) => part.value > 0);
  const barTotal = positive.reduce((sum, part) => sum + part.value, 0);
  return (
    <section className="worth-banner">
      <div className="worth-head">
        <div>
          <div className="stat-label">Everything you have</div>
          <div className="stat-value hero">
            <Money value={worth.total} />
          </div>
          <div className="stat-caption">
            {formatEur(worth.liquid)} to spend now (bank + cash){asOf ? ` · bank as of ${asOf}` : ""}
          </div>
        </div>
      </div>
      {barTotal > 0 && (
        <div className="worth-bar" aria-hidden>
          {positive.map((part) => (
            <span
              key={part.key}
              style={{ width: `${(part.value / barTotal) * 100}%`, background: COLORS[part.key] }}
              title={`${part.label} ${formatEur(part.value)}`}
            />
          ))}
        </div>
      )}
      <div className="worth-parts">
        {worth.parts.map((part) => (
          <button type="button" className="worth-part" key={part.key} onClick={() => onOpen(part.path)}>
            <span className="worth-part-label">
              <i className="cat-dot" style={{ background: COLORS[part.key] }} />
              {part.label}
            </span>
            <span className="worth-part-value money" style={part.value < 0 ? { color: "var(--negative)" } : undefined}>
              {formatEur(part.value)}
            </span>
            <span className="worth-part-caption">{part.caption}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** One-line total for the sidebar, so it shows on every page. */
export function WorthMini({ worth, onOpen }: { worth: Worth; onOpen: () => void }) {
  return (
    <button type="button" className="worth-mini" onClick={onOpen}>
      <span className="worth-mini-label">Everything you have</span>
      <span className="worth-mini-value money">{formatEur(worth.total)}</span>
      <span className="worth-mini-caption">
        {worth.parts
          .filter((part) => part.key === "bank" || part.key === "cash")
          .map((part) => `${part.label} ${formatEur(part.value)}`)
          .join(" · ")}
      </span>
    </button>
  );
}
