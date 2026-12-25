import { useState } from 'react';
import { useData, useNow, useStore } from '../../data/DataProvider';
import type { HomeSystem } from '../../data/types';
import { formatCurrency, MONEY_ERROR, parseCurrency } from '../../lib/dates';
import { FormGroup, TextField } from '../../ui/controls';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { Sheet, SheetCancel, useToast } from '../../ui/overlays';
import { SaveFailed, useSave } from '../../ui/save';
import { SYSTEM_LIFESPAN } from './labels';
import { replacementPlan, type Replacement } from './replacements';

function when({ system, dueYear, yearsLeft }: Replacement): string {
  if (dueYear === undefined || yearsLeft === undefined) return SYSTEM_LIFESPAN[system.kind] ? 'Add the install year to see when' : 'No usual life to go by';
  return yearsLeft > 0 ? `Likely due around ${dueYear}` : `Past its usual life of ${SYSTEM_LIFESPAN[system.kind]} years`;
}

/** The big replacements ahead, and what to put aside for them. Prices only ever come from the homeowner. */
export function ReplacementsPage() {
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const { rows, monthly, dueNow } = replacementPlan(data, useNow());
  const [pricing, setPricing] = useState<HomeSystem | null>(null);

  return (
    <Page title="Replacement planner" subtitle="The big things that wear out, and what to put aside." back={{ to: '/property', label: 'Property' }}>
      {rows.length === 0 ? (
        <div className="section">
          <EmptyState primary title="No systems yet" body="Add your roof, heating and water heater with the year each was installed to see what’s likely to come up." action={{ label: 'Open Home Systems', to: '/property/systems' }} />
        </div>
      ) : (
        <>
          {(monthly > 0 || dueNow > 0) && (
            <Section title="To put aside">
              <Group>
                {monthly > 0 && <Row title="Each month" sub="Covers each one by its year" value={formatCurrency(monthly)} />}
                {dueNow > 0 && <Row title="Ready now" sub="Already past the usual life" value={formatCurrency(dueNow)} />}
              </Group>
            </Section>
          )}
          <Section title="What’s ahead" foot="Based on how long these usually last, not on the condition of yours. Costs are the ones you enter.">
            <Group>
              {rows.map((row) => {
                const needsYear = row.dueYear === undefined;
                return (
                  <Row
                    key={row.system.id}
                    title={row.system.name}
                    sub={when(row)}
                    value={needsYear ? undefined : row.system.replaceCost ? formatCurrency(row.system.replaceCost) : 'Add cost'}
                    to={needsYear ? `/property/systems/${row.system.id}` : undefined}
                    onClick={needsYear ? undefined : () => setPricing(row.system)}
                    chevron
                    wrap
                  />
                );
              })}
            </Group>
          </Section>
        </>
      )}

      {pricing && (
        <CostSheet
          system={pricing}
          onClose={() => setPricing(null)}
          onSave={async (replaceCost) => {
            await store.put('systems', { ...pricing, replaceCost, updatedAt: new Date().toISOString() });
            setPricing(null);
            toast('Saved');
          }}
        />
      )}
    </Page>
  );
}

function CostSheet({ system, onClose, onSave }: { system: HomeSystem; onClose: () => void; onSave: (cost: number | undefined) => Promise<void> }) {
  const saver = useSave();
  const [cost, setCost] = useState(system.replaceCost ? String(system.replaceCost) : '');
  const [error, setError] = useState('');

  function save() {
    const amount = parseCurrency(cost);
    if (amount === null) return setError(MONEY_ERROR);
    void saver.run(() => onSave(amount || undefined));
  }

  return (
    <Sheet
      title={system.name}
      onClose={onClose}
      leading={<SheetCancel />}
      trailing={
        <button type="button" className="sheet-action is-strong" onClick={save} aria-disabled={saver.saving || undefined} aria-busy={saver.saving || undefined}>
          Save
        </button>
      }
    >
      <SaveFailed show={saver.failed} />
      <FormGroup>
        <TextField label="Cost to replace" optional inputMode="decimal" prefix="$" value={cost} onChange={(e) => setCost(e.target.value)} error={error} hint="A quote, or your best guess. Leave it empty to clear it." autoFocus />
      </FormGroup>
    </Sheet>
  );
}
