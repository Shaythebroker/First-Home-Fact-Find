import raw from "@/data/localities.json";
import type { StateCode } from "@/lib/funding";

export type Locality = {
  postcode: string;
  suburb: string;
  state: StateCode;
};

const LOCALITIES: Locality[] = (raw as [string, string, StateCode][]).map(([postcode, suburb, state]) => ({
  postcode,
  suburb,
  state,
}));

export function localityLabel(locality: Locality): string {
  return `${locality.suburb} ${locality.state} ${locality.postcode}`;
}

const NON_RESIDENTIAL = /\b(dc|mc|bc|gpo|westfield|mail centre|delivery centre)\b/i;

/** Suburbs in this postcode the search can turn into homes. At most three, and fewer when that is all the postcode has. */
export function suburbOptions(postcode: string, preferred: Locality): Locality[] {
  const inPostcode = LOCALITIES.filter((loc) => loc.postcode === postcode);
  const residential = inPostcode.filter((loc) => !NON_RESIDENTIAL.test(loc.suburb));
  const pool = residential.length > 0 ? residential : inPostcode;
  const preferredInPool = pool.find((loc) => loc.suburb === preferred.suburb && loc.state === preferred.state);
  const rest = pool
    .filter((loc) => loc !== preferredInPool)
    .sort((a, b) => a.suburb.localeCompare(b.suburb) || a.state.localeCompare(b.state));
  return (preferredInPool ? [preferredInPool, ...rest] : rest).slice(0, 3);
}

export function searchLocalities(query: string): Locality[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (q.length < 2) return [];
  const postcodeQuery = /^\d{2,4}$/.test(q);
  const cap = postcodeQuery && q.length === 4 ? 12 : 8;
  const hits: { loc: Locality; score: number }[] = [];

  for (const loc of LOCALITIES) {
    const name = loc.suburb.toLowerCase();
    let score = 0;
    if (postcodeQuery) {
      if (loc.postcode === q) score = 100;
      else if (q.length < 4 && loc.postcode.startsWith(q)) score = 50;
      else continue;
    } else if (name === q) score = 100;
    else if (name.startsWith(q)) score = 80;
    else if (name.includes(q)) score = 40;
    else continue;
    hits.push({ loc, score });
  }

  hits.sort(
    (a, b) =>
      b.score - a.score ||
      a.loc.suburb.localeCompare(b.loc.suburb) ||
      a.loc.postcode.localeCompare(b.loc.postcode),
  );
  return hits.slice(0, cap).map((hit) => hit.loc);
}
