import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Spinner, StateMessage } from '../components/ui';
import { ReminderHealthBanner } from '../components/ReminderHealthBanner';
import { useAuth } from '../hooks/useAuth';
import { computeRefillStatus } from '../lib/refill';
import { buildTodayDoses, formatDisplayDate, nowMinutesInTz, todayInTz } from '../lib/time';
import { uid } from '../lib/db';
import type { DoseLog, DoseRow, RefillStatus } from '../lib/types';

type DashboardRefill = RefillStatus & { medication_name: string };

export function Dashboard() {
  const { session, backend } = useAuth();
  const [rows, setRows] = useState<DoseRow[]>([]);
  const [refills, setRefills] = useState<DashboardRefill[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingDose, setSavingDose] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [today, setToday] = useState(() => todayInTz('Asia/Kolkata'));
  const [timezone, setTimezone] = useState('Asia/Kolkata');

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!session) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const profile = await backend.getProfile(session.user.id);
        const userTimezone = profile?.timezone || 'Asia/Kolkata';
        const date = todayInTz(userTimezone);
        const [medications, schedules, logs] = await Promise.all([
          backend.listMedications(session.user.id),
          backend.listSchedules(session.user.id),
          backend.listDoseLogs(session.user.id, '2000-01-01', '2999-12-31'),
        ]);
        if (!active) return;
        setTimezone(userTimezone);
        setToday(date);
        setRows(buildTodayDoses(medications, schedules, logs, date, nowMinutesInTz(userTimezone)));
        setRefills(
          medications
            .filter((medication) => medication.status === 'active')
            .map((medication) => ({
              ...computeRefillStatus(
                medication,
                schedules,
                logs.filter((log) => log.medication_id === medication.id),
                date,
              ),
              medication_name: medication.name,
            })),
        );
      } catch (reason) {
        if (active) setError(String(reason));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [backend, session]);

  const nextDose = useMemo(() => rows.find((row) => row.state === 'due') ?? null, [rows]);
  const counts = useMemo(
    () => ({
      taken: rows.filter((row) => row.state === 'taken').length,
      due: rows.filter((row) => row.state === 'due').length,
      skipped: rows.filter((row) => row.state === 'skipped').length,
      missed: rows.filter((row) => row.state === 'missed').length,
    }),
    [rows],
  );
  const completed = counts.taken + counts.skipped + counts.missed;
  const adherence = completed ? Math.round((counts.taken / completed) * 100) : null;

  async function logDose(row: DoseRow, state: 'taken' | 'skipped') {
    if (!session || row.state !== 'due') return;
    setSavingDose(true);
    setError('');
    setMessage('');
    const log: DoseLog = {
      id: row.dose?.id ?? uid(),
      user_id: session.user.id,
      schedule_id: row.schedule_id,
      medication_id: row.medication_id,
      scheduled_date: row.scheduled_date,
      scheduled_time: row.scheduled_time,
      actual_time: new Date().toISOString(),
      state,
      note: '',
    };
    try {
      await backend.upsertDoseLog(log);
      setRows((current) =>
        current.map((row) =>
          row.schedule_id === log.schedule_id &&
          row.scheduled_date === log.scheduled_date &&
          row.scheduled_time === log.scheduled_time
            ? { ...row, dose: log, state }
            : row,
        ),
      );
      setMessage(state === 'taken' ? 'Dose logged as taken.' : 'Dose logged as skipped.');
    } catch (reason) {
      setError(String(reason));
    } finally {
      setSavingDose(false);
    }
  }

  if (!session) return null;
  if (loading) {
    return <div className="flex min-h-[50vh] items-center justify-center"><Spinner label="Loading your dashboard" /></div>;
  }

  return (
    <div className="page-wrap">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <div>
          <p className="text-sm font-semibold text-teal-700">Your daily view</p>
          <h1 className="text-2xl font-bold text-slate-900">Today — {formatDisplayDate(today)}</h1>
        </div>
        {error && <StateMessage kind="error" title="Something went wrong">{error}</StateMessage>}
        {message && <StateMessage kind="success" title={message} />}
        <ReminderHealthBanner />

        <section aria-label="Adherence summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Taken today', value: counts.taken, tone: 'text-success-700' },
            { label: 'Due today', value: counts.due, tone: 'text-primary-700' },
            { label: 'Skipped', value: counts.skipped, tone: 'text-warn-700' },
            { label: 'Adherence', value: adherence === null ? '—' : `${adherence}%`, tone: 'text-teal-700' },
          ].map((item) => (
            <Card key={item.label} className="p-5">
              <p className="text-sm font-medium text-slate-500">{item.label}</p>
              <p className={`mt-1 text-3xl font-bold ${item.tone}`}>{item.value}</p>
            </Card>
          ))}
        </section>

        <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
          <Card className="p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-teal-700">Up next</p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">Your next dose</h2>
              </div>
              <Badge tone={nextDose ? 'blue' : 'green'}>{nextDose ? nextDose.scheduled_time : 'All clear'}</Badge>
            </div>
            {nextDose ? (
              <>
                <p className="mt-5 text-lg font-semibold text-slate-900">{nextDose.medication_name}</p>
                <p className="mt-1 text-sm text-slate-600">{nextDose.strength}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button disabled={savingDose} onClick={() => void logDose(nextDose, 'taken')}>Log as taken</Button>
                  <Button disabled={savingDose} variant="secondary" onClick={() => void logDose(nextDose, 'skipped')}>Log as skipped</Button>
                </div>
                <p className="mt-3 text-xs text-slate-500">A dose is recorded only when you choose an action.</p>
              </>
            ) : (
              <p className="mt-4 text-sm text-slate-600">No unlogged doses are scheduled for today.</p>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <p className="text-sm font-semibold text-primary-700">Quick links</p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">Keep things moving</h2>
            <div className="mt-4 flex flex-col gap-2">
              <Link to="/app/medications" className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-200 px-4 font-semibold text-slate-700 hover:bg-slate-50">Manage medicines</Link>
              <Link to="/app/refills" className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-200 px-4 font-semibold text-slate-700 hover:bg-slate-50">Plan a refill</Link>
              <Link to="/app/reminders" className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-200 px-4 font-semibold text-slate-700 hover:bg-slate-50">Reminder settings</Link>
            </div>
          </Card>
        </div>

        <section className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">Today’s schedule</h2>
            {rows.length ? (
              <ul className="mt-4 divide-y divide-slate-100">
                {rows.map((row) => (
                  <li key={`${row.schedule_id}-${row.scheduled_date}-${row.scheduled_time}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-semibold text-slate-800">{row.medication_name}</p>
                      <p className="text-sm text-slate-500">{row.strength} · {row.scheduled_time}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {row.state === 'due' ? (
                        <>
                          <Button size="sm" disabled={savingDose} onClick={() => void logDose(row, 'taken')}>Log as taken</Button>
                          <Button size="sm" variant="secondary" disabled={savingDose} onClick={() => void logDose(row, 'skipped')}>Log as skipped</Button>
                        </>
                      ) : (
                        <Badge tone={row.state === 'taken' ? 'green' : row.state === 'skipped' ? 'amber' : 'blue'}>{row.state}</Badge>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-5 text-center">
                <p className="font-semibold text-slate-700">No scheduled doses yet</p>
                <p className="mt-1 text-sm text-slate-500">Add a medicine and confirm its details to create a schedule.</p>
                <Link to="/app/medications" className="mt-3 inline-flex min-h-[44px] items-center font-semibold text-primary-700 underline underline-offset-4">Add a medicine</Link>
              </div>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">Refill outlook</h2>
            {refills.length ? (
              <ul className="mt-4 space-y-3">
                {refills.map((refill) => (
                  <li key={refill.medication_id} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-slate-800">{refill.medication_name}</p>
                      {refill.below_threshold && <Badge tone="amber">Plan soon</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {refill.quantity_remaining} remaining
                      {refill.estimated_days_left >= 0 ? ` · about ${refill.estimated_days_left} days` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-600">Add a medicine to see your refill estimates.</p>
            )}
            <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">
              Estimates use your saved quantity and dose logs. The app does not place pharmacy orders.
            </p>
          </Card>
        </section>
        <p className="text-xs text-slate-500">Schedule dates follow your profile time zone: {timezone}.</p>
      </div>
    </div>
  );
}
