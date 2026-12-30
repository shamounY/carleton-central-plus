import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountShortcutBar } from '../src/content/menu/shortcutBar';
import { getShortcuts, removeValue, setShortcuts } from '../src/shared/storage';

/** A cut-down Main Menu: a folder icon and heading, plus entries as Central writes them. */
const MENU = `<div class="pagebodydiv"><table class="menuplaintable"><tbody><tr>
<td><a href="https://central.carleton.ca/prod/menu"><img alt="Closed File"></a></td>
<td><a href="https://central.carleton.ca/prod/menu">Registration</a><ul>
<li><a href="https://central.carleton.ca/prod/accounts">Student Accounts:</a> <a href="https://central.carleton.ca/prod/bwskfshd.P_CrseSchd"> Student
 Timetable</a></li>
<li><a href="https://central.carleton.ca/prod/careers">Career Services</a>, <a href="https://central.carleton.ca/prod/careers">Co-op Program</a></li>
<li><a href="https://carletonshop.ca/books">Purchase Books</a></li></ul></td></tr></tbody></table></div>`;

const root = () => document.getElementById('ccp-shortcuts')!.shadowRoot!;
const labels = () => Array.from(root().querySelectorAll('.chip')).map((c) => c.textContent);
const editButton = () => root().querySelector<HTMLButtonElement>('.edit')!;
const pinFor = (label: string) => document.querySelector<HTMLButtonElement>(`.ccp-pin[aria-label="Shortcut to ${label}"]`)!;
const mount = () => mountShortcutBar(document.querySelector<HTMLElement>('.menuplaintable')!);

describe('main menu shortcuts', () => {
    beforeEach(async () => {
        await removeValue('shortcuts');
        document.body.innerHTML = MENU;
    });

    it('starts with a default set and no pins in the menu', async () => {
        await mount();
        expect(labels()).toContain('Student Timetable');
        expect(document.querySelectorAll('.ccp-pin')).toHaveLength(0);
    });
    it('adds and removes a page from the menu while editing, and remembers it', async () => {
        await setShortcuts([]);
        await mount();
        editButton().click();
        expect(document.querySelectorAll('.ccp-pin')).toHaveLength(6);
        pinFor('Student Accounts').click();
        await vi.waitFor(() => expect(labels()).toEqual(['Student Accounts']));
        expect(await getShortcuts()).toEqual([{ label: 'Student Accounts', href: 'https://central.carleton.ca/prod/accounts' }]);
        expect(pinFor('Student Accounts').getAttribute('aria-pressed')).toBe('true');
        pinFor('Student Accounts').click();
        await vi.waitFor(() => expect(labels()).toEqual([]));
        expect(await getShortcuts()).toEqual([]);
    });
    it('marks the default pages as pinned in the menu', async () => {
        await mount();
        editButton().click();
        expect(pinFor('Student Timetable').getAttribute('aria-pressed')).toBe('true');
    });
    it('keeps entries that share a page apart', async () => {
        await setShortcuts([]);
        await mount();
        editButton().click();
        pinFor('Co-op Program').click();
        await vi.waitFor(() => expect(labels()).toEqual(['Co-op Program']));
        expect(pinFor('Career Services').getAttribute('aria-pressed')).toBe('false');
    });
    it('removes a shortcut from the bar and clears the pins when done', async () => {
        await setShortcuts([{ label: 'Purchase Books', href: 'https://carletonshop.ca/books' }]);
        await mount();
        expect(root().querySelector('a.chip')!.getAttribute('target')).toBe('_blank');
        editButton().click();
        root().querySelector<HTMLButtonElement>('button.chip')!.click();
        await vi.waitFor(() => expect(labels()).toEqual([]));
        editButton().click();
        expect(document.querySelectorAll('.ccp-pin')).toHaveLength(0);
        expect(root().querySelector('.hint')!.textContent).toContain('No shortcuts yet');
    });
    it('keeps a change made in another tab', async () => {
        await setShortcuts([]);
        await mount();
        editButton().click();
        const other = { label: 'Elsewhere', href: 'https://central.carleton.ca/prod/x' };
        await setShortcuts([other]);
        pinFor('Career Services').click();
        await vi.waitFor(() => expect(labels()).toEqual(['Elsewhere', 'Career Services']));
    });
});
