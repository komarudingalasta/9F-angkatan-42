const form = document.getElementById('verification');
const statusLine = document.getElementById('status');
const submit = form.querySelector('button[type="submit"]');
const resend = document.getElementById('resend');

async function verifyEmail(sendCode) {
  if (!form.elements.email.reportValidity()) return;
  submit.disabled = true;
  resend.disabled = true;
  statusLine.textContent = sendCode ? 'Meminta kode…' : 'Memeriksa kode…';
  try {
    const body = { action: sendCode ? 'send-email-verification' : 'verify-email', email: form.elements.email.value.trim() };
    if (!sendCode) body.otp = form.elements.otp.value.trim();
    const response = await fetch('/api/v1/session', {
      method: 'POST', cache: 'no-store', credentials: 'omit',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    if (!response.ok) {
      statusLine.textContent = response.status === 429 ? 'Terlalu banyak percobaan. Coba lagi nanti.'
        : response.status === 400 ? 'Kode salah atau kedaluwarsa.' : 'Layanan verifikasi belum tersedia.';
      return;
    }
    if (sendCode) {
      statusLine.textContent = 'Jika akun terdaftar, periksa inbox untuk kode terbaru.';
      form.elements.otp.focus();
    } else {
      form.elements.otp.value = '';
      statusLine.textContent = 'Email terverifikasi. Anda dapat menutup halaman ini.';
    }
  } catch {
    statusLine.textContent = 'Koneksi terputus. Coba lagi.';
  } finally {
    submit.disabled = false;
    resend.disabled = false;
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  verifyEmail(false);
});
resend.addEventListener('click', () => verifyEmail(true));
