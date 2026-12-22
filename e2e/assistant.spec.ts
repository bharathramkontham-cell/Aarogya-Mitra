import { test, expect } from '@playwright/test';

test('local AI is consent-gated and medical questions are refused without inference', async ({ page }) => {
  let modelRequests = 0;
  page.on('request', (request) => {
    if (request.url().includes('HuggingFaceTB/SmolLM2-360M-Instruct')) modelRequests += 1;
  });

  await page.goto('/signin');
  await page.getByLabel('E-mail').fill('patient.demo@example.com');
  await page.getByLabel('Password').fill('Password123!');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/app/);

  const question = page.getByLabel('Ask about using Aarogya Mitra');
  const consent = page.getByLabel(/I agree to download and run the local model/);
  await question.fill('How do I change the app theme?');
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.getByText(/check the box to run this question through local AI/i)).toBeVisible();
  expect(modelRequests).toBe(0);

  await question.fill('What should I take for a fever?');
  await consent.check();
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.getByText(/ask your doctor or pharmacist/i)).toBeVisible();
  expect(modelRequests).toBe(0);
});
