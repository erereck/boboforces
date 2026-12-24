// @boboforces/format: contratos de dados versionados (boboforces/<tipo>@<n>), IDs de conteúdo, validadores e
// migrações. Puro e determinístico: sem Math.random, Date.now ou performance.now (regra 10).
export * from './version.ts';
export * from './format-id.ts';
export * from './content-ids.ts';
export * from './validation.ts';
export * from './migrations.ts';
export * from './platform-profiles.ts';
export * from './match-recipe.ts';
export * from './bot.ts';
// M2 (fase 4b): os documentos do jogador.
export * from './doc-read.ts';
export * from './settings.ts';
// M2 (fase 8b): níveis de qualidade e a escolha da primeira abertura.
export * from './quality.ts';
export * from './stats.ts';
// M2 (fase 6c): o Meu Bobo.
export * from './bobo.ts';
// M5 (fase 4c): o perfil do online.
export * from './online-profile.ts';
// M14 (E): as últimas armas de cada jogador local.
export * from './loadout.ts';
export * from './backup.ts';
export * from './backup-file.ts';
// M8 (fase 0): os códigos de compartilhar e o filtro de nomes.
export * from './share-code.ts';
export * from './name-filter.ts';
export * from './share-import.ts';
// M8 (fase 2): os esquadrões.
export * from './squad.ts';
export * from './presets.ts';
export * from './png.ts';
// M1: manifesto de camadas dos texture arrays, `map@1` (frente mapa-nav) e `model@1` + o boneco do FutBobo (#56;
// frente skins-modelos e o porte).
export * from './layers.ts';
// M12 (§23.9): os mips das camadas, gerados no carregamento (e na folha de contato das ferramentas).
export * from './layer-mips.ts';
export * from './audio-loop.ts';
// M13 (frente A): o manifesto das miniaturas da UI.
export * from './thumbs.ts';
export * from './map/index.ts';
export * from './model/index.ts';
