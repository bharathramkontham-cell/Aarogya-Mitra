import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import type { ReminderEvent } from '../lib/types';
import { StateMessage } from './ui';

export function ReminderHealthBanner() {
  const { backend, session } = useAuth();
  const [events, setEvents] = useState<ReminderEvent[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    backend.listReminderEvents(session.user.id)
      .then((items) => {
        if (active) setEvents(items);
      })
      .catch((reason: unknown) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, [backend, session]);

  if (error) {
    return <StateMessage kind="error" title="Reminder status could not be loaded">{error}</StateMessage>;
  }

  const failed = events.filter((event) => event.status === 'failed').length;
  const waitingForAcknowledgement = events.filter((event) => event.status === 'sent').length;
  if (failed === 0 && waitingForAcknowledgement === 0) return null;

  return (
    <aside className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-live="polite">
      <p className="font-semibold text-amber-900">Reminder status</p>
      {failed > 0 && (
        <p className="mt-1 text-sm text-amber-800">
          {failed} reminder{failed === 1 ? '' : 's'} could not be delivered. Check your reminder settings.
        </p>
      )}
      {waitingForAcknowledgement > 0 && (
        <p className="mt-1 text-sm text-slate-700">
          {waitingForAcknowledgement} reminder{waitingForAcknowledgement === 1 ? '' : 's'} waiting for you to acknowledge.
        </p>
      )}
      <Link to="/app/reminders" className="mt-2 inline-flex min-h-[44px] items-center text-sm font-semibold text-primary-800 underline underline-offset-4">
        Review reminder status
      </Link>
    </aside>
  );
}
