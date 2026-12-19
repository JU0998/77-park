// Leitura somente-leitura do state.db do Hermes Agent (node:sqlite) e conversão das mensagens para o formato JSONL
// que o parser do terminal do Claude Code (sources/terminal.ts) já entende. Assim o terminal, a busca, os filtros e o
// histórico funcionam para o Hermes sem reescrever o parser nem tocar no banco do Hermes (aberto com readOnly).
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { MeetingInfo, ShellJob, TaskItem, TaskStatus } from '../../../shared/types';
import { maskedCut, maskSecrets, truncate } from '../../../shared/activity';

export interface HermesDb {
  profile: string;
  path: string;
  /** display_name do profile.yaml do Hermes (nome que o dono deu ao perfil, ex. "Example"); ausente se não houver. */
  label?: string;
}

/** Bancos do Hermes: ~/.hermes/state.db (profile default) e ~/.hermes/profiles/<nome>/state.db. */
export function hermesHome(env: NodeJS.ProcessEnv = process.env, home = process.env.HOME ?? ''): string {
  const h = env.HERMES_HOME?.trim();
  return h || join(home, '.hermes');
}

function profileDisplayName(base: string, profile: string): string | undefined {
  const file = profile === 'default' ? join(base, 'profile.yaml') : join(base, 'profiles', profile, 'profile.yaml');
  try {
    const txt = readFileSync(file, 'utf8');
    // Nome do bot: ui_meta.hermes-bots.title — é o nome que a pessoa usa no Hermes.
    let section = '';
    let inBots = false;
    let botTitle: string | undefined;
    for (const line of txt.split('\n')) {
      const m = /^(\s*)([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
      if (!m) continue;
      const indent = m[1].length;
      const key = m[2];
      let val = m[3].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1).trim();
      if (indent === 0) {
        section = key;
        inBots = false;
      } else if (section === 'ui_meta') {
        if (indent <= 2) inBots = key === 'hermes-bots';
        else if (inBots && key === 'title' && val) botTitle = val;
      }
    }
    if (botTitle) return botTitle;
    const m = /^display_name:\s*(.+?)\s*$/m.exec(txt);
    if (!m) return undefined;
    let v = m[1].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1).trim();
    // "Example 工坊" → "工坊": nomes compostos por prefixo de máquina em ASCII + nome curto em CJK ficam só com o
    // último termo no escritório (janela de nome do personagem é estreita).
    const parts = v.split(/\s+/);
    if (parts.length > 1 && /^[\x00-\x7f]+$/.test(parts[0]) && /[\u3400-\u9fff]/.test(parts[parts.length - 1])) v = parts[parts.length - 1];
    return v || undefined;
  } catch {
    return undefined;
  }
}

export function listHermesDbs(env: NodeJS.ProcessEnv = process.env, home = process.env.HOME ?? ''): HermesDb[] {
  const out: HermesDb[] = [];
  const base = hermesHome(env, home);
  const main = join(base, 'state.db');
  if (existsSync(main)) out.push({ profile: 'default', path: main, label: profileDisplayName(base, 'default') });
  // Profiles: só os que têm state.db próprio (o default fica de fora daqui).
  try {
    for (const name of readdirSync(join(base, 'profiles'))) {
      const p = join(base, 'profiles', name, 'state.db');
      if (existsSync(p)) out.push({ profile: name, path: p, label: profileDisplayName(base, name) });
    }
  } catch {
    // sem pasta de profiles
  }
  return out;
}

export interface HermesSessionRow {
  profile: string;
  id: string;
  title?: string;
  cwd?: string;
  model?: string;
  startedAt: number;
  endedAt?: number;
  lastActivityAt: number;
  messageCount: number;
  toolCallCount: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUsd?: number;
  parentSessionId?: string;
}

export interface HermesMessageRow {
  id: number;
  role: string;
  content: string;
  toolName?: string;
  toolCallId?: string;
  toolCalls?: string;
  reasoning?: string;
  timestamp: number;
}

type Db = DatabaseSync;

function openDb(path: string): Db | undefined {
  try {
    return new DatabaseSync(path, { readOnly: true });
  } catch {
    return undefined;
  }
}

function withDb<T>(path: string, fn: (db: Db) => T, fallback: T): T {
  const db = openDb(path);
  if (!db) return fallback;
  try {
    return fn(db);
  } catch {
    return fallback;
  } finally {
    try {
      db.close();
    } catch {
      // ignore
    }
  }
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Sessões do Hermes dos últimos `days` dias (por último uso), no máximo `limit`. */
export function listHermesSessions(db: HermesDb, days = 7, limit = 200): HermesSessionRow[] {
  const cutoff = (Date.now() - days * 86_400_000) / 1000;
  return withDb(
    db.path,
    (c) => {
      const rows = c
        .prepare(
          `select id, title, display_name, cwd, model, started_at, ended_at, last_activity_at, message_count,
                  tool_call_count, input_tokens, output_tokens, cache_read_tokens, estimated_cost_usd, parent_session_id
             from sessions
            where coalesce(last_activity_at, started_at) >= ?
              and coalesce(hidden, 0) = 0
            order by coalesce(last_activity_at, started_at) desc
            limit ?`,
        )
        .all(cutoff, limit) as Array<Record<string, unknown>>;
      return rows.map((r) => toSessionRow(db.profile, r));
    },
    [],
  );
}

function toSessionRow(profile: string, r: Record<string, unknown>): HermesSessionRow {
  const started = num(r.started_at) || num(r.last_activity_at) || Date.now() / 1000;
  const last = Math.max(num(r.last_activity_at), num(r.ended_at), started);
  return {
    profile,
    id: String(r.id),
    title: str(r.title) || str(r.display_name),
    cwd: str(r.cwd),
    model: str(r.model),
    startedAt: started * 1000,
    endedAt: num(r.ended_at) ? num(r.ended_at) * 1000 : undefined,
    lastActivityAt: last * 1000,
    messageCount: num(r.message_count),
    toolCallCount: num(r.tool_call_count),
    inputTokens: num(r.input_tokens),
    outputTokens: num(r.output_tokens),
    cacheReadTokens: num(r.cache_read_tokens),
    costUsd: num(r.estimated_cost_usd) || undefined,
    parentSessionId: str(r.parent_session_id),
  };
}

/** Uso por profile do Hermes: soma as linhas de session_model_usage pela última atividade (hoje = meia-noite local; semana = desde segunda). */
export function hermesAccountUsage(db: HermesDb, nowMs = Date.now()): import('../../../shared/types').HermesAccountUsage {
  const d = new Date(nowMs);
  const dayStartMs = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dow = (d.getDay() + 6) % 7; // 0 = segunda
  const weekStartMs = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow).getTime();
  const empty = () => ({ tokensIn: 0, tokensOut: 0, tokensCacheRead: 0, costUsd: 0 });
  const today = empty();
  const week = empty();
  type Row = { input_tokens?: number; output_tokens?: number; cache_read_tokens?: number; estimated_cost_usd?: number; last_seen?: number };
  withDb(
    db.path,
    (c) => {
      const rows = c
        .prepare('select input_tokens, output_tokens, cache_read_tokens, estimated_cost_usd, last_seen from session_model_usage where last_seen >= ?')
        .all(weekStartMs / 1000) as Row[];
      for (const r of rows) {
        const add = (p: typeof week) => {
          p.tokensIn += Number(r.input_tokens) || 0;
          p.tokensOut += Number(r.output_tokens) || 0;
          p.tokensCacheRead += Number(r.cache_read_tokens) || 0;
          p.costUsd += Number(r.estimated_cost_usd) || 0;
        };
        add(week);
        if ((Number(r.last_seen) || 0) * 1000 >= dayStartMs) add(today);
      }
    },
    undefined,
  );
  return { today, week, updatedAt: nowMs };
}

export function getHermesSession(db: HermesDb, sessionId: string): HermesSessionRow | undefined {
  return withDb(
    db.path,
    (c) => {
      const r = c
        .prepare(
          `select id, title, display_name, cwd, model, started_at, ended_at, last_activity_at, message_count,
                  tool_call_count, input_tokens, output_tokens, cache_read_tokens, estimated_cost_usd, parent_session_id
             from sessions where id = ?`,
        )
        .get(sessionId) as Record<string, unknown> | undefined;
      return r ? toSessionRow(db.profile, r) : undefined;
    },
    undefined,
  );
}

export function readHermesMessages(dbPath: string, sessionId: string, afterId = 0, limit = 500): HermesMessageRow[] {
  return withDb(
    dbPath,
    (c) => {
      const rows = c
        .prepare(
          `select id, role, content, tool_name, tool_call_id, tool_calls, reasoning_content, timestamp
             from messages
            where session_id = ? and id > ?
            order by id
            limit ?`,
        )
        .all(sessionId, afterId, limit) as Array<Record<string, unknown>>;
      return rows.map((r) => ({
        id: num(r.id),
        role: String(r.role ?? ''),
        content: typeof r.content === 'string' ? r.content : r.content == null ? '' : JSON.stringify(r.content),
        toolName: str(r.tool_name),
        toolCallId: str(r.tool_call_id),
        toolCalls: str(r.tool_calls),
        reasoning: str(r.reasoning_content),
        timestamp: num(r.timestamp),
      }));
    },
    [],
  );
}

/** Último id de mensagem da sessão (para o sync incremental). */
export function lastMessageId(dbPath: string, sessionId: string): number {
  return withDb(
    dbPath,
    (c) => {
      const r = c.prepare(`select max(id) as m from messages where session_id = ?`).get(sessionId) as { m?: number } | undefined;
      return num(r?.m);
    },
    0,
  );
}

/** Nomes das ferramentas do Hermes que o parser do Claude já sabe mostrar, com os argumentos renomeados. */
function toDisplayTool(name: string, args: Record<string, unknown>): { name: string; input: Record<string, unknown> } {
  switch (name) {
    case 'terminal':
    case 'process_manage':
      return {
        name: 'Bash',
        input: typeof args.command === 'string' ? { command: args.command, description: args.description } : args,
      };
    case 'read_file':
      return { name: 'Read', input: { file_path: args.path ?? args.file_path } };
    case 'write_file':
      return { name: 'Write', input: { file_path: args.path ?? args.file_path, content: args.content } };
    case 'patch':
      return {
        name: 'Edit',
        input: { file_path: args.path ?? args.file_path, old_string: args.old_string, new_string: args.new_string },
      };
    case 'search_files':
      return { name: 'Grep', input: { pattern: args.pattern, path: args.path } };
    case 'web_search':
    case 'web_extract':
      return { name: 'WebFetch', input: { url: args.url ?? args.query, prompt: args.query } };
    case 'todo_list':
      return { name: 'TodoWrite', input: args };
    case 'delegate_task':
      return { name: 'Task', input: { description: args.goal ?? args.prompt, prompt: args.goal ?? args.prompt } };
    default:
      return { name, input: args };
  }
}

function iso(tsSec: number): string {
  return new Date(Math.max(0, tsSec * 1000)).toISOString();
}

function parseArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return {};
  try {
    const j = JSON.parse(raw) as unknown;
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function meetingText(value: unknown): string {
  return maskedCut(str(value) ?? '').replace(/!?\[([^\]\n]*)\]\([^()\n]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-+*]|\d+[.)])\s+/gm, '').replace(/(\*\*|__|~~)([^\n]+?)\1/g, '$2').replace(/`/g, '').trim();
}

export function hermesMeeting(path: string, now: number): MeetingInfo | undefined {
  return withDb(path, (db) => {
    // Compare only the last event per room, preferring an active discussion to a settled one.
    const room = db.prepare(`select r.room_id, r.name, r.members_json, e.created_at,
        (e.kind != 'room.activity' or e.created_at > ?) as active
      from hosted_rooms r join hosted_room_events e on e.room_id = r.room_id and e.seq =
        (select max(seq) from hosted_room_events where room_id = r.room_id)
      where r.disbanded_at is null order by active desc, e.created_at desc, r.room_id limit 1`).get((now - 120_000) / 1000);
    if (!room) return undefined;
    const members: unknown = JSON.parse(String(room.members_json));
    if (!Array.isArray(members)) return undefined;
    const byId = new Map<string, { profile: string; name: string }>();
    for (const member of members) {
      const m = parseArgs(member);
      const profile = str(m.profile);
      if (profile) byId.set(str(m.member_id) ?? profile, { profile, name: maskedCut(str(m.display_name) ?? profile, 80) });
    }
    const meeting: MeetingInfo = { roomId: String(room.room_id), name: maskedCut(String(room.name), 80), topic: '', round: 0,
      status: room.active ? 'discussing' : 'ended', participants: [...byId.values()], speakers: [],
      updatedAt: num(room.created_at) * 1000, startedAt: 0 };
    const events = db.prepare(`select kind, actor_json, payload_json, created_at from hosted_room_events
      where room_id = ? and seq >= coalesce((select max(seq) from hosted_room_events where room_id = ? and kind = 'message.user'), 0)
      order by seq`).all(meeting.roomId, meeting.roomId);
    const texts = new Map<string, string>();
    let approved = '', latest = '';
    for (const event of events) {
      const p = parseArgs(event.payload_json);
      const at = num(event.created_at) * 1000;
      meeting.startedAt ||= at;
      meeting.round = Math.max(meeting.round, num(p.round_index));
      const id = str(p.member_id) ?? '';
      if (event.kind === 'message.user') meeting.topic = truncate(meetingText(p.text), 200);
      if (event.kind === 'message.member') {
        const actor = parseArgs(event.actor_json);
        const member = byId.get(id) ?? { profile: str(actor.profile) ?? id, name: maskedCut(str(actor.display_name) ?? id, 80) };
        const text = meetingText(p.text);
        if (!text || !member.profile) continue;
        texts.set(id, text);
        latest = text;
        meeting.speakers.push({ ...member, at, text: truncate(text, 200) });
      }
      if (event.kind === 'turn.settled' && p.passed === true) approved = texts.get(id) ?? '';
    }
    const bullets = (approved || latest).split(/\n+|(?<=[。！？.!?])\s*/u).map((s) => truncate(s, 80)).filter(Boolean).slice(0, 5);
    if (bullets.length) meeting.plan = { title: meeting.topic || meeting.name, bullets };
    return meeting;
  }, undefined);
}

function looksError(content: string): boolean {
  const s = content.trimStart();
  return /^\{\s*"status"\s*:\s*"(error|failed)"/.test(s) || /"success"\s*:\s*false/.test(s.slice(0, 400));
}

/**
 * Converte mensagens do Hermes em linhas JSONL no formato do Claude Code (o que sources/terminal.ts interpreta).
 * Mensagens de sistema/compactação viram entradas 'system' simplificadas só quando fazem sentido.
 */
export function hermesMessagesToLines(rows: readonly HermesMessageRow[], model?: string): string[] {
  const out: string[] = [];
  for (const r of rows) {
    const at = iso(r.timestamp || Date.now() / 1000);
    const uuid = `hermes-${r.id}`;
    if (r.role === 'user') {
      if (!r.content.trim()) continue;
      out.push(
        JSON.stringify({
          type: 'user',
          uuid,
          timestamp: at,
          message: { role: 'user', content: [{ type: 'text', text: r.content }] },
        }),
      );
    } else if (r.role === 'assistant') {
      const blocks: Array<Record<string, unknown>> = [];
      if (r.reasoning?.trim()) blocks.push({ type: 'thinking', thinking: r.reasoning });
      if (r.content.trim()) blocks.push({ type: 'text', text: r.content });
      let calls: Array<Record<string, unknown>> = [];
      if (r.toolCalls) {
        try {
          const parsed = JSON.parse(r.toolCalls) as unknown;
          if (Array.isArray(parsed)) calls = parsed.filter((x) => x && typeof x === 'object') as Array<Record<string, unknown>>;
        } catch {
          calls = [];
        }
      }
      for (const tc of calls) {
        const fn = (tc.function && typeof tc.function === 'object' ? tc.function : tc) as Record<string, unknown>;
        const rawName = typeof fn.name === 'string' ? fn.name : 'ferramenta';
        const args = parseArgs(fn.arguments ?? tc.input ?? tc.args);
        const view = toDisplayTool(rawName, args);
        blocks.push({
          type: 'tool_use',
          id: String(tc.call_id ?? tc.id ?? tc.tool_call_id ?? `hermes-call-${r.id}`),
          name: view.name,
          input: view.input,
        });
      }
      if (!blocks.length) continue;
      out.push(
        JSON.stringify({
          type: 'assistant',
          uuid,
          timestamp: at,
          message: { id: `hermes-m-${r.id}`, role: 'assistant', model: model ?? undefined, content: blocks },
        }),
      );
    } else if (r.role === 'tool') {
      const id = r.toolCallId ?? `hermes-call-${r.id}`;
      const block: Record<string, unknown> = { type: 'tool_result', tool_use_id: id, content: r.content };
      if (looksError(r.content) || r.content.startsWith('<tool_use_error>')) block.is_error = true;
      out.push(
        JSON.stringify({
          type: 'user',
          uuid,
          timestamp: at,
          message: { role: 'user', content: [block] },
        }),
      );
    }
  }
  return out;
}

// ---------------------------------------------------------------- transcrições-sombra (JSONL para o parser do Claude)

export interface ShadowSyncState {
  lastId: number;
  size?: number;
}

function safeName(s: string): string {
  return s.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 160) || 'sessao';
}

export function shadowPath(dataDir: string, profile: string, sessionId: string): string {
  const plain = /^[a-z0-9]{1,160}$/.test(profile) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(profile);
  const dir = plain ? profile : `~${createHash('sha256').update(profile, 'utf16le').digest('hex')}`;
  return join(dataDir, 'hermes', 'transcripts', dir, `${safeName(sessionId)}.jsonl`);
}

/** Sincroniza (incremental) as mensagens da sessão para o arquivo JSONL; devolve o número de linhas novas. */
export function syncShadowFile(
  dataDir: string,
  dbPath: string,
  profile: string,
  sessionId: string,
  state: ShadowSyncState,
  model?: string,
): number {
  const path = shadowPath(dataDir, profile, sessionId);
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  if (!existsSync(path)) writeFileSync(path, '', { flag: 'wx', mode: 0o600 });
  chmodSync(path, 0o600);
  const size = statSync(path).size;
  if (state.size !== size) {
    // Another reader may have advanced the shared transcript since this cursor last synced.
    const text = size ? readFileSync(path, 'utf8').trimEnd() : '';
    state.lastId = text ? Number(JSON.parse(text.slice(text.lastIndexOf('\n') + 1)).uuid.slice('hermes-'.length)) : 0;
    state.size = size;
  }
  let total = 0;
  // Lê em blocos até alcançar o fim (uma sessão longa tem centenas de mensagens).
  for (let round = 0; round < 20; round++) {
    const rows = readHermesMessages(dbPath, sessionId, state.lastId, 500);
    if (!rows.length) break;
    const lines = hermesMessagesToLines(rows, model);
    if (lines.length) {
      const chunk = `${lines.join('\n')}\n`;
      appendFileSync(path, chunk, { mode: 0o600 });
      state.size = (state.size ?? size) + Buffer.byteLength(chunk);
    }
    state.lastId = rows[rows.length - 1].id;
    total += lines.length;
    if (rows.length < 500) break;
  }
  return total;
}

/** Reconstrói o arquivo inteiro (usado pelo histórico de sessões encerradas). */
export function writeShadowFile(dataDir: string, dbPath: string, profile: string, sessionId: string, model?: string): string {
  const path = shadowPath(dataDir, profile, sessionId);
  const state: ShadowSyncState = { lastId: 0 };
  syncShadowFile(dataDir, dbPath, profile, sessionId, state, model);
  return path;
}

export function fileSize(path: string): number {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------- contexto e memória (estimativa por profile)

/** Janela de contexto assumida quando o modelo não informa (Hermes usa 200k como fallback em models.dev). */
export const HERMES_DEFAULT_CONTEXT_WINDOW = 200_000;

/** Estimativa de contexto ocupado: caracteres das mensagens ativas / 4 (mesma regra ~4 chars/token). */
export function hermesContextTokens(dbPath: string, sessionId: string): number {
  return withDb(
    dbPath,
    (c) => {
      const r = c
        .prepare(
          `select coalesce(sum(length(coalesce(content, '')) + length(coalesce(reasoning, '')) + length(coalesce(tool_calls, ''))), 0) as n
             from messages where session_id = ? and active = 1`,
        )
        .get(sessionId) as { n?: unknown } | undefined;
      return Math.round((Number(r?.n) || 0) / 4);
    },
    0,
  );
}

/** Memória do profile (MEMORY.md / USER.md em characters usados vs limites de config.yaml). */
export function hermesMemory(profile: string, env: NodeJS.ProcessEnv = process.env, home = process.env.HOME ?? ''): Omit<import('../../../shared/types').HermesAgentMeta, 'contextTokens' | 'contextWindow'> {
  const base = hermesHome(env, home);
  const dir = profile === 'default' ? base : join(base, 'profiles', profile);
  let memoryLimit = 11_000;
  let userLimit = 6_875;
  try {
    const cfg = readFileSync(join(dir, 'config.yaml'), 'utf8');
    const m = /^\s*memory_char_limit:\s*(\d+)/m.exec(cfg);
    const u = /^\s*user_char_limit:\s*(\d+)/m.exec(cfg);
    if (m) memoryLimit = Number(m[1]) || memoryLimit;
    if (u) userLimit = Number(u[1]) || userLimit;
  } catch {
    // sem config: fica o padrão
  }
  // Hermes limita por caracteres (len do Python), não por bytes UTF-8: um ideograma ocupa 3 bytes mas conta 1.
  const count = (f: string) => {
    try {
      return [...readFileSync(join(dir, 'memories', f), 'utf8')].length;
    } catch {
      return 0;
    }
  };
  return { memoryUsed: count('MEMORY.md'), memoryLimit, userUsed: count('USER.md'), userLimit };
}

// ---------------------------------------------------------------- tarefas e shells (espelho do state.db)

type TodoRow = { id?: string; content?: string; title?: string; status?: string };

/** Tarefas do Hermes: último resultado do tool `todo_list` (JSON {todos:[{id,content,status}]}). */
export function hermesTasks(dbPath: string, sessionId: string): TaskItem[] {
  return withDb(
    dbPath,
    (c) => {
      const r = c
        .prepare("select content from messages where session_id = ? and tool_name = 'todo_list' order by id desc limit 1")
        .get(sessionId) as { content?: unknown } | undefined;
      const raw = typeof r?.content === 'string' ? r.content : '';
      if (!raw.trim()) return [];
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return [];
      }
      const list = (parsed as { todos?: unknown }).todos;
      if (!Array.isArray(list)) return [];
      const out: TaskItem[] = [];
      list.forEach((it, i) => {
        const t = it as TodoRow;
        const title = String(t.content ?? t.title ?? '').trim();
        if (!title) return;
        const st = String(t.status ?? '').toLowerCase();
        const status: TaskStatus = st === 'completed' || st === 'done' ? 'completed' : st === 'in_progress' || st === 'active' ? 'in_progress' : 'pending';
        out.push({ id: String(t.id ?? `t${i + 1}`), title: truncate(maskSecrets(title), 120), status });
      });
      return out.slice(0, 50);
    },
    [],
  );
}

function shellLabel(command: string): string {
  const first = command.split(/\r?\n/).find((l) => l.trim()) ?? command;
  return truncate(maskSecrets(first.trim()), 46);
}

/**
 * Shells que o agente está esperando: chamadas `terminal`/`execute_code` ainda sem resultado (primeiro plano, ou
 * segundo plano subindo) e processos em segundo plano (`terminal background=true` → `proc_…`) ainda não encerrados.
 */
export function hermesShells(dbPath: string, sessionId: string, nowMs: number): ShellJob[] {
  return withDb(
    dbPath,
    (c) => {
      const jobs: ShellJob[] = [];
      type Call = { id?: string; function?: { name?: string; arguments?: string } };
      const parseArgs = (s: string | undefined): Record<string, unknown> => {
        if (!s) return {};
        try {
          const v = JSON.parse(s);
          return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
        } catch {
          return {};
        }
      };
      // (1) chamadas pendentes (sem mensagem de resultado)
      const pendingRows = c
        .prepare(
          `select id, timestamp, tool_calls from messages
            where session_id = ? and tool_calls is not null
              and (tool_calls like '%"name": "terminal"%' or tool_calls like '%"name": "execute_code"%' or tool_calls like '%"name": "process_manage"%')
            order by id desc limit 6`,
        )
        .all(sessionId) as { id: number; timestamp: number; tool_calls: string }[];
      for (const row of pendingRows) {
        let calls: Call[];
        try {
          calls = JSON.parse(row.tool_calls) as Call[];
        } catch {
          continue;
        }
        for (const call of Array.isArray(calls) ? calls : []) {
          const name = call.function?.name;
          if (name !== 'terminal' && name !== 'execute_code' && name !== 'process_manage') continue;
          if (!call.id) continue;
          const done = c.prepare('select 1 from messages where session_id = ? and tool_call_id = ? limit 1').get(sessionId, call.id);
          if (done) continue;
          const args = parseArgs(call.function?.arguments);
          const command = typeof args.command === 'string' ? args.command : typeof args.code === 'string' ? args.code : name;
          const started = Math.min(nowMs, Math.round(Number(row.timestamp) * 1000));
          jobs.push({
            id: call.id,
            label: shellLabel(command),
            ...(command ? { command: truncate(maskSecrets(command), 300) } : {}),
            startedAt: started,
            background: args.background === true || name === 'process_manage',
            kind: 'shell',
          });
        }
      }
      // (2) processos em segundo plano já iniciados (resultado com session_id proc_…)
      const bgRows = c
        .prepare(
          `select id, timestamp, tool_calls from messages
            where session_id = ? and tool_calls like '%"name": "terminal"%' and tool_calls like '%background%'
            order by id desc limit 12`,
        )
        .all(sessionId) as { id: number; timestamp: number; tool_calls: string }[];
      for (const row of bgRows) {
        let calls: Call[];
        try {
          calls = JSON.parse(row.tool_calls) as Call[];
        } catch {
          continue;
        }
        for (const call of Array.isArray(calls) ? calls : []) {
          if (call.function?.name !== 'terminal' || !call.id) continue;
          const args = parseArgs(call.function?.arguments);
          if (args.background !== true) continue;
          const started = Math.round(Number(row.timestamp) * 1000);
          if (nowMs - started > 30 * 60_000) continue;
          const res = c
            .prepare("select content from messages where session_id = ? and tool_call_id = ? and role = 'tool' limit 1")
            .get(sessionId, call.id) as { content?: unknown } | undefined;
          const txt = typeof res?.content === 'string' ? res.content : '';
          let proc = '';
          let pid = 0;
          try {
            const j = JSON.parse(txt) as { session_id?: unknown; pid?: unknown };
            proc = String(j.session_id ?? '');
            pid = Number(j.pid) || 0;
          } catch {
            proc = '';
          }
          if (!proc) continue;
          // encerrado? o pid ainda existe? (mesmo usuário, mesma máquina)
          let alive = true;
          if (pid > 1) {
            try {
              process.kill(pid, 0);
            } catch (e) {
              if ((e as NodeJS.ErrnoException).code === 'ESRCH') alive = false;
            }
          }
          // encerrado? alguma mensagem posterior sobre este proc com status final
          const later = c
            .prepare('select content from messages where session_id = ? and id > ? and content like ? order by id desc limit 5')
            .all(sessionId, row.id, `%${proc}%`) as { content?: unknown }[];
          const ended =
            !alive ||
            later.some((m) => {
              const s = typeof m.content === 'string' ? m.content : '';
              return /"status":\s*"(exited|killed|stopped|failed|completed)"/.test(s) || /"(exited|killed|stopped)":\s*true/.test(s);
            });
          if (ended) continue;
          const command = typeof args.command === 'string' ? args.command : '';
          jobs.push({
            id: proc,
            label: shellLabel(command || 'background'),
            ...(command ? { command: truncate(maskSecrets(command), 300) } : {}),
            startedAt: started,
            background: true,
            kind: 'shell',
          });
        }
      }
      const seen = new Set<string>();
      return jobs.filter((j) => (seen.has(j.id) ? false : (seen.add(j.id), true)));
    },
    [],
  );
}
