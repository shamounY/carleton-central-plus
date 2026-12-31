import { createElement } from 'react';
import { createToolbar, esc } from '../toolbar';
import { endedTermNote, loadSections, noClassesNote } from './loadSections';
import { getSettings, setRegisteredSchedule } from '../../shared/storage';
import { parseDetailSchedule } from '../../shared/carleton/parseDetailSchedule';
import { getAcademicTerm, termName } from '../../shared/academicDates';
import { sectionsToIcs, downloadText } from '../../shared/ics';
import { Section } from '../../shared/types';
import { mountShadow, ShadowMount } from '../../components/mountShadow';
import { WEEK_GRID_CSS } from '../../components/WeekGrid';
import { TermView } from './TermView';

const IMPORT_HELP = `
<b>How to import:</b>
<ul>
<li><b>Google Calendar:</b> Settings, Import &amp; export, Import. Pick a calendar (use a new test calendar first).</li>
<li><b>Apple Calendar:</b> File, Import. Choose a calendar.</li>
<li><b>Outlook:</b> Add calendar, Upload from file.</li>
</ul>`;

const main = async () => {
    const settings = await getSettings();

    // Cache registered sections for conflict detection on the search page (replaces what was stored).
    const remember = async (sections: Section[]) => {
        const term = sections[0]?.term;
        if (term) await setRegisteredSchedule(term, sections);
    };
    if (/P_CrseSchdDetl/i.test(location.pathname)) {
        const here = parseDetailSchedule(document);
        if (here.length) await remember(here);
    }

    if (!settings.calendarExport && !settings.termView) return;
    const toolbar = createToolbar();

    if (settings.calendarExport) {
        toolbar.addButton('Export to calendar (.ics)', async (btn) => {
            const label = btn.textContent;
            btn.disabled = true;
            btn.textContent = 'Loading your classes...';
            toolbar.setNote('');
            try {
                const loaded = await loadSections();
                const { term, sections } = loaded;
                if (!sections.length) {
                    toolbar.setNote(noClassesNote(loaded), true);
                    return;
                }
                await remember(sections);
                const academic = getAcademicTerm(term);
                const res = sectionsToIcs(sections, { term, academic, calendarName: `Carleton ${academic?.name ?? term}` });
                downloadText(`carleton-${term}.ics`, res.ics);
                const parts = [endedTermNote(loaded), `Exported ${res.eventCount} recurring event(s) for ${esc(termName(term))}.`].filter(Boolean);
                if (res.noAcademicDates) parts.push('<span>Warning: no academic calendar data for this term, so breaks and holidays were not excluded.</span>');
                if (res.skipped.length) parts.push(`Skipped (online / no time):<ul>${res.skipped.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`);
                parts.push(IMPORT_HELP);
                toolbar.setNote(parts.join('<br>'), res.noAcademicDates);
            } catch (e) {
                toolbar.setNote(`Export failed: ${esc(e instanceof Error ? e.message : String(e))}`, true);
            } finally {
                btn.disabled = false;
                btn.textContent = label;
            }
        });
    }

    if (settings.termView) {
        let mount: ShadowMount | null = null;
        const host = document.createElement('div');
        host.style.margin = '8px 0';
        toolbar.host.after(host);
        toolbar.addButton('Term view', async (btn) => {
            if (mount) {
                mount.unmount();
                mount = null;
                toolbar.setNote('');
                btn.textContent = 'Term view';
                return;
            }
            btn.disabled = true;
            btn.textContent = 'Loading term view...';
            toolbar.setNote('');
            try {
                const loaded = await loadSections();
                const { term, sections } = loaded;
                if (!sections.length) {
                    toolbar.setNote(noClassesNote(loaded), true);
                    btn.textContent = 'Term view';
                    return;
                }
                const academic = getAcademicTerm(term);
                mount = mountShadow(host, createElement(TermView, { sections, academic }), WEEK_GRID_CSS);
                toolbar.setNote(endedTermNote(loaded));
                btn.textContent = 'Hide term view';
            } catch (e) {
                toolbar.setNote(`Could not load the term view: ${esc(e instanceof Error ? e.message : String(e))}`, true);
                btn.textContent = 'Term view';
            } finally {
                btn.disabled = false;
            }
        }, true);
    }
};

main();
