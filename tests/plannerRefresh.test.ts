import { act, createElement } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Planner } from '../src/planner/Planner';
import { EMPTY_PLANNER, getPlanner, setPlanner } from '../src/shared/storage';
import { RelayResponse, loadSections } from '../src/shared/relay';
import { Course, Section, courseKey } from '../src/shared/types';

vi.mock('../src/shared/relay', () => ({ loadSections: vi.fn(), loadDetailSchedule: vi.fn(), sendRelay: vi.fn() }));

const TERM = '202710';
const sec = (number: string, status: string): Section => ({
    crn: number, subject: 'COMP', number, section: 'A', title: 'x', credits: 0.5, scheduleType: 'Lecture', status, instructor: '',
    requirements: [], meetings: [],
});
const courses: Course[] = ['1405', '2404', '3000'].map((number) => ({ subject: 'COMP', number }));
const ok = (number: string, status: string): RelayResponse<Section[]> => ({ ok: true, data: [sec(number, status)] });

let root: Root;
let host: HTMLElement;

/** Opens the planner with three saved full courses, presses Refresh with Central answering `answers`, and returns the notice. */
const refresh = async (answers: Record<string, RelayResponse<Section[]>>) => {
    vi.mocked(loadSections).mockImplementation(async (_term, course) => answers[course.number]);
    await act(async () => root.render(createElement(Planner)));
    const button = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Refresh sections')!;
    await act(async () => button.click());
    await vi.waitFor(() => expect(host.querySelector('.progress')).toBeNull());
    const notice = host.querySelector('.notice')!;
    const seats = Array.from(notice.querySelectorAll('.seats > div'), (g) => Array.from(g.children, (c) => c.textContent));
    return { text: notice.querySelector('p')?.textContent, seats, warns: notice.classList.contains('warn'), openCentral: notice.textContent!.includes('Open Carleton Central') };
};

beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    window.history.replaceState(null, '', `?term=${TERM}`);
    await setPlanner(TERM, { ...EMPTY_PLANNER, courses, sections: Object.fromEntries(courses.map((c) => [courseKey(c), [sec(c.number, 'Full, No Waitlist')]])) });
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.mocked(loadSections).mockReset();
    vi.unstubAllGlobals();
});

describe('Refresh sections', () => {
    it('keeps the logged-out warning and adds the seat changes found before it', async () => {
        const notice = await refresh({ 1405: ok('1405', 'Open'), 2404: { ok: false, error: 'x', code: 'not-logged-in' } });
        expect(notice.text).toBe('Log in to Carleton Central in another tab, then try again.');
        expect(notice.seats).toEqual([['Now open', 'COMP 1405 A']]);
        expect(notice).toMatchObject({ warns: true, openCentral: true });
        // Stops at the logout, saving what it had already fetched.
        expect(loadSections).toHaveBeenCalledTimes(2);
        const saved = (await getPlanner(TERM)).sections;
        expect(saved['COMP 1405'][0].status).toBe('Open');
        expect(saved['COMP 2404'][0].status).toBe('Full, No Waitlist');
    });
    it('carries on after one course fails and reports changes on both sides of it', async () => {
        const notice = await refresh({ 1405: ok('1405', 'Open'), 2404: { ok: false, error: 'Timed out.', code: 'failed' }, 3000: ok('3000', 'Open') });
        expect(notice).toEqual({ text: 'Timed out.', seats: [['Now open', 'COMP 1405 A', 'COMP 3000 A']], warns: true, openCentral: false });
    });
    it('shows only the warning when nothing changed before the failure', async () => {
        const full = 'Full, No Waitlist';
        const notice = await refresh({ 1405: ok('1405', full), 2404: { ok: false, error: 'Timed out.', code: 'failed' }, 3000: ok('3000', full) });
        expect(notice).toMatchObject({ text: 'Timed out.', seats: [], warns: true });
    });
});
