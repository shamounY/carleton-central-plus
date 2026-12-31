import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endedTermNote, loadSections, noClassesNote } from '../src/content/schedule/loadSections';

const EMPTY = '<div class="pagebodydiv">You are not registered.</div>';
const schedule = (termText: string) => `<div class="pagebodydiv"><table class="datadisplaytable">
<tr><th class="ddtitle" colspan="2">Intro - COMP 1405 - A</th></tr>
<tr><th>Associated Term:</th><td>${termText}</td></tr><tr><th>CRN:</th><td>12345</td></tr></table></div>`;

/** Serves the Detail Schedule per term code ('' is the request without a term); records the terms requested. */
const serve = (pages: Record<string, string>) => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        const term = url.match(/term_in=(\d+)/)?.[1] ?? '';
        asked.push(term);
        return new Response(pages[term] ?? EMPTY, { status: 200 });
    }));
    return asked;
};
const showWeek = (week: string) => { document.body.innerHTML = `<div class="pagebodydiv">Week of ${week}</div>`; };

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => vi.unstubAllGlobals());

describe('loadSections', () => {
    it('loads only the term of a week with classes', async () => {
        showWeek('Apr 05, 2027');
        const asked = serve({ '202710': schedule('Winter 2027') });
        const loaded = await loadSections();
        expect(loaded).toMatchObject({ term: '202710', empty: [], sections: [{ crn: '12345' }] });
        expect(asked).toEqual(['202710']);
        expect(endedTermNote(loaded)).toBe('');
    });
    it('loads the next term once classes have ended', async () => {
        showWeek('Apr 12, 2027');
        const asked = serve({ '202710': schedule('Winter 2027'), '202720': schedule('Summer 2027') });
        expect(await loadSections()).toMatchObject({ term: '202720', empty: [] });
        expect(asked).toEqual(['202720']);
    });
    it('falls back to the ended term in exam weeks when the next one has no classes', async () => {
        showWeek('Apr 12, 2027');
        const asked = serve({ '202710': schedule('Winter 2027') });
        const loaded = await loadSections();
        expect(loaded).toMatchObject({ term: '202710', sections: [{ crn: '12345' }] });
        expect(asked).toEqual(['202720', '202710']);
        expect(endedTermNote(loaded)).toBe('No registered classes were found for Summer 2027, so this is Winter 2027.');
    });
    it('names every term checked when none has classes', async () => {
        showWeek('Apr 12, 2027');
        serve({});
        const loaded = await loadSections();
        expect(loaded.sections).toEqual([]);
        expect(noClassesNote(loaded)).toMatch(/^No registered classes were found for Summer 2027 or Winter 2027\./);
    });
    it('does not fall back when Central fails', async () => {
        showWeek('Apr 12, 2027');
        vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
        await expect(loadSections()).rejects.toThrow('500');
        expect(fetch).toHaveBeenCalledTimes(1);
    });
    it('uses a term named on the page without falling back', async () => {
        document.body.innerHTML = 'Summer 2027 Week of Apr 12, 2027';
        const asked = serve({ '202710': schedule('Winter 2027') });
        expect(noClassesNote(await loadSections())).toContain('found for Summer 2027.');
        expect(asked).toEqual(['202720']);
    });
    it("uses the term picker's default when the page names no term", async () => {
        const asked = serve({
            '': '<select name="term_in"><option value="202630">Fall</option><option value="202710" selected>Winter</option></select>',
            '202710': schedule('Winter 2027'),
        });
        expect(await loadSections()).toMatchObject({ term: '202710', empty: [], sections: [{ crn: '12345' }] });
        expect(asked).toEqual(['', '202710']);
    });
});
