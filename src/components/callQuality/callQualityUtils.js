/** Call Quality page: score dimensions, filters, colours and small helpers. */

// Compact chip labels for the score-filter drawer (Low/Medium/High/Any)
export const SCORE_CHIP_OPTIONS = [
  { label: 'Any', value: 0 },
  { label: 'Low 25+', value: 25 },
  { label: 'Med 50+', value: 50 },
  { label: 'High 75+', value: 75 },
];

export const SCORE_DIMENSION_FILTERS = [
  { dim: 'overall',           label: 'Overall Score' },
  { dim: 'introduction',      label: 'Introduction' },
  { dim: 'probing',           label: 'Probing' },
  { dim: 'adherence',         label: 'Script Adherence' },
  { dim: 'listening',         label: 'Active Listening' },
  { dim: 'fumble',            label: 'Fumble' },
  { dim: 'closing',           label: 'Call Closing' },
  { dim: 'objection',         label: 'Objection Handling' },
  { dim: 'value_proposition', label: 'Site Visit Persuasion' },
];

export const OUTCOME_OPTIONS = [
  'Prospect agreed for the meeting',
  'Call back requested',
  'Prospect disconnected the call',
  'Prospect not interested',
  'Out of scope',
  'Prospect will reach out in future if required',
];

export const DEFAULT_SCORE_FILTERS = {
  overall: 0,
  introduction: 0,
  probing: 0,
  adherence: 0,
  listening: 0,
  fumble: 0,
  closing: 0,
  objection: 0,
  value_proposition: 0,
};

export const DIMENSIONS = [
  { key: 'introduction_score',                      label: 'Introduction/Hook',       expl: 'introduction_explanation' },
  { key: 'adherence_script_product_knowledge_score', label: 'Adherence to script/Product Knowledge',  expl: 'adherence_script_product_knowledge_explanation' },
  { key: 'actively_listening_responding_score',      label: 'Actively listening/ Responding Appropriately',  expl: 'actively_listening_responding_explanation' },
  { key: 'fumble_score',                             label: 'Fumble',            expl: 'fumble_explanation' },
  { key: 'probing_effectiveness',                    label: 'Probing',           expl: 'probing_explanation' },
  { key: 'call_closing_quality',                     label: 'Closing',           expl: 'call_closing_explanation' },
  { key: 'objection_handling_score',                 label: 'Objection Handling',expl: 'objection_handling_explanation' },
  { key: 'value_proposition_score',                  label: 'Site Visit Persuasion', expl: 'value_proposition_explanation' },
];

export const MANUAL_SCORE_FIELDS = [
  { key: 'introduction_score', label: 'Introduction/Hook', weightKey: 'introduction_weight', explKey: 'introduction_explanation' },
  { key: 'adherence_script_product_knowledge_score', label: 'Adherence to script/Product Knowledge', weightKey: 'adherence_weight', explKey: 'adherence_script_product_knowledge_explanation' },
  { key: 'actively_listening_responding_score', label: 'Actively listening/ Responding Appropriately', weightKey: 'listening_weight', explKey: 'actively_listening_responding_explanation' },
  { key: 'fumble_score', label: 'Fumble', weightKey: 'fumble_weight', explKey: 'fumble_explanation' },
  { key: 'probing_effectiveness', label: 'Probing', weightKey: 'probing_weight', explKey: 'probing_explanation' },
  { key: 'call_closing_quality', label: 'Closing', weightKey: 'closing_weight', explKey: 'call_closing_explanation' },
  { key: 'objection_handling_score', label: 'Objection Handling', weightKey: 'objection_weight', explKey: 'objection_handling_explanation' },
  { key: 'value_proposition_score', label: 'Site Visit Persuasion', weightKey: 'value_proposition_weight', explKey: 'value_proposition_explanation' },
];

// Equal-weight fallback when no weight config is loaded (8 dimensions = 12.5% each)
export const computeWeightedOverall = (draft, weights) => {
  let total = 0;
  let weightSum = 0;
  MANUAL_SCORE_FIELDS.forEach(({ key, weightKey }) => {
    const score = Number(draft[key]);
    if (Number.isNaN(score)) return;
    const w = weights ? Number(weights[weightKey] ?? 0) : 12.5;
    total += score * (w / 100);
    weightSum += w;
  });
  // If weights don't sum to ~100 (or missing), normalise by the weight we actually used
  if (weightSum > 0 && Math.abs(weightSum - 100) > 0.5) {
    return Math.round((total / (weightSum / 100)) * 10) / 10;
  }
  return Math.round(total * 10) / 10;
};

export const buildManualDraft = (call) => ({
  introduction_score: call.introduction_score ?? '',
  introduction_explanation: call.introduction_explanation ?? '',
  adherence_script_product_knowledge_score: call.adherence_script_product_knowledge_score ?? '',
  adherence_script_product_knowledge_explanation: call.adherence_script_product_knowledge_explanation ?? '',
  actively_listening_responding_score: call.actively_listening_responding_score ?? '',
  actively_listening_responding_explanation: call.actively_listening_responding_explanation ?? '',
  fumble_score: call.fumble_score ?? '',
  fumble_explanation: call.fumble_explanation ?? '',
  probing_effectiveness: call.probing_effectiveness ?? '',
  probing_explanation: call.probing_explanation ?? '',
  call_closing_quality: call.call_closing_quality ?? '',
  call_closing_explanation: call.call_closing_explanation ?? '',
  objection_handling_score: call.objection_handling_score ?? '',
  objection_handling_explanation: call.objection_handling_explanation ?? '',
  value_proposition_score: call.value_proposition_score ?? '',
  value_proposition_explanation: call.value_proposition_explanation ?? '',
  notes: '',
});

export const getLeadType = (outcomeCategory) => {
  if (!outcomeCategory) return null;
  if (outcomeCategory === 'Prospect agreed for the meeting') return 'hot';
  if (outcomeCategory === 'Call back requested' || outcomeCategory === 'Prospect will reach out in future if required') return 'warm';
  return 'cold';
};

// ── Design system: core palette (real estate / performance dashboard) ──────
// teal  #1D9E75 — primary accent: positive metrics, top performers, dialogue
// blue  #F5A623 — trust/pro: charts, primary data viz
// green #639922 — success: excellent performance (70+)
// amber #BA7517 — warning: attention needed (40-60)
// coral #D85A30 — critical: issues, alerts, monologues
// gray  #5F5E5A — neutral: labels, secondary text

export const LEAD_TYPE_STYLE = {
  hot:  { label: 'Hot',  cls: 'bg-[#D85A30]/15 text-[#D85A30]' },
  warm: { label: 'Warm', cls: 'bg-[#BA7517]/15 text-[#BA7517]' },
  cold: { label: 'Cold', cls: 'bg-[#F5A623]/15 text-[#F5A623]' },
};

export const safeFileName = (value) =>
  String(value || 'executive_report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

// Semantic score scale used everywhere on this page:
// 70+ excellent (green) · 60-69 good (teal) · 40-59 needs attention (amber) · <40 critical (coral)
export const scoreColor = (s) => {
  if (s == null) return 'bg-muted';
  if (s >= 70) return 'bg-[#639922]';
  if (s >= 60) return 'bg-[#1D9E75]';
  if (s >= 40) return 'bg-[#BA7517]';
  return 'bg-[#D85A30]';
};

export const scoreTextColor = (s) => {
  if (s == null) return 'text-muted-foreground';
  if (s >= 70) return 'text-[#639922]';
  if (s >= 60) return 'text-[#1D9E75]';
  if (s >= 40) return 'text-[#BA7517]';
  return 'text-[#D85A30]';
};

const SCORE_STATUS = {
  excellent: { label: 'Excellent',       icon: '✓', cls: 'bg-[#639922]/15 text-[#639922]' },
  good:      { label: 'Good',            icon: '⚠', cls: 'bg-[#1D9E75]/15 text-[#1D9E75]' },
  attention: { label: 'Needs Attention', icon: '⚡', cls: 'bg-[#BA7517]/15 text-[#BA7517]' },
  critical:  { label: 'Critical',        icon: '✗', cls: 'bg-[#D85A30]/15 text-[#D85A30]' },
};

export const scoreStatus = (s) => {
  if (s == null) return null;
  if (s >= 70) return SCORE_STATUS.excellent;
  if (s >= 60) return SCORE_STATUS.good;
  if (s >= 40) return SCORE_STATUS.attention;
  return SCORE_STATUS.critical;
};

export const RANK_LABELS = ['1st', '2nd', '3rd'];
export const RANK_MEDALS = ['🥇', '🥈', '🥉'];

export const nameInitials = (name = '') =>
  name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2) || '?';

export const UI_HI = {
  'Call details':       'कॉल विवरण',
  'Manual edit':        'मैनुअल संपादन',
  'Monologue':          'एकालाप',
  'Dialogue':           'संवाद',
  'Call Recording':     'कॉल रिकॉर्डिंग',
  'Audio playback':     'ऑडियो प्लेबैक',
  'Loading audio…':     'ऑडियो लोड हो रहा है…',
  'No recording available': 'कोई रिकॉर्डिंग उपलब्ध नहीं',
  'Admin actions':      'एडमिन कार्य',
  'Download Report':    'रिपोर्ट डाउनलोड करें',
  'Send via Email':     'ईमेल से भेजें',
  'Manual Edit':        'मैनुअल संपादन',
  'Overall Score (auto)': 'कुल स्कोर (स्वचालित)',
  'Recalculated from the parameters above on save.': 'सेव करने पर ऊपर के मापदंडों से पुनः गणना होगी।',
  'Notes':              'नोट्स',
  'Add admin notes for this manual change': 'इस बदलाव के लिए नोट्स जोड़ें',
  'Save Changes':       'बदलाव सेव करें',
  'Cancel':             'रद्द करें',
  'Introduction/Hook':                             'परिचय/हुक',
  'Adherence to script/Product Knowledge':         'स्क्रिप्ट अनुपालन/उत्पाद ज्ञान',
  'Actively listening/ Responding Appropriately':  'सक्रिय श्रवण/उचित प्रतिक्रिया',
  'Fumble':                                        'हकलाहट',
  'Probing':                                       'जांच',
  'Closing':                                       'समापन',
  'Objection Handling':                            'आपत्ति निवारण',
  'Site Visit Persuasion':                         'साइट विज़िट अनुनय',
};

export const translateText = async (text) => {
  if (!text?.trim()) return text;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=hi&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url);
  const data = await res.json();
  return data[0].map(([t]) => t).join('');
};
