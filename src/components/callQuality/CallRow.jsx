/** Call Quality page: one analysed call (scores, transcript, audio, manual override, report actions). */
import { Trash2, Download, Mail, PencilLine, Save, Music2, Loader2, Languages, MoreVertical } from 'lucide-react';
import { useEffect, useState, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import MultiEmailInput from '@/components/shared/MultiEmailInput';
import { deleteCallAnalysis, getCallAudio, downloadExecutiveReport, sendExecutiveReportEmail, saveManualScoreOverride, downloadBlob } from '@/lib/api';
import { toast } from 'sonner';
import { DIMENSIONS, LEAD_TYPE_STYLE, MANUAL_SCORE_FIELDS, UI_HI, buildManualDraft, computeWeightedOverall, getLeadType, safeFileName, scoreColor, scoreTextColor, translateText } from './callQualityUtils';
import { DimensionScore, ScoreStatusBadge } from './CallQualityParts';

export function CallRow({ call, isAdmin, onRefresh, onDelete, weights, selectMode, isSelected, onToggle }) {
  const [open, setOpen] = useState(false);
  const [audioUrl, setAudioUrl] = useState('');
  const [audioLoading, setAudioLoading] = useState(false);
  const [emails, setEmails] = useState([]);
  const emailsInputRef = useRef(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [draft, setDraft] = useState(() => buildManualDraft(call));
  const [liveCall, setLiveCall] = useState(null); // overrides call prop after manual save
  const [hindiMode, setHindiMode] = useState(false);
  const [translations, setTranslations] = useState(null);
  const [translating, setTranslating] = useState(false);

  const toggleHindi = async () => {
    if (hindiMode) { setHindiMode(false); return; }
    if (translations) { setHindiMode(true); return; }
    setTranslating(true);
    try {
      const fields = {
        summary: call.summary,
        outcome_explanation: call.outcome_explanation,
        outcome_category: call.outcome_category,
        ...Object.fromEntries(DIMENSIONS.map((d) => [d.expl, call[d.expl]])),
      };
      const entries = Object.entries(fields).filter(([, v]) => v);
      const translated = await Promise.all(entries.map(([, text]) => translateText(text)));
      const result = {};
      entries.forEach(([key], i) => { result[key] = translated[i]; });
      setTranslations(result);
      setHindiMode(true);
    } catch {
      toast.error('Translation failed');
    } finally {
      setTranslating(false);
    }
  };

  const effective = liveCall ?? call;
  const t = (field) => (hindiMode && translations?.[field]) ? translations[field] : effective[field];
  const ui = (text) => hindiMode ? (UI_HI[text] ?? text) : text;

  useEffect(() => {
    setDraft(buildManualDraft(call));
  }, [call]);

  useEffect(() => {
    if (!open || audioUrl) return;

    let cancelled = false;
    setAudioLoading(true);

    getCallAudio(call.audio_id)
      .then((res) => {
        if (cancelled) return;
        setAudioUrl(URL.createObjectURL(res.data));
      })
      .catch(() => {
        if (!cancelled) toast.error('Failed to load audio');
      })
      .finally(() => {
        if (!cancelled) setAudioLoading(false);
      });

    return () => { cancelled = true; };
  }, [open, call.audio_id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const updateDraft = (key, value) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleDelete = async (e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this call record from DB and Google Sheets? This cannot be undone.')) return;
    try {
      await deleteCallAnalysis(call.audio_id);
      toast.success('Call record deleted');
      onDelete?.(call.audio_id);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Delete failed');
    }
  };

  const saveManualEdits = async () => {
    setSavingEdit(true);
    try {
      const payload = {};
      MANUAL_SCORE_FIELDS.forEach(({ key, explKey }) => {
        const raw = draft[key];
        if (raw !== '' && raw !== null && raw !== undefined) {
          payload[key] = Number(raw);
        }
        const reason = draft[explKey]?.trim();
        if (reason) payload[explKey] = reason;
      });
      if (draft.notes?.trim()) payload.notes = draft.notes.trim();

      const res = await saveManualScoreOverride(call.audio_id, payload);
      if (res.data?.analysis) setLiveCall(res.data.analysis);
      toast.success('Scores updated');
      setEditOpen(false);
      onRefresh?.();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to update scores');
    } finally {
      setSavingEdit(false);
    }
  };

  const sendReport = async () => {
    const finalEmails = emailsInputRef.current?.flush() ?? emails;
    if (!finalEmails.length) {
      toast.error('Add at least one email address');
      return;
    }
    setSendingEmail(true);
    try {
      await Promise.all(finalEmails.map((to) => sendExecutiveReportEmail(call.audio_id, { to_email: to })));
      toast.success(`Report sent to ${finalEmails.length} recipient${finalEmails.length > 1 ? 's' : ''}`);
      setEmails([]);
      setEmailOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to send email');
    } finally {
      setSendingEmail(false);
    }
  };

  const downloadReport = async () => {
    if (hindiMode && translations) {
      const row = (label, value) => `"${label}","${String(value ?? '').replace(/"/g, '""')}"`;
      const lines = [
        row('कार्यकारी', call.username),
        row('रिकॉर्डिंग ID', call.recording_id || call.audio_id),
        row('कुल स्कोर', call.overall_score != null ? `${Math.round(call.overall_score)}/100` : '—'),
        row('कॉल प्रकार', call.is_monologue ? 'एकालाप' : 'संवाद'),
        row('परिणाम श्रेणी', translations.outcome_category || call.outcome_category || ''),
        '',
        row('कॉल सारांश', translations.summary || call.summary || ''),
        '',
        row('परिणाम', translations.outcome_explanation || call.outcome_explanation || ''),
        '',
        '"आयाम","स्कोर","विवरण"',
        ...DIMENSIONS.map(({ key, label, expl }) =>
          row(UI_HI[label] || label, call[key] != null ? Math.round(call[key]) : '—') +
          `,"${String(translations[expl] || call[expl] || '').replace(/"/g, '""')}"`
        ),
      ];
      const csv = '﻿' + lines.join('\n'); // BOM for Excel Hindi rendering
      const name = `${safeFileName(call.username || 'executive')}_${call.recording_id || call.audio_id}_hindi.csv`;
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), name);
      return;
    }
    try {
      const res = await downloadExecutiveReport(call.audio_id);
      const name = `${safeFileName(call.username || 'executive')}_${call.recording_id || call.audio_id}_report.xlsx`;
      downloadBlob(res.data, name);
    } catch (err) {
      toast.error('Failed to download report');
    }
  };

  return (
    <>
      <tr
        className={`border-b border-border transition-colors ${
          selectMode
            ? isSelected
              ? 'bg-[#F87217]/8 cursor-pointer'
              : 'hover:bg-[hsl(var(--surface-2))] cursor-pointer'
            : 'hover:bg-[hsl(var(--surface-2))] cursor-pointer'
        }`}
        onClick={() => {
          if (selectMode) { onToggle(call.audio_id); return; }
          setEditOpen(false); setOpen(true);
        }}
      >
        <td className="pl-4 py-3 w-8" onClick={(e) => e.stopPropagation()}>
          {selectMode && (
            <Checkbox
              checked={isSelected}
              onCheckedChange={() => onToggle(call.audio_id)}
            />
          )}
        </td>
        <td className="px-4 py-3 text-sm font-medium">
          <div className="flex items-center gap-2">
            <span>{call.username || '—'}</span>
            {call.manual_override && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500">
                Manual edit
              </span>
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
          {(() => {
            const raw = call.start_time || call.created_at;
            if (!raw) return '—';
            const d = new Date(raw);
            return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
          })()}
        </td>
        <td className="px-4 py-3 text-xs">
          <span className={`inline-flex px-2.5 py-1 rounded-full font-medium ${
            call.is_monologue ? 'bg-[#D85A30]/15 text-[#D85A30]' : 'bg-[#1D9E75]/15 text-[#1D9E75]'
          }`}>
            {call.is_monologue ? 'Monologue' : 'Dialogue'}
          </span>
        </td>
        <td className="px-4 py-3 text-xs">
          {(() => {
            const lt = getLeadType(call.outcome_category);
            if (!lt) return <span className="text-muted-foreground">—</span>;
            const { label, cls } = LEAD_TYPE_STYLE[lt];
            return <span className={`inline-flex px-2 py-0.5 rounded-full font-medium ${cls}`}>{label}</span>;
          })()}
        </td>
        <td className="px-4 py-3 text-xs text-muted-foreground">{call.outcome_category || '—'}</td>
        <td className="px-4 py-3">
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex flex-col gap-1.5 min-w-[160px]">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 bg-[hsl(var(--surface-2))] rounded-full h-2.5">
                      <div
                        className={`h-2.5 rounded-full ${scoreColor(call.overall_score)}`}
                        style={{ width: `${call.overall_score ?? 0}%` }}
                      />
                    </div>
                    <span className={`text-sm font-bold w-9 text-right tabular-nums ${scoreTextColor(call.overall_score)}`}>
                      {call.overall_score != null ? Math.round(call.overall_score) : '—'}
                    </span>
                  </div>
                  <ScoreStatusBadge score={call.overall_score} />
                </div>
              </TooltipTrigger>
              <TooltipContent
                side="top"
                className="p-3 space-y-1.5 max-w-[260px] bg-card text-[#1A1A1A] border border-[#E5E5E3] shadow-lg rounded-lg"
              >
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[#A8A8A3] mb-1">Score Breakdown</p>
                {DIMENSIONS.map(({ key, label }) => (
                  <div key={key} className="flex items-center justify-between gap-4 text-xs">
                    <span className="text-[#6B6B67]">{label}</span>
                    <span className={`font-semibold tabular-nums ${scoreTextColor(call[key])}`}>
                      {call[key] != null ? Math.round(call[key]) : '—'}
                    </span>
                  </div>
                ))}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </td>
        {isAdmin && (
          <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  title="More actions"
                  className="p-1.5 rounded-md text-muted-foreground hover:text-[#F87217] hover:bg-[#F87217]/10 transition-colors"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-44 p-1" align="end">
                <button
                  onClick={downloadReport}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-[hsl(var(--surface-2))] text-left"
                >
                  <Download className="w-4 h-4 text-muted-foreground" /> Download
                </button>
                <button
                  onClick={() => setEmailOpen(true)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-[hsl(var(--surface-2))] text-left"
                >
                  <Mail className="w-4 h-4 text-muted-foreground" /> Send via Email
                </button>
                <button
                  onClick={() => { setOpen(true); setEditOpen(true); }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-[hsl(var(--surface-2))] text-left"
                >
                  <PencilLine className="w-4 h-4 text-muted-foreground" /> Manual Edit
                </button>
                <button
                  onClick={handleDelete}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-red-50 text-red-600 text-left"
                >
                  <Trash2 className="w-4 h-4" /> Delete
                </button>
              </PopoverContent>
            </Popover>
          </td>
        )}
      </tr>

      {/* Email dialog */}
      <Dialog open={emailOpen} onOpenChange={setEmailOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Send report via email</DialogTitle>
            <p className="text-xs text-muted-foreground pt-1">
              {call.username || 'Executive'} — {call.recording_id || call.audio_id}
            </p>
          </DialogHeader>
          <div className="space-y-3">
            <MultiEmailInput ref={emailsInputRef} emails={emails} onChange={setEmails} />
            <p className="text-[11px] text-muted-foreground">Press Enter or comma to add each address.</p>
            <Button onClick={sendReport} disabled={sendingEmail} className="w-full">
              {sendingEmail ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Mail className="w-4 h-4 mr-2" />}
              Send Report{emails.length > 1 ? ` (${emails.length})` : ''}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setHindiMode(false); setEditOpen(false); } }}>
        <DialogContent className="max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
          <DialogHeader className="shrink-0 border-b border-border pb-3">
            <DialogTitle className="flex items-center gap-3 flex-wrap">
              <span>{call.username || 'Call details'}</span>
              {call.manual_override && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 font-normal">
                  Manual edit
                </span>
              )}
              <span className={`ml-auto text-lg font-bold tabular-nums ${scoreTextColor(call.overall_score)}`}>
                {call.overall_score != null ? `${Math.round(call.overall_score)}/100` : '—'}
              </span>
            </DialogTitle>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-[hsl(var(--surface-2))] px-2 py-1 text-[11px] font-mono text-muted-foreground">
                <span className="uppercase tracking-wide font-sans not-italic text-[9px] text-muted-foreground/70">ID</span>
                {call.recording_id || call.audio_id}
              </span>
              <span className={`inline-flex items-center rounded-md px-2 py-1 text-[11px] font-medium ${
                call.is_monologue ? 'bg-[#D85A30]/15 text-[#D85A30]' : 'bg-[#1D9E75]/15 text-[#1D9E75]'
              }`}>
                {call.is_monologue ? 'Monologue' : 'Dialogue'}
              </span>
              {call.outcome_category && (
                <span className="inline-flex items-center rounded-md bg-[#F87217]/10 text-[#F87217] px-2 py-1 text-[11px] font-medium">
                  {call.outcome_category}
                </span>
              )}
            </div>
          </DialogHeader>

          <div className="overflow-y-auto flex-1 space-y-5 pt-4">
            <div className="rounded-2xl border border-[#F87217]/15 bg-gradient-to-br from-[#F87217]/8 via-[#F87217]/4 to-transparent p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-[#F87217]/15 text-[#F87217] shrink-0">
                  <Music2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground leading-tight">Call Recording</p>
                  <p className="text-[11px] text-muted-foreground">
                    {call.duration ? `${Math.floor(call.duration / 60)}m ${Math.round(call.duration % 60)}s` : 'Audio playback'}
                  </p>
                </div>
              </div>
              {audioLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-3 px-1">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {ui('Loading audio…')}
                </div>
              ) : audioUrl ? (
                <audio
                  controls
                  src={audioUrl}
                  className="w-full h-11 rounded-lg [&::-webkit-media-controls-panel]:bg-card [&::-webkit-media-controls-panel]:rounded-lg"
                />
              ) : (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-3 px-1">
                  <Music2 className="w-4 h-4 opacity-50" />
                  No recording available
                </div>
              )}
            </div>

            {call.summary && (
              <div className="border-t border-border pt-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                  {hindiMode ? 'कॉल सारांश' : 'Call Summary'}
                </p>
                <p className="text-sm text-muted-foreground leading-relaxed">{call.summary}</p>
              </div>
            )}

            {call.outcome_explanation && (
              <div className="border-t border-border pt-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                  {hindiMode ? 'परिणाम' : 'Outcome'}
                </p>
                <p className="text-sm text-muted-foreground leading-relaxed">{call.outcome_explanation}</p>
              </div>
            )}

            {isAdmin && (
              <div className="border-t border-border pt-4 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                  Admin actions
                </p>

                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={downloadReport}>
                    <Download className="w-4 h-4 mr-2" />
                    Download Report
                  </Button>

                  <Button variant="outline" size="sm" onClick={() => setEmailOpen(true)}>
                    <Mail className="w-4 h-4 mr-2" />
                    Send via Email
                  </Button>

                  <Button variant="outline" size="sm" onClick={() => setEditOpen((p) => !p)}>
                    <PencilLine className="w-4 h-4 mr-2" />
                    Manual Edit
                  </Button>
                </div>

                {editOpen && (
                  <div className="space-y-4 rounded-xl border border-border bg-background p-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {MANUAL_SCORE_FIELDS.map(({ key, label, explKey }) => {
                        const original = call[key] ?? '';
                        const changed = draft[key] !== '' && String(draft[key]) !== String(original);
                        return (
                        <div key={key} className={`space-y-1 rounded-lg p-2 transition-colors ${changed ? 'bg-amber-50 border border-amber-200' : ''}`}>
                          <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                            {label}
                            {changed && <span className="text-[10px] text-amber-600 font-semibold">edited</span>}
                          </label>
                          <Input
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            value={draft[key]}
                            onChange={(e) => updateDraft(key, Math.round(Number(e.target.value)))}
                          />
                          {changed && (
                            <Textarea
                              value={draft[explKey]}
                              onChange={(e) => updateDraft(explKey, e.target.value)}
                              placeholder={`Reason for changing ${label} score…`}
                              className="text-xs min-h-[60px] mt-1"
                            />
                          )}
                        </div>
                      ); })}
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-border bg-[hsl(var(--surface-2))] px-4 py-3">
                      <div>
                        <p className="text-xs font-medium text-foreground">Overall Score (auto)</p>
                        <p className="text-[11px] text-muted-foreground">Recalculated from the parameters above on save.</p>
                      </div>
                      <span className={`text-2xl font-bold tabular-nums ${scoreTextColor(computeWeightedOverall(draft, weights))}`}>
                        {computeWeightedOverall(draft, weights)}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Notes</label>
                      <Textarea
                        value={draft.notes}
                        onChange={(e) => updateDraft('notes', e.target.value)}
                        placeholder="Add admin notes for this manual change"
                      />
                    </div>

                    <div className="flex gap-2">
                      <Button onClick={saveManualEdits} disabled={savingEdit}>
                        {savingEdit ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4 mr-2" />
                        )}
                        Save Changes
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setEditOpen(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {!editOpen && <div className="border-t border-border pt-4">
              <div className="flex items-center justify-between mb-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  {hindiMode ? 'स्कोर विवरण' : 'Score Breakdown'}
                </p>
                <Button
                  variant={hindiMode ? 'default' : 'outline'}
                  size="sm"
                  className="h-7 px-2.5 gap-1.5 text-xs"
                  onClick={toggleHindi}
                  disabled={translating}
                >
                  {translating
                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    : <Languages className="w-3.5 h-3.5" />}
                  {hindiMode ? 'EN' : 'हिंदी'}
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                {DIMENSIONS.map(({ key, label, expl }) => (
                  <DimensionScore
                    key={key}
                    label={ui(label)}
                    score={effective[key]}
                    explanation={t(expl)}
                  />
                ))}
              </div>
            </div>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
