import { paintPrimaryFor, weaponDef } from '@boboforces/sim';
import { COLORS, t, type Screen, type UiNode } from '@boboforces/ui';

/**
 * M13 (Q1b): o seletor da arma com o tipo e a munição, e o "Trocar arma" do Bobo Training.
 * - **A legenda** (`weaponCaption`): "Fuzil · 30/90", o tipo e a munição de nascer (pente / reserva) de cada primária,
 *   embaixo do nome no seletor da tela de morte (a `HudModel.primaryCategories`) e ao lado dele na página do Treino.
 *   Montada uma vez por arma, no começo da partida.
 * - **A página do Treino** (`trainingWeaponScreen`): as primárias em 2 colunas (o nome e a legenda), a da mão em
 *   destaque e com o foco, e Voltar. Escolher põe a arma na mão na hora (a sim troca só no Treino, `SimContext.training`:
 *   fora dele, a escolha continua valendo só no próximo nascer).
 */
export function weaponCaption(category: string, clip: number, reserve: number): string {
  if (clip <= 0) return category;
  return t('hud.weaponCaption', { category, clip, reserve });
}

/**
 * Revisão: a legenda da primária `code` como ela nasce NESTA partida: no Paintball, a munição da versão de tinta
 * (`paintPrimaryFor`: o marcador tem 40/160, não os 30/90 do fuzil); com munição infinita (a regra da receita ou o
 * modificador), só o tipo (o "∞" não está no atlas das fontes).
 */
export function primaryCaption(code: number, category: string, paint: boolean, infinite: boolean): string {
  if (infinite) return category;
  const def = weaponDef(paint ? paintPrimaryFor(code) : code);
  return weaponCaption(category, def?.clipSize ?? 0, def?.reserve ?? 0);
}

/** As ações da página: `weapon:<índice na lista>` escolhe; `back` volta à pausa. */
export const TRAINING_WEAPON_ACTION = { back: 'back', prefix: 'weapon:' } as const;

export interface TrainingWeaponState {
  readonly names: readonly string[];
  readonly captions: readonly string[];
  /** Índice da arma na mão (-1 = nenhuma da lista). */
  readonly current: number;
}

/**
 * Largura de cada botão (px de referência) e da área da legenda nele: 2 colunas nos 1152 úteis da referência, com o
 * nome mais comprido ("Door Knocker") e a legenda mais comprida ("Escopeta automática · 8/32") sem se encostarem.
 */
const PICK = { width: 566, valueWidth: 310, columns: 2 } as const;

export const trainingWeaponScreen: Screen<TrainingWeaponState> = {
  id: 'trainingWeapon',
  build(state) {
    const buttons: UiNode[] = state.names.map((name, i) => ({
      kind: 'button',
      id: `weapon-${i}`,
      text: { literal: name },
      value: { literal: state.captions[i] ?? '' },
      valueOnly: true,
      valueWidth: PICK.valueWidth,
      width: PICK.width,
      // O texto menor do botão compacto: o nome e a legenda mais compridos cabem lado a lado.
      compact: true,
      action: TRAINING_WEAPON_ACTION.prefix + i,
      variant: i === state.current ? 'primary' : 'secondary',
      autofocus: i === state.current || (state.current < 0 && i === 0),
    }));
    const rows: UiNode[] = [];
    for (let i = 0; i < buttons.length; i += PICK.columns) {
      rows.push({ kind: 'row', id: `row-${i / PICK.columns}`, gap: 14, children: buttons.slice(i, i + PICK.columns) });
    }
    return {
      kind: 'box',
      id: 'root',
      color: COLORS.veu,
      children: [
        {
          kind: 'column',
          id: 'main',
          anchor: 'center',
          align: 'center',
          gap: 10,
          children: [
            {
              kind: 'text',
              id: 'title',
              text: { key: 'training.weapon.title' },
              style: 'heading',
              color: COLORS.texto,
              textAlign: 'center',
            },
            {
              kind: 'text',
              id: 'hint',
              text: { key: 'pause.training.help.weapon' },
              style: 'caption',
              color: COLORS.textoBaixo,
              textAlign: 'center',
            },
            ...rows,
            {
              kind: 'button',
              id: 'back',
              text: { key: 'training.weapon.back' },
              action: TRAINING_WEAPON_ACTION.back,
              variant: 'secondary',
            },
          ],
        },
      ],
    };
  },
};

/** O índice escolhido por uma ação da página, ou -1. */
export function trainingWeaponPick(action: string | null, count: number): number {
  if (action === null || !action.startsWith(TRAINING_WEAPON_ACTION.prefix)) return -1;
  const i = Number(action.slice(TRAINING_WEAPON_ACTION.prefix.length));
  return Number.isInteger(i) && i >= 0 && i < count ? i : -1;
}
