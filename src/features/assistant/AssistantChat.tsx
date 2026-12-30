import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useData, useNow } from '../../data/DataProvider';
import { AI_ANSWERS, AI_LINE, AI_LEFT_OUT, aiTurnedOn, askModel, turnAi } from '../../cloud/aiAnswers';
import { useCloud } from '../../cloud/cloudContext';
import { uid } from '../../data/ids';
import { Send } from '../../ui/Icons';
import { Group, Row, Section } from '../../ui/layout';
import { guideNotes, homeSheet, replyBlocks, staysBuiltIn, turnsFor, type Message } from './aiChat';
import { taskHref, type GuideAction } from './guides';
import { LocalGuideProvider, suggestionsFor, type Answer, type AssistantProvider } from './provider';
import { IssueAnswer } from './IssueAnswer';

// One conversation while Homebase is open, shared by Homie's page and the Ask Homie panel, so a reply
// keeps arriving if the panel is closed. It is never stored.
let conversation: Message[] = [];
const watchers = new Set<() => void>();
const watch = (changed: () => void) => {
  watchers.add(changed);
  return () => void watchers.delete(changed);
};
function change(next: (now: Message[]) => Message[]) {
  conversation = next(conversation);
  watchers.forEach((changed) => changed());
}
const edit = (id: string, more: Partial<Message>) => change((list) => list.map((m) => (m.id === id ? { ...m, ...more } : m)));

interface AssistantChatProps {
  provider?: AssistantProvider;
  /** The panel version: tighter spacing, focus goes straight to the question. */
  compact?: boolean;
  /** Shown before the first message, e.g. "2 seasonal jobs are worth doing now". */
  nudge?: { text: string; href: string; label: string };
  /** Called when an answer's link moves away (the panel closes itself). */
  onNavigate?: () => void;
  /** Asked once on arrival, e.g. from "Ask about a problem with it" on a system. */
  initialQuestion?: string;
}

export function AssistantChat({ provider = LocalGuideProvider, compact = false, nudge, onNavigate, initialQuestion }: AssistantChatProps) {
  const data = useData();
  const now = useNow();
  const navigate = useNavigate();
  const signedIn = useCloud()?.phase === 'signed-in';
  const messages = useSyncExternalStore(watch, () => conversation);
  const [draft, setDraft] = useState('');
  const [turnedOn, setTurnedOn] = useState(aiTurnedOn);
  const ai = turnedOn && signedIn;
  const turnOn = () => {
    if (turnAi(true)) setTurnedOn(true);
  };
  const lastQuestion = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  /** Until they scroll, the question stays at the top while its answer is written under it. */
  const following = useRef(true);

  const last = messages.at(-1);
  const busy = Boolean(last?.writing);
  // Not on every chip tap inside an answer: only for a new question, as its reply grows, and once it's there.
  useEffect(() => {
    if (messages.length && following.current) lastQuestion.current?.scrollIntoView({ block: 'start' });
  }, [messages.length, last?.text, busy]);
  // The box grows with what's typed, up to its limit in the stylesheet.
  useLayoutEffect(() => {
    if (!input.current) return;
    input.current.style.height = 'auto';
    input.current.style.height = `${input.current.scrollHeight}px`;
  }, [draft]);
  const asked = useRef(false);
  useEffect(() => {
    if (initialQuestion && !asked.current) {
      asked.current = true;
      void ask(initialQuestion);
    }
    // Only on arrival.
  }, [initialQuestion]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || conversation.at(-1)?.writing) return;
    setDraft('');
    following.current = true;
    // On a touch screen, focus would keep the keyboard over the answer.
    if (window.matchMedia?.('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
    else input.current?.blur();

    const id = uid();
    // Asked right after turning AI on, too, before the screen has caught up.
    const useAi = aiTurnedOn() && signedIn;
    const talking = conversation.some((m) => m.role === 'assistant' && m.text);
    change((list) => [...list, { id: uid(), role: 'user', text, local: !useAi }, { id, role: 'assistant', writing: true }]);
    const built: Answer = await provider.answer(text, data, now).catch(() => ({ text: 'Something went wrong answering that. Try asking another way.', source: provider.name }));
    const showBuiltIn = (notice?: string) => edit(id, { writing: false, text: undefined, answer: built, issue: built.issue && { picks: {}, done: {} }, notice });

    if (!useAi || staysBuiltIn(built, text, talking)) return showBuiltIn();
    if (!navigator.onLine) return showBuiltIn('You’re offline, so this is the built-in answer.');
    try {
      const reply = await askModel({ messages: turnsFor(conversation), home: homeSheet(data, now), notes: guideNotes(built) }, (soFar) => edit(id, { text: soFar }));
      edit(id, { writing: false, text: reply, answer: built.unmatched || built.own === 'chat' ? undefined : built });
    } catch (cause) {
      showBuiltIn(`${cause instanceof Error ? cause.message : 'The AI didn’t reply.'} This is the built-in answer.`);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(draft);
  }

  function sendOnEnter(event: KeyboardEvent) {
    // Enter while writing in another script picks a word, and Shift+Enter starts a new line.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void ask(draft);
  }

  const go = (href: string) => {
    onNavigate?.();
    navigate(href);
  };
  const lastQuestionId = messages.filter((m) => m.role === 'user').at(-1)?.id;

  return (
    <div className={`assistant ${compact ? 'is-compact' : ''}`}>
      <div className="chat" aria-live="polite" aria-busy={busy} onWheel={() => (following.current = false)} onTouchMove={() => (following.current = false)}>
        {messages.length === 0 && (
          <div className="assistant-welcome">
            <h2 className="assistant-hello">What’s going on?</h2>
            {nudge && (
              <p className="bubble-nudge">
                {nudge.text}{' '}
                <button type="button" className="text-button" onClick={() => go(nudge.href)}>
                  {nudge.label}
                </button>
              </p>
            )}
            {suggestionsFor(data, now, ai).map(({ title, questions }) => (
              <Section key={title} title={title}>
                <Group>
                  {questions.map((q) => (
                    <Row key={q} title={q} chevron onClick={() => void ask(q)} />
                  ))}
                </Group>
              </Section>
            ))}
            {AI_ANSWERS && !ai && <AiInvite signedIn={signedIn} onTurnOn={turnOn} onNavigate={onNavigate} />}
          </div>
        )}

        {messages.map((message, i) => {
          if (message.role === 'user') {
            return (
              <div key={message.id} ref={message.id === lastQuestionId ? lastQuestion : undefined} className="bubble is-user">
                {message.text}
              </div>
            );
          }
          const { answer, issue } = message;
          const guide = answer?.issue && issue && (
            <IssueAnswer answer={answer as Answer & { issue: NonNullable<Answer['issue']> }} state={issue} onChange={(next) => edit(message.id, { issue: next })} go={go} />
          );
          if (message.text) {
            return (
              <div key={message.id} className="bubble is-assistant">
                <Reply text={message.text} />
                {!message.writing && (
                  <>
                    {!answer?.issue ? (
                      <Actions actions={answer?.actions} go={go} onNavigate={onNavigate} />
                    ) : (
                      !issue && (
                        <div className="bubble-actions">
                          <button type="button" onClick={() => edit(message.id, { issue: { picks: {}, done: {} } })}>
                            Step-by-step guide
                          </button>
                        </div>
                      )
                    )}
                    <p className="bubble-note">Written by AI. It can be wrong.</p>
                    {guide && <div className="is-issue">{guide}</div>}
                  </>
                )}
              </div>
            );
          }
          if (message.writing) {
            return (
              <p key={message.id} className="bubble is-assistant is-thinking" role="status">
                Thinking…
              </p>
            );
          }
          return (
            <div key={message.id} className={`bubble is-assistant ${guide ? 'is-issue' : ''}`}>
              {message.notice && <p className="bubble-notice">{message.notice}</p>}
              {guide || (answer && <BuiltIn answer={answer} go={go} onNavigate={onNavigate} />)}
              <p className="bubble-note">{answer?.source}</p>
              {answer?.unmatched && AI_ANSWERS && !ai && message === last && (
                <AiInvite
                  signedIn={signedIn}
                  onNavigate={onNavigate}
                  onTurnOn={() => {
                    turnOn();
                    void ask(messages[i - 1].text!);
                  }}
                />
              )}
            </div>
          );
        })}
        {messages.length > 0 && !busy && (
          <button type="button" className="text-button chat-new" onClick={() => change(() => [])}>
            New chat
          </button>
        )}
      </div>

      <form className="composer" onSubmit={submit}>
        <label className="visually-hidden" htmlFor={compact ? 'assistant-panel-question' : 'assistant-question'}>
          Ask a question
        </label>
        <div className="composer-box">
          <textarea
            ref={input}
            id={compact ? 'assistant-panel-question' : 'assistant-question'}
            className="input"
            rows={1}
            maxLength={1000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={sendOnEnter}
            placeholder="Ask about your home or car"
            enterKeyHint="send"
            autoComplete="off"
            data-autofocus={compact ? '' : undefined}
          />
          <button type="submit" className="round-button is-send" aria-label="Send" disabled={!draft.trim() || busy}>
            <Send size={19} />
          </button>
        </div>
      </form>
      <p className="local-note">
        {AI_ANSWERS ? 'General guidance, not a diagnosis.' : 'General guidance that runs on this device, not a diagnosis.'} For gas, electrical or structural problems, call a licensed professional. In an emergency, call 911. <Link to="/legal/terms">Terms of use</Link>
      </p>
    </div>
  );
}

/** The offer to use AI: what it does and what it sends, before the button. */
function AiInvite({ signedIn, onTurnOn, onNavigate }: { signedIn: boolean; onTurnOn: () => void; onNavigate?: () => void }) {
  return (
    <div className="ai-invite">
      <h3>Talk it through with AI</h3>
      <p>
        Homie can answer in its own words and take follow-up questions. {AI_LINE} {AI_LEFT_OUT}
      </p>
      {signedIn ? (
        <button type="button" className="button is-secondary" onClick={onTurnOn}>
          Turn on AI answers
        </button>
      ) : (
        <Link className="button is-secondary" to="/settings#account" onClick={onNavigate}>
          Sign in to use AI
        </Link>
      )}
    </div>
  );
}

/** What the AI wrote, as paragraphs and lists. */
function Reply({ text }: { text: string }) {
  return replyBlocks(text).map(({ list: List, start, lines }, i) =>
    List ? (
      <List key={i} start={start}>
        {lines.map((line, n) => (
          <li key={n}>{line}</li>
        ))}
      </List>
    ) : (
      <p key={i}>{lines[0]}</p>
    ),
  );
}

/** A written reply from this device: text, maybe steps, and where to go next. */
function BuiltIn({ answer, go, onNavigate }: { answer: Answer; go: (href: string) => void; onNavigate?: () => void }) {
  return (
    <>
      {answer.title && <h3>{answer.title}</h3>}
      <p>{answer.text}</p>
      {answer.steps && (
        <ol>
          {answer.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
      {answer.safety && (
        <p className="bubble-safety">
          <b>Safety first.</b> {answer.safety}
        </p>
      )}
      <Actions actions={answer.actions} go={go} onNavigate={onNavigate} />
    </>
  );
}

/** Where to go next: a call, a page, or the job form filled in. */
function Actions({ actions, go, onNavigate }: { actions?: GuideAction[]; go: (href: string) => void; onNavigate?: () => void }) {
  if (!actions?.length) return null;
  return (
    <div className="bubble-actions">
      {actions.map((action) =>
        action.tel ? (
          <a key={action.label} href={`tel:${action.tel}`}>
            {action.label}
          </a>
        ) : action.href ? (
          <Link key={action.label} to={action.href} onClick={onNavigate}>
            {action.label}
          </Link>
        ) : action.task ? (
          <button key={action.label} type="button" onClick={() => go(taskHref(action.task!))}>
            {action.label}
          </button>
        ) : null,
      )}
    </div>
  );
}
