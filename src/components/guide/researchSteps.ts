/**
 * FLARE research engine — step results and the computed status label.
 *
 * Research runs as three steps in a fixed order: company -> hq -> contact.
 * A step runs only when the one before it passed. AI may propose candidates at
 * any step; an AI answer alone never passes a step.
 *
 * This module mirrors the SQL in
 * supabase/migrations/20261120000000_research_steps.sql. Keep the two in step:
 * the view is what the app reads, this is what the app writes and tests against.
 */

export const RESEARCH_STEPS = ['company', 'hq', 'contact'] as const;
export type ResearchStep = (typeof RESEARCH_STEPS)[number];

export type ResearchResult = 'pass' | 'warn' | 'fail' | 'not_run';

/** Where an answer came from. Only the primary sources can pass a step. */
export type ResearchSource =
  | 'source_record'       // the announcement, award or filing itself
  | 'sam_uei'             // SAM.gov entity API
  | 'sam_extract'         // SAM.gov monthly public entity extract
  | 'va_scc'              // Virginia SCC registry (manual lookup)
  | 'registry_other_state'
  | 'website'             // corroborating only
  | 'zoominfo_manual'     // corroborating only
  | 'rsm_manual';         // cleared by hand from the HQ-unverified queue

export interface ResearchStepRecord {
  opportunityId: string;
  step: ResearchStep;
  result: ResearchResult;
  sourceUsed?: ResearchSource | null;
  /** The ID or link that proves it: UEI, SCC ID, page URL. */
  sourceRef?: string | null;
  value?: Record<string, unknown> | null;
  /** One line on why it failed or warned. Shown to the BDR as "Stopped at". */
  note?: string | null;
  checkedAt: string;
  /** 'scan', or 'rsm_manual:<name>' when cleared by hand. */
  checkedBy?: string;
}

export type StatusLabel =
  | 'Ready to call'
  | 'Needs contacts'
  | 'Held for HQ check'
  | 'Needs research';

export interface ResearchStatus {
  company: ResearchResult;
  hq: ResearchResult;
  contact: ResearchResult;
  statusLabel: StatusLabel;
  /** First step that did not pass, or null when all three passed. */
  stoppedAt: ResearchStep | null;
  stoppedNote: string | null;
  lastCheckedAt: string | null;
  needsRecheck: boolean;
}

/** Evidence goes stale at 21 days, matching the existing Lead Rules threshold. */
export const STALE_AFTER_DAYS = 21;

/** The latest record per step wins; earlier ones are history. */
export function latestPerStep(
  records: readonly ResearchStepRecord[],
): Partial<Record<ResearchStep, ResearchStepRecord>> {
  const latest: Partial<Record<ResearchStep, ResearchStepRecord>> = {};
  for (const record of records) {
    const held = latest[record.step];
    if (!held || Date.parse(record.checkedAt) >= Date.parse(held.checkedAt)) {
      latest[record.step] = record;
    }
  }
  return latest;
}

/**
 * The stop rule: a step runs only when the one before it passed.
 * Step 3 never blocks a lead from reaching its owner, but it still only runs
 * once company and HQ are proven.
 */
export function canRunStep(
  step: ResearchStep,
  records: readonly ResearchStepRecord[],
): boolean {
  const latest = latestPerStep(records);
  if (step === 'company') return true;
  if (step === 'hq') return latest.company?.result === 'pass';
  return latest.company?.result === 'pass' && latest.hq?.result === 'pass';
}

export function computeStatus(
  records: readonly ResearchStepRecord[],
  now: Date = new Date(),
): ResearchStatus {
  const latest = latestPerStep(records);
  const resultOf = (step: ResearchStep): ResearchResult =>
    latest[step]?.result ?? 'not_run';

  const company = resultOf('company');
  const hq = resultOf('hq');
  const contact = resultOf('contact');

  let statusLabel: StatusLabel;
  if (company === 'pass' && hq === 'pass' && contact === 'pass') {
    statusLabel = 'Ready to call';
  } else if (company === 'pass' && hq === 'pass') {
    statusLabel = 'Needs contacts';
  } else if (company === 'pass') {
    statusLabel = 'Held for HQ check';
  } else {
    statusLabel = 'Needs research';
  }

  const stoppedAt: ResearchStep | null =
    company !== 'pass' ? 'company' : hq !== 'pass' ? 'hq' : contact !== 'pass' ? 'contact' : null;

  const checkedTimes = RESEARCH_STEPS.map((step) => latest[step]?.checkedAt).filter(
    (value): value is string => Boolean(value),
  );
  const lastCheckedAt =
    checkedTimes.length === 0
      ? null
      : checkedTimes.reduce((a, b) => (Date.parse(a) >= Date.parse(b) ? a : b));

  const staleBefore = now.getTime() - STALE_AFTER_DAYS * 24 * 60 * 60 * 1000;

  return {
    company,
    hq,
    contact,
    statusLabel,
    stoppedAt,
    stoppedNote: stoppedAt ? (latest[stoppedAt]?.note ?? null) : null,
    lastCheckedAt,
    needsRecheck: lastCheckedAt !== null && Date.parse(lastCheckedAt) < staleBefore,
  };
}
