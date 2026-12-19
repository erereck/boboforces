import { describe, expect, it } from 'vitest';
import { builtinBot } from './bot.ts';
import { BACKUP_FORMAT, EMPTY_PRESET_LIBRARY, LIBRARY_LIMITS, validatePresetLibrary } from './backup.ts';
import { createBackup, validateBackup } from './backup-file.ts';
import { MATCH_RECIPE_FORMAT, type MatchRecipe } from './match-recipe.ts';
import {
  DEFAULT_SETTINGS,
  SETTINGS_FORMAT,
  SETTINGS_RANGES,
  validateSettings,
  withSystemReducedMotion,
} from './settings.ts';
import { EMPTY_STATS, STATS_FORMAT, validateStats, zombieRecordKey } from './stats.ts';
import { BOBO_FORMAT, DEFAULT_BOBO, validateBobo } from './bobo.ts';
import { DEFAULT_ONLINE_PROFILE, ONLINE_PROFILE_FORMAT, validateOnlineProfile } from './online-profile.ts';
import { FIGURE_PRESETS } from './model/figure-presets.ts';
import { SQUAD_FORMAT, squadSize, validateSquad } from './squad.ts';
import { cloneJson, ISSUE_CODES, type RecipeLimits } from './validation.ts';

/** M2, fase 4b: os documentos do jogador (settings@1, stats@1, a biblioteca de presets e o backup@1). */

const LIMITS: RecipeLimits = { maxBots: 64, maxLocalHumans: 4, maxViewDistanceM: 140 };

function preset(name: string, seed = 1): MatchRecipe {
  return {
    format: MATCH_RECIPE_FORMAT,
    name,
    mode: 'warfare.tdm',
    map: 'construto',
    seed,
    teams: [
      { humans: 'all', bots: [{ ref: 'builtin:chill-bob', count: 3 }] },
      { bots: [{ ref: 'builtin:chill-bob', count: 4 }] },
    ],
  };
}

function codesKnown(warnings: readonly { code: string }[]): void {
  for (const w of warnings) expect(ISSUE_CODES as readonly string[]).toContain(w.code);
}

describe('settings@1', () => {
  it('o ajuste dos jogadores 2–4 do sofá e a vibração (M3, fase 1e): padrão, limite e tipo errado', () => {
    const r = validateSettings({
      format: SETTINGS_FORMAT,
      couch: { p2: { sensitivity: 1.4, invertY: true }, p3: { sensitivity: 99 }, p4: 'x' },
      accessibility: { vibration: false },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.couch.p2).toEqual({ sensitivity: 1.4, invertY: true });
    expect(r.value.couch.p3).toEqual({ sensitivity: SETTINGS_RANGES.sensitivity.max, invertY: false });
    expect(r.value.couch.p4).toEqual(DEFAULT_SETTINGS.couch.p4);
    expect(r.value.accessibility.vibration).toBe(false);
    expect(DEFAULT_SETTINGS.accessibility.vibration).toBe(true);
  });

  it('o padrão passa limpo e ida e volta por JSON não muda nada', () => {
    const r = validateSettings(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)));
    expect(r.ok && r.warnings).toEqual([]);
    expect(r.ok && r.value).toEqual(DEFAULT_SETTINGS);
    // Assistência: Desligada no mouse, Média no controle e no toque (gameplay.md §10.5).
    expect(DEFAULT_SETTINGS.controls.keyboardMouse.aimAssist).toBe('off');
    expect(DEFAULT_SETTINGS.controls.gamepad.aimAssist).toBe('medium');
    expect(DEFAULT_SETTINGS.controls.touch.aimAssist).toBe('medium');
    // M12 (fase 6, AM10): o ADS alterna no toque por padrão; quem já tem o save (com o campo escrito) fica como estava.
    expect(DEFAULT_SETTINGS.controls.touch.toggleAds).toBe(true);
    expect(DEFAULT_SETTINGS.controls.gamepad.toggleAds).toBe(false);
    const old = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as { controls: { touch: { toggleAds: boolean } } };
    old.controls.touch.toggleAds = false;
    const kept = validateSettings(old);
    expect(kept.ok && kept.value.controls.touch.toggleAds).toBe(false);
  });

  it('o que falta vem do padrão; fora da faixa é limitado; tipo errado cai no padrão; tudo com aviso conhecido', () => {
    const r = validateSettings({
      format: SETTINGS_FORMAT,
      controls: {
        gamepad: { sensitivity: 99, aimAssist: 'turbo', invertY: 'sim', deadzoneInner: 0.4, deadzoneOuter: 0.45 },
        keyboardMouse: { bindings: { tabPrev: ['key:KeyZ', 7, 'key:KeyX'] } },
      },
      video: { fovDeg: 30, uiScale: 1.2 },
      accessibility: 'nada',
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const g = r.value.controls.gamepad;
    expect([g.sensitivity, g.aimAssist, g.invertY]).toEqual([5, 'medium', false]);
    // A externa nunca fica abaixo da interna + 0,1.
    expect(g.deadzoneInner).toBe(0.4);
    expect(g.deadzoneOuter).toBeCloseTo(0.5, 9);
    expect(r.value.controls.keyboardMouse.bindings).toEqual({ tabPrev: ['key:KeyZ', 'key:KeyX'] });
    expect(r.value.video).toEqual({
      quality: 'auto',
      autoQuality: 'none',
      uiScale: 1.2,
      fovDeg: 60,
      view: 'first',
      shoulder: 'right',
      fpsCap: 60,
      split2: 'stacked',
      viewmodel: true,
    });
    expect(r.value.accessibility).toEqual(DEFAULT_SETTINGS.accessibility);
    expect(r.value.controls.touch).toEqual(DEFAULT_SETTINGS.controls.touch);
    expect(r.warnings.length).toBeGreaterThanOrEqual(6);
    codesKnown(r.warnings);
  });

  it('M13 (C1): correr com 2 toques: ausente = ligado, falso fica, tipo errado = padrão com aviso', () => {
    expect(DEFAULT_SETTINGS.controls.keyboardMouse.sprintDoubleTap).toBe(true);
    expect(DEFAULT_SETTINGS.controls.gamepad.sprintDoubleTap).toBe(true);
    const old = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as { controls: Record<string, Record<string, unknown>> };
    delete old.controls['gamepad']!['sprintDoubleTap'];
    old.controls['keyboardMouse']!['sprintDoubleTap'] = false;
    const r = validateSettings(old);
    expect(r.ok && r.warnings).toEqual([]);
    expect(r.ok && r.value.controls.gamepad.sprintDoubleTap).toBe(true);
    expect(r.ok && r.value.controls.keyboardMouse.sprintDoubleTap).toBe(false);
    const odd = validateSettings({ format: SETTINGS_FORMAT, controls: { gamepad: { sprintDoubleTap: 'sim' } } });
    expect(odd.ok && odd.value.controls.gamepad.sprintDoubleTap).toBe(true);
    expect(odd.ok && odd.warnings.map((w) => w.path)).toEqual(['controls.gamepad.sprintDoubleTap']);
  });

  it('M2 (fase 7c): áudio novo entra pelo padrão sem aviso; volumes limitados a 0..10 e inteiros', () => {
    const old = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as Record<string, unknown>;
    delete old['audio'];
    const r = validateSettings(old);
    expect(r.ok && r.warnings).toEqual([]);
    expect(r.ok && r.value.audio).toEqual(DEFAULT_SETTINGS.audio);
    expect(DEFAULT_SETTINGS.audio.musicInMatch).toBe(false);
    const odd = validateSettings({ format: SETTINGS_FORMAT, audio: { master: 14, sfx: -2, music: 6.6, mono: 'sim' } });
    expect(odd.ok && odd.value.audio).toMatchObject({ master: 10, sfx: 0, music: 7, mono: false });
    expect(odd.ok && odd.warnings.map((w) => w.path).sort()).toEqual(['audio.master', 'audio.mono', 'audio.sfx']);
  });

  it('M13 (Q4): os campos novos são opcionais (o que falta é o padrão, sem aviso) e limitados', () => {
    const old = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as {
      video: Record<string, unknown>;
      accessibility: Record<string, unknown>;
    };
    for (const k of ['reduceShakeSystem', 'cameraBob', 'crosshairColor', 'crosshairSize', 'highContrast']) {
      delete old.accessibility[k];
    }
    delete old.video['viewmodel'];
    const r = validateSettings(old);
    expect(r.ok && r.warnings).toEqual([]);
    expect(r.ok && r.value).toEqual(DEFAULT_SETTINGS);
    // Quem ligou o Reduzir efeitos à mão (antes do campo) fica com ele; quem nunca ligou segue o sistema.
    const manual = validateSettings({ format: SETTINGS_FORMAT, accessibility: { reduceShake: true } });
    expect(manual.ok && manual.value.accessibility.reduceShakeSystem).toBe(false);
    const odd = validateSettings({
      format: SETTINGS_FORMAT,
      video: { viewmodel: 'não' },
      accessibility: { crosshairColor: 'rainbow', crosshairSize: 9, cameraBob: false, highContrast: true },
    });
    expect(odd.ok && odd.value.accessibility).toMatchObject({
      crosshairColor: 'white',
      crosshairSize: SETTINGS_RANGES.crosshairSize.max,
      cameraBob: false,
      highContrast: true,
    });
    expect(odd.ok && odd.value.video.viewmodel).toBe(true);
    expect(odd.ok && odd.warnings.map((w) => w.path).sort()).toEqual([
      'accessibility.crosshairColor',
      'accessibility.crosshairSize',
      'video.viewmodel',
    ]);
  });

  it('M13 (Q4): o Reduzir efeitos segue o sistema até o jogador mexer (no lugar do OU escondido)', () => {
    const on = withSystemReducedMotion(DEFAULT_SETTINGS, true);
    expect(on.accessibility).toMatchObject({ reduceShake: true, reduceShakeSystem: true });
    expect(withSystemReducedMotion(DEFAULT_SETTINGS, false)).toBe(DEFAULT_SETTINGS);
    // O jogador desligou à mão: o sistema não religa.
    const off = { ...DEFAULT_SETTINGS, accessibility: { ...DEFAULT_SETTINGS.accessibility, reduceShakeSystem: false } };
    expect(withSystemReducedMotion(off, true)).toBe(off);
    // Seguindo, o sistema que desligou desliga.
    expect(withSystemReducedMotion(on, false).accessibility.reduceShake).toBe(false);
  });

  it('recusa o que não é ajuste, e versão mais nova', () => {
    expect(validateSettings('oi').ok).toBe(false);
    expect(validateSettings({ format: STATS_FORMAT }).ok).toBe(false);
    const newer = validateSettings({ format: 'boboforces/settings@9' });
    expect(!newer.ok && newer.errors[0]!.code).toBe('format.newerVersion');
  });
});

describe('stats@1', () => {
  it('contadores inteiros ≥ 0, recordes e o que o onboarding lembra', () => {
    expect(validateStats(cloneJson(EMPTY_STATS))).toEqual({ ok: true, value: EMPTY_STATS, warnings: [] });
    const r = validateStats({
      format: STATS_FORMAT,
      totals: { matches: 3.4, kills: -2, deaths: 'x', playTimeS: 600 },
      records: { mostKills: 12 },
      onboarding: { tipsSeen: ['sprint', 5, 'ads'], seenNews: '0.0.1' },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.value.totals.matches, r.value.totals.kills, r.value.totals.deaths, r.value.totals.playTimeS]).toEqual([
      3, 0, 0, 600,
    ]);
    expect(r.value.records).toEqual({ mostKills: 12, bestStreak: 0, zombieWaves: [] });
    expect(r.value.onboarding).toEqual({ tipsSeen: ['sprint', 'ads'], seenNews: '0.0.1' });
    codesKnown(r.warnings);
  });

  it('M3 (fase 6a): recordes de onda do Bobo Zombies: item torto sai, chave repetida fica a maior', () => {
    const r = validateStats({
      format: STATS_FORMAT,
      totals: {},
      records: {
        zombieWaves: [
          { key: 'base|p1', wave: 4 },
          { key: 'base|p2', wave: 2.5 },
          'x',
          { key: '', wave: 3 },
          { key: 'base|p1', wave: 7 },
          { key: 'posto|p1', wave: 3 },
        ],
      },
      onboarding: {},
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.records.zombieWaves).toEqual([
      { key: 'base|p1', wave: 7 },
      { key: 'posto|p1', wave: 3 },
    ]);
    expect(r.warnings.filter((w) => w.path === 'records.zombieWaves')).toHaveLength(3);
    codesKnown(r.warnings);
  });

  it('M13 (Q4): a cópia do bot do Nêmesis e o "Rever as dicas" (opcionais; estragados caem no padrão)', () => {
    const r = validateStats({
      format: STATS_FORMAT,
      totals: {},
      records: {},
      onboarding: { tipsSince: 7 },
      nemesis: { id: 'chill-bob', name: 'Major Toast', killedYou: 3, youKilled: 1, matches: 2, slot: 4 },
    });
    expect(r.ok && r.value.nemesis).toEqual({
      id: 'chill-bob',
      name: 'Major Toast',
      killedYou: 3,
      youKilled: 1,
      matches: 2,
      slot: 4,
    });
    expect(r.ok && r.value.onboarding.tipsSince).toBe(7);
    const odd = validateStats({
      format: STATS_FORMAT,
      onboarding: { tipsSince: 'x' },
      nemesis: { id: 'chill-bob', name: 'X', killedYou: 1, youKilled: 0, matches: 1, slot: 9999 },
    });
    expect(odd.ok && odd.value.nemesis?.slot).toBe(255);
    expect(odd.ok && odd.value.onboarding.tipsSince).toBe(0);
    // Revisão: a conta da média (opcional; estragada sai com aviso, sem derrubar o resto).
    const vs = validateStats({ format: STATS_FORMAT, versus: { matches: 3, kills: 9.4, shots: -1, hits: 'x' } });
    expect(vs.ok && vs.value.versus).toEqual({ matches: 3, kills: 9, shots: 0, hits: 0 });
    expect(validateStats({ format: STATS_FORMAT }).ok && validateStats({ format: STATS_FORMAT })).not.toHaveProperty(
      'value.versus',
    );
    const bad = validateStats({ format: STATS_FORMAT, versus: 7 });
    expect(bad.ok && bad.warnings.map((w) => w.path)).toContain('versus');
    codesKnown(odd.ok ? odd.warnings : []);
  });

  it('M3 (fase 6a): a chave do recorde: padrões preenchidos, regras e jogadores locais', () => {
    const recipe: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'zombies',
      map: 'base',
      seed: 0,
      teams: [{ humans: 'all' as const, bots: [] }],
    };
    expect(zombieRecordKey(recipe, 1)).toBe('base|w10|q1|h1|v1|s11|e1|r3|p1');
    expect(zombieRecordKey({ ...recipe, zombies: { waves: 10, quantity: 1 } }, 1)).toBe(zombieRecordKey(recipe, 1));
    expect(zombieRecordKey({ ...recipe, zombies: { quantity: 1.5, speed: 1.25, bosses: false } }, 3)).toBe(
      'base|w10|q1.5|h1|v1.25|s10|e1|r3|p3',
    );
  });
});

describe('biblioteca de presets', () => {
  it('5 últimos, salvos com nome único, favoritos só de salvos; preset estragado sai com aviso', () => {
    const recent = Array.from({ length: 7 }, (_, i) => preset(`r${i}`, i));
    const r = validatePresetLibrary(
      {
        recent,
        saved: [preset('Sexta'), preset('Sexta'), { ...preset(''), name: '   ' }, { format: 'lixo' }],
        favorites: ['Sexta (2)', 'Sumiu', 'Sexta (2)'],
      },
      LIMITS,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.recent.map((p) => p.name)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4']);
    expect(r.value.saved.map((p) => p.name)).toEqual(['Sexta', 'Sexta (2)', 'Preset 3']);
    expect(r.value.favorites).toEqual(['Sexta (2)']);
    expect(r.warnings.some((w) => w.code === 'save.droppedEntry')).toBe(true);
    codesKnown(r.warnings);
    expect(validatePresetLibrary(undefined, LIMITS)).toEqual({ ok: true, value: EMPTY_PRESET_LIBRARY, warnings: [] });
    expect(LIBRARY_LIMITS.favorites).toBe(6);
  });
});

describe('bobo@1 (M2, fase 6c)', () => {
  it('o padrão é o recruta; ida e volta por JSON não muda nada', () => {
    expect(DEFAULT_BOBO.look).toEqual(FIGURE_PRESETS.recruit);
    const r = validateBobo(JSON.parse(JSON.stringify(DEFAULT_BOBO)));
    expect(r.ok && r.value).toEqual(DEFAULT_BOBO);
    expect(r.ok && r.warnings).toEqual([]);
  });

  it('look estragado: índices e cores limitados, nunca zumbi; tipo errado cai no padrão com aviso', () => {
    const r = validateBobo({
      format: BOBO_FORMAT,
      look: { ...FIGURE_PRESETS.recruit, hairStyle: 999, skinTone: -5, zombie: { kind: 'common', faceStyle: 2 } },
      preset: 'recruit',
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.look.hairStyle).toBe(33);
    expect(r.value.look.skinTone).toBe(0);
    expect(r.value.look.zombie).toBeNull();
    const bad = validateBobo({ format: BOBO_FORMAT, look: 7, preset: 3 });
    expect(bad.ok && bad.warnings.map((w) => w.code)).toEqual(['save.invalidField', 'save.invalidField']);
    expect(bad.ok && bad.value.look).toEqual(FIGURE_PRESETS.recruit);
    expect(validateBobo({ format: 'boboforces/stats@1' }).ok).toBe(false);
  });
});

describe('backup@1', () => {
  it('ida e volta: o que sai do jogo volta igual', () => {
    const backup = createBackup(
      {
        settings: DEFAULT_SETTINGS,
        stats: EMPTY_STATS,
        bobo: { format: BOBO_FORMAT, look: FIGURE_PRESETS.pilot, preset: 'pilot' },
        presets: { recent: [preset('última')], saved: [preset('Sexta')], favorites: ['Sexta'], botFavorites: [] },
        bots: [builtinBot('jorge-the-immortal')!],
        // M8 (fase 2): os esquadrões também vão e voltam.
        squads: [
          {
            format: SQUAD_FORMAT,
            id: 'jorges',
            name: 'The Jorges',
            bots: [{ ref: 'builtin:jorge-the-immortal', count: 6 }],
          },
        ],
      },
      '2026-11-09T05:00:00Z',
      '0.0.1',
    );
    const r = validateBackup(JSON.parse(JSON.stringify(backup)), LIMITS);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.format).toBe(BACKUP_FORMAT);
    expect(r.value.presets.saved[0]!.name).toBe('Sexta');
    expect(r.value.bots).toHaveLength(1);
    expect(r.value.createdAt).toBe('2026-11-09T05:00:00Z');
    expect(r.value.bobo).toEqual({ format: BOBO_FORMAT, look: FIGURE_PRESETS.pilot, preset: 'pilot' });
    expect(r.warnings).toEqual([]);
  });

  it('cada parte vale sozinha: a estragada cai no padrão com aviso, o resto fica', () => {
    const r = validateBackup(
      {
        format: BACKUP_FORMAT,
        settings: { format: 'boboforces/settings@9' },
        stats: { format: STATS_FORMAT, totals: { matches: 4 } },
        presets: { saved: [preset('Boa')] },
        bots: [{ format: 'nada' }, builtinBot('knife-ninja')],
      },
      LIMITS,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.settings).toEqual(DEFAULT_SETTINGS);
    expect(r.value.stats.totals.matches).toBe(4);
    expect(r.value.presets.saved).toHaveLength(1);
    expect(r.value.bots.map((b) => b.id)).toEqual(['knife-ninja']);
    expect(r.warnings.filter((w) => w.code === 'save.droppedEntry').map((w) => w.path)).toEqual([
      'settings',
      'bots[0]',
    ]);
    expect(validateBackup({ format: STATS_FORMAT }, LIMITS).ok).toBe(false);
  });
});

describe('online@1 (M5 fase 4c)', () => {
  it('o nome cabe em 16, a versão do aviso fica entre 0 e o teto, e o que veio torto cai no padrão', () => {
    expect(validateOnlineProfile(cloneJson(DEFAULT_ONLINE_PROFILE))).toEqual({
      ok: true,
      value: DEFAULT_ONLINE_PROFILE,
      warnings: [],
    });
    const r = validateOnlineProfile({
      format: ONLINE_PROFILE_FORMAT,
      name: 'Erick do Bobo Forces',
      privacy: 2.6,
      id: '0123456789abcdef',
    });
    expect(r.ok && [r.value.name, r.value.privacy, r.value.id]).toEqual(['Erick do Bobo Fo', 3, '0123456789abcdef']);
    // M5 (fase 5b): id torto vira "sem id" (o jogo sorteia outro).
    const torto = validateOnlineProfile({ format: ONLINE_PROFILE_FORMAT, id: 'XYZ' });
    expect(torto.ok && torto.value.id).toBe('');
    const bad = validateOnlineProfile({ format: ONLINE_PROFILE_FORMAT, name: 7, privacy: -4 });
    expect(bad.ok && [bad.value.name, bad.value.privacy]).toEqual(['', 0]);
    if (bad.ok) codesKnown(bad.warnings);
    const other = validateOnlineProfile({ format: BOBO_FORMAT });
    expect(!other.ok && other.errors[0]!.code).toBe('format.wrongKind');
  });
});

describe('M8 (fase 2): squad@1', () => {
  it('as entradas válidas ficam; a quebrada sai com aviso; o teto de 8 entradas e de 16 de cada', () => {
    const r = validateSquad({
      format: SQUAD_FORMAT,
      id: 'jorges',
      name: '  The Jorges  ',
      bots: [
        { ref: 'builtin:jorge-the-immortal', count: 6 },
        { ref: 'embedded:abc123', count: 40 },
        { ref: 'http://x', count: 1 },
        { ref: 'builtin:normal-bob', count: 0 },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.name).toBe('The Jorges');
    expect(r.value.bots).toEqual([
      { ref: 'builtin:jorge-the-immortal', count: 6 },
      { ref: 'embedded:abc123', count: 16 },
    ]);
    expect(squadSize(r.value)).toBe(22);
    expect(r.warnings.map((w) => w.code)).toEqual(['save.valueClamped', 'save.droppedEntry', 'save.droppedEntry']);
    const many = validateSquad({
      format: SQUAD_FORMAT,
      id: 'x',
      name: 'Muitos',
      bots: Array.from({ length: 12 }, () => ({ ref: 'builtin:normal-bob', count: 1 })),
    });
    expect(many.ok && many.value.bots).toHaveLength(8);
  });

  it('recusa outro formato e versão mais nova; o id estranho vira "squad"', () => {
    expect(validateSquad({ format: 'boboforces/bot@1' }).ok).toBe(false);
    expect(validateSquad({ format: 'boboforces/squad@9' }).ok).toBe(false);
    const r = validateSquad({ format: SQUAD_FORMAT, id: '../../x', name: 'A', bots: [] });
    expect(r.ok && r.value.id).toBe('squad');
  });
});

describe('M8 (fase 4): o Nêmesis no stats@1', () => {
  it('vai e volta; estragado, sai com aviso sem derrubar o resto', () => {
    const nemesis = { id: 'jorge-the-immortal', name: 'Jorge the Immortal', killedYou: 7, youKilled: 3, matches: 2 };
    const ok = validateStats({ ...EMPTY_STATS, nemesis });
    expect(ok.ok && ok.value.nemesis).toEqual(nemesis);
    const bad = validateStats({ ...EMPTY_STATS, nemesis: 'x' });
    expect(bad.ok && bad.value.nemesis).toBeUndefined();
    expect(bad.ok && bad.warnings.map((w) => w.path)).toContain('nemesis');
    expect(validateStats(EMPTY_STATS).ok && 'nemesis' in (validateStats(EMPTY_STATS) as { value: object }).value).toBe(
      false,
    );
  });
});
