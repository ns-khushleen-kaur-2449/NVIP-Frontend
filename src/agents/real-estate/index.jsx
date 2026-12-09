/**
 * Real Estate Inquiry & Scheduling module (doc §2.5, §7.9).
 * Add this agent's endpoints in ./api.js and its screens as tabs below.
 */
import AgentModulePlaceholder from '../AgentModulePlaceholder';

const ListingsAndInquiries = () => (
  <AgentModulePlaceholder
    title="Listings & inquiries"
    planned={[
      'Qualified inquiries — intent, budget, timeline (FR-RE-02)',
      'Booked site visits (FR-RE-03/05)',
    ]}
  />
);

const realEstateModule = {
  tabs: [{ id: 'listings', label: 'Listings & Inquiries', Component: ListingsAndInquiries }],
};

export default realEstateModule;
