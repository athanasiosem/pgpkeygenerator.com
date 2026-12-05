const privateKeyTextarea = document.querySelector("#private-key-textarea");
const publicKeyTextarea = document.querySelector("#public-key-textarea");
const revocationCertificateTextarea = document.querySelector("#revocation-certificate-textarea");

const buttonGenerateKeys = document.querySelector("#generate-keys-button");
const optionsType = document.querySelector("#options-type");
const keySizeSelectHolder = document.querySelector("#key-size-select-holder");
const optionsKeySize = document.querySelector("#options-key-size");
const optionsName = document.querySelector("#options-name");
const optionsEmail = document.querySelector("#options-email");
const optionsPassphrase = document.querySelector("#options-passphrase");
const optionsExpirationTime = document.querySelector("#options-expiration");

const copyPrivateKeyButton = document.querySelector("#copy-private-key-button");
const copyPublicKeyButton = document.querySelector("#copy-public-key-button");
const copyRevocationCertificateButton = document.querySelector("#copy-revocation-certificate-button");

const downloadPrivateKeyButton = document.querySelector("#download-private-key-button");
const downloadPublicKeyButton = document.querySelector("#download-public-key-button");
const inspectPublicKeyButton = document.querySelector("#inspect-public-key-button");
const keysHolderParent = document.querySelector("#keys-holder-parent");
const downloadRevocationCertificateButton = document.querySelector("#download-revocation-certificate-button");
const errorMessage = document.querySelector("#error-message");
const privateKeyHint = document.querySelector("#private-key-hint");
const clipboardHint = document.querySelector("#clipboard-hint");

// The private key hint warns when the key was generated without a passphrase.
const PRIVATE_KEY_HINT = "Keep this secret. Never share it with anyone.";
const PRIVATE_KEY_HINT_NO_PASSPHRASE = "⚠️ No passphrase: anyone who gets a copy of this key can use it. Keep it secret.";
let generatingWithPassphrase = true;

const showError = (msg) => {
    errorMessage.textContent = msg;
    errorMessage.hidden = false;
};

const clearError = () => {
    errorMessage.hidden = true;
    errorMessage.textContent = "";
};

const downloadFile = (element) => {

    const textareaName = element.dataset.target;

    const link = document.createElement("a");
    const content = document.querySelector("#" + textareaName).value;
    const file = new Blob([content], { type: 'text/plain' });
    link.href = URL.createObjectURL(file);
    link.download = textareaName.replace("-textarea", "") + ".asc";
    link.click();
    URL.revokeObjectURL(link.href);
};

const copyToClipboard = (element) => {

    const textareaName = element.dataset.target;

    const textarea = document.querySelector("#" + textareaName);

    navigator.clipboard.writeText(textarea.value).then(() => {
        const originalText = element.innerText;
        element.innerText = "Copied!";
        if (element === copyPrivateKeyButton) clipboardHint.hidden = false;
        setTimeout(() => {
            element.innerText = originalText;
        }, 2000);
    }).catch(err => {
        console.error("Failed to copy: ", err);
        showError("Failed to copy to clipboard. Please copy the text manually.");
    });
}

const keyAlgorithmChanged = (element) => {

    if (element.value == "rsa") {
        keySizeSelectHolder.classList.remove("key-size-select-holder");
    } else {
        keySizeSelectHolder.classList.add("key-size-select-holder");
    }
};

// Disabling the focused Generate button makes the browser drop focus, so
// remember whether it had focus and give it back when generation finishes.
let generateButtonHadFocus = false;

const resetGenerateButton = () => {
    buttonGenerateKeys.disabled = false;
    buttonGenerateKeys.innerText = "Generate keys";
    if (generateButtonHadFocus) {
        generateButtonHadFocus = false;
        buttonGenerateKeys.focus({ preventScroll: true });
    }
};

const worker = new Worker("worker.js");

worker.onerror = (error) => {
    console.error("Worker error:", error);
    showError("An error occurred with the background worker. Please reload the page.");
    resetGenerateButton();
    settleMcpCall(new Error("An error occurred with the background worker."));
};

// Pending resolver for MCP tool calls that need to await key generation
let _mcpPendingResolve = null;
let _mcpPendingReject = null;

// Settles the pending MCP tool call (if any): rejects when given an Error, resolves otherwise.
const settleMcpCall = (errorOrResult) => {
    const resolve = _mcpPendingResolve;
    const reject = _mcpPendingReject;
    _mcpPendingResolve = null;
    _mcpPendingReject = null;
    if (errorOrResult instanceof Error) {
        if (reject) reject(errorOrResult);
    } else if (resolve) {
        resolve(errorOrResult);
    }
};

worker.onmessage = async function handleMessageFromMain(msg) {

    if (msg.data.error) {
        if (_mcpPendingReject) {
            settleMcpCall(new Error(msg.data.error));
        } else {
            showError("Error generating keys: " + msg.data.error);
        }
        resetGenerateButton();
        return;
    }

    privateKeyTextarea.value = msg.data.privateKey;
    publicKeyTextarea.value = msg.data.publicKey;
    revocationCertificateTextarea.value = msg.data.revocationCertificate;

    privateKeyHint.textContent = generatingWithPassphrase ? PRIVATE_KEY_HINT : PRIVATE_KEY_HINT_NO_PASSPHRASE;
    privateKeyHint.classList.toggle("key-hint-warning", !generatingWithPassphrase);

    copyPrivateKeyButton.classList.add("copy-button");
    copyPublicKeyButton.classList.add("copy-button");
    inspectPublicKeyButton.classList.add("copy-button");
    copyRevocationCertificateButton.classList.add("copy-button");

    downloadPrivateKeyButton.classList.add("download-button");
    downloadPublicKeyButton.classList.add("download-button");
    downloadRevocationCertificateButton.classList.add("download-button");

    copyPrivateKeyButton.disabled = false;
    copyPublicKeyButton.disabled = false;
    inspectPublicKeyButton.disabled = false;
    copyRevocationCertificateButton.disabled = false;

    downloadPrivateKeyButton.disabled = false;
    downloadPublicKeyButton.disabled = false;
    downloadRevocationCertificateButton.disabled = false;

    privateKeyTextarea.disabled = false;
    publicKeyTextarea.disabled = false;
    revocationCertificateTextarea.disabled = false;

    resetGenerateButton();

    // On phones the keys card is hidden until there are keys (see .keys-empty in style.css).
    // Show it, and the first time scroll it into view, because it appears below the form.
    if (keysHolderParent.classList.contains("keys-empty")) {
        keysHolderParent.classList.remove("keys-empty");
        if (window.matchMedia("(max-width: 768px)").matches) {
            const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            keysHolderParent.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        }
    }

    // Resolve MCP tool call if one is pending
    settleMcpCall({
        privateKey: msg.data.privateKey,
        publicKey: msg.data.publicKey,
        revocationCertificate: msg.data.revocationCertificate
    });
};

const generateKeys = () => {

    const optionsTypeValue = optionsType.value;
    const optionsKeySizeValue = optionsKeySize.value;
    const optionsNameValue = optionsName.value.trim();
    const optionsEmailValue = optionsEmail.value.trim();
    const optionsPassphraseValue = optionsPassphrase.value;
    const optionsExpirationTimeValue = optionsExpirationTime.value;

    const optionsObject = {
        optionsTypeValue,
        optionsKeySizeValue, optionsNameValue,
        optionsEmailValue, optionsPassphraseValue,
        optionsExpirationTimeValue
    };

    // The email is required: it identifies the key owner in the user ID.
    if (optionsEmailValue === "") {
        showError("Please enter your email address.");
        return false;
    }

    if (!optionsEmail.checkValidity()) {
        showError("Please enter a valid email address.");
        return false;
    }

    clearError();

    generatingWithPassphrase = optionsPassphraseValue !== "";
    clipboardHint.hidden = true;

    copyPrivateKeyButton.classList.remove("copy-button");
    copyPublicKeyButton.classList.remove("copy-button");
    inspectPublicKeyButton.classList.remove("copy-button");
    copyRevocationCertificateButton.classList.remove("copy-button");

    downloadPrivateKeyButton.classList.remove("download-button");
    downloadPublicKeyButton.classList.remove("download-button");
    downloadRevocationCertificateButton.classList.remove("download-button");

    generateButtonHadFocus = document.activeElement === buttonGenerateKeys;
    buttonGenerateKeys.disabled = true;
    buttonGenerateKeys.innerText = "Generating...";

    copyPrivateKeyButton.disabled = true;
    copyPublicKeyButton.disabled = true;
    inspectPublicKeyButton.disabled = true;
    copyRevocationCertificateButton.disabled = true;
    downloadPrivateKeyButton.disabled = true;
    downloadPublicKeyButton.disabled = true;
    downloadRevocationCertificateButton.disabled = true;

    worker.postMessage(optionsObject);
    return true;

};

// ── Event listeners ────────────────────────────────────────────────────────
buttonGenerateKeys.addEventListener("click", () => { generateKeys(); });
optionsType.addEventListener("change", function () { keyAlgorithmChanged(this); });

copyPrivateKeyButton.addEventListener("click", function () { copyToClipboard(this); });
copyPublicKeyButton.addEventListener("click", function () { copyToClipboard(this); });
// Opens the inspector in a new tab, so the generated keys stay on this page. The public key
// travels in the URL fragment, which is never sent to any server.
inspectPublicKeyButton.addEventListener("click", function () {
    window.open("inspect-key.html#key=" + encodeURIComponent(publicKeyTextarea.value), "_blank", "noopener");
});
copyRevocationCertificateButton.addEventListener("click", function () { copyToClipboard(this); });

downloadPrivateKeyButton.addEventListener("click", function () { downloadFile(this); });
downloadPublicKeyButton.addEventListener("click", function () { downloadFile(this); });
downloadRevocationCertificateButton.addEventListener("click", function () { downloadFile(this); });

optionsEmail.addEventListener("input", clearError);

// ── WebMCP (document.modelContext) ─────────────────────────────────────────
// Registers a generate_pgp_keys tool so in-browser AI agents can call it.
// Spec: https://webmachinelearning.github.io/webmcp/ — the API lives on
// document.modelContext; navigator.modelContext is the legacy location used by
// early Chrome Canary builds and is kept as a fallback.
// Gracefully does nothing on browsers that don't support the API yet.
const modelContext =
    (typeof document !== 'undefined' && document.modelContext) ||
    (typeof navigator !== 'undefined' && navigator.modelContext) ||
    null;

if (modelContext && typeof modelContext.registerTool === 'function') {
    const registration = modelContext.registerTool({
        name: 'generate_pgp_keys',
        title: 'Generate PGP keys',
        description: 'Generate a PGP key pair (private key, public key, and revocation certificate) using OpenPGP.js. All computation happens client-side in the browser. The result includes the private key: treat it as a secret and do not store or share it.',
        inputSchema: {
            type: 'object',
            properties: {
                name: {
                    type: 'string',
                    description: 'Optional full name for the PGP user ID (e.g. "Alice Smith"). Omit to generate a key with only an email address.'
                },
                email: {
                    type: 'string',
                    description: 'Email address for the PGP user ID (e.g. "alice@example.com")'
                },
                type: {
                    type: 'string',
                    enum: ['ecc', 'rsa'],
                    description: 'Key algorithm. "ecc" uses Curve25519 (modern, fast, recommended). "rsa" uses RSA. Defaults to "ecc".'
                },
                keySize: {
                    type: 'number',
                    enum: [2048, 4096],
                    description: 'RSA key size in bits. Only used when type is "rsa". Defaults to 4096.'
                },
                passphrase: {
                    type: 'string',
                    description: 'Optional passphrase to protect the private key. Leave empty for no passphrase.'
                },
                expirationTime: {
                    type: 'number',
                    description: 'Key expiration time in seconds from now. Use 0 for no expiration. Common values: 31536000 (1 year), 63072000 (2 years). Defaults to 0.'
                }
            },
            required: ['email']
        },
        annotations: {
            readOnlyHint: false,
            consequentialHint: false,
            untrustedContentHint: false
        },
        execute: async (args, options) => {
            const signal = options && options.signal;
            if (signal && signal.aborted) {
                throw new DOMException('Key generation was cancelled.', 'AbortError');
            }
            if (_mcpPendingResolve || buttonGenerateKeys.disabled) {
                throw new Error('Key generation is already in progress. Try again when it finishes.');
            }

            const {
                name,
                email,
                type = 'ecc',
                keySize = 4096,
                passphrase = '',
                expirationTime = 0
            } = args || {};

            // Populate the form fields so the UI reflects the generation
            optionsName.value = name || '';
            optionsEmail.value = email || '';
            optionsType.value = type;
            keyAlgorithmChanged(optionsType);
            optionsKeySize.value = String(keySize);
            optionsPassphrase.value = passphrase;
            optionsExpirationTime.value = String(expirationTime);

            // Trigger key generation and await the worker result via Promise
            const result = await new Promise((resolve, reject) => {
                _mcpPendingResolve = resolve;
                _mcpPendingReject = reject;
                if (signal) {
                    signal.addEventListener('abort', () => {
                        if (_mcpPendingReject === reject) {
                            settleMcpCall(new DOMException('Key generation was cancelled.', 'AbortError'));
                        }
                    }, { once: true });
                }
                if (!generateKeys()) {
                    settleMcpCall(new Error('Invalid email address: ' + JSON.stringify(email)));
                }
            });

            return {
                content: [{
                    type: 'text',
                    text: [
                        '=== Private Key ===',
                        result.privateKey,
                        '',
                        '=== Public Key ===',
                        result.publicKey,
                        '',
                        '=== Revocation Certificate ===',
                        result.revocationCertificate
                    ].join('\n')
                }]
            };
        }
    });

    // registerTool() returns a Promise in the current spec (undefined in older builds)
    if (registration && typeof registration.catch === 'function') {
        registration.catch((error) => {
            console.warn('WebMCP: failed to register generate_pgp_keys tool:', error);
        });
    }
}
