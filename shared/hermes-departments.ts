/** Same identity for the server palette and the client artwork. Never classify by seed alone. */
export const DEPARTMENTS = ['command', 'security', 'robotics', 'archive', 'voice', 'music', 'bionics', 'game'] as const;
export type Department = typeof DEPARTMENTS[number];
export const DEPARTMENT_SEEDS: Record<Department, number> = {
  command: 0, security: 16, robotics: 15, archive: 9, voice: 8, music: 17, bionics: 23, game: 21,
};

export function departmentFor(id: string): Department | undefined {
  if (!id.startsWith('/hermes/')) return;
  switch (id.slice(8).trim().toLowerCase()) {
    case 'default':
    case 'command': case '调度大厅': return 'command';
    case 'security': case '防护中枢': return 'security';
    case 'robotics': case '智造车间': return 'robotics';
    case 'archive': case '档案馆': return 'archive';
    case 'voice': case '配音棚': return 'voice';
    case 'music': case '音乐工坊': return 'music';
    case 'bionics': case '仿生实验室': return 'bionics';
    case 'game': case '像素游乐场': return 'game';
  }
}
