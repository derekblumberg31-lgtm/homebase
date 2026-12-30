import { useSearchParams } from 'react-router-dom';
import { Page } from '../../ui/layout';
import { AssistantChat } from './AssistantChat';
import type { AssistantProvider } from './provider';

/** Homie: help with simple fixes for the home and the car, and finding what this home has saved. Works offline; AI is optional. */
export function AssistantPage({ provider }: { provider?: AssistantProvider }) {
  const [params] = useSearchParams();
  return (
    <Page title="Homie" subtitle="Ask about your home or your car." profile>
      <AssistantChat provider={provider} initialQuestion={params.get('q') ?? undefined} />
    </Page>
  );
}
