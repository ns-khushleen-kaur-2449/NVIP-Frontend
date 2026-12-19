import { useEffect, useState } from 'react';
import { getTitleInference } from '@/lib/api';
import { SENIORITIES } from '@/lib/prospects';

export default function SenioritySelect({ value, jobTitle, onChange }) {
  const title = String(jobTitle ?? '').trim();
  const [detection, setDetection] = useState(null);
  useEffect(() => {
    if (!title) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const response = await getTitleInference(title);
        if (active) setDetection({ title, seniority: response?.data?.seniority ?? null });
      } catch {
        if (active) setDetection({ title, failed: true });
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [title]);

  const message = !title ? (value ? 'No job title to detect seniority from.' : 'Seniority not set: enter a job title or choose a level.')
    : detection?.title !== title ? 'Detecting seniority...'
      : detection.failed ? 'Detection unavailable. Seniority will be checked when saved.'
        : detection.seniority ? 'Detected: ' + detection.seniority
          : value ? 'No matching level in this job title.' : 'Seniority not set: no matching level in this job title.';
  return (
    <label className="block text-xs font-medium text-muted-foreground">
      Seniority
      <select aria-label="Seniority" value={value} onChange={(event) => onChange(event.target.value)}
        className="mt-1 h-9 w-full rounded-md border border-border bg-[hsl(var(--surface-2))] px-3 text-sm text-foreground">
        <option value="">Automatic from job title</option>
        {SENIORITIES.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      <span role="status" className="mt-1 block text-xs">{message}</span>
      {value && <span className="mt-1 block text-xs">Using selected seniority: {value}</span>}
    </label>
  );
}
