-- FLARE research engine, item 1: step-result storage and the computed status label.
-- Research runs as three steps in a fixed order: company -> hq -> contact.
-- A step runs only when the one before it passed. Every run writes a row here;
-- rows are never updated, so history is preserved and the latest row per step wins.

CREATE TABLE IF NOT EXISTS public.research_steps (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  opportunity_id UUID NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  step TEXT NOT NULL CHECK (step IN ('company', 'hq', 'contact')),
  result TEXT NOT NULL CHECK (result IN ('pass', 'warn', 'fail', 'not_run')),
  -- where the answer came from: sam_uei, sam_extract, va_scc, registry_other_state,
  -- source_record, website, zoominfo_manual, rsm_manual
  source_used TEXT,
  -- the ID or link that proves it: UEI, SCC ID, page URL
  source_ref TEXT,
  -- company: legal name, entity id, relationship. hq: street, city, state, zip.
  -- contact: name, title, email, phone.
  value JSONB,
  -- one line on why it failed or warned; surfaced to the BDR as "Stopped at"
  note TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- 'scan' for the overnight run, or 'rsm_manual:<name>' when cleared by hand
  checked_by TEXT NOT NULL DEFAULT 'scan',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS research_steps_latest_idx
  ON public.research_steps (opportunity_id, step, checked_at DESC);

ALTER TABLE public.research_steps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read research_steps" ON public.research_steps FOR SELECT USING (true);
CREATE POLICY "Anyone can insert research_steps" ON public.research_steps FOR INSERT WITH CHECK (true);

-- Latest row per (opportunity, step).
CREATE OR REPLACE VIEW public.research_steps_current AS
SELECT DISTINCT ON (opportunity_id, step)
  opportunity_id, step, result, source_used, source_ref, value, note, checked_at, checked_by
FROM public.research_steps
ORDER BY opportunity_id, step, checked_at DESC;

-- The status label is computed here and never set by hand.
CREATE OR REPLACE VIEW public.opportunity_research_status AS
WITH s AS (
  SELECT
    o.id AS opportunity_id,
    COALESCE(c.result, 'not_run') AS company_result,
    COALESCE(h.result, 'not_run') AS hq_result,
    COALESCE(p.result, 'not_run') AS contact_result,
    c.note AS company_note, h.note AS hq_note, p.note AS contact_note,
    h.value AS hq_value,
    GREATEST(c.checked_at, h.checked_at, p.checked_at) AS last_checked_at
  FROM public.opportunities o
  LEFT JOIN public.research_steps_current c ON c.opportunity_id = o.id AND c.step = 'company'
  LEFT JOIN public.research_steps_current h ON h.opportunity_id = o.id AND h.step = 'hq'
  LEFT JOIN public.research_steps_current p ON p.opportunity_id = o.id AND p.step = 'contact'
)
SELECT
  s.*,
  CASE
    WHEN company_result = 'pass' AND hq_result = 'pass' AND contact_result = 'pass'
      THEN 'Ready to call'
    WHEN company_result = 'pass' AND hq_result = 'pass'
      THEN 'Needs contacts'
    WHEN company_result = 'pass'
      THEN 'Held for HQ check'
    ELSE 'Needs research'
  END AS status_label,
  CASE
    WHEN company_result <> 'pass' THEN 'company'
    WHEN hq_result <> 'pass' THEN 'hq'
    WHEN contact_result <> 'pass' THEN 'contact'
    ELSE NULL
  END AS stopped_at,
  CASE
    WHEN company_result <> 'pass' THEN company_note
    WHEN hq_result <> 'pass' THEN hq_note
    WHEN contact_result <> 'pass' THEN contact_note
    ELSE NULL
  END AS stopped_note,
  -- evidence goes stale at 21 days, matching the existing Lead Rules threshold
  (s.last_checked_at IS NOT NULL AND s.last_checked_at < now() - INTERVAL '21 days') AS needs_recheck
FROM s;
