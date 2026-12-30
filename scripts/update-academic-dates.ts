/**
 * Rewrites src/shared/academicTerms.json from Carleton's academic year page (`npm run update-dates`).
 * Terms the page no longer lists are kept.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { parseAcademicYear } from './parseAcademicYear';

const PAGE = 'https://calendar.carleton.ca/academicyear/';
const FILE = new URL('../src/shared/academicTerms.json', import.meta.url);

const res = await fetch(PAGE, { signal: AbortSignal.timeout(30_000) });
if (!res.ok) throw new Error(`${PAGE} returned ${res.status}`);
const found = parseAcademicYear(new JSDOM(await res.text()).window.document);

const before = readFileSync(FILE, 'utf8');
// Term codes are integer-like keys, so JSON.stringify always writes them in ascending order.
const after = JSON.stringify({ ...JSON.parse(before), ...found }, null, 4) + '\n';
if (after !== before) writeFileSync(FILE, after);
console.log(`${after === before ? 'No changes' : 'Updated academicTerms.json'} (${Object.values(found).map((t) => t.name).join(', ')}).`);
