import { tr } from '../../../../shared/i18n';
import type { MeetingInfo } from '../../../../shared/types';
import { h } from '../../ui/dom';
import type { Camera } from '../camera';
import { MEETING_ID } from '../layout/core';
import type { Sim } from '../sim/sim';

/** Texto limpo e curto para o balão: fora tabelas/cercas/markdown, no máximo ~2 linhas. */
function compact(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((l) => !/^\s*\|.*\|\s*$/.test(l) && !/^\s*```/.test(l))
    .join(' ')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Balão translúcido curto preso ao quadro da reunião (sem despejar a conversa inteira). */
export class MeetingBoard {
  private card?: HTMLDivElement;
  private last?: MeetingInfo;

  hide(): void {
    this.card?.remove();
    this.card = undefined;
    this.last = undefined;
  }

  draw(canvas: HTMLCanvasElement, sim: Sim, camera: Camera): void {
    const meeting = sim.meeting;
    const speaker = meeting?.speakers.at(-1);
    // Só aparece um tempo depois da última fala (some sozinho quando a discussão silencia).
    if (!meeting || meeting.status !== 'discussing' || !speaker || Date.now() - speaker.at > 12_000) return this.hide();
    const board = sim.building.core.find((a) => a.id === MEETING_ID)?.wallItems.find((w) => w.kind === 'whiteboard');
    if (!board) return this.hide();
    if (!this.card) {
      this.card = h('div', { class: 'meeting-board', attrs: { role: 'status' } });
      canvas.after(this.card);
    }
    if (this.last !== meeting) {
      const head = [tr('Em reunião · {0}', [meeting.name]), tr('Rodada {0}', [meeting.round]), speaker.name].filter(Boolean).join(' · ');
      const raw = compact(speaker.text ?? meeting.topic);
      const body = raw.length > 96 ? `${raw.slice(0, 96)}…` : raw;
      this.card.replaceChildren(h('div', { class: 'meeting-board__head', text: head }), h('div', { class: 'meeting-board__text', text: body }));
      this.last = meeting;
    }
    const { x, y } = camera.worldToScreen(board.cx, board.baseY + 2);
    this.card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, 0)`;
  }
}
