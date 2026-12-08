// "What they need" for a funded company (user, 2026-12-08: "I don't understand
// this kind of information"): in plain words, what happened (a funding round),
// what they are doing about it (hiring IT roles), and what Amzur can offer,
// instead of the news headline, a list of facts and overlapping service counts.
// The company's open IT roles are listed under this (components/OpenItRoles.tsx).
import { lobLabel } from '@/lib/lobs';

type Fact = { label: string; value: string };
type Section = { title: string; bullets: string[] };

// What Amzur offers a company that has just raised money and is hiring, by service.
const OFFER: Record<string, string> = {
  Extended: 'a dedicated Amzur team working alongside theirs, to fill several of these roles at once instead of hiring one by one.',
  Offshore: 'a dedicated Amzur team working from another country alongside theirs, to fill several of these roles at once.',
  Staffing: 'Amzur engineers placed in individual open roles, so work starts before each hire is made.',
  'Application Development': 'Amzur builds the product work these engineers are being hired for, as a project.',
  Solution: 'Amzur designs and builds the platform work these roles are for, as a project.',
  AI: 'Amzur delivers the AI work these roles are for, as a project.',
  ERP: 'Amzur runs their NetSuite / ERP work while they hire.',
  Cloud: 'Amzur takes on the cloud and infrastructure work these roles are for.',
};

const shortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : null;

export default function FundedNeed({
  company,
  lob,
  funding,
  facts = [],
  sections = [],
  itRoles,
  newsUrl,
}: {
  company: string;
  lob?: string | null;
  funding?: { amount?: string | null; round?: string | null; headline?: string | null; publisher?: string | null; date?: string | null } | null;
  facts?: Fact[];
  sections?: Section[];
  itRoles?: number | null;
  newsUrl?: string | null;
}) {
  const fact = (label: string) => facts.find((f) => f.label === label)?.value || null;
  const amount = funding?.amount || fact('Amount');
  const round = funding?.round || fact('Round');
  const raised = [round, amount].filter(Boolean).join(', ');
  const roles = typeof itRoles === 'number' ? itRoles : null;
  const hiringIn = fact('Hiring in');
  // "Java: 11 roles" -> { name: 'Java', roles: '11 roles' }
  const skills = (sections.find((s) => /^Skills/.test(s.title))?.bullets || [])
    .map((bullet) => bullet.match(/^(.+?):\s*(.+)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .slice(0, 6)
    .map((m) => ({ name: m[1], roles: m[2] }));
  const service = lob ? lobLabel(lob) : null;
  const offer = lob ? OFFER[lob] : null;
  const rolesText = roles === null ? 'open IT roles' : `${roles} open IT role${roles === 1 ? '' : 's'}`;

  return (
    <div>
      <h3 className="text-xl font-semibold text-gray-900">
        {amount ? `Raised ${amount}` : 'Raised funding'}
        {roles !== null ? ` and hiring ${roles} IT role${roles === 1 ? '' : 's'}` : ''}
      </h3>

      {funding?.headline && (
        <p className="mt-1.5 text-sm text-gray-500">
          From the news: <span className="text-gray-700">&ldquo;{funding.headline}&rdquo;</span>
          {[funding.publisher, shortDate(funding.date)].filter(Boolean).length > 0 && ` · ${[funding.publisher, shortDate(funding.date)].filter(Boolean).join(', ')}`}
          {newsUrl && (
            <>
              {' · '}
              <a href={newsUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-blue-700 hover:text-blue-900">
                Read the article ↗
              </a>
            </>
          )}
        </p>
      )}

      <div className="mt-4 rounded-md border border-blue-100 bg-blue-50/60 px-4 py-3 text-sm leading-relaxed text-gray-800">
        <p className="font-medium text-gray-900">Why this is a lead</p>
        <p className="mt-1">
          {company} has just raised {raised ? <span className="font-medium">{raised}</span> : 'funding'}, and its careers page lists{' '}
          <span className="font-medium">{rolesText}</span>
          {hiringIn ? ` (hiring in ${hiringIn.split(/;\s*/).join(', ')})` : ''}. A company that has just raised money needs to build fast, and
          outside engineers get it there sooner than hiring alone.
        </p>
        {service && (
          <p className="mt-2">
            <span className="font-medium text-gray-900">What to offer: {service}</span>
            {offer ? `, ${offer}` : '.'}
          </p>
        )}
      </div>

      {skills.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-medium text-gray-700">Main skills they are hiring for</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {skills.map((skill) => (
              <span key={skill.name} className="rounded-full border border-gray-200 bg-white px-2.5 py-1 text-xs text-gray-700">
                <span className="font-medium text-gray-900">{skill.name}</span> · {skill.roles}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
