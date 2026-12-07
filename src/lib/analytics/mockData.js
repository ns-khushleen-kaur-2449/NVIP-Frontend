/**
 * Stand-in answers for endpoints marked source: 'mock' in endpoints.js, in the shape the real endpoint will return.
 * One scope only: a Tenant Admin sees the whole tenant (a real call never sends the role). Figures come from the design-review files.
 */
import { UNAVAILABLE_REASON } from './endpoints';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKS = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6'];
const byDay = (rows, keys) => rows.map((v, i) => ({ day: DAYS[i], ...Object.fromEntries(keys.map((k, j) => [k, v[j]])) }));
const stages = (pairs) => pairs.map(([stage, count]) => ({ stage, count }));

const kpi = (id, label, value, delta, tone, trend, extra = {}) => ({ id, label, value, delta, tone, trend, ...extra });
const unavailable = (id, label, reason, info) => ({ id, label, unavailable: reason, info });

const DEF = {
  contacted: 'Prospects who received at least one call, email or SMS in the period.',
  answerRate: 'Calls answered by a person ÷ calls placed.',
  response: 'Time from a prospect’s message or a new lead to the first reply, averaged.',
  hot: 'Prospects with an AI score of 80 or more.',
  meetings: 'Meetings booked in the period, by the AI or by a person.',
  conversions: 'Prospects moved to Opportunity in the period.',
  responseSla: 'First replies sent within the target time ÷ all first replies.',
  followUpSla: 'Follow-ups done by their due time ÷ all follow-ups that were due.',
  overdue: 'Items past their deadline and not yet done. Handoffs are not included until their due times are recorded.',
  conversionRate: 'Opportunities ÷ prospects in scope.',
  showRate: 'Completed meetings ÷ booked meetings.',
  lost: 'Meetings cancelled or missed ÷ booked.',
  meetingToOpp: 'Opportunities ÷ completed meetings.',
  activeUsers: 'Users who signed in during the period ÷ seats.',
  aiCost: 'Total AI spend in the period.',
  aiFailure: 'AI requests that failed ÷ all AI requests.',
  integrationFailures: 'Failed events with connected services that are not resolved.',
  coverage: 'Prospects with a current AI score ÷ all prospects.',
  stale: 'Prospects whose score is older than the refresh window.',
  integrationRate: 'Failed events ÷ all events with connected services.',
  costPerMeeting: 'AI cost ÷ meetings booked.',
  adoption: 'Active users using at least one AI feature ÷ active users.',
};

const AUDIT = [
  { when: '10 min ago', who: 'Priya N. (Admin)', action: 'Scoring threshold changed', kind: ['Setting', 'info'] },
  { when: '1 h ago', who: 'Anita R. (Admin)', action: 'CSV export, 212 prospects', kind: ['Export', 'neutral'] },
  { when: '3 h ago', who: 'Dev S. (Admin)', action: 'AI intent overridden', kind: ['Override', 'warn'] },
  { when: '5 h ago', who: 'Anita R. (Admin)', action: 'Campaign strategy approved', kind: ['Approval', 'good'] },
];
const TEAM_FUNNEL = stages([['Prospects', 640], ['Contacted', 512], ['Responded', 290], ['Qualified', 118], ['Meeting booked', 52], ['Meeting completed', 38], ['Opportunity', 17]]);

const tenant = {
  kpis: [
    kpi('activeUsers', 'Active users', '38 / 45', '+3 this month', 'good', [30, 32, 33, 35, 36, 37, 38], { info: DEF.activeUsers, note: '84% of seats' }),
    kpi('contacted', 'Prospects contacted', '1,248', '+12% vs last week', 'good', [700, 800, 860, 950, 1050, 1160, 1248], { info: DEF.contacted }),
    kpi('conversions', 'Conversions', '31', '+6 vs last week', 'good', [12, 15, 18, 21, 24, 28, 31], { info: DEF.conversions }),
    unavailable('aiCost', 'AI cost', UNAVAILABLE_REASON.aiCost, DEF.aiCost),
    kpi('aiFailure', 'AI failure rate', '1.8%', '−0.4 pts', 'good', [2.6, 2.4, 2.3, 2.1, 2, 1.9, 1.8], { info: DEF.aiFailure, unit: '%', note: '2,914 requests' }),
    kpi('integrationFailures', 'Integration failures', '7', '+2 vs yesterday', 'bad', [2, 3, 3, 4, 5, 5, 7], { info: DEF.integrationFailures, note: '3 dead-lettered' }),
  ],
  funnel: [TEAM_FUNNEL[1], TEAM_FUNNEL[2], TEAM_FUNNEL[3], TEAM_FUNNEL[4], TEAM_FUNNEL[6]],
  integrationHealth: [
    { title: 'Voice calls', detail: 'Last sync 2 min ago · 0 failures in 24h', badge: ['Connected', 'good'] },
    { title: 'Calendar sync', detail: 'Last sync 5 min ago · 1 failure', badge: ['Connected', 'good'] },
    { title: 'Prospect data provider', detail: 'Rate-limited · 3 imports queued', badge: ['Degraded', 'warn'] },
    { title: 'Outbound events', detail: '3 dead-lettered · 3 retrying', badge: ['Failing', 'bad'] },
  ],
  modelHealth: [
    { title: 'Scoring coverage', detail: '91% of prospects have a current score', badge: ['Healthy', 'good'] },
    { title: 'Stale scores', detail: '37 prospects out of date', badge: ['Watch', 'warn'] },
    { title: 'Response time', detail: 'p95 1.8 s', badge: ['Healthy', 'good'] },
    { title: 'Failure rate', detail: '1.8% of requests failed', badge: ['Healthy', 'good'] },
  ],
  compliance: [
    { title: 'Blocked by consent or do-not-contact', detail: '40 prospects', badge: ['Enforced', 'good'] },
    { title: 'No consent record', detail: '120 prospects', badge: ['Review', 'warn'] },
    { title: 'Contact attempts stopped', detail: '38 this week', badge: ['Working', 'good'] },
  ],
  aiFeatures: [
    { name: 'Lead scoring', enabled: true }, { name: 'Intent assessment', enabled: true }, { name: 'Scheduling', enabled: true },
    { name: 'AI filtering', enabled: true }, { name: 'AI insights', enabled: false },
  ],
  auditActivity: AUDIT,

  reportKpis: [
    kpi('conversionRate', 'Overall conversion', '2.7%', 'Opportunities ÷ prospects', 'good', null, { info: DEF.conversionRate }),
    unavailable('responseSla', 'Response SLA', UNAVAILABLE_REASON.sla, DEF.responseSla),
    unavailable('aiCost', 'Total AI cost', UNAVAILABLE_REASON.aiCost, DEF.aiCost),
    unavailable('costPerMeeting', 'AI cost per meeting', UNAVAILABLE_REASON.aiCost, DEF.costPerMeeting),
    kpi('coverage', 'Scoring coverage', '91%', 'Scored ÷ all prospects', 'good', null, { info: DEF.coverage }),
    kpi('stale', 'Stale scores', '37', 'Out of date', 'warn', null, { info: DEF.stale }),
    unavailable('adoption', 'Feature adoption rate', UNAVAILABLE_REASON.adoption, DEF.adoption),
    kpi('integrationRate', 'Integration failure rate', '1.2%', 'Failed ÷ all events', 'good', null, { info: DEF.integrationRate }),
    kpi('integrationFailures', 'Unresolved failures', '7', '+2 vs yesterday', 'bad', null, { info: DEF.integrationFailures }),
  ],
  reportFunnel: TEAM_FUNNEL,
  teamPerformance: [{ team: 'Team North', rate: 6.1, meetings: 14 }, { team: 'Team South', rate: 4.4, meetings: 11 }, { team: 'Enterprise', rate: 2.6, meetings: 7 }],
  scoringCalibration: [{ band: '80+', predicted: 35, actual: 31 }, { band: '60–79', predicted: 15, actual: 14 }, { band: 'Below 60', predicted: 5, actual: 4 }],
  scoreFreshness: [[610, 60, 70], [640, 50, 62], [650, 45, 58], [690, 40, 50], [720, 38, 42], [730, 37, 35]]
    .map(([fresh, stale, notScored], i) => ({ week: WEEKS[i], fresh, stale, notScored })),
  integrationFailures: byDay([[1, 0, 2, 0], [0, 1, 2, 1], [1, 0, 3, 2], [0, 1, 2, 2], [1, 0, 3, 3], [0, 0, 2, 3], [0, 1, 3, 3]], ['voice', 'calendar', 'prospectData', 'outboundEvents']),
  failureLog: [
    { service: 'Outbound events', error: 'Timeout from CRM', retries: 5, state: ['Dead-lettered', 'bad'] },
    { service: 'Prospect data', error: 'Rate limit', retries: 2, state: ['Retrying', 'warn'] },
    { service: 'Calendar', error: 'Token expired', retries: 1, state: ['Resolved', 'good'] },
  ],
  consentStatus: [{ status: 'Consented', count: 820 }, { status: 'No consent record', count: 120 }, { status: 'Opted out', count: 64 }, { status: 'Do-not-contact', count: 40 }],
  auditLog: AUDIT,
};

export const MOCK = { tenant };

/** The scope the backend would apply to this user. Only the mock uses it. */
export const scopeOf = () => 'tenant';
