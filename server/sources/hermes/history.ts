// Histórico do terminal do Hermes (HistoryProvider 'hermes'): as sessões recentes dos profiles do Hermes, lidas do
// state.db (sources/hermes/db.ts), com a conversa reconstruída sob demanda numa transcrição-sombra JSONL que o
// parser do Claude Code entende. Sessões de subagentes (parent_session_id preenchido) ficam de fora, como no Codex.
import { basename } from 'node:path';
import { maskSecrets, truncate } from '../../../shared/activity';
import type { RecentSession } from '../../../shared/types';
import { HISTORY_LIMIT, HISTORY_MAX_AGE_MS } from '../history';
import { createTerminalParser } from '../terminal';
import type { HistoryProvider, HistoryResolveResult } from '../source';
import {
  fileSize,
  getHermesSession,
  listHermesDbs,
  listHermesSessions,
  readHermesMessages,
  shadowPath,
  writeShadowFile,
  type HermesDb,
} from './db';
import { tr } from '../../../shared/i18n';

const SID_RE = /^[A-Za-z0-9._-]{1,200}$/;
const TITLE_MAX = 90;

export interface HermesHistoryAccount {
  id: string;
  /** `hermes:<profile>` (o configDir sintético da conta). */
  dir: string;
}

export interface HermesHistoryOptions {
  accounts: () => readonly HermesHistoryAccount[];
  dataDir?: string;
  dbs?: HermesDb[];
  openAgentOf: (account: string, sessionId: string) => string | undefined;
  now?: () => number;
  maxAgeMs?: number;
  limit?: number;
}

function profileOfDir(dir: string): string {
  return dir.startsWith('hermes:') ? dir.slice('hermes:'.length) : dir;
}

export class HermesHistory implements HistoryProvider {
  readonly provider = 'hermes' as const;
  private readonly now: () => number;
  private readonly maxAgeMs: number;
  private readonly limit: number;
  private readonly dbs: HermesDb[];

  constructor(private readonly opts: HermesHistoryOptions) {
    this.now = opts.now ?? Date.now;
    this.maxAgeMs = opts.maxAgeMs ?? HISTORY_MAX_AGE_MS;
    this.limit = opts.limit ?? HISTORY_LIMIT;
    this.dbs = opts.dbs ?? listHermesDbs();
  }

  private accountOf(profile: string): string {
    const hit = this.opts.accounts().find((a) => profileOfDir(a.dir) === profile);
    return hit?.id ?? `hermes-${profile}`;
  }

  private profileOf(account: string): string | undefined {
    const hit = this.opts.accounts().find((a) => a.id === account);
    if (hit) return profileOfDir(hit.dir);
    if (account.startsWith('hermes-')) return account.slice('hermes-'.length);
    return undefined;
  }

  hasAccount(account: string): boolean {
    return this.profileOf(account) !== undefined;
  }

  async list(): Promise<RecentSession[]> {
    const days = Math.max(1, Math.ceil(this.maxAgeMs / 86_400_000));
    const now = this.now();
    const out: RecentSession[] = [];
    for (const db of this.dbs) {
      const account = this.accountOf(db.profile);
      for (const s of listHermesSessions(db, days, this.limit)) {
        if (s.parentSessionId) continue; // subagente: fora do histórico, como no Codex
        if (now - s.lastActivityAt > this.maxAgeMs) continue;
        const title = s.title || this.firstPrompt(db, s.id);
        const agentId = this.opts.openAgentOf(account, s.id);
        const row: RecentSession = {
          account,
          provider: 'hermes',
          sessionId: s.id,
          project: s.cwd,
          projectDir: s.cwd ? basename(s.cwd) : 'hermes',
          title: title ? truncate(maskSecrets(title), TITLE_MAX) : undefined,
          firstAt: s.startedAt,
          lastAt: s.lastActivityAt,
          size: this.opts.dataDir ? fileSize(shadowPath(this.opts.dataDir, db.profile, s.id)) : 0,
          open: !!agentId,
        };
        if (agentId) row.agentId = agentId;
        out.push(row);
      }
    }
    return out.sort((a, b) => b.lastAt - a.lastAt).slice(0, this.limit);
  }

  private firstPrompt(db: HermesDb, sessionId: string): string | undefined {
    const rows = readHermesMessages(db.path, sessionId, 0, 40);
    const u = rows.find((r) => r.role === 'user' && r.content.trim());
    if (!u) return undefined;
    const line = u.content.replace(/\s+/g, ' ').trim();
    return line || undefined;
  }

  resolve(account: string, sessionId: string): HistoryResolveResult {
    if (!SID_RE.test(sessionId)) return { status: 400, error: tr('id de sessão inválido') };
    const profile = this.profileOf(account);
    if (!profile) return { status: 404, error: tr('conta desconhecida') };
    const db = this.dbs.find((d) => d.profile === profile);
    if (!db) return { status: 404, error: tr('conta desconhecida') };
    const row = getHermesSession(db, sessionId);
    if (!row) return { status: 404, error: tr('sessão desconhecida') };
    if (!this.opts.dataDir) return { status: 404, error: tr('sessão desconhecida') };
    // Reconstrói a transcrição inteira no state.db → JSONL (o parser do Claude Code lê daqui).
    const path = writeShadowFile(this.opts.dataDir, db.path, profile, sessionId, row.model);
    return { path, createParser: () => createTerminalParser() };
  }
}
