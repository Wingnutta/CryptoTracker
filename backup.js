// Save the token list, order and time period to a file, or restore them from one.
(function () {
  const $ = id => document.getElementById(id);
  const dialog = $('backup'), fileInput = $('backup-file'), msg = $('backup-msg'), share = $('backup-share');

  function say(text, isError) {
    msg.textContent = text;
    msg.classList.toggle('error', !!isError);
  }

  function makeFile() {
    const d = new Date();
    const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    const data = { app: 'crypto-tracker', exportedAt: d.toISOString(), tokens, period };
    return new File([JSON.stringify(data, null, 2)], `crypto-backup-${day}.json`, { type: 'application/json' });
  }

  $('backup-open').onclick = () => { say(''); dialog.showModal(); };
  $('backup-close').onclick = () => dialog.close();

  $('backup-save').onclick = () => {
    const file = makeFile();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    say(`Saved as ${file.name} (check your Downloads).`);
  };

  // Share only appears if this phone can share files.
  try { share.hidden = !navigator.canShare?.({ files: [makeFile()] }); } catch {}
  share.onclick = async () => {
    try {
      await navigator.share({ files: [makeFile()], title: 'Crypto Tracker backup' });
      say('');
    } catch (e) {
      if (e.name !== 'AbortError') say('Could not share the backup. Try Save instead.', true);
    }
  };

  $('backup-restore').onclick = () => { say(''); fileInput.click(); };
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    fileInput.value = ''; // so the same file can be chosen again
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); } catch {}
    const text = v => typeof v === 'string' && v.length > 0 && v.length <= 60;
    if (data?.app !== 'crypto-tracker' || !Array.isArray(data.tokens) || !data.tokens.every(t => text(t?.id) && text(t?.name))) {
      say("That isn't a Crypto Tracker backup.", true);
      return;
    }
    const count = data.tokens.length;
    if (!confirm(`Restore ${count} token${count === 1 ? '' : 's'}? This replaces your current list.`)) return;
    try {
      localStorage.setItem('tokens', JSON.stringify(data.tokens.map(t => ({ id: t.id, name: t.name }))));
      if (typeof data.period === 'string') localStorage.setItem('period', data.period);
    } catch {
      say('Could not save on this phone.', true);
      return;
    }
    location.reload();
  };
})();
