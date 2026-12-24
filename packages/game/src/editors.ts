/**
 * M3: as telas de edição (Partida personalizada, Laboratório e Oficina; M9: e os Ajustes) num módulo à parte, fora do
 * chunk do menu na web (tecnico.md §16.4: menu ≤ 350 KB). Regra 15: o `import()` fica no `apps/web`; o Switch e os
 * testes ligam direto. O `game` recebe este módulo por `GameDeps.loadEditors` e o pede no 1º frame do menu.
 */
import { registerStrings, STRINGS_EDITORS_PT_BR, STRINGS_EXTRA_PT_BR } from '@boboforces/ui';

export {
  CUSTOM_TAB_LABELS,
  CUSTOM_TABS,
  customHelp,
  customRows,
  customRowViews,
  customTabs,
  presetName,
  stepCustom,
} from './custom-match.ts';
// M9 (fase 3): o nome dos times do Sandbox (o teclado da Partida personalizada).
export { customNameEntry, type NameEntry } from './name-entry.ts';
// M13 (Q3a): a Personalizada e o Laboratório inteiros (os controladores saíram do `game.ts`, do menu da web).
export { createCustomFlow, saveCustomPreset, type CustomFlow } from './custom-flow.ts';
export { createLabFlow, type LabFlow } from './lab-flow.ts';
export { cleanBotName, LAB_TAB_LABELS, LAB_TABS, labRows, labSummary, rollBotName, stepLab } from './lab.ts';
export { customMatchScreen, labScreen, workshopScreen } from '@boboforces/ui';

// Refino R3a (#79): a tabela de textos da cena também vale aqui (o Laboratório e a Oficina podem abrir antes dela).
// M6 (fase 1): o jogo registra a tabela ao receber este módulo (`EXTRA_STRINGS`): o empacotador da web descarta a
// chamada solta no topo do módulo (o pacote é `sideEffects: false`), e os textos ficavam crus antes da 1ª partida.
// M14 (E): com a tabela que só estas telas usam (a cena não a traz, e a 1ª partida não paga por ela).
export const EXTRA_STRINGS: Readonly<Record<string, string>> = { ...STRINGS_EXTRA_PT_BR, ...STRINGS_EDITORS_PT_BR };
registerStrings(EXTRA_STRINGS);
// M4 (fase 2c): o importador da pasta `oficina/` (só o Switch usa; fora do menu da web).
export { importWorkshopFiles } from './workshop-files.ts';
export { createOnscreenKeyboard } from './onscreen-keyboard.ts';
// M6 (fase 0): as receitas dos modos da antiga "Mais modos" (M13, E: a tela saiu; os modos moram no hub).
export { moreModePreset } from './more-modes.ts';
// M8 (fase 1): compartilhar por código e por link.
export { createShareFlow, shareAvailable } from './share.ts';
// M8 (fase 2): a Oficina inteira (os bots e os esquadrões).
export { createWorkshopFlow } from './workshop.ts';
// M8 (fase 3): o Surpreenda-me completo. M13 (E): a ação do "Rolar de novo" (o + no card do hub sorteia e joga).
export { createSurpriseFlow, SURPRISE_FLOW_ACTION, surpriseTree } from './surprise.ts';
// M9 (fase 0): os Ajustes do menu inteiros (o menu da web estava no teto de 350 KB).
export { createSettingsFlow } from './settings-flow.ts';
// M13 (frente A): o carregador das miniaturas da UI (o menu leva só o desenho do sprite).
export { createUiThumbsLoader } from './thumbs.ts';
export { shareCodeFromHash } from '@boboforces/format';
// M14 (E): o Arsenal (o 3D continua na cena: o jogo passa a fábrica no pedido, `SceneRequest.arsenal`).
export { createArsenal } from './arsenal.ts';
// M14 (T): o Gun Game na tela (a tira, os avisos e o resultado), também pelo pedido da cena (`SceneRequest.gunGame`).
export { createGunGameHud } from './gun-game-hud.ts';
// M13 (frente C): o hub de Modos e o briefing (o catálogo dos modos e o fluxo; a frente E ligou no `game.ts`).
export { createModesHubFlow, type ModesHubFlow, type ModesHubOpen, type ModesHubOutcome } from './modes-hub.ts';
