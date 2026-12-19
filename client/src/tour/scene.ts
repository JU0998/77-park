import type { AgentInfo, OfficeSnapshot } from '../../../shared/types';
import { DEPARTMENTS, DEPARTMENT_SEEDS } from '../../../shared/hermes-departments';

export const team = [
  ['调度大厅', '小满', '安排新关卡的试玩顺序'],
  ['防护中枢', '林舟', '检查存档的读写权限'],
  ['智造车间', '阿拓', '校准街机摇杆的回弹'],
  ['档案馆', '南星', '整理玩家留下的路线图'],
  ['配音棚', '小禾', '录制机器人的通关台词'],
  ['音乐工坊', '弦月', '合成最后一枚金币的音效'],
  ['仿生实验室', '晴川', '调整机器人的起跳姿势'],
  ['像素游乐场', '米粒', '测试双跳能否登上屋顶'],
] as const;

export function scene(mode: 'work' | 'meeting' | 'dorm', now: number, turn = 0): OfficeSnapshot {
  const rooms = DEPARTMENTS.map((key, slot) => {
    const id = `/hermes/${key}`;
    return {id, path: id, slot, name: team[slot][0], seed: DEPARTMENT_SEEDS[key], createdAt: now};
  });
  const agents: AgentInfo[] = rooms.map(({ id }, i) => ({
    id: `demo-${i}`, sessionId: `demo-${i}`, kind: 'main', provider: 'hermes',
    roomId: id, account: `hermes-${DEPARTMENTS[i]}`, name: team[i][1], role: '主智能体',
    seed: 38145 * (i + 1), look: i % 2 ? 'm' : 'f', status: mode === 'dorm' ? 'idle' : 'working',
    startedAt: now - 180000, statusSince: now - 130000, lastEventAt: now, recent: [], tasks: [],
    stats: { toolCalls: 0, tokensIn: 0, tokensOut: 0, subagents: 0 },
  }));
  const participants = DEPARTMENTS.map((profile, i) => ({ profile, name: team[i][1] }));
  const lines = ['屋顶关卡可以试玩了吗？', '存档检查通过了。', '摇杆回弹调好了。', '我标出了三条捷径。', '试试这句：再跳一次！', '落地时加个鼓点吧。', '起跳动作再快两帧。', '好，我来跑一遍！'];
  const i = turn % participants.length;
  return { rev: turn + 1, rooms, agents, accounts: [], serverTime: now,
    meeting: mode !== 'meeting' ? undefined : {
      roomId: 'demo', name: '试玩会', status: 'discussing', topic: '屋顶关卡', participants,
      round: 1, startedAt: now, updatedAt: now, speakers: [{ ...participants[i], text: lines[i], at: now }],
    },
    meta: { demo: true, sources: [], startedAt: now, version: 'demo' } };
}