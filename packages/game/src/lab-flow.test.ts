import { BUILTIN_BOTS } from '@boboforces/format';
import type { Platform } from '@boboforces/platform-api';
import { createRng } from '@boboforces/shared';
import { LAB_ACTION, t, TABBED_ROW_PREFIX, TABBED_TAB_PREFIX } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { createLabFlow } from './lab-flow.ts';
import { LAB_TABS } from './lab.ts';
import type { SaveStore } from './save-store.ts';
import { NEW_WEAPONS } from './weapon-classes.ts';
import { WEAPONS_PAGE_ACTION } from './weapons-page.ts';

/** M14 (E): a página das armas no Laboratório (as regras de arma do bot). */

const jorge = BUILTIN_BOTS['jorge-the-immortal']!;
const WEAPONS = `${TABBED_ROW_PREFIX}weapons`;

function setup() {
  const save = { bots: [], saveBot: () => true } as unknown as SaveStore;
  const flow = createLabFlow({
    platform: {} as Platform,
    save,
    rng: createRng(1),
    factoryBots: [jorge],
    usesGamepad: () => false,
  });
  flow.open(jorge);
  flow.act(TABBED_TAB_PREFIX + String(LAB_TABS.indexOf('rules')));
  return flow;
}

describe('M14 (E): as armas do bot', () => {
  it('confirmar abre a página; a lista só muda ao fechar, e o Voltar passa a perguntar', () => {
    const flow = setup();
    expect(flow.doc.rules.weapons).toEqual(['shotgun']);
    flow.act(WEAPONS, 0);
    flow.act(`tool:${WEAPONS_PAGE_ACTION.fresh}`);
    expect(flow.doc.rules.weapons).toEqual(['shotgun']);
    flow.act(WEAPONS_PAGE_ACTION.done);
    expect(flow.doc.rules.weapons).toEqual(NEW_WEAPONS);
    expect(flow.act(LAB_ACTION.back).kind).toBe('open');
    expect(flow.note).toBe(t('lab.discardAsk'));
    expect(flow.act(LAB_ACTION.back).kind).toBe('back');
  });

  it('fechar sem mexer não conta como mudança; sem arma de mão, fica como estava', () => {
    const flow = setup();
    flow.act(WEAPONS, 0);
    flow.act(WEAPONS_PAGE_ACTION.done);
    expect(flow.doc.rules.weapons).toEqual(['shotgun']);
    flow.act(WEAPONS, 0);
    flow.act(`tool:${WEAPONS_PAGE_ACTION.none}`);
    flow.act(WEAPONS_PAGE_ACTION.done);
    expect(flow.doc.rules.weapons).toEqual(['shotgun']);
    expect(flow.note).toBe(t('weapons.page.kept'));
    expect(flow.act(LAB_ACTION.back).kind).toBe('back');
  });
});
