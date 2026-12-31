import { esc } from '../toolbar';
import { getCentralClient } from '../../shared/carleton/fetchSections';
import { gatedFetch } from '../../shared/carleton/gatedFetch';
import { parseDetailSchedule } from '../../shared/carleton/parseDetailSchedule';
import { NotLoggedInError, looksLoggedOut } from '../../shared/carleton/session';
import { termCodeFromName, termCodesFromWeek, termName } from '../../shared/academicDates';
import { Section } from '../../shared/types';

export interface TermSections {
    /** Term code of `sections` (the first one tried when there are none), '' when unknown */
    term: string;
    sections: Section[];
    /** Terms that were tried and had no registered classes */
    empty: string[];
}

/** Registered sections for the page: parsed from the page itself on the Detail Schedule, else fetched. */
export const loadSections = async (): Promise<TermSections> => {
    if (/P_CrseSchdDetl/i.test(location.pathname) && document.querySelector('table.datadisplaytable')) {
        const sections = parseDetailSchedule(document);
        if (sections.length) return { term: sections[0].term ?? '', sections, empty: [] };
    }
    const text = document.body.textContent ?? '';
    const named = termCodeFromName(text.match(/(Fall|Winter|Summer)\s+\d{4}/)?.[0] ?? '');
    const codes = named ? [named] : termCodesFromWeek(text);
    if (!codes.length) return fetchDefaultTerm();
    const empty: string[] = [];
    for (const term of codes) {
        const sections = await getCentralClient().fetchDetailSchedule(term);
        if (sections.length) return { term, sections, empty };
        empty.push(term);
    }
    return { term: codes[0], sections: [], empty };
};

/**
 * Without term_in, P_CrseSchdDetl answers with a "Registration Term" picker instead of the schedule,
 * so read the picker's default term and request that.
 */
const fetchDefaultTerm = async (): Promise<TermSections> => {
    const res = await gatedFetch((url, init) => window.fetch(url, init))('/prod/bwskfshd.P_CrseSchdDetl', { credentials: 'include' });
    if (!res.ok) throw new Error(`Carleton Central returned ${res.status}`);
    const html = await res.text();
    if (looksLoggedOut(html)) throw new NotLoggedInError();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const direct = parseDetailSchedule(doc);
    if (direct.length) return { term: direct[0].term ?? '', sections: direct, empty: [] };
    const select = doc.querySelector<HTMLSelectElement>('select[name="term_in"]');
    const term = select?.value || select?.options[0]?.value || '';
    const sections = term ? await getCentralClient().fetchDetailSchedule(term) : [];
    return { term, sections, empty: term && !sections.length ? [term] : [] };
};

const names = (codes: string[]) => codes.map((c) => esc(termName(c))).join(' or ');

/** Names the terms checked, so a student between terms can tell where we looked. */
export const noClassesNote = ({ empty }: TermSections): string =>
    `No registered classes were found for ${names(empty) || 'this term'}. To see another term, open a week from that term first.`;

/** Says why an ended term is shown: the student has no classes in the next one. '' when the first term tried had classes. */
export const endedTermNote = ({ term, empty }: TermSections): string =>
    empty.length ? `No registered classes were found for ${names(empty)}, so this is ${esc(termName(term))}.` : '';
