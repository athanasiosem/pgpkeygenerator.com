import { test, expect } from '@playwright/test';

test.describe('PGP Key Generation', () => {

    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });

    test('generates ECC keys', async ({ page }) => {
        await page.selectOption('#options-type', 'ecc');
        await page.fill('#options-name', 'Test User');
        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');

        await expect(page.locator('#private-key-textarea')).not.toHaveValue('', { timeout: 30000 });

        const privateKey = await page.inputValue('#private-key-textarea');
        const publicKey = await page.inputValue('#public-key-textarea');
        const revocationCert = await page.inputValue('#revocation-certificate-textarea');

        expect(privateKey).toContain('-----BEGIN PGP PRIVATE KEY BLOCK-----');
        expect(publicKey).toContain('-----BEGIN PGP PUBLIC KEY BLOCK-----');
        expect(revocationCert).toContain('-----BEGIN PGP PUBLIC KEY BLOCK-----');
    });

    test('generates RSA keys', async ({ page }) => {
        await page.selectOption('#options-type', 'rsa');
        await page.fill('#options-name', 'Test User');
        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');

        await expect(page.locator('#private-key-textarea')).not.toHaveValue('', { timeout: 60000 });

        const privateKey = await page.inputValue('#private-key-textarea');
        const publicKey = await page.inputValue('#public-key-textarea');
        const revocationCert = await page.inputValue('#revocation-certificate-textarea');

        expect(privateKey).toContain('-----BEGIN PGP PRIVATE KEY BLOCK-----');
        expect(publicKey).toContain('-----BEGIN PGP PUBLIC KEY BLOCK-----');
        expect(revocationCert).toContain('-----BEGIN PGP PUBLIC KEY BLOCK-----');
    });

    test('generates keys without a name', async ({ page }) => {
        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');

        await expect(page.locator('#private-key-textarea')).not.toHaveValue('', { timeout: 30000 });

        const privateKey = await page.inputValue('#private-key-textarea');
        expect(privateKey).toContain('-----BEGIN PGP PRIVATE KEY BLOCK-----');
    });

    test('shows error for invalid email', async ({ page }) => {
        await page.fill('#options-name', 'Test User');
        await page.fill('#options-email', 'not-an-email');
        await page.click('#generate-keys-button');

        await expect(page.locator('#error-message')).toBeVisible();
    });

    test('shows error and generates nothing when email is empty', async ({ page }) => {
        await page.fill('#options-name', 'Test User');
        await page.click('#generate-keys-button');

        await expect(page.locator('#error-message')).toHaveText('Please enter your email address.');
        await page.waitForTimeout(500);
        await expect(page.locator('#private-key-textarea')).toHaveValue('');
    });

    test('enables copy and download buttons after generation', async ({ page }) => {
        await page.fill('#options-name', 'Test User');
        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');

        await expect(page.locator('#private-key-textarea')).not.toHaveValue('', { timeout: 30000 });

        await expect(page.locator('#copy-private-key-button')).toBeEnabled();
        await expect(page.locator('#copy-public-key-button')).toBeEnabled();
        await expect(page.locator('#copy-revocation-certificate-button')).toBeEnabled();
        await expect(page.locator('#download-private-key-button')).toBeEnabled();
        await expect(page.locator('#download-public-key-button')).toBeEnabled();
        await expect(page.locator('#download-revocation-certificate-button')).toBeEnabled();
    });

    test('clears error on new generation attempt', async ({ page }) => {
        await page.fill('#options-email', 'not-an-email');
        await page.click('#generate-keys-button');
        await expect(page.locator('#error-message')).toBeVisible();

        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');
        await expect(page.locator('#error-message')).toBeHidden();
    });

    test('clears error when user starts retyping email', async ({ page }) => {
        await page.fill('#options-email', 'not-an-email');
        await page.click('#generate-keys-button');
        await expect(page.locator('#error-message')).toBeVisible();

        await page.locator('#options-email').pressSequentially('a');
        await expect(page.locator('#error-message')).toBeHidden();
    });

    test('warns when the private key has no passphrase', async ({ page }) => {
        const hint = page.locator('#private-key-hint');

        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');
        await expect(hint).toHaveClass(/key-hint-warning/, { timeout: 30000 });
        await expect(hint).toContainText('No passphrase');

        await page.fill('#options-passphrase', 'correct horse battery staple');
        await page.click('#generate-keys-button');
        await expect(hint).not.toHaveClass(/key-hint-warning/, { timeout: 30000 });
        await expect(hint).toHaveText('Keep this secret. Never share it with anyone.');
    });

    test('on phones, hides the keys card until keys are generated', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/');
        const keysCard = page.locator('#keys-holder-parent');
        await expect(keysCard).toBeHidden();

        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');
        await expect(keysCard).toBeVisible({ timeout: 30000 });
        await expect(page.locator('#private-key-textarea')).not.toHaveValue('');
        await expect(keysCard).toBeInViewport();
    });

    test('inspects a generated public key', async ({ page }) => {
        await page.fill('#options-name', 'Test User');
        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');
        await expect(page.locator('#public-key-textarea')).not.toHaveValue('', { timeout: 30000 });
        const publicKey = await page.inputValue('#public-key-textarea');

        await page.goto('/inspect-key.html');
        await page.fill('#key-input', publicKey);
        await page.click('#inspect-key-button');

        const card = page.locator('.key-card');
        await expect(card.locator('h2')).toHaveText('Test User <test@example.com>');
        await expect(card.locator('.key-status')).toHaveText('✅ Valid');
        await expect(card).toContainText('EdDSA (Ed25519)');
        await expect(card).toContainText('ECDH (Curve25519)');
    });

    test('opens the generated public key in the inspector in a new tab', async ({ page, context }) => {
        await expect(page.locator('#inspect-public-key-button')).toBeDisabled();
        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');
        await expect(page.locator('#public-key-textarea')).not.toHaveValue('', { timeout: 30000 });

        const [inspector] = await Promise.all([
            context.waitForEvent('page'),
            page.click('#inspect-public-key-button'),
        ]);
        await expect(inspector.locator('.key-card h2')).toHaveText('<test@example.com>');
        await expect(inspector.locator('.key-status')).toHaveText('✅ Valid');
        expect(inspector.url()).not.toContain('#key=');
        await expect(page.locator('#private-key-textarea')).not.toHaveValue('');
    });

    test('copies the fingerprint without spaces', async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');
        await expect(page.locator('#public-key-textarea')).not.toHaveValue('', { timeout: 30000 });
        const publicKey = await page.inputValue('#public-key-textarea');

        await page.goto('/inspect-key.html');
        await page.fill('#key-input', publicKey);
        await page.click('#inspect-key-button');

        const shown = await page.locator('.key-fingerprint .key-mono').textContent();
        await page.click('.key-fingerprint button');
        await expect(page.locator('.key-fingerprint button')).toHaveText('Copied!');
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        expect(copied).toBe(shown.replace(/ /g, ''));
        expect(copied).toMatch(/^[0-9A-F]{40}$/);
    });

    test('explains that a valid key does not prove who owns it', async ({ page }) => {
        await page.goto('/inspect-key.html');
        const key = await page.evaluate(async () =>
            (await openpgp.generateKey({ userIDs: [{ email: 'test@example.com' }] })).publicKey);
        await page.fill('#key-input', key);
        await page.click('#inspect-key-button');
        await expect(page.locator('.key-status-note')).toContainText("doesn't prove who owns it");
    });

    test('reveals hidden direction characters in user IDs', async ({ page }) => {
        await page.goto('/inspect-key.html');
        const key = await page.evaluate(async () =>
            (await openpgp.generateKey({ userIDs: [{ name: 'Bank ‮moc.knab', email: 'attacker@evil.example' }] })).publicKey);
        await page.fill('#key-input', key);
        await page.click('#inspect-key-button');
        await expect(page.locator('.key-card h2')).toHaveText('Bank [U+202E]moc.knab <attacker@evil.example>');
        await expect(page.locator('.key-card .faq-warning')).toContainText('Hidden characters in the user ID');
    });

    test('shows an error for a malformed key link', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto('/inspect-key.html#key=%E0%A4%A');
        await expect(page.locator('#error-message')).toHaveText("This link doesn't contain a valid key.");
        expect(errors).toEqual([]);
    });

    test('FAQ shows the OpenPGP.js version actually in use', async ({ page }) => {
        await page.goto('/inspect-key.html');
        const libraryVersion = await page.evaluate(() => openpgp.config.versionString.replace('OpenPGP.js ', ''));

        await page.goto('/faq.html');
        await expect(page.locator('#openpgp-version')).toHaveText(libraryVersion);
        const jsonLd = await page.locator('script[type="application/ld+json"]').textContent();
        expect(jsonLd).toContain(`OpenPGP.js version ${libraryVersion}`);
    });

    test('shows error when inspecting something that is not a key', async ({ page }) => {
        await page.goto('/inspect-key.html');
        await page.fill('#key-input', 'hello world');
        await page.click('#inspect-key-button');

        await expect(page.locator('#error-message')).toContainText("This doesn't look like a PGP key");
        await expect(page.locator('.key-card')).toHaveCount(0);
    });

    test('shows the clipboard hint only after copying the private key', async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        const clipboardHint = page.locator('#clipboard-hint');

        await page.fill('#options-email', 'test@example.com');
        await page.click('#generate-keys-button');
        await expect(page.locator('#private-key-textarea')).not.toHaveValue('', { timeout: 30000 });

        await page.click('#copy-public-key-button');
        await expect(page.locator('#copy-public-key-button')).toHaveText('Copied!');
        await expect(clipboardHint).toBeHidden();

        await page.click('#copy-private-key-button');
        await expect(clipboardHint).toBeVisible();

        await page.click('#generate-keys-button');
        await expect(clipboardHint).toBeHidden();
    });

});
