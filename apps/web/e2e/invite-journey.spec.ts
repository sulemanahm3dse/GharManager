import { expect, test } from '@playwright/test';

test('register, create household, invite, accept in second context', async ({
  browser,
  page,
  baseURL,
}) => {
  const stamp = Date.now();
  const ownerEmail = `e2e_owner_${stamp}@example.com`;
  const memberEmail = `e2e_member_${stamp}@example.com`;

  await page.goto(`${baseURL}/register`);
  await page.getByLabel('Full name').fill('E2E Owner');
  await page.getByLabel('Email').fill(ownerEmail);
  await page.getByLabel('Password').fill('secure-pass-12');
  await page.getByText('I accept the terms of use').click();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/onboarding/, { timeout: 15_000 });

  await page.getByPlaceholder('Ahmed Family').fill('E2E Home');
  await page.getByRole('button', { name: 'Create household' }).click();
  await expect(page).toHaveURL(/\/h\/.*\/dashboard/, { timeout: 15_000 });

  await page.getByRole('link', { name: 'Members' }).click();
  await page.getByRole('button', { name: 'Create invite' }).click();
  const linkText = page.locator('text=Share this link once:');
  await expect(linkText).toBeVisible({ timeout: 15_000 });
  const full = await linkText.innerText();
  const token = full.split('/invite/')[1]?.trim();
  expect(token).toBeTruthy();

  const memberCtx = await browser.newContext();
  const memberPage = await memberCtx.newPage();
  await memberPage.goto(`${baseURL}/register?invite=${token}`);
  await memberPage.getByLabel('Full name').fill('E2E Member');
  await memberPage.getByLabel('Email').fill(memberEmail);
  await memberPage.getByLabel('Password').fill('secure-pass-34');
  await memberPage.getByText('I accept the terms of use').click();
  await memberPage.getByRole('button', { name: 'Create account' }).click();
  await expect(memberPage).toHaveURL(new RegExp(`/invite/${token}`), { timeout: 15_000 });
  await memberPage.getByRole('button', { name: 'Accept invite' }).click();
  await expect(memberPage).toHaveURL(/\/h\/.*\/dashboard/, { timeout: 15_000 });
  await memberCtx.close();
});
