/**
 * The Prospects list as a CSV file, built in the browser from the rows GET /api/v1/prospects returns (the backend has
 * no export route). It holds what the list shows, under the same filters and the same permissions.
 */

export const LEADS_CSV_COLUMNS = [
  ['Name', (r) => r.full_name],
  ['Email', (r) => r.email],
  ['Phone', (r) => r.phone],
  ['Job title', (r) => r.job_title],
  ['Department', (r) => r.department],
  ['Stage', (r) => r.stage],
  ['Status', (r) => (r.is_lead ? 'Lead' : 'Prospect')],
  ['Score', (r) => (r.lead_score_summary?.lead_score == null ? '' : Math.round(r.lead_score_summary.lead_score))],
  ['Budget', (r) => r.custom_fields?.budget_max ?? r.budget_max],
  ['Assigned to', (r) => r.assigned_to],
  ['Lead owner', (r) => r.lead_owner],
  ['Source', (r) => r.source],
  ['Tags', (r) => (r.tags || []).join('; ')],
  ['City', (r) => r.city],
  ['State', (r) => r.state],
  ['Country', (r) => r.country],
  ['Created', (r) => r.created_at],
  ['Last contacted', (r) => r.contacted_at],
];

/**
 * One CSV cell. A value starting with = + - @ (or a tab/return) is prefixed with ' so a spreadsheet shows it as text
 * instead of running it as a formula: lead data comes from imports and forms, not only from staff.
 */
export function csvCell(value) {
  if (value == null) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Prospect API rows -> CSV text with a header row (CRLF lines, as spreadsheets expect). */
export function leadsToCsv(prospects) {
  const lines = [LEADS_CSV_COLUMNS.map(([header]) => csvCell(header)).join(',')];
  for (const row of prospects) lines.push(LEADS_CSV_COLUMNS.map(([, read]) => csvCell(read(row))).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/** A dated file name, e.g. prospects_2026-12-04.csv. */
export const leadsCsvFilename = (now = new Date()) => `prospects_${now.toISOString().slice(0, 10)}.csv`;
