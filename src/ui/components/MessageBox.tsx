import { useEffect, useId, useLayoutEffect, useRef, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { refusalSentence } from '../ledger-sentences';
import { segmentsOf, templateOf, type Segment } from '../message-template';
import type { Locale, MessageContent, WordingProblem } from '../model';
import { strings } from '../strings';
import { isRepeatClick } from './Action';
import { Dot, Rich } from './text';

const LF = String.fromCharCode(10);

export interface MessageBoxProps {
  locale: Locale;
  message: MessageContent;
  /** The sentence under the box saying who wrote the words and who inserted the details. */
  caption?: string;
  /** Names the box for assistive technology; defaults to "the message to be sent". */
  label?: string;
}

/** A message as it would be sent: the words, and every value code inserted marked in mono. */
export function MessageBox({ locale, message, caption, label }: MessageBoxProps) {
  const t = strings[locale.lang].proposals;
  return (
    <figure className="msg" aria-label={label ?? t.messageLabel}>
      <dl className="msg__head">
        <div className="msg__field">
          <dt>{t.to}</dt>
          <dd>{message.to}</dd>
        </div>
        <div className="msg__field">
          <dt>{t.subject}</dt>
          <dd>
            <Segments template={message.subjectTemplate} slots={message.slots} fromLedger={t.slotFromLedger} />
          </dd>
        </div>
      </dl>
      <pre className="msg__body">
        <Segments template={message.template} slots={message.slots} fromLedger={t.slotFromLedger} />
        {LF}
        {LF}
        {message.signature}
      </pre>
      {caption ? <figcaption className="msg__caption">{caption}</figcaption> : null}
    </figure>
  );
}

function Segments(props: { template: string; slots: MessageContent['slots']; fromLedger: string }) {
  return (
    <>
      {segmentsOf(props.template, props.slots).map((segment, index) =>
        segment.kind === 'text' ? (
          segment.text
        ) : (
          <Slot key={index} name={segment.name} value={segment.value} fromLedger={props.fromLedger} />
        ),
      )}
    </>
  );
}

function Slot(props: { name: string; value: string | undefined; fromLedger: string }) {
  if (props.value === undefined) {
    return <span className="slot slot--missing">{`{${props.name}}`}</span>;
  }
  return (
    <span className="slot" title={props.fromLedger}>
      {props.value}
      <span className="vh"> {props.fromLedger}</span>
    </span>
  );
}

export interface EditRefusal {
  problem: WordingProblem;
  /** Pressed send (said at once) or found while typing (said politely). */
  onSubmit: boolean;
}

export interface MessageEditorProps {
  locale: Locale;
  message: MessageContent;
  /** What the check found in the edit, when it refused it. */
  refusal?: EditRefusal;
  busy?: boolean;
  onSubmit: (wording: { subject: string; body: string }) => void;
  onCancel: () => void;
  /** Called with the Wording as it stands after every change, for a check while typing. */
  onDraftChange?: (wording: { subject: string; body: string }) => void;
  /** Put the caret at the end of the text when the editor opens, because the visitor opened it. */
  focusOnOpen?: boolean;
}

/**
 * The edit state of a message. The Approver edits the Wording, never the filled message:
 * slots, in the subject as in the body, are fixed tokens that can be neither typed over nor
 * deleted, so an edit cannot change an Amount or a date.
 */
export function MessageEditor(props: MessageEditorProps) {
  const { locale, message } = props;
  const t = strings[locale.lang].proposals;
  const ids = useId();
  const subject = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const draftChange = useRef(props.onDraftChange);
  draftChange.current = props.onDraftChange;

  const read = () => ({
    subject: subject.current ? templateOf(serialize(subject.current)).split(LF).join(' ') : message.subjectTemplate,
    body: body.current ? templateOf(serialize(body.current)) : message.template,
  });

  useTokenEditable(subject, message.subjectTemplate, message, t.slotFromLedger, () => draftChange.current?.(read()));
  useTokenEditable(body, message.template, message, t.slotFromLedger, () => draftChange.current?.(read()));

  // The button that opened the editor is gone; without this, keyboard focus would fall back to
  // the page. Runs after the boxes are filled (effects run in order).
  const focusOnOpen = useRef(props.focusOnOpen);
  useEffect(() => {
    const box = body.current;
    if (!focusOnOpen.current || !box) return;
    box.focus();
    const selection = window.getSelection();
    selection?.selectAllChildren(box);
    selection?.collapseToEnd();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (props.busy) return;
    props.onSubmit(read());
  }

  const describedBy = [`${ids}-hint`, props.refusal ? `${ids}-refusal` : ''].filter(Boolean).join(' ');

  return (
    <form
      className="editor"
      onSubmit={submit}
      aria-label={t.messageLabel}
      onKeyDown={(event) => {
        // Escape leaves the edit state, as the cancel button does.
        if (event.key === 'Escape' && !props.busy) {
          event.preventDefault();
          props.onCancel();
        }
      }}
    >
      <div className="editor__field">
        <span className="editor__label" id={`${ids}-subject-label`}>
          {t.send.editSubject}
        </span>
        <div
          ref={subject}
          className="input editor__subject"
          role="textbox"
          aria-labelledby={`${ids}-subject-label`}
          aria-describedby={describedBy}
          contentEditable="plaintext-only"
          suppressContentEditableWarning
          spellCheck
          onKeyDown={(event) => {
            // One line: Enter sends, as in any subject field.
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.closest('form')?.requestSubmit();
              return;
            }
            guardKeys(event, subject.current);
          }}
        />
      </div>
      <div className="editor__field">
        <span className="editor__label" id={`${ids}-body-label`}>
          {t.send.editBody}
        </span>
        <div className="editor__box">
          <div
            ref={body}
            className="editor__body"
            role="textbox"
            aria-multiline="true"
            aria-labelledby={`${ids}-body-label`}
            aria-describedby={describedBy}
            contentEditable="plaintext-only"
            suppressContentEditableWarning
            spellCheck
            onKeyDown={(event) => guardKeys(event, body.current)}
          />
          <pre className="editor__signature">{message.signature}</pre>
        </div>
        <p className="editor__hint" id={`${ids}-hint`}>
          {t.send.editHint}
        </p>
      </div>
      <div aria-live={props.refusal?.onSubmit ? 'assertive' : 'polite'} className="editor__live">
        {props.refusal ? (
          <p className="editor__refusal" id={`${ids}-refusal`}>
            <Dot tone="signal" />
            <span>
              <Rich parts={refusalSentence(props.refusal.problem, locale)} />
            </span>
          </p>
        ) : null}
      </div>
      <div className="actions">
        <button
          type="submit"
          className="btn btn--primary"
          aria-disabled={props.busy || undefined}
          onClick={(event) => {
            // A double click sends once: the second click must not submit again.
            if (isRepeatClick(event)) event.preventDefault();
          }}
        >
          {t.send.editApprove}
        </button>
        <button
          type="button"
          className="btn btn--quiet"
          onClick={(event) => {
            if (!isRepeatClick(event)) props.onCancel();
          }}
          aria-disabled={props.busy || undefined}
        >
          {t.send.editCancel}
        </button>
      </div>
    </form>
  );
}

/**
 * Fills an editable box once, when the edit starts, and then leaves it to the browser: React
 * never re-renders its children, so a new View arriving mid-edit cannot reset the caret or
 * the text. To start over, the parent remounts the editor.
 */
function useTokenEditable(
  ref: RefObject<HTMLDivElement | null>,
  template: string,
  message: MessageContent,
  fromLedger: string,
  onChange: () => void,
) {
  const initial = useRef({ template, slots: message.slots, fromLedger, onChange });
  initial.current.onChange = onChange;
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const start = initial.current;
    root.replaceChildren(...segmentsOf(start.template, start.slots).map((s) => nodeFor(s, start.fromLedger)));
    // The native event, not React’s onBeforeInput: only the native one covers typing over a
    // selection, deleting, cutting and pasting, each with the ranges it is about to change.
    const guard = (event: InputEvent) => {
      if (touchesSlot(event, root)) event.preventDefault();
    };
    const changed = () => initial.current.onChange();
    root.addEventListener('beforeinput', guard);
    root.addEventListener('input', changed);
    return () => {
      root.removeEventListener('beforeinput', guard);
      root.removeEventListener('input', changed);
    };
  }, [ref]);
}

function guardKeys(event: ReactKeyboardEvent<HTMLDivElement>, root: HTMLElement | null) {
  // Backspace and Delete next to a token would remove it whole in some browsers.
  if ((event.key === 'Backspace' || event.key === 'Delete') && caretBesideSlot(event.key, root)) {
    event.preventDefault();
  }
}

function nodeFor(segment: Segment, fromLedger: string): Node {
  if (segment.kind === 'text') return document.createTextNode(segment.text);
  const token = document.createElement('span');
  token.className = 'slot slot--fixed';
  token.contentEditable = 'false';
  token.dataset['slot'] = segment.name;
  token.title = fromLedger;
  token.append(segment.value ?? segment.name);
  const note = document.createElement('span');
  note.className = 'vh';
  note.textContent = ` ${fromLedger}`;
  token.append(note);
  return token;
}

/** Reads the edited box back into segments: text as typed, each token as its slot. */
function serialize(root: Node): Segment[] {
  const segments: Segment[] = [];
  const pushText = (text: string) => {
    const last = segments[segments.length - 1];
    if (last?.kind === 'text') last.text += text;
    else segments.push({ kind: 'text', text });
  };
  const endsWithBreak = () => {
    const last = segments[segments.length - 1];
    return last === undefined || (last.kind === 'text' && last.text.endsWith(LF));
  };
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        pushText(child.textContent ?? '');
      } else if (child instanceof HTMLElement) {
        const slot = child.dataset['slot'];
        if (slot) segments.push({ kind: 'slot', name: slot });
        else if (child.tagName === 'BR') pushText(LF);
        else {
          // A browser may wrap a new line in a block element instead of a line break.
          if ((child.tagName === 'DIV' || child.tagName === 'P') && !endsWithBreak()) pushText(LF);
          walk(child);
        }
      }
    }
  };
  walk(root);
  return segments;
}

function slotsIn(root: HTMLElement | null): HTMLElement[] {
  return root ? Array.from(root.querySelectorAll<HTMLElement>('[data-slot]')) : [];
}

function touchesSlot(event: InputEvent, root: HTMLElement | null): boolean {
  const ranges: AbstractRange[] = typeof event.getTargetRanges === 'function' ? [...event.getTargetRanges()] : [];
  // Some browsers give no target ranges for typing over a selection; the selection itself counts.
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) ranges.push(selection.getRangeAt(0));
  for (const target of ranges) {
    const range = document.createRange();
    range.setStart(target.startContainer, target.startOffset);
    range.setEnd(target.endContainer, target.endOffset);
    if (range.collapsed) continue;
    if (slotsIn(root).some((slot) => range.intersectsNode(slot))) return true;
  }
  return false;
}

function caretBesideSlot(key: 'Backspace' | 'Delete', root: HTMLElement | null): boolean {
  const selection = window.getSelection();
  if (!root || !selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (!range.collapsed) {
    return slotsIn(root).some((slot) => range.intersectsNode(slot));
  }
  const { startContainer: node, startOffset: offset } = range;
  let neighbour: Node | null = null;
  if (node.nodeType === Node.TEXT_NODE) {
    const length = node.textContent?.length ?? 0;
    if (key === 'Backspace' && offset === 0) neighbour = node.previousSibling;
    if (key === 'Delete' && offset === length) neighbour = node.nextSibling;
  } else {
    neighbour = key === 'Backspace' ? (node.childNodes[offset - 1] ?? null) : (node.childNodes[offset] ?? null);
  }
  return neighbour instanceof HTMLElement && neighbour.dataset['slot'] !== undefined;
}
