const { invoke } = window.__TAURI__.core;
const list = document.getElementById('list'), note = document.getElementById('note');

function row(text = '') {
  const li = document.createElement('li'), input = document.createElement('input');
  input.value = text; input.maxLength = 90; input.placeholder = 'Viết gì đó thật ngọt…';
  input.setAttribute('aria-label', 'Lời nhắn');
  input.oninput = () => { note.textContent = 'Chưa lưu'; };
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) save(); };
  const show = Object.assign(document.createElement('button'), { textContent: 'Giơ thử' });
  show.onclick = () => { if (input.value.trim()) invoke('try_sign', { text: input.value }); };
  const del = Object.assign(document.createElement('button'), { textContent: 'Xoá' });
  del.onclick = () => { li.remove(); note.textContent = 'Chưa lưu'; };
  li.append(input, show, del); list.append(li);
  return input;
}

function fill(all) { list.replaceChildren(); all.forEach(row); }

async function save() {
  try {
    fill(await invoke('save_messages', { list: [...list.querySelectorAll('input')].map((i) => i.value) }));
    note.textContent = 'Đã lưu';
  } catch (e) { note.textContent = `Không lưu được: ${e}`; }
}

document.getElementById('add').onclick = () => { const i = row(); i.focus(); i.scrollIntoView(); };
document.getElementById('save').onclick = save;
fill(await invoke('get_messages'));
