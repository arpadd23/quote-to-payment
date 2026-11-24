import { forwardRef, type MouseEvent, type ReactNode } from 'react';

/**
 * The second click of a double click (and the third of a triple). Ignored by every button
 * that changes something: the first click may already have replaced the button under the
 * pointer with another one, and a fast double click must not press both. A keyboard press
 * has a detail of 0, so it always counts.
 */
export function isRepeatClick(event: MouseEvent): boolean {
  return event.detail > 1;
}

/**
 * A button that waits while a command runs. It is marked aria-disabled rather than disabled:
 * a disabled button loses keyboard focus to the page body, and the visitor's place with it.
 */
export const Action = forwardRef<
  HTMLButtonElement,
  { className: string; busy: boolean; onClick: () => void; children: ReactNode; pressed?: boolean; label?: string }
>(function Action({ className, busy, onClick, children, pressed, label }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={className}
      aria-disabled={busy || undefined}
      aria-pressed={pressed}
      aria-label={label}
      onClick={(event) => {
        if (!busy && !isRepeatClick(event)) onClick();
      }}
    >
      {children}
    </button>
  );
});
