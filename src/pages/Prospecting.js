import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import AiFilterSearch from '@/components/prospecting/AiFilterSearch';
import ProspectQuickSearch from '@/components/prospecting/ProspectQuickSearch';
import SavedSearches from '@/components/prospecting/SavedSearches';
import { useAuth } from '@/lib/AuthContext';
import { canCreateCampaigns, featureEnabled, featureOn } from '@/lib/rbac';
import { FeatureOff } from '@/components/auth/FeatureRoute';

// Where "Add to Lead-to-Campaign Builder" lands; VoiceAgent reads `fromProspecting` from the history state.
export const CAMPAIGN_BUILDER_PATH = '/voice_agent?tab=builder';

/** A pick from the finder ({ id, name, phone, ... }, lib/prospectSelection) as a prospect row for the new builder. */
export const pickToProspect = (pick) => ({
  prospect_id: pick.id, full_name: pick.name, phone: pick.phone, email: pick.email || null, city: pick.city || null,
  stage: pick.stage || null, created_at: pick.created_at || null,
});

export default function ProspectingPage() {
  // Roles as the backend sends them at login. They only decide what is offered on screen;
  // the backend enforces who may use, share and edit saved searches.
  const { user } = useAuth();
  const navigate = useNavigate();
  const newMode = featureOn(user, 'agent_instances');
  // Only campaign creators are offered the hand-off; POST /api/campaigns enforces it.
  const sendToBuilder = canCreateCampaigns(user)
    ? (picked) => navigate(newMode ? '/voice-campaigns/new' : CAMPAIGN_BUILDER_PATH, {
      // The new builder reads prospect rows (prospect_id, full_name, ...); the old one takes the picks as they are.
      state: { fromProspecting: newMode ? picked.map(pickToProspect) : picked },
    })
    : null;
  const savedSearchesAvailable = featureEnabled(user, 'ai_filtering');
  const canShare = user?.role === 'tenant_admin';

  const [tab, setTab] = useState('search');
  const [opened, setOpened] = useState({ saved: false });
  // Changes whenever a filter is saved or updated in Search leads, so Saved searches reloads.
  const [savedVersion, setSavedVersion] = useState(0);
  // A saved search to load into Search leads; a new object each time, so the same one can be loaded twice.
  const [loadRequest, setLoadRequest] = useState(null);
  const changeTab = (next) => {
    setTab(next);
    if (next === 'saved') setOpened((current) => ({ ...current, saved: true }));
  };

  const editInSearchLeads = (saved) => {
    setLoadRequest({ saved });
    setTab('search');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold flex items-center gap-2">
          <Search className="w-5 h-5 text-primary" /> Prospecting
        </h1>
        <p className="text-sm text-muted-foreground mt-1">Every prospect you have is listed below. Narrow it with a filter in plain English or a saved search, tick the ones to call, and add them to {newMode ? 'a new campaign' : 'the Lead-to-Campaign Builder'}.</p>
      </div>

      <ProspectQuickSearch />

      <Tabs value={tab} onValueChange={changeTab}>
        <TabsList>
          <TabsTrigger value="search">Search leads</TabsTrigger>
          {savedSearchesAvailable && <TabsTrigger value="saved">Saved searches</TabsTrigger>}
        </TabsList>

        {/* Each tab stays mounted while hidden, so it keeps its own filter and results. */}
        <TabsContent value="search" forceMount className="space-y-4 data-[state=inactive]:hidden">
          {featureEnabled(user, 'ai_filtering') ? (
            <AiFilterSearch
              savedFiltersAvailable={savedSearchesAvailable}
              canShare={canShare}
              loadRequest={loadRequest}
              onSaved={() => setSavedVersion((version) => version + 1)}
              onUseSelected={sendToBuilder}
            />
          ) : <FeatureOff name="Lead search" />}
        </TabsContent>

        {savedSearchesAvailable && opened.saved && (
          <TabsContent value="saved" forceMount className="space-y-4 data-[state=inactive]:hidden">
            <SavedSearches refreshKey={savedVersion} canShare={canShare} onEdit={editInSearchLeads} />
          </TabsContent>
        )}

      </Tabs>
    </div>
  );
}
