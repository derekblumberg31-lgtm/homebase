import { Fragment, useState } from 'react';
import { useData, useNow } from '../../data/DataProvider';
import { formatCurrency, formatDate } from '../../lib/dates';
import { plural } from '../../lib/plural';
import { Switch } from '../../ui/controls';
import { EmptyState, Page, Section } from '../../ui/layout';
import { belongingsFor } from './belongings';
import { longDate } from './report';

const NOT_RECORDED = 'Not recorded';

/** Home Inventory as a document for an insurance claim: by room, with serials, values and photos. */
export function BelongingsPage() {
  const data = useData();
  const now = useNow();
  const [photos, setPhotos] = useState(true);
  const { rooms, count, total, unvalued } = belongingsFor(data);

  if (!count) {
    return (
      <Page title="Insurance inventory" back={{ to: '/property', label: 'Property' }}>
        <div className="section">
          <EmptyState primary title="Nothing to list yet" body="Add your appliances, electronics and furniture to Home Inventory, and they’ll be listed here by room." action={{ label: 'Add an item', to: '/property/inventory?new=1' }} />
        </div>
      </Page>
    );
  }

  return (
    <Page wide title="Insurance inventory" subtitle="Print it, or save it as a PDF, and keep a copy somewhere other than home." back={{ to: '/property', label: 'Property' }}>
      <div className="report-controls">
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" onClick={() => window.print()}>
            Print or save as PDF
          </button>
        </div>
        <Section>
          <div className="group">
            <div className="row">
              <span className="row-main">
                <span className="row-title">Include photos</span>
              </span>
              <Switch checked={photos} onChange={setPhotos} label="Include photos" />
            </div>
          </div>
        </Section>
      </div>

      <article className="report">
        <h2 className="report-name">{data.property?.nickname || 'Our home'}</h2>
        {data.property?.address && <p>{data.property.address}</p>}
        <p>
          {plural(count, 'item')}, {formatCurrency(Math.round(total))} recorded value.{unvalued > 0 && ` ${unvalued} ${unvalued === 1 ? 'has' : 'have'} no value recorded.`}
        </p>
        <p>Insurance inventory, prepared {longDate(now)} with Homebase.</p>

        {rooms.map((group) => (
          <section key={group.room}>
            <h2>{group.room}</h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Brand and model</th>
                  <th scope="col">Serial number</th>
                  <th scope="col">Bought</th>
                  <th scope="col" className="is-amount">
                    Value
                  </th>
                </tr>
              </thead>
              <tbody>
                {group.items.map((item) => (
                  <Fragment key={item.id}>
                    <tr>
                      <th scope="row">{item.name}</th>
                      <td data-label="Brand and model">{[item.brand, item.model].filter(Boolean).join(' ') || NOT_RECORDED}</td>
                      <td data-label="Serial number">{item.serial || NOT_RECORDED}</td>
                      <td data-label="Bought">{item.purchaseDate ? formatDate(item.purchaseDate) : NOT_RECORDED}</td>
                      <td data-label="Value" className="is-amount">
                        {item.value == null ? NOT_RECORDED : formatCurrency(item.value)}
                      </td>
                    </tr>
                    {photos && item.photos.length > 0 && (
                      <tr className="report-photo-row">
                        <td colSpan={5}>
                          <div className="report-photos">
                            {item.photos.map((src, i) => (
                              <img key={i} src={src} alt={`${item.name}, photo ${i + 1}`} />
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {group.items.length > 1 && group.total > 0 && (
                  <tr className="report-total">
                    <th scope="row" colSpan={4}>
                      Room total
                    </th>
                    <td className="is-amount">{formatCurrency(Math.round(group.total))}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        ))}

        <p className="report-foot">Values were entered by the homeowner and aren’t an appraisal. Keys, home systems and notes are left out.</p>
      </article>
    </Page>
  );
}
