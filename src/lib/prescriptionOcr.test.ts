import { describe, expect, it } from 'vitest';
import { extractPrescriptionFields } from './prescriptionOcr';

describe('extractPrescriptionFields', () => {
  it('extracts labelled directions, frequency, times and dates', () => {
    expect(
      extractPrescriptionFields([
        'Directions: Take one tablet after meals.',
        'Dose frequency: Twice daily',
        'Dose time: 8:00 AM and 8:00 PM',
        'Start date: 02/01/2026',
        'End date: 16/01/2026',
      ].join('\n')),
    ).toEqual({
      directions: 'Take one tablet after meals.',
      doseFrequency: 'Twice daily',
      doseTime: '08:00, 20:00',
      startDate: '2026-01-02',
      endDate: '2026-01-16',
    });
  });

  it('finds conservative candidates in unlabelled instructions', () => {
    expect(
      extractPrescriptionFields('Take one tablet three times daily at 08:30, 13:00 and 20:30.'),
    ).toMatchObject({
      directions: 'Take one tablet three times daily at 08:30, 13:00 and 20:30.',
      doseFrequency: 'three times daily',
      doseTime: '08:30, 13:00, 20:30',
    });
  });

  it('leaves missing or invalid dates blank and does not infer a schedule', () => {
    expect(extractPrescriptionFields('Start date: 31/02/2026\nEnd date: not specified')).toEqual({
      directions: '',
      doseFrequency: '',
      doseTime: '',
      startDate: '',
      endDate: null,
    });
  });
});
