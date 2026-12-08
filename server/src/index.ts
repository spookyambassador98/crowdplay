import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { WebSocketServer, type WebSocket } from 'ws';
import { Store, sanitizeName, type Account } from './db.js';
import { Room, type Player, type RoundKind, type ShowMode } from './room.js';
import { CATALOG, HttpError, Shop } from './shop.js';
import { ACHIEVEMENTS, levelFor } from './progression.js';
import { QUESTIONS } from './questions.js';
import { startKeepalive } from './keepalive.js';

const PORT = Number(process.env.PORT ?? 8787);
const ORIGINS = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',').map((s) => s.trim());
const MAIN_ROOM = 'LIVE';
const MAIN_BOTS = Number(process.env.MAIN_BOTS ?? 60);
const TICK_MS = Number(process.env.LB_TICK_MS ?? 100);
const FRAME_BUDGET = Number(process.env.LB_FRAME_BUDGET ?? 50_000);
const SURVIVAL_SIMS = Number(process.env.SURVIVAL_SIMS ?? 940);

const store = new Store();
const shop = new Shop(store);
const rooms = new Map<string, Room>();
const loopDelay = monitorEventLoopDelay({ resolution: 10 });
loopDelay.enable();

rooms.set(
  MAIN_ROOM,
  new Room(store, {
    code: MAIN_ROOM,
    hostKey: process.env.HOST_KEY ?? randomBytes(12).toString('base64url'),
    autopilot: process.env.MAIN_AUTOPILOT !== '0',
    bots: MAIN_BOTS,
    tickMs: TICK_MS,
    frameBudget: FRAME_BUDGET,
    survivalSims: SURVIVAL_SIMS,
  }),
);

// One public room per game, so a player can pick what to play. LIVE runs them all in turn.
const MODE_BOTS = Number(process.env.MODE_BOTS ?? 24);
const GAME_ROOMS: { code: string; mode: ShowMode }[] = [
  { code: 'SURVIVE', mode: 'survival' },
  { code: 'STEER', mode: 'crowd' },
  { code: 'HOLD', mode: 'hold' },
  { code: 'QUIZ', mode: 'quiz' },
];
if (process.env.GAME_ROOMS !== '0') {
  for (const g of GAME_ROOMS) {
    rooms.set(
      g.code,
      new Room(store, {
        code: g.code,
        mode: g.mode,
        hostKey: randomBytes(12).toString('base64url'),
        autopilot: true,
        bots: MODE_BOTS,
        tickMs: TICK_MS,
        frameBudget: FRAME_BUDGET,
        survivalSims: SURVIVAL_SIMS,
      }),
    );
  }
}
const PUBLIC_ROOMS = new Set([MAIN_ROOM, ...GAME_ROOMS.map((g) => g.code)]);

// Rooms made from the host page expire after two idle hours.
setInterval(() => {
  const cutoff = Date.now() - 2 * 3600_000;
  for (const [code, room] of rooms) {
    if (!PUBLIC_ROOMS.has(code) && room.lastActivity < cutoff && room.viewerCount === 0) {
      room.dispose();
      rooms.delete(code);
    }
  }
}, 60_000).unref();

// ---------- HTTP ----------

function cors(req: http.IncomingMessage, res: http.ServerResponse) {
  const origin = req.headers.origin;
  if (origin && (ORIGINS.includes(origin) || ORIGINS.includes('*'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization, x-host-key');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
}

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req: http.IncomingMessage, limit = 64 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'too_large');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readBody(req);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw new HttpError(400, 'bad_json');
  }
}

function auth(req: http.IncomingMessage): Account {
  const h = req.headers.authorization ?? '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  const account = store.byToken(token);
  if (!account) throw new HttpError(401, 'unauthorized');
  return account;
}

function publicAccount(a: Account) {
  return { ...a, level: levelFor(a.xp) };
}

function roomFor(code: string, req?: http.IncomingMessage, needHost = false): Room {
  const room = rooms.get(code.toUpperCase());
  if (!room) throw new HttpError(404, 'unknown_room');
  if (needHost && req?.headers['x-host-key'] !== room.hostKey) throw new HttpError(403, 'bad_host_key');
  return room;
}

function newRoomCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  do {
    code = Array.from({ length: 5 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function checkoutOrigin(req: http.IncomingMessage): string {
  const o = req.headers.origin;
  return o && ORIGINS.includes(o) ? o : ORIGINS[0];
}

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  const url = new URL(req.url ?? '/', 'http://x');
  const path = url.pathname;
  const parts = path.split('/').filter(Boolean);
  try {
    if (path === '/health') return json(res, 200, { ok: true });

    // The game picker on /play: public rooms and who is in them right now.
    if (path === '/api/lobby' && req.method === 'GET') {
      return json(res, 200, {
        rooms: [...PUBLIC_ROOMS].flatMap((code) => {
          const r = rooms.get(code);
          if (!r) return [];
          const i = r.info();
          return [{ code, mode: i.mode, viewers: i.viewers, players: i.players, phase: i.phase, show: i.show }];
        }),
      });
    }

    if (path === '/api/metrics' && req.method === 'GET') {
      const mem = process.memoryUsage();
      return json(res, 200, {
        rooms: [...rooms.values()].map((r) => ({ ...r.info(), stats: r.stats })),
        sockets: wss.clients.size,
        rssMb: Math.round(mem.rss / 1048576),
        heapMb: Math.round(mem.heapUsed / 1048576),
        loopDelayMs: {
          p50: +(loopDelay.percentile(50) / 1e6).toFixed(2),
          p99: +(loopDelay.percentile(99) / 1e6).toFixed(2),
          max: +(loopDelay.max / 1e6).toFixed(2),
        },
        dbFlushes: store.flushes,
        uptimeS: Math.round(process.uptime()),
      });
    }
    if (path === '/api/metrics/reset' && req.method === 'POST') {
      loopDelay.reset();
      return json(res, 200, { ok: true });
    }

    if (path === '/api/guest' && req.method === 'POST') {
      const body = await readJson(req);
      const { account, token } = store.createGuest(sanitizeName(body.name));
      return json(res, 201, { token, account: publicAccount(account) });
    }

    if (path === '/api/me' && req.method === 'GET') {
      const a = auth(req);
      return json(res, 200, { account: publicAccount(a), achievements: ACHIEVEMENTS, orders: store.ordersFor(a.id) });
    }

    if (path === '/api/me' && req.method === 'PATCH') {
      const a = auth(req);
      const body = await readJson(req);
      if (body.name !== undefined) {
        const name = sanitizeName(body.name);
        if (name.length < 2) throw new HttpError(400, 'name_too_short');
        a.name = name;
      }
      if (body.equipped !== undefined) {
        const owned = CATALOG.filter((i) => a.inventory.includes(i.sku) && i.badge).map((i) => i.badge);
        if (body.equipped !== null && !owned.includes(String(body.equipped))) throw new HttpError(400, 'not_owned');
        a.equipped = (body.equipped as string | null) ?? null;
      }
      store.touch(a);
      return json(res, 200, { account: publicAccount(a) });
    }

    if (path === '/api/shop' && req.method === 'GET') {
      return json(res, 200, { items: CATALOG, stripeEnabled: !!shop.stripe });
    }

    if (path === '/api/shop/redeem' && req.method === 'POST') {
      const a = auth(req);
      const body = await readJson(req);
      const result = shop.redeem(a, String(body.sku ?? ''));
      if (!result.ok) throw new HttpError(400, result.error);
      return json(res, 200, { account: publicAccount(result.account), unlocked: result.unlocked });
    }

    if (path === '/api/checkout' && req.method === 'POST') {
      const a = auth(req);
      const body = await readJson(req);
      const out = await shop.createCheckout(a, String(body.sku ?? ''), checkoutOrigin(req));
      return json(res, 200, out);
    }

    if (parts[0] === 'api' && parts[1] === 'orders' && parts[3] === 'confirm' && req.method === 'GET') {
      const a = auth(req);
      const order = store.getOrder(parts[2]);
      if (!order || order.accountId !== a.id) throw new HttpError(404, 'unknown_order');
      const paid = await shop.confirm(order.id);
      return json(res, 200, { paid, account: publicAccount(a) });
    }

    if (path === '/api/stripe/webhook' && req.method === 'POST') {
      const raw = await readBody(req, 512 * 1024);
      const out = shop.handleWebhook(raw, req.headers['stripe-signature'] as string | undefined);
      return json(res, 200, { received: true, ...out });
    }

    if (path === '/api/questions' && req.method === 'GET') {
      return json(res, 200, { questions: QUESTIONS.map(({ id, q }) => ({ id, q })) });
    }

    if (path === '/api/rooms' && req.method === 'POST') {
      const code = newRoomCode();
      const hostKey = randomBytes(12).toString('base64url');
      rooms.set(code, new Room(store, { code, hostKey, autopilot: false, bots: 0, tickMs: TICK_MS, frameBudget: FRAME_BUDGET }));
      return json(res, 201, { code, hostKey });
    }

    if (parts[0] === 'api' && parts[1] === 'rooms' && parts[2]) {
      const code = parts[2];
      if (parts.length === 3 && req.method === 'GET') return json(res, 200, roomFor(code).info());
      const room = roomFor(code, req, true);
      const body = await readJson(req);
      if (parts[3] === 'round' && req.method === 'POST') {
        const kind = (body.kind === 'buzz' ? 'buzz' : 'quiz') as RoundKind;
        const out = room.startRound(kind, typeof body.questionId === 'string' ? body.questionId : undefined);
        if (!out.ok) throw new HttpError(409, out.error);
        return json(res, 200, out);
      }
      if (parts[3] === 'survival' && req.method === 'POST') {
        const sims = Math.max(0, Math.min(20_000, Number(body.sims ?? 0) || 0));
        const out = room.startSurvival(sims);
        if (!out.ok) throw new HttpError(409, out.error);
        return json(res, 200, out);
      }
      if (parts[3] === 'crowd' && req.method === 'POST') {
        const out = room.startCrowd(Math.max(0, Math.min(20_000, Number(body.sims ?? 0) || 0)), body.autoHost !== false);
        if (!out.ok) throw new HttpError(409, out.error);
        return json(res, 200, out);
      }
      if (parts[3] === 'trap' && req.method === 'POST') {
        return json(res, 200, { ok: room.crowdTrap(Number(body.lane)) });
      }
      if (parts[3] === 'hold' && req.method === 'POST') {
        const out = room.startHold(Math.max(0, Math.min(20_000, Number(body.sims ?? 0) || 0)), body.autoHost !== false);
        if (!out.ok) throw new HttpError(409, out.error);
        return json(res, 200, out);
      }
      if (parts[3] === 'distract' && req.method === 'POST') {
        return json(res, 200, { ok: room.holdDistract(String(body.kind)) });
      }
      if (parts[3] === 'reset' && req.method === 'POST') {
        room.resetShow();
        return json(res, 200, { ok: true, show: room.show });
      }
      if (parts[3] === 'autopilot' && req.method === 'POST') {
        room.setAutopilot(!!body.on);
        return json(res, 200, { ok: true, autopilot: room.autopilot });
      }
    }

    throw new HttpError(404, 'not_found');
  } catch (err) {
    if (err instanceof HttpError) return json(res, err.status, { error: err.message });
    console.error(err);
    return json(res, 500, { error: 'internal' });
  }
});

// ---------- WebSocket ----------

interface Conn {
  room: Room;
  player: Player | null;
  alive: boolean;
  tokens: number;
  last: number;
}

const conns = new WeakMap<WebSocket, Conn>();
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname !== '/ws') return socket.destroy();
  const room = rooms.get((url.searchParams.get('room') ?? MAIN_ROOM).toUpperCase());
  if (!room) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const hostKey = url.searchParams.get('host');
    const conn: Conn = { room, player: null, alive: true, tokens: 10, last: Date.now() };
    conns.set(ws, conn);
    ws.on('pong', () => (conn.alive = true));
    ws.on('close', () => room.leave(ws, conn.player));
    ws.on('error', () => ws.terminate());

    if (hostKey) {
      if (hostKey !== room.hostKey) return ws.close(4003, 'bad host key');
      room.joinHost(ws);
      return;
    }

    let account = store.byToken(url.searchParams.get('token'));
    if (!account) {
      const created = store.createGuest(url.searchParams.get('name') ?? undefined);
      account = created.account;
      room.send(ws, { t: 'token', token: created.token });
    }
    conn.player = room.join(ws, account);

    ws.on('message', (data) => {
      // Token bucket: 10 messages burst, 5 per second sustained.
      const now = Date.now();
      conn.tokens = Math.min(10, conn.tokens + ((now - conn.last) / 1000) * 5);
      conn.last = now;
      if (conn.tokens < 1) return;
      conn.tokens--;
      let msg: { t?: string; r?: number; c?: number; id?: number; s?: number };
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (msg.t === 'answer' && conn.player) room.answer(conn.player, Number(msg.r), Number(msg.c ?? 0));
      else if (msg.t === 'sv' && conn.player) room.survivalTap(conn.player, Number(msg.s), Number(msg.c ?? 0));
      else if (msg.t === 'cv' && conn.player) room.crowdVote(conn.player, Number(msg.c));
      else if (msg.t === 'hd' && conn.player) room.holdPress(conn.player, !!msg.c);
      else if (msg.t === 'ping') room.send(ws, { t: 'pong', id: msg.id, ts: Date.now() });
    });
  });
});

// Drop sockets that stop answering pings.
setInterval(() => {
  for (const ws of wss.clients) {
    const conn = conns.get(ws);
    if (!conn) continue;
    if (!conn.alive) {
      ws.terminate();
      continue;
    }
    conn.alive = false;
    ws.ping();
  }
}, 30_000).unref();

server.listen(PORT, () => {
  const main = rooms.get(MAIN_ROOM)!;
  console.log(`crowdplay server on :${PORT}  (main room ${MAIN_ROOM}, bots ${MAIN_BOTS}, tick ${TICK_MS}ms)`);
  if (!process.env.HOST_KEY) console.log(`main room host key: ${main.hostKey}`);
  console.log(`stripe: ${shop.stripe ? 'test mode' : 'not configured'}`);
  startKeepalive();
});

function shutdown() {
  for (const r of rooms.values()) r.dispose();
  store.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
