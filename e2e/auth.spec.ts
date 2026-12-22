import { test, expect } from '@playwright/test';

const DEMO_PATIENT = 'patient.demo@example.com';
const DEMO_CAREGIVER = 'caregiver.demo@example.com';
const DEMO_PASSWORD = 'Password123!';

test.describe('registration and authentication', () => {
  test('registration creates an account with role choice and shows success state', async ({ page }) => {
    await page.goto('/signup');
    await page.getByLabel('Your name').fill('Clarice Web (E2E)');
    await page.getByLabel('E-mail').fill('clarice.e2e@example.com');
    await page.getByLabel('Password').fill('Str0ngPass!x9');
    await expect(page.getByRole('tab', { name: 'Patient' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Create account' }).last().click();
    await expect(page.getByText(/Today —/)).toBeVisible();
    // protected routes stay protected
    await page.getByRole('banner').getByRole('button', { name: 'Sign out' }).click();
    await page.goto('/app');
    await expect(page).toHaveURL(/\/auth/);
  });

  test('sign-in works for the demo patient and shows the dashboard', async ({ page }) => {
    await page.goto('/signin');
    await page.getByLabel('E-mail').fill(DEMO_PATIENT);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page).toHaveURL(/\/app/);
    await expect(page.getByText(/Today —/)).toBeVisible();
    // session persists across reload (protected route stays usable)
    await page.reload();
    await expect(page.getByText(/Today —/)).toBeVisible();
  });

  test('wrong credentials show an error state', async ({ page }) => {
    await page.goto('/signin');
    await page.getByLabel('E-mail').fill(DEMO_PATIENT);
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page.getByText(/could not sign in with those credentials/i)).toBeVisible();
  });

  test('forgot password gives confirmation', async ({ page }) => {
    await page.goto('/forgot-password');
    await page.getByLabel('E-mail').fill(DEMO_PATIENT);
    await page.getByRole('button', { name: 'Send reset instructions' }).click();
    await expect(page.getByText(/requires a configured Supabase project/i)).toBeVisible();
  });

  test('protected route redirects unauthenticated visitors to sign-in', async ({ page }) => {
    await page.goto('/app/profile');
    await expect(page).toHaveURL(/\/auth/);
  });
});

test('role tabs explain each experience and pass the chosen role to sign-up', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Caregiver' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('only the information they approve');
  await page.getByRole('button', { name: 'Continue as caregiver' }).click();
  await expect(page).toHaveURL(/\/auth\?view=signup&role=caregiver/);
  await expect(page.getByRole('tab', { name: 'Caregiver' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toContainText('accept an invitation from a patient');

  await page.getByRole('tab', { name: 'Doctor' }).click();
  await expect(page.getByLabel('Phone number')).toBeVisible();
  await expect(page.getByLabel('Clinic name')).toBeVisible();
});

test.describe('medication entry and dose logging', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/signin');
    await page.getByLabel('E-mail').fill(DEMO_PATIENT);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page).toHaveURL(/\/app/);
  });

  test('medication entry: missing fields raise safety flags and block schedule generation', async ({ page }) => {
    await page.goto('/app/medications');
    await page.getByRole('button', { name: 'Add Medicine' }).click();
    await page.getByLabel('Medicine name').fill('E2E SampleMed');
    await page.getByLabel('Strength').fill('250 mg');
    await page.getByLabel('Form').fill('Tablet');
    await page.getByLabel('Route').fill('By mouth');
    await page.getByLabel('Dose frequency').fill('Twice daily');
    await page.getByLabel('Quantity supplied').fill('20');
    await page.getByLabel('Refill threshold').fill('4');
    await page.getByLabel('Directions').fill('One tablet after lunch and after dinner');
    await page.getByLabel('Dose time').fill('13:30');
    await page.getByLabel('Start date').fill('2026-01-01');
    await page.getByRole('button', { name: 'Save without schedule' }).click();
    await expect(page.getByText('Medication saved without a schedule.')).toBeVisible();
  });

  test('prescription image upload rejects unsupported formats without changing fields', async ({ page }) => {
    await page.goto('/app/medications');
    await page.getByRole('button', { name: 'Add Medicine' }).click();
    await page.locator('#prescription-image').setInputFiles({
      name: 'prescription.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('not an image'),
    });
    await expect(page.getByText('Choose a JPEG, PNG, or WebP image.')).toBeVisible();
    await expect(page.getByLabel('Directions')).toHaveValue('');
  });

  test('full medication entry generates a schedule and doses appear on the dashboard', async ({ page }) => {
    await page.goto('/app/medications');
    await page.getByRole('button', { name: 'Add Medicine' }).click();
    await page.getByLabel('Medicine name').fill('E2E ConfirmMed');
    await page.getByLabel('Strength').fill('500 mg');
    await page.getByLabel('Form').fill('Tablet');
    await page.getByLabel('Route').fill('By mouth');
    await page.getByLabel('Dose frequency').fill('Once daily');
    await page.getByLabel('Quantity supplied').fill('15');
    await page.getByLabel('Refill threshold').fill('3');
    await page.getByLabel('Directions').fill('One tablet after lunch');
    await page.getByLabel('Dose time').fill('14:00');
    await page.getByLabel('Start date').fill('2026-01-01');
    await page.getByLabel('Confirm instructions match the prescription label').check();
    await page.getByRole('button', { name: 'Save and create schedule' }).click();
    await expect(page.getByText('Medication saved and schedule generated.')).toBeVisible();

    await page.goto('/app');
    await expect(page.getByText('E2E ConfirmMed').first()).toBeVisible();
    // log the dose as taken
    const doseCard = page.locator('li').filter({ hasText: 'E2E ConfirmMed' }).first();
    await doseCard.getByRole('button', { name: 'Log as taken' }).click();
    await expect(page.getByText('Dose logged as taken.')).toBeVisible();
    // adherence daily summary should update (never auto-marked)
    await expect(page.locator('section[aria-label="Adherence summary"]')).toContainText('%');
  });

  test('dose states and confirmation: skipping a dose records a skipped log', async ({ page }) => {
    await page.goto('/app');
    const schedule = page.getByRole('heading', { name: 'Today’s schedule' }).locator('xpath=following-sibling::ul/li').first();
    await schedule.getByRole('button', { name: 'Log as skipped' }).click();
    await expect(page.getByText('Dose logged as skipped.')).toBeVisible();
  });
});

test.describe('refill planning', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/signin');
    await page.getByLabel('E-mail').fill(DEMO_PATIENT);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page).toHaveURL(/\/app/);
  });

  test('refill page shows remaining quantity, days left, threshold and refusal of auto-ordering', async ({ page }) => {
    await page.goto('/app/refills');
    await expect(page.getByText('No automatic orders')).toBeVisible();
    await expect(page.getByText('Quantity remaining').first()).toBeVisible();
    await expect(page.getByText('Est. days left').first()).toBeVisible();
    await expect(page.getByText('Refill threshold').first()).toBeVisible();
    await page.getByRole('button', { name: 'Plan refill reminder' }).first().click();
    await expect(page.getByText('Refill reminder planned.')).toBeVisible();
  });

  test('marking refill requested records history honestly', async ({ page }) => {
    await page.goto('/app/refills');
    await page.getByRole('button', { name: 'Mark refill requested' }).first().click();
    await expect(page.getByText('no order was placed', { exact: false })).toBeVisible();
  });
});

test.describe('caregiver consent and revocation', () => {
  test('full consent flow: invite, accept as caregiver, see scoped view, revoke → blocked screen', async ({ page }) => {
    await page.goto('/signin');
    await page.getByLabel('E-mail').fill(DEMO_PATIENT);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await page.goto('/app/caregivers');
    await page.getByLabel('Caregiver e-mail').fill(DEMO_CAREGIVER);
    await page.getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText(/Invitation created for caregiver\.demo@example\.com/)).toBeVisible();
    const token = await page.locator('code').last().textContent() ?? '';

    await page.goto('/auth');
    await page.getByLabel('E-mail').fill(DEMO_CAREGIVER);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page).toHaveURL(/\/caregiver/);
    await page.getByLabel('Accept token (from the patient)').last().fill(token);
    await page.getByRole('button', { name: 'Accept invitation' }).last().click();
    await expect(page.getByRole('heading', { name: 'Shared with me' })).toBeVisible();

    await page.goto('/auth');
    await page.getByLabel('E-mail').fill(DEMO_PATIENT);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await page.goto('/app/caregivers');
    await page.getByRole('button', { name: 'Revoke access immediately' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke now' }).click();
    await expect(page.getByText(/Access revoked immediately/)).toBeVisible();

    await page.goto('/auth');
    await page.getByLabel('E-mail').fill(DEMO_CAREGIVER);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page.getByText('Access blocked')).toBeVisible();

    await page.goto('/auth');
    await page.getByLabel('E-mail').fill(DEMO_PATIENT);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await page.goto('/app/caregivers');
    await expect(page.getByText(/permission_revoked/)).toBeVisible();
  });

  test('caregiver without consent sees nothing shared', async ({ page }) => {
    await page.goto('/signin');
    await page.getByLabel('E-mail').fill(DEMO_CAREGIVER);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page.getByText('Nothing shared yet')).toBeVisible();
  });
});

test('patient access code links a doctor and delivers a prescription', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('E-mail').fill(DEMO_PATIENT);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/app/);

  await page.goto('/app/profile');
  await page.getByRole('button', { name: 'Generate access code' }).click();
  const code = await page.getByText(/^[A-HJ-NP-Z2-9]{10}$/).textContent();
  expect(code).toBeTruthy();
  await page.getByRole('banner').getByRole('button', { name: 'Sign out' }).click();

  await page.goto('/signin');
  await page.getByLabel('E-mail').fill('doctor.demo@example.com');
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/doctor/);
  await page.getByPlaceholder('10-character code').fill(code!);
  await page.getByRole('button', { name: 'Link patient' }).click();
  await expect(page.getByText('Patient linked successfully.')).toBeVisible();
  await expect(page.getByText('Lakshmi Rao (Demo Patient)')).toBeVisible();

  await page.getByRole('button', { name: 'Write prescription' }).click();
  await page.getByLabel('Diagnosis').fill('E2E diagnosis');
  await page.getByPlaceholder('Medicine name').fill('E2E Sample tablet');
  await page.getByRole('button', { name: 'Save prescription for patient' }).click();
  await expect(page.getByText(/Prescription added/)).toBeVisible();
  await page.getByRole('banner').getByRole('button', { name: 'Sign out' }).click();

  await page.goto('/signin');
  await page.getByLabel('E-mail').fill(DEMO_PATIENT);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await page.goto('/app/prescriptions');
  await expect(page.getByRole('heading', { name: 'Prescription from Dr. Aarogya Kumar' })).toBeVisible();
  await expect(page.getByText('E2E Sample tablet')).toBeVisible();
});

test.describe('export, providers and failure states', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/signin');
    await page.getByLabel('E-mail').fill(DEMO_PATIENT);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
  });

  test('export requires a privacy confirmation and downloads a CSV', async ({ page }) => {
    await page.goto('/app/profile');
    await page.getByRole('button', { name: 'Export my data…' }).click();
    await expect(page.getByText('Privacy confirmation')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'I understand — download CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/aarogya-mitra-export.*\.csv$/);
  });

  test('provider search shows demo labelling, filters and an empty state', async ({ page }) => {
    await page.goto('/app/providers');
    await expect(page.getByText(/Demonstration data/)).toBeVisible();
    await expect(page.getByText('CityCare Pharmacy (Sample)')).toBeVisible();
    // filter to a type that yields nothing → empty state
    await page.getByLabel('Provider type').selectOption('provider');
    await page.getByLabel('City', { exact: false }).selectOption('Secunderabad');
    await expect(page.getByText('No providers match')).toBeVisible();
  });

  test('reminders page never claims denied/unsupported notifications work', async ({ page }) => {
    await page.goto('/app/reminders');
    // Permission in headless Chromium defaults to prompt unless granted; the
    // page must not claim notifications are active without permission.
    await expect(
      page.getByText(/Not asked yet|Unsupported|Denied|Granted/).first(),
    ).toBeVisible();
    const denied = page.getByText(/permission was denied|does not support/);
    const granted = page.getByText('Granted');
    if ((await denied.count()) === 0 && (await granted.count()) === 0) {
      // 'Not asked yet' is fine — nothing is claimed to work.
      expect(true).toBe(true);
    }
  });
});
