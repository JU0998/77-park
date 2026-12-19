// Fonte nativa do Hermes Agent: eventos -> conta por profile, personagem, atividades, status, subagentes e TTL.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { HermesHistory } from './history';
import { syncShadowFile } from './db';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { shadowPath, type HermesDb } from './db';
import { AccountsService } from '../../accounts/service';
import { setQuiet } from '../../log';
import { NameStore } from '../../model/names';
import { DONE_GRACE_MS, Office } from '../../model/office';
import { HermesSource, type HermesEvent } from './source';

setQuiet(true);

const CWD = '/projetos/hermes-app';
const SESSIONS_SCHEMA = `create table sessions (id text, title text, display_name text, cwd text, model text, started_at real,
  ended_at real, last_activity_at real, message_count integer, tool_call_count integer, input_tokens integer,
  output_tokens integer, cache_read_tokens integer, estimated_cost_usd real, parent_session_id text)`;

let stops: Array<() => void> = [];
afterEach(() => {
  for (const s of stops) s();
  stops = [];
});

function setup(opts: { ttlMin?: number; dbs?: HermesDb[] } = {}) {
  let clock = 1_800_000_000_000;
  const now = () => clock;
  const late: { office?: Office } = {};
  const accounts = new AccountsService({ dirs: [], home: '/home/x', env: {}, now, onChange: () => late.office?.markDirty() });
  const office = new Office({
    names: new NameStore(null),
    version: 'teste',
    startedAt: clock,
    accounts: (s) => accounts.list(s),
    sources: () => [],
    accountName: (id) => accounts.find(id)?.detected.name,
    now,
  });
  late.office = office;
  const source = new HermesSource({ accounts, office, now, sweep: false, ttlMin: opts.ttlMin, dbs: opts.dbs ?? [] });
  stops.push(() => source.stop());
  const ev = (e: Partial<HermesEvent> & Pick<HermesEvent, 'event'>) => source.applyEvent({ session: 's1', cwd: CWD, profile: 'default', ...e });
  return {
    accounts,
    office,
    source,
    ev,
    advance(ms: number) {
      clock += ms;
    },
    agent: (id = 'hermes:default:s1') => office.get(id),
  };
}

describe('HermesSource', () => {
  it('polls a meeting without live agents and expires the settled room in snapshots', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hb-meeting-'));
    const path = join(dir, 'state.db');
    const db = new DatabaseSync(path);
    stops.push(() => { db.close(); rmSync(dir, { recursive: true, force: true }); vi.useRealTimers(); });
    db.exec(`create table hosted_rooms (room_id text, name text, members_json text, disbanded_at real);
      create table hosted_room_events (room_id text, seq integer, kind text, actor_json text, payload_json text, created_at real);
      insert into hosted_rooms values ('r','Test','[{"profile":"p","display_name":"Pat"},{"profile":"q"}]',null);`);
    const w = setup({ dbs: [{ profile: 'default', path }] });
    vi.useFakeTimers();
    w.source.start();
    const event = db.prepare("insert into hosted_room_events values ('r',?,?, '{}',?,1800000000)");
    event.run(1, 'message.user', '{"text":"**Budget**"}');
    event.run(2, 'message.member', JSON.stringify({ member_id: 'p', text: '- Ship\n- **Review**', round_index: 1 }));
    event.run(3, 'message.member', '{"member_id":"q","text":"Other"}');
    event.run(4, 'turn.settled', '{"member_id":"p","passed":true}');
    vi.advanceTimersByTime(1500);
    const meeting = w.office.commit().snapshot.meeting;
    expect(meeting).toMatchObject({ name: 'Test', status: 'discussing', participants: [{ profile: 'p', name: 'Pat' }, { profile: 'q' }],
      topic: 'Budget', round: 1, speakers: [{ name: 'Pat', text: 'Ship Review' }, { text: 'Other' }], plan: { bullets: ['Ship', 'Review'] } });
    event.run(5, 'message.user', '{"text":"New topic"}');
    event.run(6, 'message.member', JSON.stringify({ member_id: 'q', text: `Bearer ${'x'.repeat(30)}\n${'A'.repeat(240)}\nB\nC\nD\nE` }));
    vi.advanceTimersByTime(1500);
    const next = w.office.commit().snapshot.meeting!;
    expect(next.speakers).toHaveLength(1);
    expect(next.speakers[0].text).toHaveLength(200);
    expect(next.plan?.bullets).toEqual(['Bearer ***', `${'A'.repeat(79)}…`, 'B', 'C', 'D']);
    event.run(7, 'room.activity', '{}');
    w.advance(120000);
    vi.advanceTimersByTime(1500);
    expect(w.office.commit().snapshot.meeting?.status).toBe('ended');
    db.exec('delete from hosted_room_events');
    vi.advanceTimersByTime(1500);
    expect(w.office.commit().snapshot.meeting).toBeUndefined();
  });

  it('o primeiro evento cria a conta do profile e o personagem na sala do agente', () => {
    const w = setup();
    expect(w.ev({ event: 'start', title: 'Refatorar o login', model: 'deepseek-flash' })).toEqual({ ok: true });
    const a = w.agent();
    expect(a).toMatchObject({ provider: 'hermes', account: 'hermes-default', kind: 'main', status: 'idle', sessionId: 's1', title: 'Refatorar o login', model: 'deepseek-flash' });
    const acc = w.accounts.entriesOf('hermes');
    expect(acc.map((e) => [e.id, e.detected.name, e.detected.short])).toEqual([['hermes-default', 'default', 'D']]);
    expect(w.source.sources()).toEqual([{ label: 'default', provider: 'hermes', path: 'hermes:default', sessions: 1, ok: true }]);
    expect(w.office.roomPath(a!.roomId)).toBe('/hermes/default');
  });

  it('sem cwd no primeiro evento, recusa; depois de conhecida dispensa o cwd', () => {
    const w = setup();
    const r = w.source.applyEvent({ session: 's1', event: 'activity', kind: 'run' });
    expect(r.ok).toBe(false);
    expect(w.agent()).toBeUndefined();
    w.ev({ event: 'start' });
    expect(w.source.applyEvent({ session: 's1', event: 'idle' })).toEqual({ ok: true });
  });

  it('activity deixa trabalhando, waiting levanta a mão, idle volta a ocioso', () => {
    const w = setup();
    w.ev({ event: 'start' });
    w.ev({ event: 'activity', kind: 'run' });
    expect(w.agent()?.status).toBe('working');
    expect(w.agent()?.activity).toMatchObject({ kind: 'run', icon: '💻' });
    expect(w.agent()?.activity?.text).toBe('Executando um comando');
    expect(w.agent()?.stats.toolCalls).toBe(1);

    w.advance(1_000);
    w.ev({ event: 'waiting' });
    expect(w.agent()?.status).toBe('waiting');
    expect(w.agent()?.waitingFor).toBe('responder no terminal');

    w.advance(1_000);
    w.ev({ event: 'idle' });
    expect(w.agent()?.status).toBe('idle');
  });

  it('eventos de profiles diferentes são contas e personagens separados', () => {
    const w = setup();
    w.ev({ event: 'start', session: 'a', profile: 'default' });
    w.ev({ event: 'start', session: 'b', profile: 'security', cwd: '/projetos/example' });
    expect(w.agent('hermes:default:a')?.account).toBe('hermes-default');
    expect(w.agent('hermes:security:b')?.account).toBe('hermes-security');
    expect(w.accounts.entriesOf('hermes').map((e) => e.id).sort()).toEqual(['hermes-default', 'hermes-security']);
  });

  it('keeps same-label profiles in separate rooms, including out-of-order child events', () => {
    const w = setup();
    w.ev({ event: 'subagent_start', profile: 'beta', session: 'child', parentSession: 's1' });
    for (const profile of ['alpha', 'beta']) w.ev({ event: 'start', profile, profileLabel: 'Team' });
    const alpha = w.agent('hermes:alpha:s1')!;
    const beta = w.agent('hermes:beta:s1')!;
    expect(alpha.roomId).not.toBe(beta.roomId);
    w.ev({ event: 'start', profile: 'alpha', session: 'second' });
    expect(w.agent('hermes:alpha:second')?.roomId).toBe(alpha.roomId);
    w.ev({ event: 'subagent_stop', profile: 'alpha', session: 'child' });
    expect(w.agent('hermes:beta:child')).toMatchObject({ parentId: beta.id, roomId: beta.roomId, status: 'working' });
  });

  it('reserves canonical rooms before Office normalizes their paths again', () => {
    const w = setup();
    for (const [i, profileLabel] of ['Team', 'Team /', ' Team \\ /  '].entries()) {
      w.ev({ event: 'start', profile: `p${i}`, profileLabel });
      expect(w.agent(`hermes:p${i}:s1`)?.roomId).toBe(i ? `/hermes/Team (${i + 1})` : '/hermes/Team');
    }
  });

  it('keeps shadow directories distinct on case-insensitive disks and inside transcripts', () => {
    const root = join(tmpdir(), 'fictional-shadow');
    const dir = (p: string) => dirname(shadowPath(root, p, 's1'));
    const profiles = ['team one', 'team_one', 'TEAM_ONE', '.', '..', 'a/b', 'a'.repeat(160) + 'x', 'a'.repeat(160) + 'y'];
    expect(new Set(profiles.map(p => dir(p).toLowerCase())).size).toBe(profiles.length);
    for (const p of profiles) expect(dirname(dir(p))).toBe(join(root, 'hermes', 'transcripts'));
    expect(dir(basename(dir('team one')))).not.toBe(dir('team one'));
    for (const p of ['default', 'security', 'robotics', 'archive', 'voice', 'music', 'bionics']) expect(basename(dir(p))).toBe(p);
  });

  it('keeps history reopens and live cursor updates private and duplicate-free', () => {
    const root = mkdtempSync(join(tmpdir(), 'hb-history-'));
    const path = join(root, 'state.db');
    const db = new DatabaseSync(path);
    stops.push(() => { db.close(); rmSync(root, { recursive: true, force: true }); });
    db.exec(`${SESSIONS_SCHEMA}; insert into sessions(id) values ('s1');
      create table messages(id integer primary key, session_id, role, content, tool_name, tool_call_id, tool_calls, reasoning_content, timestamp);`);
    const add = db.prepare("insert into messages(session_id,role,content,timestamp) values ('s1','user',?,1)");
    const history = new HermesHistory({ accounts: () => [], dbs: [{ profile: 'default', path }], dataDir: root, openAgentOf: () => undefined });
    const shadow = shadowPath(root, 'default', 's1');
    const cursor = { lastId: 0 };
    const sync = () => syncShadowFile(root, path, 'default', 's1', cursor);
    const open = () => expect(history.resolve('hermes-default', 's1')).toMatchObject({ path: shadow });
    const ids = () => readFileSync(shadow, 'utf8').trim().split('\n').map(line => JSON.parse(line).uuid);
    add.run('one');
    open();
    if (process.platform !== 'win32') {
      for (const [p, mode] of [[dirname(shadow), 0o700], [shadow, 0o600]] as const) {
        expect.soft(statSync(p).mode & 0o777).toBe(mode);
        chmodSync(p, mode | 0o044);
      }
    }
    open();
    expect.soft(ids()).toEqual(['hermes-1']);
    sync();
    add.run('two');
    open();
    add.run('three');
    sync();
    expect(ids()).toEqual(['hermes-1', 'hermes-2', 'hermes-3']);
    if (process.platform !== 'win32') {
      expect(statSync(dirname(shadow)).mode & 0o777).toBe(0o700);
      expect(statSync(shadow).mode & 0o777).toBe(0o600);
    }
  });

  it('preserves the seven distinct department room ids', () => {
    const w = setup();
    for (const [profile, profileLabel] of Object.entries({ default: '调度大厅', security: '防护中枢', robotics: '智造车间',
      archive: '档案馆', voice: '配音棚', music: '音乐工坊', bionics: '仿生实验室' })) {
      w.ev({ event: 'start', profile, profileLabel });
      expect(w.agent(`hermes:${profile}:s1`)?.roomId).toBe(`/hermes/${profileLabel}`);
    }
  });

  it('subagent_start cria um personagem filho na sala do pai; subagent_stop o conclui', () => {
    const w = setup();
    w.ev({ event: 'start', session: 'pai' });
    expect(w.ev({ event: 'subagent_start', session: 'filho', parentSession: 'pai', role: 'Explore' })).toEqual({ ok: true });
    const filho = w.agent('hermes:default:filho');
    expect(filho).toMatchObject({ provider: 'hermes', kind: 'sub', parentId: 'hermes:default:pai', role: 'Explore' });
    expect(filho?.roomId).toBe(w.agent('hermes:default:pai')?.roomId);
    // Atividade do filho chega pelo session id dele.
    w.ev({ event: 'activity', session: 'filho', kind: 'read' });
    expect(filho?.stats.toolCalls).toBe(1);
    w.ev({ event: 'subagent_stop', session: 'filho' });
    expect(w.agent('hermes:default:filho')?.status).toBe('done');
  });

  it('keeps a verified open titled conversation at rest across TTL, never an ended or delegated one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hb-rest-'));
    const path = join(dir, 'state.db');
    const db = new DatabaseSync(path);
    stops.push(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
    db.exec(`${SESSIONS_SCHEMA};
      insert into sessions(id,title,message_count,parent_session_id) values
        ('s1','Blue',3,null),('other','Draft',2,'s1'),('empty','',1,null),('blank','Draft',0,null);`);
    const w = setup({ ttlMin: 1, dbs: [{ profile: 'default', path }] });
    for (const session of ['s1','other','empty','blank','absent']) w.ev({ event: 'idle', session });
    const name = w.agent()?.name;
    const complete = vi.spyOn(w.office, 'completeSub');
    w.ev({ event: 'subagent_start', parentSession: 's1', session: 'child' });
    expect(w.agent('hermes:default:child')).toMatchObject({ kind: 'sub', status: 'working', parentId: 'hermes:default:s1' });
    w.advance(61000);
    w.source.sweep(); w.source.sweep();
    expect(w.agent()?.status).toBe('idle');
    expect(w.agent('hermes:default:child')?.status).toBe('done');
    expect.soft(complete.mock.calls).toEqual([['hermes:default:child', { notify: false }]]);
    w.ev({ event: 'end', session: 'child' });
    w.ev({ event: 'subagent_stop', session: 'child' });
    w.advance(DONE_GRACE_MS + 61000);
    w.source.sweep();
    w.office.tick();
    w.ev({ event: 'activity', session: 'child', kind: 'read' }); // includes cwd
    expect(w.agent('hermes:default:child')).toBeUndefined();
    expect(complete).toHaveBeenCalledTimes(1);
    w.ev({ event: 'subagent_start', parentSession: 's1', session: 'child' });
    expect(w.agent('hermes:default:child')).toMatchObject({ kind: 'sub', status: 'working', parentId: 'hermes:default:s1' });
    w.ev({ event: 'subagent_stop', session: 'child' });
    expect(complete.mock.calls[1]).toEqual(['hermes:default:child']);
    expect(w.agent()?.status).toBe('idle');
    expect(w.source.sources()[0].sessions).toBe(1);
    w.ev({ event: 'prompt', text: 'new turn' });
    expect(w.agent()?.name).toBe(name);
    expect(w.agent()?.status).toBe('working');
    w.ev({ event: 'idle' });
    db.exec(`update sessions set ended_at=1800000020 where id='s1'`);
    w.advance(61000);
    w.source.sweep();
    expect(w.agent()?.status).toBe('offline');
  });

  it('checks TTL against the exact profile database when slugs collide', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hb-profile-ttl-'));
    stops.push(() => rmSync(dir, { recursive: true, force: true }));
    const dbs = ['team.a', 'team-a'].map(profile => {
      const path = join(dir, `${profile}.db`);
      const db = new DatabaseSync(path);
      db.exec(SESSIONS_SCHEMA);
      db.prepare('insert into sessions(id,title,message_count,ended_at) values (?,?,1,?)').run('s1', 'Review', profile === 'team.a' ? null : 1800000000);
      db.close();
      return { profile, path };
    });
    const w = setup({ ttlMin: 1, dbs });
    for (const { profile } of dbs) w.ev({ event: 'idle', profile });
    w.advance(61000);
    w.source.sweep();
    expect(w.agent('hermes:team-a:s1')?.status).toBe('offline');
    expect(w.agent('hermes:team.a:s1')?.status).toBe('idle');
  });

  it('sessão sem eventos além do TTL sai sozinha (e leva os filhos)', () => {
    const w = setup({ ttlMin: 10 });
    w.ev({ event: 'start', session: 'pai' });
    w.ev({ event: 'subagent_start', session: 'filho', parentSession: 'pai' });
    w.advance(9 * 60_000);
    w.ev({ event: 'idle', session: 'pai' });
    w.advance(11 * 60_000);
    w.source.sweep();
    expect(w.agent('hermes:default:pai')?.status).toBe('offline');
    expect(w.agent('hermes:default:filho')?.status).not.toBe('working');
  });

  it('end tira o personagem; end de sessão desconhecida não falha', () => {
    const w = setup();
    expect(w.ev({ event: 'end', session: 'nunca-vista' })).toEqual({ ok: true });
    w.ev({ event: 'start' });
    expect(w.ev({ event: 'end' })).toEqual({ ok: true });
    expect(w.agent()?.status).toBe('offline');
    expect(w.source.sources()[0].sessions).toBe(0);
  });
});
