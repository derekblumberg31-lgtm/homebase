import { useState } from 'react';
import { Switch } from '../ui/controls';
import { Group, Row, Section } from '../ui/layout';
import { AI_ANSWERS, aiTurnedOn, turnAi } from './aiAnswers';
import { useCloud } from './cloudContext';

/** The switch for AI answers. Nothing shows unless the build offers them. */
export function AiAnswersSection() {
  const cloud = useCloud();
  const [on, setOn] = useState(aiTurnedOn);
  if (!AI_ANSWERS || !cloud) return null;
  return (
    <Section title="AI answers" id="ai" foot="Off by default. Only the question you type is sent, never your home’s details, and it isn’t saved. AI replies can be wrong. Emergencies are always answered by the built-in guides.">
      <Group>
        {cloud.phase === 'signed-in' ? (
          <div className="row">
            <span className="row-main">
              <span className="row-title is-wrap">Use AI when the guides have no answer</span>
              <span className="row-sub is-wrap">An open-source model on our server. Replies can take a minute.</span>
            </span>
            <Switch
              checked={on}
              onChange={(next) => {
                if (turnAi(next)) setOn(next);
              }}
              label="Use AI when the guides have no answer"
            />
          </div>
        ) : (
          <Row title="Sign in to use AI answers" to="/settings#account" chevron />
        )}
      </Group>
    </Section>
  );
}
