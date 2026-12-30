import { useState } from 'react';
import { Switch } from '../ui/controls';
import { Group, Row, Section } from '../ui/layout';
import { AI_ANSWERS, AI_LEFT_OUT, AI_LINE, aiTurnedOn, turnAi } from './aiAnswers';
import { useCloud } from './cloudContext';

/** The switch for AI answers. Nothing shows unless the build offers them. */
export function AiAnswersSection() {
  const cloud = useCloud();
  const [on, setOn] = useState(aiTurnedOn);
  if (!AI_ANSWERS || !cloud) return null;
  return (
    <Section title="AI answers" id="ai" foot={`${AI_LINE} ${AI_LEFT_OUT} Replies can be wrong. In an emergency, call 911.`}>
      <Group>
        {cloud.phase === 'signed-in' ? (
          <div className="row">
            <span className="row-main">
              <span className="row-title is-wrap">Let Homie answer with AI</span>
            </span>
            <Switch
              checked={on}
              onChange={(next) => {
                if (turnAi(next)) setOn(next);
              }}
              label="Let Homie answer with AI"
            />
          </div>
        ) : (
          <Row title="Sign in to use AI answers" to="/settings#account" chevron />
        )}
      </Group>
    </Section>
  );
}
