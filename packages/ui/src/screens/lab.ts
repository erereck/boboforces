import type { StringKey } from '../strings.pt-BR.ts';
import type { Screen, UiNode } from '../tree.ts';
import { buildTabbed, type TabbedRow } from './tabbed.ts';
// M6 (fase 2): as ações moram em `editor-actions.ts` (o menu da web não leva a tela por causa delas).
import { LAB_ACTION } from './editor-actions.ts';
export { LAB_ACTION };

/**
 * M2 (fase 5b): o Laboratório (gameplay.md §6), o editor de um bot por vez, no molde das telas de abas: as abas Nível,
 * Habilidade, Inteligência, Personalidade, Regras e Nome; embaixo do título, o resumo do bot (ou o aviso); no canto,
 * Voltar e Salvar. As linhas vêm montadas do `game`.
 */

export interface LabScreenState {
  readonly tabs: readonly StringKey[];
  readonly tab: number;
  readonly rows: readonly TabbedRow[];
  readonly summary: string;
  readonly note: string;
  /** M13 (Q3a): o que a linha (ou a aba) com o foco faz, embaixo das linhas; ausente = sem a linha. */
  readonly help?: string;
}

export const labScreen: Screen<LabScreenState> = {
  id: 'lab',
  build(state): UiNode {
    return buildTabbed({
      titleKey: 'menu.lab',
      tabs: state.tabs,
      tab: state.tab,
      rows: state.rows,
      summary: state.summary,
      note: state.note,
      ...(state.help !== undefined ? { help: state.help } : {}),
      buttons: [
        { id: LAB_ACTION.back, labelKey: 'menu.back', variant: 'secondary' },
        // M2 (fase 5e): Testar abre o Bobo Training com o bot (sem salvar); na volta, os números.
        { id: LAB_ACTION.test, labelKey: 'lab.test', variant: 'secondary' },
        { id: LAB_ACTION.save, labelKey: 'lab.save', variant: 'primary' },
      ],
    });
  },
};
