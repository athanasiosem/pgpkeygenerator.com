// Inspect a PGP public key: reads the key with the self-hosted OpenPGP.js (loaded before this file)
// and shows who it belongs to, its fingerprint, algorithm, dates, status and subkeys.
// Everything runs in the browser; the key is never sent anywhere.

const keyInput = document.querySelector("#key-input");
const keyFile = document.querySelector("#key-file");
const inspectButton = document.querySelector("#inspect-key-button");
const openFileButton = document.querySelector("#open-file-button");
const errorMessage = document.querySelector("#error-message");
const results = document.querySelector("#key-results");

const MAX_INPUT_BYTES = 1024 * 1024;

const ALGORITHM_NAMES = {
    rsaEncryptSign: "RSA", rsaEncrypt: "RSA", rsaSign: "RSA",
    dsa: "DSA", elgamal: "ElGamal",
    ecdsa: "ECDSA", eddsaLegacy: "EdDSA", ecdh: "ECDH",
    ed25519: "Ed25519", ed448: "Ed448", x25519: "X25519", x448: "X448"
};

const CURVE_NAMES = {
    ed25519Legacy: "Ed25519", curve25519Legacy: "Curve25519",
    nistP256: "NIST P-256", nistP384: "NIST P-384", nistP521: "NIST P-521",
    secp256k1: "secp256k1",
    brainpoolP256r1: "Brainpool P-256", brainpoolP384r1: "Brainpool P-384", brainpoolP512r1: "Brainpool P-512"
};

const WHOLE_KEY_UNUSABLE = {
    revoked: "⛔ Not usable: the whole key is revoked",
    expired: "⌛ Not usable: the whole key has expired",
    invalid: "⚠️ Not usable: the main key is not valid"
};

const showError = (msg) => {
    errorMessage.textContent = msg;
    errorMessage.hidden = false;
};

const clearError = () => {
    errorMessage.hidden = true;
    errorMessage.textContent = "";
};

// Small DOM helper: builds elements with textContent only (never innerHTML).
const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

// Dates are in the visitor's time zone, so the zone is shown (for example "EET" or "GMT+2").
const formatDate = (date) =>
    date.toLocaleString("en-GB", {
        day: "numeric", month: "long", year: "numeric",
        hour: "2-digit", minute: "2-digit", timeZoneName: "short"
    });

const formatExpiry = (expiry) => {
    if (expiry === Infinity) return "Never";
    if (expiry instanceof Date) return formatDate(expiry);
    return "Unknown";
};

const formatFingerprint = (hex) => hex.toUpperCase().match(/.{1,4}/g).join(" ");

const formatAlgorithm = ({ algorithm, bits, curve }) => {
    const name = ALGORITHM_NAMES[algorithm] || algorithm;
    if (bits) return `${name}, ${bits} bits`;
    if (curve) return `${name} (${CURVE_NAMES[curve] || curve})`;
    return name;
};

const formatUsage = (flags) => {
    if (flags === undefined) return "Not specified";
    const f = openpgp.enums.keyFlags;
    const uses = [];
    if (flags & f.certifyKeys) uses.push("Certifying keys");
    if (flags & f.signData) uses.push("Signing");
    if (flags & (f.encryptCommunication | f.encryptStorage)) uses.push("Encryption");
    if (flags & f.authentication) uses.push("Authentication");
    return uses.length ? uses.join(", ") : "Not specified";
};

const latestSignature = (signatures) =>
    signatures.reduce((latest, sig) => (!latest || sig.created > latest.created ? sig : latest), null);

// Returns { text, kind } where kind is valid, expired, revoked or invalid.
const statusOf = async (isRevoked, expiry, verify) => {
    if (isRevoked) return { text: "⛔ Revoked", kind: "revoked" };
    if (expiry instanceof Date && expiry < new Date()) {
        return { text: `⌛ Expired on ${formatDate(expiry)}`, kind: "expired" };
    }
    try {
        await verify();
        return { text: "✅ Valid", kind: "valid" };
    } catch (error) {
        return { text: `⚠️ Not valid: ${error.message}`, kind: "invalid" };
    }
};

const safely = async (fn, fallback) => {
    try {
        return await fn();
    } catch {
        return fallback;
    }
};

const addDetail = (list, label, value, className) => {
    list.append(el("dt", null, label), el("dd", className, value));
};

// The fingerprint, shown in groups of four, with a button that copies it without spaces
// (the form key servers and gpg accept).
const fingerprintWithCopy = (hex) => {
    const dd = el("dd", "key-fingerprint");
    const button = el("button", "small-button", "Copy");
    button.type = "button";
    button.setAttribute("aria-label", "Copy fingerprint");
    button.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(hex.toUpperCase());
            button.textContent = "Copied!";
            setTimeout(() => { button.textContent = "Copy"; }, 2000);
        } catch {
            showError("Failed to copy the fingerprint. Please copy it manually.");
        }
    });
    dd.append(el("span", "key-mono", formatFingerprint(hex)), button);
    return dd;
};

// Invisible characters that can disguise a user ID: text-direction controls (which can make
// "moc.knab" read as "bank.com"), zero-width characters and other control characters.
const HIDDEN_CHARS = /[\u0000-\u001F\u007F-\u009F؜​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;

// Shows each hidden character as a visible marker such as [U+202E].
const revealHidden = (text) =>
    text.replace(HIDDEN_CHARS, (c) => `[U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}]`);

const renderKey = async (key, index, total) => {
    const card = el("div", "faq-card faq-item key-card");
    const wasPrivate = key.isPrivate();
    if (wasPrivate) key = key.toPublic();

    const primaryUser = await safely(() => key.getPrimaryUser(null), null);
    const userIDs = key.users.filter((u) => u.userID).map((u) => u.userID.userID);
    const title = revealHidden(primaryUser?.user.userID?.userID || userIDs[0] || "Key without a user ID");
    card.append(el("h2", null, total > 1 ? `${index + 1}. ${title}` : title));
    const hasHiddenChars = userIDs.some((id) => revealHidden(id) !== id);

    const expiry = await safely(() => key.getExpirationTime(), null);
    const revoked = await safely(() => key.isRevoked(), false);
    const status = await statusOf(revoked, expiry, () => key.verifyPrimaryKey());
    card.append(el("p", `key-status key-status-${status.kind}`, status.text));
    if (status.kind === "valid") {
        card.append(el("p", "key-status-note",
            "Valid means the key is intact and not expired or revoked. It doesn't prove who owns it: " +
            "compare the fingerprint with the owner, in person or over the phone."));
    }

    if (hasHiddenChars) {
        const alert = el("div", "faq-alert faq-warning");
        alert.append(el("strong", null, "⚠️ Hidden characters in the user ID."),
            " They are shown as [U+…] markers. Hidden characters can make a name or email address look " +
            "like someone else's. Be careful with this key.");
        card.append(alert);
    }

    if (wasPrivate) {
        const alert = el("div", "faq-alert faq-warning");
        alert.append(el("strong", null, "⚠️ This is a private key."),
            " Never share it. Only its public part is shown below.");
        card.append(alert);
    }

    const details = el("dl", "key-details");
    details.append(el("dt", null, "Fingerprint"), fingerprintWithCopy(key.getFingerprint()));
    addDetail(details, "Key ID", key.getKeyID().toHex().toUpperCase(), "key-mono");
    addDetail(details, "Algorithm", formatAlgorithm(key.getAlgorithmInfo()));
    addDetail(details, "Created", formatDate(key.getCreationTime()));
    addDetail(details, "Expires", formatExpiry(expiry));
    addDetail(details, "Used for", formatUsage(primaryUser?.selfCertification.keyFlags?.[0]));
    const canEncrypt = await safely(async () => { await key.getEncryptionKey(); return true; }, false);
    addDetail(details, "Can receive encrypted messages", canEncrypt ? "Yes" : "No");
    addDetail(details, "Key version", String(key.keyPacket.version));
    card.append(details);

    if (userIDs.length > 1) {
        card.append(el("h3", null, "User IDs"));
        const list = el("ul");
        userIDs.forEach((id) => list.append(el("li", null, revealHidden(id))));
        card.append(list);
    }

    if (key.subkeys.length) {
        card.append(el("h3", null, key.subkeys.length > 1 ? "Subkeys" : "Subkey"));
        for (const subkey of key.subkeys) {
            const subExpiry = await safely(() => subkey.getExpirationTime(null), null);
            const subRevoked = await safely(() => subkey.isRevoked(null, null, new Date()), false);
            // A subkey cannot be used if the whole key is revoked, expired or not valid.
            const subStatus = status.kind === "valid"
                ? await statusOf(subRevoked, subExpiry, () => subkey.verify())
                : { text: WHOLE_KEY_UNUSABLE[status.kind], kind: status.kind };
            const binding = latestSignature(subkey.bindingSignatures);

            const sub = el("dl", "key-details key-subkey");
            addDetail(sub, "Key ID", subkey.getKeyID().toHex().toUpperCase(), "key-mono");
            addDetail(sub, "Algorithm", formatAlgorithm(subkey.getAlgorithmInfo()));
            addDetail(sub, "Used for", formatUsage(binding?.keyFlags?.[0]));
            addDetail(sub, "Created", formatDate(subkey.getCreationTime()));
            addDetail(sub, "Expires", formatExpiry(subExpiry));
            addDetail(sub, "Status", subStatus.text, `key-status-${subStatus.kind}`);
            card.append(sub);
        }
    }

    return card;
};

const inspect = async (keys) => {
    results.replaceChildren();
    const cards = [];
    for (const [i, key] of keys.entries()) cards.push(await renderKey(key, i, keys.length));
    results.replaceChildren(...cards);
};

const friendlyReadError = (text) => {
    if (/revocation certificate/i.test(text)) {
        return "This is a revocation certificate, not a key. Paste a public key instead.";
    }
    if (/BEGIN PGP MESSAGE|BEGIN PGP SIGNED MESSAGE|BEGIN PGP SIGNATURE/.test(text)) {
        return "This is a PGP message or signature, not a key. Paste a public key instead.";
    }
    return "This doesn't look like a PGP key. Paste the whole key, including the -----BEGIN PGP PUBLIC KEY BLOCK----- and -----END PGP PUBLIC KEY BLOCK----- lines.";
};

// Splits pasted text into armored key blocks. It scans the text once, so even junk such as
// thousands of BEGIN lines with no END is handled quickly. Falls back to the whole text.
const splitKeyBlocks = (text) => {
    const blocks = [];
    const begin = /-----BEGIN PGP (PUBLIC|PRIVATE) KEY BLOCK-----/g;
    let match;
    while ((match = begin.exec(text))) {
        const end = `-----END PGP ${match[1]} KEY BLOCK-----`;
        const endAt = text.indexOf(end, match.index);
        if (endAt === -1) break;
        blocks.push(text.slice(match.index, endAt + end.length));
        begin.lastIndex = endAt + end.length;
    }
    return blocks.length ? blocks : [text];
};

const inspectText = async () => {
    clearError();
    const text = keyInput.value.trim();
    if (text === "") {
        results.replaceChildren();
        showError("Please paste a public key.");
        return;
    }
    if (text.length > MAX_INPUT_BYTES) {
        results.replaceChildren();
        showError("This is too large to be a PGP key.");
        return;
    }
    // Several pasted key blocks are read one by one; a single block may itself hold several keys.
    const blocks = splitKeyBlocks(text);
    try {
        const keys = [];
        for (const block of blocks) keys.push(...await openpgp.readKeys({ armoredKeys: block }));
        await inspect(keys);
    } catch {
        results.replaceChildren();
        showError(friendlyReadError(text));
    }
};

const inspectFile = async (file) => {
    clearError();
    if (file.size > MAX_INPUT_BYTES) {
        results.replaceChildren();
        showError("This file is too large to be a PGP key.");
        return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    if (text.includes("-----BEGIN PGP")) {
        keyInput.value = text;
        await inspectText();
        return;
    }
    // Binary key file (for example a .gpg export).
    try {
        const keys = await openpgp.readKeys({ binaryKeys: bytes });
        keyInput.value = keys.map((key) => key.toPublic().armor()).join("\n");
        await inspect(keys);
    } catch {
        keyInput.value = "";
        results.replaceChildren();
        showError("This file doesn't contain a PGP key.");
    }
};

inspectButton.addEventListener("click", inspectText);
openFileButton.addEventListener("click", () => keyFile.click());
keyFile.addEventListener("change", () => {
    if (keyFile.files[0]) inspectFile(keyFile.files[0]);
    keyFile.value = "";
});
keyInput.addEventListener("input", clearError);

// The home page's Inspect button opens this page with the public key in the URL fragment.
// Read it, remove it from the address bar, and inspect it.
if (location.hash.startsWith("#key=")) {
    let linkedKey = null;
    try {
        linkedKey = decodeURIComponent(location.hash.slice(5));
    } catch {
        showError("This link doesn't contain a valid key.");
    }
    history.replaceState(null, "", location.pathname);
    if (linkedKey !== null) {
        keyInput.value = linkedKey;
        inspectText();
    }
}
