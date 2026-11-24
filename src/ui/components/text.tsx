import type { ReactNode } from 'react';
import type { Part } from '../rich';

/** A number the code owns: Amounts, dates, invoice numbers, the Demo day. Plex Mono. */
export function Num({ children }: { children: ReactNode }) {
  return <span className="num">{children}</span>;
}

/** A sentence built from text and mono parts. */
export function Rich({ parts }: { parts: readonly Part[] }) {
  return (
    <>
      {parts.map((part, index) =>
        typeof part === 'string' ? part : <Num key={index}>{part.mono}</Num>,
      )}
    </>
  );
}

export type DotTone = 'neutral' | 'open' | 'signal' | 'amber' | 'paid' | 'accent';

/** The site's status dot. Always next to words that say the same thing: never colour alone. */
export function Dot({ tone }: { tone: DotTone }) {
  return <span className={`dot dot--${tone}`} aria-hidden="true" />;
}

export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="vh">{children}</span>;
}
