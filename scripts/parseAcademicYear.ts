import { AcademicTerm, termCodeFromName, termName } from '../src/shared/academicDates';
import { addDays, dateRange, parseCarletonDate } from '../src/shared/time';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').replace(/[–—]/g, '-').trim();

/**
 * Rows announcing a closure in each term, which does not depend on how they are worded: Labour Day, Thanksgiving and the
 * December closure in fall; Family Day and Good Friday in winter; Victoria Day, Canada Day and the August holiday in summer.
 */
const CLOSURES: Record<string, number> = { '10': 2, '20': 3, '30': 3 };

const WEEKDAY = /\b(mon|tues|wednes|thurs|fri|satur|sun)days?\b/i;

/**
 * Parses "October 12, 2026", "October 26-30, 2026", "March 30-April 2, 2027" or "December 24, 2026 at noon through
 * January 1, 2027 inclusive" into ISO dates; null for anything else.
 */
const parseDates = (text: string): string[] | null => {
    const through = text.match(/^([A-Z][a-z]+ \d{1,2}, \d{4})(?: at noon)? through ([A-Z][a-z]+ \d{1,2}, \d{4})(?: inclusive)?$/);
    if (through) {
        const [from, to] = [parseCarletonDate(through[1]), parseCarletonDate(through[2])];
        return from && to && from <= to ? dateRange(from, to) : null;
    }
    const m = text.match(/^([A-Z][a-z]+) (\d{1,2})(?:\s*-\s*(?:([A-Z][a-z]+) )?(\d{1,2}))?, (\d{4})$/);
    if (!m) return null;
    const [, month, day, endMonth = month, endDay = day, year] = m;
    const start = parseCarletonDate(`${month} ${day}, ${year}`);
    const end = parseCarletonDate(`${endMonth} ${endDay}, ${year}`);
    return start && end && start <= end ? dateRange(start, end) : null;
};

/** Reads one term's table: rows of Date | Activity, where an empty date repeats the one above. */
const parseTerm = (name: string, rows: [string, string][]): AcademicTerm => {
    const code = termCodeFromName(name)!;
    const fail = (why: string): never => {
        throw new Error(`${termName(code)}: ${why}. Carleton's page may have changed; check it and update scripts/parseAcademicYear.ts.`);
    };
    let dateText = '';
    const datesFor = (activity: string): string[] =>
        parseDates(dateText) ?? fail(`cannot read the date "${dateText}" of "${activity}"`);

    let start = '';
    let end = '';
    let earlySummerEnd = '';
    let fullSummerResumes = '';
    let closures = 0;
    const noClass = new Set<string>();
    const mondaySchedule: string[] = [];
    for (const [date, activity] of rows) {
        if (date) dateText = date;
        if (/term begins/i.test(activity)) start = datesFor(activity)[0];
        if (/^last day of (full (fall|winter)|late summer and full summer)\b.*\bclasses/i.test(activity)) end = datesFor(activity)[0];
        if (/^last day of early summer classes/i.test(activity)) earlySummerEnd = datesFor(activity)[0];
        if (/full summer classes resume\.?$/i.test(activity)) fullSummerResumes = datesFor(activity)[0];
        const closed = /\bholiday\b|\buniversity (is |will be )?closed\b/i.test(activity);
        if (closed) closures++;
        if (closed || /\bno classes\b/i.test(activity)) datesFor(activity).forEach((d) => noClass.add(d));
        if (/\bclasses (will )?follow an? monday schedule\b/i.test(activity)) {
            mondaySchedule.push(datesFor(activity)[0]);
        } else if (WEEKDAY.test(activity) || /\bclasses\b.*\bfollow\b/i.test(activity)) {
            // Only schedule changes name a weekday, so anything else that does is one we would otherwise miss.
            fail(`"${activity}" is not supported, only "Classes follow a Monday schedule" is`);
        }
    }
    if (!start || !end || start >= end) fail(`no usable first and last day of classes (found "${start}" and "${end}")`);
    const expected = CLOSURES[code.slice(4)];
    if (closures < expected) fail(`found ${closures} holidays and closures, expected at least ${expected}`);
    if (code.endsWith('20')) {
        // Full summer classes pause between the early and late summer halves.
        if (!earlySummerEnd || !fullSummerResumes) fail('no mid-summer pause found');
        dateRange(addDays(earlySummerEnd, 1), addDays(fullSummerResumes, -1)).forEach((d) => noClass.add(d));
    } else if (!rows.some(([, activity]) => /\bbreak, no classes/i.test(activity))) {
        fail('no term break found');
    }
    return {
        code,
        name: termName(code),
        start,
        end,
        noClass: [...noClass].filter((d) => d >= start && d <= end).sort(),
        mondaySchedule,
    };
};

/**
 * Parses https://calendar.carleton.ca/academicyear/, which has one table per term headed e.g. "FALL TERM 2026".
 * Throws when a term cannot be read in full, so a page redesign never produces partial dates.
 */
export const parseAcademicYear = (doc: Document): Record<string, AcademicTerm> => {
    const terms: Record<string, AcademicTerm> = {};
    for (const table of Array.from(doc.querySelectorAll('table'))) {
        const rows = Array.from(table.rows).map((r): [string, string] => [norm(r.cells[0]?.textContent), norm(r.cells[1]?.textContent)]);
        const heading = rows.map(([date]) => date.match(/^(FALL|WINTER|SUMMER) TERM (\d{4})$/i)).find(Boolean);
        if (!heading) continue;
        const term = parseTerm(`${heading[1]} ${heading[2]}`, rows);
        terms[term.code] = term;
    }
    if (!Object.keys(terms).length) throw new Error('No term tables found on the academic year page.');
    return terms;
};
