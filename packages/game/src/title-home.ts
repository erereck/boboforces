import type { MatchRecipe } from '@boboforces/format';
import {
  enterProgress,
  enterSlidePx,
  fadeCommands,
  hasString,
  startLoadingTip,
  stringsRevision,
  t,
  titleUserScale,
  uiScale,
  DRAW_FLOATS_PER_COMMAND,
  type CouchMatchView,
  type DrawList,
  type LayoutResult,
  type LoadingModel,
  type StringKey,
  type TitleRecent,
} from '@boboforces/ui';
import type { UiFrame } from './menu.ts';
import { presetChips, presetSummary } from './presets-ui.ts';

/**
 * M13 (frente D): a cola da casa (o título), do sofá e do loading com as telas novas. O que cada receita mostra (o
 * card, a categoria, o nome, a frase, os chips e a miniatura), a ficha do mapa do loading e o estado vivo da casa (a
 * partida do JOGAR, o foco, o giro do SURPREENDA-ME e a entrada da vitrine). Mora no menu (o `game.ts` importa); os
 * textos da tabela extra entram por chave montada e com `hasString` (antes de ela chegar, a linha fica vazia).
 *
 * O catálogo dos modos da frente C (o hub) diz a mesma coisa para os cards: na integração, `homeCard` e
 * `homeCategory` passam a ler dele.
 */

/** O card do hub que joga a receita (a miniatura é `mode:<card>`). */
export function homeCard(r: MatchRecipe): string {
  switch (r.mode) {
    case 'warfare.domination':
    case 'training':
    case 'paintball':
    case 'strike':
    case 'sandbox':
      return r.mode;
    case 'juggernaut':
      return r.juggernaut?.variant === 'fixed' ? 'juggernautFixed' : 'juggernaut';
    case 'zombies':
      return r.zombies?.variant === 'fortress'
        ? 'zombiesFortress'
        : r.zombies?.variant === 'armed'
          ? 'zombiesArmed'
          : 'zombies';
    case 'royale.mini':
      return 'royale';
    case 'royale.grande':
      return 'royaleGrande';
  }
  if (r.weapons?.ladder !== undefined) return 'gunGame';
  if (r.infection !== undefined) return 'infection';
  if (r.chaos !== undefined) return 'chaos';
  return r.mode;
}

/** As fileiras do hub (DESENHO §"Hub de Modos"): a categoria de cada card (o ícone `icon:<id>`). */
const CATEGORY: Readonly<Record<string, string>> = {
  'warfare.tdm': 'classics',
  'warfare.ffa': 'classics',
  zombies: 'classics',
  'warfare.domination': 'classics',
  strike: 'classics',
  paintball: 'party',
  gunGame: 'party',
  infection: 'party',
  chaos: 'party',
  juggernaut: 'party',
  juggernautFixed: 'party',
  zombiesFortress: 'survival',
  zombiesArmed: 'survival',
  royale: 'survival',
  royaleGrande: 'survival',
  training: 'create',
  sandbox: 'create',
};

export function homeCategory(card: string): string {
  return CATEGORY[card] ?? '';
}

/** A 1ª chave que existe (montadas: o `size-check` não as procura no JS do menu), ou `''`. */
function firstText(...keys: string[]): string {
  for (const key of keys) if (hasString(key)) return t(key as StringKey);
  return '';
}

/** O nome do card ("Times", "Gun Game", "Domination"): o do card, senão o curto do modo. */
export function homeCardName(r: MatchRecipe, card = homeCard(r)): string {
  return firstText(`mode.name.${card}`, `mode.short.${r.mode}`) || r.mode;
}

/** A frase do card ("Dois times; vence quem abater mais."); `''` antes de a tabela extra chegar. */
export function homeCardPitch(card: string): string {
  return firstText(`mode.desc.${card}`, `mode.desc.${card.replace('warfare.', '')}`);
}

/**
 * O nome em destaque da receita: o do preset ("Imortais", "Fortaleza: Fazenda") ou o do card. M13 (D, revisão): o
 * preset "Modo: Variante" que repete o card ("Bobo Zombies: Horda Armada") fica com o nome do card ("Horda Armada"); o
 * nome longo é cortado pela largura medida, no layout (`TextNode.maxWidth` e o valor do JOGAR entre as setas).
 */
export function homeName(r: MatchRecipe): string {
  const own = (r.name ?? '').trim();
  const card = homeCardName(r);
  if (own === '') return card;
  const at = own.indexOf(': ');
  return at >= 0 && own.slice(at + 2) === card ? card : own;
}

/** Uma das últimas partidas, pronta para a vitrine da casa. */
export function homeRecent(r: MatchRecipe): TitleRecent {
  const card = homeCard(r);
  return {
    sprite: `mode:${card}`,
    name: homeName(r),
    category: homeCategory(card),
    pitch: homeCardPitch(card),
    chips: presetChips(r),
    summary: homeSummary(r),
  };
}

/** O mosaico do card MODOS (um de cada fileira, de mapas diferentes) e as miniaturas que giram no SURPREENDA-ME. */
export const HOME_MOSAIC = ['mode:warfare.tdm', 'mode:zombiesFortress', 'mode:chaos', 'mode:royale'] as const;
export const HOME_POOL = [
  'mode:warfare.tdm',
  'mode:zombies',
  'mode:paintball',
  'mode:royale',
  'mode:strike',
  'mode:chaos',
  'mode:gunGame',
  'mode:zombiesFortress',
  'mode:warfare.ffa',
  'mode:infection',
  'mode:juggernaut',
  'mode:warfare.domination',
  'mode:zombiesArmed',
  'mode:training',
  'mode:juggernautFixed',
  'mode:sandbox',
] as const;
/** Os modos que o aparelho tem (17; sem o Royale Grande fora do PC) e as fileiras do hub. */
export function homeModeCount(pc: boolean): number {
  return pc ? 17 : 16;
}
export const HOME_MODE_ROWS = 5;

/** M13 (D): a partida do painel do sofá: a miniatura, o nome do preset e a posição na lista. */
export function couchMatchView(list: readonly MatchRecipe[], index: number): CouchMatchView | undefined {
  const r = list[index];
  if (r === undefined) return undefined;
  return { sprite: `mode:${homeCard(r)}`, name: homeName(r), index, count: list.length };
}

/**
 * M13 (D): o resumo da partida na casa, no sofá e no loading: começa pelo nome do card (a Fortaleza é um Bobo Zombies,
 * o Gun Game um Todos contra todos) e o 2º time vazio conta bobos ("8 bobos", não "8 contra 0"), como a linha de ajuda
 * da Mais modos; o Bobo Training (só o P1 joga) diz "1 jogador" no lugar dos lados.
 */
export function homeSummary(r: MatchRecipe): string {
  const sep = t('summary.separator');
  if (r.mode === 'training') return [homeCardName(r), t(`map.${r.map}` as StringKey), t('couch.solo')].join(sep);
  const parts = presetSummary(r).split(sep);
  parts[0] = homeCardName(r);
  const second = r.teams[1];
  if (r.mode !== 'zombies' && second !== undefined && second.bots.length === 0 && second.humans === undefined) {
    const n = 1 + (r.teams[0]?.bots ?? []).reduce((sum, b) => sum + b.count, 0);
    const at = parts.indexOf(t('summary.teams', { a: n, b: 0 }));
    if (at >= 0) parts[at] = t('summary.ffa', { n });
  }
  return parts.join(sep);
}

/**
 * M13 (D): a área jogável de cada mapa em metros (os cabeçalhos de `assets-src/maps/*.ts`) e os que são à noite. O
 * menu não carrega mapa: a tabela é conferida no teste contra a lista dos mapas do menu.
 */
export const MAP_FACTS: Readonly<Record<string, readonly [w: number, d: number, night: boolean]>> = {
  construto: [72, 72, false],
  ringue: [36, 36, false],
  posto: [36, 36, false],
  base: [46, 48, true],
  airbase: [64, 64, false],
  island: [200, 200, false],
  construction: [72, 80, false],
  port: [88, 74, false],
  moonbase: [72, 72, true],
  'paint-hall': [64, 84, false],
  farm: [100, 100, true],
  archipelago: [400, 400, false],
};

/** "100 × 100 m, à noite" (tabela extra; `''` antes dela ou num mapa sem ficha). */
export function mapFactsLine(map: string): string {
  const f = MAP_FACTS[map];
  const key = f?.[2] ? 'map.sizeNight' : 'map.size';
  return f !== undefined && hasString(key) ? t(key as StringKey, { w: f[0], d: f[1] }) : '';
}

/**
 * M13 (D): o loading fala da partida: o nome do mapa, o resumo, a ficha (a miniatura `map:<id>`, o tamanho e o
 * resumo do mapa; o nome e a frase do modo) e a 1ª dica, só das que valem para o modo. O `game` (o chunk da cena
 * chegando) e a cena chamam com a mesma receita e semente: o loading não muda na troca.
 */
export function fillLoading(
  model: LoadingModel,
  kind: string,
  recipe: MatchRecipe | null,
  seed: number,
  map = recipe?.map ?? 'construto',
): void {
  const play = kind === 'play' && recipe !== null;
  const card = play ? homeCard(recipe) : '';
  model.mapName = kind === 'wardrobe' ? t('menu.bobo') : t(`map.${map}` as StringKey);
  model.summary = play ? homeSummary(recipe) : '';
  model.mode = card;
  model.mapSprite = kind === 'wardrobe' ? '' : `map:${map}`;
  model.mapFacts = kind === 'wardrobe' ? '' : mapFactsLine(map);
  model.mapAbout = kind === 'wardrobe' ? '' : firstText(`map.about.${map}`);
  model.modeName = play ? homeCardName(recipe, card) : '';
  model.modePitch = play ? homeCardPitch(card) : '';
  startLoadingTip(model, seed);
}

/** M13 (D): o giro do SURPREENDA-ME: um passo a cada tanto (as janelinhas e a vitrine trocam de miniatura). */
export const HOME_SPIN_MS = 140;

/**
 * M13 (D): o estado vivo da casa: a partida do JOGAR (o ◀ ▶), o foco (a vitrine segue), o giro e a entrada da vitrine
 * (150 ms e 8 px, como as telas, quando o que ela mostra muda). Sem alocação por quadro.
 */
export interface TitleHome {
  /** A partida do JOGAR (índice nas últimas). */
  index: number;
  /** O passo do giro do SURPREENDA-ME. */
  spin: number;
  /** O foco com que a tela foi montada. */
  focus: string | null;
  /** M13 (D, revisão): a casa compacta (`titleFits` falso nesta tela) com que ela foi montada. */
  compact: boolean;
  /**
   * M13 (D, revisão): o quadro da UI da casa: o do jogo com o Tamanho da interface que não desce de onde o piso do texto
   * passaria do que a casa mediu (`titleUserScale`). Refeito só quando o quadro do jogo muda (a mesma revisão).
   */
  frame(u: UiFrame): UiFrame;
  /** Anda o ◀ ▶ (com a volta) entre `count` partidas. */
  step(delta: number, count: number): void;
  /**
   * M13 (D, revisão): as últimas que o aparelho roda (até 5; sem nenhuma, a de estreia), as vistas delas e se é a
   * estreia. Refeitas só quando a lista do save muda (outro array) ou a tabela extra chega (as frases e os nomes).
   */
  recents(
    saved: readonly MatchRecipe[],
    playable: (r: MatchRecipe) => boolean,
    debut: MatchRecipe,
  ): { readonly list: readonly MatchRecipe[]; readonly views: readonly TitleRecent[]; readonly debut: boolean };
  /**
   * 1x por quadro com o foco do menu: `HOME_UPDATE.rebuild` quando a tela precisa ser refeita (o foco andou: a vitrine
   * segue), `HOME_UPDATE.spin` quando o giro deu um passo (só as miniaturas trocam: `spinTitle`), `none` sem nada. Com
   * "Reduzir efeitos" o giro fica parado.
   */
  update(focus: string | null, frameMs: number, reduce: boolean): number;
  /**
   * Depois de desenhar a casa (antes do logo): a vitrine, a cauda da lista, entra de novo quando `key` muda. `vitrine` é
   * o retângulo dela no layout.
   */
  fadeVitrine(list: DrawList, layout: LayoutResult | null, key: string, frameMs: number, reduce: boolean): void;
}

/** M13 (D, revisão): o que o quadro pede à casa (`TitleHome.update`). */
export const HOME_UPDATE = { none: 0, rebuild: 1, spin: 2 } as const;

export function createTitleHome(): TitleHome {
  let spinMs = 0;
  let shown = '';
  let elapsed = 0;
  let cacheSource: readonly MatchRecipe[] | null = null;
  let cacheStrings = -1;
  let cache: ReturnType<TitleHome['recents']> = { list: [], views: [], debut: true };
  let frameSource: UiFrame | null = null;
  let frameOut: UiFrame | null = null;
  return {
    frame(u) {
      if (u === frameSource && frameOut !== null) return frameOut;
      frameSource = u;
      const user = titleUserScale(u.width, u.height, u.userScale, u.options.minTextPx ?? 0);
      frameOut = user === u.userScale ? u : { ...u, userScale: user, scale: uiScale(u.width, u.height, user) };
      return frameOut;
    },
    index: 0,
    spin: 0,
    focus: null,
    compact: false,
    step(delta, count) {
      if (count <= 0) return;
      this.index = (((this.index + delta) % count) + count) % count;
    },
    recents(saved, playable, debut) {
      const strings = stringsRevision();
      if (saved === cacheSource && strings === cacheStrings) return cache;
      cacheSource = saved;
      cacheStrings = strings;
      const own = saved.filter(playable).slice(0, 5);
      const list = own.length > 0 ? own : [debut];
      cache = { list, views: list.map(homeRecent), debut: own.length === 0 };
      return cache;
    },
    update(focus, frameMs, reduce) {
      let out: number = focus !== this.focus ? HOME_UPDATE.rebuild : HOME_UPDATE.none;
      this.focus = focus;
      if (focus === 'surprise' && !reduce) {
        spinMs += frameMs;
        if (spinMs >= HOME_SPIN_MS) {
          spinMs = 0;
          this.spin++;
          if (out === HOME_UPDATE.none) out = HOME_UPDATE.spin;
        }
      } else spinMs = 0;
      return out;
    },
    fadeVitrine(list, layout, key, frameMs, reduce) {
      if (key !== shown) {
        shown = key;
        elapsed = 0;
      } else elapsed += frameMs;
      const p = enterProgress(elapsed, undefined, reduce);
      if (p >= 1 || layout === null) return;
      const node = layout.byId.get('vitrine');
      const r = node ? layout.rects.get(node) : undefined;
      if (r === undefined) return;
      // A vitrine é o último nó da casa: os comandos dela são a cauda (o que cai dentro do retângulo dela).
      let from = list.count;
      while (from > 0) {
        const g = (from - 1) * DRAW_FLOATS_PER_COMMAND;
        const x = list.geom[g]!;
        const y = list.geom[g + 1]!;
        if (x < r.x - 1 || y < r.y - 1 || x > r.x + r.w + 1 || y > r.y + r.h + 1) break;
        from--;
      }
      fadeCommands(list, from, p, 0, enterSlidePx(p) * layout.scale);
    },
  };
}
