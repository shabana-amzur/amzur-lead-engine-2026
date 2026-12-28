// "Ask an agent" chat on the dashboard (user, 2026-12-28). The dashboard picks
// an agent and an opportunity; this route builds the prompt the person pastes
// into their own Claude chat (no AI API: no budget). The requirement agent's
// answer can be pasted back and saved under "What they need".
import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { AuthRequest } from '../middleware/auth';
import { signedInUser } from '../lib/signedInUser';

const { AGENTS, AGENT_KEYS, buildPrompt, unavailableReason } = require('../lib/agentPrompts');
const { readSource, storedText } = require('../lib/eligibilityAgent');
const requirementAgent = require('../lib/requirementAgent');
const { shownInMainList } = require('../lib/leadVisibility');
const { checkIcp } = require('../lib/icp');
const { isSalesLead } = require('../lib/salesLeads');
const { LOB_SERVICES } = require('../config/lobServices');

const router = Router();

// Agents that read the opportunity's source page.
const READS_SOURCE = new Set(['requirement', 'eligibility', 'rfpFee', 'outreach']);

/** Opportunities on the dashboard's main list, plus sales leads, newest first. */
async function pickable() {
  const leads = await prisma.lead.findMany({ orderBy: { discoveredAt: 'desc' } });
  return leads.filter((lead: any) => isSalesLead(lead) || shownInMainList(lead, checkIcp(lead)));
}

router.get('/', async (_req: AuthRequest, res: Response) => {
  try {
    const leads = await pickable();
    res.json({
      agents: AGENTS,
      opportunities: leads.map((lead: any) => {
        const s = lead.signals || {};
        return {
          id: lead.id,
          company: lead.companyName,
          title: s.requirementBrief?.headline || s.requirement?.headline || s.sourceTitle || lead.intentSignal || '',
          service: LOB_SERVICES[lead.lob] || lead.lob || null,
          rfp: !!s.rfp,
          sales: isSalesLead(lead),
        };
      }),
    });
  } catch (error) {
    console.error('Listing agents failed:', error);
    res.status(500).json({ error: 'Could not load the agents' });
  }
});

router.post('/prompt', async (req: AuthRequest, res: Response) => {
  try {
    const key = String(req.body?.agent || '');
    if (!AGENT_KEYS.has(key)) return res.status(400).json({ error: 'Pick an agent' });
    const leadId = req.body?.leadId ? String(req.body.leadId) : null;
    const lead = leadId ? await prisma.lead.findUnique({ where: { id: leadId } }) : null;
    if (leadId && !lead) return res.status(404).json({ error: 'Opportunity not found' });
    const problem = unavailableReason(key, lead);
    if (problem) return res.status(400).json({ error: problem });
    const source = lead && (READS_SOURCE.has(key) || key === 'ask') ? await readSource((lead.signals as any)?.tavilyUrl).catch(() => null) : null;
    const leads = key === 'ask' ? await pickable() : [];
    const result = buildPrompt({ key, lead, leads: leads.filter((l: any) => !isSalesLead(l)), question: req.body?.question, source });
    if (result.error) return res.status(400).json({ error: result.error });
    res.json({ prompt: result.prompt, sourceRead: !!source });
  } catch (error) {
    console.error('Building an agent prompt failed:', error);
    res.status(500).json({ error: 'Could not build the prompt' });
  }
});

/** Claude's pasted answer: the JSON object, with or without text or ``` fences around it. */
function pastedJson(text: string): { answer?: any; error?: string } {
  const raw = String(text || '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return { error: "No { ... } found: copy Claude's whole reply and paste it again." };
  try {
    return { answer: JSON.parse(raw.slice(start, end + 1)) };
  } catch {
    return { error: "The answer couldn't be read (it may be cut off). Copy Claude's whole reply and paste it again." };
  }
}

// Save the requirement agent's answer under "What they need" (and refile the
// opportunity when the agent chose another service).
router.post('/requirement/answer', async (req: AuthRequest, res: Response) => {
  try {
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in with Google to save the answer.' });
    const lead = await prisma.lead.findUnique({ where: { id: String(req.body?.leadId || '') } });
    if (!lead) return res.status(404).json({ error: 'Opportunity not found' });
    const parsed = pastedJson(String(req.body?.answer || '').slice(0, 60000));
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const source = await readSource((lead.signals as any)?.tavilyUrl).catch(() => null);
    const brief = requirementAgent.cleanBrief(parsed.answer, { sourceText: source?.text || storedText(lead) });
    if (!brief) return res.status(400).json({ error: 'The answer needs a description and one of Amzur’s service keys (or null). Ask Claude to answer with the JSON only.' });
    // Re-read so a change made meanwhile isn't lost.
    const fresh = await prisma.lead.findUnique({ where: { id: lead.id } });
    const data = requirementAgent.applyBrief(fresh || lead, brief, { by: `${user.name || user.email} (via Claude chat)` });
    const signals: any = data.signals;
    const activity = Array.isArray(signals.activity) ? signals.activity : [];
    signals.activity = [
      ...activity,
      { type: 'requirement', detail: `What they need written by Claude${data.lob ? `; moved to ${LOB_SERVICES[data.lob]}` : ''}`, by: user.email, ...(user.name ? { name: user.name } : {}), at: new Date().toISOString() },
    ].slice(-200);
    await prisma.lead.update({ where: { id: lead.id }, data });
    res.json({ saved: true, service: brief.service ? LOB_SERVICES[brief.service] : null, refiled: !!data.lob });
  } catch (error) {
    console.error('Saving the requirement answer failed:', error);
    res.status(500).json({ error: 'Could not save the answer' });
  }
});

export default router;
