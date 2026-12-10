(function () {
  'use strict';

  function formDialog(parent, label, fields, save, afterSave) {
    const button = document.createElement('button');
    button.className = 'btn ghost';
    button.type = 'button';
    button.textContent = label;
    parent.append(button);
    const dialog = document.createElement('dialog');
    const heading = document.createElement('h3');
    heading.textContent = label;
    const form = document.createElement('form');
    const inputs = {};
    for (const field of fields) {
      const wrapper = document.createElement('label');
      wrapper.textContent = field.label;
      const input = document.createElement('input');
      input.type = field.type || 'text';
      input.required = true;
      input.maxLength = field.maxLength;
      input.autocomplete = field.autocomplete || 'off';
      if (field.minLength) input.minLength = field.minLength;
      if (field.pattern) input.pattern = field.pattern;
      wrapper.append(input);
      inputs[field.name] = input;
      form.append(wrapper);
    }
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'btn primary';
    submit.textContent = 'Simpan';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn ghost';
    cancel.textContent = 'Tutup';
    cancel.onclick = () => dialog.close();
    dialog.addEventListener('close', () => { form.reset(); status.textContent = ''; });
    form.append(submit, cancel, status);
    dialog.append(heading, form);
    parent.append(dialog);
    button.onclick = () => dialog.showModal();
    form.onsubmit = async event => {
      event.preventDefault();
      submit.disabled = true;
      status.textContent = 'Menyimpan…';
      try {
        await save(Object.fromEntries(Object.entries(inputs).map(([key, input]) =>
          [key, input.type === 'password' ? input.value : input.value.trim()])));
        form.reset();
        status.textContent = 'Tersimpan.';
        afterSave?.();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    };
  }

  const adminMenu = document.querySelector('#adminSettingsPage .clean-menu');
  const studentMenu = document.querySelector('#studentSettingsPage .card');
  const passwordFields = [
    { name: 'currentPassword', label: 'Password sekarang', type: 'password', maxLength: 256, autocomplete: 'current-password' },
    { name: 'newPassword', label: 'Password baru', type: 'password', maxLength: 256, minLength: 12, autocomplete: 'new-password' }
  ];
  for (const menu of [adminMenu, studentMenu]) {
    formDialog(menu, 'Ganti password', passwordFields,
      fields => PakKomV25.request('session', { method: 'POST', input: { ...fields, action: 'change-password' } }));
  }
  for (const [resource, label, pattern] of [['classes', 'Simpan kelas', null], ['subjects', 'Simpan mata pelajaran', '[a-z0-9_]+']]) {
    formDialog(adminMenu, label, [
      { name: 'id', label: 'Kode', maxLength: 64, pattern },
      { name: 'name', label: 'Nama', maxLength: 160 }
    ], fields => PakKomV25.request(resource, { method: 'POST', input: fields }), () => location.reload());
  }
})();
