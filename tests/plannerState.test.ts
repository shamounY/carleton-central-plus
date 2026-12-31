import { describe, expect, it } from 'vitest';
import { addCourseTo, addRegistered, applyRegisteredTopics, busyFromRegistered, createEchoFilter, groupByStatus, mergeFetched, seatChanges } from '../src/planner/plannerState';
import { DEFAULT_PREFERENCES, bestSchedules, bundlesForCourses } from '../src/shared/solver';
import { EMPTY_PLANNER, PlannerState } from '../src/shared/storage';
import { Section } from '../src/shared/types';

const mk = (crn: string, subject: string, number: string, day: Section['meetings'][0]['days'][0], start: number, title = subject): Section => ({
    crn, subject, number, section: 'A', title, credits: 0.5, scheduleType: 'Lecture', status: 'Open', instructor: crn,
    requirements: [],
    meetings: [{ days: [day], start, end: start + 80, building: 'Mackenzie Building', room: '1', startDate: '2027-01-06', endDate: '2027-04-09', online: false }],
});

const c1405 = { subject: 'COMP', number: '1405' };
const c2404 = { subject: 'COMP', number: '2404' };
const s1405 = [mk('1', 'COMP', '1405', 'M', 600)];
const s2404 = [mk('2', 'COMP', '2404', 'T', 600)];

describe('mergeFetched', () => {
    it('does not resurrect a removed course and keeps edits made during the fetch', () => {
        const latest: PlannerState = {
            ...EMPTY_PLANNER, courses: [c2404], locked: ['2'], excluded: ['9'],
            unavailable: [{ day: 'F', start: 600, end: 700 }], openOnly: false,
        };
        const out = mergeFetched(latest, { 'COMP 1405': s1405, 'COMP 2404': s2404 });
        expect(Object.keys(out.sections)).toEqual(['COMP 2404']);
        expect(out.locked).toEqual(['2']);
        expect(out.excluded).toEqual(['9']);
        expect(out.unavailable).toHaveLength(1);
        expect(out.openOnly).toBe(false);
    });
    it('survives the add / remove / lock race', () => {
        const s0: PlannerState = { ...EMPTY_PLANNER, courses: [c1405] };
        let latest = addCourseTo(s0, c2404);
        expect(addCourseTo(latest, c2404)).toBe(latest);
        latest = { ...latest, courses: latest.courses.filter((c) => c.number !== '1405'), locked: ['2'] };
        const out = mergeFetched(latest, { 'COMP 1405': s1405, 'COMP 2404': s2404 });
        expect(out.courses).toEqual([c2404]);
        expect(Object.keys(out.sections)).toEqual(['COMP 2404']);
        expect(out.locked).toEqual(['2']);
    });
});

describe('registered classes', () => {
    const math = [mk('3', 'MATH', '1104', 'W', 600)];
    const registered = s1405;

    it('busyFromRegistered skips planner courses', () => {
        expect(busyFromRegistered(registered, [c1405])).toEqual([]);
        expect(busyFromRegistered(registered, [c2404])).toHaveLength(1);
    });
    it('importing then avoiding registered classes still yields schedules', () => {
        const state = addRegistered({ ...EMPTY_PLANNER, courses: [{ subject: 'MATH', number: '1104' }] }, registered);
        const sections = { 'COMP 1405': s1405, 'MATH 1104': math };
        const bundles = bundlesForCourses(state.courses, sections, { locked: new Set(state.locked) });
        const busy = busyFromRegistered(registered, state.courses);
        expect(bestSchedules(bundles, DEFAULT_PREFERENCES, {}, { busy }).results.length).toBeGreaterThan(0);
    });
    it('addRegistered adds missing courses and locks without duplicates', () => {
        const once = addRegistered({ ...EMPTY_PLANNER, courses: [c1405], locked: ['1'] }, [...registered, mk('5', 'COMP', '2404', 'T', 900)]);
        expect(once.courses).toEqual([c1405, c2404]);
        expect(once.locked).toEqual(['1', '5']);
        expect(addRegistered(once, registered)).toEqual(once);
    });
    it('applyRegisteredTopics replaces the plain entry with the held topics', () => {
        const a = mk('11', 'COMP', '4900', 'M', 600, 'Graph Analytics');
        const b = mk('12', 'COMP', '4900', 'T', 600, 'Real-Time Operating Systems');
        const c = mk('13', 'COMP', '4900', 'W', 600, 'Gen AI');
        const state: PlannerState = { ...EMPTY_PLANNER, courses: [{ subject: 'COMP', number: '4900' }], locked: ['11', '12'], sections: { 'COMP 4900': [a, b, c] } };
        const out = applyRegisteredTopics(state, [a, b]);
        expect(out.courses.map((x) => x.topic)).toEqual(['Graph Analytics', 'Real-Time Operating Systems']);
        const bundles = bundlesForCourses(out.courses, out.sections, { locked: new Set(out.locked) });
        expect(bundles.map((x) => x.length)).toEqual([1, 1]);
    });
});

describe('createEchoFilter', () => {
    it('recognises recorded values and ignores unknown ones', () => {
        const f = createEchoFilter();
        f.record('S1'); f.record('S2');
        expect(f.isEcho('S1')).toBe(true);
        expect(f.isEcho('S2')).toBe(true);
        expect(f.isEcho('S3')).toBe(false);
    });
    it('drops older entries when a newer echo arrives', () => {
        const f = createEchoFilter();
        f.record('S1'); f.record('S2');
        expect(f.isEcho('S2')).toBe(true);
        expect(f.isEcho('S1')).toBe(false);
    });
    it('respects the cap', () => {
        const f = createEchoFilter(2);
        f.record('A'); f.record('B'); f.record('C');
        expect(f.isEcho('A')).toBe(false);
        expect(f.isEcho('C')).toBe(true);
    });
});

describe('seat changes after a refresh', () => {
    const sec = (crn: string, section: string, status: string, over: Partial<Section> = {}): Section =>
        ({ ...mk(crn, 'COMP', '2404', 'T', 600), section, status, ...over });
    const summary = (before: Section[], after: Section[], state: Partial<PlannerState> = {}) => {
        const prev: PlannerState = { ...EMPTY_PLANNER, courses: [c2404], sections: { 'COMP 2404': before }, ...state };
        return groupByStatus(seatChanges(prev, { 'COMP 2404': after })).map((g) => [g.status, ...g.sections.map((s) => s.section)]);
    };

    it('lists sections by their new status, open ones first', () => {
        expect(summary(
            [sec('1', 'A', 'Open'), sec('2', 'B', 'Full, No Waitlist'), sec('3', 'C', 'Waitlist Open'), sec('4', 'D', 'Open')],
            [sec('1', 'A', 'Full, No Waitlist'), sec('2', 'B', 'Open'), sec('3', 'C', 'Open'), sec('4', 'D', 'Open')],
        )).toEqual([['Open', 'B', 'C'], ['Full, No Waitlist', 'A']]);
    });
    it('says nothing when no status changed', () => {
        expect(summary([sec('1', 'A', 'Open')], [sec('1', 'A', 'Open')])).toEqual([]);
    });
    it('ignores excluded sections, new sections and the student\'s own registration', () => {
        expect(summary(
            [sec('1', 'A', 'Full, No Waitlist'), sec('2', 'B', 'Open')],
            [sec('1', 'A', 'Open'), sec('2', 'B', 'Already Registered'), sec('3', 'C', 'Open')],
            { excluded: ['1'] },
        )).toEqual([]);
    });
    it('ignores courses that could not be fetched', () => {
        const prev: PlannerState = { ...EMPTY_PLANNER, courses: [c2404], sections: { 'COMP 2404': s2404 } };
        expect(seatChanges(prev, {})).toEqual([]);
    });
    it('covers only the planned topic of a topics course', () => {
        const topics = (status: string) => [sec('1', 'A', status, { title: 'Graph Analytics' }), sec('2', 'B', status, { title: 'Robotics' })];
        expect(summary(topics('Full, No Waitlist'), topics('Open'), { courses: [{ ...c2404, topic: 'Robotics' }] }))
            .toEqual([['Open', 'B']]);
    });
});
