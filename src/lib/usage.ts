import * as v from "valibot";

export const Cycle = v.object({
  start: v.number(),
  used: v.pipe(v.number(), v.minValue(0)),
});

export const Usage = v.object({
  cycles: v.record(v.string(), Cycle),
});

export const Session = v.object({
  domain: v.pipe(v.string(), v.minLength(1)),
  listed: v.boolean(),
  start: v.number(),
});

export type Cycle = v.InferOutput<typeof Cycle>;
export type Usage = v.InferOutput<typeof Usage>;
export type Session = v.InferOutput<typeof Session>;

export interface ResolvedCycle {
  start: number;
  used: number;
  endsAt: number;
}

export function emptyUsage(): Usage {
  return { cycles: {} };
}

export function parseUsage(raw: unknown) {
  if (raw === undefined) {
    return { value: emptyUsage(), issue: null };
  }

  if (typeof raw === "object" && raw !== null && !("cycles" in raw)) {
    return { value: emptyUsage(), issue: null };
  }

  const parsed = v.safeParse(Usage, raw);

  if (!parsed.success) {
    return { value: emptyUsage(), issue: v.summarize(parsed.issues) };
  }

  return { value: parsed.output, issue: null };
}

export function parseSession(raw: unknown) {
  if (raw === undefined || raw === null) {
    return { value: null, issue: null };
  }

  const parsed = v.safeParse(Session, raw);

  if (!parsed.success) {
    return { value: null, issue: v.summarize(parsed.issues) };
  }

  return { value: parsed.output, issue: null };
}

function counts(session: Session | null, domain: string): session is Session {
  return session !== null && session.listed && session.domain === domain;
}

export function resolveCycle(input: {
  cycle: Cycle | undefined;
  domain: string;
  periodMinutes: number;
  session: Session | null;
  now: Date;
}): ResolvedCycle | null {
  const { cycle, session, now } = input;
  const periodMs = input.periodMinutes * 60_000;
  const at = now.getTime();
  const active = counts(session, input.domain);

  if (cycle && at < cycle.start + periodMs) {
    const from = active ? Math.max(session.start, cycle.start) : at;
    const used = cycle.used + Math.max(0, (at - from) / 1000);

    return { start: cycle.start, used, endsAt: cycle.start + periodMs };
  }

  if (!active) {
    return null;
  }

  let start = session.start;

  if (cycle) {
    const expiry = cycle.start + periodMs;

    if (session.start < expiry && expiry <= at) {
      start = expiry;
    }
  }

  return { start, used: Math.max(0, (at - start) / 1000), endsAt: start + periodMs };
}

export function flushUsage(input: {
  usage: Usage;
  domain: string;
  periodMinutes: number;
  session: Session | null;
  now: Date;
}): Usage {
  if (!counts(input.session, input.domain)) {
    return input.usage;
  }

  const cycle = resolveCycle({
    cycle: input.usage.cycles[input.domain],
    domain: input.domain,
    periodMinutes: input.periodMinutes,
    session: input.session,
    now: input.now,
  });

  if (!cycle) {
    return input.usage;
  }

  return {
    ...input.usage,
    cycles: { ...input.usage.cycles, [input.domain]: { start: cycle.start, used: cycle.used } },
  };
}

export function clearCycle(usage: Usage, domain: string): Usage {
  const cycles = { ...usage.cycles };
  delete cycles[domain];

  return { ...usage, cycles };
}
