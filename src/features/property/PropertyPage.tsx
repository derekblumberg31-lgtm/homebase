import { useMemo } from 'react';
import { useData, useNow } from '../../data/DataProvider';
import { plural } from '../../lib/plural';
import { Group, Page, Row, Section } from '../../ui/layout';
import { findBuyRecord, parseBuyList } from '../buy/buyList';
import { seasonalTipsFor, timelineFor } from '../home/insights';
import { healthRowText, starterCheckFor } from '../home/starter';
import { shutoffProgress } from '../safety/safety';
import { isBelonging, PROPERTY_TYPE_LABEL } from './labels';

/** Property: the home itself, then one row for each thing kept about it. The lists are one tap away. */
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
          <Row title="Home Systems" sub="Heating, cooling, water heater, roof" value={data.systems.length || undefined} to="/property/systems" />
          <Row title="Home Inventory" sub="Appliances, electronics, furniture, tools" value={belongings.length || undefined} to="/property/inventory" />
          <Row title="Cars" sub="Mileage, upkeep, and what people forget" value={cars.length || undefined} to="/property/cars" />
          <Row title="Keys and Locks" sub="Scan a key to find out which one it is" value={keys.length || undefined} to="/property/keys" />
          <Row title="Rooms" sub="What’s in each one, and what’s due there" value={data.rooms.length || undefined} to="/property/rooms" />
        </Group>
      </Section>

      <Section title="Looking after it">
        <Group>
          <Row title="Coming up" sub="Jobs and warranty dates, three months ahead" value={comingUp || undefined} to="/property/coming-up" />
          <Row title="This season" sub={toPlan ? `${plural(toPlan, 'job')} to plan` : 'All planned or done'} to="/property/season" />
          <Row title="Home Health Check" sub={healthRowText(starterCheckFor(data))} to="/property/health" />
          <Row title="Activity" sub={data.activity.length ? 'What’s been done and added' : 'Fills in as you mark jobs done'} to="/property/activity" />
        </Group>
      </Section>

      <Section title="Quick reference">
        <Group>
          <Row
            title="Shutoffs and who to call"
            sub="Water, gas, power, plumber"
            value={shutoffs.saved < shutoffs.total ? `${shutoffs.saved} of ${shutoffs.total} saved` : undefined}
            to="/property/safety"
          />
          <Row title="What to buy" sub="Filter sizes, bulbs, paint, batteries" value={buyCount || undefined} to="/property/buy" />
          <Row title="Replacement planner" sub="What wears out next, and what to put aside" to="/property/replacements" />
        </Group>
      </Section>

      <Section title="To print or share">
        <Group>
          <Row title="Home report" sub="Systems, ages, warranties and service history" to="/property/report" />
          <Row title="Insurance inventory" sub="Belongings by room, with serials, values and photos" to="/property/belongings" />
          <Row title="House-sitter sheet" sub="Shutoffs, who to call and your instructions" to="/property/sitter" />
        </Group>
      </Section>
    </Page>
  );
}
