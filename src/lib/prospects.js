// Prospects are the only person record.  Older screens render "lead" rows, so these
// helpers turn a prospect (GET /api/v1/prospects) into that row shape.

// The score comes from lead_score_summary (GET /api/v1/prospects?include=score_summary, or
// the prospect detail); its temperature and assessment are read from the summaries, never
// from the number.
const scoreOf = (p) => p.lead_score_summary?.lead_score ?? p.lead_score;

export const toLeadRow = (p) => ({
  ...(p.custom_fields || {}),
  ...p,
  id: p.prospect_id,
  name: p.full_name || '',
  stage: (p.stage || '').toLowerCase(),
  status: p.is_lead ? 'lead' : 'prospect',
  ai_score: scoreOf(p) == null ? null : Math.round(scoreOf(p)),
});

// The departments a lead may have: the lead score methodology's labels (backend title_mapping.DEPARTMENTS).
// Left empty, the backend reads the department from the job title when it names one.
export const DEPARTMENTS = ['Sales', 'Marketing', 'Operations', 'IT', 'Engineering', 'Finance', 'HR'];

export const SENIORITIES = [
  'Owner/Founder', 'C-level', 'VP', 'Director', 'Manager', 'Senior', 'Entry', 'Others',
];

export const seniorityOption = (value) => {
  const text = String(value ?? '').trim();
  if (!text) return '';
  return SENIORITIES.find((option) => option.toLowerCase() === text.toLowerCase()) || 'Others';
};

// What the Leads list asks the prospect API to add to each row.
export const LIST_INCLUDE = 'score_summary,assessment_status';

// prospect_stage_events -> the Timeline component's event shape.
export const stageEventsToTimeline = (events = []) =>
  events.map((e) => ({
    id: e.id,
    event_type: 'stage_change',
    title: e.from_stage ? `${e.from_stage} → ${e.to_stage}` : `Created as ${e.to_stage}`,
    description: e.reason,
    created_at: e.created_at,
  }));
