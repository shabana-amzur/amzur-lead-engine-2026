// "New job posted": contract IT, NetSuite or VB6 / Oracle Forms jobs posted by a
// company already on the dashboard, found by the free Amzur-job-search API
// (user, 2026-12-14). signals.newJobs is written by the API's lib/newJobs.js,
// which also drops a job once its posting is taken down.
import { lobLabel } from '@/lib/lobs';

type NewJob = { title: string; url: string; lob?: string; location?: string; postedAt?: string | null; foundAt: string };

const TAG_DAYS = 14;
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) : '');
const jobsOf = (lead: any): NewJob[] => (Array.isArray(lead?.signals?.newJobs) ? lead.signals.newJobs : []);

/** In the list: shown for two weeks after the job was found. */
export function NewJobTag({ lead }: { lead: any }) {
  const recent = jobsOf(lead).filter((job) => Date.now() - new Date(job.foundAt).getTime() < TAG_DAYS * 86400000);
  if (!recent.length) return null;
  return (
    <span title={recent.map((job) => job.title).join('; ')} className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-800">
      {recent.length === 1 ? 'New job posted' : `${recent.length} new jobs posted`}
    </span>
  );
}

/** On the lead page, above what they need. */
export default function NewJobs({ lead }: { lead: any }) {
  const jobs = jobsOf(lead);
  if (!jobs.length) return null;
  return (
    <section className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
      <h2 className="text-sm font-semibold text-gray-900">{jobs.length === 1 ? 'New job posted' : `${jobs.length} new jobs posted`}</h2>
      <ul className="mt-1.5 space-y-1 text-sm">
        {jobs.map((job) => (
          <li key={job.url}>
            <a href={job.url} target="_blank" rel="noopener noreferrer" className="font-medium text-blue-800 hover:underline">
              {job.title} ↗
            </a>
            <span className="text-gray-600">
              {job.location ? ` · ${job.location}` : ''}
              {job.postedAt ? ` · posted ${day(job.postedAt)}` : ''}
              {job.lob ? ` · ${lobLabel(job.lob)}` : ''}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-gray-600">Posted after this opportunity was found. A good reason to contact them again.</p>
    </section>
  );
}
