import { useState } from 'react';
import { useData, useStore } from '../../data/DataProvider';
import { uid } from '../../data/ids';
import type { Room } from '../../data/types';
import { plural } from '../../lib/plural';
import { FormGroup, TextField } from '../../ui/controls';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { Sheet, SheetCancel, useToast } from '../../ui/overlays';
import { SaveFailed, useSave } from '../../ui/save';

/** Rooms: every room, with how much is in it and how much is due there. */
export function RoomsPage() {
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const [adding, setAdding] = useState(false);

  return (
    <Page
      title="Rooms"
      back={{ to: '/property', label: 'Property' }}
      actions={data.rooms.length > 0 ? <button type="button" className="button is-quiet" onClick={() => setAdding(true)}>Add a room</button> : undefined}
    >
      <Section>
        {data.rooms.length === 0 ? (
          <EmptyState
            title="No rooms yet"
            body="Rooms let you see everything in one place: what’s in the kitchen, what’s due in the basement."
            action={{ label: 'Add a room', onClick: () => setAdding(true) }}
          />
        ) : (
          <Group>
            {[...data.rooms]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((room) => {
                // Systems count too: the room's own page lists them with everything else in it.
                const items = [...data.systems, ...data.items].filter((i) => i.roomId === room.id).length;
                const tasks = data.tasks.filter((t) => t.roomId === room.id && t.status === 'open').length;
                const sub = [items ? plural(items, 'item') : null, tasks ? plural(tasks, 'task') : null].filter(Boolean).join(' · ');
                return <Row key={room.id} title={room.name} sub={sub || (room.floor === room.name ? undefined : room.floor)} to={`/property/rooms/${room.id}`} />;
              })}
          </Group>
        )}
      </Section>

      {adding && (
        <RoomSheet
          onClose={() => setAdding(false)}
          onSave={async (room) => {
            await store.put('rooms', room);
            setAdding(false);
            toast(`${room.name} added`);
          }}
        />
      )}
    </Page>
  );
}

const ROOM_IDEAS = ['Kitchen', 'Living room', 'Bedroom', 'Bathroom', 'Laundry', 'Garage', 'Basement', 'Attic', 'Yard', 'Office'];

export function RoomSheet({ room, onClose, onSave }: { room?: Room; onClose: () => void; onSave: (room: Room) => void | Promise<void> }) {
  const { rooms } = useData();
  const saver = useSave();
  const [name, setName] = useState(room?.name ?? '');
  const [floor, setFloor] = useState(room?.floor ?? '');
  const [notes, setNotes] = useState(room?.notes ?? '');
  const [error, setError] = useState('');
  const ideas = ROOM_IDEAS.filter((idea) => !rooms.some((r) => r.name.toLowerCase() === idea.toLowerCase()));

  function save() {
    if (!name.trim()) return setError('Give the room a name.');
    const next: Room = { id: room?.id ?? uid(), name: name.trim(), floor: floor.trim() || undefined, notes: notes.trim() || undefined, createdAt: room?.createdAt ?? new Date().toISOString() };
    void saver.run(() => Promise.resolve(onSave(next)));
  }

  return (
    <Sheet
      title={room ? 'Edit room' : 'Add a room'}
      onClose={onClose}
      leading={<SheetCancel />}
      trailing={<button type="button" className="sheet-action is-strong" onClick={save} aria-disabled={saver.saving || undefined} aria-busy={saver.saving || undefined}>Save</button>}
    >
      <SaveFailed show={saver.failed} />
      <FormGroup>
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
        <TextField label="Floor" optional value={floor} onChange={(e) => setFloor(e.target.value)} placeholder="Upstairs" />
        <TextField label="Notes" optional value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Paint color, flooring" />
      </FormGroup>
      {!room && ideas.length > 0 && (
        <div className="chips" role="group" aria-label="Common rooms">
          {ideas.map((idea) => (
            <button key={idea} type="button" className="chip" aria-pressed={name === idea} onClick={() => setName(idea)}>
              {idea}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
