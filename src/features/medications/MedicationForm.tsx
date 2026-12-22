import { useState, type ChangeEvent } from 'react';
import { Button, Field, inputClass, SafetyNote, StateMessage } from '../../components/ui';
import { validateMedicationInput, canGenerateSchedule, frequencyPerDayFromLabel, UNCLEAR_WARNING } from '../../lib/safety';
import { validateMedicationForm } from '../../lib/validation';
import { extractPrescriptionFields, recognizePrescriptionImage } from '../../lib/prescriptionOcr';
import { MEDICINE_NAME_SUGGESTIONS } from '../../lib/medicineSuggestions';
import type { MedicationSchedule } from '../../lib/types';

export interface MedicationFormValues {
  name: string;
  strength: string;
  form: string;
  route: string;
  directions: string;
  doseFrequency: string;
  doseTime: string;
  startDate: string;
  endDate: string | null;
  quantitySupplied: number;
  refillThreshold: number;
  pharmacyProvider: string;
  prescriptionPhotoUrl: string | null;
  foodNote: string | null;
  status: 'active' | 'paused' | 'ended';
  refillRequestedAt: boolean;
  instructionsConfirmed: boolean;
  activeSchedules: MedicationSchedule[];
}

interface MedicationFormProps {
  initial?: Partial<MedicationFormValues>;
  onSave: (values: MedicationFormValues, createSchedule: boolean) => Promise<void>;
  onCancel: () => void;
  saving?: boolean;
}

export function MedicationForm({ initial, onSave, onCancel, saving = false }: MedicationFormProps) {
  const [form, setForm] = useState<MedicationFormValues>({
    name: initial?.name ?? '',
    strength: initial?.strength ?? '',
    form: initial?.form ?? '',
    route: initial?.route ?? '',
    directions: initial?.directions ?? '',
    doseFrequency: initial?.doseFrequency ?? '',
    doseTime: initial?.doseTime ?? '',
    startDate: initial?.startDate ?? '',
    endDate: initial?.endDate ?? null,
    quantitySupplied: initial?.quantitySupplied ?? 0,
    refillThreshold: initial?.refillThreshold ?? 0,
    pharmacyProvider: initial?.pharmacyProvider ?? '',
    prescriptionPhotoUrl: initial?.prescriptionPhotoUrl ?? null,
    foodNote: initial?.foodNote ?? null,
    status: initial?.status ?? 'active',
    refillRequestedAt: initial?.refillRequestedAt ?? false,
    instructionsConfirmed: initial?.instructionsConfirmed ?? false,
    activeSchedules: initial?.activeSchedules ?? [],
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [ocrProcessing, setOcrProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrMessage, setOcrMessage] = useState('');
  const [ocrMessageKind, setOcrMessageKind] = useState<'success' | 'warning'>('success');
  const [ocrError, setOcrError] = useState('');

  const flags = validateMedicationInput({
    name: form.name,
    strength: form.strength,
    form: form.form,
    route: form.route,
    directions: form.directions,
    doseFrequency: form.doseFrequency,
    doseTime: form.doseTime,
    startDate: form.startDate,
    endDate: form.endDate,
    quantitySupplied: form.quantitySupplied,
    refillThreshold: form.refillThreshold,
    scheduleTimes: form.doseTime.split(',').map((time) => time.trim()).filter(Boolean),
    frequencyPerDay: frequencyPerDayFromLabel(form.doseFrequency),
  });

  const formErrors = validateMedicationForm(form);
  const combinedErrors = { ...formErrors, ...errors };
  const createSchedule = canGenerateSchedule(flags, form.instructionsConfirmed);

  const handlePrescriptionImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    setOcrMessage('');
    setOcrError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setOcrError('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setOcrError('Image must be 10 MB or smaller.');
      return;
    }

    const originalForm = form;
    setOcrProcessing(true);
    setOcrProgress(0);
    try {
      const { text } = await recognizePrescriptionImage(file, setOcrProgress);
      const extracted = extractPrescriptionFields(text);
      const extractedCount = [
        extracted.directions,
        extracted.doseFrequency,
        extracted.doseTime,
        extracted.startDate,
        extracted.endDate,
      ].filter(Boolean).length;

      setForm((current) => ({
        ...current,
        directions: current.directions === originalForm.directions ? extracted.directions || current.directions : current.directions,
        doseFrequency: current.doseFrequency === originalForm.doseFrequency ? extracted.doseFrequency || current.doseFrequency : current.doseFrequency,
        doseTime: current.doseTime === originalForm.doseTime ? extracted.doseTime || current.doseTime : current.doseTime,
        startDate: current.startDate === originalForm.startDate ? extracted.startDate || current.startDate : current.startDate,
        endDate: current.endDate === originalForm.endDate ? extracted.endDate ?? current.endDate : current.endDate,
        instructionsConfirmed: extractedCount > 0 ? false : current.instructionsConfirmed,
      }));
      setErrors({});
      setOcrMessageKind(extractedCount > 0 ? 'success' : 'warning');
      setOcrMessage(
        extractedCount > 0
          ? `Filled ${extractedCount} field${extractedCount === 1 ? '' : 's'} from the image. Verify and correct every value against the prescription label.`
          : 'No supported fields were recognized. Enter the instructions manually and check the label.',
      );
    } catch (reason) {
      setOcrError(`Image analysis failed: ${reason instanceof Error ? reason.message : String(reason)}`);
    } finally {
      setOcrProcessing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || ocrProcessing) return;
    if (Object.keys(formErrors).length > 0) {
      setErrors(formErrors);
      return;
    }
    setErrors({});
    try {
      await onSave(form, createSchedule);
      setSaved(true);
    } catch (reason) {
      setErrors({ general: String(reason) });
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {saved ? (
        <StateMessage kind="success" title="Saved">
          {createSchedule ? 'Medicine saved and schedule created.' : 'Medicine saved without an active schedule. Edit it after confirming the prescription details to create a schedule.'}
        </StateMessage>
      ) : (
        <>
          <Field label="Prescription image" htmlFor="prescription-image" optional hint="Upload a clear JPEG, PNG, or WebP photo to fill supported fields with OCR.">
            <input
              id="prescription-image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-primary-50 file:px-3 file:py-2 file:font-semibold file:text-primary-700 hover:file:bg-primary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600"
              onChange={(event) => void handlePrescriptionImage(event)}
              disabled={saving || ocrProcessing}
            />
          </Field>
          <p className="text-xs leading-5 text-slate-500">
            The image is read in your browser and is not uploaded or saved. English OCR resources are downloaded from jsDelivr when needed.
            OCR can be wrong—verify every value. Schedules still require your confirmation.
          </p>
          {ocrProcessing && (
            <StateMessage kind="info" title="Reading prescription image">
              {ocrProgress > 0 ? `Recognizing text… ${ocrProgress}%` : 'Preparing the English text recognizer…'}
            </StateMessage>
          )}
          {ocrMessage && <StateMessage kind={ocrMessageKind} title="Review extracted details">{ocrMessage}</StateMessage>}
          {ocrError && <StateMessage kind="error" title="Could not read prescription image">{ocrError}</StateMessage>}
          <fieldset disabled={saving || ocrProcessing} className="min-w-0 space-y-4 border-0 p-0">
          <Field label="Medicine name" htmlFor="med-name" required hint="Copy exactly from the prescription label. Common generic-name suggestions are not exhaustive or medical advice.">
            <input id="med-name" className={inputClass} list="medicine-name-suggestions" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
            <datalist id="medicine-name-suggestions">
              {MEDICINE_NAME_SUGGESTIONS.map((name) => <option key={name} value={name} />)}
            </datalist>
          </Field>
          {combinedErrors.name && <p className="text-sm text-danger-600">{combinedErrors.name}</p>}

          <Field label="Strength" htmlFor="med-strength" required hint="e.g. 500 mg">
            <input id="med-strength" className={inputClass} value={form.strength} onChange={(e) => setForm((f) => ({ ...f, strength: e.target.value }))} required />
          </Field>
          {combinedErrors.strength && <p className="text-sm text-danger-600">{combinedErrors.strength}</p>}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Form" htmlFor="med-form" required>
              <input id="med-form" className={inputClass} value={form.form} onChange={(e) => setForm((f) => ({ ...f, form: e.target.value }))} required />
            </Field>
            <Field label="Route" htmlFor="med-route" required hint="e.g. By mouth">
              <input id="med-route" className={inputClass} value={form.route} onChange={(e) => setForm((f) => ({ ...f, route: e.target.value }))} required />
            </Field>
          </div>

          <Field label="Directions" htmlFor="med-directions" required hint="Copy exactly as written on the prescription label.">
            <textarea id="med-directions" rows={3} className={`${inputClass} resize-y`} value={form.directions} onChange={(e) => setForm((f) => ({ ...f, directions: e.target.value }))} required />
          </Field>
          {combinedErrors.directions && <p className="text-sm text-danger-600">{combinedErrors.directions}</p>}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Dose frequency" htmlFor="med-frequency" required hint="e.g. Once daily, Twice daily">
              <input id="med-frequency" className={inputClass} value={form.doseFrequency} onChange={(e) => setForm((f) => ({ ...f, doseFrequency: e.target.value }))} required />
            </Field>
            <Field label="Dose time" htmlFor="med-time" required hint="e.g. 09:00">
              <input id="med-time" type="text" inputMode="text" placeholder="09:00 or 09:00, 21:00" className={inputClass} value={form.doseTime} onChange={(e) => setForm((f) => ({ ...f, doseTime: e.target.value }))} required />
            </Field>
          </div>
          <p className="-mt-2 text-xs text-slate-500">For more than one daily dose, enter each label time separated by a comma.</p>
          {combinedErrors.doseFrequency && <p className="text-sm text-danger-600">{combinedErrors.doseFrequency}</p>}
          {combinedErrors.doseTime && <p className="text-sm text-danger-600">{combinedErrors.doseTime}</p>}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Start date" htmlFor="med-start" required>
              <input id="med-start" type="date" className={inputClass} value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} required />
            </Field>
            <Field label="End date" htmlFor="med-end" optional>
              <input id="med-end" type="date" className={inputClass} value={form.endDate ?? ''} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value || null }))} />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Quantity supplied" htmlFor="med-qty" required>
              <input id="med-qty" type="number" min={1} className={inputClass} value={form.quantitySupplied} onChange={(e) => setForm((f) => ({ ...f, quantitySupplied: parseInt(e.target.value, 10) || 0 }))} required />
            </Field>
            <Field label="Refill threshold" htmlFor="med-threshold" required>
              <input id="med-threshold" type="number" min={0} className={inputClass} value={form.refillThreshold} onChange={(e) => setForm((f) => ({ ...f, refillThreshold: parseInt(e.target.value, 10) || 0 }))} required />
            </Field>
          </div>

          <Field label="Pharmacy / provider" htmlFor="med-provider" optional>
            <input id="med-provider" className={inputClass} value={form.pharmacyProvider} onChange={(e) => setForm((f) => ({ ...f, pharmacyProvider: e.target.value }))} />
          </Field>

          <Field label="Food note" htmlFor="med-food" optional hint="e.g. Take after food">
            <textarea id="med-food" rows={2} className={`${inputClass} resize-y`} value={form.foodNote ?? ''} onChange={(e) => setForm((f) => ({ ...f, foodNote: e.target.value || null }))} />
          </Field>

          <SafetyNote text={UNCLEAR_WARNING} />

          {flags.length > 0 && (
            <div className="rounded-lg border border-warn-200 bg-warn-50 p-3">
              <p className="font-semibold text-warn-700">Prescription safety checks</p>
              <ul className="mt-2 space-y-1 text-sm text-warn-700">
                {flags.map((f, i) => (
                  <li key={i} className="list-disc pl-4">{f.message}</li>
                ))}
              </ul>
            </div>
          )}

          <Field label="Confirm instructions match the prescription label" htmlFor="med-confirm">
            <div className="flex min-h-[44px] items-center gap-3 text-sm text-slate-700">
              <input
                id="med-confirm"
                type="checkbox"
                className="h-5 w-5 rounded border-slate-300 text-primary-600 focus:ring-primary-600"
                checked={form.instructionsConfirmed}
                onChange={(e) => setForm((f) => ({ ...f, instructionsConfirmed: e.target.checked }))}
              />
              <span>I checked the medicine details against the label.</span>
            </div>
          </Field>

          {!createSchedule && (
            <StateMessage kind="warning" title="Schedule creation blocked">
              You can save the medicine, but an active schedule will not be created until the details are complete, consistent, and confirmed against the prescription label.
            </StateMessage>
          )}
          {combinedErrors.general && <StateMessage kind="error" title="Could not save medicine">{combinedErrors.general}</StateMessage>}

          <div className="flex gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : createSchedule ? 'Save and create schedule' : 'Save without schedule'}
            </Button>
            <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          </div>
          </fieldset>
        </>
      )}
    </form>
  );
}
