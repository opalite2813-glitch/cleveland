const WebSocket = require('ws');

function makeClient(name) {
  const ws = new WebSocket('ws://localhost:3000');
  const c = { ws, name, state: null };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.type === 'state') c.state = m.state;
  });
  c.send = (o) => ws.send(JSON.stringify(o));
  c.ready = () => new Promise(res => { const t = setInterval(() => { if (c.state) { clearInterval(t); res(); } }, 20); });
  return c;
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const A = makeClient('甲');
  A.ws.on('open', () => A.send({ type: 'join', name: '甲' }));
  await A.ready();
  const code = A.state.code;
  console.log('房间号:', code);

  const B = makeClient('乙');
  B.ws.on('open', () => B.send({ type: 'join', name: '乙', code }));
  await B.ready();
  console.log('玩家数:', A.state.players.length);

  A.send({ type: 'ready' }); B.send({ type: 'ready' });
  await sleep(300);
  console.log('已开始:', A.state.started);

  for (let i = 0; i < 12; i++) {
    const cur = A.state.players[A.state.current];
    const me = cur.id === A.state.players[0].id ? A : B;
    me.send({ type: 'roll' });
    await sleep(150);
    if (A.state.pendingBuy) { me.send({ type: 'buy' }); await sleep(150); }
    me.send({ type: 'end' });
    await sleep(150);
  }

  console.log('最终:');
  A.state.players.forEach(p => console.log(`  ${p.name} 资金=${p.money} 位置=${p.pos} 破产=${p.bankrupt}`));
  console.log('已购地块数:', A.state.board.filter(t => t.owner !== null).length);
  console.log('胜者:', A.state.winner || '无');
  process.exit(0);
})();
