import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GRAMS_PER_TROY_OUNCE } from "../src/lib/gold.ts";
import type { GoldPrice } from "../src/types.ts";
import { dataDir } from "./db.ts";

/** Free, no key. The request says nothing about the user or what they hold. */
const SOURCE = "https://api.gold-api.com/price/XAU/EUR";
const FRESH_MS = 60 * 60_000;
const RETRY_MS = 5 * 60_000;
const file = join(dataDir, "gold-price.json");

let cached: GoldPrice | null = readSaved();
let lastTry = 0;
let pending: Promise<void> | null = null;

function readSaved(): GoldPrice | null {
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")) as GoldPrice;
    return saved.perGram > 0 && Number.isFinite(Date.parse(saved.asOf)) ? saved : null;
  } catch {
    return null;
  }
}

/** Turn the provider's answer (euros per troy ounce) into euros per gram of fine gold. */
export function parseGoldPrice(raw: unknown): GoldPrice | null {
  const body = raw as { currency?: unknown; price?: unknown; updatedAt?: unknown } | null;
  const price = Number(body?.price);
  const at = Date.parse(String(body?.updatedAt ?? ""));
  if (body?.currency !== "EUR" || !Number.isFinite(price) || price <= 0 || !Number.isFinite(at)) return null;
  return { perGram: Math.round((price / GRAMS_PER_TROY_OUNCE) * 100) / 100, asOf: new Date(at).toISOString() };
}

async function refresh(): Promise<void> {
  try {
    const res = await fetch(SOURCE, { signal: AbortSignal.timeout(5000) });
    const price = res.ok ? parseGoldPrice(await res.json()) : null;
    if (!price) return;
    cached = price;
    writeFileSync(file, JSON.stringify(price));
  } catch {
    // Offline or the source is down: keep the last known price.
  }
}

/** Latest price, asked for at most once an hour. The last known one when the source is unreachable, or null. */
export async function goldPrice(): Promise<GoldPrice | null> {
  const now = Date.now();
  const wait = cached && now - Date.parse(cached.asOf) < FRESH_MS ? FRESH_MS : RETRY_MS;
  if (!pending && now - lastTry >= wait) {
    lastTry = now;
    pending = refresh().finally(() => {
      pending = null;
    });
  }
  if (pending) await pending;
  return cached;
}
