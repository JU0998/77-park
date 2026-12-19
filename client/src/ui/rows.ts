// Linha de agente (avatar, nome, conta, papel, status e atividade), usada na barra lateral e na gaveta.
// Com o turno terminado e uma pergunta de fim de turno esperando (AgentInfo.reply), a linha de atividade mostra a
// pergunta: é por ela que se vê, da barra lateral, quem está esperando uma resposta (responder é na gaveta ou no
// terminal, ui/reply.ts).
import type { AccountInfo, AgentInfo } from '../../../shared/types';
import { createAvatar, updateAvatar, type AvatarSize } from './avatar';
import { h, setAttr, setHidden, setStyleVar, setText, setTitle, setVariant } from './dom';
import { formatDuration } from './format';
import { activityFallback, agentNameTip, shellLine, shellWaitIn, statusLabel, taskProgress } from './model';
import { replyActivity } from './reply';
import {
  createAccountChip,
  createActivityLine,
  createProgress,
  createRoleBadge,
  createStatusDot,
  updateAccountChip,
  updateActivityLine,
  updateProgress,
  updateRoleBadge,
  updateShellActivityLine,
  updateStatusDot,
} from './widgets';
import { tr } from '../../../shared/i18n';

interface RowRefs {
  avatar: HTMLElement;
  name: HTMLElement;
  chip: HTMLElement;
  role: HTMLElement;
  dot: HTMLElement;
  activity: HTMLElement;
  /** Título da sessão (do que se trata), como no hover do personagem. */
  task: HTMLElement;
  /** Há quanto tempo está ocioso (no lugar do "Principal"). */
  since: HTMLElement;
  /** Progresso das próprias tarefas (todo_list/TodoWrite/update_plan) na linha: barra + "x/y". */
  tasks: { el: HTMLElement; bar: HTMLElement; text: HTMLElement };
  size: AvatarSize;
}

const refs = new WeakMap<HTMLElement, RowRefs>();

export function createAgentRow(agent: AgentInfo, onPick: (id: string) => void, size: AvatarSize = 'md'): HTMLButtonElement {
  const avatar = createAvatar(agent, size);
  const name = h('span', { class: 'ui-agent__name' });
  const chip = createAccountChip('sm');
  const role = createRoleBadge();
  const dot = createStatusDot();
  const activity = createActivityLine();
  const task = h('span', { class: 'ui-agent__task', hidden: true });
  const since = h('span', { class: 'ui-agent__since', hidden: true });
  const tasksBar = createProgress(tr('Progresso das tarefas'));
  const tasksText = h('span', { class: 'ui-agent__tasks-text' });
  const tasks = h('span', { class: 'ui-agent__tasks', hidden: true, title: tr('Progresso das tarefas') }, tasksBar, tasksText);
  const row = h(
    'button',
    { class: 'ui-agent', type: 'button' },
    avatar,
    h('span', { class: 'ui-agent__main' }, h('span', { class: 'ui-agent__top' }, name, chip, since, role), task, activity, tasks),
    dot,
  );
  row.dataset.id = agent.id;
  row.addEventListener('click', () => onPick(row.dataset.id!));
  refs.set(row, { avatar, name, chip, role, dot, activity, task, since, tasks: { el: tasks, bar: tasksBar, text: tasksText }, size });
  return row;
}

/**
 * `now` = relógio do servidor (cronômetro do shell e limiar dos comandos longos em primeiro plano);
 * `agents` = agentes do escritório (shells que um subagente deixou rodando contam para o principal).
 */
export function updateAgentRow(
  row: HTMLElement,
  agent: AgentInfo,
  account: AccountInfo | undefined,
  selected: boolean,
  now: number,
  agents: readonly AgentInfo[] = [],
  inPod = false,
): void {
  const r = refs.get(row);
  if (!r) return;
  row.dataset.id = agent.id;
  updateAvatar(r.avatar, agent, r.size);
  setStyleVar(row, '--acc', account?.color ?? '#8b98b3');
  const name = agent.codexProfileName ?? agent.name;
  setText(r.name, name);
  setTitle(r.name, agentNameTip(agent));
  r.name.classList.toggle('ui-agent__name--profile', !!agent.codexProfileName);
  updateAccountChip(r.chip, account, agent.account, agent.provider);
  updateRoleBadge(r.role, agent);
  const title = agent.title?.trim() ?? '';
  setText(r.task, title);
  setTitle(r.task, title);
  setHidden(r.task, !title);
  // Agente principal ocioso há 1 min ou mais: o tempo aparece no lugar do "Principal".
  const idleFor = agent.kind === 'main' && agent.status === 'idle' && agent.statusSince ? now - agent.statusSince : 0;
  const wait = shellWaitIn(agent, agents, now);
  const status = wait ? 'shell' : agent.status;
  const sleeping = inPod && status === 'idle';
  const label = statusLabel(status, sleeping);
  const showIdle = sleeping || idleFor >= 60_000;
  setText(r.since, sleeping ? label : showIdle ? tr('ocioso {0}', [formatDuration(idleFor)]) : '');
  setTitle(r.since, sleeping ? label : showIdle ? tr('Ocioso há {0}', [formatDuration(idleFor)]) : '');
  setHidden(r.since, !showIdle);
  setHidden(r.role, showIdle || (agent.kind === 'sub' && !!agent.codexProfileName && !agent.background));
  updateStatusDot(r.dot, status, sleeping);

  // Turno terminado com uma pergunta esperando resposta: a linha mostra a pergunta, não o último passo dele.
  const asking = wait ? undefined : replyActivity(agent);
  if (wait) updateShellActivityLine(r.activity, wait, now);
  else updateActivityLine(r.activity, asking ?? agent.activity, activityFallback(agent));
  // Tarefas do próprio agente (cada um tem a sua; a sala soma todas).
  const hasTasks = agent.tasks.length > 0;
  setHidden(r.tasks.el, !hasTasks);
  if (hasTasks) {
    const tp = taskProgress(agent.tasks);
    updateProgress(r.tasks.bar, tp.completed, tp.total, tp.inProgress);
    setText(r.tasks.text, tr('{0}/{1} tarefas', [tp.completed, tp.total]));
  }
  setVariant(row, 'is-', status);
  row.classList.toggle('is-selected', selected);
  setAttr(row, 'aria-current', selected ? 'true' : null);
  // Para leitores de tela, o tempo em minutos (o cronômetro mudaria o rótulo a cada segundo).
  const doing = wait ? tr('{0}, há {1}', [shellLine(wait, now).label, formatDuration(now - wait.since)]) : (asking ?? agent.activity)?.text;
  setAttr(
    row,
    'aria-label',
    `${agentNameTip(agent)}, ${agent.kind === 'main' ? tr('agente principal') : agent.codexProfileName ? tr('Subagente') : tr('subagente {0}', [agent.role])}, ${account?.name ?? agent.account}${agent.provider === 'codex' ? ' (Codex)' : ''}${agent.provider === 'grok' ? ' (Grok Build)' : ''}, ${label}${doing ? `: ${doing}` : ''}`,
  );
}
