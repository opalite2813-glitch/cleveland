let ws = null;
let state = null;
let meId = null;

const $ = (id) => document.getElementById(id);

// 40 格 -> 11x11 棋盘坐标（外圈一圈，顺时针）
function cellPos(i) {
  if (i <= 10) return { col: i + 1, row: 11 };        // 0-10 底边：左→右
  if (i <= 19) return { col: 11, row: 21 - i };       // 11-19 右边：下→上（行10..2）
  if (i <= 30) return { col: 31 - i, row: 1 };        // 20-30 顶边：右→左（列11..1）
  return { col: 1, row: i - 29 };                     // 31-39 左边：上→下（行2..10）
}

// 四角格（起点/监狱/免费休息/入狱）
const CORNER_INDEX = new Set([0, 10, 20, 30]);

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}`);

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'error') { $('lobbyMsg').textContent = msg.text; return; }
    if (msg.type === 'state') {
      state = msg.state; meId = msg.meId;
      render();
    }
  };
  ws.onclose = () => {
    if (state) { $('statusMsg').textContent = '连接已断开，刷新页面即可重连'; }
    else { $('lobbyMsg').textContent = '连接已断开，刷新重试'; }
  };
}

function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }

// ---------- 渲染 ----------
function render() {
  if (!state) return;
  $('lobby').classList.add('hidden');
  $('game').classList.remove('hidden');
  $('roomCode').textContent = state.code;

  // 玩家列表（高亮当前回合）
  const currentId = state.players[state.current] && state.players[state.current].id;
  $('players').innerHTML = state.players.map(p => `
    <div class="player-chip ${p.id === currentId ? 'active' : ''} ${p.bankrupt ? 'bankrupt' : ''}">
      <span class="picon" style="color:${p.color}">${p.icon}</span>
      ${p.name} · 💰${p.money} ${p.bankrupt ? '（破产）' : ''} ${p.id === meId ? '(我)' : ''}
    </div>`).join('');

  // 骰子两个点数块
  const diceEls = document.querySelectorAll('#dice .die');
  diceEls.forEach((el, i) => { el.textContent = state.dice[i] ?? '–'; });

  renderBoard();
  renderControls();

  // 日志
  $('log').innerHTML = state.log.map(l => `<div>${l}</div>`).join('');
  $('log').scrollTop = $('log').scrollHeight;
}

function renderBoard() {
  const boardEl = $('board');
  boardEl.innerHTML = '';

  // 中心
  const center = document.createElement('div');
  center.className = 'center';
  center.innerHTML = `<div class="big">大富翁</div><small>房间 ${state.code}</small>`;
  boardEl.appendChild(center);

  state.board.forEach((tile, i) => {
    const { col, row } = cellPos(i);
    const isCorner = CORNER_INDEX.has(i);
    const cell = document.createElement('div');
    cell.className = `cell t-${tile.type}${isCorner ? ' corner' : ''}`;
    cell.style.gridColumn = col;
    cell.style.gridRow = row;

    const owner = tile.owner !== null ? state.players[tile.owner] : null;

    // 地产/车站/公用事业：顶部地段色条 + 价格
    const isProperty = ['land', 'station', 'util'].includes(tile.type);
    const priceText = isProperty && tile.price ? `$${tile.price}` : '';

    cell.innerHTML = `
      ${isProperty ? `<div class="group-bar" style="background:${tile.group}"></div>` : '<div class="group-bar-empty"></div>'}
      <div class="tile-icon">${tile.icon}</div>
      <div class="cname">${tile.name}</div>
      ${priceText ? `<div class="price">${priceText}</div>` : ''}
      ${tile.house > 0 ? `<div class="houses">${'🏠'.repeat(Math.min(tile.house, 4))}${tile.house > 4 ? '🏨' : ''}</div>` : ''}
      <div class="own-bar" style="background:${owner ? owner.color : 'transparent'}"></div>
      <div class="tokens"></div>`;

    // 落在该格的玩家角色棋子
    const tokens = cell.querySelector('.tokens');
    state.players.filter(p => p.pos === i && !p.bankrupt).forEach((p, k) => {
      const t = document.createElement('div');
      t.className = 'token';
      t.textContent = p.icon;
      t.style.left = `${3 + k * 15}px`;
      t.style.bottom = '2px';
      tokens.appendChild(t);
    });

    boardEl.appendChild(cell);
  });
}

function renderControls() {
  const me = state.players.find(p => p.id === meId);
  const myTurn = state.players[state.current] && state.players[state.current].id === meId;
  const alive = me && !me.bankrupt;

  const readyBtn = $('readyBtn'), rollBtn = $('rollBtn'), buyBtn = $('buyBtn'),
        skipBtn = $('skipBtn'), endBtn = $('endBtn');

  // 隐藏全部，按条件显示
  [readyBtn, rollBtn, buyBtn, skipBtn, endBtn].forEach(b => b.classList.add('hidden'));

  if (state.winner) {
    $('statusMsg').textContent = `🏆 游戏结束，胜者：${state.winner}`;
    return;
  }

  if (!state.started) {
    readyBtn.classList.remove('hidden');
    readyBtn.textContent = me && me.ready ? '取消准备' : '准备';
    const need = state.players.length < 2 ? '（至少 2 人）' : '等待所有人准备';
    $('statusMsg').textContent = `等待开局… ${need}`;
    return;
  }

  const cur = state.players[state.current];
  if (!myTurn) {
    $('statusMsg').textContent = `等待 ${cur.name} 行动…`;
    return;
  }
  if (!alive) { $('statusMsg').textContent = '你已破产'; return; }

  if (state.pendingBuy) {
    buyBtn.classList.remove('hidden');
    skipBtn.classList.remove('hidden');
    $('statusMsg').textContent = `是否购买「${state.board[me.pos].name}」？`;
  } else {
    rollBtn.classList.remove('hidden');
    endBtn.classList.remove('hidden');
    $('statusMsg').textContent = '轮到你了，点击掷骰子。';
  }
}

// ---------- 事件 ----------
$('joinBtn').onclick = () => {
  const name = $('nameInput').value.trim() || '玩家';
  const code = $('codeInput').value.trim();
  if (!ws || ws.readyState !== 1) { connect(); }
  // 等待连接打开再发
  const doJoin = () => send({ type: 'join', name, code });
  if (ws.readyState === 1) doJoin(); else ws.onopen = doJoin;
};

$('readyBtn').onclick = () => send({ type: 'ready' });
$('rollBtn').onclick = () => send({ type: 'roll' });
$('buyBtn').onclick = () => send({ type: 'buy' });
$('skipBtn').onclick = () => send({ type: 'skipBuy' });
$('endBtn').onclick = () => send({ type: 'end' });

$('copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); $('copyBtn').textContent = '已复制'; }
  catch { $('copyBtn').textContent = location.href; }
};

connect();

// ---------- 素材探测：背景图 / 音乐存在才启用，缺失时静默降级 ----------
(async () => {
  let assets = { bg: null, audio: null };
  try {
    const r = await fetch('/api/assets');
    if (r.ok) assets = await r.json();
  } catch { /* 忽略 */ }

  if (assets.bg) {
    document.documentElement.style.setProperty('--bg-image', `url("${assets.bg}")`);
    document.body.classList.add('has-bg');
  }

  const bgm = document.getElementById('bgm');
  if (bgm && assets.audio) {
    const src = bgm.querySelector('source');
    if (src) src.setAttribute('src', assets.audio);
    bgm.volume = 0.45;
    bgm.load();
    const tryPlay = () => {
      if (bgm.paused) bgm.play().catch(() => {});
      document.removeEventListener('pointerdown', tryPlay);
    };
    document.addEventListener('pointerdown', tryPlay, { once: true });
  }
})();
