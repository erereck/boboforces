// M14 (frente S): o banco dos sons das 16 armas novas e do Gun Game, e a tabela inteira da partida (`MATCH_SOUNDS` = a
// do menu mais esta). Fica fora do `sound-bank.ts` de propósito: aquele mora no pedaço do menu, que não toca nada
// disto. Todos são sintetizados no loading da partida (`M14_SYNTH_SOUNDS` do `audio`, 0 KB de MP3).
//
// Os volumes saem de medição (RMS em 50 ms vezes o volume): nenhum tiro passa do Kaboomer (0,395), e as automáticas
// ficam, na cadência delas, perto do fuzil (os testes travam os dois).
import { SOUND_IDS, SOUND_RANK, SOUNDS, type SoundDef, type SoundId } from '../sound-bank.ts';

const sfx = (volume: number, priority: number = SOUND_RANK.enemy, cooldownS = 0.08): SoundDef => ({
  src: 'synth',
  bus: 'sfx',
  volume,
  priority,
  cooldownS,
});
/** Tiro (o cooldown curto junta os dos outros; o seu passa sempre). */
const shot = (volume: number): SoundDef => sfx(volume, SOUND_RANK.enemy, 0.04);

export const M14_SOUNDS = {
  // Os tiros, perto e longe.
  'tiro-hiccup': shot(0.7),
  'tiro-hiccup-longe': shot(0.7),
  'tiro-woodpecker': shot(0.8),
  'tiro-woodpecker-longe': shot(0.8),
  'tiro-pinball': shot(0.75),
  'tiro-pinball-longe': shot(0.75),
  'tiro-popcorn': shot(0.65),
  'tiro-popcorn-longe': shot(0.65),
  'tiro-sewing': shot(0.7),
  'tiro-sewing-longe': shot(0.6),
  'tiro-chatterbox': shot(0.7),
  'tiro-chatterbox-longe': shot(0.6),
  'tiro-popper': shot(0.85),
  'tiro-popper-longe': shot(0.8),
  'tiro-toaster': shot(0.8),
  'tiro-toaster-longe': shot(0.85),
  'tiro-sneeze': shot(0.75),
  'tiro-sneeze-longe': shot(0.75),
  'tiro-kettle': shot(0.75),
  'tiro-kettle-longe': shot(0.75),
  'tiro-blender': shot(0.5),
  'tiro-blender-longe': shot(0.5),
  'tiro-bottle-rocket': shot(0.6),
  'tiro-bottle-rocket-longe': shot(0.7),
  'tiro-gumdrop': shot(0.85),
  'tiro-gumdrop-longe': shot(0.8),
  // Os laços (tocam fora das 24 vozes, `audio/src/loops.ts`): o volume é o do laço cheio.
  'secador-laco': sfx(0.5),
  'liquidificador-laco': sfx(0.36),
  'chaleira-laco': sfx(0.32),
  'bumerangue-laco': sfx(0.5),
  // O resto da voz de cada arma.
  'secador-botao': sfx(0.5, SOUND_RANK.ally),
  'marreta-golpe': sfx(0.6),
  'marreta-acerto': sfx(0.68),
  'bumerangue-lanca': sfx(0.6),
  'bumerangue-volta': sfx(0.75, SOUND_RANK.ally),
  'quique-plim': sfx(0.45, SOUND_RANK.world, 0.05),
  'chiclete-gruda': sfx(0.75, SOUND_RANK.hurt, 0.05),
  // Os estados.
  'calor-estoura': sfx(0.6),
  'calor-esfria': sfx(0.5, SOUND_RANK.ally),
  'carga-cheia': sfx(0.4, SOUND_RANK.ally),
  'giro-pega': sfx(0.5, SOUND_RANK.ally),
  'giro-para': sfx(0.5, SOUND_RANK.ally),
  empurrao: sfx(0.75, SOUND_RANK.hurt),
  // O Gun Game (na cabeça).
  'gungame-sobe': sfx(0.6, SOUND_RANK.ui),
  'gungame-sobe-agudo': sfx(0.55, SOUND_RANK.ui),
  'gungame-cai': sfx(0.6, SOUND_RANK.ui, 0.3),
  'gungame-faca': sfx(0.55, SOUND_RANK.ui, 1),
  'gungame-ultima': sfx(0.6, SOUND_RANK.ui, 1),
  'gungame-lider': sfx(0.35, SOUND_RANK.hurt, 1),
} as const satisfies Readonly<Record<string, SoundDef>>;

export type M14SoundId = keyof typeof M14_SOUNDS;

/** Todos os sons da partida: os do banco do menu e os do M14. */
export type MatchSoundId = SoundId | M14SoundId;
export const MATCH_SOUNDS: Readonly<Record<MatchSoundId, SoundDef>> = { ...SOUNDS, ...M14_SOUNDS };
/** Os ids em ordem estável (índice = posição no cooldown por som). */
export const MATCH_SOUND_IDS: readonly MatchSoundId[] = [...SOUND_IDS, ...(Object.keys(M14_SOUNDS) as M14SoundId[])];
