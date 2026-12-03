// Amzur service recommended for each line of business (lead.lob). The
// dashboard shows it as the lead's recommended service; the API derives it
// from the lead's LOB on every read, so refiling a lead (or correcting its LOB
// by hand) can't leave a stale service behind (2026-12-03).
// CommonJS so scripts and tests can use it.
const LOB_SERVICES = {
  Cloud: 'Cloud & Managed Services',
  ERP: 'NetSuite & ERP Services',
  Solution: 'Solution Engineering',
  'Application Development': 'Application Development',
  'Legacy Modernization': 'Legacy Modernization',
  'Process Automation': 'Process Automation',
  Offshore: 'Offshore Extended Team',
  Extended: 'Extended Team',
  Staffing: 'IT Staffing',
  AI: 'AI Services',
};

module.exports = { LOB_SERVICES };
