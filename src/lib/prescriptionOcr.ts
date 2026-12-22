export interface ExtractedPrescriptionFields {
  directions: string;
  doseFrequency: string;
  doseTime: string;
  startDate: string;
  endDate: string | null;
}

export function extractPrescriptionFields(text: string): ExtractedPrescriptionFields {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const directionLine = findLabelValue(lines, /^(?:directions?|instructions?|sig)\b/i);
  const frequencyLine = findLabelValue(lines, /^(?:dose\s*)?(?:frequency|freq)\b/i);

  return {
    directions: directionLine || findDirectionsSentence(lines),
    doseFrequency: frequencyLine || findFrequency(text),
    doseTime: findTimes(text),
    startDate: findDate(lines, /^(?:start(?:ing)?(?:\s+date)?|begin(?:ning)?\s+date)\b/i),
    endDate: findDate(lines, /^(?:end(?:ing)?(?:\s+date)?|until|through)\b/i) || null,
  };
}

export async function recognizePrescriptionImage(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<{ text: string; confidence: number }> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: ({ status, progress }) => {
      if (status === 'recognizing text') onProgress?.(Math.round(progress * 100));
    },
  });

  try {
    const result = await worker.recognize(file);
    return { text: result.data.text, confidence: result.data.confidence };
  } finally {
    await worker.terminate();
  }
}

function findLabelValue(lines: string[], label: RegExp): string {
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(label);
    if (!match) continue;
    const value = lines[index].slice(match[0].length).replace(/^\s*[:=-]?\s*/, '').trim();
    return value || lines[index + 1] || '';
  }
  return '';
}

function findDirectionsSentence(lines: string[]): string {
  return lines.find((line) => /\b(?:take|apply|use|inhale|instill)\b/i.test(line)) ?? '';
}

function findFrequency(text: string): string {
  const wordFrequency = text.match(
    /\b(?:once|one|twice|two|thrice|three|four)\s+(?:times?\s+)?(?:(?:a|per)\s+)?(?:day|daily)\b/i,
  );
  if (wordFrequency) return wordFrequency[0];

  const numericFrequency = text.match(/\b(\d{1,2})\s*(?:times?\s*(?:(?:a|per)\s*)?day|x\s*daily)\b/i);
  return numericFrequency ? `${numericFrequency[1]} times per day` : '';
}

function findTimes(text: string): string {
  const times = new Set<string>();
  const pattern = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/gi;
  for (const match of text.matchAll(pattern)) {
    const period = match[3]?.replace(/\./g, '').toLowerCase();
    const hour = Number(match[1]);
    const minute = Number(match[2] ?? '0');
    if (!match[2] && !period) continue;
    if (minute > 59 || (period ? hour < 1 || hour > 12 : hour > 23)) continue;
    const hour24 = period
      ? (hour % 12) + (period === 'pm' ? 12 : 0)
      : hour;
    times.add(`${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
  }
  return [...times].sort().join(', ');
}

function findDate(lines: string[], label: RegExp): string {
  for (const line of lines) {
    const match = line.match(label);
    if (!match) continue;
    const value = line.slice(match[0].length).replace(/^\s*[:=-]?\s*/, '').trim();
    const date = parseDate(value);
    if (date) return date;
  }
  return '';
}

function parseDate(value: string): string | null {
  const normalized = value.replace(/[,.]$/, '').trim();
  const iso = normalized.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) return toIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const numeric = normalized.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/);
  if (numeric) {
    const year = Number(numeric[3]) < 100
      ? (Number(numeric[3]) < 70 ? 2000 : 1900) + Number(numeric[3])
      : Number(numeric[3]);
    return toIsoDate(year, Number(numeric[2]), Number(numeric[1]));
  }

  const monthNames = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
  const dayFirst = normalized.match(new RegExp(`\\b(\\d{1,2})\\s+(${monthNames})\\s+(\\d{4})\\b`, 'i'));
  const monthFirst = normalized.match(new RegExp(`\\b(${monthNames})\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`, 'i'));
  const named = dayFirst ?? monthFirst;
  if (named) {
    const day = Number(dayFirst ? named[1] : named[2]);
    const monthName = (dayFirst ? named[2] : named[1]).toLowerCase().slice(0, 3);
    const month = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(monthName) + 1;
    return toIsoDate(Number(named[3]), month, day);
  }
  return null;
}

function toIsoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
