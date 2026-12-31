import './menu.css';
import { getSettings } from '../../shared/storage';
import { mountShortcutBar } from './shortcutBar';

/** Central's Main Menu and its submenus. */
const main = async () => {
    const menu = document.querySelector<HTMLElement>('.pagebodydiv table.menuplaintable');
    if (menu && (await getSettings()).shortcuts) await mountShortcutBar(menu);
};

main();
