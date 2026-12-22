import { useEffect, useState } from 'react';
import { Button, Card, Badge, Spinner, StateMessage, EmptyState, SafetyNote } from '../components/ui';
import { MedicationForm, type MedicationFormValues } from '../features/medications/MedicationForm';
import { useAuth } from '../hooks/useAuth';
import { frequencyPerDayFromLabel, validateMedicationInput, UNCLEAR_WARNING } from '../lib/safety';
import { uid } from '../lib/db';
import type { Medication, MedicationSchedule, SafetyFlag } from '../lib/types';

export function MedicationsPage() {
  const { session, backend } = useAuth();
  const [medications, setMedications] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Medication | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const run = async () => {
      if (!session?.user.id || !backend) return;
      try {
        const meds = await backend.listMedications(session.user.id);
        setMedications(meds);
      } catch (err) {
        setError(String(err));
      } finally {
        setLoading(false);
      }
    };
    run();
  }, [session, backend]);

  const handleSave = async (values: MedicationFormValues, createSchedule: boolean) => {
    if (!session?.user.id) throw new Error('You must be signed in to save a medicine.');
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const medication: Medication = {
        id: editing?.id ?? uid(),
        user_id: session.user.id,
        name: values.name,
        strength: values.strength,
        form: values.form,
        route: values.route,
        directions: values.directions,
        doseFrequency: values.doseFrequency,
        doseTime: values.doseTime,
        startDate: values.startDate,
        endDate: values.endDate,
        quantitySupplied: values.quantitySupplied,
        refillThreshold: values.refillThreshold,
        pharmacyProvider: values.pharmacyProvider,
        prescriptionPhotoUrl: values.prescriptionPhotoUrl,
        foodNote: values.foodNote,
        status: values.status,
        refillRequestedAt: values.refillRequestedAt,
        instructionsConfirmed: values.instructionsConfirmed,
        activeSchedules: [],
      };
      if (editing) await backend.updateMedication(medication);
      else {
        await backend.createMedication(medication);
        setEditing(medication);
      }

      const existingSchedules = (await backend.listSchedules(session.user.id))
        .filter((schedule) => schedule.medication_id === medication.id);
      const times = createSchedule
        ? values.doseTime.split(',').map((time) => time.trim()).filter(Boolean)
        : [];
      for (let index = 0; index < Math.max(times.length, existingSchedules.length); index++) {
        const existing = existingSchedules[index];
        const time = times[index];
        if (existing && time) {
          await backend.updateSchedule({
            ...existing,
            doseTime: time,
            doseFrequency: values.doseFrequency,
            active: true,
          });
        } else if (time) {
          const schedule: MedicationSchedule = {
            id: uid(),
            medication_id: medication.id,
            user_id: session.user.id,
            doseTime: time,
            doseFrequency: values.doseFrequency,
            active: true,
          };
          await backend.createSchedule(schedule);
        } else if (existing) {
          await backend.updateSchedule({ ...existing, active: false });
        }
      }

      const frequencyPerDay = frequencyPerDayFromLabel(values.doseFrequency);
      const safetyFlags = validateMedicationInput({
        ...values,
        scheduleTimes: values.doseTime.split(',').map((time) => time.trim()).filter(Boolean),
        frequencyPerDay,
      });
      const existingFlags = await backend.listSafetyFlags(session.user.id);
      if (createSchedule) {
        await Promise.all(
          existingFlags
            .filter((flag) => flag.medication_id === medication.id)
            .map((flag) => backend.resolveSafetyFlag(flag.id, 'confirmed')),
        );
      } else {
        const openKeys = new Set(
          existingFlags.filter((flag) => flag.medication_id === medication.id).map((flag) => `${flag.field}:${flag.message}`),
        );
        const now = new Date().toISOString();
        await Promise.all(
          safetyFlags
            .filter((flag) => !openKeys.has(`${flag.field}:${flag.message}`))
            .map((flag) => {
              const record: SafetyFlag = {
                id: uid(),
                user_id: session.user.id,
                medication_id: medication.id,
                field: flag.field,
                message: flag.message,
                status: 'open',
                resolutionType: null,
                created_at: now,
                resolved_at: null,
              };
              return backend.createSafetyFlag(record);
            }),
        );
      }
      setShowForm(false);
      setEditing(null);
      const meds = await backend.listMedications(session.user.id);
      setMedications(meds);
      setSuccess(createSchedule ? 'Medication saved and schedule generated.' : 'Medication saved without a schedule.');
    } catch (err) {
      setError(String(err));
      throw err;
    } finally {
      setSaving(false);
    }
  };

  if (!session) {
    return (
      <div className="page-wrap flex min-h-screen items-center justify-center">
        <p className="text-slate-500">Please sign in.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="page-wrap flex min-h-screen items-center justify-center">
        <Spinner label="Loading medicines" />
      </div>
    );
  }

  return (
    <div className="page-wrap">
      <div className="mx-auto mb-6 flex max-w-5xl items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900">Medicines</h1>
        <Button onClick={() => { setError(null); setSuccess(null); setShowForm(true); }}>Add Medicine</Button>
      </div>

      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {error && <StateMessage kind="error" title="Error">{error}</StateMessage>}
        {success && <StateMessage kind="success" title={success} />}

        {showForm && (
          <Card className="mb-6">
            <h2 className="text-lg font-semibold text-slate-900">{editing ? 'Edit medicine' : 'Add medicine'}</h2>
            <MedicationForm
              initial={editing ? {
                ...editing,
                doseFrequency: editing.doseFrequency ?? '',
                doseTime: editing.doseTime ?? '',
                startDate: editing.startDate ?? '',
                quantitySupplied: editing.quantitySupplied ?? 0,
                refillThreshold: editing.refillThreshold ?? 0,
                pharmacyProvider: editing.pharmacyProvider ?? '',
                status: editing.status === 'paused' || editing.status === 'ended' ? editing.status : 'active',
              } : undefined}
              onSave={handleSave}
              saving={saving}
              onCancel={() => {
                setShowForm(false);
                setEditing(null);
              }}
            />
          </Card>
        )}

        {medications.length === 0 ? (
          <EmptyState
            title="No medicines yet"
            description="Add your first medicine to start tracking doses and refills."
            action={<Button onClick={() => setShowForm(true)}>Add Medicine</Button>}
          />
        ) : (
          <div className="space-y-4">
            {medications.map((med) => (
              <Card key={med.id} className="relative">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{med.name}</h3>
                    <p className="text-sm text-slate-500">{med.strength} • {med.route ?? ''}</p>
                    <p className="mt-1 text-sm text-slate-600">{med.directions}</p>
                    {med.foodNote && <p className="mt-1 text-sm text-slate-500">Food: {med.foodNote}</p>}
                  </div>
                  <div className="flex gap-2">
                    <Badge tone={med.status === 'active' ? 'green' : 'slate'}>{med.status}</Badge>
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(med); setShowForm(true); }}>
                      Edit
                    </Button>
                  </div>
                </div>
                {med.doseTime && (
                  <p className="mt-2 text-sm text-slate-600">Dose time: {med.doseTime} • {med.doseFrequency}</p>
                )}
                {med.instructionsConfirmed === false && <SafetyNote text={UNCLEAR_WARNING} />}
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
