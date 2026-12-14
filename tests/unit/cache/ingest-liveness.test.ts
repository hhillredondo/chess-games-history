import { describe, expect, it } from "vitest";

import { emptyMeta, isIngestLive, STALE_INGEST_MS, withStatus } from "@/lib/cache/dynamo";

const NOW = Date.parse("2026-01-01T12:00:00Z");
const at = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const ingesting = (updatedAt?: string) =>
  withStatus(emptyMeta("lichess", "alice"), "ingesting", { updatedAt });

describe("isIngestLive", () => {
  it("is live while the worker has written within the stale window", () => {
    expect(isIngestLive(ingesting(at(0)), NOW)).toBe(true);
    expect(isIngestLive(ingesting(at(STALE_INGEST_MS - 1)), NOW)).toBe(true);
  });

  it("is dead once the worker has been silent for the stale window", () => {
    expect(isIngestLive(ingesting(at(STALE_INGEST_MS)), NOW)).toBe(false);
  });

  it("treats a record without a heartbeat as dead", () => {
    expect(isIngestLive(ingesting(undefined), NOW)).toBe(false);
  });

  it("is never live for a status other than ingesting", () => {
    const ready = withStatus(emptyMeta("lichess", "alice"), "ready", { updatedAt: at(0) });
    expect(isIngestLive(ready, NOW)).toBe(false);
  });

  it("outlasts the worker's 15-minute Lambda timeout", () => {
    expect(STALE_INGEST_MS).toBeGreaterThan(15 * 60_000);
  });
});
