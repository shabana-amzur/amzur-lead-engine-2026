'use client';

// "Ask an agent" chat on every dashboard page (user, 2026-12-28): pick one of
// the agents / manual checks, ask a question, and the dashboard builds the
// prompt with the opportunity's data and source page. It opens in the person's
// own Claude chat, so there is no AI API cost (user chose "Copy to my Claude
// chat (free)"). The requirement agent's answer can be pasted back and saved
// under "What they need". Prompts are built by the API (routes/agents.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { agentsAPI } from '@/lib/api';

const BRAND = '#2f0a4d';
// claude.ai/new?q= fills the chat box; longer prompts go by the clipboard.
const MAX_URL_PROMPT = 6000;
// Shown when a lead page's opportunity isn't on the main list.
const PAGE_OPPORTUNITY = 'This page’s opportunity';

type Agent = { key: string; name: string; needs: string | null; saves: boolean; description: string };
type Opportunity = { id: string; company: string; title: string; service: string | null; rfp: boolean; sales: boolean };
type Turn =
  | { role: 'you'; text: string; agent: string; company?: string }
  | { role: 'agent'; agentKey: string; leadId?: string; company?: string; prompt?: string; error?: string; sourceRead?: boolean };

export default function AgentChat() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loadError, setLoadError] = useState('');
  const [agentKey, setAgentKey] = useState('ask');
  const [leadId, setLeadId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  // On a lead page the opportunity is the one shown.
  const pageLeadId = (pathname || '').match(/^\/dashboard\/leads\/([^/?#]+)/)?.[1] || '';
  useEffect(() => {
    if (pageLeadId) setLeadId(pageLeadId);
  }, [pageLeadId]);

  useEffect(() => {
    if (!open || agents.length) return;
    agentsAPI
      .list()
      .then((data: any) => {
        setAgents(data.agents || []);
        setOpportunities(data.opportunities || []);
      })
      .catch((e: any) => setLoadError(e?.message || 'Could not load the agents'));
  }, [open, agents.length]);

  // Braces matter: newer Chrome returns a Promise from scrollIntoView, and an
  // effect that returns anything but a cleanup function crashes the page.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, busy]);

  const agent = agents.find((a) => a.key === agentKey);
  // A lead page's opportunity may not be on the main list (older, Not relevant):
  // it is still the one asked about.
  const lead: Opportunity | undefined =
    opportunities.find((o) => o.id === leadId) ||
    (leadId && leadId === pageLeadId ? { id: leadId, company: PAGE_OPPORTUNITY, title: '', service: null, rfp: true, sales: false } : undefined);
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return opportunities.filter((o) => `${o.company} ${o.title}`.toLowerCase().includes(q)).slice(0, 8);
  }, [search, opportunities]);

  const send = async () => {
    if (busy || !agent) return;
    const text = question.trim();
    setTurns((t) => [...t, { role: 'you', text: text || '(no question: run the agent)', agent: agent.name, company: lead?.company }]);
    setQuestion('');
    setBusy(true);
    try {
      const result: any = await agentsAPI.prompt(agent.key, leadId || null, text);
      setTurns((t) => [...t, { role: 'agent', agentKey: agent.key, leadId: leadId || undefined, company: lead?.company, prompt: result.prompt, sourceRead: result.sourceRead }]);
    } catch (e: any) {
      setTurns((t) => [...t, { role: 'agent', agentKey: agent.key, error: e?.message || 'Could not build the prompt' }]);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full px-4 py-3 text-sm font-medium text-white shadow-lg hover:opacity-90"
        style={{ background: BRAND }}
      >
        <span aria-hidden>✦</span> Ask an agent
      </button>
    );
  }

  return (
    <div className="fixed bottom-5 right-5 z-40 flex h-[600px] max-h-[85vh] w-[400px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl">
      <div className="flex items-start justify-between gap-2 px-4 py-3 text-white" style={{ background: BRAND }}>
        <div>
          <p className="text-sm font-semibold">Ask an agent</p>
          <p className="text-[11px] opacity-80">Answers in your own Claude chat, so there is no API cost.</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} className="text-xl leading-none opacity-80 hover:opacity-100" aria-label="Close">
          ×
        </button>
      </div>

      <div className="space-y-2 border-b border-gray-100 px-4 py-3">
        <label className="block text-[11px] font-medium uppercase tracking-wide text-gray-500">Agent</label>
        <select value={agentKey} onChange={(e) => setAgentKey(e.target.value)} className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-[#2f0a4d] focus:outline-none">
          {agents.map((a) => (
            <option key={a.key} value={a.key}>
              {a.name}
            </option>
          ))}
        </select>
        {agent && <p className="text-[11px] leading-snug text-gray-500">{agent.description}</p>}

        <label className="block pt-1 text-[11px] font-medium uppercase tracking-wide text-gray-500">
          Opportunity {agent && !agent.needs ? <span className="normal-case text-gray-400">(optional)</span> : null}
        </label>
        {lead ? (
          <div className="flex items-center justify-between gap-2 rounded-md bg-gray-50 px-2 py-1.5 text-sm">
            <span className="min-w-0 truncate">
              <span className="font-medium text-gray-900">{lead.company}</span>
              {lead.service && <span className="text-gray-500"> · {lead.service}</span>}
            </span>
            <button type="button" onClick={() => setLeadId('')} className="shrink-0 text-xs text-blue-700 hover:text-blue-900">
              Change
            </button>
          </div>
        ) : (
          <div className="relative">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={opportunities.length ? `Search ${opportunities.length} opportunities…` : 'Loading opportunities…'}
              className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-[#2f0a4d] focus:outline-none"
            />
            {matches.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-md border border-gray-200 bg-white shadow-lg">
                {matches.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setLeadId(o.id);
                        setSearch('');
                      }}
                      className="block w-full px-2 py-1.5 text-left text-sm hover:bg-gray-50"
                    >
                      <span className="font-medium text-gray-900">{o.company}</span>
                      <span className="block truncate text-[11px] text-gray-500">{o.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {loadError && <p className="text-xs text-red-600">{loadError}</p>}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto bg-gray-50 px-4 py-3">
        {turns.length === 0 && (
          <p className="text-xs leading-relaxed text-gray-500">
            Pick an agent, choose an opportunity when it needs one, and ask your question (or just press Send to run the agent). You get a ready prompt with
            the opportunity&rsquo;s details and source page: open it in Claude to get the answer.
          </p>
        )}
        {turns.map((turn, i) => (turn.role === 'you' ? <YouBubble key={i} turn={turn} /> : <AgentBubble key={i} turn={turn} />))}
        {busy && <p className="text-xs text-gray-500">Reading the source and building the prompt…</p>}
        <div ref={bottom} />
      </div>

      <div className="border-t border-gray-100 p-3">
        <div className="flex items-end gap-2">
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            placeholder={agent?.needs && !lead ? 'Pick an opportunity, then ask…' : 'Ask a question (optional)…'}
            className="flex-1 resize-none rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-[#2f0a4d] focus:outline-none"
          />
          <button type="button" onClick={send} disabled={busy || !agent} className="rounded-md px-3 py-2 text-sm font-medium text-white disabled:opacity-50" style={{ background: BRAND }}>
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

function YouBubble({ turn }: { turn: Extract<Turn, { role: 'you' }> }) {
  return (
    <div className="ml-8 rounded-lg px-3 py-2 text-sm text-white" style={{ background: BRAND }}>
      <p className="text-[10px] uppercase tracking-wide opacity-70">
        {turn.agent}
        {turn.company ? ` · ${turn.company}` : ''}
      </p>
      <p className="whitespace-pre-wrap">{turn.text}</p>
    </div>
  );
}

function AgentBubble({ turn }: { turn: Extract<Turn, { role: 'agent' }> }) {
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [answer, setAnswer] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [saveError, setSaveError] = useState('');

  if (turn.error) return <div className="mr-8 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm text-red-700">{turn.error}</div>;
  const prompt = turn.prompt || '';
  const short = prompt.length <= MAX_URL_PROMPT;

  // Copy first, then open Claude: one click, so the browser allows the new tab.
  const openInClaude = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      setCopied(false);
    }
    window.open(short ? `https://claude.ai/new?q=${encodeURIComponent(prompt)}` : 'https://claude.ai/new', '_blank', 'noopener,noreferrer');
  };

  const save = async () => {
    if (!turn.leadId) return;
    setSaving(true);
    setSaveError('');
    try {
      const result: any = await agentsAPI.saveRequirement(turn.leadId, answer);
      setSaveMsg(`Saved under “What they need”${result.refiled ? ` and moved to ${result.service}` : ''}. Reload the lead page to see it.`);
      setAnswer('');
    } catch (e: any) {
      setSaveError(e?.message || 'Could not save the answer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mr-8 space-y-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800">
      <p>
        Ready for Claude{turn.company ? `, with the details of ${turn.company === PAGE_OPPORTUNITY ? 'the opportunity on this page' : turn.company}` : ''}
        {turn.company ? (turn.sourceRead ? ' and its source page.' : '; its source page couldn’t be read, so the saved details are used.') : '.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={openInClaude} className="rounded-md px-3 py-1.5 text-xs font-medium text-white" style={{ background: BRAND }}>
          {copied ? '✓ Copied · open Claude again' : 'Copy & open Claude ↗'}
        </button>
        <button type="button" onClick={() => setShowPrompt((v) => !v)} className="rounded-md border border-gray-300 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50">
          {showPrompt ? 'Hide prompt' : 'Show prompt'}
        </button>
      </div>
      {copied && !short && <p className="text-[11px] text-gray-500">The prompt is long, so paste it into the new chat (⌘V / Ctrl+V).</p>}
      {showPrompt && <textarea readOnly value={prompt} className="h-40 w-full rounded-md border border-gray-200 bg-gray-50 p-2 font-mono text-[10px] text-gray-600" />}
      {turn.agentKey === 'requirement' && turn.leadId && (
        <div className="border-t border-gray-100 pt-2">
          <p className="text-[11px] text-gray-500">Paste Claude&rsquo;s answer here to save it under &ldquo;What they need&rdquo;:</p>
          <textarea
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder='{ "service": "...", "description": "...", ... }'
            className="mt-1 h-20 w-full rounded-md border border-gray-300 p-2 font-mono text-[11px] focus:border-[#2f0a4d] focus:outline-none"
          />
          {saveError && <p className="text-xs text-red-600">{saveError}</p>}
          {saveMsg && <p className="text-xs text-emerald-700">{saveMsg}</p>}
          <button type="button" onClick={save} disabled={saving || !answer.trim()} className="mt-1 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            {saving ? 'Saving…' : 'Check and save'}
          </button>
        </div>
      )}
    </div>
  );
}
