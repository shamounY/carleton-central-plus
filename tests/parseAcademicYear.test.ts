import { describe, expect, it } from 'vitest';
import { loadFixture } from './helpers';
import { parseAcademicYear } from '../scripts/parseAcademicYear';
import { dateRange } from '../src/shared/time';

const page = () => loadFixture('academic-year.html');
/** The fixture with one activity or date reworded, as if Carleton had edited the page. */
const edited = (from: string, to: string) => {
    const html = page().documentElement.outerHTML;
    expect(html).toContain(from);
    return new DOMParser().parseFromString(html.replaceAll(from, to), 'text/html');
};

describe('parseAcademicYear', () => {
    const terms = parseAcademicYear(page());

    it('reads every term on the page', () => {
        expect(Object.keys(terms)).toEqual(['202620', '202630', '202710', '202720', '202730', '202810', '202820']);
    });
    it('reads a fall term with its break, holiday and Monday-schedule day', () => {
        expect(terms['202630']).toEqual({
            code: '202630',
            name: 'Fall 2026',
            start: '2026-09-09',
            end: '2026-12-11',
            noClass: ['2026-10-12', '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30'],
            mondaySchedule: ['2026-12-11'],
        });
    });
    it('reads a winter term that lists no Monday-schedule day', () => {
        expect(terms['202710']).toMatchObject({
            start: '2027-01-06',
            end: '2027-04-09',
            noClass: ['2027-02-15', '2027-02-16', '2027-02-17', '2027-02-18', '2027-02-19', '2027-03-26'],
            mondaySchedule: [],
        });
    });
    it('treats the gap between early and late summer as days without classes', () => {
        // Early summer ends June 18; full summer classes resume July 2.
        expect(terms['202720']).toMatchObject({
            start: '2027-05-06',
            end: '2027-08-16',
            noClass: ['2027-05-24', ...dateRange('2027-06-19', '2027-07-01'), '2027-08-02'],
            mondaySchedule: ['2027-06-18'],
        });
    });

    it('refuses a term whose dates it cannot read', () => {
        expect(() => parseAcademicYear(edited('October 26-30, 2026', 'Late October 2026'))).toThrow(/Fall 2026/);
        expect(() => parseAcademicYear(edited('Winter term begins', 'Winter term starts'))).toThrow(/Winter 2027/);
        expect(() => parseAcademicYear(edited('Fall break, no classes', 'Fall break'))).toThrow(/Fall 2026/);
        expect(() => parseAcademicYear(edited('Classes follow a Monday schedule', 'Classes follow a Friday schedule'))).toThrow(/Friday/);
    });
    it('reads reworded Monday-schedule days and holidays', () => {
        expect(parseAcademicYear(edited('Classes follow a Monday schedule', 'Classes will follow a Monday schedule'))).toEqual(terms);
        expect(parseAcademicYear(edited('Statutory holiday. University closed', 'Thanksgiving Day. University closed'))).toEqual(terms);
        expect(parseAcademicYear(edited('Statutory holiday. University closed', 'Civic holiday'))).toEqual(terms);
    });
    it('refuses wording it does not know instead of dropping the day', () => {
        expect(() => parseAcademicYear(edited('Classes follow a Monday schedule', 'Monday classes are held today'))).toThrow(/Monday classes are held/);
        expect(() => parseAcademicYear(edited('Classes follow a Monday schedule', 'Classes follow the schedule of another day'))).toThrow(/not supported/);
        expect(() => parseAcademicYear(edited('Statutory holiday. University closed', 'Thanksgiving Day'))).toThrow(/holidays and closures/);
    });
    it('refuses a page without term tables', () => {
        expect(() => parseAcademicYear(new DOMParser().parseFromString('<table><tr><td>x</td></tr></table>', 'text/html'))).toThrow();
    });
});
