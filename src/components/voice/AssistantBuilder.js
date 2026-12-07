import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Badge } from '../ui/badge';
import { Switch } from '../ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { ScrollArea } from '../ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import AgentToolsPanel from './AgentToolsPanel';
import { Field, FieldMessages, OptionSelect, Section, TagInput, withCurrent } from './builder/BuilderFields';
import LanguageField from './builder/LanguageField';
import LeadFieldsSection from './builder/LeadFieldsSection';
import OpenerSection from './builder/OpenerSection';
import PromptModeSection from './builder/PromptModeSection';
import { CatalogWordsProblem, OpenerPreview, PromptText } from './builder/PreviewParts';
import {
  User, Building2, MessageSquare, ShieldCheck, Book, StickyNote, Cpu,
  Loader2, Plus, ListRestart, Save, Rocket, RotateCcw, AlertTriangle,
  CheckCircle2, FileEdit, History, Wrench, Sparkles, Pencil, Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  listBuilderConfigs, getBuilderConfig, createBuilderConfig, updateBuilderConfig, deleteBuilderConfig,
  previewBuilderConfig, publishBuilderConfig, rollbackBuilderConfig, retryBuilderConfig,
  getKnowledgeFiles, getCatalogItems, getLeadFieldRegistry, getCatalogTable, getCatalogSettings, getAgentLanguages,
  getAssistants,
} from '../../lib/api';
import { AuthContext } from '../../lib/AuthContext';
import { ROLES } from '../../lib/rbac';
import { DEFAULT_LEAD_FIELDS, allProblems, problemsFrom } from '../../lib/builderPersonalization';
import { directionOf, languageOf, needsGender } from '../../lib/builderLanguages';
import { formatCurrency } from '../../lib/utils';

// Option values mirror the backend contract in
// app/schemas/requests/assistant_builder.py and the vocabularies in
// app/features/assistant_builder/ (sections/, i18n/).
// Radix Select has no empty value: "unset" stands for no persona gender (neutral phrasing).
const PERSONA_GENDERS = [
  { value: 'unset', label: 'Not set (neutral)' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
];
const SALUTATIONS = [
  { value: 'first_name', label: 'By first name' },
  { value: 'formal', label: 'Formal (title and last name)' },
  { value: 'none', label: 'No name' },
];
const PITCH_MODES = [
  { value: 'none', label: 'Nothing specific', hint: 'Just understand what they need' },
  { value: 'selected', label: 'Pick from catalog', hint: 'Choose the products to feature' },
  { value: 'latest', label: 'Newest arrivals', hint: 'The latest products in your catalog' },
  { value: 'custom', label: 'Write my own', hint: 'Offers or points to talk about' },
];
const PITCH_MAX_ITEMS = 10;
const TALKING_POINTS_MAX = 2000;
const PROMPT_OVERRIDE_MAX = 30000;
const GOALS = [
  { value: 'qualify_leads', label: 'Qualify leads', hint: 'Understand needs, suggest options, offer a visit' },
  { value: 'book_appointment', label: 'Book appointments', hint: 'Go straight to scheduling a visit' },
  { value: 'answer_questions', label: 'Answer questions', hint: 'Handle enquiries, then qualify if interested' },
];
const TONES = [
  { value: 'friendly', label: 'Friendly' },
  { value: 'professional', label: 'Professional' },
  { value: 'energetic', label: 'Energetic' },
  { value: 'calm', label: 'Calm' },
];
const APPROACHES = [
  { value: 'consultative', label: 'Consultative', hint: 'Understand first, then recommend' },
  { value: 'direct', label: 'Direct', hint: 'Get to key requirements quickly' },
  { value: 'soft', label: 'Soft', hint: 'Let the customer lead' },
];
const LENGTHS = [
  { value: 'concise', label: 'Concise' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'detailed', label: 'Detailed' },
];
// The industry is a label: what the agent says and asks comes from the tenant's Catalog (its fields and words,
// or a preset applied there), never from this value.  Any industry may be typed; these are suggestions.
export const INDUSTRY_SUGGESTIONS = ['Automobile dealership', 'Real estate', 'Textile', 'Insurance', 'Education',
  'Healthcare', 'Retail', 'Travel', 'Financial services', 'Software'];
// LEGACY_INDUSTRY_KEYS: the two industries stored as keys before free-text industries (older versions and the
// presets use them).  The only place frontend code names them (app/tests/test_no_vertical_branches.py allows it).
const LEGACY_INDUSTRY_KEYS = { automobile: 'Automobile dealership', real_estate: 'Real estate' };
export const industryName = (value) => LEGACY_INDUSTRY_KEYS[value] || value || '';
// What a typed industry is stored as: a case-insensitive match on a legacy key or its name is that key (as
// picking the suggestion would be); anything else as typed.  Trimmed on save and when the field is left.
export const industryValue = (text) => {
  const clean = (text || '').replace(/\s+/g, ' ').trimStart().slice(0, 50);
  const typed = clean.trim().toLowerCase();
  const known = Object.entries(LEGACY_INDUSTRY_KEYS).find(([key, name]) => [key, name.toLowerCase()].includes(typed));
  return known ? known[0] : clean;
};
// Always offered after the catalog's own questions.
export const GENERIC_QUALIFICATION = ['budget', 'timeline', 'decision maker'];

/**
 * "What to qualify" suggestions: the labels of the tenant's catalog fields the agent asks about (ask_lead, in
 * ask_order, in the assistant's language else English), then the generic ones, without repeats.
 */
export function qualificationSuggestions(columns, language) {
  const asked = (columns || []).filter((c) => c.ask_lead)
    .sort((a, b) => (a.ask_order ?? Infinity) - (b.ask_order ?? Infinity) || (a.position ?? 0) - (b.position ?? 0))
    .map((c) => ((c.labels && c.labels[language]) || c.label || '').trim().toLowerCase())
    .filter(Boolean);
  const seen = new Set();
  return [...asked, ...GENERIC_QUALIFICATION].filter((s) => !seen.has(s) && seen.add(s));
}

/** The note shown when the typed industry is not the preset the tenant's catalog was set up with. */
export function presetMismatch(preset, vertical) {
  if (!preset || !(vertical || '').trim() || industryValue(vertical) === preset) return null;
  return `Your catalog uses the ${industryName(preset)} setup; the agent's questions and words come from there.`;
}
const RULES = [
  { key: 'one_question_at_a_time', label: 'One question at a time', hint: 'Ask a single question per turn and wait.' },
  { key: 'no_unlisted_pricing', label: 'No unlisted pricing', hint: 'Never guess a price or range that no tool returned.' },
  { key: 'check_stock_before_confirming', label: 'Check stock before confirming', hint: 'Only call something available if the catalog says so.' },
  { key: 'transfer_on_request', label: 'Hand over on request', hint: 'Route to a human when the customer asks for one.' },
];
const VOICE_STACK_LABELS = {
  stt: { 'deepgram-nova-3': 'Deepgram Nova-3' },
  llm: { groq: 'Groq', openai: 'OpenAI' },
  tts: { '11labs': 'ElevenLabs', vapi: 'Vapi' },
};
const CUSTOM_INSTRUCTIONS_MAX = 5000;

const STATUS_STYLES = {
  published: { label: 'Published', className: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/25' },
  syncing: { label: 'Syncing', className: 'bg-blue-500/10 text-blue-600 border-blue-500/25' },
  sync_failed: { label: 'Sync failed', className: 'bg-red-500/10 text-red-600 border-red-500/25' },
  superseded: { label: 'Superseded', className: 'bg-muted text-muted-foreground border-border' },
  draft: { label: 'Draft', className: 'bg-amber-500/10 text-amber-600 border-amber-500/25' },
};

const defaultForm = () => ({
  assistant: {
    name: '',
    language: 'en',
    goal: 'qualify_leads',
    tone: 'friendly',
    sales_approach: 'consultative',
    conversation_length: 'balanced',
    first_message: '',
    persona_gender: '',
    salutation_style: 'first_name',
    default_call_reason: '',
  },
  business: { company: '', vertical: '', locations: [], description: '' },
  target_customer: '',
  qualification: [],
  rules: {
    one_question_at_a_time: true,
    no_unlisted_pricing: true,
    check_stock_before_confirming: true,
    transfer_on_request: true,
  },
  knowledge_ids: [],
  pitch: { mode: 'none', item_ids: [], latest_count: 2, talking_points: '' },
  // Tool names chosen in the Tools tab; the prompt and the published agent use exactly these.
  tools: [],
  voice_stack: { stt: 'deepgram-nova-3', llm: 'groq', tts: '11labs' },
  custom_instructions: '',
  // Hand-edited system prompt; empty means use the generated one. Setting or changing it is Super Admin only.
  prompt_override: '',
  prompt_override_reason: '',
  // guided | custom (Tenant Admin only): in custom mode the client's instructions and opener replace the
  // generated conversation layers; the platform's safety layers and tools stay.
  prompt_mode: 'guided',
  custom_system_prompt: '',
  custom_first_message: '',
  // Customer details on calls (lead_fields). New agents start on; agents saved before this
  // existed load with it off and keep their opener and call details until someone turns it on.
  personalized: true,
  lead_fields: DEFAULT_LEAD_FIELDS,
  policy: { opener_mentions_reason: false },
});

// Merge a stored payload over the defaults so older versions missing a field still load.
export const formFromPayload = (payload) => {
  const base = defaultForm();
  if (!payload) return base;
  return {
    ...base,
    ...payload,
    assistant: {
      ...base.assistant,
      ...(payload.assistant || {}),
      first_message: payload.assistant?.first_message || '',
      persona_gender: payload.assistant?.persona_gender || '',
      salutation_style: payload.assistant?.salutation_style || 'first_name',
      default_call_reason: payload.assistant?.default_call_reason || '',
    },
    business: { ...base.business, ...(payload.business || {}), description: payload.business?.description || '' },
    rules: { ...base.rules, ...(payload.rules || {}) },
    voice_stack: { ...base.voice_stack, ...(payload.voice_stack || {}) },
    pitch: {
      ...base.pitch,
      ...(payload.pitch || {}),
      item_ids: (payload.pitch?.item_ids || []).map(String),
      talking_points: payload.pitch?.talking_points || '',
    },
    tools: payload.tools || [],
    custom_instructions: payload.custom_instructions || '',
    prompt_override: payload.prompt_override || '',
    prompt_override_reason: payload.prompt_override_reason || '',
    prompt_mode: payload.prompt_mode || 'guided',
    custom_system_prompt: payload.custom_system_prompt || '',
    custom_first_message: payload.custom_first_message || '',
    personalized: Array.isArray(payload.lead_fields),
    lead_fields: (payload.lead_fields || []).map((f) => ({ key: f.key, usage: f.usage, mask: f.mask || 'none', label: f.label || '' })),
    policy: { ...base.policy, ...(payload.policy || {}) },
  };
};

// The exact AssistantBuilderConfig shape (the backend forbids unknown top-level fields).
export const toPayload = (form) => ({
  assistant: {
    ...form.assistant,
    name: form.assistant.name.trim(),
    first_message: form.assistant.first_message.trim() || null,
    persona_gender: form.assistant.persona_gender || null,
    default_call_reason: form.assistant.default_call_reason.trim() || null,
  },
  business: { ...form.business, company: form.business.company.trim(), vertical: form.business.vertical.trim(),
    description: form.business.description.trim() || null },
  target_customer: form.target_customer.trim(),
  qualification: form.qualification,
  rules: form.rules,
  knowledge_ids: form.knowledge_ids,
  // The server fills pitch.items (names) from the tenant's catalog when it saves.
  pitch: {
    mode: form.pitch.mode,
    item_ids: form.pitch.mode === 'selected' ? form.pitch.item_ids : [],
    latest_count: form.pitch.latest_count,
    talking_points: form.pitch.mode === 'none' ? null : form.pitch.talking_points.trim() || null,
  },
  // The server validates the selection and stores what it resolves to (tool_refs).
  tools: form.tools,
  voice_stack: form.voice_stack,
  custom_instructions: form.custom_instructions.trim() || null,
  prompt_override: form.prompt_override.trim() || null,
  prompt_override_reason: form.prompt_override_reason.trim() || null,
  prompt_mode: form.prompt_mode,
  // Kept in guided mode too, so switching back and forth doesn't lose the text (guided ignores it).
  custom_system_prompt: form.custom_system_prompt.trim() || null,
  custom_first_message: form.custom_first_message.trim() || null,
  // null keeps the agent's pre-selection behaviour (see LeadFieldsSection).
  lead_fields: form.personalized
    ? form.lead_fields.map((f) => ({ key: f.key, usage: f.usage, mask: f.mask, label: f.label.trim() || null }))
    : null,
  policy: form.personalized ? form.policy : null,
});

// The generated text unchanged (or blank) is not an edit; the prompt stays auto-generated.
const promptOverrideFrom = (draft, generated) => {
  const text = draft.trim();
  return text && text !== (generated || '').trim() ? text : null;
};

const missingFields = (form) => [
  !form.assistant.name.trim() && 'Agent name',
  !form.business.company.trim() && 'Company',
  !form.target_customer.trim() && 'Target customer',
  !form.business.vertical.trim() && 'Industry',
  form.pitch.mode === 'selected' && !form.pitch.item_ids.length && 'Products to feature',
  form.prompt_mode === 'custom' && !form.custom_system_prompt.trim() && 'Your instructions',
].filter(Boolean);

// Text that stops being used when the prompt mode changes (the warning before switching).
export const unusedAfterSwitch = (form, next) => (next === 'custom'
  ? [form.assistant.first_message.trim() && 'the opening line', form.custom_instructions.trim() && 'business notes',
    form.pitch.mode !== 'none' && 'what to pitch', form.qualification.length > 0 && 'what to qualify',
    form.prompt_override.trim() && 'the hand-edited prompt (it still takes precedence)']
  : [form.custom_system_prompt.trim() && 'your instructions', form.custom_first_message.trim() && 'your opening line']
).filter(Boolean);

const errorDetail = (e, fallback) => {
  const detail = e?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  // The builder lists every problem with a selection or the first message as plain strings.
  if (Array.isArray(detail) && detail.length && detail.every((d) => typeof d === 'string')) return detail.join('; ');
  if (Array.isArray(detail) && detail[0]?.msg) {
    const field = (detail[0].loc || []).filter((p) => p !== 'body').join('.');
    return field ? `${field}: ${detail[0].msg}` : detail[0].msg;
  }
  return fallback;
};

function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.draft;
  return <Badge variant="outline" className={style.className}>{style.label}</Badge>;
}

export default function AssistantBuilder() {
  const user = useContext(AuthContext)?.user;
  // The backend enforces these (custom_prompt.validate); the UI only hides or locks.
  const canUseCustomMode = user?.role === ROLES.TENANT_ADMIN;
  const canEditRawPrompt = false;
  const canDeleteAgents = user?.role === ROLES.TENANT_ADMIN;  // the backend enforces it too
  const [view, setView] = useState('list'); // 'list' | 'editor'
  const [configs, setConfigs] = useState([]);
  const [deletingId, setDeletingId] = useState(null);
  const [assignedAgents, setAssignedAgents] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  const [config, setConfig] = useState(null); // BuilderConfigResponse of the config being edited
  const [form, setForm] = useState(defaultForm);
  const [savedSnapshot, setSavedSnapshot] = useState(null);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState('');

  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(null);
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [promptDraft, setPromptDraft] = useState('');
  const previewSeq = useRef(0);

  const [knowledgeFiles, setKnowledgeFiles] = useState([]);
  const [catalogItems, setCatalogItems] = useState([]);
  const [catalogColumns, setCatalogColumns] = useState([]);  // the tenant's catalog fields (What to qualify)
  const [catalogPreset, setCatalogPreset] = useState(null);
  const [registry, setRegistry] = useState(null);
  const [registryLoading, setRegistryLoading] = useState(false);
  // Problems from the last preview or save (422), shown against their fields.
  const [problems, setProblems] = useState(() => problemsFrom(null));
  // GET /api/v1/agent-instances/languages: what the agent may speak (drafts only for test tenants), with voice readiness.
  const [languages, setLanguages] = useState([]);
  const [languagesLoading, setLanguagesLoading] = useState(false);
  // A publish the server refused (400: a voice missing for the language, a draft pack, a changed tool): kept on
  // screen until the next publish, not only in a toast.
  const [publishProblem, setPublishProblem] = useState(null);

  const payload = useMemo(() => toPayload(form), [form]);
  const payloadKey = useMemo(() => JSON.stringify(payload), [payload]);
  // An open prompt edit counts as a change, so Save / Publish keep it even without Apply.
  const savePayload = useMemo(() => {
    if (!editingPrompt) return payload;
    return { ...payload, prompt_override: promptOverrideFrom(promptDraft, preview?.generated_prompt) };
  }, [payload, editingPrompt, promptDraft, preview]);
  const isDirty = savedSnapshot !== JSON.stringify(savePayload);
  const custom = form.prompt_mode === 'custom';
  const language = form.assistant.language;
  const direction = directionOf(languages, language);
  const genderRequired = needsGender(languages, language);
  const missing = [...missingFields(form),
    ...(genderRequired && !form.assistant.persona_gender ? ["agent's gender"] : [])];

  const fetchConfigs = useCallback(async () => {
    setLoadingList(true);
    const [configsResult, agentsResult] = await Promise.allSettled([listBuilderConfigs(), getAssistants()]);
    if (configsResult.status === 'fulfilled') setConfigs(configsResult.value.data || []);
    else toast.error(errorDetail(configsResult.reason, 'Failed to load agents'));
    if (agentsResult.status === 'fulfilled') {
      setAssignedAgents((agentsResult.value.data || []).filter((agent) => agent.status === 'imported'));
    } else setAssignedAgents([]);
    setLoadingList(false);
  }, []);

  useEffect(() => {
    if (view === 'list') fetchConfigs();
  }, [view, fetchConfigs]);

  const handleDeleteAgent = async (e, config) => {
    e.stopPropagation();  // the card itself opens the editor
    if (!window.confirm(`Delete ${config.name}? It is removed from Vapi and can no longer place calls. `
      + 'Its call history is kept.')) return;
    setDeletingId(config.id);
    try {
      await deleteBuilderConfig(config.id);
      setConfigs((current) => current.filter((c) => c.id !== config.id));
      toast.success(`${config.name} deleted`);
    } catch (err) {
      toast.error(errorDetail(err, 'Failed to delete the agent'));
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    if (view !== 'editor') return;
    getKnowledgeFiles()
      .then((res) => setKnowledgeFiles(res.data || []))
      .catch(() => setKnowledgeFiles([]));
    getCatalogItems()
      .then((res) => setCatalogItems(res.data?.items || []))
      .catch(() => setCatalogItems([]));
    getCatalogTable({ rows: false })  // the fields only, no products
      .then((res) => setCatalogColumns(res.data?.columns || []))
      .catch(() => setCatalogColumns([]));
    getCatalogSettings()
      .then((res) => setCatalogPreset(res.data?.preset || null))
      .catch(() => setCatalogPreset(null));  // Sales Reps may not read settings: no note
    setLanguagesLoading(true);
    getAgentLanguages()
      .then((res) => setLanguages(res.data || []))
      .catch(() => setLanguages([]))
      .finally(() => setLanguagesLoading(false));
    setRegistryLoading(true);
    getLeadFieldRegistry()
      .then((res) => setRegistry(res.data))
      .catch(() => setRegistry(null))
      .finally(() => setRegistryLoading(false));
  }, [view]);

  // Live prompt preview, debounced. Stale responses are dropped by sequence number.
  useEffect(() => {
    if (view !== 'editor') return undefined;
    if (missing.length) {
      setPreview(null);
      setPreviewError(null);
      return undefined;
    }
    const seq = ++previewSeq.current;
    const timer = setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const res = await previewBuilderConfig(JSON.parse(payloadKey));
        if (seq === previewSeq.current) {
          setPreview(res.data);
          setPreviewError(null);
          setProblems(problemsFrom(null));
        }
      } catch (e) {
        if (seq === previewSeq.current) {
          setPreviewError(errorDetail(e, 'Preview failed'));
          setProblems(problemsFrom(e));
        }
      } finally {
        if (seq === previewSeq.current) setPreviewLoading(false);
      }
    }, 600);
    return () => clearTimeout(timer);
    // missing is derived from form, which payloadKey already tracks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payloadKey, view]);

  const loadConfig = (data) => {
    setConfig(data);
    setEditingPrompt(false);
    const loaded = formFromPayload(data.latest?.payload);
    setForm(loaded);
    setSavedSnapshot(JSON.stringify(toPayload(loaded)));
    setSelectedVersion(String(data.current_version));
  };

  const openNew = () => {
    setConfig(null);
    setForm(defaultForm());
    setSavedSnapshot(null);
    setSelectedVersion('');
    setPreview(null);
    setEditingPrompt(false);
    setView('editor');
  };

  const openExisting = async (id) => {
    try {
      const res = await getBuilderConfig(id);
      loadConfig(res.data);
      setView('editor');
    } catch (e) {
      toast.error(errorDetail(e, 'Failed to load agent'));
    }
  };

  const refreshConfig = async (id) => {
    try {
      const res = await getBuilderConfig(id);
      loadConfig(res.data);
    } catch {
      /* the action's own error toast is enough */
    }
  };

  const startPromptEdit = () => {
    setPromptDraft(preview?.prompt || '');
    setEditingPrompt(true);
  };

  const applyPromptEdit = () => {
    update('prompt_override', promptOverrideFrom(promptDraft, preview?.generated_prompt) || '');
    setEditingPrompt(false);
  };

  const resetPrompt = () => {
    update('prompt_override', '');
    setEditingPrompt(false);
  };

  const switchMode = (next) => {
    const unused = unusedAfterSwitch(form, next);
    if (unused.length && !window.confirm(
      `Switch to ${next === 'custom' ? 'custom' : 'guided'} prompt mode? This won't be used any more: ${unused.join(', ')}. `
      + 'It is kept, so you can switch back.')) return;
    update('prompt_mode', next);
  };

  const update = (path, value) => {
    setForm((prev) => {
      const [section, key] = path.split('.');
      if (!key) return { ...prev, [section]: value };
      return { ...prev, [section]: { ...prev[section], [key]: value } };
    });
  };

  // Saving always creates a new immutable version (v1 on create).
  const save = async () => {
    if (missing.length) {
      toast.error(`Please fill in: ${missing.join(', ')}`);
      return null;
    }
    setSaving(true);
    try {
      const res = config
        ? await updateBuilderConfig(config.id, savePayload)
        : await createBuilderConfig(savePayload);
      loadConfig(res.data);
      toast.success(`Saved as version ${res.data.current_version}`);
      return res.data;
    } catch (e) {
      toast.error(errorDetail(e, 'Failed to save agent'));
      setProblems(problemsFrom(e));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const runPublish = async (action, configId, version, successMessage) => {
    setPublishing(true);
    setPublishProblem(null);
    let published = false;
    try {
      const res = await action(configId, version);
      toast.success(`${successMessage} (version ${res.data.version})`);
      published = true;
    } catch (e) {
      const message = errorDetail(e, 'Publishing to Vapi failed. See the version status for details.');
      toast.error(message);
      if (e?.response?.status === 400) setPublishProblem(message);
    } finally {
      await refreshConfig(configId);
      setPublishing(false);
    }
    // Back to the agents list once it is live (the list reloads); a failure stays here to show why.
    if (published) setView('list');
  };

  const publishLatest = async () => {
    let target = config;
    if (!target || isDirty) {
      target = await save();
      if (!target) return;
    }
    await runPublish(publishBuilderConfig, target.id, target.current_version, 'Published to Vapi');
  };

  const publishSelected = async () => {
    const version = Number(selectedVersion);
    if (!config || !version) return;
    if (config.latest?.status === 'sync_failed' && version === config.current_version) {
      await runPublish(retryBuilderConfig, config.id, version, 'Retried publish');
    } else if (config.published_version && version < config.published_version) {
      if (!window.confirm(`Roll the live assistant back to version ${version}?`)) return;
      await runPublish(rollbackBuilderConfig, config.id, version, 'Rolled back');
    } else {
      await runPublish(publishBuilderConfig, config.id, version, 'Published to Vapi');
    }
  };

  // ── List view ────────────────────────────────────────────────
  if (view === 'list') {
    return (
      <div className="flex flex-col h-full bg-card text-foreground overflow-hidden rounded-xl border border-border">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div>
            <h2 className="text-xl font-bold">Agent Builder</h2>
            <p className="text-sm text-muted-foreground">Configure, version and publish your voice agents</p>
          </div>
          <Button onClick={openNew} className="bg-primary text-primary-foreground">
            <Plus className="w-4 h-4 mr-2" /> Create agent
          </Button>
        </div>

        <ScrollArea className="flex-1 p-6">
          {loadingList ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : configs.length === 0 && assignedAgents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center border-2 border-dashed border-border rounded-xl">
              <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
                <User className="w-8 h-8 text-muted-foreground" />
              </div>
              <h3 className="text-lg font-semibold">No agents yet</h3>
              <p className="text-sm text-muted-foreground max-w-xs mt-1">
                Describe your business and goal; the builder writes a safe prompt for you.
              </p>
              <Button onClick={openNew} variant="outline" className="mt-6">Build your first agent</Button>
            </div>
          ) : (
            <div className="space-y-8">
              {configs.length > 0 && <section aria-labelledby="your-agents-heading" className="space-y-3">
                {assignedAgents.length > 0 && <h3 id="your-agents-heading" className="text-base font-semibold">Agents you can edit</h3>}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {configs.map((c) => {
                const p = c.latest?.payload || {};
                const goal = GOALS.find((g) => g.value === p.assistant?.goal)?.label;
                return (
                  <Card key={c.id} className="group hover:border-primary/50 transition-all cursor-pointer" onClick={() => openExisting(c.id)}>
                    <CardContent className="p-6">
                      <div className="flex items-start justify-between mb-4">
                        <div className="w-12 h-12 rounded-xl bg-muted border border-border flex items-center justify-center">
                          <User className="w-6 h-6 text-muted-foreground" />
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={c.latest?.status} />
                          {canDeleteAgents && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              title={`Delete ${c.name}`} aria-label={`Delete ${c.name}`} data-testid={`delete-agent-${c.id}`}
                              disabled={deletingId === c.id} onClick={(e) => handleDeleteAgent(e, c)}>
                              {deletingId === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                            </Button>
                          )}
                        </div>
                      </div>
                      <h4 className="font-bold leading-none">{c.name}</h4>
                      <p className="text-xs text-muted-foreground mt-2 line-clamp-1">
                        {[p.business?.company, goal].filter(Boolean).join(' · ') || 'No details'}
                      </p>
                      <div className="mt-6 pt-4 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <History className="w-3 h-3" />
                          v{c.current_version}
                          {c.published_version ? ` · live v${c.published_version}` : ' · not published'}
                        </span>
                        <span className="flex items-center gap-1 text-primary">
                          <FileEdit className="w-3 h-3" /> Edit
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
                </div>
              </section>}
              {assignedAgents.length > 0 && <section aria-labelledby="assigned-agents-heading" className="space-y-3">
                <h3 id="assigned-agents-heading" className="text-base font-semibold">Assigned agents</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {assignedAgents.map((agent) => <Card key={agent.id} role="button" tabIndex={0}
                    aria-label={`${agent.name} assigned by admin; contact admin for changes`}
                    className="border-blue-500/30 cursor-pointer" onClick={() => toast.info('Assigned to you by the admin', {
                      description: 'Contact your admin for changes to this agent.',
                    })} onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        toast.info('Assigned to you by the admin', { description: 'Contact your admin for changes to this agent.' });
                      }
                    }}>
                    <CardContent className="p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2"><h4 className="font-bold">{agent.name}</h4><Badge variant="outline" className="text-blue-500 border-blue-500/30">Assigned by admin</Badge></div>
                      <p className="text-xs text-muted-foreground break-all">{agent.vapi_assistant_id}</p>
                      <p className="text-sm">Assigned to you by the admin. Contact your admin for changes.</p>
                    </CardContent>
                  </Card>)}
                </div>
              </section>}
            </div>
          )}
        </ScrollArea>
      </div>
    );
  }

  // ── Editor view ──────────────────────────────────────────────
  const latestStatus = config?.latest?.status;
  const versionOptions = config ? Array.from({ length: config.current_version }, (_, i) => config.current_version - i) : [];
  const selectedNum = Number(selectedVersion);
  const selectedAction = !config ? '' :
    latestStatus === 'sync_failed' && selectedNum === config.current_version ? 'Retry publish' :
    config.published_version && selectedNum < config.published_version ? 'Roll back to this version' :
    selectedNum === config.published_version ? 'Re-publish this version' : 'Publish this version';

  return (
    <div className="flex flex-col h-full bg-background text-foreground overflow-hidden rounded-xl border border-border">
      <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-card shrink-0 gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setView('list')} className="text-muted-foreground">
            <ListRestart className="w-4 h-4 mr-2" /> Back to agents
          </Button>
          <div className="hidden sm:block">
            <p className="text-sm font-semibold leading-none">{config?.name || 'New agent'}</p>
            <p className="text-[11px] text-muted-foreground mt-1">
              {config ? `Version ${config.current_version}${config.published_version ? ` · live v${config.published_version}` : ''}` : 'Not saved yet'}
              {isDirty && config ? ' · unsaved changes' : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {config && <StatusBadge status={latestStatus} />}
          <Button variant="outline" size="sm" onClick={save} disabled={saving || publishing || (!!config && !isDirty)}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            {config ? 'Save new version' : 'Save draft'}
          </Button>
          <Button size="sm" onClick={publishLatest} disabled={saving || publishing} className="bg-primary text-primary-foreground">
            {publishing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Rocket className="w-4 h-4 mr-2" />}
            {isDirty || !config ? 'Save & publish' : 'Publish'}
          </Button>
        </div>
      </div>

      {publishProblem && (
        <div role="alert" className="flex items-start gap-2 px-6 py-2.5 text-sm bg-amber-500/10 border-b border-amber-500/20 text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>Not published: {publishProblem}</span>
        </div>
      )}

      {latestStatus === 'sync_failed' && config?.latest?.sync_error && (
        <div className="flex items-start gap-2 px-6 py-2.5 text-sm bg-red-500/10 border-b border-red-500/20 text-red-700 dark:text-red-400">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>Version {config.current_version} failed to sync with Vapi: {config.latest.sync_error}</span>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        <ScrollArea className="flex-1 border-r border-border bg-card">
          <div className="p-8 space-y-10 max-w-3xl mx-auto pb-20">
            <Section icon={User} title="Agent identity" description="Who the agent is and what it should achieve">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Agent name" required>
                  <Input dir="auto" value={form.assistant.name} maxLength={255} onChange={(e) => update('assistant.name', e.target.value)} placeholder="e.g. Riya" className="bg-muted border-border" />
                </Field>
                <Field label="Language">
                  <LanguageField languages={languages} loading={languagesLoading} value={language}
                    gender={form.assistant.persona_gender} errors={problems.language}
                    onChange={(v) => update('assistant.language', v)} />
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field
                  label="Agent's gender"
                  required={genderRequired}
                  hint={genderRequired
                    ? `Required for ${languageOf(languages, language)?.name || 'this language'}: the agent's own words change with it, and so does the voice.`
                    : 'Match the voice. In languages where the agent\'s own words change with it, they follow this.'}
                >
                  <OptionSelect
                    ariaLabel="Agent's gender"
                    value={form.assistant.persona_gender || 'unset'}
                    onChange={(v) => update('assistant.persona_gender', v === 'unset' ? '' : v)}
                    options={genderRequired ? PERSONA_GENDERS.filter((g) => g.value !== 'unset') : PERSONA_GENDERS}
                  />
                  <FieldMessages errors={problems.persona_gender} />
                </Field>
                <Field
                  label="Greeting style"
                  hint={form.personalized ? 'Formal needs last name (Greet) and a title or gender custom field; otherwise it uses the first name.'
                    : 'Turn on customer details to greet leads by name.'}
                >
                  <OptionSelect
                    ariaLabel="Greeting style"
                    value={form.assistant.salutation_style}
                    onChange={(v) => update('assistant.salutation_style', v)}
                    options={SALUTATIONS}
                    disabled={!form.personalized}
                  />
                </Field>
              </div>
              <Field label="Call goal">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {withCurrent(GOALS, form.assistant.goal).map((g) => (
                    <button
                      key={g.value}
                      type="button"
                      onClick={() => update('assistant.goal', g.value)}
                      className={`text-left rounded-lg border p-3 transition-colors ${form.assistant.goal === g.value ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/40'}`}
                    >
                      <p className="text-sm font-medium">{g.label}</p>
                      {g.hint && <p className="text-[11px] text-muted-foreground mt-1">{g.hint}</p>}
                    </button>
                  ))}
                </div>
              </Field>
            </Section>

            <PromptModeSection
              mode={form.prompt_mode}
              onMode={switchMode}
              prompt={form.custom_system_prompt}
              onPrompt={(v) => update('custom_system_prompt', v)}
              canEdit={canUseCustomMode}
              errors={problems.custom_prompt}
            />

            <OpenerSection
              personalized={form.personalized}
              firstMessage={custom ? form.custom_first_message : form.assistant.first_message}
              onFirstMessage={(v) => (custom
                ? canUseCustomMode && update('custom_first_message', v)
                : update('assistant.first_message', v))}
              leadFields={form.lead_fields}
              mentionsReason={form.policy.opener_mentions_reason}
              onMentionsReason={(v) => update('policy.opener_mentions_reason', v)}
              defaultReason={form.assistant.default_call_reason}
              onDefaultReason={(v) => update('assistant.default_call_reason', v)}
              generated={preview?.first_message}
              dir={direction}
              errors={custom ? { ...problems, first_message: problems.custom_first_message } : problems}
              warnings={preview?.first_message_warnings || []}
            />

            {problems.catalog_words.map((m) => <CatalogWordsProblem key={m} message={m} />)}

            <LeadFieldsSection
              enabled={form.personalized}
              onToggle={(v) => update('personalized', v)}
              leadFields={form.lead_fields}
              onChange={(v) => update('lead_fields', v)}
              registry={registry}
              loading={registryLoading}
              errors={problems.lead_fields}
            />

            <Section icon={Building2} title="Business" description="Facts the agent can say about your business">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Company" required>
                  <Input dir="auto" value={form.business.company} maxLength={255} onChange={(e) => update('business.company', e.target.value)} placeholder="e.g. Apex Motors" className="bg-muted border-border" />
                </Field>
                <Field label="Industry" required hint="Any industry. What the agent asks and says comes from your Catalog.">
                  <Input dir="auto" list="industry-suggestions" value={industryName(form.business.vertical)} maxLength={50}
                    onChange={(e) => update('business.vertical', industryValue(e.target.value))}
                    onBlur={(e) => update('business.vertical', industryValue(e.target.value.trim()))}
                    placeholder="e.g. Textile, Insurance, Real estate" aria-label="Industry" className="bg-muted border-border" />
                  <datalist id="industry-suggestions">
                    {INDUSTRY_SUGGESTIONS.map((name) => <option key={name} value={name} />)}
                  </datalist>
                  {presetMismatch(catalogPreset, form.business.vertical) && (
                    <p className="text-xs text-muted-foreground" role="note">{presetMismatch(catalogPreset, form.business.vertical)}</p>
                  )}
                </Field>
              </div>
              <Field label="Locations" hint="Press Enter after each branch. The agent offers these when booking a visit.">
                <TagInput values={form.business.locations} onChange={(v) => update('business.locations', v.slice(0, 50))} placeholder="e.g. Solan" />
              </Field>
              <Field label="About the company" hint="One line the agent says about you when it introduces itself.">
                <Input dir="auto" value={form.business.description} maxLength={300} onChange={(e) => update('business.description', e.target.value)} placeholder="e.g. We've helped over ten thousand families in Himachal find their perfect car" className="bg-muted border-border" />
              </Field>
              <Field label="Target customer" required hint="Who you sell to, in a sentence.">
                <Textarea dir="auto" value={form.target_customer} maxLength={2000} onChange={(e) => update('target_customer', e.target.value)} placeholder="e.g. Families and first-time buyers in Himachal" className="bg-muted border-border min-h-[80px] resize-none" />
              </Field>
            </Section>

            {custom && (
              <p className="text-sm text-muted-foreground rounded-lg border border-dashed border-border px-4 py-3" role="note">
                Custom prompt mode: conversation style, what to qualify, what to pitch and business notes aren't used.
                Put them in your instructions. They're kept if you switch back to guided.
              </p>
            )}

            {!custom && <Section icon={MessageSquare} title="Conversation" description="How the agent talks and what it needs to find out">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Tone">
                  <OptionSelect value={form.assistant.tone} onChange={(v) => update('assistant.tone', v)} options={TONES} />
                </Field>
                <Field label="Sales approach" hint={APPROACHES.find((a) => a.value === form.assistant.sales_approach)?.hint}>
                  <OptionSelect value={form.assistant.sales_approach} onChange={(v) => update('assistant.sales_approach', v)} options={APPROACHES} />
                </Field>
              </div>
              <Field label="Reply length">
                <div className="inline-flex rounded-lg border border-border p-0.5 bg-muted">
                  {LENGTHS.map((l) => (
                    <button
                      key={l.value}
                      type="button"
                      onClick={() => update('assistant.conversation_length', l.value)}
                      className={`px-4 py-1.5 text-sm rounded-md transition-colors ${form.assistant.conversation_length === l.value ? 'bg-card shadow-sm font-medium' : 'text-muted-foreground hover:text-foreground'}`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="What to qualify" hint="Leave empty to use sensible defaults for the industry.">
                <TagInput
                  values={form.qualification}
                  onChange={(v) => update('qualification', v.slice(0, 50))}
                  placeholder="e.g. budget"
                  suggestions={qualificationSuggestions(catalogColumns, form.assistant.language)}
                />
              </Field>
            </Section>}

            {!custom && <Section icon={Sparkles} title="What to pitch" description="What the agent should bring up with the customer. Only names are shared; prices and stock still come from the catalog.">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PITCH_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => update('pitch.mode', m.value)}
                    className={`text-left rounded-lg border p-3 transition-colors ${form.pitch.mode === m.value ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/40'}`}
                  >
                    <p className="text-sm font-medium">{m.label}</p>
                    <p className="text-[11px] text-muted-foreground mt-1">{m.hint}</p>
                  </button>
                ))}
              </div>
              {(form.pitch.mode === 'selected' || form.pitch.mode === 'latest') && catalogItems.length === 0 && (
                <p className="text-sm text-muted-foreground">Your catalog is empty. Import a catalog first to pitch specific products.</p>
              )}
              {form.pitch.mode === 'selected' && catalogItems.length > 0 && (
                <Field label={`Products to feature (${form.pitch.item_ids.length}/${PITCH_MAX_ITEMS})`} hint="The agent brings up whichever one fits what the customer needs.">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                    {catalogItems.map((item) => {
                      const selected = form.pitch.item_ids.includes(item.id);
                      const full = !selected && form.pitch.item_ids.length >= PITCH_MAX_ITEMS;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={full}
                          onClick={() => update('pitch.item_ids', selected ? form.pitch.item_ids.filter((id) => id !== item.id) : [...form.pitch.item_ids, item.id])}
                          className={`flex items-start gap-2 text-left rounded-lg border px-3 py-2 transition-colors disabled:opacity-50 ${selected ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/40'}`}
                        >
                          {selected ? <CheckCircle2 className="w-4 h-4 mt-0.5 text-primary shrink-0" /> : <Sparkles className="w-4 h-4 mt-0.5 text-muted-foreground shrink-0" />}
                          <span className="min-w-0">
                            <span className="block text-sm truncate">{item.name}</span>
                            <span className="block text-[11px] text-muted-foreground capitalize">
                              {[`₹${formatCurrency(item.price)}`, item.attrs?.fuel_type, item.attrs?.body_type].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Field>
              )}
              {form.pitch.mode === 'latest' && catalogItems.length > 0 && (
                <Field label="How many" hint="Newest first, as of when you save. Save again after adding products to refresh the list.">
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="inline-flex rounded-lg border border-border p-0.5 bg-muted">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => update('pitch.latest_count', n)}
                          className={`px-3 py-1.5 text-sm rounded-md transition-colors ${form.pitch.latest_count === n ? 'bg-card shadow-sm font-medium' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {catalogItems.slice(0, form.pitch.latest_count).map((item) => (
                        <Badge key={item.id} variant="secondary">{item.name}</Badge>
                      ))}
                    </div>
                  </div>
                </Field>
              )}
              {form.pitch.mode !== 'none' && (
                <Field
                  label={form.pitch.mode === 'custom' ? 'What should the agent talk about?' : 'Anything else to highlight (optional)'}
                  hint="Offers, launches, USPs. Brought up naturally where they fit. The agent still won't quote prices."
                >
                  <Textarea
                    dir="auto"
                    value={form.pitch.talking_points}
                    maxLength={TALKING_POINTS_MAX}
                    onChange={(e) => update('pitch.talking_points', e.target.value)}
                    placeholder="e.g. Free first service this month. Zero processing fee this week. New branch open in Mohali."
                    className="bg-muted border-border min-h-[90px]"
                  />
                </Field>
              )}
            </Section>}

            <Section icon={ShieldCheck} title="Guardrails" description="Protected rules layered on top of the core safety rules">
              <div className="space-y-2">
                {RULES.map((r) => (
                  <div key={r.key} className="flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3">
                    <div>
                      <p className="text-sm font-medium">{r.label}</p>
                      <p className="text-[11px] text-muted-foreground">{r.hint}</p>
                    </div>
                    <Switch checked={form.rules[r.key]} onCheckedChange={(v) => update(`rules.${r.key}`, v)} />
                  </div>
                ))}
              </div>
            </Section>

            <Section icon={Book} title="Knowledge" description="Documents this agent may draw on">
              {knowledgeFiles.length === 0 ? (
                <p className="text-sm text-muted-foreground">No knowledge files yet. Upload them from the Knowledge Base tab.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {knowledgeFiles.map((f) => {
                    const selected = form.knowledge_ids.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => update('knowledge_ids', selected ? form.knowledge_ids.filter((id) => id !== f.id) : [...form.knowledge_ids, f.id])}
                        className={`flex items-center gap-2 text-left rounded-lg border px-3 py-2 text-sm transition-colors ${selected ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/40'}`}
                      >
                        {selected ? <CheckCircle2 className="w-4 h-4 text-primary shrink-0" /> : <Book className="w-4 h-4 text-muted-foreground shrink-0" />}
                        <span className="truncate">{f.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Section>

            {!custom && <Section icon={StickyNote} title="Business notes" description="Offers, policies and preferences. Lower priority than the guardrails.">
              <Textarea
                dir="auto"
                value={form.custom_instructions}
                maxLength={CUSTOM_INSTRUCTIONS_MAX}
                onChange={(e) => update('custom_instructions', e.target.value)}
                placeholder="e.g. Mention the free first service on every booking. Showroom is closed on Tuesdays."
                className="bg-muted border-border min-h-[120px]"
              />
              <p className="text-[11px] text-muted-foreground text-right">
                {form.custom_instructions.length}/{CUSTOM_INSTRUCTIONS_MAX}
              </p>
            </Section>}

            <Section icon={Cpu} title="Voice stack" description="Managed by the platform; the voice and model are set on the server.">
              <div className="grid grid-cols-3 gap-2 text-sm">
                {[['Speech-to-text', 'stt'], ['Language model', 'llm'], ['Voice', 'tts']].map(([label, key]) => (
                  <div key={key} className="rounded-lg border border-border px-3 py-2">
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                    <p className="font-medium">{VOICE_STACK_LABELS[key][form.voice_stack[key]] || form.voice_stack[key]}</p>
                  </div>
                ))}
              </div>
            </Section>
          </div>
        </ScrollArea>

        <div className="w-[420px] shrink-0 hidden lg:flex flex-col bg-card">
          <Tabs defaultValue="prompt" className="flex flex-col h-full">
            <TabsList className="m-3 mb-0 grid grid-cols-3">
              <TabsTrigger value="prompt">{custom ? 'Final prompt' : 'Generated prompt'}</TabsTrigger>
              <TabsTrigger value="versions" disabled={!config}>Versions</TabsTrigger>
              <TabsTrigger value="tools">Tools{form.tools.length ? ` (${form.tools.length})` : ''}</TabsTrigger>
            </TabsList>

            <TabsContent value="prompt" className="flex-1 min-h-0 mt-0">
              <ScrollArea className="h-full">
                <div className="p-4 space-y-4">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{custom
                      ? 'Live preview: platform rules, tools and your instructions, as the agent gets them'
                      : 'Live preview of what the agent will be told'}</span>
                    {previewLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  </div>
                  {missing.length > 0 ? (
                    <p className="text-sm text-muted-foreground">Fill in {missing.join(', ')} to see the prompt.</p>
                  ) : previewError ? (
                    <div className="space-y-1">
                      <p className="text-sm text-red-600">Fix these to see the prompt:</p>
                      {problems.catalog_words.map((m) => <CatalogWordsProblem key={m} message={m} />)}
                      <FieldMessages errors={allProblems(problems).length
                        ? allProblems(problems).filter((m) => !problems.catalog_words.includes(m))
                        : [previewError]} />
                    </div>
                  ) : preview ? (
                    <>
                      <OpenerPreview preview={preview} dir={direction} />
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <p className="text-[11px] font-medium text-muted-foreground uppercase flex items-center gap-1.5">
                            System prompt
                            {preview.prompt_edited && (
                              <Badge variant="outline" className="text-[10px] normal-case border-amber-300 text-amber-700">Edited</Badge>
                            )}
                          </p>
                          {!editingPrompt && (
                            <div className="flex items-center gap-1">
                              {preview.prompt_edited && (
                                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={resetPrompt}
                                  title="Discard your edits and use the generated prompt">
                                  <RotateCcw className="w-3.5 h-3.5 mr-1" /> Reset
                                </Button>
                              )}
                              {canEditRawPrompt && (
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={startPromptEdit}
                                  title="Edit the whole prompt (Super Admin)">
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                        {editingPrompt ? (
                          <div className="space-y-2">
                            <Textarea
                              dir="auto"
                              value={promptDraft}
                              onChange={(e) => setPromptDraft(e.target.value)}
                              maxLength={PROMPT_OVERRIDE_MAX}
                              className="min-h-[420px] text-xs leading-relaxed font-mono"
                            />
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] text-muted-foreground">{promptDraft.length}/{PROMPT_OVERRIDE_MAX}</span>
                              <div className="flex gap-2">
                                <Button variant="outline" size="sm" onClick={() => setEditingPrompt(false)}>Cancel</Button>
                                <Button size="sm" onClick={applyPromptEdit} disabled={!promptDraft.trim()}>Apply</Button>
                              </div>
                            </div>
                            <Field label="Reason for the change" required hint="Recorded in the admin audit log.">
                              <Input value={form.prompt_override_reason} maxLength={500}
                                onChange={(e) => update('prompt_override_reason', e.target.value)}
                                placeholder="e.g. Client-approved script for the March campaign" aria-label="Reason for the prompt edit"
                                className="bg-muted border-border" />
                            </Field>
                            <p className="text-[11px] text-muted-foreground">
                              Save or Publish keeps your edits (no need to Apply first), and they are published as written, replacing the platform's rules except the tools section. They don't update when you change the form; use Reset to regenerate.
                            </p>
                          </div>
                        ) : (
                          <>
                            <PromptText prompt={preview.prompt} />
                            {preview.prompt_edited && (
                              <p className="text-[11px] text-amber-700 mt-1.5 flex items-start gap-1">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
                                Edited by hand: changes to the form above no longer update this prompt.
                              </p>
                            )}
                          </>
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-medium uppercase text-muted-foreground mb-2 flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5" /> Tools
                        </p>
                        {preview.tools?.length ? (
                          <ul className="space-y-1.5">
                            {preview.tools.map((t) => (
                              <li key={t.name} className="text-xs rounded border border-border px-2.5 py-1.5">
                                <code className="font-mono text-primary">{t.name}</code>
                                {t.description && <p className="text-muted-foreground mt-0.5">{t.description}</p>}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            No tools selected. Choose them in the Tools tab; the prompt explains each one to the agent.
                          </p>
                        )}
                        {!preview.tools?.some((t) => t.name === 'find_matching_products') && (
                          <p className="text-[11px] text-muted-foreground mt-2">
                            No catalog tool, so the agent won't quote prices or stock; a representative follows up.
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                  )}
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent value="tools" className="flex-1 min-h-0 mt-0">
              <ScrollArea className="h-full">
                <AgentToolsPanel selected={form.tools} onChange={(tools) => update('tools', tools)} />
              </ScrollArea>
            </TabsContent>

            <TabsContent value="versions" className="flex-1 min-h-0 mt-0">
              {config && (
                <div className="p-4 space-y-4 text-sm">
                  <dl className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border border-border px-3 py-2">
                      <dt className="text-[11px] text-muted-foreground">Latest version</dt>
                      <dd className="font-semibold">v{config.current_version}</dd>
                    </div>
                    <div className="rounded-lg border border-border px-3 py-2">
                      <dt className="text-[11px] text-muted-foreground">Live on Vapi</dt>
                      <dd className="font-semibold">
                        {config.published_version ? `v${config.published_version}` : 'Not published'}
                        {(config.vapi_live?.version || config.vapi_versions?.[config.published_version]) && (
                          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                            · Vapi {config.vapi_live?.version || config.vapi_versions[config.published_version]}
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>
                  {config.vapi_live?.changed_outside && (
                    <div className="flex gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-700">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Vapi is running {config.vapi_live.version || 'a newer version'}
                        {config.vapi_live.sdr_version ? `, built from v${config.vapi_live.sdr_version}` : ''}, which was changed outside SmartSDR
                        (for example in the Vapi dashboard). Publishing a version here replaces it.
                      </span>
                    </div>
                  )}
                  {config.latest?.published_at && (
                    <p className="text-xs text-muted-foreground">
                      v{config.current_version} published {new Date(config.latest.published_at).toLocaleString()}
                    </p>
                  )}
                  <Field label="Version" hint="Every save creates a new version. Publishing an older one rolls the live agent back.">
                    <Select value={selectedVersion} onValueChange={setSelectedVersion}>
                      <SelectTrigger className="bg-muted border-border"><SelectValue placeholder="Pick a version" /></SelectTrigger>
                      <SelectContent>
                        {versionOptions.map((v) => (
                          <SelectItem key={v} value={String(v)}>
                            v{v}{v === config.current_version ? ' (latest)' : ''}{v === config.published_version ? ' · live' : ''}
                            {config.vapi_versions?.[v] ? ` · Vapi ${config.vapi_versions[v]}` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Button onClick={publishSelected} disabled={publishing || !selectedVersion} variant="outline" className="w-full">
                    {publishing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RotateCcw className="w-4 h-4 mr-2" />}
                    {selectedAction}
                  </Button>
                  <p className="text-[11px] text-muted-foreground">
                    The form always shows the latest version. Rolling back changes what's live, not the form.
                  </p>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
