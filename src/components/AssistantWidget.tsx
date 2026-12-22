import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { askAssistant, isProhibitedQuery, isUrgentQuery } from '../lib/assistant';
import {
  generateSupportiveAiReply,
  SUPPORTIVE_AI_MAX_INPUT_LENGTH,
  type ModelDownloadProgress,
} from '../lib/supportiveAi';
import { useAuth } from '../hooks/useAuth';
import { Button } from './ui';

const isScheduleSummary = (query: string) => /summar(y|ise|ize)|read (my |the )?schedule|read out/i.test(query);

export function AssistantWidget() {
  const { backend, session } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<{ text: string; source: 'app' | 'ai' } | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modelProgress, setModelProgress] = useState<ModelDownloadProgress | null>(null);

  const handleAsk = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = query.trim();
    if (!text || busy) return;

    setBusy(true);
    setAnswer(null);
    try {
      if (isUrgentQuery(text) || isProhibitedQuery(text)) {
        const reply = askAssistant(text, [], 'UTC');
        setAnswer({ text: reply.text, source: 'app' });
        return;
      }

      if (isScheduleSummary(text) && session) {
        const [medications, schedules, profile] = await Promise.all([
          backend.listMedications(session.user.id),
          backend.listSchedules(session.user.id),
          backend.getProfile(session.user.id),
        ]);
        const activeMedications = new Map(
          medications
            .filter((medication) => medication.status !== 'paused' && medication.status !== 'ended' && medication.status !== 'draft')
            .map((medication) => [medication.id, medication]),
        );
        const scheduleItems = new Map<string, { medicationName: string; strength: string; times: string[] }>();
        for (const schedule of schedules) {
          if (schedule.active === false) continue;
          const medication = activeMedications.get(schedule.medication_id);
          const time = schedule.doseTime ?? schedule.timeOfDay ?? schedule.time_of_day;
          if (!medication || !time) continue;
          const item = scheduleItems.get(medication.id) ?? {
            medicationName: medication.name,
            strength: medication.strength,
            times: [],
          };
          item.times.push(time);
          scheduleItems.set(medication.id, item);
        }
        for (const medication of activeMedications.values()) {
          if (scheduleItems.has(medication.id) || !medication.doseTime) continue;
          scheduleItems.set(medication.id, {
            medicationName: medication.name,
            strength: medication.strength,
            times: medication.doseTime.split(/[,;]/).map((time) => time.trim()).filter(Boolean),
          });
        }
        const reply = askAssistant(text, [...scheduleItems.values()], profile?.timezone ?? 'UTC');
        setAnswer({ text: reply.text, source: 'app' });
        return;
      }

      const localReply = askAssistant(text, [], 'UTC');
      if (localReply.route) {
        setAnswer({ text: localReply.text, source: 'app' });
        navigate(localReply.route);
        return;
      }
      if (!consent) {
        setAnswer({
          text: 'Check the box to run this question through local AI. The first use downloads about 275–390 MB of model files and uses device storage; your question stays in this browser.',
          source: 'app',
        });
        return;
      }

      try {
        const reply = await generateSupportiveAiReply(text, (progress) => setModelProgress(progress));
        setAnswer({ text: reply, source: 'ai' });
      } catch {
        setAnswer({
          text: 'The on-device AI could not load or finish. Check your connection, browser storage, and device resources. The built-in app guide still works.',
          source: 'app',
        });
      } finally {
        setModelProgress(null);
      }
    } catch {
      setAnswer({
        text: 'I could not complete that request. Check your connection and try again.',
        source: 'app',
      });
    } finally {
      setBusy(false);
      setConsent(false);
    }
  };

  return (
    <section className="rounded-xl border border-primary-200 bg-primary-50 p-4" aria-labelledby="assistant-title">
      <h3 id="assistant-title" className="text-base font-semibold text-primary-800">Support assistant</h3>
      <p className="mt-1 text-sm text-slate-600">
        Get help using the app or brief, non-medical encouragement. Medical questions should go to your doctor or pharmacist.
      </p>
      <p className="mt-2 text-xs text-slate-600">
        Optional SmolLM2 is a small English model; answers may be inaccurate. It runs on this device with no API key or AI service fee. First use downloads about 275–390 MB from Hugging Face; your question, profile, and schedule are not sent to an AI service.
      </p>
      <form className="mt-3" onSubmit={handleAsk}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="assistant-question">Ask about using Aarogya Mitra</label>
          <input
            id="assistant-question"
            className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-800 placeholder:text-slate-400 focus:border-primary-600"
            placeholder="Ask a question..."
            maxLength={SUPPORTIVE_AI_MAX_INPUT_LENGTH}
            value={query}
            disabled={busy}
            onChange={(event) => {
              setQuery(event.target.value);
              setAnswer(null);
              setConsent(false);
            }}
          />
          <Button type="submit" disabled={!query.trim() || busy}>
            {busy ? 'Thinking…' : 'Ask'}
          </Button>
        </div>
        <label className="mt-3 flex items-start gap-2 text-xs text-slate-700">
          <input
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary-700"
            type="checkbox"
            checked={consent}
            disabled={busy}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <span>I agree to download and run the local model for this question. It may use significant data, storage, and device resources.</span>
        </label>
      </form>
      {modelProgress && (
        <p className="mt-2 text-xs text-slate-600" role="status" aria-live="polite">
          Loading local AI: {Math.round(modelProgress.percent)}% ({(modelProgress.loaded / 1_000_000).toFixed(0)} / {(modelProgress.total / 1_000_000).toFixed(0)} MB)
        </p>
      )}
      {answer && (
        <div className="mt-3 rounded-lg bg-white p-3 text-sm text-slate-700" role="status" aria-live="polite">
          <p className="font-semibold text-primary-700">{answer.source === 'ai' ? 'Local AI support' : 'App guide'}</p>
          <p className="whitespace-pre-line">{answer.text}</p>
        </div>
      )}
    </section>
  );
}
