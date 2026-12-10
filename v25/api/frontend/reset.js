const form = document.getElementById('reset');
const statusLine = document.getElementById('status');
const token = new URLSearchParams(location.search).get('token');
history.replaceState(null, '', location.pathname);
if (!token) {
  form.querySelector('button').disabled = true;
  statusLine.textContent = 'Tautan reset tidak valid atau kedaluwarsa.';
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    await PakKomV25.request('session', { method: 'POST', input: {
      action: 'reset', token, password: form.elements.password.value
    } });
    await PakKomCache.clear();
    location.assign('/');
  } catch (error) {
    statusLine.textContent = error.message;
    button.disabled = false;
  }
});
