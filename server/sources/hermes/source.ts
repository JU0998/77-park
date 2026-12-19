// Fonte nativa do Hermes Agent (Nous Research): eventos dos hooks do plugin `habblaud_hermes` em
// POST /api/hermes/events (server/hermes/http.ts).
//
// Diferente da fonte externa (sources/external/): uma CONTA por profile do Hermes (default, example, ...), e os
// subagentes do delegate_task entram como personagens filhos (subagent_start/subagent_stop), na mesma sala do pai.
// Sem arquivo de conversa próprio: o terminal e o histórico vêm do state.db do Hermes (sources/hermes/transcript.ts,
// fase seguinte). Sessão sem eventos por HABBLAUD_HERMES_TTL minutos (padrão 30) sai sozinha.
//
// Eventos (campo `event`):
//   start           a sessão abriu (o personagem chega ocioso)
//   prompt          nova instrução (`text`): fica trabalhando
//   activity        o que está fazendo agora: `kind` (+ `text` opcional; sem texto, o rótulo padrão do kind)
//   waiting         precisa de você (`text` = o motivo; sem texto, "responder no terminal")
//   idle            terminou o turno
//   end             a sessão fechou (o personagem vai embora)
//   subagent_start  começa um subagente (`session` = filho, `parentSession` = pai, `role` = child_role)
//   subagent_stop   o subagente terminou (`session` = filho)
import type { Activity, ActivityKind, AgentStats, AgentStatus, HermesAgentMeta, SourceInfo, TaskItem } from '../../../shared/types';
import type { AgentSource } from '../source';
import { normalizeCwd } from '../../model/rooms';
import { KIND_ICONS } from '../external/source';
import { maskSecrets, truncate } from '../../../shared/activity';
import { tr } from '../../../shared/i18n';
import { hermesMeeting, listHermesDbs, shadowPath, syncShadowFile, getHermesSession, hermesAccountUsage, hermesTasks, hermesShells, hermesContextTokens, hermesMemory, HERMES_DEFAULT_CONTEXT_WINDOW, type HermesDb, type ShadowSyncState } from './db';

export const HERMES_EVENTS = ['start', 'prompt', 'activity', 'waiting', 'idle', 'end', 'subagent_start', 'subagent_stop'] as const;
export type HermesEventName = (typeof HERMES_EVENTS)[number];

/** Um evento do Hermes já validado (parseHermesEvent em server/hermes/http.ts). */
export interface HermesEvent {
  /** Id estável da sessão no Hermes (`local-…`). Num subagent_* o id do filho. */
  session: string;
  event: HermesEventName;
  /** Profile do Hermes (default, example, ...). Ausente = "default". Vira a conta (`hermes-<profile>`). */
  profile?: string;
  /** Nome de exibição da conta (default: o profile). */
  profileLabel?: string;
  /** Pasta do projeto (absoluta). Obrigatória no primeiro evento de uma sessão principal. */
  cwd?: string;
  title?: string;
  model?: string;
  /** activity: tipo; activity/waiting: texto. */
  kind?: ActivityKind;
  text?: string;
  detail?: string;
  /** subagent_*: sessão do pai (obrigatória em subagent_start). */
  parentSession?: string;
  /** subagent_*: papel/tipo do subagente (child_role). */
  role?: string;
}

export type HermesApplyResult = { ok: true } | { ok: false; error: string };

export const DEFAULT_TTL_MIN = 30;
const SWEEP_MS = 30_000;
const MAX_TEXT = 46;
const MAX_DETAIL = 300;
const MAIN_ROLE = tr('Agente Hermes');

/** Cores das contas Hermes (distintas das do Claude Code e do Codex), na ordem em que os profiles aparecem. */
const HERMES_COLORS = ['#38bdf8', '#c084fc', '#fbbf24', '#34d399', '#f87171', '#a3e635'] as const;

function sessionKey(profile: string, session: string): string {
  return `hermes:${profile.replace(/[%:]/g, encodeURIComponent)}:${session}`;
}

/** Texto padrão de cada tipo de atividade (quando o evento não manda `text`). */
function defaultKindText(kind: ActivityKind): string {
  switch (kind) {
    case 'prompt':
      return tr('Nova instrução');
    case 'think':
      return tr('Pensando');
    case 'respond':
      return tr('Respondendo');
    case 'read':
      return tr('Lendo arquivos');
    case 'search':
      return tr('Pesquisando');
    case 'edit':
      return tr('Editando arquivos');
    case 'write':
      return tr('Escrevendo arquivos');
    case 'run':
      return tr('Executando um comando');
    case 'test':
      return tr('Rodando testes');
    case 'git':
      return tr('Operação no git');
    case 'web':
      return tr('Acessando a web');
    case 'browser':
      return tr('Usando o navegador');
    case 'plan':
      return tr('Planejando');
    case 'delegate':
      return tr('Delegando tarefas');
    case 'communicate':
      return tr('Comunicando');
    case 'ask':
      return tr('Perguntando');
    case 'mcp':
      return tr('Usando ferramenta MCP');
    case 'skill':
      return tr('Usando uma skill');
    case 'wait':
      return tr('Aguardando');
    case 'error':
      return tr('Erro');
    case 'compact':
      return tr('Compactando o contexto');
    case 'done':
      return tr('Concluído');
    default:
      return tr('Trabalhando');
  }
}

function hermesActivity(ev: HermesEvent, id: string, at: number): Activity | undefined {
  const text = ev.text?.trim() || (ev.kind ? defaultKindText(ev.kind) : '');
  if (!text) return undefined;
  const kind: ActivityKind = ev.kind ?? 'other';
  const a: Activity = { id, at, kind, icon: KIND_ICONS[kind], text: truncate(maskSecrets(text), MAX_TEXT) };
  const detail = ev.detail?.trim();
  if (detail) a.detail = truncate(maskSecrets(detail), MAX_DETAIL);
  return a;
}

interface ProfileState {
  profile: string;
  db?: HermesDb;
  room: string;
  label: string;
  account: string;
}

interface SessionState {
  key: string;
  profile: string;
  account: string;
  session: string;
  cwd: string;
  kind: 'main' | 'sub';
  parentKey?: string;
  status: AgentStatus;
  title?: string;
  model?: string;
  startedAt: number;
  lastAt: number;
  seq: number;
  toolCalls: number;
  tokensIn: number;
  tokensOut: number;
  tasks: TaskItem[];
  /** Assinatura da última lista bruta já limpa (todas concluídas e ocioso): não reexibe a mesma lista. */
  tasksSig?: string;
  meta?: HermesAgentMeta;
}

function statsOf(s: SessionState): AgentStats {
  return { toolCalls: s.toolCalls, tokensIn: s.tokensIn, tokensOut: s.tokensOut, subagents: 0 };
}

export interface HermesSourceOptions {
  accounts: import('../../accounts/service').AccountsService;
  office: import('../../model/office').Office;
  /** Minutos sem eventos até uma sessão sair sozinha (padrão 30). */
  ttlMin?: number;
  now?: () => number;
  /** Varredura das sessões esquecidas (desligada nos testes, que chamam sweep()). */
  sweep?: boolean;
  /** Pasta dos dados do Habblaud (~/.habblaud): onde ficam as transcrições-sombra JSONL lidas do state.db. */
  dataDir?: string;
  /** Bancos do Hermes (padrão: listHermesDbs); injetável nos testes. */
  dbs?: HermesDb[];
}

export interface HermesLive {
  applyEvent(ev: HermesEvent): HermesApplyResult;
}

export class HermesSource implements AgentSource, HermesLive {
  readonly provider = 'hermes' as const;
  private readonly profiles = new Map<string, ProfileState>();
  private readonly sessions = new Map<string, SessionState>();
  // Remember only the child/parent keys until redispatch or parent closure.
  private readonly expiredSubs = new Map<string, string>();
  private readonly roomOwners = new Map<string, string>();
  /** subagent_start que chegou antes de o pai estar no escritório (ex.: filho iniciado antes do 1º evento do pai). */
  private readonly pendingSubs = new Map<string, Array<{ session: string; role?: string; at: number }>>();
  private readonly now: () => number;
  private readonly ttlMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private timerSync: ReturnType<typeof setInterval> | null = null;
  private timerUsage: ReturnType<typeof setInterval> | null = null;
  private started = false;
  /** Transcrição-sombra JSONL por agente (para o terminal): estado do sync incremental. */
  private readonly shadows = new Map<string, { state: ShadowSyncState; path: string; dbPath: string; db: HermesDb }>();

  private readonly memCache = new Map<string, ReturnType<typeof hermesMemory>>();

  constructor(private readonly opts: HermesSourceOptions) {
    this.now = opts.now ?? Date.now;
    this.ttlMs = Math.max(1, opts.ttlMin ?? DEFAULT_TTL_MIN) * 60_000;

    // Contas por perfil aparecem já no boot (o texto de escritório vazio e a barra lateral sabem que há Hermes).
    for (const db of opts.dbs ?? listHermesDbs()) {
      const profile = db.profile;
      const label = db.label || profile;
      if (!this.profiles.has(profile)) this.profiles.set(profile, { profile, db, label, room: this.roomFor(profile, label), account: `hermes-${profile}` });
    }
    if (this.profiles.size) this.register();
  }

  start(): void {
    this.started = true;
    if (this.opts.sweep !== false && !this.timer) {
      this.timer = setInterval(() => this.sweep(), SWEEP_MS);
      this.timer.unref?.();
    }
    // O terminal lê a transcrição-sombra por polling de arquivo: mantê-la em dia enquanto houver agente presente.
    if (!this.timerSync) {
      this.syncAll();
      this.timerSync = setInterval(() => this.syncAll(), 1_500);
      this.timerSync.unref?.();
    }
    // Uso por profile (cartões de conta): state.db › session_model_usage, a cada 15 s.
    if (!this.timerUsage) {
      this.pushUsage();
      this.timerUsage = setInterval(() => this.pushUsage(), 15_000);
      this.timerUsage.unref?.();
    }
  }

  stop(): void {
    this.started = false;
    if (this.timer) clearInterval(this.timer);
    if (this.timerSync) clearInterval(this.timerSync);
    if (this.timerUsage) clearInterval(this.timerUsage);
    this.timer = null;
    this.timerSync = null;
    this.timerUsage = null;
  }

  /** Empurra o uso (hoje/semana) de cada profile para o cartão da conta. */
  private pushUsage(): void {
    const now = this.now();
    for (const p of this.profiles.values()) {
      const db = p.db;
      if (!db) continue;
      this.opts.accounts.setAccountExtra(p.account, { hermesUsage: hermesAccountUsage(db, now), hermesMeta: hermesMemory(db.profile) });
    }
  }

  sources(): SourceInfo[] {
    return [...this.profiles.values()].map((p) => ({
      label: p.label,
      provider: 'hermes' as const,
      path: `hermes:${p.profile}`,
      sessions: [...this.sessions.values()].filter((s) => s.profile === p.profile && s.kind === 'main').length,
      ok: true,
    }));
  }

  /** Transcrição-sombra JSONL da sessão (sincronizada do state.db pelo timer); undefined se não houver arquivo/db. */
  transcriptPathOf(agentId: string): string | undefined {
    const s = this.sessions.get(agentId);
    if (!s || s.kind !== 'main') return undefined;
    return this.syncSession(s);
  }

  /** Sincroniza todas as sessões presentes com o state.db (chamado pelo timer e antes do terminal abrir). */
  private syncAll(): void {
    const db = this.profiles.get('default')?.db;
    if (db) this.opts.office.setMeeting(hermesMeeting(db.path, this.now()));
    // After TTL the idle roster is validated by sweep; new hooks resume full polling immediately.
    const limit = this.now() - this.ttlMs;
    for (const s of this.sessions.values()) {
      if (s.status !== 'idle' || s.lastAt >= limit) this.syncSession(s);
    }
  }

  private syncSession(s: SessionState): string | undefined {
    if (!this.opts.dataDir) return undefined;
    const cached = this.shadows.get(s.key);
    const db = cached?.db ?? this.profiles.get(s.profile)?.db;
    if (!db) return undefined;
    const state: ShadowSyncState = cached?.state ?? { lastId: 0 };
    syncShadowFile(this.opts.dataDir, db.path, s.profile, s.session, state, s.model);
    const path = cached?.path ?? shadowPath(this.opts.dataDir, s.profile, s.session);
    if (!cached) this.shadows.set(s.key, { state, path, dbPath: db.path, db });
    this.refreshTokens(s, db);
    this.refreshDerived(s, db);
    return path;
  }

  /** Tarefas (todo_list) e shells pendentes/em segundo plano, espelhados do state.db. */
  private refreshDerived(s: SessionState, db: HermesDb): void {
    const now = this.now();
    const rawTasks = hermesTasks(db.path, s.session);
    const tasksSig = JSON.stringify(rawTasks);
    let tasks = rawTasks;
    if (s.tasksSig === tasksSig && s.tasks.length === 0) {
      tasks = []; // já foi limpa; só volta quando o todo_list mudar
    } else {
      const allDone = rawTasks.length > 0 && rawTasks.every((t) => t.status === 'completed');
      // Lista toda concluída com o agente fora do turno (ocioso/shell): some da tela (novo todo_list volta a mostrar).
      if (allDone && s.status !== 'working' && s.status !== 'waiting') {
        tasks = [];
        s.tasksSig = tasksSig;
      }
    }
    if (JSON.stringify(tasks) !== JSON.stringify(s.tasks)) {
      s.tasks = tasks;
      if (this.opts.office.has(s.key)) {
        this.opts.office.applyTranscript(s.key, { title: s.title, model: s.model, tasks: s.tasks, stats: statsOf(s), lastAt: now });
      }
    }
    if (s.kind !== 'main') return;
    // Contexto (estimado pelo tamanho das mensagens ativas) e memória do profile.
    let mem = this.memCache.get(s.profile);
    if (!mem) {
      try {
        mem = hermesMemory(s.profile);
      } catch {
        mem = { memoryUsed: 0, memoryLimit: 11_000, userUsed: 0, userLimit: 6_875 };
      }
      this.memCache.set(s.profile, mem);
    }
    const meta: HermesAgentMeta = {
      contextTokens: hermesContextTokens(db.path, s.session),
      contextWindow: HERMES_DEFAULT_CONTEXT_WINDOW,
      ...mem,
    };
    if (JSON.stringify(meta) !== JSON.stringify(s.meta)) {
      s.meta = meta;
      if (this.opts.office.has(s.key)) this.opts.office.setHermesMeta(s.key, meta);
    }
    const jobs = hermesShells(db.path, s.session, now);
    this.opts.office.setShells(s.key, jobs);
    if (this.opts.office.has(s.key)) {
      const bg = jobs.some((j) => j.background);
      if (s.status === 'idle' && bg) this.setStatus(s, 'shell');
      else if (s.status === 'shell' && !bg) this.setStatus(s, 'idle');
      this.opts.office.fillShellActivity(s.key);
    }
  }

  /** Tokens de entrada/saída vêm da linha da sessão no state.db (atualizada pelo próprio Hermes). */
  private refreshTokens(s: SessionState, db: HermesDb): void {
    const row = getHermesSession(db, s.session);
    if (!row) return;
    const tokenChanged = row.inputTokens !== s.tokensIn || row.outputTokens !== s.tokensOut;
    const modelChanged = !s.model && !!row.model;
    const title = row.title?.trim();
    const titleChanged = !!title && truncate(maskSecrets(title), 120) !== s.title;
    if (!tokenChanged && !modelChanged && !titleChanged) return;
    s.tokensIn = row.inputTokens;
    s.tokensOut = row.outputTokens;
    if (modelChanged && row.model) s.model = row.model;
    if (titleChanged && title) s.title = truncate(maskSecrets(title), 120);
    if (this.opts.office.has(s.key)) {
      this.opts.office.applyTranscript(s.key, { title: s.title, model: s.model, tasks: s.tasks, stats: statsOf(s), lastAt: this.now() });
    }
  }

  /** Expire silent sources, except verified idle conversations still open in Hermes. */
  sweep(): void {
    const limit = this.now() - this.ttlMs;
    for (const s of [...this.sessions.values()]) {
      if (s.lastAt >= limit || !this.sessions.has(s.key)) continue;
      if (s.kind === 'sub') {
        // A sleeping parent must not pin a forgotten child forever.
        const parent = s.parentKey && this.sessions.get(s.parentKey);
        if (parent && parent.lastAt < limit) {
          this.sessions.delete(s.key);
          this.expiredSubs.set(s.key, parent.key);
          if (this.opts.office.has(s.key)) this.opts.office.completeSub(s.key, { notify: false });
        }
        continue;
      }
      // Retain only a real, still-open conversation, never just an event carrying a title.
      if (s.status === 'idle') {
        const db = this.profiles.get(s.profile)?.db;
        const row = db && getHermesSession(db, s.session);
        if (row?.title?.trim() && row.messageCount > 0 && !row.endedAt && !row.parentSessionId) continue;
      }
      this.closeMain(s);
    }
  }

  applyEvent(ev: HermesEvent): HermesApplyResult {
    if (ev.event === 'subagent_start') return this.applySubStart(ev);
    if (ev.event === 'subagent_stop') return this.applySubStop(ev);
    const now = this.now();
    const profile = this.profileOf(ev);
    const key = sessionKey(profile.profile, ev.session);
    if (this.expiredSubs.has(key)) return { ok: true };
    // Evento de um subagente já registrado: vai para a atividade do filho.
    let s = this.sessions.get(key);
    if (s?.kind === 'sub') return this.applyToSub(s, ev, now);
    if (!s) {
      if (ev.event === 'end') return { ok: true };
      if (!ev.cwd) return { ok: false, error: tr('o primeiro evento de uma sessão precisa do cwd (a pasta do projeto)') };
      s = {
        key,
        profile: profile.profile,
        account: profile.account,
        session: ev.session,
        // Cada profile do Hermes é uma "sala" com o nome do agente, não a pasta de trabalho.
        cwd: profile.room,
        kind: 'main',
        status: 'idle',
        startedAt: now,
        lastAt: now,
        seq: 0,
        toolCalls: 0,
        tokensIn: 0,
        tokensOut: 0,
        tasks: [],
      };
      this.sessions.set(key, s);
    }
    s.lastAt = now;
    if (ev.title?.trim()) s.title = truncate(maskSecrets(ev.title), 120);
    if (ev.model?.trim()) s.model = ev.model.trim();

    // Sessão que saiu e voltou (TTL) ou entrou agora: garante o personagem no escritório.
    if (!this.opts.office.has(key)) {
      this.opts.office.addMain({
        id: key,
        provider: 'hermes',
        account: s.account,
        sessionId: s.session,
        cwd: s.cwd,
        role: MAIN_ROLE,
        startedAt: s.startedAt,
        status: s.status,
      });
    }
    // Subagentes que se apresentaram antes do pai: agora têm onde entrar.
    const pending = this.pendingSubs.get(key);
    if (pending?.length) {
      this.pendingSubs.delete(key);
      for (const p of pending) this.attachSub(s, p.session, p.role, p.at);
    }

    switch (ev.event) {
      case 'start':
        break;
      case 'prompt': {
        const text = ev.text?.trim();
        if (text) this.opts.office.addActivity(key, { id: this.activityId(s, now), at: now, kind: 'prompt', icon: KIND_ICONS.prompt, text: truncate(maskSecrets(text), MAX_TEXT) }, true);
        this.setStatus(s, 'working');
        break;
      }
      case 'activity': {
        const act = hermesActivity(ev, this.activityId(s, now), now);
        if (!act) return { ok: false, error: tr('activity precisa de kind ou text') };
        s.toolCalls++;
        this.setStatus(s, 'working');
        this.opts.office.addActivity(key, act, true);
        break;
      }
      case 'waiting': {
        const reason = ev.text?.trim() ? truncate(maskSecrets(ev.text), MAX_TEXT) : tr('responder no terminal');
        this.setStatus(s, 'waiting', reason);
        break;
      }
      case 'idle':
        this.setStatus(s, 'idle');
        break;
      case 'end':
        this.closeMain(s);
        return { ok: true };
    }
    this.opts.office.applyTranscript(key, { title: s.title, model: s.model, tasks: s.tasks, stats: statsOf(s), lastAt: now });
    return { ok: true };
  }

  private applyToSub(s: SessionState, ev: HermesEvent, now: number): HermesApplyResult {
    s.lastAt = now;
    const office = this.opts.office;
    switch (ev.event) {
      case 'start':
      case 'idle':
      case 'waiting':
      case 'activity':
      case 'prompt': {
        if (!office.has(s.key)) return { ok: true };
        if (ev.event === 'idle') {
          office.setStatus(s.key, 'idle');
          return { ok: true };
        }
        if (ev.event === 'waiting') {
          // Subagente não tem aprovação pelo escritório: não levanta a mão nem entra em "precisa de você".
          return { ok: true };
        }
        const act =
          ev.event === 'prompt'
            ? undefined
            : hermesActivity(ev, this.activityId(s, now), now);
        if (act) {
          s.toolCalls++;
          office.reactivateSub(s.key);
          office.addActivity(s.key, act, true);
          office.setStatus(s.key, 'working');
          office.applyTranscript(s.key, { title: s.title, model: s.model, tasks: s.tasks, stats: statsOf(s), lastAt: now });
        }
        return { ok: true };
      }
      case 'end': {
        this.sessions.delete(s.key);
        if (office.has(s.key)) office.completeSub(s.key);
        return { ok: true };
      }
      default:
        return { ok: true };
    }
  }

  private applySubStart(ev: HermesEvent): HermesApplyResult {
    const now = this.now();
    if (!ev.parentSession) return { ok: true };
    const parentKey = sessionKey(ev.profile ?? 'default', ev.parentSession);
    const parent = this.sessions.get(parentKey);
    if (!parent || !this.opts.office.has(parentKey)) {
      // Pai ainda não apresentado (evento fora de ordem): guarda para quando ele aparecer.
      const list = this.pendingSubs.get(parentKey) ?? [];
      list.push({ session: ev.session, role: ev.role, at: now });
      this.pendingSubs.set(parentKey, list);
      return { ok: true };
    }
    this.attachSub(parent, ev.session, ev.role, now);
    return { ok: true };
  }

  private attachSub(parent: SessionState, childSession: string, role: string | undefined, now: number): void {
    const key = sessionKey(parent.profile, childSession);
    if (this.sessions.has(key)) return;
    this.expiredSubs.delete(key);
    const s: SessionState = {
      key,
      profile: parent.profile,
      account: parent.account,
      session: childSession,
      cwd: parent.cwd,
      kind: 'sub',
      parentKey: parent.key,
      status: 'working',
      startedAt: now,
      lastAt: now,
      seq: 0,
      toolCalls: 0,
      tokensIn: 0,
      tokensOut: 0,
      tasks: [],
    };
    this.sessions.set(key, s);

    parent.lastAt = now;
    this.opts.office.addSub({
      id: key,
      parentId: parent.key,
      sessionId: childSession,
      role: role?.trim() || tr('Subagente'),
      subagentType: role?.trim() || undefined,
      background: true,
      startedAt: now,
      provider: 'hermes',
      account: parent.account,
    });
  }

  private applySubStop(ev: HermesEvent): HermesApplyResult {
    const now = this.now();
    const s = this.sessions.get(sessionKey(ev.profile ?? 'default', ev.session));
    if (!s || s.kind !== 'sub') return { ok: true };
    s.lastAt = now;
    if (s.parentKey) {
      const p = this.sessions.get(s.parentKey);
      if (p) p.lastAt = now;
    }

    this.sessions.delete(s.key);
    if (this.opts.office.has(s.key)) this.opts.office.completeSub(s.key);
    return { ok: true };
  }

  private setStatus(s: SessionState, status: AgentStatus, waitingFor?: string): void {
    s.status = status;
    this.opts.office.setStatus(s.key, status, waitingFor);
  }

  private closeMain(s: SessionState): void {
    for (const [child, parent] of this.expiredSubs) {
      if (parent === s.key) this.expiredSubs.delete(child);
    }
    for (const [k, v] of [...this.sessions]) {
      if (v.parentKey === s.key) this.sessions.delete(k);
    }
    this.sessions.delete(s.key);
    this.opts.office.closeMain(s.key);
  }

  private activityId(s: SessionState, now: number): string {
    return `${s.key}#${now.toString(36)}-${(s.seq++).toString(36)}`;
  }

  private roomFor(profile: string, label: string): string {
    const base = normalizeCwd(`/hermes/${label.trimStart().replace(/[\s/\\]+$/, '')}`);
    let room = base;
    for (let n = 2; this.roomOwners.has(room) && this.roomOwners.get(room) !== profile; n++) room = `${base} (${n})`;
    this.roomOwners.set(room, profile);
    return room;
  }

  /** Conta por profile do Hermes: registrada na primeira vez, com letra e cor próprias. */
  private profileOf(ev: HermesEvent): ProfileState {
    const profile = ev.profile ?? 'default';
    const known = this.profiles.get(profile);
    const label = known?.db?.label || ev.profileLabel?.trim() || known?.label || profile;
    if (known?.label === label) return known;
    const state = { profile, db: known?.db, label, room: this.roomFor(profile, label), account: known?.account ?? `hermes-${profile}` };
    this.profiles.set(profile, state);
    this.register();
    return state;
  }

  private register(): void {
    const list = [...this.profiles.values()];
    const entries = this.opts.accounts.setProviderAccounts(
      'hermes',
      list.map((p, i) => ({
        dir: `hermes:${p.profile}`,
        detected: {
          id: `hermes-${p.profile}`,
          configDir: `hermes:${p.profile}`,
          short: p.label.charAt(0).toUpperCase() || 'H',
          name: p.label,
          color: HERMES_COLORS[i % HERMES_COLORS.length],
        },
      })),
    );
    entries.forEach((e, i) => {
      list[i].account = e.id;
    });
    if (this.started) this.pushUsage();
  }
}
