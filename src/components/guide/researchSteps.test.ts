import { describe, it, expect } from 'vitest';
import {
  canRunStep,
  computeStatus,
  latestPerStep,
  type ResearchResult,
  type ResearchStep,
  type ResearchStepRecord,
} from './researchSteps';

const at = (iso: string) => iso;

function record(
  step: ResearchStep,
  result: ResearchResult,
  overrides: Partial<ResearchStepRecord> = {},
): ResearchStepRecord {
  return {
    opportunityId: 'opp-1',
    step,
    result,
    checkedAt: at('2026-11-19T12:00:00Z'),
    ...overrides,
  };
}

const NOW = new Date('2026-11-19T18:00:00Z');

describe('status label matrix', () => {
  it('all three pass -> Ready to call', () => {
    const status = computeStatus(
      [record('company', 'pass'), record('hq', 'pass'), record('contact', 'pass')],
      NOW,
    );
    expect(status.statusLabel).toBe('Ready to call');
    expect(status.stoppedAt).toBeNull();
  });

  it.each(['warn', 'fail', 'not_run'] as const)(
    'company and HQ pass, contact %s -> Needs contacts',
    (contactResult) => {
      const records = [record('company', 'pass'), record('hq', 'pass')];
      if (contactResult !== 'not_run') records.push(record('contact', contactResult));
      const status = computeStatus(records, NOW);
      expect(status.statusLabel).toBe('Needs contacts');
      expect(status.stoppedAt).toBe('contact');
    },
  );

  it.each(['warn', 'fail', 'not_run'] as const)(
    'company passes, HQ %s -> Held for HQ check',
    (hqResult) => {
      const records = [record('company', 'pass')];
      if (hqResult !== 'not_run') records.push(record('hq', hqResult));
      const status = computeStatus(records, NOW);
      expect(status.statusLabel).toBe('Held for HQ check');
      expect(status.stoppedAt).toBe('hq');
    },
  );

  it.each(['warn', 'fail', 'not_run'] as const)(
    'company %s -> Needs research',
    (companyResult) => {
      const records =
        companyResult === 'not_run' ? [] : [record('company', companyResult)];
      const status = computeStatus(records, NOW);
      expect(status.statusLabel).toBe('Needs research');
      expect(status.stoppedAt).toBe('company');
    },
  );

  it('surfaces the note of the step that stopped it', () => {
    const status = computeStatus(
      [
        record('company', 'pass'),
        record('hq', 'warn', { note: 'Two addresses found, not reconciled' }),
      ],
      NOW,
    );
    expect(status.stoppedNote).toBe('Two addresses found, not reconciled');
  });
});

describe('stop rule', () => {
  it('company always runs', () => {
    expect(canRunStep('company', [])).toBe(true);
  });

  it('HQ runs only after company passes', () => {
    expect(canRunStep('hq', [])).toBe(false);
    expect(canRunStep('hq', [record('company', 'warn')])).toBe(false);
    expect(canRunStep('hq', [record('company', 'pass')])).toBe(true);
  });

  it('contact runs only after company and HQ both pass', () => {
    expect(canRunStep('contact', [record('company', 'pass')])).toBe(false);
    expect(
      canRunStep('contact', [record('company', 'pass'), record('hq', 'warn')]),
    ).toBe(false);
    expect(
      canRunStep('contact', [record('company', 'pass'), record('hq', 'pass')]),
    ).toBe(true);
  });
});

describe('history', () => {
  it('keeps the latest record per step and leaves earlier ones readable', () => {
    const records = [
      record('company', 'fail', { checkedAt: at('2026-11-01T09:00:00Z') }),
      record('company', 'pass', { checkedAt: at('2026-11-18T09:00:00Z') }),
    ];
    expect(latestPerStep(records).company?.result).toBe('pass');
    expect(records).toHaveLength(2);
    expect(computeStatus(records, NOW).statusLabel).toBe('Held for HQ check');
  });
});

describe('stale evidence', () => {
  it('does not flag a result checked today', () => {
    expect(computeStatus([record('company', 'pass')], NOW).needsRecheck).toBe(false);
  });

  it('flags a result 22 days old', () => {
    const status = computeStatus(
      [record('company', 'pass', { checkedAt: at('2026-10-28T12:00:00Z') })],
      NOW,
    );
    expect(status.needsRecheck).toBe(true);
  });

  it('does not flag a lead with no results at all', () => {
    expect(computeStatus([], NOW).needsRecheck).toBe(false);
  });
});
