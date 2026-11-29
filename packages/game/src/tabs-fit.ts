import { tabbedUserScale, uiScale, type StringKey } from '@boboforces/ui';
import type { UiFrame } from './menu.ts';

/**
 * R37: o quadro da UI de uma tela de abas com o Tamanho da interface que a fileira de abas e a de botões do canto
 * aguentam (`tabbedUserScale`): no ×1,3, as 7 abas dos Ajustes passavam da tela e o Voltar da Personalizada saía pela
 * esquerda. Como a casa (`TitleHome.frame`), refeito só quando o quadro do jogo ou os rótulos mudam (o mesmo objeto
 * enquanto nada muda); sem precisar, devolve o quadro do jogo.
 */
export interface TabsFit {
  /** `tabs`/`buttons`: os rótulos de agora (a Personalizada muda as abas com o modo); ausentes = os da criação. */
  frame(ui: UiFrame, tabs?: readonly StringKey[], buttons?: readonly StringKey[]): UiFrame;
}

const same = (a: readonly StringKey[], b: readonly StringKey[]): boolean =>
  a.length === b.length && a.every((k, i) => k === b[i]);

export function createTabsFit(tabs0: readonly StringKey[], buttons0: readonly StringKey[] = []): TabsFit {
  let source: UiFrame | null = null;
  let out: UiFrame | null = null;
  let tabs = tabs0;
  let buttons = buttons0;
  return {
    frame(ui, nextTabs = tabs, nextButtons = buttons) {
      if (ui === source && out !== null && same(nextTabs, tabs) && same(nextButtons, buttons)) return out;
      source = ui;
      tabs = nextTabs;
      buttons = nextButtons;
      const user = tabbedUserScale(tabs, ui.width, ui.height, ui.userScale, ui.options, buttons);
      out = user === ui.userScale ? ui : { ...ui, userScale: user, scale: uiScale(ui.width, ui.height, user) };
      return out;
    },
  };
}
