import { test, expect, type Page } from '@playwright/test';

async function waitForHydration(page: Page) {
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}

test.describe('Secret sharing E2E', () => {
  test('creates, reveals, and auto-destructs a one-click secret (v2 256-bit key)', async ({
    page,
    context
  }) => {
    const secretText = `One-click E2E secret 🔐 ${Date.now()}`;
    let uploadedCiphertext = '';

    await page.route('**/api/secrets', async (route) => {
      const request = route.request();
      if (request.method() === 'POST') {
        const body = request.postDataJSON() as { secret: string };
        uploadedCiphertext = body.secret;
      }
      await route.continue();
    });

    await page.goto('/');
    await waitForHydration(page);

    await page.locator('#secret').fill(secretText);
    await page.getByRole('button', { name: 'Encrypt', exact: true }).click();

    await expect(
      page.getByRole('heading', { name: 'Your secret is ready!' })
    ).toBeVisible();

    // Verify client-side v2:key encryption before upload
    expect(uploadedCiphertext.startsWith('v2:key:')).toBe(true);
    expect(uploadedCiphertext).not.toContain(secretText);

    const shareLink = await page.locator('#link-to-share').inputValue();
    const shareUrl = new URL(shareLink);
    expect(shareUrl.pathname).toMatch(/^\/share\/.+$/);
    // 256-bit base64url key is 43 characters
    expect(shareUrl.hash.slice(1)).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // Recipient opens the link in a fresh page
    const recipientPage = await context.newPage();
    await recipientPage.goto(shareLink);
    await waitForHydration(recipientPage);

    // Hash should be stripped from the address bar immediately
    await expect
      .poll(() => recipientPage.evaluate(() => window.location.hash))
      .toBe('');

    await expect(
      recipientPage.getByText(/click below to decrypt and view the secret/i)
    ).toBeVisible();

    const deleteResponsePromise = recipientPage.waitForResponse(
      (res) =>
        res.url().includes('/api/secrets/') &&
        res.request().method() === 'DELETE'
    );

    await recipientPage
      .getByRole('button', { name: 'Reveal Secret', exact: true })
      .click();

    await expect(recipientPage.locator('#secret')).toHaveValue(secretText);
    await deleteResponsePromise;

    // Confirm auto-destruct removed the secret
    await recipientPage.goto(shareUrl.origin + shareUrl.pathname);
    await expect(recipientPage).toHaveURL(/\/404/);
  });

  test('creates and reveals a password-protected secret (v2 Argon2id) and rejects wrong password', async ({
    page,
    context
  }) => {
    const secretText = `Password-protected Argon2id E2E secret ${Date.now()}`;
    const customPassword = 'e2e-custom-argon2id-password-2026';
    let uploadedCiphertext = '';

    await page.route('**/api/secrets', async (route) => {
      const request = route.request();
      if (request.method() === 'POST') {
        const body = request.postDataJSON() as { secret: string };
        uploadedCiphertext = body.secret;
      }
      await route.continue();
    });

    await page.goto('/');
    await waitForHydration(page);

    await page.locator('#secret').fill(secretText);

    // Open Privacy Settings and disable one-click access
    await page.getByText('Privacy Settings').click();
    await page.locator('label[for="one-click"]').last().click();

    const passphraseInput = page.locator('#passphrase');
    await expect(passphraseInput).toBeVisible();
    await passphraseInput.fill(customPassword);

    await page.getByRole('button', { name: 'Encrypt', exact: true }).click();

    await expect(
      page.getByRole('heading', { name: 'Your secret is ready!' })
    ).toBeVisible();

    // Verify client-side v2:argon2id encryption before upload
    expect(uploadedCiphertext.startsWith('v2:argon2id:')).toBe(true);
    expect(uploadedCiphertext).not.toContain(secretText);
    expect(uploadedCiphertext).not.toContain(customPassword);

    const shareLink = await page.locator('#link-to-share').inputValue();
    const displayedPassword = await page
      .locator('#password-to-share')
      .inputValue();

    expect(new URL(shareLink).hash).toBe('');
    expect(displayedPassword).toBe(customPassword);

    // Recipient opens the link and tries a wrong password first
    const recipientPage = await context.newPage();
    await recipientPage.goto(shareLink);
    await waitForHydration(recipientPage);

    await recipientPage.locator('#passphrase').fill('wrong-password-attempt');
    await recipientPage
      .getByRole('button', { name: 'Reveal Secret', exact: true })
      .click();

    await expect(
      recipientPage
        .getByText(/provided password is invalid or data are corrupted/i)
        .first()
    ).toBeVisible();

    // Now enter the correct password
    await recipientPage.locator('#passphrase').fill(customPassword);
    await recipientPage
      .getByRole('button', { name: 'Reveal Secret', exact: true })
      .click();

    await expect(recipientPage.locator('#secret')).toHaveValue(secretText);
  });

  test('creates and reveals a secret with an attached file', async ({
    page,
    context
  }) => {
    const fileName = 'e2e-attachment.txt';
    const fileContent = 'Hello from Playwright E2E file attachment!';

    await page.goto('/');
    await waitForHydration(page);

    await page.locator('input[type="file"]').setInputFiles({
      name: fileName,
      mimeType: 'text/plain',
      buffer: Buffer.from(fileContent, 'utf-8')
    });

    await expect(page.getByText(fileName)).toBeVisible();
    await page.getByRole('button', { name: 'Encrypt', exact: true }).click();

    await expect(
      page.getByRole('heading', { name: 'Your secret is ready!' })
    ).toBeVisible();

    const shareLink = await page.locator('#link-to-share').inputValue();

    const recipientPage = await context.newPage();
    await recipientPage.goto(shareLink);
    await waitForHydration(recipientPage);

    await recipientPage
      .getByRole('button', { name: 'Reveal Secret', exact: true })
      .click();

    await expect(recipientPage.getByText(fileName)).toBeVisible();
  });
});
