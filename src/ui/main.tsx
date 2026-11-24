// The demo page. The language is the page's own: index.html is Hungarian, en.html English,
// and the engine runs in that language.

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import type { Language } from './model';
import './styles/index.css';

const lang: Language = document.documentElement.lang === 'en' ? 'en' : 'hu';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App lang={lang} />
    </StrictMode>,
  );
}
