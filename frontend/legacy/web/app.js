const byId = (id) => document.getElementById(id);
const lobby = byId('lobby');
const match = byId('match');
const notice = byId('notice');
const cells = [];
const size = 15;
let session = null;
let game = null;
let busy = false;
let pollTimer = 0;
let generation = 0;
let revision = 0;

for (let index = 0; index < size * size; index += 1) {
  const cell = document.createElement('button');
  const row = Math.floor(index / size);
  const column = index % size;
  cell.type = 'button';
  cell.className = 'cell';
  cell.tabIndex = index === 0 ? 0 : -1;
  cell.addEventListener('click', () => {
    if (cell.getAttribute('aria-disabled') === 'false') {
      submit('move', {row, column});
    }
  });
  cell.addEventListener('keydown', (event) => {
    const offsets = {ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0]};
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const [dr, dc] = offsets[event.key];
    const nextRow = Math.min(size - 1, Math.max(0, row + dr));
    const nextCol = Math.min(size - 1, Math.max(0, column + dc));
    cells.forEach((item) => { item.tabIndex = -1; });
    const target = cells[nextRow * size + nextCol];
    target.tabIndex = 0;
    target.focus();
  });
  cells.push(cell);
  byId('board').append(cell);
}

async function api(path, data, token) {
  const headers = {};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(path, {
    method: data === undefined ? 'GET' : 'POST',
    headers,
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'Máy chủ báo lỗi.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function endpoint(action) {
  return '/api/rooms/' + session.code + '/' + action;
}

function render() {
  lobby.hidden = Boolean(session);
  match.hidden = !session;
  byId('create').disabled = busy;
  byId('join').querySelector('button').disabled = busy;
  if (!game) return;

  byId('room-code').textContent = game.code;
  byId('player').textContent = 'Bạn cầm ' + game.you;
  const yourTurn = game.turn === game.you;
  const messages = {
    waiting: 'Chờ người thứ hai',
    playing: yourTurn ? 'Đến lượt bạn' : 'Đến lượt đối thủ',
    won: game.winner === game.you ? 'Bạn thắng!' : 'Đối thủ thắng',
    draw: 'Hòa',
  };
  byId('status').textContent = messages[game.status];
  const rematch = byId('rematch');
  const voted = game.rematch.includes(game.you);
  rematch.hidden = !['won', 'draw'].includes(game.status);
  rematch.disabled = busy || voted;
  rematch.textContent = voted ? 'Đang chờ đối thủ' : 'Chơi lại';

  const line = new Set(game.winningLine.map(([row, col]) => row * size + col));
  for (const [index, cell] of cells.entries()) {
    const row = Math.floor(index / size);
    const column = index % size;
    const mark = game.board[row][column];
    cell.textContent = mark === 'X' ? '×' : mark === 'O' ? '○' : '';
    cell.setAttribute('aria-label', 'Hàng ' + (row + 1) + ', cột ' + (column + 1) + ', ' + (mark || 'trống'));
    cell.setAttribute('aria-disabled', String(busy || !!mark || !yourTurn || game.status !== 'playing'));
    cell.classList.toggle('x', mark === 'X');
    cell.classList.toggle('o', mark === 'O');
    cell.classList.toggle('win', line.has(index));
    cell.classList.toggle('last', game.lastMove?.[0] === row && game.lastMove?.[1] === column);
  }
}

function saveSession(value) {
  try {
    if (value) sessionStorage.setItem('caro-room', JSON.stringify(value));
    else sessionStorage.removeItem('caro-room');
  } catch {
    // The active match still works when browser storage is disabled.
  }
}

function leave(message = '') {
  if (session) {
    generation += 1;
    clearTimeout(pollTimer);
  }
  session = null;
  game = null;
  busy = false;
  saveSession(null);
  notice.textContent = message;
  render();
  byId('create').focus();
}

function refresh(delay = 800) {
  clearTimeout(pollTimer);
  if (!session) return;
  pollTimer = window.setTimeout(() => submit('state'), delay);
}

async function submit(action, data) {
  if (!session) return;
  if (busy) {
    if (action === 'state') refresh();
    return;
  }
  const requestGeneration = generation;
  const isMove = action !== 'state';
  const requestRevision = isMove ? ++revision : revision;
  busy = isMove;
  if (isMove) render();
  try {
    const nextGame = await api(endpoint(action), data, session.token);
    if (generation !== requestGeneration || revision !== requestRevision) return;
    game = nextGame;
    if (isMove || notice.dataset.connection === 'lost') notice.textContent = '';
    delete notice.dataset.connection;
  } catch (error) {
    if (generation !== requestGeneration || revision !== requestRevision) return;
    if (error.status === 403 || error.status === 404) {
      leave(error.message);
      return;
    }
    notice.textContent = error.status ? error.message : 'Mất kết nối máy chủ. Đang thử lại…';
    if (!error.status) notice.dataset.connection = 'lost';
  } finally {
    if (generation === requestGeneration && revision === requestRevision) {
      if (isMove) busy = false;
      render();
      refresh();
    }
  }
}

async function enter(path, data) {
  if (busy) return;
  busy = true;
  notice.textContent = '';
  render();
  try {
    const result = await api(path, data);
    game = result.game;
    session = {code: game.code, token: result.token};
    saveSession(session);
    refresh();
  } catch (error) {
    notice.textContent = error.status ? error.message : 'Không kết nối được với máy chủ.';
  } finally {
    busy = false;
    render();
  }
}

byId('create').addEventListener('click', () => enter('/api/rooms', {}));
byId('join').addEventListener('submit', (event) => {
  event.preventDefault();
  enter('/api/join', {code: byId('room-input').value.trim()});
});
byId('back').addEventListener('click', () => leave());
byId('rematch').addEventListener('click', () => submit('rematch', {}));

try {
  const saved = JSON.parse(sessionStorage.getItem('caro-room'));
  if (saved && /^[A-Z0-9]{6}$/.test(saved.code) && typeof saved.token === 'string') {
    session = saved;
    refresh(0);
  }
} catch {
  saveSession(null);
}
render();
