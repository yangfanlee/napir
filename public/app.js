const el = id => document.getElementById(id);
const form = el('booking');
const selection = el('slots');
const status = el('status');
const storageKey = 'napir-booking-2026-12';
const weekdays = { 14: '月', 15: '火', 17: '木', 18: '金' };
let reservation;
try { reservation = JSON.parse(localStorage.getItem(storageKey)); } catch { reservation = null; }
let busy = false;
let refreshId = 0;

const messages = {
  slot_taken: 'この時間枠は予約済みです。別の時間枠を選択してください。',
  name_taken: '同じお名前で予約が入っています。',
  invalid_name: 'お名前をご確認ください。',
  invalid_token: 'この端末からは予約を取り消せません。',
};

function timeLabel(slot) {
  const [hour, minute] = slot.slice(11).split(':');
  const end = minute === '00' ? hour + ':30' : String(Number(hour) + 1).padStart(2, '0') + ':00';
  return hour + ':' + minute + '〜' + end;
}

function dateLabel(slot) {
  const day = Number(slot.slice(8, 10));
  return '12/' + day + '（' + weekdays[day] + '）';
}

function sync() {
  el('entry').hidden = busy || Boolean(reservation) || !selection.querySelector(':checked');
  el('name').disabled = el('entry').hidden;
  el('reservation').hidden = !reservation;
  el('reserved-time').textContent = reservation ? dateLabel(reservation.slot) + ' ' + timeLabel(reservation.slot) : '';
  el('submit').disabled = busy || !selection.querySelector(':checked');
  el('cancel').disabled = busy;
}

async function refresh() {
  const id = ++refreshId;
  const response = await fetch('/api/slots', { cache: 'no-store' });
  if (!response.ok) throw Error('server');
  const { slots, booked, bookings = [] } = await response.json();
  if (id !== refreshId) return;
  const unavailable = new Set(booked);
  const names = new Map(bookings.map(({ slot, name }) => [slot, name]));
  const selected = selection.querySelector(':checked')?.value;
  const focused = document.activeElement?.value;
  const restoreFocus = selection.contains(document.activeElement);
  selection.replaceChildren();
  let card;
  let day;
  for (const slot of slots) {
    if (slot.slice(0, 10) !== day) {
      day = slot.slice(0, 10);
      card = document.createElement('section');
      const heading = document.createElement('h2');
      heading.textContent = dateLabel(slot);
      card.append(heading);
      selection.append(card);
    }
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'slot';
    input.value = slot;
    const own = reservation?.slot === slot;
    label.classList.toggle('own-slot', own);
    const taken = unavailable.has(slot) || own;
    input.disabled = taken || busy || Boolean(reservation);
    input.checked = !input.disabled && slot === selected;
    const time = document.createElement('span');
    time.textContent = timeLabel(slot);
    const badge = document.createElement('span');
    badge.className = 'slot-status ' + (own ? 'own' : taken ? 'taken' : 'open');
    badge.textContent = own ? 'あなたの予約' : taken ? '予約済み' : '空き';
    label.append(input, time, badge);
    if (names.has(slot)) {
      const name = document.createElement('span');
      name.className = 'slot-name';
      name.textContent = names.get(slot);
      label.append(name);
    }
    card.append(label);
    if (restoreFocus && focused === slot) input.focus();
  }
  sync();
}

async function post(path, data) {
  const response = await fetch('/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}

async function action(work) {
  busy = true;
  refreshId++;
  sync();
  try {
    await work();
    form.reset();
    el('page-title').focus();
  }
  catch (error) { status.textContent = messages[error.message] || '処理できませんでした。時間をおいて再度お試しください。'; }
  finally {
    busy = false;
    sync();
    refresh().catch(() => {});
  }
}

selection.addEventListener('change', sync);
form.addEventListener('submit', event => {
  event.preventDefault();
  const { name, slot } = Object.fromEntries(new FormData(form));
  if (busy || !slot) return;
  action(async () => {
    reservation = await post('book', { name, slot });
    status.textContent = '予約が完了しました。取り消す場合は同じブラウザーでこのページを開いてください。取消できない場合は、管理者に連絡ください。';
    try { localStorage.setItem(storageKey, JSON.stringify(reservation)); }
    catch { status.textContent = '予約が完了しました。このブラウザーでは予約情報を保存できないため、取り消すまでこのページを開いたままにしてください。'; }
  });
});
el('cancel').addEventListener('click', () => {
  if (busy || !reservation || !confirm('この予約を取り消しますか？')) return;
  action(async () => {
    await post('cancel', reservation);
    reservation = null;
    try { localStorage.removeItem(storageKey); } catch {}
    status.textContent = '予約を取り消しました。';
  });
});

sync();
refresh().then(() => { status.textContent = ''; }).catch(() => {
  status.textContent = '空き状況を取得できませんでした。ページを再読み込みしてください。';
});
setInterval(() => { if (!busy) refresh().catch(() => {}); }, 15000);
