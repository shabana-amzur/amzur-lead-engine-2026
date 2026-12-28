import Cookies from 'js-cookie';

const PRODUCTION_API_URL = 'https://amzur-lead-engine-api.vercel.app';
const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL;

// A localhost API URL can never work for visitors of the deployed site, so
// ignore one that leaks into a production build and use the live API instead.
const API_URL =
  process.env.NODE_ENV === 'production'
    ? (configuredApiUrl && !configuredApiUrl.includes('localhost') ? configuredApiUrl : PRODUCTION_API_URL)
    : (configuredApiUrl || 'http://localhost:3001');

// Get auth token from cookie
export const getToken = () => {
  return Cookies.get('auth_token');
};

// Set auth token in cookie
export const setToken = (token, days = 1) => {
  Cookies.set('auth_token', token, { expires: days });
};

// Remove auth token
export const removeToken = () => {
  Cookies.remove('auth_token');
};

// Generic fetch wrapper with auth
async function fetchAPI(endpoint, options = {}) {
  const token = getToken();
  
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    // The API wants a (new) sign-in: the session expired or isn't an Amzur
    // account. Sign out so the sign-in screen shows (components/AuthGate.tsx).
    if (error.signIn && typeof window !== 'undefined') {
      removeToken();
      try {
        localStorage.removeItem('marketing_user');
      } catch {
        // storage unavailable
      }
      window.dispatchEvent(new Event('marketing-user-changed'));
    }
    throw new Error(error.error || `HTTP ${response.status}`);
  }

  return response.json();
}

// Auth API
export const authAPI = {
  login: async (email, password) => {
    const data = await fetchAPI('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    
    if (data.token) {
      setToken(data.token);
    }
    
    return data;
  },

  verify: async () => {
    return fetchAPI('/api/auth/verify');
  },

  // Google sign-in: exchanges the ID token from Google's button for a session token.
  google: async (credential) =>
    fetchAPI('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential }) }),

  logout: () => {
    removeToken();
  },
};

// Admin only (ADMIN_EMAILS on the API): who signed in to the dashboard and when.
export const adminAPI = {
  signIns: async (days = 30) => fetchAPI(`/api/admin/sign-ins?days=${days}`),
  journey: async (email, days = 30) => fetchAPI(`/api/admin/journey?email=${encodeURIComponent(email)}&days=${days}`),
};

// What the signed-in person opens, for the admin's journey view (api routes/activity.ts).
// Fire and forget: a failure never affects the page.
export const activityAPI = {
  view: (path, view) =>
    fetchAPI('/api/activity/view', { method: 'POST', body: JSON.stringify({ path, view }) }).catch(() => null),
};

// Leads API
export const leadsAPI = {
  getAll: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return fetchAPI(`/api/leads${queryString ? `?${queryString}` : ''}`);
  },

  getById: async (id) => {
    return fetchAPI(`/api/leads/${id}`);
  },

  create: async (data) => {
    return fetchAPI('/api/leads', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  update: async (id, data) => {
    return fetchAPI(`/api/leads/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  delete: async (id) => {
    return fetchAPI(`/api/leads/${id}`, {
      method: 'DELETE',
    });
  },

  // Opportunities in the Not relevant list only; needs Google sign-in.
  deleteNotRelevant: async (ids) => fetchAPI('/api/leads/not-relevant/delete', { method: 'POST', body: JSON.stringify({ ids }) }),

  // Status, owner, next action, RFP checklist or a note; logged in the lead's activity.
  // The saved screenshot of a verified lead's LinkedIn post, as an object URL (null if none).
  postSnapshotUrl: async (id) => {
    const token = getToken();
    const response = await fetch(`${API_URL}/api/leads/${id}/post-snapshot`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!response.ok) return null;
    return URL.createObjectURL(await response.blob());
  },

  updateWorkflow: async (id, changes) =>
    fetchAPI(`/api/leads/${id}/workflow`, { method: 'PATCH', body: JSON.stringify(changes) }),

  // A team note, found by its time: edit its text, or delete it (author or admin only).
  editNote: async (id, at, text) => fetchAPI(`/api/leads/${id}/notes`, { method: 'PATCH', body: JSON.stringify({ at, text }) }),
  deleteNote: async (id, at) => fetchAPI(`/api/leads/${id}/notes`, { method: 'PATCH', body: JSON.stringify({ at, remove: true }) }),

  teamMembers: async () => fetchAPI('/api/leads/team/members'),

  // Run the eligibility agent again on one lead (needs Google sign-in; uses the AI model).
  checkEligibility: async (id) => fetchAPI(`/api/leads/${id}/eligibility`, { method: 'POST' }),

  // Sales leads: people the sales team met and pitched to (needs Google sign-in).
  getSales: async () => fetchAPI('/api/leads?view=sales&limit=500'),
  addSalesLead: async (form) => fetchAPI('/api/leads/sales', { method: 'POST', body: JSON.stringify(form) }),
  deleteSalesLead: async (id) => fetchAPI(`/api/leads/sales/${id}`, { method: 'DELETE' }),
  // People met: { add: person } or { remove: index }.
  changeSalesPeople: async (id, change) => fetchAPI(`/api/leads/sales/${id}/people`, { method: 'PATCH', body: JSON.stringify(change) }),
  // "Ask for next steps": recorded; Claude answers it in chat (no AI budget).
  askNextSteps: async (id) => fetchAPI(`/api/leads/${id}/next-steps`, { method: 'POST' }),
  getNextStepsPrompt: async (id) => fetchAPI(`/api/leads/${id}/next-steps/prompt`),
  saveNextStepsAnswer: async (id, answer) => fetchAPI(`/api/leads/${id}/next-steps/answer`, { method: 'POST', body: JSON.stringify({ answer }) }),
};

// Apollo contacts for a lead. Search is free; reveal and company lookup use
// 1 Apollo credit each when found.
export const apolloAPI = {
  status: async () => fetchAPI('/api/leads/apollo/status'),
  findContacts: async (leadId) => fetchAPI(`/api/leads/${leadId}/contacts/search`, { method: 'POST' }),
  // type 'email' (1 credit) or 'phone' (email + phone numbers, extra credits).
  revealContact: async (leadId, personId, type = 'email') =>
    fetchAPI(`/api/leads/${leadId}/contacts/reveal`, { method: 'POST', body: JSON.stringify({ personId, type }) }),
  enrichCompany: async (leadId) => fetchAPI(`/api/leads/${leadId}/company/enrich`, { method: 'POST' }),
  // LinkedIn leads: the post's author by their LinkedIn profile ('email': 1 credit; 'phone': more).
  lookupEnquirer: async (leadId) => fetchAPI(`/api/leads/${leadId}/inbound/lookup-person`, { method: 'POST' }),
  revealAuthor: async (leadId, type = 'email') =>
    fetchAPI(`/api/leads/${leadId}/linkedin/reveal-author`, { method: 'POST', body: JSON.stringify({ type }) }),
  // Free: the full public LinkedIn post behind a LinkedIn lead, read once.
  linkedinRefresh: async (leadId) => fetchAPI(`/api/leads/${leadId}/linkedin/refresh`, { method: 'POST' }),
  // Free: the company's own description from its website (About page), read once.
  companyAbout: async (leadId) => fetchAPI(`/api/leads/${leadId}/company/about`, { method: 'POST' }),
  // Free: whether the company has its own engineers in India (Apollo people search + its job board).
  checkIndiaPresence: async (leadId) => fetchAPI(`/api/leads/${leadId}/india-presence`, { method: 'POST' }),
  // Free: recent news about the company (cached for a day).
  companyNews: async (leadId) => fetchAPI(`/api/leads/${leadId}/company/news`),
  // The team's Apollo sequences and sending mailboxes (free).
  sequences: async () => fetchAPI('/api/leads/apollo/sequences'),
  // Adds a revealed contact to a sequence: Apollo then sends its emails.
  addToSequence: async (leadId, personId, sequenceId, sequenceName, mailboxId) =>
    fetchAPI(`/api/leads/${leadId}/contacts/sequence`, {
      method: 'POST',
      body: JSON.stringify({ personId, sequenceId, sequenceName, mailboxId }),
    }),
};

// "Ask an agent" chat (api routes/agents.ts): builds prompts for the person's own Claude chat.
export const agentsAPI = {
  list: async () => fetchAPI('/api/agents'),
  prompt: async (agent, leadId, question) => fetchAPI('/api/agents/prompt', { method: 'POST', body: JSON.stringify({ agent, leadId, question }) }),
  saveRequirement: async (leadId, answer) => fetchAPI('/api/agents/requirement/answer', { method: 'POST', body: JSON.stringify({ leadId, answer }) }),
};

// Discovery Scan API
export const scanAPI = {
  trigger: async () => {
    return fetchAPI('/api/scan/run', {
      method: 'POST',
    });
  },

  // On page load: the day's scan if it hasn't run yet (scans run on the
  // schedule only; the "Refresh results" button was removed 2026-12-07).
  refresh: async () => {
    return fetchAPI('/api/scan/refresh', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  getHistory: async (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return fetchAPI(`/api/scan/history${queryString ? `?${queryString}` : ''}`);
  },

  getLatest: async () => {
    return fetchAPI('/api/scan/latest');
  },

  getById: async (id) => {
    return fetchAPI(`/api/scan/${id}`);
  },

  // Searches page: how each search performed over the last `days` days.
  searchPerformance: async (days = 30) => fetchAPI(`/api/scan/searches/performance?days=${days}`),
  // Searches page: manage searches (changes need Google sign-in).
  validateSearch: async (search) => fetchAPI('/api/scan/searches/validate', { method: 'POST', body: JSON.stringify(search) }),
  addSearch: async (search) => fetchAPI('/api/scan/searches', { method: 'POST', body: JSON.stringify(search) }),
  updateSearch: async (id, changes) => fetchAPI(`/api/scan/searches/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  deleteSearch: async (id) => fetchAPI(`/api/scan/searches/${id}`, { method: 'DELETE' }),
};

// Inbound (amzur.com visitors and form fills)
export const inboundAPI = {
  // from: "medium:paid" (a channel) or "label:Google (paid ad)" (one source).
  visitors: async (days = 30, { includeAutomated = false, country = '', from = '' } = {}) =>
    fetchAPI(
      `/api/inbound/visitors?days=${days}${includeAutomated ? '&includeAutomated=true' : ''}${
        country ? `&country=${encodeURIComponent(country)}` : ''
      }${from ? `&from=${encodeURIComponent(from)}` : ''}`
    ),
  journey: async (leadId) => fetchAPI(`/api/inbound/leads/${leadId}/journey`),
  // People at a visitor's company whose role fits the pages they read (free Apollo search).
  people: async (visitorId) => fetchAPI(`/api/inbound/visitors/${encodeURIComponent(visitorId)}/people`),
  // Their email and LinkedIn profile: 1 Apollo credit when found.
  revealPerson: async (visitorId, personId) =>
    fetchAPI(`/api/inbound/visitors/${encodeURIComponent(visitorId)}/people/${encodeURIComponent(personId)}/reveal`, { method: 'POST' }),
};

// Health check
export const healthCheck = async () => {
  const response = await fetch(`${API_URL}/health`);
  return response.json();
};

export default {
  auth: authAPI,
  leads: leadsAPI,
  scan: scanAPI,
  healthCheck,
};
