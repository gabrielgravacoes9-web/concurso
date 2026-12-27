const $ = id => document.getElementById(id);
const cfg = window.CONTEST_CONFIG || {};
const shared = Boolean(cfg.supabaseUrl && cfg.supabaseKey);
const base = (cfg.supabaseUrl || '').replace(/\/$/, '');
const storeKey = 'texture-contest-v1';
let session, snapshot, imageData = '', classifier, busy = false;
const status = message => { $('status').textContent = message; };
const readLocal = () => {
  let data = JSON.parse(localStorage.getItem(storeKey) || 'null');
  if (!data) {
    data = { ends: Date.now() + 7 * 86400000, entries: [], vote: null };
    localStorage.setItem(storeKey, JSON.stringify(data));
  }
  return data;
};
const saveLocal = data => localStorage.setItem(storeKey, JSON.stringify(data));
async function request(path, body, token) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { apikey: cfg.supabaseKey, 'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body)
  });
  const raw = await res.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* Resposta sem JSON. */ }
  if (!res.ok) throw new Error(data?.message || data?.msg || data?.error_description || 'Falha na conexão.');
  return data;
}
async function login() {
  if (session && session.expires_at * 1000 > Date.now() + 60000) return session.access_token;
  const key = 'texture-session-' + base;
  if (!session) {
    try { session = JSON.parse(localStorage.getItem(key) || 'null'); } catch { session = null; }
  }
  if (session && session.expires_at * 1000 <= Date.now() + 60000) {
    session = await request('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token });
  } else if (!session) {
    session = await request('/auth/v1/signup', {});
  }
  if (!session.access_token) throw new Error('Não foi possível iniciar a sessão.');
  session.expires_at ||= Math.floor(Date.now() / 1000) + session.expires_in;
  localStorage.setItem(key, JSON.stringify(session));
  return session.access_token;
}
async function rpc(name, body = {}, token) {
  return request('/rest/v1/rpc/' + name, body, token);
}
async function refresh() {
  if (shared) {
    let token;
    try { token = await login(); } catch { /* Leitura pública continua disponível. */ }
    snapshot = await rpc('texture_snapshot', {}, token);
  } else {
    const d = readLocal();
    snapshot = { ends: new Date(d.ends).toISOString(), now: new Date().toISOString(),
      vote: d.vote, entries: d.entries };
  }
  render();
}
let offset = 0, checkingResult = false, finalConfirmed = false;
function render() {
  offset = Date.parse(snapshot.now) - Date.now();
  finalConfirmed = Date.parse(snapshot.now) >= Date.parse(snapshot.ends);
  const gallery = $('gallery');
  gallery.replaceChildren();
  const entries = [...snapshot.entries].sort((a,b) => b.votes-a.votes || a.order-b.order);
  if (!entries.length) gallery.textContent = 'Ainda não há criações aprovadas.';
  for (const entry of entries) {
    const card = document.createElement('article'); card.className = 'card';
    const img = document.createElement('img'); img.src = entry.image; img.alt = 'Criação enviada';
    const title = document.createElement('h3'); title.textContent = entry.name;
    const count = document.createElement('p'); count.textContent = entry.votes + ' voto(s)';
    const button = document.createElement('button');
    button.textContent = snapshot.vote === entry.id ? 'Seu voto' : 'Votar';
    button.disabled = Boolean(snapshot.vote);
    button.onclick = () => vote(entry.id);
    card.append(img, title, count, button); gallery.append(card);
  }
  tick();
}
function tick() {
  if (!snapshot) return;
  const ms = Date.parse(snapshot.ends) - (Date.now() + offset);
  if (ms <= 0) {
    if (shared && !finalConfirmed) {
      $('clock').textContent = 'Confirmando resultado…';
      if (!checkingResult) {
        checkingResult = true;
        refresh().catch(() => { $('clock').textContent = 'Reconectando…'; })
          .finally(() => { checkingResult = false; });
      }
      return;
    }
    $('main').hidden = true; $('result').hidden = false;
    const entries = [...snapshot.entries].sort((a,b) => b.votes-a.votes || a.order-b.order);
    const winner = entries[0];
    $('winnerTitle').textContent = winner && winner.votes > 0 ? winner.name : 'Sem vencedor';
    $('winnerImage').hidden = !(winner && winner.votes > 0);
    if (winner && winner.votes > 0) $('winnerImage').src = winner.image;
    $('winnerVotes').textContent = winner && winner.votes > 0
      ? winner.votes + ' voto(s)' + (entries[1]?.votes === winner.votes ? ' · Empate: venceu a inscrição mais antiga.' : '') : 'Nenhum voto registrado.';
    return;
  }
  const s = Math.floor(ms / 1000);
  $('clock').textContent = Math.floor(s/86400) + 'd ' +
    [Math.floor(s/3600)%24, Math.floor(s/60)%60, s%60].map(n => String(n).padStart(2,'0')).join(':');
}
async function vote(id) {
  if (busy) return;
  busy = true;
  try {
    if (shared) await rpc('texture_vote', { p_entry: id }, await login());
    else {
      const d = readLocal();
      if (Date.now() >= d.ends || d.vote) throw new Error('Votação encerrada ou voto já registrado.');
      const e = d.entries.find(x => x.id === id);
      if (!e) throw new Error('Criação não encontrada.');
      e.votes++; d.vote = id; saveLocal(d);
    }
    await refresh(); status('Voto registrado.');
  } catch (e) { status(e.message); }
  finally { busy = false; }
}
let selectedFile, selectionVersion = 0, scanState = 'idle';
$('file').addEventListener('change', async () => {
  const version = ++selectionVersion;
  scanState = 'idle'; $('scanStatus').textContent = '';
  selectedFile = null; imageData = ''; $('preview').hidden = true;
  const file = $('file').files[0];
  if (!file) return;
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5*1024*1024) {
    status('Escolha uma imagem PNG, JPEG ou WebP de até 5 MB.'); $('file').value = ''; return;
  }
  try {
    const bitmap = await createImageBitmap(file);
    if (version !== selectionVersion) { bitmap.close(); return; }
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width*scale));
    canvas.height = Math.max(1, Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height); bitmap.close();
    const png = canvas.toDataURL('image/png');
    if (png.length > 1400000) throw new Error('Imagem muito detalhada. Reduza a resolução.');
    imageData = png; selectedFile = file;
    $('preview').src = png; $('preview').hidden = false; status('');
    scanState = 'loading';
    $('scanStatus').textContent = 'Triagem automática em segundo plano. Você já pode enviar.';
    const scanImage = new Image();
    scanImage.src = png;
    scanImage.decode().then(() => moderate(scanImage)).then(flagged => {
      if (version !== selectionVersion) return;
      scanState = flagged ? 'flagged' : 'clear';
      $('scanStatus').textContent = flagged ? 'Imagem sinalizada pela triagem. Escolha outra criação.' : 'Triagem concluída.';
    }).catch(() => {
      if (version !== selectionVersion) return;
      scanState = 'unavailable';
      $('scanStatus').textContent = 'Triagem indisponível. Você pode enviar para revisão manual.';
    });
  } catch (e) { status(e.message || 'Imagem inválida.'); }
});
async function moderate(img) {
  // Triagem auxiliar no navegador. Toda inscrição compartilhada exige aprovação humana.
  if (!classifier) classifier = (async () => {
    const tf = await import('https://esm.sh/@tensorflow/tfjs@4.22.0');
    const nsfw = await import('https://esm.sh/nsfwjs@2.4.2?deps=@tensorflow/tfjs@4.22.0');
    await tf.ready();
    return nsfw.load();
  })().catch(e => { classifier = null; throw e; });
  const model = await classifier;
  const predictions = await model.classify(img);
  return predictions.filter(p => ['Porn','Hentai','Sexy'].includes(p.className))
    .reduce((sum,p) => sum+p.probability, 0) >= 0.65;
}
$('entryForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !selectedFile || !imageData) { status('Selecione uma imagem válida.'); return; }
  const name = $('name').value.trim();
  if (!name) { status('Informe um nome.'); return; }
  busy = true; $('submit').disabled = true;
  try {
    if (scanState === 'flagged') throw new Error('A triagem sinalizou a imagem. Escolha outra criação adequada ao concurso.');
    status('Enviando…');
    if (shared) {
      await rpc('texture_submit', { p_name: name, p_image: imageData }, await login());
    } else {
      const d = readLocal();
      if (Date.now() >= d.ends) throw new Error('Concurso encerrado.');
      d.entries.push({ id: crypto.randomUUID(), name, image: imageData, votes: 0, order: Date.now() });
      saveLocal(d);
    }
    ++selectionVersion;
    $('entryForm').reset(); $('preview').hidden = true; selectedFile = null; imageData = '';
    scanState = 'idle'; $('scanStatus').textContent = '';
    status(shared ? 'Enviado! Aguarde a aprovação do organizador.' : 'Criação adicionada à demonstração local.');
    await refresh();
  } catch (e) { status(e.message); }
  finally { busy = false; $('submit').disabled = false; }
});
$('mode').textContent = shared ? 'Concurso compartilhado' : 'Demonstração local · dados salvos apenas neste navegador';
refresh().catch(e => status('Não foi possível carregar o concurso: ' + e.message));
setInterval(tick, 1000);
setInterval(() => { if (!busy && shared) refresh().catch(() => {}); }, 30000);
