// Where the page sits on the Owner's site. Shared by the running page and the static HTML the
// build writes, so both link the same places.

import type { Language } from './model';

export const PORTFOLIO_URL = 'https://arpaddemeter.com/';

export const LANGUAGE_HREF: Readonly<Record<Language, string>> = { hu: 'index.html', en: 'en.html' };
