// The demo page. The language is the page's own: index.html is Hungarian, en.html English,
// and the engine runs in that language. The page's HTML is already there, written by the
// build from the same Root (src/ui/prerender.tsx); React hydrates it, adopting those nodes,
// and adds the demo once it runs.

import { hydrateRoot } from 'react-dom/client';
import { Root } from './App';
import type { Language } from './model';
import './styles/index.css';

const lang: Language = document.documentElement.lang === 'en' ? 'en' : 'hu';

const root = document.getElementById('root');
if (root) hydrateRoot(root, <Root lang={lang} />);
