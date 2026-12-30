import { useMemo } from 'react';
import { useData, useNow } from '../../data/DataProvider';
import { Group, Page, Row, Section } from '../../ui/layout';
import { findBuyRecord, parseBuyList } from '../buy/buyList';
import { seasonalTipsFor, timelineFor } from '../home/insights';
import { healthDoneText, starterCheckFor } from '../home/starter';
import { shutoffProgress } from '../safety/safety';
import { isBelonging, PROPERTY_TYPE_LABEL } from './labels';

/** Property: the home itself, then one row for each thing kept about it: its name, and a fact on the right when there is one. */
export function PropertyPage() {
  const data = useData();
  const now = useNow();
  const property = data.property;
  const belongings = data.items.filter(isBelonging);
  const cars = data.items.filter((item) => item.kind === 'vehicle');
  const keys = data.items.filter((item) => item.kind === 'key');
  const year = property?.yearBuilt;
  const shutoffs = shutoffProgress(data);
  const buyCount = parseBuyList(findBuyRecord(data.records)?.notes).length;
  const comingUp = useMemo(() => timelineFor(data, now).reduce((sum, month) => sum + month.entries.length, 0), [data, now]);
  const toPlan = useMemo(() => seasonalTipsFor(data, now).tips.filter((tip) => !tip.status).length, [data, now]);
  const facts = [property?.type ? PROPERTY_TYPE_LABEL[property.type] : null, year ? `Built ${year}` : null, property?.ownership === 'rent' ? 'Rented' : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Page title="Property" subtitle={property?.address} search>
      <Section>
        <Group>
          <Row title={property?.nickname ?? 'My home'} sub={facts || 'Add the type, year built and size'} to="/property/details" />
        </Group>
      </Section>

      <Section title="What’s in it">
        <Group>
          <Row title="Home Systems" value={data.systems.length || undefined} to="/property/systems" />
          <Row title="Home Inventory" value={belongings.length || undefined} to="/property/inventory" />
          <Row title="Cars" value={cars.length || undefined} to="/property/cars" />
          <Row title="Keys and Locks" value={keys.length || undefined} to="/property/keys" />
          <Row title="Rooms" value={data.rooms.length || undefined} to="/property/rooms" />
        </Group>
      </Section>

      <Section title="Looking after it">
        <Group>
          <Row title="Coming up" value={comingUp || undefined} to="/property/coming-up" />
          <Row title="This season" value={toPlan ? `${toPlan} to plan` : undefined} to="/property/season" />
          <Row title="Home Health Check" value={healthDoneText(starterCheckFor(data))} to="/property/health" />
          <Row title="Activity" to="/property/activity" />
        </Group>
      </Section>

      <Section title="Quick reference">
        <Group>
          <Row title="Shutoffs and who to call" value={shutoffs.saved < shutoffs.total ? `${shutoffs.saved} of ${shutoffs.total} saved` : undefined} to="/property/safety" />
          <Row title="What to buy" value={buyCount || undefined} to="/property/buy" />
          <Row title="Replacement planner" to="/property/replacements" />
        </Group>
      </Section>

      <Section title="To print or share">
        <Group>
          <Row title="Home report" to="/property/report" />
          <Row title="Insurance inventory" to="/property/belongings" />
          <Row title="House-sitter sheet" to="/property/sitter" />
        </Group>
      </Section>
    </Page>
  );
}
