// Eventos dos hooks do Hermes Agent (plugin `habblaud_hermes`, bridge/hermes_plugin/): o plugin manda o que cada
// sessão está fazendo e a fonte nativa (sources/hermes/source.ts) leva ao escritório. Como os eventos externos, só
// valem vindos do próprio computador (a trava é conferida em http/app.ts).
//
//   POST /api/hermes/events  {session, event, profile?, profileLabel?, cwd?, title?, model?, kind?, text?,
//                             detail?, parentSession?, role?}
//     200 {ok: true} | 400 {error} | 404 {error} (fonte desligada)
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute } from 'node:path';
import type { ActivityKind } from '../../shared/types';
import { HttpError, readJson, sendJson } from '../http/app';
import { errMsg, log } from '../log';
import { HERMES_EVENTS, type HermesEvent, type HermesEventName, type HermesLive } from '../sources/hermes/source';
import { KIND_ICONS } from '../sources/external/source';
import { tr } from '../../shared/i18n';

type Rec = Record<string, unknown>;

function rec(v: unknown): Rec | undefined {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : undefined;
}

/** Texto opcional: aparado, vazio = ausente; mais longo que `max` = 400. */
function optStr(r: Rec, key: string, max: number): string | undefined {
  const v = r[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new HttpError(400, tr('{0} precisa ser texto', [key]));
  const s = v.trim();
  if (s.length > max) throw new HttpError(400, tr('{0} passa de {1} caracteres', [key, max]));
  return s || undefined;
}

/** Valida o corpo de POST /api/hermes/events. */
export function parseHermesEvent(raw: unknown): HermesEvent {
  const r = rec(raw);
  if (!r) throw new HttpError(400, tr('esperado um objeto JSON com session e event'));
  const session = optStr(r, 'session', 200);
  if (!session) throw new HttpError(400, tr('session é obrigatório (um id estável da sessão)'));
  const event = optStr(r, 'event', 20) as HermesEventName | undefined;
  if (!event || !(HERMES_EVENTS as readonly string[]).includes(event)) {
    throw new HttpError(400, tr('event precisa ser um destes: {0}', [HERMES_EVENTS.join(', ')]));
  }
  const out: HermesEvent = { session, event };
  const profile = optStr(r, 'profile', 64);
  if (profile) out.profile = profile;
  const profileLabel = optStr(r, 'profileLabel', 64);
  if (profileLabel) out.profileLabel = profileLabel;
  const cwd = optStr(r, 'cwd', 4_096);
  if (cwd) {
    if (!isAbsolute(cwd) && !/^[A-Za-z]:[\\/]/.test(cwd)) throw new HttpError(400, tr('cwd precisa ser um caminho absoluto'));
    out.cwd = cwd;
  }
  const title = optStr(r, 'title', 500);
  if (title) out.title = title;
  const model = optStr(r, 'model', 100);
  if (model) out.model = model;
  const text = optStr(r, 'text', 4_000);
  if (text) out.text = text;
  const detail = optStr(r, 'detail', 4_000);
  if (detail) out.detail = detail;
  const kind = optStr(r, 'kind', 20);
  if (kind) {
    if (!(kind in KIND_ICONS)) throw new HttpError(400, tr('kind desconhecido: {0}', [kind]));
    out.kind = kind as ActivityKind;
  }
  const parentSession = optStr(r, 'parentSession', 200);
  if (parentSession) out.parentSession = parentSession;
  const role = optStr(r, 'role', 100);
  if (role) out.role = role;
  return out;
}

/** Trata POST /api/hermes/events (método e trava já conferidos). */
export async function handleHermesEvent(req: IncomingMessage, res: ServerResponse, live: HermesLive | undefined): Promise<void> {
  const ev = parseHermesEvent(await readJson(req));
  if (!live) {
    sendJson(res, 404, { error: tr('agentes do Hermes desligados (HABBLAUD_HERMES=0)') });
    return;
  }
  let result;
  try {
    result = live.applyEvent(ev);
  } catch (err) {
    log.warnOnce(`hermes-event:${errMsg(err)}`, tr('Hermes: falha ao aplicar um evento ({0}).', [errMsg(err)]));
    throw err;
  }
  if (result.ok) sendJson(res, 200, { ok: true });
  else sendJson(res, 400, { error: result.error });
}
