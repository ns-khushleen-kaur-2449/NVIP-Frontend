# Deleted frontend tests

These tests covered frontend behaviour removed by two changes. They are listed here rather than dropped silently.
Tests of route protection, tenant isolation, the Super Admin area, billing, invitations, seats, sidebars and the
remaining catalog and voice behaviour were kept and adapted (a "refused" user is now a Super Admin where needed).

## (a) Two roles only (super_admin, tenant_admin)

| Test file | Tests | Reason |
| --- | --- | --- |
| `src/pages/Operations.test.jsx` | sends a Sales Rep from %s to 403 (4 paths); gives a Sales Rep only the Appointments tab; a Manager adds and confirms, but cannot remove or revert; a Manager reviewing an opt-out can confirm it but not revert it | Sales Rep and Manager restrictions removed (every tenant user is a Tenant Admin); Tenant Admin tests kept; the sidebar test now runs for a Tenant Admin |
| `src/components/admin/admin.test.jsx` | Add User dialog: tenant admin: Manager and Sales Rep; a Sales Rep needs a team / tenant admin adding a Manager: no team picker / manager: only Sales Rep... / sales rep: no roles at all... | Role picker and teams removed; replaced by "tenant admin: no role, tenant or team picker; the body carries none of them". Users table, route guard, widget registry and seat tests adapted to two roles (manager/rep rows dropped, TEAMS_MANAGE gone) |
| `src/components/voice/CampaignPitchCard.test.jsx` | hides the editor from a Sales Rep while the campaign runs | Sales Rep restriction removed; the refused user elsewhere in the file is now a Super Admin |
| `src/pages/CatalogFields.test.jsx` | gives a Sales Rep the badge but no menu; shows a Sales Rep the order without changing it; lets a Manager look but not apply, and gives a Sales Rep no picker; lets a Manager look but not change anything; gives a Sales Rep no settings | Manager/Sales Rep catalog restrictions removed. The "agents will update / unpublished drafts" notice expectations were dropped too: the backend no longer returns `agents` (republishMessage removed) |
| `src/lib/catalogFields.test.js` | names the agents a catalog change left without words in their language | republishMessage removed with the catalog `agents` field |
| `src/pages/Catalog.test.jsx` | lets a Sales Rep look but not edit; shows a sales rep what the agent sees without toggles; gives a Manager the same field actions and a Sales Rep none; (part of) puts the company brochure on top...: the Manager/Sales Rep views | Manager/Sales Rep catalog restrictions removed |
| `src/pages/realEstate/realEstate.test.jsx` | a rep reads the calls but has no New call; a rep reads it and cannot change it; a rep sees the versions but cannot switch them; a rep sees the uploads but cannot upload; a rep cannot call a batch lead again; (one line of) shows the knowledge base...: a rep sees no Call again | Sales Rep read-only access removed (every tenant user is a Tenant Admin) |
| `src/pages/hiring/hiring.test.jsx` | a rep reads jobs and their questions but changes nothing; a rep cannot add or edit candidates; a rep sees each question with its section but cannot change anything; a rep cannot generate; a rep reads screening questions but changes nothing; (one line of) statuses read as words...: a rep sees no New booking | Sales Rep read-only access removed |
| `src/pages/hiring/resumes.test.jsx` | a rep sees the list and scores but no way to upload or edit; a rep reads scores but cannot retry or replace | Sales Rep read-only access removed |
| `src/pages/hiring/candidateProfile.test.jsx` | a rep sees everything and can change nothing; a rep can read it but not write it again | Sales Rep read-only access removed |
| `src/pages/hiring/bookingPage.test.jsx` | a rep sees the calls but has no way to call | Sales Rep read-only access removed |
| `src/pages/RoleAnalytics.test.jsx` | Sales Rep and Manager dashboard/report rows; links the funnel card to the full analysis on /reports | The Manager/Sales Rep analytics views were deleted; the loading/error/stale tests now use the tenant report's funnel section |
| `src/pages/Leads.test.jsx` | rep/manager rows of "%s sees Archive/Delete"; a Manager restores but cannot delete, and a Sales Rep only looks; a Sales Rep sees archived leads without actions or a detail panel | Archive/delete are Tenant Admin actions; Manager/Sales Rep rows removed |
| `src/pages/RoleDashboard.test.jsx` | a Sales Rep, who cannot view assistants, does not get the voice section; (part of) Book a Demo: other roles do not | Sales Rep/Manager dashboard differences removed |
| `src/pages/Settings.test.jsx` | gives a Sales Rep only General and Calendar...; the rep row of "gives a %s no Administration card"; the manager row (and Teams) of "lists the admin pages" | Sales Rep/Manager settings and the Teams page removed |
| `src/pages/agentConfig/AgentConfigPage.test.jsx` | a Manager may rebase but is not offered Publish anyway; a Sales Rep is told who sets up agents; a Manager reads it; numbers not synced from Vapi say so | Manager/Sales Rep agent-setup restrictions removed |
| `src/components/ops/LeadScoringSettings.test.jsx` | is not offered to a Manager; is read-only for a Manager | Manager view-only lead scoring removed |
| `src/pages/agentsPageInstances.test.jsx` | a Sales Rep sees the new agent cards without configuration controls; legacy view: a user who cannot manage billing is told to ask their Tenant Admin | Sales Rep (and non-billing tenant user) views removed |
| `src/components/layout/SidebarUpgrade.test.jsx` | does not show Upgrade Plan or the plan to a %s (manager, rep) | Manager/Sales Rep removed; every tenant user is a Tenant Admin |
| `src/pages/ConversionWorkspace.test.jsx` | never offers Approve or Reject to someone who may not review; offers no review actions to someone who may not review | Only Managers could not review; every tenant user is a Tenant Admin (reviewer) |
| `src/pages/admin/adminRoutes.test.jsx` | manager/rep rows of the 403 tests; the Apollo controls assertion; User hierarchy nav item | Roles, Apollo and /admin/hierarchy removed (tenant_admin rows kept) |
| `src/pages/admin/platformPages.test.jsx` | (adapted, nothing deleted) | Seats now admin_seats / seat_override |
| `src/components/ops/ops.test.jsx` | the Sales Rep half of "gives ... no menu" | Sales Rep removed; the Super Admin view-only check kept |
| `src/components/voice/CampaignRefusals.test.jsx` | agent_not_ready for a Sales Rep: no link they could not use | Sales Rep removed: every tenant user may open agent setup |
| `src/pages/Inbox.test.jsx` | (part of) opens the requests from the link: a Sales Rep gets no requests tab | Sales Rep removed |
| `src/App.test.jsx` | NVIP routing: agent user is sent to their own home instead of an admin page | The agent_user role (src/config/roles.js) was removed with the other non-admin roles |
| `src/components/auth/FeatureRoute.test.jsx` | the Sales Rep lines of "drops the Appointments tab..." | Sales Rep removed |

## (b) Shared assistants only, and Apollo removed

| Test file | Tests | Reason |
| --- | --- | --- |
| `src/components/prospecting/ApolloPreview.test.jsx` | whole file | Apollo prospect preview and result rendering were removed. |
| `src/pages/Prospecting.test.jsx` | whole file | Covered the removed Apollo prospecting and prospect-sharing workflow. |
| `src/components/voice/AssistantBuilder.test.jsx` | whole file | The tenant Assistant Builder was removed (shared assistants only). |
| `src/components/voice/AssistantChangeRequests.test.jsx` | whole file | Assistant change requests are no longer a workflow. |
| `src/lib/assistantRequests.test.js` | whole file | Assistant proposal/review permissions went with change requests (`assistantRequests.js` deleted). |
| `src/pages/admin/Agents.test.jsx` | whole file | The `/admin/agents` pages (imported Vapi assistants) were removed; the backend routes are gone. |
| `src/pages/admin/AgentImport.test.jsx` | whole file | Same: the agent import page was removed. |
| `src/pages/admin/adminRoutes.test.jsx` | the `/admin/agents` and `/admin/agents/import` route cases; the "Agents" nav item | Pages and nav entry removed (the Agent catalog stays). |
| `src/pages/modeRoutes.test.jsx` | Assistant requests stay reachable (Reps keep their change requests) | `VoiceAgent.js` removed; `/voice_agent` always redirects (new test: retired tabs go to the campaign builder; the old page is gone even without the flag). |
| `src/pages/nvipTenant.test.jsx` | one assertion: the Assistant builder page is not shown | `VoiceAgent.js` removed. |
| `src/components/voice/VoiceDashboard.test.jsx` | pausing an agent calls the API and reloads | Tenant assistant pause/resume (`/api/v1/assistants`) removed. |
