import type { MatchRecipe } from '@boboforces/format';
import { t, TEAM_PALETTE, type StringKey } from '@boboforces/ui';

/**
 * M10 (fase 8): a cor de cada time na partida (pergunta AK6). Fora do Sandbox, e no Sandbox sem `color`, é a da posição
 * (o time 0 é o Laranja, o 1 o Azul…, o `TEAM_COLORS`); no Sandbox, a que a receita escolheu (índice de
 * `TEAM_PALETTE`). Quem pinta a cor de um time (as skins, o HUD, o placar do Tab, o feed, os marcadores e a sala online)
 * lê daqui, nunca do `TEAM_COLORS` direto. Módulo pequeno: o menu (o card do sofá) também usa.
 */

/**
 * M13 (Q4): as cores dos times 3 e 4 no modo para daltônicos (`accessibility.colorblindTeams`): o Verde e o Roxo viram o
 * Ciano e o Vermelho da paleta. Escolhidos pela simulação de Machado (2009, severidade 1: protanopia, deuteranopia e
 * tritanopia) com a distância CIELAB (ΔE): entre os pares de cores da paleta para os times 3 e 4, este dá o maior ΔE
 * mínimo entre os 4 times, 28,6 (Laranja × Vermelho na deuteranopia; Azul × Ciano 30,9), contra 5,3 das cores de
 * sempre (Azul × Roxo na deuteranopia). O Verde + Vermelho empata no mínimo, mas o Verde fica a 29,0 do Azul e a 33,8
 * do Vermelho (o Ciano, a 58,0). O ícone do time (▲ ● ■ ◆) continua junto. Só as cores pela posição: a do Sandbox é
 * escolhida pela receita e fica.
 */
export const COLORBLIND_TEAM_COLORS: readonly number[] = [0, 1, 7, 4];

let colorblind = false;

/** M13 (Q4): liga o modo para daltônicos (o `game` chama ao carregar e ao mudar o ajuste; a cena, ao começar). */
export function setColorblindTeams(on: boolean): void {
  colorblind = on;
}

/** A cor que a receita escolheu para o time (só no Sandbox), ou -1. */
function chosenColor(recipe: MatchRecipe, team: number): number {
  const c = recipe.mode === 'sandbox' ? recipe.teams[team]?.color : undefined;
  return c !== undefined && Number.isInteger(c) && c >= 0 && c < TEAM_PALETTE.length ? c : -1;
}

/**
 * M13 (Q4): a cor da posição do time `team` neste aparelho (o Laranja, o Azul…; com o modo para daltônicos, o 3º e o 4º
 * trocados). É a que a Personalizada compara ao andar a cor (voltar a ela tira o campo da receita).
 */
export function positionColorIndex(team: number): number {
  const pos = team >= 0 && team < 4 ? team : 0;
  return colorblind ? COLORBLIND_TEAM_COLORS[pos]! : pos;
}

/**
 * O índice da cor do time `team` na paleta (`TEAM_PALETTE`), SEM o modo para daltônicos: o que a sala online manda aos
 * amigos (M13, Q4: cada aparelho remapeia com o ajuste dele, `displayColorIndex`).
 */
export function teamColorIndexRaw(recipe: MatchRecipe, team: number): number {
  const c = chosenColor(recipe, team);
  return c >= 0 ? c : team >= 0 && team < 4 ? team : 0;
}

/**
 * M13 (Q4): a cor que chegou de outro aparelho (`teamColorIndexRaw`) como este mostra: a da posição vira a do modo para
 * daltônicos; a escolhida fica.
 */
export function displayColorIndex(team: number, raw: number): number {
  return colorblind && team >= 0 && team < 4 && raw === team ? COLORBLIND_TEAM_COLORS[team]! : raw;
}

/**
 * O índice da cor do time `team` na paleta (`TEAM_PALETTE`). M13 (Q4): com o modo para daltônicos, a cor da posição
 * trocada pode bater numa cor que outro time do Sandbox escolheu (o Ciano): aí fica a 1ª da paleta que ninguém usa.
 */
export function teamColorIndex(recipe: MatchRecipe, team: number): number {
  const c = chosenColor(recipe, team);
  if (c >= 0) return c;
  const pos = positionColorIndex(team);
  if (!colorblind || recipe.mode !== 'sandbox') return pos;
  const used = new Set<number>();
  for (let k = 0; k < recipe.teams.length; k++) {
    if (k === team) continue;
    const other = chosenColor(recipe, k);
    // Os de antes já resolvidos (na ordem dos times), os de depois só pela cor escolhida.
    if (other >= 0) used.add(other);
    else if (k < team) used.add(teamColorIndex(recipe, k));
  }
  if (!used.has(pos)) return pos;
  let free = 0;
  while (used.has(free) || free === pos) free++;
  return free < TEAM_PALETTE.length ? free : pos;
}

/** A cor RGBA (0xRRGGBBAA) do time `team`. */
export function teamColor(recipe: MatchRecipe, team: number): number {
  return TEAM_PALETTE[teamColorIndex(recipe, team)]!;
}

/** As cores RGBA dos 4 times da partida (montada uma vez no começo; os modelos do HUD e do placar guardam uma cópia). */
export function teamColorTable(recipe: MatchRecipe): number[] {
  return [0, 1, 2, 3].map((team) => teamColor(recipe, team));
}

/** O nome de uma cor da paleta (`feed.teamName.<i>`; fora dela, o do Laranja). */
export function colorName(index: number): string {
  return t(`feed.teamName.${index >= 0 && index < TEAM_PALETTE.length ? index : 0}` as StringKey);
}
