const form = document.getElementById('verification');
const statusLine = document.getElementById('status');
const submit = form.querySelector('button[type="submit"]');
const resend = document.getElementById('resend');
const storageKey = 'pakkom-v25-verification-retry';
const resendLabel = resend.textContent;
const cooldownSeconds = 60;
let busy = false;
let retryAt = 0;
let timer;

try {
  retryAt = Math.min(Number(sessionStorage.getItem(storageKey)) || 0, Date.now() + cooldownSeconds * 1000);
} catch {}

function renderButtons() {
  clearTimeout(timer);
  const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
  submit.disabled = busy;
  resend.disabled = busy || remaining > 0;
  resend.textContent = remaining ? resendLabel + ' (' + remaining + ' dtk)' : resendLabel;
  if (remaining) timer = setTimeout(renderButtons, 1000);
}

function startCooldown() {
  retryAt = Date.now() + cooldownSeconds * 1000;
  try { sessionStorage.setItem(storageKey, String(retryAt)); } catch {}
}

async function verifyEmail(sendCode) {
  if (busy || (sendCode && Date.now() < retryAt) || !form.elements.email.reportValidity()) return;
  busy = true;
  renderButtons();
  statusLine.textContent = sendCode ? 'Meminta kode…' : 'Memeriksa kode…';
  try {
    const body = { action: sendCode ? 'send-email-verification' : 'verify-email', email: form.elements.email.value.trim() };
    if (!sendCode) body.otp = form.elements.otp.value.trim();
    const response = await fetch('/api/v1/session', {
      method: 'POST', cache: 'no-store', credentials: 'omit',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    if (!response.ok) {
      if (sendCode && response.status === 429) startCooldown();
      statusLine.textContent = response.status === 429 ? 'Terlalu banyak percobaan. Coba lagi nanti.'
        : response.status === 400 ? 'Kode salah atau kedaluwarsa.' : 'Layanan verifikasi belum tersedia.';
      return;
    }
    if (sendCode) {
      startCooldown();
      statusLine.textContent = 'Jika akun terdaftar, periksa inbox untuk kode terbaru.';
      form.elements.otp.focus();
    } else {
      form.elements.otp.value = '';
      statusLine.textContent = 'Email terverifikasi. Kembali ke halaman masuk untuk login.';
    }
  } catch {
    statusLine.textContent = 'Koneksi terputus. Coba lagi.';
  } finally {
    busy = false;
    renderButtons();
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  verifyEmail(false);
});
resend.addEventListener('click', () => verifyEmail(true));
renderButtons();
