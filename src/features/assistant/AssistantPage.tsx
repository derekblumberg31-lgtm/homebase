import { useSearchParams } from 'react-router-dom';
import { Page } from '../../ui/layout';
import { AssistantChat } from './AssistantChat';
import type { AssistantProvider } from './provider';

/** Homie: help with simple home fixes, and finding what this home has saved. Works offline. */
export function AssistantPage({ provider }: { provider?: AssistantProvider }) {
  const [params] = useSearchParams();
  return (
    <Page title="Homie" subtitle="Help with simple fixes, and finding what you’ve saved." profile>
      <AssistantChat provider={provider} initialQuestion={params.get('q') ?? undefined} />
    </Page>
  );
}
