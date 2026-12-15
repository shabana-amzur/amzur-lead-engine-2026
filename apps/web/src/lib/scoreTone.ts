// Colours for a lead's score. IT Staffing and Extended Team have their own bands (API
// lib/staffingScore.js 2026-12-14, lib/extendedScore.js 2026-12-15): High Priority 80+, Qualified 60-79,
// Potential 40-59, Low Priority under 40. Other services: 75+ / 55+ / below.
type Tone = 'solid' | 'soft';

const STAFFING: Record<string, Record<Tone, string>> = {
  high: { solid: 'bg-emerald-600 text-white', soft: 'bg-emerald-100 text-emerald-800' },
  qualified: { solid: 'bg-blue-600 text-white', soft: 'bg-blue-100 text-blue-800' },
  potential: { solid: 'bg-amber-500 text-white', soft: 'bg-amber-100 text-amber-800' },
  low: { solid: 'bg-gray-400 text-white', soft: 'bg-gray-200 text-gray-700' },
};

export function scoreTone(lead: any, tone: Tone): string {
  const own = STAFFING[lead?.scoreClass?.key];
  if (own) return own[tone];
  const score = lead?.leadScore || 0;
  if (score >= 75) return tone === 'solid' ? 'bg-emerald-600 text-white' : 'bg-emerald-100 text-emerald-800';
  if (score >= 55) return tone === 'solid' ? 'bg-amber-500 text-white' : 'bg-amber-100 text-amber-800';
  return tone === 'solid' ? 'bg-gray-400 text-white' : 'bg-red-100 text-red-800';
}

/** A high score: High Priority for IT Staffing and Extended Team, 75+ for other services. */
export const isHighScore = (lead: any) => (lead?.scoreClass ? lead.scoreClass.key === 'high' : lead?.leadScore >= 75);

/** "Qualified", for IT Staffing and Extended Team leads only. */
export const scoreClassLabel = (lead: any): string | null => lead?.scoreClass?.label || null;
