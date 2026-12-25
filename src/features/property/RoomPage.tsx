import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useData, useNow, useStore } from '../../data/DataProvider';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { Confirm, useToast } from '../../ui/overlays';
import { TaskRow } from '../tasks/components';
import { compareUrgency, withInfo } from '../tasks/taskMath';
import { useTaskActions } from '../tasks/useTaskActions';
import { RoomSheet } from './RoomsPage';

export function RoomPage() {
  const { roomId } = useParams();
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow();
  const { complete } = useTaskActions();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const room = data.rooms.find((r) => r.id === roomId);
  const back = { to: '/property/rooms', label: 'Rooms' };

  if (!room) {
    return (
      <Page title="Room" back={back}>
        <div className="section">
          <EmptyState primary title="This room isn’t here" body="It may have been removed." action={{ label: 'Back to Rooms', to: '/property/rooms' }} />
        </div>
      </Page>
    );
  }

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const items = data.items.filter((i) => i.roomId === room.id).sort(byName);
  const tasks = withInfo(data.tasks.filter((t) => t.roomId === room.id && t.status === 'open'), now).sort(compareUrgency);
  const systems = data.systems.filter((s) => s.roomId === room.id).sort(byName);
  const empty = items.length === 0 && systems.length === 0;
  const addTask = `/tasks?new=1&roomId=${room.id}`;
  const addItem = `/property/inventory?new=1&roomId=${room.id}`;

  return (
    <Page title={room.name} subtitle={room.floor === room.name ? undefined : room.floor} back={back} actions={<button type="button" className="button is-quiet" onClick={() => setEditing(true)}>Edit</button>}>
      {room.notes && (
        <Section>
          <div className="group note-card">{room.notes}</div>
        </Section>
      )}

      <Section title="Tasks here" aside={tasks.length > 0 ? <Link to={addTask}>Add task</Link> : undefined}>
        <Group>
          {tasks.map(({ task, info }) => (
            <TaskRow key={task.id} task={task} info={info} now={now} onDone={() => complete(task)} />
          ))}
          {tasks.length === 0 && <Row title="Add a task" sub="Nothing is due in this room" to={addTask} />}
        </Group>
      </Section>

      <Section title="In this room" aside={empty ? undefined : <Link to={addItem}>Add item</Link>}>
        <Group>
          {systems.map((s) => (
            <Row key={s.id} title={s.name} sub={[s.brand, s.model].filter(Boolean).join(' ') || undefined} to={`/property/systems/${s.id}`} />
          ))}
          {items.map((item) => (
            <Row key={item.id} title={item.name} sub={[item.brand, item.model].filter(Boolean).join(' ') || undefined} to={item.kind === 'key' ? `/property/keys/${item.id}` : `/property/items/${item.id}`} />
          ))}
          {empty && <Row title="Add an item" sub="Nothing is listed in this room" to={addItem} />}
        </Group>
      </Section>

      <div className="button-stack">
        <button type="button" className="button is-danger-quiet" onClick={() => setDeleting(true)}>
          Remove room
        </button>
      </div>

      {editing && (
        <RoomSheet
          room={room}
          onClose={() => setEditing(false)}
          onSave={async (next) => {
            await store.put('rooms', next);
            for (const task of data.tasks.filter((t) => t.roomId === room.id)) await store.put('tasks', { ...task, location: next.name });
            setEditing(false);
            toast('Saved');
          }}
        />
      )}
      {deleting && (
        <Confirm
          title={`Remove ${room.name}?`}
          message="Its tasks, items and systems stay. They just won’t be in a room."
          confirmLabel="Remove"
          destructive
          onCancel={() => setDeleting(false)}
          onConfirm={async () => {
            for (const task of data.tasks.filter((t) => t.roomId === room.id)) await store.put('tasks', { ...task, roomId: undefined });
            for (const item of items) await store.put('items', { ...item, roomId: undefined });
            for (const system of systems) await store.put('systems', { ...system, roomId: undefined });
            await store.remove('rooms', room.id);
            navigate('/property/rooms', { replace: true });
            toast(`${room.name} removed`);
          }}
        />
      )}
    </Page>
  );
}
