import { Shortcut, getShortcuts, sameShortcut, setShortcuts } from '../../shared/storage';
import { SHADOW_BASE, ensureTheme } from '../theme';

const CSS = SHADOW_BASE + `
:host { margin: 12px 0 16px; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 14px;
  border: 1px solid var(--ccp-rule); border-radius: 10px; background: var(--ccp-paper); font-size: 13px; }
.title { margin-right: 4px; font-weight: 600; font-size: 14px; letter-spacing: -.1px; }
ul { display: contents; list-style: none; }
li { min-width: 0; }
.chip { display: inline-flex; align-items: center; gap: 7px; max-width: 260px; min-height: 32px; padding: 0 13px; border: 1px solid var(--ccp-field);
  border-radius: 999px; background: var(--ccp-paper); color: var(--ccp-ink); font: 500 13px/1 var(--ccp-font); text-decoration: none; }
.chip:hover { border-color: var(--ccp-ink); }
.chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.4; }
.chip svg { flex: none; }
.edit { margin-left: auto; }
.hint { flex-basis: 100%; margin: 2px 0 0; color: var(--ccp-mute); font-size: 12.5px; line-height: 1.5; }
`;

const STAR = '<svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/></svg>';
const CROSS = '<svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7m0-7l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

/** The menu's text links with the shortcut each one would make. Folder icons (links without text) are left out. */
export const menuLinks = (menu: ParentNode): { link: HTMLAnchorElement; shortcut: Shortcut }[] =>
    Array.from(menu.querySelectorAll<HTMLAnchorElement>('a[href]'))
        .map((link) => ({
            link,
            shortcut: { label: (link.textContent ?? '').replace(/\s+/g, ' ').trim().replace(/:$/, ''), href: link.href },
        }))
        .filter(({ link, shortcut }) => shortcut.label && /^https?:$/.test(link.protocol));

/** Mounts the shortcuts bar above a Central menu. "Edit" adds a pin button beside every link in the menu. */
export const mountShortcutBar = async (menu: HTMLElement): Promise<void> => {
    ensureTheme();
    let shortcuts = await getShortcuts();
    let editing = false;

    const host = document.createElement('div');
    host.id = 'ccp-shortcuts';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const bar = document.createElement('nav');
    bar.className = 'bar';
    bar.setAttribute('aria-label', 'Shortcuts');
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = 'Shortcuts';
    const list = document.createElement('ul');
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'edit';
    const hint = document.createElement('p');
    hint.className = 'hint';
    bar.append(title, list, edit, hint);
    shadow.append(style, bar);

    const pins = menuLinks(menu).map(({ link, shortcut }) => {
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'ccp-pin';
        pin.innerHTML = STAR;
        pin.title = pin.ariaLabel = `Shortcut to ${shortcut.label}`;
        pin.addEventListener('click', () => toggle(shortcut));
        return { link, pin, shortcut };
    });

    const chip = (s: Shortcut): HTMLElement => {
        const text = document.createElement('span');
        text.textContent = s.label;
        if (editing) {
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'chip';
            remove.title = remove.ariaLabel = `Remove ${s.label}`;
            remove.innerHTML = CROSS;
            remove.prepend(text);
            remove.addEventListener('click', () => {
                edit.focus();
                toggle(s);
            });
            return remove;
        }
        const a = document.createElement('a');
        a.className = 'chip';
        a.href = s.href;
        a.title = s.label;
        if (a.host !== location.host) {
            a.target = '_blank';
            a.rel = 'noopener';
        }
        a.append(text);
        return a;
    };

    const render = () => {
        list.replaceChildren(...shortcuts.map((s) => {
            const li = document.createElement('li');
            li.append(chip(s));
            return li;
        }));
        edit.textContent = editing ? 'Done' : 'Edit';
        hint.textContent = editing
            ? 'Use the stars in the menu below to add or remove shortcuts.'
            : shortcuts.length ? '' : 'No shortcuts yet. Choose Edit to add some.';
        hint.hidden = !hint.textContent;
        for (const { link, pin, shortcut } of pins) {
            pin.setAttribute('aria-pressed', String(shortcuts.some((s) => sameShortcut(s, shortcut))));
            if (editing && !pin.isConnected) link.after(pin);
            else if (!editing) pin.remove();
        }
    };

    const toggle = async (s: Shortcut) => {
        // Read again first: another Central tab may have changed the list.
        const saved = await getShortcuts();
        shortcuts = saved.some((x) => sameShortcut(x, s)) ? saved.filter((x) => !sameShortcut(x, s)) : [...saved, s];
        await setShortcuts(shortcuts);
        render();
    };

    edit.addEventListener('click', () => {
        editing = !editing;
        render();
    });
    render();
    menu.before(host);
};
