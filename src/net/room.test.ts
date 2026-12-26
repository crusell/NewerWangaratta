import { describe, expect, it } from 'vitest';
import type { Action } from '../game/types';
import { parseClientMessage } from './protocol';
import type { ClientMessage, ErrorCode } from './protocol';
import { createRoom, disconnect, handle, join } from './room';
import type { Room, RoomResult } from './room';

type Msg = Exclude<ClientMessage, { type: 'join' }>;

const joined = (room: Room, name: string) => {
  const r = join(room, name, undefined, `token-${name}`);
  if ('error' in r) throw new Error(r.error);
  return r;
};
const withPlayers = (...names: string[]) => names.reduce((room, n) => joined(room, n).room, createRoom('ABCDE'));
const send = (room: Room, seat: number, msg: Msg) => handle(room, seat, msg, 42);
const run = (room: Room, ...msgs: Msg[]) => msgs.reduce((r, m) => send(r, 0, m).room, room);
const act = (room: Room, seat: number, action: Action) => send(room, seat, { type: 'action', action });
const types = (r: RoomResult) => r.out.map(o => o.msg.type);

const expectRejected = (before: Room, r: RoomResult, seat: number, code: ErrorCode) => {
  expect(r.room).toBe(before);
  expect(r.out).toEqual([{ to: seat, msg: { type: 'error', code } }]);
};

describe('lobby', () => {
  it('delar ut platser, färger och token, och gör den första till värd', () => {
    const r = joined(withPlayers('Ada'), 'Bo');
    expect(r.token).toBe('token-Bo');
    expect(r.out[0]).toEqual({ to: 1, msg: { type: 'welcome', you: 1, token: 'token-Bo', code: 'ABCDE' } });
    const { msg } = r.out[1];
    if (msg.type !== 'lobby') throw new Error('väntade lobby');
    expect(msg.seats.map(s => [s.name, s.isHost, s.connected])).toEqual([['Ada', true, true], ['Bo', false, true]]);
    expect(new Set(msg.seats.map(s => s.color)).size).toBe(2);
    expect(JSON.stringify(msg)).not.toContain('token');
  });

  it('avvisar den femte spelaren och nya spelare efter start', () => {
    expect(join(withPlayers('A', 'B', 'C', 'D'), 'E', undefined, 't')).toEqual({ error: 'roomFull' });
    expect(join(run(withPlayers('A', 'B'), { type: 'start' }), 'C', 'fel-token', 't')).toEqual({ error: 'alreadyStarted' });
  });

  it('låter bara värden ändra mål, lägga till dator och starta', () => {
    const room = withPlayers('Ada', 'Bo');
    const hostOnly: Msg[] = [
      { type: 'setGoal', goal: 5000 }, { type: 'setScenario', seed: 7 }, { type: 'addAI' }, { type: 'removeAI' },
      { type: 'kick', seat: 0 }, { type: 'start' },
    ];
    for (const msg of hostOnly) expectRejected(room, send(room, 1, msg), 1, 'notHost');
    expect(run(room, { type: 'setGoal', goal: 5000 }).goal).toBe(5000);
  });

  it('startar valt scenario, annars det slumpade numret', () => {
    const start = (seed: number | null, random: number) =>
      handle(run(withPlayers('A', 'B'), { type: 'setScenario', seed }), 0, { type: 'start' }, random).room.game;
    expect(send(withPlayers('A'), 0, { type: 'setScenario', seed: 7 }).out[0].msg).toMatchObject({ scenario: 7 });
    // Samma scenario, men tärningen följer inte av scenarionumret.
    expect(start(7, 1)!.scenario).toEqual(start(7, 2)!.scenario);
    expect(start(7, 1)!.rng).not.toBe(start(7, 2)!.rng);
    expect(start(null, 1)).not.toEqual(start(null, 2));
  });

  it('kräver minst två platser, varav datorer räknas', () => {
    const room = withPlayers('Ada');
    expectRejected(room, send(room, 0, { type: 'start' }), 0, 'needTwoPlayers');
    expect(run(room, { type: 'addAI' }, { type: 'start' }).game?.players.map(p => p.isAI)).toEqual([false, true]);
  });

  it('tar inte in fler än fyra med datorer', () => {
    const room = run(withPlayers('Ada'), { type: 'addAI' }, { type: 'addAI' }, { type: 'addAI' });
    expect(new Set(room.seats.map(s => s.color)).size).toBe(4);
    expectRejected(room, send(room, 0, { type: 'addAI' }), 0, 'roomFull');
  });

  it('removeAI flyttar fram senare spelare och meddelar deras nya plats', () => {
    const room = joined(run(withPlayers('Ada'), { type: 'addAI' }), 'Bo').room;
    const r = send(room, 0, { type: 'removeAI' });
    expect(r.room.seats.map(s => s.name)).toEqual(['Ada', 'Bo']);
    expect(r.out[0]).toMatchObject({ to: 1, msg: { type: 'welcome', you: 1, token: 'token-Bo' } });
  });

  it('låter värden ta bort bara frånkopplade spelare', () => {
    const room = disconnect(run(withPlayers('Ada', 'Bo', 'Cia'), { type: 'addAI' }), 1).room;
    for (const seat of [0, 2, 3, 4, -1]) expectRejected(room, send(room, 0, { type: 'kick', seat }), 0, 'cannotKick');
    const r = send(room, 0, { type: 'kick', seat: 1 });
    expect(r.room.seats.map(s => s.name)).toEqual(['Ada', 'Cia', 'Ask']);
    expect(r.out[0]).toMatchObject({ to: 1, msg: { type: 'welcome', you: 1, token: 'token-Cia' } });
    const game = disconnect(run(withPlayers('Ada', 'Bo'), { type: 'start' }), 1).room;
    expectRejected(game, send(game, 0, { type: 'kick', seat: 1 }), 0, 'alreadyStarted');
  });

  it('gör nästa anslutna människa till värd när värden tappar anslutningen', () => {
    const room = disconnect(withPlayers('Ada', 'Bo', 'Cia'), 0).room;
    expectRejected(room, send(room, 0, { type: 'start' }), 0, 'notHost');
    const kicked = send(room, 1, { type: 'kick', seat: 0 }).room;
    expect(kicked.seats.map(s => s.name)).toEqual(['Bo', 'Cia']);
    expect(send(kicked, 0, { type: 'start' }).room.game).not.toBeNull();
  });

  it('gör nästa människa till värd när värden lämnar, även om en dator sitter före', () => {
    const room = joined(run(withPlayers('Ada'), { type: 'addAI' }), 'Bo').room;
    const r = send(room, 0, { type: 'leave' });
    expect(r.room.seats.map(s => s.token)).toEqual([null, 'token-Bo']);
    expect(send(r.room, 1, { type: 'start' }).room.game).not.toBeNull();
  });
});

describe('spel', () => {
  const started = () => run(withPlayers('Ada', 'Bo'), { type: 'start' });

  it('skickar lobby och sync till alla vid start', () => {
    const r = send(withPlayers('Ada', 'Bo'), 0, { type: 'start' });
    expect(types(r)).toEqual(['lobby', 'sync']);
    expect(r.out.every(o => o.to === 'all')).toBe(true);
  });

  it('kör datorns tur direkt om den sitter först', () => {
    const lobby = send(joined(run(withPlayers('Ada'), { type: 'addAI' }), 'Bo').room, 0, { type: 'leave' }).room;
    const r = send(lobby, 1, { type: 'start' });
    expect(types(r).slice(0, 3)).toEqual(['lobby', 'sync', 'result']);
    expect(r.room.game!.current).toBe(1);
  });

  it('avvisar drag före start, utanför tur och otillåtna drag', () => {
    const lobby = withPlayers('Ada', 'Bo');
    expectRejected(lobby, act(lobby, 0, { type: 'roll' }), 0, 'notStarted');
    const room = started();
    expectRejected(room, act(room, 1, { type: 'roll' }), 1, 'notYourTurn');
    expectRejected(room, act(room, 0, { type: 'endTurn' }), 0, 'illegalAction');
  });

  it('skickar ett result per action, även för datorn, och stannar vid en människas tur', () => {
    let room = run(withPlayers('Ada'), { type: 'addAI' }, { type: 'start' });
    let r = act(room, 0, { type: 'stay' });
    expect(types(r)).toEqual(['result']);
    room = r.room;
    r = act(room, 0, { type: 'endTurn' });
    expect(r.out.length).toBeGreaterThan(2);
    expect(types(r).every(t => t === 'result')).toBe(true);
    expect(r.room.game!.current).toBe(0);
    expect(r.out.at(-1)!.msg).toMatchObject({ state: { ...r.room.game, rng: 0 } });
  });

  it('visar aldrig tärningens slumptillstånd för klienterna och sår om det inför varje drag', () => {
    const room = started();
    const sent = (r: RoomResult) => r.out.flatMap(o => ('state' in o.msg ? [o.msg.state.rng] : []));
    expect(sent(handle(withPlayers('Ada', 'Bo'), 0, { type: 'start' }, 7, 1234))).toEqual([0]);
    expect(sent(act(room, 0, { type: 'roll' }))).toEqual([0]);
    const roll = (entropy: number) => handle(room, 0, { type: 'action', action: { type: 'roll' } }, 1, entropy).room.game!.rng;
    expect(roll(1)).not.toBe(roll(2));
  });

  it('behåller platsen vid frånkoppling och återansluter med token', () => {
    for (const r of [disconnect(started(), 1), send(started(), 1, { type: 'leave' })]) {
      expect(r.room.seats[1].connected).toBe(false);
      const back = join(r.room, 'Annat namn', 'token-Bo', 'oanvänd');
      if ('error' in back) throw new Error(back.error);
      expect(back.token).toBe('token-Bo');
      expect(back.room.seats[1]).toMatchObject({ name: 'Bo', connected: true });
      expect(back.out.map(o => [o.to, o.msg.type])).toEqual([[1, 'welcome'], ['all', 'lobby'], [1, 'sync']]);
    }
  });

  it('skipAbsent spelar exakt den frånvarandes tur', () => {
    let room = act(started(), 0, { type: 'stay' }).room;
    room = act(room, 0, { type: 'endTurn' }).room;
    expect(room.game!.current).toBe(1);
    expectRejected(room, send(room, 0, { type: 'skipAbsent' }), 0, 'nothingToSkip'); // Bo är ansluten
    room = disconnect(room, 1).room;
    const r = send(room, 0, { type: 'skipAbsent' });
    expect(types(r).every(t => t === 'result')).toBe(true);
    expect(r.room.game).toMatchObject({ current: 0, round: 2 });
  });

  it('låter andra än värden hoppa över en frånvarande värd', () => {
    const r = send(disconnect(started(), 0).room, 1, { type: 'skipAbsent' });
    expect(r.room.game!.current).toBe(1);
  });
});

describe('parseClientMessage', () => {
  it('tar med Turnstile-beviset vid join och släpper för långa', () => {
    const join = (turnstile: string) => parseClientMessage(JSON.stringify({ type: 'join', name: 'Ada', turnstile }));
    expect(join('bevis')).toEqual({ type: 'join', name: 'Ada', turnstile: 'bevis' });
    expect(join('x'.repeat(2049))).toEqual({ type: 'join', name: 'Ada' });
  });

  const parse = (m: unknown) => parseClientMessage(JSON.stringify(m));

  it('släpper bara igenom kända meddelanden och fält', () => {
    expect(parse({ type: 'action', action: { type: 'buy', good: 'olja', qty: 2, x: 1 }, y: 1 }))
      .toEqual({ type: 'action', action: { type: 'buy', good: 'olja', qty: 2 } });
    expect(parse({ type: 'join', name: `  ${'å'.repeat(30)}` })).toEqual({ type: 'join', name: 'å'.repeat(20) });
  });

  it('avvisar skräp', () => {
    const bad = [
      null, [], 'x', {}, { type: 'hack' }, { type: 'join' }, { type: 'join', name: '  ' }, { type: 'setGoal', goal: 1 },
      { type: 'kick' }, { type: 'kick', seat: '1' }, { type: 'setScenario' }, { type: 'setScenario', seed: 0 }, { type: 'setScenario', seed: 1.5 }, { type: 'setScenario', seed: 1e6 },
      { type: 'action' }, { type: 'action', action: { type: 'upgrade', kind: '__proto__' } },
      { type: 'action', action: { type: 'upgrade', kind: ['motor'] } },
      { type: 'action', action: { type: 'buy', good: 'guld', qty: 1 } },
      { type: 'action', action: { type: 'sell', good: 'olja', qty: '1' } },
      { type: 'join', name: 'x'.repeat(5000) },
    ];
    for (const m of bad) expect(parse(m)).toBeNull();
    expect(parseClientMessage('{')).toBeNull();
    expect(parseClientMessage(new ArrayBuffer(4))).toBeNull();
  });
});
