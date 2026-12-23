import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useData, useNow } from '../../data/DataProvider';
import { AI_ANSWERS, aiTurnedOn, askModel } from '../../cloud/aiAnswers';
import { useCloud } from '../../cloud/cloudContext';
import { uid } from '../../data/ids';
import { Send } from '../../ui/Icons';
import { Row } from '../../ui/layout';
import { LOOKUP_QUESTIONS, SUGGESTED_QUESTIONS } from './guides';
import { LocalGuideProvider, type Answer, type AssistantProvider } from './provider';
import { IssueAnswer, type IssueState } from './IssueAnswer';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text?: string;
  answer?: Answer;
  issue?: IssueState;
}

// One conversation while Homebase is open, shared by the Assistant page and the Ask Homebase panel.
// Nothing here is stored or sent anywhere.
let conversation: Message[] = [];

interface AssistantChatProps {
  provider?: AssistantProvider;
  /** The panel version: tighter spacing, fewer suggestions, focus goes straight to the question. */
  compact?: boolean;
  /** Shown before the first message, e.g. "1 job is overdue". */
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
  const [messages, setMessages] = useState<Message[]>(conversation);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [asking, setAsking] = useState(false);
  const cloud = useCloud();
  const lastQuestion = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const count = messages.length;
  useEffect(() => {
    conversation = messages;
  }, [messages]);
  // Put the question at the top so its answer reads from the first step (not on every chip tap inside it).
  useEffect(() => {
    if (count) lastQuestion.current?.scrollIntoView({ block: 'start' });
  }, [count]);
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
    if (!text || thinking) return;
    setDraft('');
    setMessages((m) => [...m, { id: uid(), role: 'user', text }]);
    setThinking(true);
    try {
      let answer = await provider.answer(text, data, now);
      if (answer.unmatched && AI_ANSWERS) {
        if (aiTurnedOn() && cloud?.phase === 'signed-in') {
          setAsking(true);
          answer = await askModel(text).then(
            (reply) => ({ text: reply, source: 'Written by an AI model · can be wrong, not a diagnosis' }),
            (cause: unknown) => ({ ...answer, text: `${cause instanceof Error ? cause.message : 'The AI model didn’t reply.'} ${answer.text}` }),
          );
        } else {
          answer = { ...answer, actions: [{ label: 'Turn on AI answers', href: '/settings#ai' }] };
        }
      }
      setMessages((m) => [...m, { id: uid(), role: 'assistant', answer, issue: answer.issue ? { picks: {}, done: {} } : undefined }]);
    } catch {
      setMessages((m) => [...m, { id: uid(), role: 'assistant', answer: { text: 'Something went wrong answering that. Try asking another way.', source: provider.name } }]);
    } finally {
      setThinking(false);
      setAsking(false);
      // On a touch screen, focus would open the keyboard over the answer.
      if (window.matchMedia?.('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
      else input.current?.blur();
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(draft);
  }

  const go = (href: string) => {
    onNavigate?.();
    navigate(href);
  };
  const lastQuestionId = messages.filter((m) => m.role === 'user').at(-1)?.id;
  const suggestions = SUGGESTED_QUESTIONS.slice(0, 4);

  return (
    <div className={`assistant ${compact ? 'is-compact' : ''}`}>
      <div className="chat" aria-live="polite">
        {messages.length === 0 && (
          <div className="assistant-welcome">
            <h2 className="assistant-hello">What’s going on?</h2>
            <p>Pick the closest one, or describe it below.</p>
            {nudge && (
              <p className="bubble-nudge">
                {nudge.text}{' '}
                <button type="button" className="text-button" onClick={() => go(nudge.href)}>
                  {nudge.label}
                </button>
              </p>
            )}
            <div className="group suggestions">
              {suggestions.map((q) => (
                <Row key={q} title={q} chevron onClick={() => void ask(q)} />
              ))}
            </div>
            {!compact && (
              <div className="chips lookup-chips" role="group" aria-label="More to ask">
                {LOOKUP_QUESTIONS.map((q) => (
                  <button key={q} type="button" className="chip" onClick={() => void ask(q)}>
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((message) =>
          message.role === 'user' ? (
            <div key={message.id} ref={message.id === lastQuestionId ? lastQuestion : undefined} className="bubble is-user">
              {message.text}
            </div>
          ) : message.answer?.issue && message.issue ? (
            <div key={message.id} className="bubble is-assistant is-issue">
              <IssueAnswer
                answer={message.answer as Answer & { issue: NonNullable<Answer['issue']> }}
                state={message.issue}
                onChange={(issue) => setMessages((list) => list.map((m) => (m.id === message.id ? { ...m, issue } : m)))}
                go={go}
              />
              <p className="bubble-note">{message.answer.source}</p>
            </div>
          ) : (
            <div key={message.id} className="bubble is-assistant">
              {message.answer?.title && <h3>{message.answer.title}</h3>}
              <p>{message.answer?.text}</p>
              {message.answer?.steps && (
                <ol>
                  {message.answer.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              )}
              {message.answer?.safety && (
                <p className="bubble-safety">
                  <b>Safety first.</b> {message.answer.safety}
                </p>
              )}
              {message.answer?.actions && (
                <div className="bubble-actions">
                  {message.answer.actions.map((action) =>
                    action.tel ? (
                      <a key={action.label} href={`tel:${action.tel}`}>
                        {action.label}
                      </a>
                    ) : action.href ? (
                      <Link key={action.label} to={action.href} onClick={onNavigate}>
                        {action.label}
                      </Link>
                    ) : action.task ? (
                      <button key={action.label} type="button" onClick={() => go(`/tasks?new=1&kind=${action.task!.kind}&name=${encodeURIComponent(action.task!.name)}`)}>
                        {action.label}
                      </button>
                    ) : null,
                  )}
                </div>
              )}
              <p className="bubble-note">{message.answer?.source}</p>
            </div>
          ),
        )}
        {thinking && (
          <div className="bubble is-assistant" role="status">
            <span className="muted">{asking ? 'Asking the AI model. This can take up to a minute.' : 'Looking that up…'}</span>
          </div>
        )}
      </div>

      <form className="composer" onSubmit={submit}>
        <label className="visually-hidden" htmlFor={compact ? 'assistant-panel-question' : 'assistant-question'}>
          Ask a question
        </label>
        <input
          ref={input}
          id={compact ? 'assistant-panel-question' : 'assistant-question'}
          className="input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about a fix or a plan"
          autoComplete="off"
          data-autofocus={compact ? '' : undefined}
        />
        <button type="submit" className="round-button is-send" aria-label="Send" disabled={!draft.trim() || thinking}>
          <Send size={19} />
        </button>
      </form>
      <p className="local-note">{AI_ANSWERS ? 'General guidance, not a diagnosis.' : 'General guidance that runs on this device, not a diagnosis.'} For gas, electrical or structural problems, call a licensed professional. In an emergency, call 911. <Link to="/legal/terms">Terms of use</Link></p>
    </div>
  );
}
