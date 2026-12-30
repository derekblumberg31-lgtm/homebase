import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useData, useNow, useStore } from '../../data/DataProvider';
import { toDateInput } from '../../lib/dates';
import { useCloseLink } from '../../lib/useCloseLink';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { compareUrgency, countdownParts, withInfo } from '../tasks/taskMath';
import { CarForm } from './CarForm';
import { aboutMiles } from './miles';
import { isCar } from './upkeep';

/** Cars: each with its likely mileage and the next thing it needs. */
export function CarsPage() {
  const data = useData();
  const store = useStore();
  const navigate = useNavigate();
  const now = useNow();
  const linked = useSearchParams()[0].get('new') === '1';
  const closeLink = useCloseLink();
  const [adding, setAdding] = useState(linked);
  const cars = data.items.filter(isCar).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Page
      title="Cars"
      back={{ to: '/property', label: 'Property' }}
      actions={cars.length > 0 ? <button type="button" className="button is-quiet" onClick={() => setAdding(true)}>Add</button> : undefined}
    >
      {cars.length === 0 ? (
        <div className="section">
          <EmptyState
            title="No cars yet"
            body="Add one with its mileage. Homebase works out when the oil, tires and brake fluid are due from how much you drive, and points out what most people forget."
            action={{ label: 'Add a car', onClick: () => setAdding(true) }}
          />
        </div>
      ) : (
        <Section>
          <Group>
            {cars.map((item) => {
              const [next] = withInfo(data.tasks.filter((t) => t.itemId === item.id && t.status === 'open'), now).sort(compareUrgency);
              const miles = aboutMiles(item.car, toDateInput(new Date(now)));
              return (
                <Row
                  key={item.id}
                  title={item.name}
                  sub={[`A${miles.slice(1)}`, next && `${next.task.name}: ${countdownParts(next.info).label.toLowerCase()}`].filter(Boolean).join(' · ')}
                  wrap
                  to={`/property/items/${item.id}`}
                />
              );
            })}
          </Group>
        </Section>
      )}

      {adding && (
        <CarForm
          onClose={() => {
            setAdding(false);
            if (linked) closeLink();
          }}
          onSave={async (car) => {
            await store.put('items', car);
            await store.log('item-added', `Added ${car.name}`, `/property/items/${car.id}`).catch(() => {});
            // Straight on to choosing its jobs, which is what the car was added for.
            navigate(`/property/items/${car.id}?upkeep=1`, { replace: linked });
          }}
        />
      )}
    </Page>
  );
}
