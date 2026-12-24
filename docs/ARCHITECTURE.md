# Arquitetura do BoboForces

> Estado: M0 integrado (02/11/2026); contratos do M1 fixados (03/11/2026, §9); **M1 integrado (03/11/2026, §8 "M1" e
> §10)**; **boneco do FutBobo integrado (07/11/2026, §8 "Port do boneco" e §11)**: onde um trecho abaixo fala do bobo
> de caixas (A, 1,625 m), ele é histórico e a marca "[port]" diz onde está o contrato novo. Fonte: `docs/design/tecnico.md` §1,
> §3, §4, §9, §10, §21. `docs/DECISOES.md` manda sobre este texto. Regras de portabilidade completas em
> `docs/PORTABILIDADE.md`.

## 1. Ideia geral

Um código só, com duas cascas. Todo o jogo vive em pacotes TypeScript (`packages/*`) que não sabem que existem DOM,
rede ou Switch. `apps/web` (Vite) e `apps/switch` (esbuild → nx.js) só implementam a interface `Platform` e injetam o
renderer. A simulação é separada da renderização: a sim só emite eventos e expõe uma `SimView`; render, UI e áudio só
leem.

## 2. Grafo de dependências

```
shared
├── format ── world ── nav ──┐
├── input ───────────────────┴── sim ── ai ──────────┐
│   ├── platform-api (só tipos)                      │
│   └── ui                                           ├── game ── apps/web, apps/switch
├── audio  (+ platform-api)                          │
└── render (+ platform-api, world, ui, three) ───────┘  (o game importa só os TIPOS do render)

net (M5, só web): importa shared, format, input e sim (platform-api na fase 3); só apps/web importa net.
```

Em lista (cada pacote só importa os da esquerda que aparecem na sua linha):

| Pacote | Importa | lib | Responsabilidade |
|---|---|---|---|
| `shared` | — | ES2023 (puro) | math sem alocação, RNG sfc32 com fluxos, Pool/IndexAllocator, RingBuffer, BitWriter/BitReader, hash de estado FNV-1a, assert, log |
| `format` | shared, fflate | ES2023 (puro) | `version.json` como constantes, ids `boboforces/<tipo>@<n>`, registro de IDs de conteúdo, MatchRecipe@1, validadores, migrações, decodificador PNG |
| `input` | shared | ES2023 (puro) | teclas, estado bruto padronizado, ações, InputFrame (quantização e bits), perfis, mapeador |
| `platform-api` | input (tipos), shared (tipos) | ES2023 (puro) | só tipos: `Platform` e as peças dela |
| `world` | shared, format, fflate | ES2023 (puro) | grade 0,5 m, célula u16, chunks 32³, BlockRegistry, DDA, AABB varrida, mesher (só arrays) |
| `nav` | shared, world | ES2023 (puro) | grafo 2,5D, A*, flow field (M1+) |
| `sim` | shared, format, world, nav, input | ES2023 (puro) | ECS-lite em typed arrays, passo fixo, métricas canônicas, perfil de movimento, armas, dano, eventos, snapshot, hash |
| `ai` | shared, format, world, nav, sim, input | ES2023 (puro) | bots que escrevem InputFrames (decisão, execução, mira) |
| `ui` | shared, input | ES2023 (puro) | árvore de UI, layout, foco, DrawList, tema escuro, `strings.pt-BR.ts`, números sem Intl |
| `audio` | shared, platform-api | ES2023 (puro desde o M1) | mixer sobre o subconjunto comum de Web Audio (`AudioContextLike`) |
| `render` | shared, platform-api, world, ui, three | ES2023 + DOM | ÚNICO com three: chunks, texture arrays, instâncias, viewports, DrawList |
| `game` | todos acima (do render, só o subcaminho sem three e sem DOM `@boboforces/render/data`) | ES2023 (puro) | fluxo de telas, cola, LocalDriver, NullRenderer; a cena do Construto em `@boboforces/game/scene` (M1) |
| `net` | shared, format, input, sim | ES2023 (puro) | online P2P (M5, só web): protocolo, snapshot com delta, entradas, transporte, `HostDriver` e `ClientDriver` (§16) |
| `apps/web` | game, render, platform-api, input, shared | DOM + vite/client | casca web: splash, platform-web, adaptadores de input |
| `apps/switch` | game, render, ui, platform-api, input, shared | DOM (ver §6) | casca nx.js: platform-switch, build esbuild, NRO/NSP locais |

**Mudança em relação ao grafo do tecnico.md §3** (`… sim → ai → {input, ui, audio, render} …`): `input` desceu para
logo acima de `shared`. Motivo: o `InputFrame` é a entrada da `sim` (`step(inputs)`), então a sim precisa importar o
tipo dele; com `input` acima da sim haveria ciclo. Consequência: `input` não importa `sim` (a assistência de mira
recebe os alvos por parâmetro) e `ui` não importa `sim` (o `game` monta o estado das telas e do HUD).

## 3. Convenções que todos compartilham

- **Unidades:** metros, segundos, radianos. Dados de jogo em unidades por segundo; a sim converte para ticks
  (`secondsToTicks`), para o Switch poder rodar a 30 Hz sem rebalancear.
- **Eixos:** Y para cima. Yaw gira em torno de +Y; **yaw 0 olha para -Z** (igual à câmera do three) e yaw positivo vira
  para a esquerda (anti-horário visto de cima). Pitch positivo olha para cima. Frente plana = `(-sin yaw, 0, -cos yaw)`,
  direita = `(cos yaw, 0, -sin yaw)` (`forwardFromYawPitch`, `flatForwardFromYaw`, `flatRightFromYaw` no `shared`).
  No three: `camera.rotation.order = 'YXZ'`, `rotation.y = yaw`, `rotation.x = pitch`.
- **Posição de entidade:** centro da base da AABB (os pés). Olho = pés + `METRICS.eyeHeight`.
- **Grade:** célula inteira (x, y, z) ocupa `[x·0,5, (x+1)·0,5)` m. `worldToCell(m) = floor(m · 2)`.
  Célula u16 = blockId (10 bits) | giro Y (2) << 10 | inversão (1) << 12. Índice no chunk:
  `lx | lz << 5 | ly << 10` (x mais rápido, depois z, depois y). Ordem dos chunks: x, depois z, depois y.
- **InputFrame:** `moveX` + = direita, `moveY` + = frente (i8). `yaw` u16 e `pitch` i16 **absolutos**. `weapon` é o
  slot desejado, absoluto: a sim age quando o valor muda. Bits de `BUTTON` nunca são reordenados.
- **Controladores:** índice em `sim.step(inputs)`: 0..3 humanos, 4..67 bots (`BOT_CONTROLLER_BASE`), na ordem de
  expansão da receita (times em ordem, cada `bots[]` em ordem, `count` vezes). A IA roda antes do `step` e escreve os
  frames dos bots.
- **EntityId:** u32 = geração (16 bits altos, começa em 1) | índice (16 bits baixos). `NULL_ENTITY = 0`.
- **Eventos da sim:** objetos de pool, válidos só até o próximo `step()`.
- **RNG:** `createRng(recipe.seed)` é a raiz; cada domínio usa `fork(nome, índice)` (`match`, `bot`/i, `loot`,
  `aim`…). O fork depende só da chave do pai e do nome, nunca do consumo.
- **Cores:** `0xRRGGBBAA` em u32 (`rgba()` do `ui`).
- **DrawList / viewports:** px do alvo, origem no canto **superior** esquerdo, y para baixo (o render converte para o GL).
- **Texto:** sempre por chave de `STRINGS_PT_BR` (`t(key, params)`); `literal` só para dado do jogador.
- **Stubs do M0:** funções de outra frente lançam `Error('M0: frente X (…)')`. Procure por `M0: frente` para achar o que
  falta.

## 4. Contratos (congelados para as frentes do M0)

| Contrato | Arquivo | Assinatura principal |
|---|---|---|
| Plataforma | `packages/platform-api/src/index.ts` | `Platform { id, features, graphics, storage, assets, files, textInput, lifecycle, diagnostics, input, audio, online, now(), requestFrame(), cancelFrame(), exit() }`; `graphics.safeArea` (px reais) |
| Input bruto | `packages/input/src/raw.ts`, `keys.ts` | `RawInputState`, `createRawInputState()`, `keyIndex(code)`, `PAD_BUTTON`, `PAD_AXIS`, `MOUSE_BUTTON` |
| Ações e frame | `packages/input/src/actions.ts`, `frame.ts` | `BUTTON`, `GameAction`, `MenuAction`, `InputFrame`, `writeInputFrame`/`readInputFrame` (88 bits) |
| Mapeador | `packages/input/src/mapper.ts` | `createInputMapper(device, profile): InputMapper` |
| Mundo | `packages/world/src/{constants,cell,blocks,chunk,grid}.ts` | `BLOCK_SIZE`, `CHUNK_SIZE`, `Cell`, `BlockDef`, `createBlockRegistry`, `ChunkData`, `createWorldGrid` |
| Consultas | `packages/world/src/query.ts` | `raycastGrid(...)`, `sweepAabb(...)` |
| Mesher | `packages/world/src/mesh/index.ts` | M1: `buildRegionMesh` (§9.2); o `buildChunkMesh` do M0 saiu na integração do M1 |
| Sim | `packages/sim/src/{sim,view,events,entity,constants}.ts` | `createSim(config): Sim`, `SimView`, `SimEvent`, `EntityId`, `SIM_HZ` |
| Métricas | `packages/sim/src/config/metrics.ts`, `movement.ts` | `METRICS`, `HitPart`, `HEADSHOT_MULTIPLIER`, `MOVEMENT_BOBO` |
| Passo fixo | `packages/sim/src/fixed-step.ts` | `new FixedStep().advance(s) → passos`, `.alpha` |
| IA | `packages/ai/src/index.ts` | `createBotDirector(config): BotDirector` (`think(view, frames)`) |
| Receita | `packages/format/src/match-recipe.ts` | `MatchRecipe` (`format: 'boboforces/preset@1'`), `validateMatchRecipe(input, limits)` |
| Formatos | `packages/format/src/{format-id,content-ids,migrations,png}.ts` | `formatId`, `parseFormatId`, `CONTENT_IDS`, `migrateDocument`, `decodePng` |
| UI | `packages/ui/src/{tree,draw-list,theme,strings.pt-BR,text}.ts` | `UiNode`, `Screen<S>`, `layoutTree`, `moveFocus`, `drawTree`, `DrawList`, `COLORS`, `t()` |
| Render | `packages/render/src/types.ts`, `renderer.ts`, `data.ts`, `menu.ts` | `createRenderer(surface, opts, createUiPass?): Renderer` (com `setUiAtlas`); `@boboforces/render/data` = parte sem three; M1: `@boboforces/render/menu` = renderer só de UI |
| Jogo | `packages/game/src/index.ts`, `scene-api.ts`, `scene/index.ts` | `startGame({ platform, createRenderer, nullRenderer?, hooks?, loadScene?, bench?, benchWarnings?, testItems? }): GameHandle` (M9: com `createRenderer: null`, o `nullRenderer` é obrigatório; falta = erro na largada), `MatchDriver`, `createLocalDriver`, `createNullRenderer()`; M1: `@boboforces/game/scene` (`SCENE_MODULE`) |

**Mudar um contrato:** não edite o arquivo de contrato de outra frente. Anote o pedido na seção 8 deste documento
(com o motivo e o contorno que você usou) e siga. A integração aplica e avisa as frentes.

## 5. Quem é dono do quê (frentes do M0)

| Frente | Pastas |
|---|---|
| (a) shared + format | `packages/shared` (já implementado no esqueleto), `packages/format` |
| (b) world + sim + ai + golden + balance | `packages/world`, `packages/nav`, `packages/sim`, `packages/ai`, `tools/balance` |
| (c) input + adaptadores web | `packages/input`, `apps/web/src/input` |
| (d) render + texgen | `packages/render`, `tools/texgen` |
| (e) ui + fontbake | `packages/ui`, `tools/fontbake` |
| (f) Switch + portcheck + guard + CI | `apps/switch`, `tools/portcheck`, `tools/guard`, `tools/size-check`, `.github/workflows` |
| Integração | `packages/game`, `packages/audio`, `apps/web` (menos `src/input`), configs da raiz, `docs/` |

Cada frente roda só o seu: `node scripts/typecheck.ts packages/sim` e `npx vitest run --project sim`.

## 6. Escolhas do esqueleto que as frentes precisam saber

- **Duas configs por pacote:** `tsconfig.json` (src + testes, tipos do Node, para o editor) e `tsconfig.src.json` (só
  `src`, sem `*.test.ts`, `types: []`). É a segunda que prova "sem DOM e sem Node" nos pacotes puros.
- **Testes ao lado do código** (`src/**/*.test.ts`), um projeto do Vitest por pasta (`packages/*`, `apps/*`, `tools/*`).
  Todo projeto tem pelo menos 1 teste (os stubs do M0 também) e a raiz não usa `passWithNoTests`:
  `tools/guard/src/workspaces.test.ts` reprova se o include de um projeto deixar de casar com os testes dele.
- **`platform-api` importa tipos de `input`** (`RawInputState`) e de `shared` (`Unsubscribe`). Nada de DOM: canvas,
  contexto GL e AudioContext são `unknown`.
- **Acréscimos à `Platform`** além da lista do plano: `features` (perfil sugerido, toque, reduzir efeitos, pode sair),
  `audio: AudioSurface | null`, `requestFrame`/`cancelFrame` (o `game` não pode usar `requestAnimationFrame` global) e
  `lifecycle.setInMatch()` (confirmação ao fechar a aba e Wake Lock só na partida).
- **MatchRecipe@1 usa `format: "boboforces/preset@1"`:** a receita é o subconjunto mínimo do preset (o preset é a
  receita com `name`), assim o `version.json` continua com os 5 formatos. Nível de bot vai na ref
  (`builtinBotRef('normal')` → `builtin:normal-bob`).
- **NullRenderer mora em `game`**, que do `render` importa só `@boboforces/render/data` (contrato, presets e
  texture arrays, sem three e sem DOM): sem GPU, o three nem é carregado, e o `game` compila sem a lib DOM como os
  pacotes puros (o guard recusa `@boboforces/render` puro no `game`, até como `import type`).
- **Mesher devolve `ChunkMesh`** com 3 `MeshArrays` (opaco, cutout, translúcido) e vértice em 2 buffers
  (`positions` u16×3 + `attributes` u8×4), porque o three não mistura tipos num buffer intercalado.
- **`apps/switch` checa com lib DOM**, não com `types: ["@nx.js/runtime"]`: o `.d.ts` do nx.js é um lib global próprio
  (`no-default-lib`) que conflita com o DOM de que render/game precisam. A platform-switch acessa os globais do nx.js
  por interfaces locais mínimas.
- **`world` também segue a regra 10** (sem relógio nem `Math.random`), além de sim, ai, nav e format.
- **Pacotes do workspace têm versão `0.0.0`** e se referenciam com `"0.0.0"` exato; a versão do jogo mora no
  `version.json`.

- **Assets em tempo de execução:** `assets-src/runtime-assets.json` liga o caminho LÓGICO (`fonts/ui-fonts.png`) ao
  arquivo gerado. A web serve em `<base>/assets/<lógico>` (plugin do `vite.config.ts`, com `<link rel=preload>` para
  os do menu, que assim contam na carga inicial do size-check) e o Switch copia para `romfs:/assets/<lógico>`
  (`apps/switch/scripts/bundle.ts`). O `game` só conhece os lógicos (`game/src/assets.ts`).
- **Construto (M1):** o `game` carrega o `.bfmap` de verdade (`game/src/scene/`); a arena de teste do `world` ficou só
  para os testes de sim, IA e LocalDriver.
- **Boot da web depois do primeiro pixel:** o `main.ts` espera um frame antes de criar o contexto WebGL2; com o
  navegador frio, criar o contexto segurava o splash por ~2 s.

## 7. Fluxo de um frame (M1, `packages/game/src/game.ts` e `game/src/scene/`)

1. `platform.requestFrame` → `game` mede o frame pela diferença dos timestamps do rAF (limitado a 0,1 s).
2. `platform.input.poll(raw)` → `MenuInput.update` (qualquer teclado/controle navega; guarda o último dispositivo).
3. Título, Ajustes e telas de teste (Switch): `MenuController` → `DrawList` → `renderer.renderViews([])` →
   `renderer.drawUi(list)`. JOGAR, Cena-vitrine (web), um bench do título (Switch) ou `GameDeps.bench` pedem a cena.
4. Cena pedida: `GameDeps.loadScene()` (web: `import()` do chunk da cena e o renderer completo; Switch: o módulo
   direto). Na primeira cena da web o `game` troca o renderer do menu pelo completo (mesmo contexto GL); um bench com
   outra rota de criação (atlas, float) recria o renderer. Enquanto o código chega, a tela de loading.
5. Loading do Construto DENTRO dos frames (`scene/load.ts`, fatias de até ~90 ms com a tela `drawLoadingScreen`):
   assets → texturas (`assembleTextureArray`, `setTextures`, `setModels`) → luz (grade, registro, colisores das props
   do jogo, `isPlayableProp`: todas desde a #52; `createLightJob` fatiado) → malha (`buildRegionMesh` região a região,
   buffers próprios; `setMap`) → navegação (`buildNavGrid` só com as props `blocksNav`; `simMapFromMarkers`) → skins
   (`buildSceneSkins`: por aparência, `composeSkin` na pintura 64×64 → `expandSkin` nas 4 camadas + nível 1 →
   `writeModelLayer(primeira, rgba, nível1)`, pelo `createSkinLayerCache`) → shaders (`warmup`). Cada etapa
   cronometrada. **[port]** Hoje: figuras (`createFigureGameTable` 1 vez, plano das skins, `createFigureTemplateSet`) →
   skins (`createFigureSkinCache({ paint: paintFigureSkin, release: disposeFigurePaint })`, 2 camadas por skin, pintura
   direta no rascunho de 32 + 8 KB) → `renderer.setFigures(templates, table)` e `setFigureLod(perfil.figureNearM,
   perfil.figureHalfRate)`; a etapa "figuras" aparece dentro de "skins" na tela de loading e é cronometrada à parte
   (`loading_ms … figuras=`).
6. Partida (`scene/match.ts`): F2 (borda) → entrada (mapeador do humano no JOGAR/vitrine; no bench, "voltar" encerra)
   → `LocalDriver.update(dt)` (IA com a navegação real e o orçamento do perfil; eventos → `FxQueue`, flash, marcas da
   HUD) → `ActorBuffer` (interpolado, luz da grade de 2 m amostrada no meio do corpo, `bodyHeight/2`; primeira camada
   da skin, arma; [port] gabarito `figure`, `posture` (`figurePostureOf`, a mesma função da sim), `expression` e
   `velocity` interpolada, no lugar de `face`/`faceLayer`/`walkPhase`/`walkAmount`; manequins do mapa, os de print só
   com a câmera deles) → `setActors`,
   `setEnvironment` (relógio anda só sem pausa/congelamento), `submitFx` → câmeras (humano, bot seguido, rota ou câmera
   nomeada) e viewmodel → HUD de cada vista na `ViewDesc.hud` → `renderViews(vistas)` → placar compartilhado, toque,
   estado do bench, pausa e F2 na `DrawList` → `drawUi`.
7. Pausa: `lifecycle.onPause` (pointer lock perdido, aba oculta, HOME), `pause` do mapeador (P/Esc, Start/+, botão
   de toque). Pausado, a sim não anda e a mira não gira; "Sair da partida" volta ao título e libera mapa, modelos e
   texturas da GPU (regra 21).
8. Primeiro frame do título (ou da cena, no bench direto): `[boot] menu-ready <ms>` no log da plataforma e
   `hooks.onMenuReady` (a web troca o splash pela canvas).

## 8. Pedidos de contrato

Formato: `- [frente] arquivo: o que mudar — motivo — contorno usado`. Resolvidos na integração do M0 (02/11/2026):

**Aplicados**

- [d, e] `render/types.ts`: `Renderer.setUiAtlas(atlas | null)` (NullRenderer ignora; `UiPass.setAtlas?` opcional).
- [integração] `render/package.json`: subcaminho `@boboforces/render/data` (contrato, limites, céu, texture arrays,
  viewports) — o `game` precisa de `createActorBuffer`, `ACTOR_POSE`, `SKY_PRESETS` e `textureArrayFromStrip` como
  valor sem carregar o three. O guard libera só esse subcaminho (`RENDER_DATA_SPECS`) e `render/src/data.test.ts`
  garante que nada nesse fecho importa three.
- [e] `platform-api`: `GraphicsSurface.safeArea` (px reais). Web: sonda com `env(safe-area-inset-*)`; Switch: zeros.
- [e] `ui`: `layoutTree(..., options)` com fontes, safe area, alvo mínimo e piso de texto; `LayoutResult` ampliado;
  `pushShape`; `TitleState.canExit` + `TITLE_ACTION.quit` (o Switch precisa de "Sair": o `+` não fecha com GPU).
- [b] `sim`: `SimView` ganhou `recoilPitch`, `recoilYaw` e `blocks`; `AimSkill` ganhou `acquireS`, `recoilControl`,
  `intelligence` e `combatMove`; perfil Bobo calibrado (friction 10 → 16). `MAX_HUMANS/BOTS/TEAMS` agora vêm dos
  `ENGINE_MAX_*` do `format` (mesmos valores; golden inalterado).
- [c] `input`: `RawInputState` ganhou `pixelRatio`, `pointerX/Y`, `pointerInside`; `ControlProfile` com campos novos;
  `InputMapper` com `setWeapon`, `setDevice`, `moveX/moveY`, `connected`; `lastWeapon` no fim das ações locais.
- [integração] `game`: `GameDeps.hooks` (`onProgress`, `onMenuReady`, `onError`, `requestPointerLock`,
  `releasePointerLock`); `GameHandle` com `screen`, `paused`, `wantsPointerLock`, `frames`, `match`, `scene`.
  `MatchDriver.update` devolve os ticks rodados.
- [web] `WebPlatform.webInput` (o `WebInputSource` com o pointer lock, para o `main.ts` pedir o lock no clique).
- [a/d] `format/src/png.ts` reexporta `png/`; `encodePng` ganhou `dropOpaqueAlpha` (RGB quando tudo é opaco).
- [d] `world`: as faces de `TEST_BLOCK_DEFS` continuam provisórias para a sim (ela só usa flags); o `game` monta o
  registro do mesher pelo NOME da camada do `blocos16.json` (`game/src/world.ts`).

**Aplicados na revisão do M0 (02/11/2026)**

- [integração] `game`: importa do render só `@boboforces/render/data` (até os tipos) e compila sem a lib DOM, como os
  pacotes puros. O guard recusa `@boboforces/render` no `game` (regra `import-render`).
- [b] `sim`: `SimConfig.hz?` (padrão `SIM_HZ`) e `Sim.hz`; o `createSimLoop` usa o hz da sim. `ai`:
  `BotDirectorConfig.hz?`. `game`: `LocalDriverConfig.hz?`. Estado: `fireCooldownTicks` (i16) virou `fireCooldownS`
  (f64, segundos, com o resto do tick passando para o tiro seguinte); snapshot na versão 2.
- [web/switch] `platform-api`: `Storage.getBackup(key)` entrou no contrato, POR CHAVE nas duas plataformas (o valor
  antes da última gravação que mudou a chave). Web: `<chave>~bak`. Switch: `save.previous.json` (o
  `save.backup.json` segue sendo o save inteiro anterior, para recuperar um `save.json` corrompido). Teste único:
  `checkStorageContract` em `@boboforces/platform-api/testing`, rodado pelas duas cascas.
- [switch] `FrameSchedulerOptions.afterFrame` e `SwitchLifecycle.frameEnd`: o vão do HOME/sleep conta do FIM do
  frame anterior. `Files.save` grava em `sdmc:/switch/boboforces/exportar/`.

**Decididos sem mudar o contrato**

- [web] `requestPersistence()`: sem consumidor no M0. Fica só na `persistence` da casca até a tela de backup (M2).
  (`Storage.getBackup` já entrou no contrato: ver "Aplicados na revisão do M0".)
- [web] `GraphicsSurface.onContextLost/Restored`: a perda já vira pausa (`lifecycle.requestPause`) e o three refaz
  os objetos de GPU sozinho no restore (texturas e buffers continuam na memória). Revisitar se o Teste Zero mostrar
  perda de contexto no celular.
- [d/web] Tamanho do drawing buffer: a plataforma é dona de `canvas.width/height` (CSS × DPR limitado) e o `main.ts`
  passa o MESMO teto de DPR e o mesmo antialias ao `createRenderer`, então o render nunca encolhe o buffer de novo.

**M1: resolvidos na integração (03/11/2026)** — pedidos das frentes (relatórios da parte 1) e o que a integração
mudou nos contratos (antes → depois), com o motivo.

- [render-mundo] `RenderDebug.mipFilter`: `'nearest' | 'linear'` → `MipFilterMode = 'off' | 'nearest' | 'linear'`
  (`render/types.ts`); `GameDebugApi.setMipFilter(MipFilterMode)`. O print 5 sai em 3 versões (NEAREST sem mip,
  NEAREST_MIPMAP_LINEAR padrão, LINEAR_MIPMAP_LINEAR). O `MinFilterMode` da render-mundo virou apelido do contrato.
- [arte-ux, mapa-nav, skins-modelos] (Saiu nas escolhas dos prints, #51: ver abaixo.) Skin de teste de densidade dobrada do print 2: `RenderDebug.skinDensityTest` e
  `densitySkinLayer(models)` (render), `GameDebugApi.setSkinDensityTest(on)`, `format/src/model/density.ts`
  (`DENSITY_SKIN_LAYERS` = 4, `DENSITY_SKIN_RECTS`, `buildDensitySkin`: Scale2x face a face + grão de ±5% por texel de
  1/32 m). O `skingen` grava `skins/densidade32.png` (4 camadas 64×64: cabeça, tronco, braços, pernas, interna e
  externa); o `game` sobe nas 4 ÚLTIMAS camadas da reserva do `modelos64` (o cache de skins compostas fica com 28) e o
  manequim `densidade` veste quando a chave liga. No programa instanciado são só 2 uniforms (`uDensityLayer`,
  `uDensityMap[12]`): a UV da cruz vira `(px − origem) · 2 + destino` na camada certa. **Nenhum programa novo**: 7 em
  todos os modos (smoke, bench de 4 vistas e os 43 prints).
- [switch-audio] `platform-api` `AudioBufferSourceNodeLike.onended`: `(() => void) | null` →
  `((ev: never) => unknown) | null`: o `AudioContext` do DOM cabe sem cast (teste de tipo em
  `apps/web/src/platform/m1-pieces.test.ts`); o contexto falso do `audio` chama o handler com cast.
- [ui-fontes, web-bench] (Virou `showFontSpecimen(on)` nas escolhas dos prints, #54.) `GameDebugApi.showFontCompare(on)` → `showFontCompare(on, combo?)` (índice de `FONT_COMBOS`;
  sem ele, todas lado a lado); `GameDeps.benchWarnings?` (os avisos da URL ou do `bench.json` entram em
  `BenchReport.warnings`). Com a comparação aberta o renderer usa o atlas das candidatas e volta ao da UI ao fechar.
- [sim-ia] `ai`: `BotDirectorConfig.budget?: AiBudget` (`raysPerTick`, `pathNodesPerTick`, `pathSlice`; ausente =
  `AI_BUDGET`). `format`: `PlatformProfile.aiRaysPerTick` e `aiPathNodesPerTick` [PROPOSTA: PC 16/800, celular e
  Switch 12/600, até o Teste Zero]. `game`: `aiBudgetFor(profile)`. Golden e robô de balanceamento seguem no padrão.
- [sim-ia] `sim`: `SimView.playArea` (o `SimMap` já tinha; barato). O soldado N0 não escolhe passeio fora dela.
  `Sim.relocate` (teleporte anti-frustração) fica para o M2.
- [render-atores] `actors/link.ts` fica (ponte interna do render). `FxQueue` impactProp, campo 6: "caixa de prop em
  `StaticColliders`" → "prop atingida, índice em `RenderMap.props` (= ordem do `.bfmap`)": o `game` resolve
  `ImpactEvent.prop` → `StaticColliders.owner` e o `FxPass` lê a `debrisColor` direto, sem procurar a prop mais perto.
- [render-atores] Acessórios 3D no `ActorBuffer` (chapéu, costas): M2 (não há modelos deles no M1).
- [render-mundo, render-atores] Mips de camada: fica o `writeLayerMips` (`texture-gpu-data.ts`, o que o
  `writeModelLayer` usa e divide código com o `completeMipChain`); o `buildLayerMips` (`actors/skin-mips.ts`) saiu e o
  teste dele passou a cobrir o `writeLayerMips`.
- [render-atores] `@boboforces/render/data` exporta `createSkinLayerCache`, `SKIN_LAYER_BYTES`, `viewmodelAimOffset` e
  `VIEWMODEL_POSE` (sem three; o `data.test.ts` agora segue o fecho com os caminhos relativos certos).
- [mapa-nav] Pré-malha e navegação pré-calculada no `.bfmap`: não entram agora. Loading medido no PC (Edge): 0,5 s; no
  Switch só o Teste Zero diz (o nx.js 1.0.0-beta.7 roda V8; se tem JIT no console, também é o Teste Zero que diz).
  Se passar de 4 s no console, entram (tecnico.md §6.2).
- [integração] Membros do M0 removidos: `Renderer.setWorld`, `RenderWorld`, `RenderChunk`, `SkyParams`,
  `SKY_PRESETS`, as caixas do M0 (`m0-scene.ts`, `actor-instances.ts`, `shaders.ts`, `sky.ts`),
  `textureArrayFromStrip`/`textureArrayFromLayers`; no `world`, `buildChunkMesh` (`greedy.ts`) e o vértice de 2 buffers
  (`MeshArrays`, `ChunkMesh`, `MeshPass`…); no `game`, a cena de teste (`test-scene.ts`, `world.ts`). O
  `Renderer.setActors` cria os passes. A arena de teste do `world` fica (testes de sim, IA e LocalDriver).
- [integração] `render`: subcaminho novo `@boboforces/render/menu` (`createMenuRenderer` + `createMsdfUiPass`): renderer
  só de UI para o menu da web.
- [integração] `game`: `GameDeps.createRenderer(surface)` → `(surface, routes?: RendererRoutes)`; `GameDeps.loadScene?`
  (`SceneBundle`); `GameHandle.renderer` passa a getter (pode trocar); `GameHandle.scene`: `TestScene` → `Scene`
  (`scene-api.ts`); `GameHandle.debug` não nulo com o Construto carregado; `GameScreen` ganhou `test`;
  `BenchReport.loadingMs.textures` (linha `loading_ms … texturas=…`); subcaminho `@boboforces/game/scene`.
- [integração] `assets-src/runtime-assets.json` ganhou a seção `local` (só na máquina do Erick; a web e o NRO levam se
  existir; ficou vazia, `{}`, nas escolhas dos prints). `size-check`: código preguiçoso conta na primeira partida, menos `ON_DEMAND_CODE` (casca do bench, `net`).

**M1: resolvidos na verificação (03/11/2026)** — o corretor do M1, a partir dos achados dos revisores (antes → depois).

- [verificação] `render`: `Renderer.setDebrisBudget(maxDebris)` (novo; no-op no menu e no NullRenderer). O
  `PlatformProfile.maxDebris` nunca chegava ao render (todas as cascas criavam com o padrão 200); o perfil só existe na
  cena, depois do renderer, então o `game` passa ao criar a partida. Recriar o renderer só pelo teto (pela
  `RendererRoutes`) custaria shaders de novo no Switch.
- [verificação] `render`: `ViewDesc.flash` (novo, 0..1): o clarão de tiro é da VISTA que vê o evento a até 30 m
  (arte-ux.md §1.8); o `renderViews` escreve `uFlash` = `env.flash + view.flash` dentro do laço das vistas. O `game`
  deixou de usar o `EnvironmentState.flash` (fica para efeito de tela inteira).
- [verificação] (Saiu com o contorno nas escolhas dos prints, #50.) `render`: `RenderDebug.outlinePx` (novo; 0 = automático, 1 px ou 2 px com 3–4 vistas) e
  `GameDebugApi.setOutline(on)` → `setOutline(on, px?)`: o print de leitura (640×360 = a vista do 3–4P) sai com o
  contorno de 2 px mesmo com 1 vista. Só uniform, nenhum programa novo.
- [verificação] `render/shared/glsl-common.ts`: piso de 1 nível de céu no `bfSceneLight` (`BF_SKY_FLOOR` = 1/15):
  interior fechado fica escuro, nunca preto puro (arte-ux.md §1.3). Vale para os 7 programas (é a luz comum).
- [verificação] `format`: `REQUIRED_MANNEQUINS` com `leitura:5m-a` … `leitura:50m-b` → `leitura:a` e `leitura:b` (UM
  par; as 4 câmeras `print:leitura-*` olham o mesmo par de 5, 15, 30 e 50 m). Com um par por distância na mesma
  visada, o de 5 m tapava os de 30 e 50 m em todos os prints.
- [verificação] `game`: `BenchConfig` ganhou `hud`, `viewmodel`, `fx` e `actors` (bissecção dos picos; padrão
  ligado; `BENCH_PARAMS`: `hud`, `vm`, `fx`, `actors`; apelidos da web `atores` e `arma`). `BenchReport` versão 1 → 2
  (`BENCH_REPORT_VERSION`): `effectiveBots`, `mannequins`, `maxDebris`, `slowFrames`, `startupMs`, `simAiMs`; linhas
  novas `frames_lentos`, `inicio_ms` e `sim_ia_ms`, e a linha `cena=` com `hud= vm= fx= atores= bots_efetivos=
  manequins= detritos=`. `erros=` passa a receber os `error:` do three (antes ficava sempre 0).
- [verificação] `ui`: `LOADING_STEPS` `… textures, mesh, light …` → `… textures, light, mesh …` (a ordem do loader;
  a tela mostrava "Malha · Na fila" acima da luz em andamento). Pesos e textos são por nome.

**M1: resolvidos depois da verificação (03/11/2026)** — integração, antes do Teste Zero no console.

- [integração] arte-8: `block:sector-marker` (4 variantes sorteadas pela célula) → `block:sector-marker-1` … `-9`,
  um por setor, com as camadas `sector_marker_1` … `_9` no `blocos16` (62 → 67 de 256 camadas). O `construto.ts`
  escolhe pelo setor 3×3 (1 = noroeste, 9 = sudeste, linha a linha). O ID antigo nunca saiu num commit nem numa
  versão publicada, então saiu da lista travada em vez de ir para `RETIRED_CONTENT_IDS`. Golden igual (`b452f553`):
  os 9 blocos têm as mesmas flags do antigo.
- [integração] `game`: o bench (`GameDeps.bench`) abre a cena depois de UM frame do título, como JOGAR no menu.
  Antes começava no boot e o `loading_ms` pagava o primeiro desenho da UI (−0,25 s no Eden, na mesma build).
- [integração] `game`: `ConstrutoLoader.assetsDetail` (chegada dos arquivos, decodificação, arquivos e frames) entra
  na linha `[cena] loading …` do log. As linhas `[bench] pico` ganharam `heap_mb` (no frame do pico) e `heap_1s_mb`
  (última amostra de 1 s): uma queda grande entre os dois aponta coleta do V8 fora do frame.

**M1: escolhas dos prints (decisões #50–#54, 03/11/2026)** — o passo 2 do plano (`local/desenho-escolhas/PLANO.md`;
contratos pela integração, em série, depois da #52 sozinha), o que as frentes do passo 3 acrescentaram e a integração
do passo 4 (antes → depois). **[port]** Tudo o que este bloco diz do bobo A (`bobo.ts` com `BOBO_BOXES`, `skinGpuRect`,
`BOBO_CROUCH_POSE`, `expandSkin`, skin de 4 camadas, `skinparts@2`, rig e caixas do render, hitbox agachada orientada)
é histórico: saiu no port do boneco do FutBobo (abaixo e §11). Ficam as partes de mapa, fontes, props e mips.

- [#52] `format/map/types.ts`: entram `PLAYABLE_PROP_DOSE` (= `PROP_DOSE.double`), `isPlayableProp(prop)` e
  `PLAYABLE_PROP_DOSE_VIEW` (= `'double'`). `PROP_DOSE` passa a ser a marca de autoria do print 3; `PropDoseView` e
  `RenderDebug.propDose` viram chave SÓ VISUAL (abaixo da dose do jogo o render esconde props que continuam colidindo;
  serve para o A/B de custo no bench). Os filtros de colisão, bala, visão, navegação e luz (`mapc/compile.ts`,
  `game/scene/world.ts`) trocam `dose ≤ 1` por `isPlayableProp`. `createRenderDebug().propDose`: `'proposal'` →
  `PLAYABLE_PROP_DOSE_VIEW`. Render: o teto de grupos de props corta por `propSurfaceDistance` (`max(0, dist − raio)`).
- [#53] `format/model/bobo.ts`: pernas 4×7×4 → 4×8×4, tronco 8×9×5 → 8×10×5, braços 3×8×3 → 3×9×3 (pivôs 0,4375 / 1,0
  → 0,5 / 1,125); UVs por quadrante de 32×32 (cabeça (0,0)/(0,16), tronco (32,0)/(32,15), braços (32|44,32)/(32|44,44),
  pernas (0|16,32)/(0|16,44)). Sai `SKIN_RESERVED_ROWS`. Entram `SKIN_SCALE` (2), `SKIN_TEXELS_PER_METER` (32),
  `SKIN_GPU_LAYERS` (4), `SKIN_QUADRANT_SIZE`, `SKIN_PART_QUADRANT`, `skinQuadrantOrigin`, `skinGpuRect(part, outer)` →
  `{layer, u, v}`, `BOBO_BOX_NAMES`; e o agachar: `BoboCrouchPose`, `BOBO_CROUCH_POSE`, `PartBounds`,
  `crouchedPartBounds(pose?, inflatePx?)` (frente em −Z como no modelo; a sim troca o sinal). `SKIN_PIXELS_PER_METER`
  continua 16 (px de pintura). `sim/config/metrics.ts`: bodyHeight 1,5 → 1,625, eyeHeight 1,3 → 1,425, aabbHeight
  1,5 → 1,625. `format/map`: `PRINT_CAMERAS` + `print:altura`; `REQUIRED_MANNEQUINS` + `altura:em-pe` (pose `stand`) e
  `altura:agachado` (pose `crouch`). Sim: a tabela CROUCHED são as caixas internas POSADAS, como caixas orientadas, e a
  fase larga tem raio e topo por pose. Render: o rig usa a mesma pose (`rootZ` depois do yaw, sem o −0,05 extra do
  tronco); `BOBO_HEIGHT_M` e `BOBO_CENTER_Y_M` saem das caixas (luz e "poof" do desmonte).
- [#51] `format/layers.ts`: `SKIN_LAYER_RESERVE` 32 → 64 (16 skins × 4 camadas). `format-id.ts`: `skinparts` 1 → 2
  (ladrilhos 32×32 só dos quadrantes usados; canal de tinta no alfa; o `@1` é recusado com "rode npm run assets").
  `format/model`: entram `expandSkin(skin, out, level1?)`, `createSkinExpander`, `SKIN_EXPAND_RECTS`,
  `SKIN_EXPAND_BYTES`, `SKIN_EXPAND_LEVEL1_BYTES` e `packSkinParts`; sai o `density.ts` (`DENSITY_SKIN_*`,
  `buildDensitySkin`), depois de um teste de regressão contra ele (10 de 10 skins do M1, byte a byte).
- [#51, #50] `render/types.ts`: `writeModelLayer(layer, rgba 16 KB)` → `writeModelLayer(firstLayer, rgba k × 16 KB,
  level1?: k × 4 KB)` (subida em laço com profundidade 1; níveis 2..6 do nível 1 com cobertura de alfa; a cadeia
  inteira na cópia da CPU). Saem `RenderDebug.outline`, `outlinePx`, `skinDensityTest` e `densitySkinLayer`.
  `ActorBuffer.skin` = PRIMEIRA das 4 camadas da skin. Internos do render: `ATLAS_MAX_MIP_LEVELS` número →
  `{ blocos16: 2, modelos64: 3 }`; `SharedTextures.assets.*.data.levels` com a cadeia completa; `skin-cache`:
  `slots`, `compose(recipe, out, level1)`, `write(firstLayer, rgba, level1)`, `acquire` → primeira camada,
  `release(firstLayer)`, `SKIN_BYTES` (64 KB) e `SKIN_LEVEL1_BYTES` (16 KB; `SKIN_LAYER_BYTES` fica 16 KB, uma camada),
  reexportados em `@boboforces/render/data`; `skinLayerTag(k)` (`aVert.x = −1 − k`); saem `buildHullGeometry`,
  `VERTEX_FLAG.hull` (o bit 4 ficou livre), o `inward` de `TexturedBox`/`quad`, `ENEMY_OUTLINE_COLOR` e os uniforms
  `uViewTeam`, `uViewportPx`, `uOutlinePx`, `uTeamColors`, `uEnemyColor`, `uDensityLayer`, `uDensityMap`.
- [#50, #51, #54] `game/bench/types.ts`: saem `setOutline` e `setSkinDensityTest`; `showFontCompare(on, combo?)` →
  `showFontSpecimen(on)`; o doc de `setPropDose` diz que a chave é só visual. `game/assets-m1.ts`: saem
  `GAME_ASSETS_M1.densitySkin` e `GAME_ASSETS_LOCAL`. `runtime-assets.json`: sai `skins/densidade32.png`; `local: {}`.
- [#54] `ui`: `drawFontSpecimen(out, fonts: UiFonts | null, w, h)` no lugar de `drawFontCompare` (sai `font-compare.ts`
  com `FONT_CANDIDATES`, `FONT_COMBOS`, `createFontCandidatesAtlas` e o formato `font-candidates@1`); `FontFile`
  ganha `license?` e `source?`, `MsdfFont` ganha `version`, `license` e `source`; chaves `fontSpecimen.*` no lugar de
  `fontCompare.*` e `test.item.benchPlanB`; `TITLE_TESTS`: coluna de 330 px até 4 itens, grade de 2 colunas acima;
  `fitTextPx` (nome do mapa no loading). Saem as chaves longas `test.bench.{dock,solo,zombies,bots48,planB,gpu}`
  (integração, pedido da switch-audio: ninguém lia). Web: `?titulo=switch` (prévia do título do Switch na casca, sem
  DOM no pacote), `scripts/prints.ts --saida`, roteiro 43 → 26 PNGs, o `licencas.txt` lê
  `assets-src/fonts/generated/ui-fonts.licencas.txt`, sub-orçamento "Fontes ≤ 120 KB" no `size-check`. Switch:
  `licencas.txt` no romfs (`apps/switch/scripts/licenses.ts`), rótulos curtos `test.item.*`.
- [integração, passo 4] `game/scene/match.ts`: `buildSceneSkins` = `composeSkin` num rascunho de 16 KB → `expandSkin`
  nas 4 camadas + nível 1 → `writeModelLayer(primeira, rgba, nível1)`; `MANNEQUIN_KIND.height` para os manequins
  `altura:*`, desenhados só com a câmera `print:altura` (como os de leitura e o de densidade); a luz de atores e
  manequins é amostrada em `METRICS.bodyHeight / 2` (antes `y + 0,75`). `NullRenderer.writeModelLayer(firstLayer,
  rgba, level1?)`. `game.test.ts`: etapa skins (10 aparências em 40 camadas seguidas, 16 skins na reserva, 0
  estouro, as 4 camadas e o nível 1 preenchidos), folha das fontes liga e desliga, régua só com a câmera dela, e os
  textos do game com o atlas real (pausa em 6 alvos, texto do bench e rótulos de toque). Golden final `cf65a778`
  (na correção da revisão, `372dcaea`: a régua mudou de plano, fora da área).
- **Decisões menores (revisáveis):** `ViewDesc.team` e `ActorBuffer.team` ficam no contrato, embora nenhum shader os
  leia mais (o layout da instância fica estável e a cor de time pode voltar por uniform num modo daltônico). A hitbox
  agachada é a caixa ORIENTADA pela pose, não a envolvente (a envolvente acertava ar em 7,9% e trocava a categoria
  em 22,9% dos tiros; custa 0,120 contra 0,108 µs). O teto de 120 KB das fontes é lido como bytes baixados (PNG + JSON
  em gzip, o JSON no nível 4: limite de cima do que o GitHub Pages serve). As fontes que saíram (Barlow, Chakra Petch) ficaram guardadas em `local/fontes-saidas/` em vez de
  apagadas de vez (a Barlow também segue no commit do M0).

- **Correção da revisão (03/11/2026), contratos antes → depois:** `format/map`: `PRINT_CAMERAS` + `print:setores-norte`,
  `print:setores-sul` e `print:setores-4-5` (print 9, números de setor no chão; o Construto tem as três). Fora de
  contrato: o rig do render põe quem não é entidade da sim (`entity` 0: manequins e zumbi de vitrine) direto na pose,
  sem a transição de agachar (com a cena congelada o `dt` é 0 e a chave é o índice no buffer); a régua foi para o
  plano z = 78,5 com a face de fora da cabeça no plano, fundo liso e cobertura de parede de teste (régua no plano);
  `bfAtlasCorner` sem `mod` e com +0,5 na divisão (erro de linha visto na Intel UHD com 7 e 13 colunas); marcadores
  de setor 6 e 9 com sublinhado; size-check e fontbake medem o JSON das fontes no gzip nível 4 (limite de cima do
  GitHub Pages) e o kerning começa em 0,25 px; guarda do RFN com aspas simples e falha fechada
  (`FontSpec.reservedNames`); `licencas.txt` do Switch com o runtime do nx.js e a Geist Mono.

**Port do boneco do FutBobo (decisões #55 e #56; 04–07/11/2026)** — plano e relatórios em `local/futbobo-port/` (privado);
contratos pela integração no passo 2 (aditivos), congelados depois. Antes → depois:

- [format] `model/figure.ts`: `FIGURE_PX_M` = 7/128 (1 px = 5,47 cm; 32 px = 1,75 m; cabeça de 8 px = 0,4375 m, 4 cabeças),
  `FIGURE_BONE` (12 ossos, osso = parte de acerto = caixa primária; `FigurePart` 0..11), `FIGURE_POSE` (34 chaves: as 31
  do FutBobo + `neckSink`, `torsoSink`, `neckSlide`), poses de repouso, P4f (agachado), deslize e zumbi,
  `figurePosture(stance, grip, mode, zombie)` (22 posturas; zumbi = 21), `FIGURE_AIM` (a cabeça presa ao olho; agachado e
  deslizando a cabeça só levanta: `headPitchMinCrouch` 0), `FIGURE_MAX_TOP_M` 1,81, `FIGURE_CROUCH_TOP_M` 0,97,
  `figureRoot` e `figureFk` (FK afim 3×4 em forma fechada, a ÚNICA cinemática: serve à sim, ao render, ao desmonte e
  aos testes; não lê nem escreve a 4ª linha das 4×4). Substitui `bobo.ts` (ficam só `boxCrossRects`, `SKIN_FACE_AXES`,
  `FACE_EXPRESSION(S)`, `ZOMBIE_KINDS`, `ZOMBIE_SCALE`).
- [format] `figure-layout.ts` (`FIGURE_LAYOUT`, `FIGURE_SWATCH`: paleta de 16 amostras, `FIGURE_SKIN_LAYERS` = 2,
  `FIGURE_SKIN_BYTES` 32 KB + nível 1 de 8 KB), `figure-look.ts` e `figure-presets.ts` (`FigureLook`,
  `normalizeFigureLook` só com clamp, `figureOutfitFor` com o colete de time, o ícone e a trava de cor (#58; era
  `figureKitFor`), `figureSkinKey` (`fig2`, com o índice do time), 12 presets, `FIGURE_BOT_ROTATION`), `figure-paint*.ts`
  (`paintFigureSkin` puro, farda em pixel art 16×24 em `figure-paint-outfit.ts`, as 8 expressões;
  `disposeFigurePaint` solta os rascunhos do módulo, regra 21), `figure-hair.ts` e `figure-template.ts` (`figureHairBoxes`:
  34 cortes, 0 a 28 caixas; `createFigureTemplateSet`, no máximo 255 gabaritos, `FIGURE_MAX_BOXES` = 44), `figure-ik.ts` e
  `figure-grips.ts` (IK do braço e empunhaduras, só na montagem da tabela).
- [format] `figure-table.ts`: `FigureGameTable` = `poses`, `boxes` (12 hitboxes por postura × 5 pitches, frame da sim),
  `broad`, **`slack`** (folga entre amostras: `figureHitBoxes` soma `slack·4f(1 − f)` às meias medidas; fecha o arco da
  cabeça), `grip`, `reload` e **`bulge`** (opcional: a "barriga" do intervalo, centro e eixos andam no arco e não na
  corda); `slack` e `bulge` vão além do desenho original. API: `createFigureGameTable()` (pura, ~166 KB, montada UMA vez
  no loading), `figureGamePose`, `figureHitBoxes`, `figureAimPoint`, `figureBodyPartAtHeight`, `figureGripMatrix`.
- [format] `platform-profiles.ts` (validador, regra 19): `figureNearM`, `figureHalfRate`, `figureBotLooks`. `content-ids`:
  8 `skin:*` descritivos (só acréscimo; `skinparts` foi para `RETIRED_FORMAT_KINDS`, o nome não volta). `map/types.ts`:
  `MapMannequin.pose` + `'slide'`, `MANNEQUIN_KIND.line`, marcadores opcionais `linha:1..8`, `close:1|5` e
  `altura:deslizando`, câmeras `print:linha-*`, `print:close-1m` e `print:altura-45`. `.bfmap` continua
  `boboforces/map@1`, versão 1; a pose `slide` é aditiva (o decodificador de antes a recusa).
- [sim] `METRICS`: `bodyHeight` 1,75, `eyeHeight` 1,55, `aabbHeight` 1,75, `headSize` 0,4375 (agachado e coberturas
  ficam). `SimConfig.figureTable?` (ausente = o `createSim` monta na criação), `WeaponDef.grip`, `figurePostureOf(flags,
  grip, kind)` e `weaponGrip` (uma função só, o `game` usa a mesma para `ActorBuffer.posture`), `rayVsBobo`,
  `aimPointLocal`, `bodyPartAtHeight`, `HITBOX_COUNT` = 12, `ARM_HIT_CUT_M` = 0,75. `HitEvent.bodyPart` e
  `KillEvent.bodyPart` = `FigurePart` 0..11 (u8). Saem `aimPointHeight`, `HITBOXES` e `crouchedPitch`; a IA usa
  `figureAimPoint` (`BotDirectorStats.visibleAims` é novo, com teto de 2 miras visíveis por tick).
- [render, público] `ActorBuffer` + `figure` (gabarito; 255 = não desenha), `posture`, `expression` (0..7) e `velocity`
  (3 por ator, m/s); saem `face`, `faceLayer`, `walkPhase` e `walkAmount`; `skin` = a 1ª das 2 camadas.
  `Renderer.setFigures(templates, table)` (no loading, depois das skins; a tabela é o MESMO objeto da sim) e
  `setFigureLod(nearM, halfRate)`. `ViewStats.actorDraws`, `RenderStats.figureL0..L2`. `FxDeath.figure` (obrigatório;
  índice 12 da fila) e sem `face`/`faceLayer`.
- [render, interno] `shared/passes.ts`: `FrameViews` (`count`, `eye`, `planes`, `owner`; até `FRAME_VIEWS_MAX` = 4),
  `FrameContext.views` (o `renderer-core` monta câmera e frustum de todas as vistas ANTES de `actors.update`),
  `ActorPass.setFigures`/`setFigureLod`/`lastViewActorDraws`/`figureLod`, `FxPass.setFigures`. `actors/anim/types.ts`:
  `FigureRig` (`setTable`, `setLod`, `begin`, `pose(actors, i, out, o, force)`, `expression`, `hairCeilingY`,
  `weapon`, `end`, `stats`; `createFigureRig(capacity)`; estado por entidade = `EntityTable(256, 48)`).
  `actors/figure-row4.ts`: `writeFigureRow4` e `figureRow4Expression` (a 4ª linha da matriz leva céu, sol, emissivo e
  `2e + flash`). `NO_FIGURE` = 255.
- [render, programa 4] Nenhum programa, atributo ou uniform novo (7 programas; 12/16 atributos). O VS ganhou o ramo da
  instância de caixa: 1 `InstancedMesh` "bobos" (capacidade 72 × 44) com `boundingSphere` fixa; 1 draw por vista para
  todos os bonecos, zumbis e manequins. Saem as 7 `InstancedMesh` do bobo A, a folha de rostos e o `iPart` do desmonte.
  Detalhes e números em `tecnico.md` §6.6 e §16.3 e no `PERF.md`.
- [tools] `tools/skingen` virou a prévia do pintor (`npm run skingen:figuras`, grava em `local/skins/`, 14 folhas); o gerador
  antigo saiu. `npm run assets` = texgen → modelgen → mapc. `tools/guard`: a regra 11 cobra alocação nas regiões
  `// quente:` … `// fim-quente` e exige essas regiões em `figureFk`, `figureHitBoxes`, `figureGamePose`,
  `paintFigureSkin`, `rayVsBobo`, `anim/rig.ts` e `figure-instances.ts` (`tools/guard/src/rules.ts`).
- **Pedidos de contrato:** **fecham** "Hitbox × mira", "Rosto 16×16" e "lona de 1,5 m" (marcados acima). **Seguem abertos:**
  (1) emote no `ActorBuffer` (as 42 comemorações, os 7 tiques e o motor de camadas do FutBobo; M2: no M1 todo bobo vivo
  está armado e os manequins ficam parados); (2) escala do zumbi na hitbox (M3).

**M1 (abertos)** — as frentes anotam aqui, no mesmo formato, com o nome da frente entre colchetes.

- [sim-ia] `Sim.relocate(controller)` para o teleporte anti-frustração (M2).
- [render-atores] Acessórios 3D no `ActorBuffer` (M2).
- [mapa-nav] Seção `NAV ` e pré-malha no `.bfmap`, se o Teste Zero passar de 4 s de loading. No Eden (03/11, bench
  depois do título): 5,0–5,2 s, com luz 0,74 + malha 0,71 + nav 0,73 s = 2,2 s que a pré-malha (com a luz embutida
  nos vértices e a grade de luz de 2 m) e a navegação pré-calculada tirariam. Sobram assets 1,2 (decodificação 0,65),
  texturas 0,3, skins 0,2 e shaders 0,8 s. A malha pré-calculada tem ~2,5 MB crus (166 mil vértices de 12 bytes +
  índices): no Switch vale ler sem deflate; na web o mesher com JIT leva ~0,1 s.
- [render-mundo, web-bench] Bissecção dos picos no console: se ela apontar a UI, juntar a HUD de todas as vistas num
  upload por frame (hoje são 1 + N `bufferSubData` no mesmo buffer); um preset `diag` no NRO (rodadas curtas com cada
  chave desligada) se o Erick preferir o menu ao `bench.json`. No Eden, 18 das 20 linhas de pico de 03/11 tinham
  `cpu_ms` ≤ 53 e o heap SUBINDO desde a amostra de 1 s, ou seja, espera fora do JS (GL do emulador), não coleta.
- [sim-ia, render-atores; #53] **FECHADO no port do boneco (07/11/2026): Hitbox × mira.** A hitbox sai da mesma pose
  da tabela de jogo (12 caixas por postura × pitch, a cabeça presa ao olho), então o que se vê é o que se acerta, com
  as exceções medidas em "Port do boneco" (acima). Texto antigo: **Hitbox × mira em pé:** em pé, a hitbox dos braços é a pose parada e sem arma (ao lado
  do tronco); com a arma apontada o braço visual sai dela (a pose de mira não entra na sim; o mesmo vale para os braços
  agachados, que a hitbox põe ao longo do tronco). Junto: o `handReach` (7,5/16) e o `armLength` do viewmodel (0,5)
  continuam fixos; a arma em 3ª pessoa fica 1,5 px acima da ponta do braço e, no viewmodel, a ponta passa 1 px do
  soquete. Rever no M2 com print em 3ª e 1ª pessoa.
- [arte, M3; #53] **Chonker acima da porta:** o zumbi de escala 1,3x sobre o bobo de 1,625 m fica com 2,11 m visuais
  (antes 1,95), acima da porta de 2,0 m. Rever a escala (1,2x dá 1,95 m) ou a porta dos mapas de Zombies; a AABB da
  sim não escala. **[port] Segue ABERTO (M3), junto com a escala do zumbi na hitbox:** o boneco novo tem 1,75 m, a escala
  uniforme já sai na raiz do render e da tabela (conta: 1,3x dá 2,28 m), mas a hitbox do Chonker/Mega ainda não escala.
- [Erick, M2; #51] **FECHADO no port do boneco: Rosto 16×16** (o rosto é a cruz 16×16 da cabeça, com as 8 expressões
  pintadas na camada 0 da skin; a folha 8×8 e as camadas `faces`/`faces_zombie` saíram). Texto antigo: o rosto continua na folha 8×8 (16 px/m, olhos e boca com o pixel 2× o da skin
  nova), como no print 2 aprovado. A alternativa é redesenhar a folha a 16×16 (4 camadas por folha, +6 no total,
  camada e célula em float no vertex shader). Pergunta para o M2.
- [sim-ia] [port] Sem objeto: `crouchedPartPitch` (opcional). `crouchedPitch`, `BOBO_CROUCH_POSE` e as caixas do bobo A
  saíram, e o agachado é uma postura da tabela de jogo.
- [sim-ia, mapa-nav] Sortear o passeio dos bots numa lista de nós JOGÁVEIS montada no loading: decoração fora da área
  (como a régua) deixaria de mexer no golden. Muda o golden; fica para a próxima mudança que já mexa nele.
- [mapa-nav, Erick] **FECHADO no port do boneco: lona de 1,5 m.** As 5 aberturas do Construto (3 seteiras da cabine, a
  janela da guarita e a do 1º andar do prédio 1) subiram de 1,5 para 2,0 m, e o aviso "visto sem ver" caiu de 25 para
  10 nós com a faixa nova (olho 1,55 até 1,81 m). Texto antigo: a lona de ~1,5 m do setor norte, em (49,5; 22,5), é um
  "muro de 1,5 m onde se luta" (6 nós do aviso "visto sem ver"). Mexer muda a jogabilidade e o golden.
- [web-bench, mapa-nav] [port] Feito: a vista a 45° da régua é a câmera opcional `print:altura-45`
  (`format/src/map/types.ts`, prefixo `print:altura-` reservado; x 45,669, y 2,0, z 76,25, pitch 0, FOV 74°, yaw 3π/4).
- [passo 5] [port] Sem objeto (o bobo A e as cópias dos prints saíram). Antes: as cópias descartáveis dos prints de altura precisam trocar a pose agachada junto com as caixas: B
  (1,75 m) pescoço de 4 px, `rootZ` 0,226, `legPivotY` 0,255; "antes" (1,5 m) pescoço de 2 px, `rootZ` 0,195,
  `legPivotY` 0,228 (contas do protótipo, sem passar pelos testes).
- [web-bench, ui] No `local/m1/smoke/f2.png`, o painel F2 cobre a plaquinha ABATES/MORTES do HUD (alto à esquerda).
  É ferramenta de depuração; mover o painel ou aceitar.
- [Erick; #53] [port] **Sem objeto: braços do agachado** (a P4f do boneco novo põe os braços em `ARM_REST`, #55; armado, o
  rig aponta os braços para a mira). Texto antigo: com `BOBO_CROUCH_POSE.armX` = 0 o braço corre ao longo do tronco inclinado e
  cai para trás (a pose se lê como "sentado escorregando"). Print de comparação com `armX` = −`torsoX` (+0,6435 rad,
  braços na vertical, mão a 0,04 m do chão, ao lado das pernas) em `local/m1/prints/0.0.1-altura-bracos/`. Só muda o
  manequim sem arma e a hitbox dos braços agachados (armado, o rig aponta os braços para a mira); o "sentado" vem também
  das pernas retas a 1,35 rad, que não mudam. Se aprovar: mudar só o `armX` no format e rodar `npm run balance` (os
  bots Suado e Tryhard agacham no `strafeDodge`); o golden não muda (os Normal não agacham).
- [Erick] **Sublinhado do 6 e do 9** nos marcadores de setor (print 9): proposta do corretor para o número não virar
  outro quando lido do lado oposto. Aprovar ou trocar por um traço de base em todos os 9 números.
- [web-bench] Depois do deploy do M1: `curl -sI -H 'Accept-Encoding: gzip, br' …/assets/fonts/ui-fonts.json` e anotar
  no PERF o `Content-Length` servido e o total do atlas contra 120.000 B.
- [switch-audio, M2] `tools/credits`: os avisos das bibliotecas que o runtime do nx.js embute (pacotes npm do runtime
  JS e nativas como mbedtls, zlib, libpng, freetype, harfbuzz, libjpeg) não vêm no pacote npm dele; o cabeçalho do
  `licencas.txt` do Switch diz que faltam.
- [Erick] O splash do `apps/web/index.html` (desde o M0) usa `system-ui` como fonte do texto, o que esbarra na regra
  "fontes só OFL, nunca de sistema". O jogo não leva fonte de sistema; é o texto HTML da casca antes do WebGL.

## 9. M1: contratos e frentes (etapa de contratos, 03/11/2026)

O M1 (docs/PLANO_M1.md) roda em 10 frentes paralelas e depois uma integração. Esta seção é o contrato entre elas. Os
arquivos marcados CONTRATO só mudam por "Pedidos de contrato" (§8); stubs lançam `Error('M1: frente <nome> (…)')`
(procure por `M1: frente`). Membros do M0 que o M1 substitui ficam com a marca "M0" e saem na integração.

### 9.1 Grafo (o que mudou)

```
shared
├── format ── world ── nav ──┐
├── input ───────────────────┴── sim ── ai ──────────────┐
│   ├── platform-api (só tipos; + audio.ts)              │
│   └── ui                                               ├── game ── apps/web, apps/switch
├── audio  (+ platform-api)                              │
└── render (+ format, platform-api, world, ui, three) ───┘  (o game importa só @boboforces/render/data)

tools: texgen, skingen, modelgen (format) · mapc (format, world, nav, sim) · audioconv (lamejs; Edge via playwright-core)
  [port] o skingen virou só a prévia do pintor (`skingen:figuras`) e saiu do `npm run assets`
```

- `render` passou a importar `format` (tipos de `model@1`, manifesto de camadas, `TimeOfDay`, `PropDoseView`).
- `world` usa o `MapGrid` do `format` (conversão `gridFromMapGrid`/`mapGridFromGrid`); o `format` continua sem
  importar o `world`.
- Ordem das ferramentas: `npm run assets` = texgen → skingen → modelgen → mapc (o mapc lê blocos e modelos; [port] hoje
  texgen → modelgen → mapc, sem o skingen). O
  `audioconv` roda à parte (precisa do Edge e dos OGG baixados).

### 9.2 Contratos novos

| Contrato | Arquivo | Assinatura principal | Implementa |
|---|---|---|---|
| Célula u16 | `world/src/cell.ts` | bits 0–9 blockId, 10–11 giro Y, 12 inversão, 13–15 reservados (0); `cellOrientation` = giro \| inv << 2 | pronto |
| Formas | `world/src/shapes.ts` | `SHAPE_ID` (12), `shapeCollisionBoxes`, `shapeVisualBoxes`, `shapeFloorHeight`, `shapeCoveredFaces`, `orientFace`, `shapeFaceSource` | pronto (dados e conta) |
| Blocos | `world/src/blocks.ts`, `block-source.ts` | `BlockDef` (+`emissive` 0–15, `variants`), `BLOCK_FLAG` (+`randomUv`, `climbable`), registro com `shapes`/`emissive`; `parseBlockDefs` (`blocks@1`, faces por NOME), `resolveBlockDefs`, `createMapBlockRegistry` | pronto |
| Luz | `world/src/light.ts` | `LightField`, `createLightJob` (fatiado), `computeLight`, `LightGrid` 2 m, `buildLightGrid`, `sampleLightGrid(grid, x, y, z, out, offset)` | mundo |
| Colisores de props | `world/src/colliders.ts` | `createStaticColliders(input)`, `StaticColliders.query(...)`; `raycastGrid`/`sweepAabb` ganham `colliders?` no fim; `RayHit.face`/`.prop` | mundo |
| Mesher por região | `world/src/mesh/region.ts`, `vertex.ts` | `buildRegionMesh(grid, registry, light, rx, ry, rz, opts?)` → `RegionMesh` (3 × `RegionMeshArrays`), `packRegionVertex`/`unpackRegionVertex`, `NORMAL_TABLE` (26) + `TANGENT_TABLE`/`BITANGENT_TABLE` | mundo |
| Camadas dos arrays | `format/src/layers.ts` | `layers@1`: `LayerManifest`, `parseLayerManifest`, `mipChainOffsets`, `TEXTURE_ARRAYS`, `SKIN_LAYER_RESERVE` | pronto |
| `map@1` | `format/src/map/` | `MapDocument` (meta, blocks, grid, props, markers, light), `encodeMap`, `decodeMap`, `validateMap`, `PRINT_CAMERAS`, `BENCH_ROUTES`, `REQUIRED_MANNEQUINS`, `PROP_DOSE`; desde a #52 `PLAYABLE_PROP_DOSE`, `isPlayableProp`, `PLAYABLE_PROP_DOSE_VIEW` | mapa-nav |
| `model@1`, bobo, skins | `format/src/model/` | [port: o bobo A e a `skinparts@2` saíram; os contratos de hoje são os `figure*.ts`, §8 "Port do boneco"] `ModelDocument`/`ModelPack`, `encodeModelPack`, `decodeModelPack`, `validateModel`; `BOBO_PART`, `BOBO_BOXES`, `boxCrossRects`, `SKIN_FACE_AXES`, `FACE_SHEET`; `SkinRecipe`, `BoboLook`, `composeSkin`; desde as escolhas dos prints `skinGpuRect`, `SKIN_GPU_LAYERS`, `BOBO_CROUCH_POSE`, `crouchedPartBounds`, `expandSkin`, `skinparts@2` (§8) | skins-modelos |
| IDs de conteúdo | `format/src/content-ids.ts` | tipo novo `model`; 41 `block:*` do M1 (+3 do M0), 14 `model:*`, 4 `skin:*` (travados em `LOCKED_IDS` no teste; só acréscimos, regra 20) | pronto |
| Navegação | `nav/src/index.ts` | `buildNavGrid(world, metrics)`, `createNavPath(nav)`, `findPath(nav, from, to, out, budget)` → `PathStatus`, `isReachable` | mapa-nav |
| Sim | `sim/src/{events,sim,view,entity,constants}.ts` | `HitEvent.bodyPart`/`dir*`, `KillEvent.dir*`/`force`/`bodyPart`, `ImpactEvent.face`/`prop`, `MeleeEvent`; `ENTITY_KIND.zombie`; `SimConfig.zombies`; `SimMap.colliders`/`nav`/`killPlaneY`/`playArea`; `SimView.colliders`/`nav`; `ZOMBIE_CONTROLLER_BASE` = 68; `BOBO_NAV_METRICS` | sim-ia |
| IA | `ai/src/director.ts` | `BotDirectorConfig.zombies` | sim-ia |
| Render (público) | `render/src/types.ts`, `environment.ts`, `fx-queue.ts`, `texture-assets.ts` | `Renderer` + `setTextures`, `writeModelLayer`, `setModels`, `setMap`, `setEnvironment`, `submitFx`, `setDebug`, `warmup`, `memory`, `info`; `RendererOptions.textureMode`/`vertexAttributes`/`maxDebris`; `ActorBuffer` M1; `ViewDesc.team`/`viewmodel`/`hud`; `RenderStats.views`/`gpuMs`; `assembleTextureArray` (pronto); `FxQueue` + `push*` (pronto) | render-mundo |
| Render (interno) | `render/src/shared/passes.ts` (CONGELADO) | `PassContext`, `SharedUniforms`, `SharedTextures`, `FrameContext`, `ViewContext`, `ActorPass`, `FxPass` | — |
| GLSL comum | `render/src/shared/glsl-common.ts` (CONGELADO) | uniforms comuns, tabelas de normal, `bfUnpackBlockVertex`, luz, fog, LUT, cinza, vento, `bfSampleRepeat`/`bfSampleClamp` (array ou `ATLAS`) | pronto |
| Plataforma | `platform-api/src/{index,audio}.ts` | `AudioContextLike` (+ BufferSource, Gain, StereoPanner, `createBuffer`, `decodeAudioData`); `ControllerInfo` + `RawInputSource.describeControllers?`; `Diagnostics.memoryUsage?`/`recentLog?` | cascas |
| UI | `ui/src/screens/{hud,debug-panel,test-screen,font-specimen}.ts`, `title.ts` | `HudModel` + `drawHud`, `DebugPanelModel` + `drawDebugPanel`, `TestScreenModel` + `drawTestScreen`, `drawFontSpecimen` (era `drawFontCompare` até a #54), `TitleState.extraItems` (grade de 2 colunas acima de 4 itens) | ui-fontes |
| Game (tipos) | `game/src/bench/`, `assets-m1.ts`, `game.ts` | `BenchConfig`, `parseBenchParams` (pronto), `formatBenchReport` (pronto), `formatT0Line` (pronto), `GameDebugApi`, `TestItem`/`TestRunner`; `GameDeps.bench?`/`testItems?`; `GameHooks.onBenchReport?`; `GameHandle.debug` (`null` até a integração); `GAME_ASSETS_M1`, `TEXTURE_ARRAY_BASES` | integração |

### 9.3 Quem é dono do quê (frentes do M1)

| Frente | Pastas |
|---|---|
| 1. mundo | `packages/world/**` |
| 2. texturas | `tools/texgen/**`, `assets-src/textures/**`, `assets-src/blocks/**` (definições dos blocos, IDs estáveis) |
| 3. skins-modelos | `tools/skingen/**`, `tools/modelgen/**`, `assets-src/skins/**` ([port] a pasta saiu), `assets-src/models/**`, `packages/format/src/model/**` |
| 4. mapa-nav | `tools/mapc/**`, `assets-src/maps/**`, `packages/nav/**`, `packages/format/src/map/**` |
| 5. sim-ia | `packages/sim/**`, `packages/ai/**`, `tools/balance/**` |
| 6. render-mundo | `packages/render/**` EXCETO `src/actors/**`, `src/fx/**`, `src/ui/**` e `src/shared/**` (dona do `renderer.ts` e do laço por vista) |
| 7. render-atores | `packages/render/src/actors/**`, `packages/render/src/fx/**` |
| 8. ui-fontes | `packages/ui/**`, `packages/render/src/ui/**`, `tools/fontbake/**`, `assets-src/fonts/**`, `.interface-design/**` |
| 9. switch-audio | `apps/switch/**`, `packages/audio/**`, `apps/web/src/platform/audio.ts`, `assets-src/audio/**`, `tools/portcheck/**`, `tools/audioconv/**`, `docs/TESTE_ZERO.md` |
| 10. web-bench | `apps/web/**` (EXCETO `src/input/**` e `src/platform/audio.ts`), `scripts/prints.ts`, `scripts/bench.ts`, `scripts/smoke-web.ts`, `tools/size-check/**`, `tools/guard/**` |
| Integração | `packages/game/**`, `packages/platform-api/**` (implementação), `packages/render/src/shared/**`, `packages/format/src/*.ts` (raiz do format), `assets-src/runtime-assets.json`, configs da raiz, `docs/` (gerais), CHANGELOG |

Ninguém edita `packages/render/src/shared/**` nem os arquivos da raiz do `format` durante as frentes (pedido de
contrato). `apps/web/src/input/**` não muda no M1.

### 9.4 Escolhas que as frentes precisam saber

- **Orientação das formas:** forma canônica com o "alto" em -Z (para onde o yaw 0 olha); giro = quartos de volta
  anti-horários vistos de cima ((x, z) → (z, 16 − x) em subcélulas: -Z vira -X); a inversão espelha em Y ANTES do
  giro. Rampas invertidas colidem como cubo cheio no M1. Faces inclinadas usam a textura de `py` (`ny` invertidas); a
  cruz usa `px`. Tabela completa no topo de `shapes.ts`.
- **Vértice compacto de 12 bytes, UM buffer** (`Uint16Array`, 6 palavras): x, y, z (u16, 1/16 de célula a partir da
  região) · byte 6 normal (5 bits) + AO (2) + variação (1) · byte 7 camada base · byte 8 céu + sol · byte 9 emissivo +
  flags (`REGION_VERTEX_FLAG`) · byte 10 variantes − 1 + quadros − 1 · byte 11 reservado. No GL: `aPos` palavras 0–2 e
  `aData` palavras 3–5, stride 12; inteiro (`uvec3`) ou float (`VERTEX_FLOAT`). Camada final no shader =
  `base + variante · quadros + quadro` (4 qps); a tira guarda as variantes em sequência e os quadros dentro de cada uma.
- **Texture arrays:** cada ferramenta grava a SUA tira (`<base>.png` e `<base>.json` com `layers@1`; até o M11
  também o `<base>.mips.png`, que desde o M12 sai no carregamento, §23.9); o runtime concatena na ordem de `arrays` do `runtime-assets.json` (`blocos16`: texgen; `modelos64`:
  texgen `modelos64-materiais` → skingen `modelos64-rostos` → modelgen `modelos64-modelos`) e reserva camadas no fim
  do `modelos64` para as skins compostas: 32 até a #51, 64 depois (16 skins × 4 camadas; o array fica com 90 de 128). Toda tira de um array declara a cadeia completa de mips (5 e 7 níveis);
  camadas por NOME, sempre. Folhas de rosto: camadas `faces` e `faces_zombie` (skingen). **[port]** A tira
  `modelos64-rostos` saiu (os nomes `faces`/`faces_zombie` nunca são reusados): o array fica com 88 de 128 camadas (9 + 15
  + reserva de 64), e a reserva de 64 passa a caber 32 skins de 2 camadas.
- **Arquivos provisórios:** todos os caminhos novos do `runtime-assets.json` já existem como provisórios (JSON com
  `"placeholder": true`, PNG 1×1, binários com versão 0, MP3 de silêncio) para os builds seguirem; cada ferramenta
  sobrescreve os seus. O runtime recusa provisório com "rode npm run assets".
- **Dose de props (print 3):** `PROP_DOSE` 0 sempre, 1 proposta, 2 só no dobro. Desde a #52 o jogo usa TODAS
  (`isPlayableProp`) na colisão, bala, visão, navegação e luz; o `RenderDebug.propDose` (padrão `'double'`) só esconde
  no render, para o A/B de custo.
- **Prints e bench (nomes fixos do mapa):** câmeras `print:dia`, `print:densidade-1m`, `print:densidade-3m`,
  `print:doses`, `print:leitura-5m`/`15m`/`30m`/`50m`, `print:mip` e `print:altura` (#53); rotas `bench:volta`
  (obrigatória) e `bench:alto`; manequins `vitrine:1..6`, `leitura:a`/`leitura:b` (um par só; as 4 câmeras de leitura
  ficam na mesma reta, a 5, 15, 30 e 50 m dele), `densidade` (atualizado na verificação do M1) e `altura:em-pe` /
  `altura:agachado` (a régua, em `HEIGHT_RULER`: x 40–48,5, z 76–80, fora da área jogável).
- **Sim:** eventos novos já saem com valor definido (parte do corpo pela categoria, direção 0, `face` pela normal de
  eixo, `prop` -1) até a frente sim-ia passar os de verdade; golden do M0 inalterado. Zumbis nos controladores 68..131
  (depois dos bots, para os índices dos bots e o golden não mudarem).
- **Render:** fluxo do frame e orçamento de programas no topo de `shared/passes.ts` (mundo 4, atores 2, UI 1). Chaves
  de criação (`textureMode`, `vertexAttributes`) mudam programa; chaves de depuração (`RenderDebug`) são só uniforms e
  `visible`. `writeModelLayer` também escreve na cópia da CPU (desde a #51 a cadeia inteira; a cor do cubinho no acerto em bobo lê o
  nível 1 da camada `skin + k`; [port] agora pela caixa atingida: `HitEvent.bodyPart` dá o osso e o texel sai de
  `(camada, u0, v0, w, h, d)` da caixa). A fila de VFX diz
  só o que aconteceu e onde; a cor dos cubinhos o render resolve (texel do bloco, da skin, ou `debrisColor` do modelo).
- **ViewDesc:** campos novos obrigatórios; crie com `createViewDesc()` (a cena de teste do M0 ganhou os campos).
- **Bench na web:** `?bench&views=4&bots=12&view=50&duration=600` (nomes em `BENCH_PARAMS`; `atlas=1`, `float=1`,
  `gpu=1`, `hz=30`, `route=bench:volta`). Padrão = critério do Switch na dock. Relatório em linhas `chave=valor`
  (`formatBenchReport`); no Switch cada linha vai para o `runtime.log` com `[bench] `.
- **Linhas `[t0]`:** `[t0] item=N nome=<slug> status=ok|falha|info|pulado chave=valor…` (`formatT0Line`, slugs em
  `T0_ITEMS`). A casca grava os itens 1–9 (os de GL com `fonte=casca`) e 17–21; o game, só os itens 10–16, no fim
  de cada bench (sem amostra, `pulado`; verificação do M1).
- **Gancho dos prints:** `GameHandle.debug: GameDebugApi` (câmera nomeada, hora do dia, dose, cinza, filtro de mip,
  HUD, viewmodel, congelar, folha das fontes em uso, `readyForPrint`, `whenReady`; o contorno e a skin de densidade
  saíram nas escolhas dos prints); a web pendura em `window.__bfDebug.print`.
- **Itens de teste do Switch no título:** a casca passa `GameDeps.testItems` (Bench com `BenchConfig`; Controles,
  Teclado e Áudio com `start()` → `TestRunner`), o game desenha a `TestScreenModel` com a UI do jogo, sem DOM.
- **Platform-api:** os membros novos das cascas são opcionais (`describeControllers?`, `memoryUsage?`, `recentLog?`)
  para cada casca implementar na sua frente sem quebrar a outra; o `AudioSurface.context` continua `unknown` e o
  `audio` faz o cast para `AudioContextLike`.

## 10. M1: integração (03/11/2026)

A integração montou o Construto no `game` e ligou as peças das 10 frentes. Decisões (revisáveis) e o que ela mexeu
fora das próprias pastas, com o motivo:

- **A cena num subcaminho, carregada sob demanda.** `@boboforces/game` (menus, fluxo, bench, `scene-api.ts`) e
  `@boboforces/game/scene` (loading, partida, mundo, IA). A web passa `GameDeps.loadScene` com `import()` (regra 15:
  `import()` só em `apps/web`) e entrega junto o renderer completo; o menu desenha com o renderer só de UI
  (`@boboforces/render/menu`). Motivo: o menu tinha 364,9 KB de 350 KB (tecnico.md §16.4); agora tem 315,9 KB. O Switch
  empacota tudo (esbuild) e devolve o módulo direto. O `vite.config.ts` perdeu o grupo `core` (ele puxaria a cena para
  a carga inicial) e o `size-check` passou a contar o código preguiçoso na primeira partida.
- **Loading dentro dos frames** (`scene/load.ts`): fatias de até ~90 ms com a tela de loading (fatia curta pagava um frame de vsync a cada fatia); regiões com buffers
  próprios (sem `reuse`: o render guarda as malhas depois do `setMap`), uma por vez (o mesher não é reentrante);
  `setEnvironment` em todo frame com o relógio andando; `warmup` depois de texturas, modelos e mapa.
- **Mundo sem render num lugar só** (`scene/world.ts`): `buildMapWorld` → `buildMapNav` → `buildSimMap`, o mesmo
  caminho do `mapc` (colisores pelo `propCollidersToWorld`, as props do jogo: `isPlayableProp`, todas desde a #52;
  navegação só com `blocksNav`). O golden usa ele.
- **JOGAR** = Construto em TDM 6 × 6 (o jogador + 11 bots N0 dentro do teto do perfil, sem limite de tempo).
  **Cena-vitrine** (só no título da web) = FFA só com o jogador. **Bench** = TDM só de bots: os jogadores locais são
  bots (`views + bots` bobos), cada vista segue um, espalhadas pelos dois times; com `route`, a vista 0 segue a rota;
  `scene=vitrine` põe a vista 0 na câmera `print:dia`. O bench mede além do perfil (limites do motor e visão do PC).
- **Skins:** rodízio `recruit`/`mechanic`/`pilot` pelo controlador, colete do time (FFA sem colete), zumbi `common`;
  as aparências são compostas no loading (nunca por frame) pelo `createSkinLayerCache`. Desde a #51: compor + ampliar +
  nível 1, 4 camadas por skin; o M1 usa 10 das 16 skins da reserva. **[port]** Hoje: `FIGURE_BOT_ROTATION` (as
  `figureBotLooks` primeiras do perfil: 3 no Switch e no celular, 6 no PC) × {sem time, A, B} + zumbi, pintadas por
  `paintFigureSkin` (2 camadas, 32 vagas na reserva de 64); Switch 10 skins, PC 19 (31 com a fila dos prints). Estouro:
  o excedente veste o look padrão do PRÓPRIO time e o relatório traz um aviso (nunca troca de time).
- **Viewmodel:** escala 0,8 em 1–2 vistas e 0,6 em 3–4 [PROPOSTA]: com 1,0 a arma passava de 40% da tela. [port] Os
  braços são manga + antebraço + mão do boneco do FutBobo (`armLength` 10,9 px = 0,596 m, era 0,5 m).
- **Pausas de GC no relatório:** frame acima de 2× a média recente sem CPU do jogo que explique (média exponencial).
- **Sondas `[t0]` do jogo** (itens 10–16) saem no fim de cada bench, em todas as plataformas.
- **Fontes candidatas fora do build publicado:** seção `local` do `runtime-assets.json` (Vite e build do Switch levam
  se o arquivo existir) e `.gitignore` do atlas gerado. Saiu tudo com a #54: `local: {}`, sem regra no `.gitignore`.
- **Eden:** três construções de GLSL derrubavam o app no recompilador do emulador (multiplicação inteira no hash de
  célula, `return` antecipado nos programas 4 e 5, índice dinâmico em array de uniform). Saíram, e o `render.test.ts`
  confere (regra 6 do `PORTABILIDADE.md`). O hash de célula do shader e o do JS dos detritos (`fx/colors.ts`) são o
  mesmo hash de float (conta a conta em float32 no JS). **Medições do M1:** o `bfHash` (bits, para estrelas, nuvens,
  crateras e giro da UV) passou a montar os 24 bits com o byte ALTO de 3 `bfHashF` de sementes diferentes, e o
  `bfHash01` usa o `bfHashF` direto: o `uint(bfHashF · 2^24)` deixava os bits baixos quase sempre em zero (o fract de
  um produto na casa dos milhares só tem ~10 bits bons) e o céu do Entardecer e da Noite virava chiado nos prints. Sem
  multiplicação inteira (só `|` e `<<`), então segue valendo no Eden; teste em `render/src/shared/hash-bits.test.ts`.
- **Medição crua no bench:** `Scene.frame` recebe o intervalo cru do frame (`frameMs`, sem o limite de 0,1 s do
  `dt`); o bench grava `[bench] pico …` (desde a verificação: o pior frame acima de 1,5× o alvo em cada janela de
  duração/20, com `frame_ms` e a quebra por fase) e a cena deixa o
  rastro `[cena] frame N: …` dos 3 primeiros frames no log (no Switch, gravado na hora).

Arquivos de outras frentes que a integração mexeu (além dos contratos do §8):

- render-mundo: `renderer-core.ts` (sem o caminho do M0; `setActors` cria os passes; `skinDensityTest`),
  `texture-gpu-data.ts` (o tipo do filtro vem do contrato), `render.test.ts`, `data.test.ts`; arquivos novos
  `menu-renderer.ts` e `menu.ts`. render-atores: `actors/shader.ts`, `three-objects.ts`, `actor-pass.ts` (uniforms da
  skin de densidade), `fx/fx-pass.ts` (cor da prop pelo índice), `actors/index.ts`, `props-skin.test.ts`.
- world: `mesh/index.ts`, `mesh/vertex.ts` e `mesh/region.ts` (sem o mesher do M0). ai: `config.ts`, `context.ts`,
  `paths.ts`, `director.ts` (orçamento), `soldier.ts` (área jogável); o golden sintético (`golden.test.ts`) saiu. sim:
  `view.ts` e `sim.ts` (`playArea`). format/model: `density.ts` (novo) e `index.ts`. audio: `testing.ts`.
- ui: `strings.pt-BR.ts` (`title.vitrine`, `bench.webDone` e as chaves do Switch pedidas pela switch-audio),
  `screens-m1.test.ts`. skingen: `generate.ts` e `paths.ts` (skin de densidade; [port] o gerador saiu). texgen: `package.json`.
- web: `main.ts`, `scene.ts` (novo), `vite.config.ts`, `scripts/edge.ts`, `scripts/prints-plan*.ts`,
  `scripts/prints-fake.ts`, `platform/audio.ts` (comentário), `platform/m1-pieces.test.ts`; `scripts/prints.ts`.
  switch: `src/main.ts`, `scripts/bundle.ts`. size-check: `budgets.ts`, `measure.ts`, `measure.test.ts`. guard:
  `assets.ts`. `.github/workflows/ci.yml`, `package.json` da raiz (`assets:check`, `bench:sim`, `bench:nav`).

Etapa de medições do M1 (03/11/2026), mínimo para medir e para os prints saírem certos:

- render (shared, da integração): `glsl-common.ts` (`bfHash` e `bfHash01`, ver o item "Eden" acima) e o teste novo
  `shared/hash-bits.test.ts`.
- web-bench: `scripts/bench.ts` ganhou `--gpu-alto` (`--force_high_performance_gpu`: sem ela o Edge fica na Intel UHD
  deste notebook mesmo com `powerPreference: 'high-performance'`) e `--sem-vsync` (`--disable-gpu-vsync
  --disable-frame-rate-limit`: o Edge com janela fica preso em 56 fps / 17,8 ms até numa página vazia); o `launchEdge`
  de `apps/web/scripts/edge.ts` aceita `args`.

Verificação do M1 (03/11/2026), o corretor a partir dos achados dos revisores (contratos no §8, "resolvidos na
verificação"):

- mapa-nav: `assets-src/maps/construto.ts`. Pista de leitura com UM par no fim da estrada e as 4 câmeras na mesma reta
  (o par de 5 m tapava os de 30 e 50 m), sebe de folhas de 1,5 m no limite norte da grade (o lado esquerdo do print era
  o fim do mundo) e fecho de parede de teste a 24 m atrás do par; contraforte de tijolo no plano da frente da cabeça do
  manequim `densidade` e câmeras a 1 m e 3 m desse plano (antes o muro ficava 1,25 m atrás e o print exagerava a
  diferença do pixel); o zumbi da vitrine em pé e o agachado no mecânico; o painel da fachada embutido acima do portão
  (sobrava 0,5 m para fora); painéis baixos embutidos nas paredes do galpão e uma faixa luminosa no piso do corredor do
  meio [PROPOSTA] (o fundo do galpão ficava em luz 0). Todos trocam bloco por bloco no mesmo lugar, menos o
  contraforte e o fecho (colisão nova). `npm run assets`; golden `a15e05de` → `b452f553`.
- render-atores: `fx/shader.ts` (a sombra-blob tinha `fadeStart = 2,0`, borda invertida no `smoothstep`: alfa 0 e
  discard; agora 0,99) e o teste em `actors/shaders.test.ts`; `actor-pass.ts` (`outlinePx`).
- render-mundo: `world-shaders.ts` (`uEmissiveLayers` com índice constante, o último índice dinâmico em uniform) e
  `render.test.ts` (o teste vale para QUALQUER `uAlgo[`); `renderer-core.ts` (`uFlash` por vista,
  `setDebrisBudget`, `outlinePx`); `menu-renderer.ts`.
- ui: `screens/loading.ts` (ordem das etapas), `strings.pt-BR.ts` (`test.bench.done` = "… · B volta"),
  `screens-m1.test.ts`.
- switch-audio: `t0/runners/controllers.ts` e `audio.ts` (os botões são por POSIÇÃO: o X é o `faceUp` e o Y o
  `faceLeft`; vibrar e tocar estavam trocados em relação à dica da tela), `runners.test.ts`, `t0/log.ts` (comentário),
  `src/main.ts` (com o `bench.json`, as sondas tardias rodam depois do relatório, não no meio do loading).
- web-bench: `scripts/prints.ts`, `apps/web/scripts/prints-plan.ts`, `prints-fake.ts`, `edge.ts` (contorno de 2 px na
  leitura), `src/bench/url.ts` (apelidos `atores` e `arma`), `scripts/smoke-web.ts` (relatório versão 2).
- game: `scene/match.ts` (manequins de print só com a câmera deles e calculados uma vez; clarão por vista; teto de
  detritos; sondas `[t0]` sem `ok` com zeros; item 15 pelo começo da partida; item 16 pelos últimos 60 s por tempo;
  sim e IA com média, p99, máximo e custo por tick; picos distribuídos; vãos de mais de 1 s fora das estatísticas;
  `erros=` com os erros do three; as alocações por frame que restavam: `trace`, chave do layout, `for…of` do `decay`
  e o quadro do overlay de toque), `bench/*` e os testes novos em `game.test.ts`.

Escolhas dos prints do M1 (decisões #50–#54, 03/11/2026), passo 4 da integração (contratos antes → depois no §8):

- game: `scene/match.ts` (`buildSceneSkins` com `expandSkin` e nível 1, `MANNEQUIN_KIND.height`, luz em
  `bodyHeight/2`), `scene/load.ts` e `scene-api.ts` (comentários), `null-renderer.ts`, `game.test.ts` (etapa skins,
  folha das fontes, régua, textos com o atlas real), `scene/golden.test.ts` (`cf65a778`; na revisão, `372dcaea`).
- ui: `strings.pt-BR.ts` (saem as chaves longas `test.bench.{dock,solo,zombies,bots48,planB,gpu}`, pedido da
  switch-audio). modelgen: `preview.ts` (rótulo do bobo de escala: 1,625 m; [port] 1,75 m e o gabarito do pintor novo). switch: `src/t0/gl-probes.ts`
  (comentário da sonda de skin, pedido da render-mundo).
- `assets-src/fonts/`: a Barlow (WOFF2 + `OFL.txt` da raiz) e a pasta `chakra-petch/` saíram DEPOIS de conferir que o
  `vite.config.ts` e o `apps/switch/scripts/licenses.ts` leem o `generated/ui-fonts.licencas.txt`; ficaram em
  `local/fontes-saidas/`. `README.md` de lá atualizado. `.gitignore`: sai a regra das candidatas.
- [port: números do M1 antes do boneco novo; os de hoje estão no §11] `npm run assets` combinado: 7.165 nós (4.599 jogáveis), 25 componentes, 28 spawns com caminho, travessia TDM
  10,1–10,4 s, maior linha de visão 47,75 m, aviso "visto sem ver" em 25 nós; `.bfmap` 9.863 B.

## 11. Port do boneco do FutBobo: integração (04–07/11/2026)

O bobo passou a ser o boneco do FutBobo (decisão #56) com 1,75 m (#55); o bobo A, a `skinparts@2` e o skingen antigo
saíram. Contratos no §8 ("Port do boneco"). Escolhas da integração (menores e revisáveis; o texto de jogo está no
`gameplay.md` §3.1 e o de arte no `arte-ux.md` §2):

- **Ordem em 3 degraus:** altura B sozinha (golden CP1 `079f5850`), contratos aditivos, sete frentes disjuntas e a troca
  (golden CP2 `cb50303f`, motivo no CHANGELOG). Os símbolos velhos só saíram depois do jogo religado.
- **Braço fora da AABB:** as hitboxes de braço (`upperArm` e `forearm`, D e E) são cortadas a 0,75 m do eixo da entidade
  no plano horizontal (`ARM_HIT_CUT_M`, um quadrado alinhado ao mundo = a AABB crescida de 0,45 m). O visual não muda: a
  arma pode aparecer do outro lado de um muro fino, mas não leva tiro por lá. O corte vale também para o zumbi.
- **Cabeça agachada só levanta:** o pitch da cabeça agachada ou deslizando fica em [0; +0,1] (o lado que não sobe a quina
  de trás). Com isso o E.3 (agachado atrás de cobertura de 1,0 m não leva tiro além de 7 m) vale em todo pitch.
- **Arma pela moldura da mira:** a matriz da arma de 3ª pessoa tem a orientação da moldura da mira (yaw da raiz + pitch,
  com o clamp da postura) e a origem na palma D do FK; o cano fica na mira em todo pitch sem mexer na tabela.
- **Recarga dentro do envelope:** `reloadNeckX` 0,35 → 0,17, e a respiração some durante a recarga (só o 0,17 dava 1,27 px
  em regime; o alvo é ≤ 1 px).
- **Câmera `print:altura-45`** entra no contrato como câmera opcional (prefixo `print:altura-` reservado) e no Construto.
- **Etapa "figuras"** não tem linha própria na tela de loading (`LOADING_STEPS` do ui não a conhece; aparece em "skins").
- **Manequim com mira ≠ 0 e boneco do clipe** (prints): entidades sintéticas `0xFFFD|m` e `0xFFFC…`, tratadas como
  manequim pelo render (o rig zera o pitch da entidade 0).
- **Eden (instanciamento adiado):** o emulador adia as instâncias N−1 de um draw instanciado e as desenha com o estado do
  draw seguinte; nenhuma opção da config corrige. Contorno "F" (`applyInstancingFix` em `apps/switch/src/t0/gl-probes.ts`,
  ligado em `apps/switch/src/main.ts`): logo depois de cada draw instanciado de 2 ou mais instâncias, o mesmo draw sem
  instâncias com 1 primitiva. Liga SÓ por detecção a cada boot (no console a detecção deve dar "normal", ainda não
  testado). O caminho antigo (as 7 `InstancedMesh`) também saía quebrado no Eden.
- **Aceitos como estão:** zumbi a 6,84 px do eixo do olho (não tem câmera); E.1 por osso a 99,2% (a caixa única de antebraço
  + mão); Tryhard com 59,4% de headshot; mira visível da IA com teto de 2 por tick; empunhadura da pistola correndo (a
  pistola não existe na sim do M1).
- **Roupa militar (#58, 07–08/11/2026):** o uniforme de futebol saiu. `FigureKit`/`figureKitFor` viraram
  `FigureOutfit`/`figureOutfitFor` no `FigureLook` (mudança de contrato feita pela integração; os ids `skin:*` dos presets
  não mudaram). A chave da skin passou a `fig2` e inclui o índice do time, porque o ícone ▲ ● ■ ◆ do colete depende dele.
  Com time, o colete grande, o cinto do equipamento, a braçadeira, as luvas e as joelheiras vão na cor do time: **38,1–39,0%**
  da frente no teste de cobertura (meta 35%); na projeção com o cabelo, a barba longa e o afro ficam em 32,8–34,0%. Sem
  time, o colete é uma placa menor, para o camuflado aparecer. A tropa sem time dos prints fica em 8 bonecos (a reserva fica
  com 31 de 32 skins). O formato do look é o que o editor "Meu Bobo" (M2, GDD §4.7.2) vai salvar.
- **Medições (`PERF.md`):** loading, draws, envio ao GL, rig, hitbox, balance e Eden com data e método.
- **Removido:** 23 arquivos (`skin*.ts` do format, `rig.ts`, `bobo-geometry.ts` e `fx/dismember.ts` do render, o skingen
  antigo, `assets-src/skins/`, `partes64.*` e `modelos64-rostos`). `HITBOXES` saiu da sim (virou comentário do `HitPart`).
  `skinparts` está em `RETIRED_FORMAT_KINDS`. `REQUIRE_ACTOR_DRAWS` (smoke) e `RETIRED_ASSETS_FAIL` (size-check) ligados.
- **Arquivos de outras frentes que a integração mexeu:** `packages/render/src/shared/passes.ts` e `renderer-core.ts` (vistas,
  estatísticas), `fx-queue.ts`, `packages/format/src/model/index.ts`, `format-id.ts`, `platform-profiles.ts`,
  `content-ids.ts`, `apps/web/scripts/{edge,prints-plan}.ts`, `scripts/{smoke-web,bench}.ts`, `apps/switch/src/main.ts`,
  `package.json` (`assets`, `assets:check`, `skingen:figuras`).
- **Pendências:** o tempo da tabela no Eden (250 ms; o plano pedia ≤ 75, plano B = tabela gerada no build), as skins no
  Eden (226 ms; meta 180) e o console (detecção do instanciamento, tabela, fps); emote (M2) e escala do zumbi na hitbox
  (M3); 15 nós de cerca de tábua que o boneco ainda atravessa (cabeça em pé 0,409 m, tronco agachado 0,392 m e coxas
  0,355 m saem da AABB) e o parapeito de 1,75 m (x 26–32, z 49,5–50), decisões de mapa do Erick.

## 12. M2: MVP web solo (a partir de 08/11/2026)

Plano em `docs/PLANO_M2.md` (#61–#64). Sem frentes em paralelo: o Claude faz fase por fase, como integração, e as
mudanças de contrato ficam registradas aqui.

### 12.1 Fase 1a: as 8 armas na sim (08/11/2026)

- **Arma = código estável.** `WEAPONS` (`packages/sim/src/config/weapons.ts`) é indexado por `WEAPON_CODE` (fuzil 0,
  pistola 1, SMG 2, escopeta 3, sniper 4, foguete 5, faca 6, granada 7, LMG 8). Código nunca muda nem é reaproveitado.
  `WEAPON_SLOTS` saiu; quem precisava dele usa `weaponDef(code)` ou `WEAPONS`.
- **`SimView` (mudança de contrato):**
  - `weapon` passou a ser o **código** da arma na mão (antes era o slot);
  - entraram `slot` (o slot ativo), `loadout`, `slotClip` e `slotReserve` (4 por entidade, passo `WEAPON_SLOT_COUNT`)
    e `adsAmount` (0..1);
  - `ammoClip` e `ammoReserve` saíram; a munição da arma na mão é `heldClip(view, e)` e `heldReserve(view, e)`.
  - Nos eventos (`shot`, `hit`, `kill`, `weapon`) e na fila de dano, `weapon` também é o código.
- **`InputFrame.primary` (mudança de contrato do input):** a primária do próximo spawn, código + 1 (0 = manter). O frame
  passou de 88 para 96 bits. `InputMapper.setPrimary` escreve nele (o menu radial da fase 2 vai chamar).
- **`SimConfig.primaries`:** a primária de cada controlador no 1º spawn (a IA da fase 1d e o game passam).
- **Disparo por tipo** (`WEAPON_FIRE`): bala; chumbos, com dano somado por alvo (1 item por alvo e por tiro); golpe
  (faca a 2 m, 100 pelas costas); projétil e arremesso ficam para a fase 1b. ADS com tempo de entrada (`adsInS`), zoom
  por arma (`adsZoom`), recarga por cartucho (escopeta, interrompível pelo gatilho) e padrão horizontal fixo de recuo
  (`recoilPatternDeg`) contado pela rajada (`burstShots`).
- **Slots:** `InputFrame.weapon` segue sendo o slot desejado (absoluto). A sim só troca para um slot usável (a granada
  sem nenhuma não é) e volta para a primária quando o da mão esvazia.
- **Snapshot versão 4.** **Golden `81150d3b`** (21 abates, 304 tiros, placar 7×14; antes `cb50303f`): o estado ganhou os
  campos por slot e o fuzil ganhou o padrão de recuo, então a mira dos bots muda.

### 12.2 Fase 1b: projéteis e explosões (08/11/2026)

- **Pool de projéteis** no estado (`SimState.proj*`, `MAX_PROJECTILES` = 512, separado das entidades, com `projCount`)
  e na `SimView` como `projectiles` (`count`, `alive`, `weapon`, `owner`, `position`, `prevPosition`, `velocity`).
  Entra no snapshot (versão 5) e no hash. O passo 4 da ordem fixa (`projectileSystem`) agora existe, entre armas e dano.
- **Foguete:** reto a 35 m/s; o segmento de cada tick passa pela grade e pelas hitboxes dos inimigos. O acerto direto
  dá 120 no alvo, e a área (100 → 0 em 4 m) vale para os outros; sem contato, explode no fim do alcance. Quem lançou
  nunca é atingido pelo próprio foguete, só pela explosão.
- **Granada:** apertar puxa o pino e o pavio (2,5 s) corre na mão; soltar joga a 16 m/s com a mira 0,15 rad acima e
  metade da velocidade de quem joga. Ela quica nos blocos, atravessa corpos e explode no pavio. Se o pavio acabar na
  mão, explode ali; quem morre cozinhando deixa a granada cair. Cozinhando não troca de slot. A última granada jogada
  devolve a primária.
- **Explosão:** a distância é medida até o ponto mais perto da AABB, com queda linear e linha de visão do centro até
  esse ponto (blocos que param bala). Quem lançou leva 50% (autodano); aliados não levam nada (fogo amigo desligado).
- **Eventos novos:** `projectile` (`launch`, `bounce`) e `explosion`; a ação `cook` no `weapon`.
- **Golden `28969b8b`**, com o mesmo combate (21 abates, 304 tiros, 7×14): só o estado mudou.

### 12.3 Fase 1c: armas na tela (08/11/2026)

- **Modelos** (`assets-src/models/weapons.ts`): SMG, escopeta, lança-foguetes, faca, granada, LMG e o foguete em voo
  (`rocket-shell`), registrados como `model:*` no fim do registro de conteúdo. O pacote do modelgen agora segue a ordem
  do registro, então os índices das props do M1 não mudaram. São 22 camadas no `modelos64` (teto do M1: 32). Nas peças
  com pivô, as caixas são relativas ao pivô. A folha de contato mostra as armas em linhas de 3.
- **`Renderer.setProjectiles(ProjectileBuffer | null)`** (mudança de contrato do render): modelo, posição, yaw, pitch,
  roll e luz por projétil. Desenha nos conjuntos instanciados das armas (programa 4): nenhum programa e nenhuma malha
  novos. O foguete em voo é um modelo `kind: 'weapon'` só para usar esse caminho.
- **Fila de VFX:** `FX_KIND.explosion` (`pushExplosion`: clarão, bola de fogo, línguas de fogo, faíscas, fumaça e 14
  cubinhos) e `FX_KIND.trail` (`pushTrail`: fumacinha e chama do foguete), nos anéis e no pool de detritos que já
  existiam.
- **`game`:**
  - os projéteis da `SimView` vão para o render (o foguete aponta para a velocidade, a granada rola) com o rastro;
  - a explosão dá clarão nas vistas próximas e tremor de câmera (até 14 m);
  - o lança-foguetes tem coice e clarão no lançamento;
  - o zoom e o tempo do ADS são os da arma na mão (`adsZoom`, `adsInS`). Na luneta da sniper (4x) o viewmodel some; a
    moldura da luneta é da fase 1e;
  - o viewmodel do lança-foguetes, da LMG e da sniper ganhou ajuste de escala e posição fora do ADS.
- **Bench:** `weapons=` (`rifle` padrão, `smg`, `shotgun`, `sniper`, `rocket`, `lmg` ou `mix` em rodízio) dá a
  primária dos bots no 1º spawn (`LocalDriverConfig.primaries`). O relatório ganhou `armas=` no fim da linha `cena=`.
- **Conferido no navegador** (`npm run dev`, painel do app; `.claude/launch.json` com a configuração `web-dev`): o
  viewmodel do lança-foguetes, os foguetes em voo, as explosões e a fumaça, a LMG e a sniper com 4 vistas e 24 bots.
  Console sem erros.

### 12.4 Fase 1d: a IA usa as armas (08/11/2026)

- **Primária dos bots** (`packages/ai/src/weapons.ts`): `botPrimary(seed, controller)` sorteia pela semente da receita
  e pelo controlador, com pesos (fuzil 30, SMG 20, escopeta 15, LMG 13, sniper 12, foguete 10). `botPrimaries(recipe,
  humans)` monta o `SimConfig.primaries`: humanos com a padrão, bots com o sorteio.
- **Quem chama:** o `LocalDriver` e o `createHeadlessMatch` usam `botPrimaries` quando não recebem `primaries` (a
  partida headless é a mesma do jogo). O bench sempre passa a do `weapons=`, que fica no fuzil por padrão, para
  continuar comparável com o M1. O robô de balanceamento (`tools/balance/src/duel.ts`) fixa o fuzil, porque calibra o
  duelo de fuzil.
- **Uso por categoria** (`AI_WEAPON_USE` no `ai/src/config.ts`): distância preferida (chegar perto, recuar ou
  segurar), ADS por arma, a sniper só atira com o ADS completo, e o foguete mira no pé com antecipação pelo tempo de
  voo.
- **Troca de slot** (`chooseSlot`): faca com o alvo a menos de 1,6 m (exceto com a escopeta na mão), volta acima de
  3 m. A pistola entra com a primária vazia ou com o alvo perto demais para o foguete (5 m) e a sniper (6 m), e volta
  com 2 m de folga. Fora de combate, volta para a primária.
- **Semiautomáticas** (pistola, escopeta, sniper, foguete): o gatilho solta um tick entre dois tiros, porque a sim só
  atira na borda.
- **Granadas da IA:** só com o N2 (fase 3).
- **Golden `b66afdf7`** (24 abates, 204 tiros, placar 9×15; antes `28969b8b`). O balance continua com os 5 níveis em
  ordem; o par mais apertado é Tryhard × Suado, com 84,0%.

### 12.5 Fase 1e: HUD das armas (08/11/2026)

- **`HudModel` (mudança de contrato do ui):** entraram `weaponName` e `weaponCategory`, `ammoMode` (`HUD_AMMO`:
  nenhuma, só o pente ou pente / reserva), `grenades` (-1 = não mostra), `crosshair` (`HUD_CROSSHAIR`: cruz ou ponto)
  e `scope`. O `game` resolve os nomes uma vez na tabela pt-BR e só guarda as referências, sem string por frame
  (regra 13).
- **Textos:** `weapon.<id>` com os nomes do #61, `weapon.category.<categoria>` (Pistola, SMG, Fuzil, Escopeta, Sniper,
  Lança-foguetes, Faca, Granada, Metralhadora) e `hud.weaponSeparator` (" · ").
- **Desenho** (`ui/src/screens/hud.ts`):
  - "Rattler · Fuzil" fica em cima da munição, e as granadas (ícone em pixels e o número) à esquerda dela, só no 1–2P;
    no 3–4P continua só o pente;
  - a faca não mostra munição, e a granada na mão mostra só quantas sobram;
  - faca, granada e sniper fora da luneta usam um ponto como mira; as outras usam a cruz, que abre com a dispersão da
    arma no quadril (chumbos inclusive) e fecha no ADS;
  - a luneta (zoom ≥ 3x, ADS quase todo dentro) escurece fora de um círculo blocado, com retícula fina que engrossa na
    borda e ponto vermelho no centro. Ela é desenhada antes de tudo, então as plaquinhas ficam por cima.
- **`game`:**
  - o mapeador do humano segue a troca automática da sim (por exemplo, depois da última granada);
  - o projétil a menos de 1,5 m do olho de quem lançou não é desenhado (o fundo do foguete tapava a câmera);
  - a sniper no quadril e o clarão da explosão ficaram menores.
- **Conferido** no Edge headless (1280×720, DPR 1) com `local/m2/capturar-hud.ts` sobre o `npm run dev`: a HUD da
  sniper, da pistola e do lança-foguetes, a luneta e o foguete saindo. O painel do navegador do app corta a parte de
  baixo da página com DPR 1,25 e roda devagar escondido; para conferir a HUD, use o script.
- **A primária do humano** continua sendo a padrão (o fuzil). O menu radial da tela de morte, que escreve
  `InputFrame.primary`, é da fase 2.

### 12.6 Fase 1f: prints das armas, rodada 5 (08/11/2026)

- **Roteiro** (`apps/web/scripts/prints-plan.ts`): a rodada `rodada5` tem três conjuntos.
  - `arsenal`: as 9 armas na mão dos manequins, na fila de frente, a 3/4 e mirando.
  - `empunhadura`: SMG + escopeta, foguete + LMG e faca + granada, a 1 m.
  - `na-mao`: a vista do jogador (`camera: null`) com HUD e viewmodel, uma página do bench por primária
    (`weapons=<id>`, 2 bots).
  - Perguntas A1–A4 e notas em `ROUND5_QUESTIONS` e `ROUND5_NOTES`.
- **`GameDebugApi.setViewmodelVisible` (mudança de contrato do bench):** liga e desliga a arma na mão pelo
  `hideViewmodel` do debug. O roteiro desliga em toda cena fora do `na-mao`.
- **`VIEWMODEL_TWEAK` em `scene/match.ts`:** escala e deslocamento por arma, só fora do ADS. Vale para o lança-foguetes
  (0,62), a LMG (0,9) e a sniper (0,75); na escala normal o tubo do foguete tomava metade da tela.
- **Explosão e luneta** não param numa cena congelada. Vão para a página como capturas ao vivo (`local/m2/`, Edge
  headless 1280×720) e servem de exemplo, não de régua.

### 12.7 Fase 2a: regras da partida (08/11/2026)

- **Fases (`MatchPhase`, mudança de contrato da sim):** entrou `suddenDeath`, no fim da lista (o snapshot guarda o
  índice). `isLivePhase` diz se a partida está valendo (jogando ou morte súbita); armas e golpe usam ela.
- **Contagem:** `SimConfig.countdownS` (padrão 0). Na `warmup`, a sim aplica só a mira e a primária da entrada;
  botões, movimento e troca de arma ficam de fora, e o relógio não corre. `MatchView.countdownTicks` diz quanto falta.
  O `game` ainda não liga a contagem: ela entra com a HUD dela, na 2d.
- **Fim:** empate no fim do tempo ou da meta abre a morte súbita (`MATCH_DEFAULTS.suddenDeathS` = 60 s, em
  `ticksLeft`). Nela, o primeiro abate que desempata encerra; o fim do relógio dela encerra empatado. No FFA,
  `MatchView.winnerEntity` diz quem venceu (`winnerTeam` é 0, o time único).
- **Agressores recentes** (`SimState.recentFrom`, `recentDamage` e `recentTick`, 4 por bobo): guardam o dano de
  inimigos na vida atual e são limpos no respawn.
  - **Assistência:** quem fez 25 ou mais nos 10 s antes da morte, fora o matador. Entra em `SimView.assists`, e o
    `KillEvent.assister` leva o maior assistente.
  - **Plano de morte:** usa `WEAPON_KILL_PLANE` (254) no lugar de `WEAPON_NONE`. O abate vai para quem feriu a
    vítima nos 5 s antes (ponto e abate contam); sem ninguém, é acidente.
- **Spawn pontuado** (`pickSpawn`, sem alocar: rascunho `spawnScore` e `spawnMark` por ponto, feito na criação):
  - FFA: em ordem de distância, aceita o ponto a mais de 20 m de todo inimigo e sem linha de visão de nenhum
    (`blocksSight`, olho no olho, até 100 m); para em 3. Sem ponto seguro, cai na regra antiga.
  - TDM: cada inimigo que enxerga o ponto (conta até 3) pesa mais que qualquer distância; o sorteio fica entre os 3
    melhores com tão poucos inimigos à vista quanto o melhor.
- **Snapshot 6.** Golden `b26c3ec1` com o mesmo combate (§PERF).

### 12.8 Fase 2b: caixinha de munição e Destravar (08/11/2026)

- **Pickups (mudança de contrato da sim):** pool fixo no estado (`MAX_PICKUPS` = 256; `pickAlive`, `pickKind`,
  `pickPosition`, `pickPrevPosition`, `pickVelY`, `pickTicks`), no snapshot e no hash como os projéteis.
  `SimView.pickups` (`PickupView`) e `PICKUP_KIND.ammoBox`.
  - O `kill` solta a caixinha (`dropAmmoBox`) no Bobo Warfare, menos no plano de morte. Ela nasce 25 cm acima dos
    pés e cai com a gravidade do bobo até o chão (raio para baixo contra blocos sólidos e props).
  - O `pickupSystem` roda depois dos projéteis: tempo (20 s), queda e coleta. Pega a até 1 m no plano, de 0,6 m
    abaixo a 1,8 m acima dos pés. `refill` dá 1 pente de reserva a cada slot com reserva e +1 na granada; sem
    espaço, a caixinha fica.
  - Evento `pickup` (`drop` e `take`).
- **Destravar:**
  - `BUTTON.unstuck` (bit 11), em `MENU_ONLY_FRAME_BUTTONS`: sem atalho, porque vem da pausa (2e).
  - O `unstuckSystem` roda logo depois da entrada, na borda do botão, com a partida valendo. Procura em ordem de
    distância 3D os nós em pé do componente principal da navegação (`navMainComponent`, o com mais nós, calculado
    na criação), a pelo menos 2 m.
  - O humano fica com o primeiro nó. O bot testa até 8 e fica com o primeiro que nenhum humano vivo enxerga; se todos
    estiverem à vista, fica com o mais perto.
  - `SimState.unstuckCount` conta os usos na vida. Na 3ª vez, o bot renasce num spawn (`respawn` + `pickSpawn`,
    sem contar morte). Sem navegação no mapa, o bobo renasce num spawn.
  - Evento `unstuck`, com a origem e o destino. O `game` loga como aviso (escopo `partida`), no anel de recentes
    do relatório do F2.
- **IA:** `AI_PATH.unstuckS` (8 s), `unstuckProgressM` (1 m) e `unstuckMoveM` (2 m). Fora de combate, o soldado
  aperta `BUTTON.unstuck` se não andou 2 m no plano nem chegou 1 m mais perto do objetivo nesse tempo. Trocar de
  objetivo não zera a conta: o bot numa ilha da navegação troca sem sair do lugar. Os bots "Camper" da fase 3 vão
  precisar zerar a conta enquanto acampam.
- **Render:** os modelos `pickup` ganham conjunto instanciado como as armas. O `game` põe as caixinhas no
  `ProjectileBuffer` depois dos projéteis (`MAX_DRAWN_PROJECTILES` 64 → 128): elas giram a 1,2 rad/s e piscam nos
  últimos 3 s. Nenhum programa de shader novo.
- **Snapshot 7.** Golden `d0ba0eca` (§PERF).

### 12.9 Fase 2c: tela de morte (08/11/2026)

- **sim:** `SimView.respawnTicks` (o array que já existia), para a contagem. Sem mudança de estado nem de golden.
- **`HudModel` (mudança de contrato do ui):**
  - Faixa: `deathLabel`, `deathName`, `deathWeapon` e `deathHp` (strings resolvidas pelo `game`, por
    referência).
  - Menu: `primaryNames`, `primaryCategories` e `primarySelected`; `hardTimeHint`.
  - `primaryHit` é a SAÍDA do desenho: o formato (`PRIMARY_LAYOUT`) e os retângulos das opções, que o `game` usa no
    quadro seguinte (`hitPrimaryOption` para o toque). Textos novos `death.*`, `bot.levelName.*` e `zombie.name`; a
    fonte não tem "→", então a dica usa "»".
- **Desenho** (`ui/src/screens/hud.ts`, ramo do morto):
  - O formato sai do espaço (`ringRadius`): o anel cabe se o raio (até 22% do lado menor) deixa embaixo a faixa com
    a dica e em cima o rótulo e o placar, sem as opções dos lados encostarem na contagem. No anel, a contagem vai em
    letra de rótulo.
  - Sem anel, a fileira de nomes; se ela não cabe na largura, ou no 3–4P, a linha "« arma »".
  - A faixa vai embaixo do anel ou da fileira, ou no alto. Morto, a HUD esconde a munição e o nome da arma.
  - Testado nas 4 resoluções com 1 vista e a 720p+ com 2: nada sai da vista e nada encosta. A 640×180 por vista
    (2 vistas a 640×360) não é caso real.
- **`game/src/scene/death.ts`** (puro, testado): `PRIMARY_ORDER` (fuzil, SMG, escopeta, sniper, foguete e LMG), a
  câmera (`deathCamAngles`: sobe 0,45 m, vira em 0,5 s para o peito de quem matou, com `killerLift` de 25% da meia
  altura para ele não ficar atrás da contagem), o cursor (`moveRadialCursor` + `radialIndex` no anel; `stepCursor`
  na fileira e na linha), `losingBadly`, `controllerNames` e `fillDeathBanner`.
- **`scene/match.ts`:**
  - O `kill` abre a morte da vista que seguia a vítima; o `spawn` fecha.
  - Para o humano: zera a mira do mapeador na morte. O giro de cada quadro vira o cursor e a mira volta a zero; a
    câmera de morte não usa a do mapeador, e o `spawn` devolve a mira do ponto.
  - A roda e `nextWeapon`/`prevWeapon` passam a opção; o toque usa os retângulos. A escolha vai para
    `InputMapper.setPrimary`.
- **Conferido** no Edge headless sobre o `npm run dev` (`local/m2/capturar-morte.ts`: JOGAR, esperar os bots
  matarem, girar a roda): anel a 1280×720 e a 667×375, quem matou entre a 1ª opção e a contagem.

### 12.10 Fase 2d: HUD da partida (09/11/2026)

- **JOGAR:** a receita usa `PLAY_SCORE_LIMIT` (75) e `PLAY_TIME_LIMIT_S` (600). `LocalDriverConfig.countdownS`
  repassa `MATCH_DEFAULTS.countdownS` à sim só nessa cena; bench, vitrine e prints começam jogando. Até o resultado
  (2e), a partida que acaba fica parada.
- **`ui/src/screens/match-hud.ts`** (novo; desenhado uma vez por quadro, em px da superfície):
  - `KillFeedModel` + `pushKillFeed`/`ageKillFeed`/`drawKillFeed`: 5 linhas, 6 s, a última apagando.
  - `ScoreboardModel` + `drawScoreboard`: até 40 linhas, uma tabela por time (lado a lado se couber), colunas da
    largura do maior título.
  - `drawMatchCountdown`.
  - Strings por referência e números pintados (sem texto por quadro).
- **`HudSharedModel.suddenDeath`** e **`HudModel.markers`/`markerCount`/`markerColor`** (mudanças de contrato
  do ui). O chevron é desenhado por baixo das plaquinhas, só vivo e fora da luneta. Textos `hud.suddenDeath`,
  `scoreboard.*` e `countdown.*`.
- **`game`:**
  - `scene/markers.ts` (`projectToView`, puro, com a convenção da câmera) projeta os aliados com a câmera de cada
    vista.
  - `countdownLine` (em `death.ts`) agrupa os bots do outro time.
  - O placar ordena por abates e depois por menos mortes (inserção num `Int16Array`) e só é preenchido com o Tab
    apertado.
  - O feed usa os nomes e as cores do time (no FFA, a sua cor de jogador).
- **Conferido** no Edge headless (`local/m2/capturar-partida.ts`): contagem, relógio 10:00 → 9:38, feed,
  marcadores e o placar no Tab.

### 12.11 Fase 2e: pausa e resultado (09/11/2026)

- **Sinais da cena (mudança de contrato do `game`):** `SceneSignal` ganhou `again`, `easier` e `harder`.
  `SceneRequest.level` (opcional, padrão `normal`) é o nível rápido dos bots do JOGAR, e `Scene.level` é o de
  agora. O núcleo (`game.ts`) guarda `playLevel`, dá `stepLevel` (−1 / +1, sem passar das pontas) e recarrega o
  JOGAR com semente nova; a cena carrega o Construto de novo. Recomeçar sem recarregar fica para a rodada de
  otimização.
- **IA (mudança de contrato do ai):** `BotDirector.setLevel(level, team)` (team -1 = todos) e
  `SoldierBrain.setLevel` recalculam habilidade, reação, giro e erro de mira no meio da partida. O "Ajustar
  desafio" muda o time adversário (o 1 no TDM; todos no FFA) e deixa os aliados como estão (escolha revisável).
- **Pausa** (`game/src/pause.ts`): `pauseScreen` com 5 botões e `challengeScreen` (os 5 níveis, o atual em foco);
  "Ajustes" reaproveita o `settingsScreen`. "Destravar" liga `BUTTON.unstuck` no frame do humano por um tick
  (`writeHumanFrame`) e continua. Ao continuar, a pausa volta à página principal.
- **Resultado:**
  - `scene/result.ts`, puro: `MatchStats` sai dos eventos (um tiro e um acerto por tick por bobo, para a escopeta e
    o foguete contarem um; sequência; quedas; abates no humano e do humano). `summarizeMatch` calcula o resultado,
    o MVP (abates + ½ assistência; empate: menos mortes), o Nêmesis, o Freguês, os 3 números, até 3 prêmios (um por
    bobo, na ordem de `PRIZES`) e `uglyLoss`.
  - `game/src/result-screen.ts`: a árvore de menu, navegável no D-pad, com toque e mouse.
  - O `match.ts` mostra o resultado 2,5 s depois do evento `matchPhase: ended`. Enquanto ele está na tela, a HUD
    sai, o jogador não anda, a pausa não abre e o pointer lock é solto.
- **Gancho dos prints:** `GameDebugApi.showResult()` abre o resultado com os números do momento. Serve para os
  prints e para conferir sem esperar 10 min.
- **Conferido** no Edge headless (`local/m2/capturar-pausa.ts`): pausa, desafio e resultado a 1280×720 e a 667×375.
- **Pendência:** o teste do mapc "fila e close do boneco" falhou 2 vezes em 6 rodadas do portão inteiro, com
  `r.errors` não vazio, e passa sozinho. A mensagem da falha não foi guardada. Hipótese: falta de CPU no laço do A*
  dirigido. Investigar na próxima falha (o log do portão fica em `local/m2/check-*.log`).

### 12.12 Fase 3a: o `bot@1` (09/11/2026)

- **`format/src/bot.ts`** (novo; contrato do format):
  - `BotDocument` com `skill` (§6.2, mais `triggerHold` e `targetSwitchS`), `intelligence` (nível e os 8
    comportamentos do "modo avançado"), `personality` (preset e pesos) e `rules` (§6.5: vida, dano, velocidade,
    munição, armas, imunidade a tiro de cabeça, explodir ao morrer, visão, audição e conhecimento). O `look` passa
    como veio.
  - `LEVEL_SKILLS`, `intelligenceForLevel` (cumulativo), `PERSONALITY_PRESETS`, `LEVEL_PERSONALITY_MIX` com
    `personalityForRoll`, `BUILTIN_BOTS` (os 12) e `resolveBot` (de fábrica, embutido, ou o Normal Bob).
  - `validateBot` só recusa o que não é bot; limita e avisa (`bot.valueClamped`, `bot.invalidField`, com texto
    `issue.bot.*`).
  - Para não haver ciclo na inicialização, `bot.ts` só importa TIPOS da receita (`LEVEL_ORDER` repete
    `BOT_LEVELS`, e o teste confere).
- **Receita:** `MatchRecipe.embeddedBots` (validados; os que não são bot caem com `content.missingBot`). Ids novos
  `bot:jorge-the-immortal`, `camper-carl`, `knife-ninja`, `scaredy-sam`, `hunter-hank`, `buddy` e
  `goofy-gus` (só acrescentados).
- **IA:**
  - O diretor resolve cada ref (`resolveBot`), e o `SoldierBrain` recebe o documento: `intelligence`,
    `personality`, `rules` e a habilidade convertida (`aimSkillFromBot`).
  - Os bots de nível sorteiam a personalidade num fluxo próprio (`fork('personality', i)`), sem mexer no RNG do
    cérebro: o golden não mudou.
  - `setLevel` troca a habilidade e a inteligência do nível e mantém a personalidade e as regras.
  - `levelSkillsMatch` confere que a tabela do format e a `BOT_SKILLS` são iguais.
- **`game`:** os nomes dos bots de fábrica saem de `bot.name.<id>`; os embutidos usam o nome do documento.

### 12.13 Fase 3b: regras por bot na sim (09/11/2026)

- **`SimContext.rules` (`EntityRules`, contrato interno da sim):** `maxHp`, `damageMult`, `speed`, `ammo`
  (`AMMO_RULE`), `weaponMask` (bit = código da arma; 0 = todas) e `flags` (`RULE_FLAG`: imune a tiro de cabeça,
  explode ao morrer), uma por índice de entidade.
  - O `createSim` monta as tabelas a partir de `resolveBot`. Como saem da receita, ficam fora do snapshot e do hash.
  - A vida do bot só troca a da partida quando a regra muda o padrão (100).
- **Onde cada regra age:**
  - `damageSystem` multiplica pelo `damageMult` de quem atacou.
  - `respawn` usa a `maxHp`, filtra o loadout pela máscara (a primária vira a 1ª permitida) e põe a mão no 1º slot
    que sobrou.
  - A regeneração vai até a `maxHp`.
  - `kill` faz a explosão do foguete no peito quando a regra pede (fora do plano de morte).
  - `weaponSystem` cai no 1º slot usável e enche o pente ou a reserva a cada tick, conforme a regra.
  - `rayDamage` dá o dano do tronco na cabeça de quem é imune.
  - `movementSystem` multiplica a velocidade-alvo.
- **Fica para depois:**
  - O tamanho (pede hitbox e navegação).
  - O colete, a regeneração por bot, as vidas e o "chefão".
  - Visão, audição e conhecimento são da IA (3c em diante).
  - A IA ainda não sabe lidar com loadout restrito (o Knife Ninja só tem faca): é da 3g.

### 12.14 Fase 3c: N1 da IA (09/11/2026)

- **sim:** `SimView.lastAttacker` (o array que já existia): quem causou o último dano. Sem mudança de estado.
- **`ai/src/tactics.ts`** (novo):
  - `onDamaged` vira para de onde veio o dano, em qualquer nível. Com `useCover`, tira a chance pela
    personalidade: `AI_COVER.baseChance + cautionWeight·cautela − aggressionWeight·agressividade`, mais um bônus
    com a vida baixa.
  - `seekCover` amostra até 8 nós da navegação a 3–9 m, para o lado oposto da ameaça (±75°), alcançáveis, e de onde
    o olho da ameaça não vê o olho do bot agachado. Usa `AiContext.clearLine`, um raio do orçamento por tentativa.
  - `updateCover` passa de "indo" a "segurando" ao chegar, por 1,2 s mais até 2,5 s pela paciência, e desiste em 5 s.
    Depois, 4 s de espera até a próxima.
- **Soldado:**
  - Indo para a cobertura, o `travel` usa ela como objetivo, e o bot só troca tiro se o alvo estiver a menos de 5 m.
  - Segurando com alvo à vista, atira agachado e sem strafe. Sem alvo, fica agachado, olha para a ameaça e recarrega
    (`holdCover`).
  - Com o pente vazio e reserva no meio do tiroteio, procura cobertura do alvo.
  - Patrulha (N1+): sem pista do inimigo, olha ±40° de tempos em tempos (`AI_PATROL`).
- O "investigar sons" já existia desde o M1 (a audição leva até de onde veio o barulho).

### 12.15 Fase 3d: N2 da IA (09/11/2026)

- **`ai/src/tactics2.ts`** (novo):
  - `onTargetLost` roda quando o alvo some de vista. Sorteia segurar o ângulo (`AI_HOLD`, pela paciência e pela
    agressividade) e o flanco (`AI_FLANK`: um nó 4 m atrás da última posição do inimigo e 10 m para um lado,
    alcançável; desiste em 8 s).
  - `holdAngle`: parado mirando o peito de onde o alvo sumiu, agachado se for cauteloso.
  - `maybeStartGrenade` e `stepGrenade` (`AI_GRENADE`): com granada no slot e o inimigo sumido há até 4 s a
    7–25 m, sorteia pelo `skill.grenadeUse`, no máximo a cada 1,5 s. O arremesso troca de arma, mira o arco baixo
    (`throwPitch`, com a velocidade, a gravidade e o `GRENADE_THROW.lift` da sim), cozinha o pavio menos o voo e
    0,4 s (até 1,2 s), solta e volta para a primária. O bot fica parado. Espera 8 s para a próxima.
  - `retreatBelow`: limite da vida para recuar (`AI_RETREAT`).
- **Cobertura (`tactics.ts`):** `seekCover(…, retreat)` usa 8–16 m no recuo. O `updateCover` sai do recuo quando
  a vida volta a 80%, ou em 8 s.
- **sim:** `GRENADE_THROW` (`lift` e `inherit`) saiu do sistema de armas para a config, para a IA usar o mesmo.
- **Ordem no soldado:** granada em andamento → indo para a cobertura → combate (recuo com a vida baixa, cobertura
  para recarregar) → segurando a cobertura → segurando o ângulo → decide a granada → caça e passeio (com o flanco antes
  da última posição).
- O `SoldierBrain.grenadeUse` vem do bot e do `setLevel`.
- O golden passou a contar as granadas dos bots.

### 12.16 Fases 3e e 3f: N3 e N4 da IA (09/11/2026)

- **`ai/src/team.ts`** (novo): `TeamBoard`, criado pelo diretor no 1º tick com o tamanho do mapa e atualizado antes
  dos cérebros. Lê só a `SimView`.
  - **Avisos:** anel de 16 (posição, tick, time). Funções `post` e `freshest`.
  - **Objetivos de passeio:** um por entidade.
  - **Calor, por time em células de 4 m** (`AI_TEAM`):
    - os humanos inimigos somam 1 por segundo onde estão e 5 por abate onde estavam ao matar (`kills` que sobem);
    - o perigo soma 3 onde um bobo do time morreu (`deaths` que sobem);
    - meia-vida de 60 s (a memória cai a ~¼ em 2 min);
    - funções `hottest` (a célula mais quente numa faixa de distância) e `dangerAt`.
- **N3** (`intelligence.callouts`):
  - Avisa o time a cada 1 s enquanto vê um inimigo.
  - Sem pista, vai atrás do aviso mais novo, com até 3 s e a até 60 m (cada aviso uma vez).
  - O passeio segue o objetivo do líder: o aliado de controlador menor mais perto, a até 25 m, com objetivo de até
    10 s, com ±3 m de folga.
  - No cerco, o flanco ganha +0,3 de chance, e o lado sai da paridade do índice do bot.
- **N4** (`intelligence.learn`):
  - O passeio vai para a célula mais quente a 12–60 m (metade das vezes) e evita nó com perigo ≥ 2,5.
  - Pré-mira a célula mais quente a 8–40 m no lugar do olhar em volta, se estiver a menos de 90° do caminho.
  - Sem pista, joga granada na célula quente a 7–25 m (metade da chance de granada).
  - Com mais de 70% de vida ao trocar tiro, tem 15% de chance (a cada 10 s) de ir para a cobertura sem precisar,
    para fingir recuar e emboscar.
- **Diretor (mudança de contrato do ai):** `BotDirector.pings(team, maxAgeTicks, out)` entrega os avisos.
  `HudModel.pings` e `pingCount` (mudança de contrato do ui) desenham o losango âmbar na vista do humano, por 2,5 s.
- **Fica para depois:** a emboscada em pontos marcados do mapa (o Construto não tem marcadores de emboscada; entra
  com os mapas novos).

### 12.17 Fase 3g: personalidades e bots de fábrica (09/11/2026)

- **`ai/src/persona.ts`** (novo): o comportamento visível das 10 personalidades (§6.4), com os números em
  `AI_PERSONA`. Os pesos (agressividade, cautela, paciência) já mexiam nas chances do N1 e do N2. Ganchos no soldado:
  - `personaTick`: abates novos, o foco e a guarda do Suporte;
  - `personaOnDamaged`: para a dancinha, tira o Camper do ponto, acorda ou começa o "fingir de morto";
  - `personaOverride`: fingir de morto e dancinha tomam o tick;
  - `personaApproach` e `personaRetreat`: as distâncias do combate;
  - `personaCombat`: o jeito de trocar tiro;
  - `personaGoal`: o objetivo de passeio;
  - `personaHold`: parado por escolha;
  - `personaTravel`: pulinhos e Lunático andando.
- **Cada personalidade:**
  - **Rusher:** corre (sem atirar) até 6 m além da distância dele, depois atira andando e pula a cada 0,7–1,6 s.
  - **Lunático:** troca de intenção a cada 2–5 s (avança pulando, roda pulando, recua, atira 65° pro alto por 0,8 s).
    Cada troca sorteia a distância dele (2–35 m).
  - **Covarde:**
    - recua abaixo de 17,5 m;
    - o recuo do N2 começa com 60% de vida e manda um aviso do time na posição dele (o losango da HUD; os aliados N3
      vão ajudar);
    - abaixo de 40% de vida, uma vez por vida e com 35% de chance, finge de morto por 4 s (agachado, parado, olhando o
      chão) até tomar dano de novo.
  - **Camper:**
    - escolhe o nó mais alto entre 10 sorteados a 8–50 m (o N4 desconta o perigo) e fica lá por 20 s + 40 s ×
      paciência;
    - fica agachado, olhando para a célula mais quente dos humanos (ou o meio da área) com uma varredura de ±35°, e
      vira para o que ouviu;
    - sai depois de 2 abates, ao tomar dano ou no fim do tempo, e tenta outro ponto 5 s depois;
    - no ponto, troca tiro sem sair dele.
  - **Estrategista** (N2+): +0,35 na chance de flanquear e anda com o líder como a dupla do N3.
  - **Kamikaze:**
    - nunca recua e chega a 0 m;
    - persegue o humano mais perto;
    - com granada, a 3 m do alvo troca para ela e segura o gatilho até estourar na mão (a sim só cozinha na borda do
      gatilho, então ele solta um tick antes).
  - **Caçador:**
    - a presa é o humano com mais abates (refeita a cada 10 s);
    - a percepção procura a presa antes dos outros e troca de alvo assim que a vê;
    - sem pista, vai até ela.
  - **Suporte:**
    - segue o humano aliado mais perto (para 3 m atrás dele) e, a até 6 m, fica vigiando as costas dele;
    - quando o humano toma dano, vai atrás de quem atirou.
  - **Palhaço:** dancinha de 2 s depois do abate (gira a 540°/s, agacha, pula), que só o dano interrompe.
  - **Todos:** pulinhos andando, com chance de bobeira × 0,4 por segundo.
- **Perseguição com conhecimento:** a do Kamikaze e a do Caçador sabe onde a presa está, com erro de ±6 m refeito a
  cada 4 s. É o comportamento declarado no card ("persegue pelo mapa"), não uma regra escondida.
- **Distância preferida:** é relativa à do Equilibrado (20 m), que usa a de cada arma (fase 1d), e só encurta. O
  Rusher chega a 30% dela, o Caçador, o Suporte e o Palhaço a 75%. Alongar para o Camper (×2) e o Estrategista
  (×1,25) esfriava o combate. Média de 8 sementes do golden, por minuto:

  | Variante | Abates | Tiros |
  |---|---|---|
  | Alongando | 13,6 | 225 |
  | Só encurtando (a escolhida) | 14,8 | 238 |
  | Sem personalidade | 15,4 | 256 |

- **Loadout restrito (soldado):**
  - `chooseSlot` só troca para a faca se ela existe; sem pistola nem faca, fica na primária;
  - `canFire` deixa a sniper atirar de perto quando não há outra arma (o Carl);
  - o foguete continua sem atirar colado, menos no Kamikaze.
- **Bots de fábrica no JOGAR (mudança de contrato do game):**
  - `SceneRequest.squad` e `GameDeps.playSquad` (`PlaySquad`: `levels` | `factory`);
  - o `factory` põe Jorge, Carl, Ninja, Sam, Hank e Gus contra o jogador e o Buddy no time dele (o resto, nível
    rápido);
  - a web liga com `?bots=fabrica` (`apps/web/src/play-squad.ts`), até a Partida personalizada da fase 4.
- **Golden:** `5ee925a0`. A semente 42 sorteou um minuto mais parado (11 abates e 87 tiros), então o piso de tiros
  do teste caiu de 100 para 60.
- **Teste do clarão por vista** (`game.test`): roda até o primeiro tiro de um dos bots das vistas (até 60 s), em vez
  de 15 s fixos, porque o momento do tiro depende do sorteio das personalidades.
- **Fica para depois:**
  - o Suporte reviver e dividir munição (o caído é do M3);
  - o Estrategista priorizar o objetivo (os modos com objetivo são do M3);
  - o Covarde fingir de morto deitado (não há pose deitada).

### 12.18 Fase 3h: assistência de mira (09/11/2026)

- **`game/src/scene/aim-assist.ts`** (novo, sem alocação). Calculada no cliente, sobre o estado interpolado, antes
  do `InputFrame` (tecnico.md §10):
  - `findAimAssist` escolhe o alvo: o inimigo vivo mais perto do centro da tela, dentro do cone, até o alcance de
    visão e com a linha de visão livre;
  - o cone é `atan(1,1 m / distância)`, entre 2° e 10°, em volta do meio do tronco (1,15 m; agachado, 0,8 m);
  - no máximo 3 raios DDA por quadro, dos candidatos mais centrais;
  - a fricção é `1 − nível × (1 − erro/cone)`;
  - `pullAim` é o ímã: `nível × 2,5 × dt` do erro por quadro, só com o jogador mexendo a mira ou andando.
- **Na cena** (`match.ts`, só o humano 0):
  - `aimAssistBefore` dá a fricção como `aimScale` do `InputMapper.update` (o contrato do input já tinha o
    parâmetro);
  - `aimAssistAfter` puxa a mira com `setAngles`; no Forte (nível ≥ 0,6), o ADS apertado trava no alvo;
  - o nível vem do perfil do dispositivo (`ControlProfile.aimAssist`): mouse 0, controle e toque Médio (0,4).
- **Determinismo:** o `InputFrame` grava os ângulos já assistidos, então replay e sim não mudam. O golden não tem
  humanos: `5ee925a0` igual. O balance segue em ordem.
- **Fica para a fase 4 (menus e dados):**
  - escolher o nível (Desligada, Leve, Média, Forte) nos Ajustes (`settings@1`);
  - a regra da partida que desliga a assistência (`preset@1`, bloco de armas).

### 12.19 Fecho da fase 3: regras à vista, avisos e `?nivel=` (09/11/2026)

- **Regras ativas à vista** (GDD §6.5: "toda regra ativa aparece no card do bot, no placar e na tela de morte"):
  - `game/src/scene/death.ts`: `rulesText(BotRules)` e `controllerRules(recipe, humans)` montam o texto uma vez
    por partida ("500 de vida · só escopeta"; textos `rule.*`, categoria da arma em minúscula, menos siglas);
  - só as regras que a sim aplica (vida, dano, velocidade, armas, munição, imune a tiro na cabeça, explode ao morrer);
    visão, audição e conhecimento ainda não agem e não aparecem;
  - **mudanças de contrato do ui:**
    - `HudModel.deathRules`: uma linha baixa na faixa de morte, embaixo de quem matou;
    - `ScoreboardModel.ruleLines`, `ruleTeam` e `ruleCount`: um bot diferente por linha, numa placa embaixo da
      tabela do time dele;
  - numa tela pequena com o placar cheio (640×360 com 6 por time), as linhas que não cabem saem, e a tela de morte
    continua mostrando as regras de quem matou;
  - o card do bot fica para a Oficina (fase 4).
- **Avisos do time na HUD:** avisos a menos de 4% da altura da vista um do outro viram um losango só
  (`PING_MERGE_FRAC`). Nos prints, 3 bots avisando o mesmo inimigo empilhavam 3 losangos.
- **`?nivel=`** (`apps/web/src/play-squad.ts`, `GameDeps.playLevel`): o nível do primeiro JOGAR, pelo nome da
  interface ou pelo id (`pela-vibe`, `de-boa`, `normal`, `suado`, `tryhard`), até os menus da fase 4. Os prints
  do aviso do time usam `?nivel=suado` (aliados N3).

### 12.20 Fase 4a: peças de UI dos menus (09/11/2026)

- **Mudanças de contrato do ui (árvore, layout e navegação):**
  - `ButtonNode.value` (e `valueWidth`) faz a linha de opção: rótulo à esquerda, valor entre setas de pixel-art
    à direita (`OPTION` nos tokens);
  - `ButtonVariant 'tab'` com `selected`;
  - `StackNode.scroll` faz a coluna com rolagem (com `height` e `id`).
- **`MenuNavigation`:**
  - `delta`: -1 ou +1 numa linha de opção, por esquerda e direita ou pelas setas no toque e no mouse
    (`hitOptionArrow`); 0 no confirmar comum (a tela decide se inverte ou avança);
  - `tab`: -1 ou +1, de `tabPrev` e `tabNext`.
- **Rolagem:**
  - `LayoutOptions.focusedId` e `scrollState` (por id): o layout mexe a janela o mínimo para o foco ficar à vista,
    com a folga do anel;
  - os filhos ganham o recorte da janela (`LayoutResult.clips`); o `drawTree` emite `pushClip`/`popClip`, e o
    `hitTest` ignora o que está fora;
  - `LayoutResult.scrolls` alimenta a barrinha.
- **Controlador de menus (`game/menu.ts`):**
  - trata `tabPrev` e `tabNext`;
  - guarda o `scrollState` entre telas;
  - refaz o layout quando o foco muda numa tela com rolagem.
- **Tamanho:** o menu passou para 305,3 KB (meta 300 KB, teto 350 KB). As telas da fase 4 precisam ser enxutas.

### 12.21 Fase 4b: dados e save (09/11/2026)

- **`format`** (puro, sem relógio):
  - `doc-read.ts`: o `DocReader`, a leitura tolerante dos documentos do jogador (falta → padrão; tipo errado →
    padrão com `save.invalidField`; fora da faixa → limite com `save.valueClamped`);
  - `settings.ts`: `settings@1` com os controles por `ControlDevice` (sensibilidade e ADS como multiplicadores,
    Y invertido, assistência por nome, alternâncias, zonas mortas e as trocas de botão em texto, como
    `"key:KeyQ"`), o vídeo (qualidade, escala da UI, FOV, em que `0` é o padrão) e a acessibilidade;
  - `stats.ts`: `stats@1` com os totais, os recordes (mais abates, maior sequência) e o onboarding (dicas vistas,
    última Novidades vista);
  - `backup.ts`: a `PresetLibrary` e o `backup@1`. O backup traz `createdAt`, que o `game` passa. Cada parte
    vale sozinha: o que não passa sai com `save.droppedEntry`.
  - Os 3 códigos novos estão em `ISSUE_CODES`, com textos `issue.save.*`.
- **`game/save-store.ts`** (`SaveStore`):
  - uma chave por parte: `settings`, `stats`, `presets`, `bots`;
  - lê na criação, com validação, migração e os avisos em `loadWarnings` (vão para o log);
  - escreve pelo `Storage`, que tem debounce e guarda a versão anterior;
  - `pushRecent` não repete o mesmo jeito de partida (ignora nome e semente);
  - `savePreset` substitui pelo nome e respeita o teto da plataforma (`libraryCapsFor`: 200/500 na web, 50/100 no
    Switch); `setFavorite` aceita até 6;
  - `exportBackup`, `readBackup` e `applyBackup` (M9: em `game/save-backup.ts`, no pedaço dos editores): juntar soma os presets salvos e os bots (renomeando os repetidos)
    e mantém os ajustes daqui; substituir troca tudo.
  - Os presets guardados são validados com os tetos do motor; o corte ao aparelho é na hora de jogar.
- **Mudança de contrato do game:** `GameHandle.save`.
- **Tamanho:** o menu foi a 308,9 KB (+3,6 KB: os validadores e o save entram na carga do menu).

### 12.22 Fase 4c: título, menu principal e partida de estreia (09/11/2026)

- **`format/presets.ts`:**
  - `DEBUT_PRESET`: TDM 4v4 De boa, 300 s ou 30 abates;
  - `presetLevel`: o nível dos bots de nível do lado adversário;
  - `withPresetLevel`: troca todos os bots de nível; especiais e embutidos ficam;
  - `presetBotCounts`.
- **Mudanças de contrato:**
  - `SceneRequest.recipe` (game): a cena joga o preset com a semente do pedido, cortado ao aparelho pelo validador;
    `level` e `squad` só valem sem ele;
  - `TITLE_ACTION` (ui): `settings` saiu; entraram `surprise` e `change`. `TitleState.playSummary` é a linha
    embaixo do JOGAR;
  - `MenuController.focus` (game).
- **Telas novas (ui):**
  - `mainMenuScreen`: a lista de itens vem do `game` (por enquanto, Ajustes; `quickMatch`, `modes` e `news` já
    têm ação);
  - `surpriseScreen`: as linhas do sorteio, Jogar, Rolar de novo e Voltar.
- **`game/presets-ui.ts`:**
  - `presetSummary` e `presetLines`, pela tabela (`mode.short.*`, `map.*`, `summary.*`);
  - `rollSurprise`: TDM 70% (3 a 6 por lado) ou FFA (5 a 9 bots), um dos 5 níveis, 5 ou 10 min com a meta de abates
    do modo, sempre no teto do celular.
- **`game.ts`:**
  - telas `main` e `surprise`;
  - `play()` usa o último preset, ou a estreia; `playPreset` grava o preset nos últimos (sem a semente);
  - os sinais do resultado aplicam `withPresetLevel`;
  - os Ajustes voltam para o menu principal;
  - de volta da partida, o foco vai para o JOGAR;
  - com `?bots=fabrica` ou `?nivel=`, o JOGAR monta a partida do jeito antigo até a 4e.
- **Tamanho:** o menu foi a 311,6 KB (+2,7 KB).

### 12.23 Fase 4d: Partida Rápida e Modos (09/11/2026)

- **`game/quick-match.ts`** (puro):
  - `QuickSettings`: modo, mapa, nível, tamanho e minutos;
  - `quickFromPreset` e `quickToPreset`: TDM com o tamanho por lado (você conta no seu) e FFA com o número de bots;
  - `stepQuick`: modo, mapa e duração dão a volta; nível e tamanho param nas pontas; o tamanho para no teto
    (`sizeRange`); trocar o modo mantém a quantidade de bobos;
  - `scoreFor`: a meta de abates por duração (TDM 3/5/10/15/20 min = 20/30/75/100/125; FFA 10/15/25/30/40; sem
    limite, a de 10 min);
  - `factoryPresets`: Vibe, Tryhard e Imortais (6 Jorges; era "Sexta do Jorge" até a rodada 8, D2), com o nome da tabela (`preset.name.*`).
- **`game/presets-ui.ts`:** `presetShortcut` (rótulo curto, "4×4 De boa" ou o nome, e a linha "Times · 5 min ou 30
  abates"; o mapa entra na linha quando houver mais de um).
- **Telas novas (ui):**
  - `quickMatchScreen`: `QUICK_ROWS` em linhas de opção; COMEÇAR e Voltar fixos embaixo à direita (arte-ux.md §6.3);
    os atalhos numa coluna com rolagem, com ação `preset:<grupo>:<índice>`;
  - `modesScreen`: cards com ação `mode:<id>`.
- **`game.ts`:** telas `quick` e `modes`; o teto de bots é o do perfil com 1 jogador
  (`selectPlatformProfile(profileHint, 1)`); a Partida Rápida abre com o foco no COMEÇAR.
- **Mudanças de contrato (ui):**
  - `OPTION.valueWidth` foi de 260 para 320;
  - o `layout` arredonda para cima a largura do botão medido pelo texto.
- **Teste de estouro com o atlas real (`fonts-in-use.test`):** entende a linha de opção (rótulo e valor em áreas
  separadas) e os itens recortados da coluna com rolagem, e cobre o menu principal, a Partida Rápida, os Modos e o
  Surpreenda-me nos 6 alvos e no Switch.
- **Tamanho:** o menu foi a 313,6 KB (+2,0 KB).

### 12.24 Fase 4e, parte 1: regras da partida no preset e na sim (09/11/2026)

- **`preset@1` (format):**
  - `PlayerRules` ganha `regen` (`REGEN_RULES`), `spawnProtectionS` (0 a 5), `gravity` (0,25 a 2) e
    `fallDamage`;
  - `WeaponRules`: `damageMul` (0,25 a 5), `headshotOnly`, `oneShot`, `ammo` (`AMMO_MODES`), `ads`, `recoil`,
    `spread`, `friendlyFire` (0, 0,5 ou 1), `selfDamage`, `sniperBodyKill`, `allowed` (ids de arma conhecidos;
    o desconhecido sai com `content.missingWeapon`) e `aimAssist`;
  - `HudRules`: `killFeed`, `hitmarker`, `allyMarkers`;
  - tudo validado no padrão do `players` (limite com `recipe.valueClamped`, tipo errado com
    `recipe.invalidField`).
- **sim:**
  - `MatchMods` no contexto e na vista (`SimView.mods`), com `DEFAULT_MATCH_MODS`, fora do estado e do hash;
  - `canHurt` (inimigo, ou aliado com fogo amigo) nos filtros de alvo da bala, da faca e da explosão; o
    `damageSystem` aplica `damageMul`, o fogo amigo e o "um tiro mata"; o abate só conta com `hostile`;
  - "só cabeça" e "sniper mata no corpo" ficam no `rayDamage`; sem ADS, `adsAmount` não sobe; sem espalhamento,
    `aimSpread` é 0; sem recuo, nada de `kickRecoil`; sem autodano, a própria explosão não fere;
  - a regeneração multiplica a padrão (0, ½, 1, 2); a proteção de spawn vem da receita;
  - o perfil de movimento escala a gravidade e divide a altura do pulo pelo mesmo fator (a velocidade do pulo fica);
  - munição e armas permitidas da partida valem para todos (com a regra do bot, a munição mais generosa e a
    interseção das armas).
- **ai:** a sniper não espera a mira cheia se a partida não tem ADS (`view.mods.ads`).
- **game (cena):** `hud.*` desliga o kill feed, o hitmarker e os marcadores dos aliados; `weapons.aimAssist` falso
  zera a assistência.

### 12.25 Fase 4e, parte 2: a tela da Partida personalizada (09/11/2026)

- **ui:**
  - `ButtonNode.compact`, com `TYPE.buttonCompact` e `BUTTON_COMPACT` (48 de altura, respiro 16, sem largura
    mínima): as 6 abas cabem numa fileira;
  - `customMatchScreen`: abas `tab:<i>`, linhas `row:<id>` numa coluna com rolagem (800 × 348), o resumo ou o
    aviso embaixo do título, e Voltar, Salvar preset e COMEÇAR embaixo à direita;
  - `moveFocus`: um item recortado fora da janela só é vizinho de quem está na mesma lista (no 640×360 com toque, o
    Voltar ficava inalcançável);
  - a Partida Rápida ganha "Mais regras" (`QUICK_ACTION.custom`) e as opções numa coluna com rolagem (348);
  - `result.presetSaved`.
- **`game/custom-match.ts`** (puro):
  - `CUSTOM_TABS` e `customRows(tab, recipe)`: cada linha tem o valor em texto e um passo;
  - `stepCustom`;
  - `CUSTOM_BOTS`: os 5 níveis e os 7 especiais, um bot por time, com a quantidade limitada ao teto do aparelho;
  - TDM ↔ FFA mantém a quantidade de bots;
  - a visão para no teto do perfil;
  - `presetName`: nome do gerador; se já existe, " 2", " 3"…
- **game:**
  - tela `custom`: `openCustom(recipe, back)` e `saveCustomPreset`;
  - `SceneSignal` ganha `rules` (Mudar regras abre a personalizada com o preset da partida) e `save` (o `game`
    salva; a cena troca o botão por "Preset salvo");
  - os sinais do resultado sempre partem de um preset.
- **Saem os parâmetros de desenvolvimento:** `GameDeps.playSquad` e `playLevel`, `SceneRequest.squad`,
  `PlaySquad`, o esquadrão de fábrica da cena e o `apps/web/src/play-squad.ts`.
- **Teste de estouro (`fonts-in-use`):** a Partida personalizada nos 6 alvos e no Switch; a fileira do canto não pode
  encostar nas listas; o alcance pelo D-pad (`reachableScrolling`) refaz o layout a cada foco, com a rolagem.
- **Tamanho:** o menu foi a 317,4 KB (+3,8 KB).

### 12.26 Fase 4f, parte 1: Ajustes (09/11/2026)

- **ui:**
  - `tabbed.ts`: o molde das telas com abas (`buildTabbed`, `TabbedRow` de opção, ação ou texto, `tab:<i>` e
    `row:<id>`, coluna 800 × 348); a Partida personalizada e os Ajustes usam o mesmo;
  - `settingsScreen` recebe o estado (abas, aba, linhas, aviso), em vez de montar uma tela fixa;
  - as strings `settings.*`.
- **`game/settings-menu.ts`** (puro):
  - `SETTINGS_TABS` (5) e `PAUSE_SETTINGS_TABS` (Controles, Vídeo e Acessibilidade);
  - `settingsRows(tab, doc, device)` e `stepSettings`; os controles valem por dispositivo;
  - `applyControls(perfil, controles)`: as sensibilidades multiplicam a do perfil, a assistência vem de
    `AIM_ASSIST_LEVELS`, as zonas mortas só valem no controle.
- **game:**
  - tela `settings` (pelo menu principal), com Dados (exportar e importar o `backup@1`, juntar ou substituir) e Sobre
    (Copiar relatório, #42);
  - `followTab`: trocar de aba leva o foco de uma aba ou linha para a aba nova (antes caía na primeira aba);
  - o tamanho dos menus sai de `settings.video.uiScale`.
- **Contrato (integração):**
  - `SceneHost.settings` (`SceneSettings`: o documento atual e `save`): a cena monta os perfis com os controles
    salvos, usa o campo de visão e o tremor reduzido, e a pausa grava e aplica na hora;
  - `Platform.clipboard?` (opcional; a web usa `navigator.clipboard`; sem ele, "Copiar relatório" avisa que falhou);
  - `decodeUtf8` no `shared` (o Switch não tem `TextDecoder`), para ler o backup importado.
- **Ficam para depois:**
  - qualidade gráfica: o render fixa o `maxPixelRatio` ao nascer; entra com o item Web;
  - cores de time para daltônico e tamanho do HUD (fase 6);
  - volumes (fase 7);
  - remapeamento do teclado e do controle (parte 2).
- **Teste de estouro:** as 5 abas nos 6 alvos e no Switch, com alcance pelo D-pad.
- **Tamanho:** o menu foi a 320,6 KB (+3,2 KB; teto 350).

### 12.27 Fase 4f, parte 2: remapeamento (09/11/2026)

- **`input/remap.ts`** (puro):
  - texto de cada fonte no `settings@1`: `key:<code>`, `mouse:<botão>`, `wheel:up|down`, `pad:<posição>[:hold]`,
    `axis:<eixo>:+|-`, `touch:<controle>`; `encodeBinding` e `decodeBinding` (texto estranho vira `null`);
  - `REMAP_ACTIONS` por dispositivo; a pausa, o Destravar e os menus ficam de fora (regras 12 e 16);
  - `applyBindings(perfil, bindings)`: cada ação salva troca a lista inteira; fonte de outro dispositivo é ignorada;
  - `rebind`: a ação fica só com a fonte nova; quem a usava perde ela e, se ficar sem nada, recebe as antigas (troca);
    o save guarda só o que difere do padrão;
  - `isReservedSource`: a fonte é da pausa (recusada);
  - `createBindingCapture`: a próxima tecla, botão do mouse, roda ou botão do controle. O que estava apertado no
    começo só vale depois de solto; Esc ou + cancelam; depois do resultado, segue ativa até tudo ser solto (o menu não
    recebe a mesma tecla). Sem alocação por frame.
- **ui:**
  - `ButtonNode.valueOnly`: linha com valor só para ler (sem setas; esquerda e direita movem o foco);
  - `TabbedRow` `value`;
  - as strings `bind.*` (ações, teclas, mouse, controle por posição) e `settings.bind.*`; o "´" do ABNT2 virou "Tecla
    do acento" (o atlas está a 0,4 KB do teto de 120 KB).
- **game:**
  - aba `buttons` nos Ajustes e na pausa (`settingsRows`, `bindRowAction`, `bindingLabel`, `bindingsText`,
    `rebindSettings` com os avisos de troca, de ação sem botão, do Ctrl e da pausa);
  - `applyControls` aplica os botões salvos; na pausa, vale na hora (`applySettings`);
  - enquanto a captura está ativa, o menu (e a tecla de pausa) não anda.
- **Teste de estouro:** a aba Botões com todas as ações e todos os nomes nos 6 alvos e no Switch.
- **Tamanho:** o menu foi a 324,0 KB (+3,4 KB). Sobram 26 KB até o teto de 350; se a fase 4 apertar, as telas de
  Ajustes e da Partida personalizada podem ir para um chunk carregado sob demanda.

### 12.28 Fase 4g: estatísticas e Novidades (09/11/2026)

- **Contrato (integração):** `SceneHost.stats` (`SceneStats.record(MatchRecord) → RecordBreaks`). A cena entrega os números
  do jogador 1 quando o resultado abre no fim de verdade (`showResult(true)`); o gancho dos prints
  (`GameDebugApi.showResult`) e o bench não gravam.
- **Escolha (revisável):** em tela dividida, só o jogador 1 conta (o `stats@1` é do aparelho, não do jogador).
- **`game/stats.ts`** (puro):
  - `addMatch`: soma os totais com teto de 2 × 10⁹; recorde só depois da primeira partida e só acima de zero;
  - `statsLines` (aba Dados; M9: em `game/stats-lines.ts`) e `playTimeText`;
  - `newsOnBoot`: `show` quando já jogou (ou viu outra versão) e ainda não viu esta; `silent` na instalação nova (só
    marca); `markNewsSeen`;
  - `migratedCount`: os avisos `format.migrated` do carregamento do save.
- **`scene/result.ts`:** conta os ticks com acerto na cabeça (`heads`, um por tick, mesmo quando o primeiro chumbo do tick
  pegou no tronco); `MatchSummary` ganha mortes, assistências, tiros, acertos e cabeças.
- **ui:**
  - `newsScreen` e `NEWS_ITEMS` (os itens da versão atual na tabela, `news.item.1` a `news.item.5`);
  - o menu principal ganha Novidades. O respiro embaixo do título caiu de 40 para 28, porque com 4 itens passava 1,5 px
    no toque 640×360. Com o Laboratório e o Meu Bobo (fases 5 e 6), o menu vai precisar de outro arranjo (2 colunas ou
    rolagem).
- **Resultado:** `ResultScreenData.record` troca o título dos números (sem linha nova: a tela já está cheia no
  640×360).
- **Tamanho:** o menu foi a 325,4 KB (+1,4 KB).

### 12.29 Fase 4h: onboarding opcional (09/11/2026)

- **`scene/tips.ts`** (puro, sem alocação por frame):
  - `TIPS` com a ação de cada dica (`reload`, `ads`, `slide`, `sprint`) e `TIP_RULES`;
  - `createTips(ligadas, vistas)`, `stepTips(estado, sinais, dt, temTecla)` (devolve a dica que começou) e `tipAlpha`;
  - uma por vez; 4 s na tela (o último meio segundo some) e 3 s de folga;
  - prioridade: pente vazio, inimigo longe, correr, andar.
- **Escolha (revisável):** o design pede "correr perto de cobertura" para a dica do agachar; por ora basta correr 1,5 s.
  O "inimigo longe" usa o cone da assistência no nível 1 (só enquanto a dica do ADS espera).
- **Contrato (integração):** `SceneStats` ganha `current` (o `stats@1` atual) e `tipSeen(id)` (`markTipSeen`, com o teto de
  32 da lista).
- **Cena:** dicas só na partida de verdade, com 1 jogador, com "Dicas" ligado e com menos de 2 partidas terminadas no
  aparelho. O nome da tecla sai do perfil do dispositivo ativo (`bindingLabel`), refeito só quando a dica ou o
  dispositivo mudam.
- **ui:**
  - `HudModel.tipKey`, `tipText` e `tipAlpha`: plaquinha a 66% da altura da vista, com a tecla num contorno âmbar;
  - `rotateScreen` ("Gire o celular", um celular deitado feito de caixas);
  - no toque, o nome do botão é o do controle da tela ("Recarga").
- **game:**
  - celular (`profileHint` `mobile`) em retrato: o aviso cobre tudo, a cena pausa e nenhuma tela anda;
  - `checkMenuReady` sai do fim do frame para valer também por baixo do aviso. Sem isso, quem abria em retrato ficava
    no splash para sempre: o `onMenuReady` nunca vinha.
- **Fica para a fase 5:** a calibração da sensibilidade e o card do Laboratório.
- **Tamanho:** o menu foi a 325,7 KB (+0,3 KB).

### 12.30 Fase 4i: rodada 8 de prints (09/11/2026)

- `GameDebugApi.showResult(previewRecord?)`: nos prints, o título de recorde aparece sem gravar estatística (a prévia
  não passa pelo `SceneHost.stats`).
- As capturas saem dos scripts locais de `local/m2/` (`capturar-*.ts`, Edge headless sobre o `npm run dev`); a página é
  montada por `local/m2/montar-pagina-r8.mjs`.

### 12.31 Fase 5a: Oficina (09/11/2026)

- **format:** `PresetLibrary.botFavorites`: ids dos bots favoritos (de fábrica ou salvos), até 6.
  - **Escolha (revisável):** os favoritos ficam na biblioteca do jogador (a chave `presets` e o `backup@1`), e não no
    `bot@1`, que é compartilhável;
  - o id que sumiu só deixa de aparecer.
- **SaveStore:** `saveBot` (o mesmo id substitui; teto da plataforma), `deleteBot` (tira o favorito) e
  `setBotFavorite`.
- **`game/bot-card.ts`** (puro, no pedaço do menu):
  - `WEAPON_CATEGORY` (id da arma → categoria, conferido com a tabela da sim no teste, para não puxar a sim para o
    menu);
  - `rulesText` e `ruleTags`: saíram da tela de morte, que agora importa daqui;
  - `botDisplayName`, `isBuiltinBot`, `botLevelOf` e `botCardLines` (as regras em linhas de até 40 caracteres, porque o
    texto não quebra linha);
  - `newBotId` (6 dígitos hex) e `copyName`.
- **ui:**
  - `workshopScreen`: a lista (botões compactos, o escolhido em âmbar) e o card (coluna com rolagem, para o toque 640×360);
  - as ações em duas fileiras compactas;
  - `focusOverride`: da lista, a direita entra pela primeira ação; das ações da ponta, a esquerda volta ao escolhido;
  - o menu principal ganha `lab` e `MAIN_MENU_ITEMS_HEIGHT` (a coluna rola).
- **Achado:** o nome do card em caixa baixa na display virava "?" (o atlas da display só tem maiúsculas). Agora sai na
  fonte do HUD, e o teste de estouro confere todo texto desenhado contra a fonte usada.
- **Tamanho:** o menu foi a 328,2 KB (+2,5 KB; teto 350). O Laboratório (5b) deve levar o menu perto de 335: se passar,
  as telas de Ajustes, Partida personalizada e Laboratório vão para um pedaço sob demanda.

### 12.32 Fase 5b, parte 1: Laboratório (09/11/2026)

- **`game/lab.ts`** (puro):
  - `LAB_TABS` (5: Habilidade, Inteligência, Personalidade, Regras, Nome; com 6 abas a última passava 12 px no
    640×360, então o nível rápido virou a 1ª linha da Habilidade);
  - `labRows` e `stepLab` (listas dentro de `BOT_RANGES`);
  - `labSummary`, `rollBotName` (patente + comida, em inglês, como os de fábrica) e `cleanBotName` (só o que o atlas
    do HUD desenha).
- **ui:**
  - `labScreen` (o molde de abas com Voltar e Salvar);
  - `buildTabbed`: as abas têm `focusOverride.down` para a primeira linha.
- **game:**
  - tela `lab`;
  - a digitação do nome usa `platform.textInput`, e o menu não anda enquanto ela está aberta. Depois, espera soltar
    tudo (`anyInputHeld`), senão o Enter reabriria a digitação;
  - Editar um de fábrica cria uma cópia (`newBotId` e `copyName`); Salvar usa `saveBot`.
- **`bot-card`:** `ruleTags` ganha visão, alcance, audição e conhecimento (§6.5: toda regra ativa à vista).
- **Tamanho:** o menu foi a 331,7 KB (+3,5 KB). Sobram 18,3 KB até o teto de 350; o Meu Bobo (fase 6) deve pedir o
  pedaço sob demanda das telas de edição.

### 12.33 Fase 5b, parte 2: os bots da Oficina na Partida personalizada (09/11/2026)

- `CustomLimits.savedBots` (o `game` passa um getter: a Oficina muda enquanto a tela está aberta).
- A escolha do bot de cada time anda por: os de fábrica, os da Oficina e o embutido que já está no preset (mesmo que
  tenha saído da Oficina).
- `syncEmbedded`: o escolhido entra em `embeddedBots` e os que nenhum time usa saem (sem bloco vazio no preset).
- O nome do embutido aparece pelo documento, na linha e na partida (`controllerNames` já lia assim).

### 12.34 Fase 5c: Ringue (09/11/2026)

- **`assets-src/maps/ringue.ts`:**
  - grade de 48×20×48 m, área jogável de 6 a 42 m (36×36);
  - `meta.modes` = `warfare.tdm` e `training`;
  - 6 nascimentos por time e 16 sem time (para o treino);
  - câmeras `print:ringue` (de cima) e `print:baias`;
  - `.bfmap` de 2,4 KB (o do Construto tem 10,2 KB).
- **Escolhas (revisáveis):**
  - FFA fica fora: com 16 nascimentos numa arena de 36 m, a regra "nenhum nascimento vê outro" do `mapc` não fecha
    (o GDD §8.5 lista X1, Bobo Training e Testar);
  - teto de 7 bots (8 bobos);
  - a travessia de TDM é de 5,4 s, abaixo dos 12–18 s do GDD §4.6.3: fica só o aviso do `mapc`, porque é arena de
    duelo.
- **mapc:**
  - `MAP_IDS` ganha `ringue`;
  - os marcadores obrigatórios dos prints (câmeras, manequins, rota do bench) valem só para o Construto
    (`requirePrintMarkers: id === 'construto'`), que é o contrato do M1.
- **format:** `map:ringue` registrado e travado.
- **game:**
  - `MAP_ASSETS`;
  - o loader recebe o id do mapa (o nome "Construto" ficou do M1; ele carrega qualquer `map@1`);
  - `maps.ts`: `MAP_MODES`, conferido no teste com o `.bfmap` compilado, `mapsForMode`, `mapForMode`, `mapBotCap`
    e `mapName`;
  - a Partida Rápida e a personalizada usam esse módulo (`fitMap` corta os bots no teto do mapa).
- **Tamanho:** o menu foi a 332,2 KB (+0,5 KB).

### 12.35 Fase 5d: Bobo Training (09/11/2026)

- **format:**
  - personalidade `dummy` (Alvo), no fim de `PERSONALITIES` (os ids só crescem);
  - bots de fábrica `training-dummy` e `training-runner` (paciência 0), registrados e travados.
- **ai:** `personaOverride` do Alvo: não atira nem procura ninguém. Paciência ≥ 0,5 fica parado; abaixo disso, anda de
  lado e troca a cada `AI_PERSONA.dummyStrideS` (1,4 s).
- **sim:**
  - `isWarfareMode('training')` (regeneração e caixinha);
  - `SimContext.training`;
  - no treino, os bots fora do time 0 nascem nos pontos sem time, no começo (`initialSpawn`) e no respawn
    (`pickSpawn`, longe de qualquer bobo, para não empilhar);
  - tempo e meta zerados: a partida não termina.
- **Escolha (revisável):** o jogador nasce atrás do abrigo oeste do Ringue (os nascimentos do time 0) e sai para
  treinar.
- **game:**
  - `training.ts` (`trainingPreset`: Ringue, 2 alvos parados e 2 andando, respawn de 1 s, e os bots extras do
    Testar);
  - `playTraining` não vira o último preset (o JOGAR continua sendo a última partida);
  - `MatchStats.humanFirstHit` e `ttk`, e `trainingNumbers`;
  - a cena refaz `HudSharedModel.trainingLine` só quando os números mudam (`refreshTrainingLine`).
- **ui:**
  - `HudSharedModel.trainingLine`: a plaquinha do topo no lugar do placar;
  - o Modos em grade de 2 colunas.
- **Fica para depois:** a skin de treino dos alvos (bonecos de caixas, gameplay.md §7) e a estação "Calibrar mira"
  (5f).
- **Tamanho:** o menu foi a 332,6 KB (+0,4 KB).

### 12.36 Fase 5e: pontes do Laboratório (09/11/2026)

- **Contrato (integração):**
  - `SceneSignal` ganha `nemesis` (Salvar na Oficina) e `lab` (Abrir Laboratório);
  - `Scene.trainingReport()` devolve um `TrainingReport`: a precisão dos bots que não são Alvo, seus abates e mortes,
    e o TTK médio;
  - `Scene.nemesisBot()` devolve o `bot@1` de quem mais te matou, achado pelo controlador na receita.
- **Resultado:** `ResultScreenData.nemesisSaved` e `openLab` (no Tryhard o "Mais difícil" vira `RESULT_ACTION.lab`).
- **game:**
  - o Testar usa `labTesting`: o `leaveScene` lê o relatório antes do `dispose` e volta ao editor com o aviso;
  - `saveNemesis` grava uma cópia com id novo, com o nome dele ou "… 2";
  - `maybeLabIntro` só roda pelo Sair (De novo e as outras emendam outra partida). Ele marca `labCard` em
    `tipsSeen` ao abrir.
- **ui:** `labIntroScreen`; o Laboratório tem Voltar · Testar · Salvar.
- **Fica para depois:** no Pela vibe, o "Mais fácil" oferecendo "alvos maiores" e +1 aliado (gameplay.md §6.6).
- **Tamanho:** o menu foi a 333,2 KB (+0,6 KB).

### 12.37 Fase 5f: Calibrar mira (09/11/2026)

- **`scene/calibration.ts`** (puro, sem alocação por frame):
  - 3 alvos em direções fixas em relação ao olhar inicial (`CALIBRATION.targets`: [40°, 4°], [−55°, −6°], [85°, 8°]);
  - o acerto é o gatilho a menos de 2,5° do alvo;
  - **passou**: o erro ao longo da direção inicial fica negativo além de 2°;
  - **não chegou**: a 1ª parada (giro abaixo de 12°/s, depois de 0,15 s) acontece com mais de 25% do caminho ainda
    por fazer;
  - `calibrationFactor`: ×0,85 com 2 ou mais "passou"; ×1,2 com 2 ou mais "não chegou"; senão 1.
- **Escolhas (revisáveis):** os limites acima e os fatores ×0,85 e ×1,2. O ajuste multiplica a sensibilidade do
  dispositivo em uso, arredondado a 0,01 dentro de `SETTINGS_RANGES.sensitivity`.
- **Cena:**
  - no treino, `PauseState.calibrate` e `calibrating`;
  - os alvos são desenhados como losangos (o mesmo dos avisos do time), projetados a 10 m;
  - a linha do topo mostra "alvo N de 3";
  - no fim, a pausa abre `calibratedScreen` (OK e Desfazer);
  - `SceneRequest.calibrate` (o "Calibrar mira" dos Ajustes) começa a calibração quando a contagem termina.
- **Correção:** a pausa nascia com `pauseScreen.build(null)` (o estado padrão). Agora usa o estado da partida e é
  refeita ao abrir.
- **Fica para depois:** a calibração na contagem estendida da 1ª partida (§2.5); os prints dela entram na rodada 10.
- **Tamanho:** o menu foi a 333,6 KB.

### 12.38 Respostas das rodadas 8 e 9 (09/11/2026, decisões #68 e #69)

- **D2:** o preset pronto "Sexta do Jorge" virou **Imortais** (chave `preset.name.immortals`). O nome é escolha minha
  (revisável): curto como Vibe e Tryhard, e diz o que vem pela frente (6 Jorge the Immortal). O preset não tem id
  gravado (os prontos se refazem a cada boot), então nada migra.
- **D5:** em tela dividida, o `stats@1` soma **todos os jogadores locais** (`scene/result.ts`, `localMatchRecord`;
  os humanos são os controladores 0..humans−1). **Escolhas (revisáveis):**
  - abates, mortes, assistências, tiros, acertos e tiros na cabeça somam;
  - a partida conta 1 vez, com o tempo de jogo dela;
  - o resultado é o melhor dos locais (nos times é o mesmo para todos; no FFA, vitória se algum local venceu);
  - os **recordes são do melhor jogador**: `MatchRecord.bestKills` (o maior número de abates de um local) e
    `bestStreak`. Somar os abates de 2 jogadores num recorde de "abates numa partida" inflaria o número.

### 12.39 Fase 6a: perfis de movimento (09/11/2026)

- **`sim/config/movement.ts`:**
  - `MOVEMENT_TACTICAL` com os números da tabela (gameplay.md §3.3): andar 4,0, correr 5,5, agachado 2,0 m/s, pulo de
    0,8 m, escalada até 1,0 m, sem deslizar;
  - campos novos do perfil: `moveSpreadMul` (a "penalidade de precisão em movimento": multiplica a dispersão andando e
    no ar) e `landingKeep` (a fração da velocidade que sobra no pouso: "aterrissar freia");
  - `resolveMovementProfile(players)` troca o `matchProfile` da sim: Tático ou Bobo como base (o Arcade, do M6+, joga
    como Bobo); o Personalizado é o Bobo com `speed` (andar, correr, agachar, aceleração e deslize) e `jump`
    multiplicados; a gravidade e o dano de queda (fase 4e) valem para todos os perfis;
  - `MIN_JUMP_HEIGHT` = 0,55 m: com a borda de 0,5 m no ar, todo perfil alcança 1,0 m (§3.6), mesmo o Tático com
    gravidade 2×.
- **Escolhas (revisáveis):** no Tático, aceleração 45 m/s², controle no ar 0,2, voltar a atirar depois de correr em
  0,2 s, pouso com 60% da velocidade e dispersão em movimento ×1,4. As faixas do Personalizado são as do §3.4
  (velocidade 0,5–2×, pulo 0,5–3×).
- **Correção na escalada (vale para o Bobo):** "pulo + borda = altura de escalada" exato nunca subia, porque o ápice da
  parábola quase nunca cai num tick. O Bobo não subia os 1,5 m do design e o Tático não subia 1,0 m. A borda no ar
  ganhou 5 cm de folga (`MANTLE_SLACK`). O golden não mudou.
- **Formato:** `players.speed` e `players.jump` no `preset@1` (campos novos e opcionais, sem migração), limitados às
  faixas. Só valem com `movement: 'custom'`.
- **Partida personalizada:** a aba Jogadores começa com Movimento (Bobo, Tático, Personalizado); no Personalizado
  aparecem Velocidade e Pulo logo abaixo.
- **Correção:** o `t` arredonda número quebrado a 1 casa, e a Gravidade e o Dano mostravam ×0,25 como "×0,3". O `mult`
  da Partida personalizada agora escreve até 2 casas.
- **Bots:** a navegação liga saltos de até 1,0 m (`BOBO_NAV_METRICS`), que todo perfil alcança; os bots usam o mesmo
  perfil da partida (a sim aplica) e, no Tático, não deslizam.

### 12.40 Fase 6b: 3ª pessoa (09/11/2026)

- **`scene/third-person.ts`** (puro, sem alocação por frame):
  - `placeShoulderCamera`: a câmera fica 2,6 m atrás do olho, 0,7 m para o lado do ombro e 0,4 m acima;
  - o braço encurta na hora quando acerta parede (DDA na grade e nas props, com 0,25 m de folga) e volta a esticar a
    6 m/s;
  - `aimFromCamera`: o raio da câmera começa no plano do olho e para no cenário que segura bala ou na caixa de um bobo
    vivo. O tiro vai do olho até esse ponto. Com o ponto a menos de 1,5 m, segue o olhar da câmera.
- **A sim não muda.** A cena troca o yaw/pitch do quadro do humano (`writeHumanFrame`) pelos do olho até o ponto
  mirado. A câmera usa o ângulo do mapeador. Com o caminho do olho tapado, a bala acerta o que tapa (gameplay.md §3.5).
- **Vista:** o render já tinha `ViewDesc.thirdPerson` (mostra o corpo e esconde o viewmodel). Na cena:
  - na luneta (zoom ≥ 3×) volta a 1ª pessoa;
  - com o braço abaixo de 0,9 m (de costas para a parede), a câmera entraria na cabeça do bobo, então o frame sai em
    1ª pessoa;
  - o clarão do tiro do dono em 3ª pessoa sai da arma do boneco (`viewOfEntity` pula a vista).
- **Ajustes:** `video.view` (`first`, `third`) e `video.shoulder` (`right`, `left`) no `settings@1`, campos novos com
  padrão e sem migração. As linhas Câmera e Ombro ficam na aba Vídeo.
- **Na partida:** as ações locais novas `camera` e `shoulder` (no fim da lista) trocam a câmera e o ombro, e a troca é
  gravada nos Ajustes. Teclas padrão: T e X no teclado, direcional direita e esquerda no controle; dá para remapear.
- **Receita:** `players.camera` (`any`, `first`), a regra "Câmera permitida", na aba Jogadores (Livre, Só primeira
  pessoa).
- **Escolhas (revisáveis):** as medidas da câmera e o ombro direito como padrão.
- **Fica para depois:** a assistência de mira continua medindo do olho (a diferença para a câmera é pequena); o botão
  da 3ª pessoa no toque entra na 6e.

### 12.41 Fase 6c: Meu Bobo (09/11/2026)

- **`bobo@1`** (`format/bobo.ts`, tipo novo em `FORMAT_KINDS`): o look inteiro (`FigureLook`, o mesmo formato que pinta
  a skin) e o visual pronto de onde ele saiu.
  - O padrão é o Recruta (o look que o jogador 1 já usava).
  - O validador normaliza o look e nunca deixa zumbi; look estragado volta ao Recruta.
  - O `backup@1` ganhou a parte `bobo` (backup antigo sem ela usa o padrão). O SaveStore lê e grava a chave `bobo`.
- **Na partida:** `SceneHost.bobo`. O plano das skins ganhou o look `jogador`, logo depois do zumbi (nunca fica sem
  vaga), no time do jogador 1 (−1 no FFA). `resolveEntityFigure` veste o controlador 0 com ele.
- **O editor é uma cena** (`SceneKind` `wardrobe`, `scene/wardrobe.ts`), porque o bobo em 3D só existe no pacote da
  cena:
  - o Ringue sem ninguém, com um manequim no meio do tablado e uma câmera fixa (`wardrobeMap` acrescenta os dois ao
    documento do mapa);
  - o bobo fica no terço esquerdo, gira 20°/s sozinho e aparece sem arma;
  - cada mudança vale na hora e é gravada. `SceneFigures.restyle` refaz o gabarito no mesmo índice e solta a skin
    sob demanda do look editado (os gabaritos não crescem a cada mudança);
  - a cena pede só 1 look da rotação dos bots, para sobrar vaga para as skins sob demanda. Sob demanda vale também no
    Switch, só nesta cena;
  - `MannequinOverride.lookData` leva o look inteiro.
- **O modelo do editor** (`game/bobo-editor.ts`, puro; só a cena importa, fora do menu):
  - abas Pronto (visual pronto, prévia sem time/time 1/time 2, sortear), Rosto (pele, rosto, sobrancelha, barba,
    marca, olhos), Cabelo (corte, cor), Acessórios (na cabeça, óculos, brincos, cor) e Roupa (estampa, jaqueta, calça,
    colete, botas, luvas);
  - nomes e cores de rosto e cabelo do FutBobo, nas mesmas listas dos índices;
  - pele com 10 tons e as 4 cores fantasia do GDD; roupa com uma paleta militar de 12 cores; colete e luvas têm
    "nenhum";
  - "editado" quando o look sai do visual pronto; Aleatório sorteia um bobo inteiro (RNG com semente).
- **UI:**
  - `buildTabbed({ panel: true })`: sem o fundo cheio, com a coluna num cartão à direita e as linhas em 640 px, área
    do valor de 300;
  - `ButtonNode.swatch` desenha o quadradinho da cor antes do valor;
  - o menu principal ganhou "Meu Bobo" entre o Laboratório e os Ajustes (GDD §2.2); o Voltar do editor leva ao menu
    principal.
- **Escolhas (revisáveis):** a câmera e o giro do editor, as paletas de pele fantasia e de roupa, gravar a cada
  mudança (como os Ajustes, sem botão Salvar) e o Recruta como padrão.
- **Fica para depois:**
  - os acessórios 3D (chapéu de aba, capacete com viseira, mochila, rádio);
  - as fantasias (6d);
  - o visual dos bots pelo hash do nome (#58; hoje a rotação de 11 looks).

### 12.42 Fase 6d: fantasias (09/11/2026)

- **#62:** as fantasias bobas entram como visuais prontos extras do Meu Bobo; a lista final sai por print (rodada 10).
  Proposta implementada: **Astronauta, Pijama, Robô de papelão e Mergulhador** (ids `skin:astronaut`,
  `skin:pajamas`, `skin:cardboard`, `skin:diver`, só acrescentados; regra 20).
- **Tecidos novos** (`FIGURE_FABRIC` 6–8, `FIGURE_FABRICS` = 9), feitos pelo mesmo pintor de máscaras de tons:
  - listrado: listras verticais de 2 px do boneco, escuras;
  - papelão: fita clara numa faixa e numa costura, pintas e manchas;
  - traje espacial: costuras cinza em painéis e uma sombra leve.
  Os 12 looks de antes não mudam (hashes travados iguais); os 4 novos têm hash travado.
- **Sem acessório 3D:** o capacete de astronauta, a cauda do robô e os pés de pato ficam para a arte (os acessórios
  3D do GDD §4.7.2). A fantasia sai do tecido, das cores, do rosto (a pele cinza e o visor do robô) e dos óculos (a
  máscara do mergulhador cobre o nariz; o teste do nariz pula a máscara).
- **Os bots continuam com a farda** (#58): as fantasias não entram em `FIGURE_BOT_ROTATION`.
- A prévia do skingen (`npm run skingen:figuras`) mostra os 16 looks.

### 12.43 Fase 6e: toque completo (09/11/2026)

- **Botões novos:** `TOUCH_CONTROLS` ganhou `melee` e `camera` no fim (os índices de antes não mudam).
  - **Faca** à esquerda da troca de arma, na fileira de baixo, fora da área livre de mirar no alto à direita;
  - **Vista** (1ª/3ª pessoa) ao lado da pausa, pequena como ela;
  - o teste do layout confere: todos na metade direita, a 24 px da borda e a 12 px dos outros, em 667×375.
- **Correr no toque** (`TOUCH_SPRINT`): o joystick a 92% do raio ou mais, com 70% ou mais para a frente (não há
  botão de correr).
- **Ajustes:**
  - no toque, `autoFire` (Atirar sozinho) e `leftHanded` (Canhoto, que espelha botões e joystick pelo
    `TouchLayout.leftHanded` que já existia);
  - em Vídeo, `fpsCap` (60 ou 30).
  Todos são campos novos com padrão, sem migração.
- **Atirar sozinho** (`crosshairTarget` em `scene/third-person.ts`):
  - o raio da câmera (o olho em 1ª pessoa; em 3ª, a partir do plano do olho) acha o bobo mais perto antes do cenário
    que segura bala, até 80 m;
  - sendo inimigo, o quadro do humano aperta o gatilho.
- **Limite de 30 FPS** (`frame-cap.ts`): o laço do `game` pula o quadro que chega antes de 33,3 ms (menos 4 ms de
  folga). A sim anda pelo tempo real, então nada fica lento. O bench não limita.
- **Fantasma dos dedos** (gameplay.md §2.5): nas 2 primeiras partidas no toque, depois da contagem:
  - um dedo dá voltas num anel na metade do joystick ("Arraste para andar") e outro varre a da mira ("Arraste para
    mirar");
  - some quando o jogador anda 0,6 s e mexe a mira, ou depois de 10 s;
  - respeita o canhoto.
- **Escolhas (revisáveis):** as posições da Faca e da Vista, os limiares do correr, o alcance do atirar sozinho, e a
  troca de arma continua no botão Arma. Tocar no ícone da arma da HUD ficou para depois: no celular os botões já
  ocupam aquele canto.

### 12.44 Fase 7a: banco de sons (09/11/2026)

- **Síntese** (`audio/src/synth-game.ts`, `GAME_SYNTH_SOUNDS`): PCM mono a 44,1 kHz feito de ruído com semente e
  seno, sem nó de Web Audio além do `createBuffer` (regra 9).
  - Tiro em 4 camadas: estalo, corpo num passa-baixa que escurece, soco grave que cai de tom e cauda escura.
  - A amostra de longe (GDD §5.10) tira o estalo, amolece o ataque, passa tudo por um passa-baixa de 900 Hz e
    alonga a cauda.
  - As receitas ficam em `GUNSHOTS`; saturação leve (`tanh`) e pico normalizado.
- **Banco** (`game/src/sound-bank.ts`): cada som é `file` (`audio/<id>.mp3`, gerado pelo audioconv a −1 dBFS) ou
  `synth`.
  - Guarda o canal, o volume relativo (a mixagem mora aqui, não no MP3), a prioridade base (`SOUND_RANK`) e o
    cooldown por som.
  - `loadSoundFiles` decodifica, 4 por vez, só os MP3 que o mixer ainda não tem. Erro num som não para o resto.
  - O banco fica no chunk do menu; a síntese só roda na cena, para o `synth-game` não pesar no menu.
- **Assets:** os 3 pacotes da Kenney foram baixados de novo (o Interface Sounds 1.0 é novo). Os originais usados e o
  `License.txt` ficam em `assets-src/audio/source/`; os 33 MP3 somam 83 KB.
- **Escolhas (revisáveis):**
  - qual arquivo da Kenney faz cada som;
  - os volumes relativos;
  - os parâmetros dos tiros, só por medida: não dá para ouvir aqui. A rodada 11 leva os sons para o Erick ouvir.

### 12.45 Fase 7b: sons da partida (09/11/2026)

- **Um mixer só** (`game.ts`): nasce no boot com `platform.audio` (mudo sem áudio). Os MP3 do banco começam a carregar
  no primeiro frame do título (`startSoundFiles`). A cena recebe `SceneHost.audio` (o mixer e a promessa dos arquivos).
- **Loading** (`scene/load.ts`): espera os MP3 e sintetiza os sons `synth` com `createSynthJob`.
  - É um som por vez, no que sobra do orçamento de cada passo; enquanto os arquivos não chegam, um por frame.
  - O mixer guarda o que fez, então a 2ª partida não refaz.
- **`scene/sound.ts`** (`createMatchSound`): `event()` dentro do laço do `onEvents`; `frame()` 1x por frame, depois das
  câmeras. Cada vista ouve da própria câmera.
  - **Prioridade** pelo parentesco com os locais (`SOUND_RANK`). O som do próprio jogador toca "na cabeça", sem
    posição e sem cooldown; com 3–4 locais a própria arma perde 3 dB.
  - **Tiros e explosões:** a amostra de longe além de 30 m. Atrás de parede, −6 dB: `raycastGrid` do ouvinte mais
    perto até o som, com `blocksSight`.
  - **Cooldown por som**, global (`lastPlayed` por índice do banco).
  - **Passos:**
    - compasso pela velocidade no chão, com passada de 1,7 m andando e 2,3 m correndo;
    - só os 4 bobos mais perto de cada ouvinte, até 25 m;
    - família pelo `stepSound` do bloco sob os pés; agachado a 35%; tom ±7% por hash.
  - **Retorno:** plic e PLOC (a regra sem hitmarker cala os dois), abate, dano, morte, coração abaixo de 30 de vida,
    a contagem 3-2-1 + "vai" e a vinheta de vitória ou derrota do jogador 1.
  - **Foley** (troca, recarga, pino, clique) dos outros só até 12 m.
  - A pausa e o fim cortam tudo (`stopAll`).
- **Sem alocação por som:** as opções do `mixer.play` são dois objetos reaproveitados (regra 11).
- **Depuração:** o F2 ganhou "Vozes agora / pico". `GameHandle.audio` e `__bfDebug.audio` dão os contadores do mixer
  e o estado do contexto.
- **Escolhas (revisáveis):**
  - os números de `MATCH_SOUND`;
  - impacto em prop soa como madeira;
  - a granada arremessada usa o sopro da faca, mais grave;
  - a vinheta só pelo jogador 1;
  - o pan de 50% com 3–4 jogadores fica para o M3 (sofá).

### 12.46 Fase 7c: interface, Ajustes e indicador de som (09/11/2026)

- **`settings@1` ganhou `audio`:**
  - volumes `master`, `sfx`, `music` e `ui` em passos inteiros de 0 a 10 (padrão 9, 10, 7 e 8);
  - `mono`, `musicInMatch` (desligada, GDD §5.10) e `soundIndicator` (desligado).
  Campo novo com padrão, sem migração: save antigo entra sem aviso.
- **Volume → ganho:** o quadrado do passo (`volumeGain`), que soa mais por igual que a reta. O `game` aplica no mixer
  sempre que a referência de `save.settings` muda (`applyAudioSettings` no começo do `step`). Assim vale na hora,
  venha a mudança do menu, da pausa ou de um backup importado.
- **Aba Áudio** nos Ajustes e na pausa, depois de Vídeo: os 4 volumes em %, Música na partida, Saída mono e Indicador
  de som. Nenhum glifo novo no atlas.
- **Sons dos menus:** saem do `MenuController` (`setMenuSoundSink`), para toda tela que usa o controlador (título,
  menus, pausa, resultado):
  - foco que andou: `ui-mover`;
  - confirmar: `ui-confirmar`;
  - voltar: `ui-voltar`;
  - trocar valor ou aba: `ui-trocar`.
  Sem ligação (testes), fica mudo.
- **Indicador visual de som** (arte-ux §6.7):
  - `createMatchSound` guarda até 8 marcas por vista: tiros e explosões dos outros, força 1; passos, 0,55 × o volume
    do passo. Só até 20 m do ouvinte, e cada marca dura 0,8 s;
  - `fillIndicator` escreve no `HudModel` (`soundCount`, `soundAngle`, `soundAlpha`) o ângulo relativo à mira;
  - o HUD desenha cada marca como 3 pontos claros com contorno escuro num anel de 36 px em volta da retícula. Sem o
    contorno, os pontos sumiam contra o céu e o concreto (visto no Edge).
- **Escolhas (revisáveis):** os volumes padrão, a curva do quadrado, o raio e o desenho do anel, e o hover do mouse
  tocar "mover".

### 12.47 Fase 7d: tocador de música (09/11/2026)

- **No mixer** (`playMusic`, `stopMusic`, `music`, `duckMusic`): a música fica em 2 vozes próprias, fora das 24.
  - Grafo: `BufferSource` em loop → ganho de fade da voz → ganho de "duck" comum → canal `music`.
  - Trocar de faixa faz crossfade (0,8 s por padrão); a mesma faixa não recomeça.
  - A voz que saiu é solta pelo relógio do contexto, na próxima chamada ao mixer. O pacote não usa `setTimeout`.
  - O "duck" desce em 50 ms e volta no tempo pedido: a partida pede −6 dB e 0,8 s em cada explosão audível
    (arte-ux §10.4).
- **No jogo:** `MENU_MUSIC` (`sound-bank.ts`) é o caminho lógico da faixa do menu. É **`null` até o Erick aprovar o
  download** da faixa CC0 (#63); aí vira `music/menu.mp3`, sob demanda no size-check (`assets/music/`).
  - Carrega depois dos efeitos.
  - O `step` liga e desliga pela regra `wantsMusic`: toca nos menus e no resultado (`Scene.wantsMusic`); na
    partida, só com "Música na partida" (GDD §5.10).
- **Escolhas (revisáveis):** o fade de 0,8 s e a música voltando no resultado com a mesma faixa do menu. As vinhetas
  de vitória e derrota tocam no canal da música.

### 12.48 Fase 7d: a música do menu (09/11/2026)

- **Faixa:** "Toy Soldiers", de Zane Little Music (CC0), baixada com o OK do Erick. O original (6,2 MB) fica em
  `local/audio-originais/`, fora do git, por ser provisório (#38); o SHA-256 na tabela confere o arquivo.
- **Loop:** `tools/audioconv --musica` (`assets-src/audio/music.json`).
  - Trecho: 48 compassos a 135 BPM (o compasso tem exatamente 78.400 amostras a 44,1 kHz) a partir de uma cabeça de
    compasso. O trecho saiu de `local/m2/achar-loop.ts`: a emenda de 48 compassos com a música mais parecida dos dois
    lados (0,885 depois e 0,716 antes, em energia por faixa).
  - Emenda: o começo do loop é misturado, em 0,1 s de crossfade **linear**, com o que vinha depois do fim no original.
    A curva de potência igual somava até +3 dB, porque os dois lados são o mesmo trecho; o teste pegou.
  - Codificação: MP3 estéreo a 96 kbps (1,0 MB, sob demanda) com **folga circular** de 4 quadros de cada lado (o fim
    do loop antes, o começo depois). Sem ela, o MP3 borrava os primeiros e os últimos milissegundos e a volta dava um
    salto de 0,44 (o passo médio da onda é 0,02); com ela, o salto fica no nível da própria música.
- **Manifesto `loop@1`** (`format/audio-loop.ts`, `music/menu.json`): `loopStartS` (o atraso do decodificador mais a
  folga, medido decodificando o próprio MP3 no Edge: 0,139 s) e `loopS` (85,333 s). O jogo lê o manifesto, decodifica
  o MP3 e o mixer recorta (`Mixer.crop`, um buffer novo pelo `createBuffer`).
- **Mono:** com a saída mono ligada, a música troca em crossfade para uma versão mono, feita na hora e solta quando o
  mono desliga.
- **Memória:** 85 s estéreo a 48 kHz decodificados dão ~33 MB (tecnico.md §12 previa ~35 MB).
- **Medido no Edge:** a música começa 0,2–0,5 s depois do primeiro gesto no título e para na partida.
- **Risco:** o atraso foi medido no decodificador do Edge. Outro decodificador (o FFmpeg do nx.js) pode errar a emenda
  por alguns milissegundos; isso se confere no Switch, na fase 8.

### 12.49 Teste do sofá no Switch (09/11/2026, antes do M3)

Pedido do Erick, para jogar com amigos no console antes do M3. Fica atrás do `platform.id === 'switch'`; o M3 troca
pela tela "aperte A" (`input/local-players.ts`, que segue sem uso).

- **Quem joga:** no `requestScene` do JOGAR, `sofaPads()` lê o `describeControllers` e pega os controles completos
  (par de Joy-Con, Pro ou portátil), em ordem de índice, até 4. O índice do nx.js é o número do controle (o 0 junta o
  jogador 1 e o portátil). Com 2 ou mais, o jogador 1 fica no menor índice e os outros vão em
  `SceneRequest.localPads`. O Bobo Training e a calibração ficam de fora.
- **Cena:** `views` e `humans` passam a ser `1 + localPads.length`. O perfil sai pelo número de vistas
  (`switch34p` com 3–4); a receita segue com `humans: 'all'` (TDM: todos no time 0; FFA: cada um por si).
- **Partida:** um `InputMapper` por jogador extra, preso ao controle dele, com perfil de controle e assistência de mira
  próprios (`aimAssistBefore`/`aimAssistAfter` agora recebem mapeador, controlador e estado). Com extras, o jogador 1
  não segue mais o último dispositivo usado. A câmera e o ADS de cada vista leem o mapeador do controlador dela
  (`mapperOf`). Qualquer `+` pausa e retoma; qualquer um abre o placar.
- **Fica só no jogador 1:** a 3ª pessoa, o radial da arma na morte (os outros renascem com a primária padrão), a
  calibração, as dicas, o fantasma do toque, a vibração e as estatísticas da partida.
- **Conferido:** no Edge, com 3 controles falsos (`local/m2/capturar-sofa.ts`, liberando a web de propósito numa
  edição temporária), aparecem 3 vistas mais o quadrante do placar; o jogador 2 anda, o 3 gira, o Start do 3 pausa e
  retoma. No Eden, o NRO sobe até o menu (1,5 s), carrega os sons e a música, e um bench de 3 vistas com 12 bots roda
  sem erro (`switch34p`). O caminho dos 3 controles de verdade só se confere no console.

### 12.50 Fase 8a: o visual dos bots pelo nome (09/11/2026)

- `botLookIndices(names, looks)` (`game/scene/figures.ts`): o look de cada controlador na rotação dos bots é
  `(fnv1a32String(nome) + k) % looks`, com `k` = quantas vezes o mesmo nome já apareceu antes na partida. Um bot da
  Oficina com nome próprio veste sempre o mesmo look; os bots de fábrica repetidos andam na rotação a partir do look
  do nome deles.
- O humano 0 continua com o Meu Bobo. No teste do sofá, os jogadores 2–4 vestem o look de "Jogador N".
- Só cosmético: o golden e o balance não mudam.

### 12.51 Fase 8b: a qualidade na primeira abertura (09/11/2026)

- **`format/quality.ts`:** `QUALITY_TABLE` (arte-ux.md §1.12 sem a escala dinâmica, que fica para a rodada de
  otimização da #60):

  | Nível | Teto do DPR | Escala | Detritos |
  |---|---|---|---|
  | Alta | o do perfil | 1 | 500 |
  | Média | 1,5 | 1 | 200 |
  | Leve | 1 | 0,85 | 200 |

  - `qualityKnobs(perfil, nível)` nunca passa do perfil; no Switch a resolução não muda (720p fixo).
  - `guessQuality`: software ou GPU da `WEAK_GPU_PATTERNS` (versão 1: Mali G31–G68, Adreno até a 612, PowerVR, Intel
    HD/GMA) dá Leve. Poucos núcleos ou pouca memória (celular ≤ 4, PC ≤ 2) também dá Leve. No celular, o resto fica
    Média. No PC, a integrada (Intel sem Arc, Radeon Graphics, Vega) fica Média e a dedicada fica Alta.
  - `effectiveQuality`: o escolhido pelo jogador; senão o automático; senão o padrão da família.
- **`settings@1`** ganhou `video.autoQuality` (`none`, `low`, `medium` ou `high`). O campo é aditivo: save sem
  ele abre como `none` e sem aviso, então não precisou de migração.
- **Contrato:** `GraphicsSurface.setResolution?(maxPixelRatio, renderScale)` (opcional). A web refaz o drawing
  buffer e avisa o `onResize`; o Switch não implementa.
- **`game`:**
  - `pickAutoQuality` roda no 1º frame do menu se ainda não houve escolha, lendo o `collectReport` (GPU, `cores`,
    `deviceMemoryGb`).
  - `applyQuality` aplica a resolução sempre que o save muda. O bench fica fora: mede com a resolução que pediu.
- **Partida:**
  - Os detritos vêm de `qualityKnobs`; o bench continua no teto do perfil.
  - A sonda (`QUALITY_PROBE`) conta os quadros dos primeiros 10 s depois da contagem. Quadro lento é acima de 1,5×
    o alvo do perfil (ou do limite de 30 quadros). Com mais de 10% lentos, baixa `autoQuality` um nível.
  - A sonda roda em toda partida da Automática fora do Switch (tecnico.md §17.3).
- **Medido no Edge headless (Intel UHD):** a Automática deu Média; o Leve levou o buffer de 1280×720 para 1088×612;
  numa partida, 0 de 601 quadros lentos, então a Média se manteve (`local/m2/capturar-qualidade.ts` e
  `conferir-sonda-qualidade.ts`).

### 12.52 Fase 8c: o service worker (09/11/2026)

Escrito à mão, sem o vite-plugin-pwa do tecnico.md §19.1 (seria dependência nova, regra 22).

- **Build:** o plugin `boboforces:service-worker` (`vite.config.ts`, `enforce: 'post'`, só no build) grava `sw.js`
  na raiz do `dist` (`scripts/service-worker.ts`).
  - A versão é o sha256 do código do worker mais o nome e o conteúdo de cada arquivo do build. Mudou um byte, o
    `sw.js` muda e o navegador instala a versão nova.
  - O precache (`precacheList`) leva o `./` (o index) e todo o `dist`, menos a música (1 MB, sob demanda: entra no
    cache quando toca), o `/bench/`, o próprio `sw.js` e os `.map`. Hoje são 59 arquivos.
- **Worker:**
  - Um cache por versão, `boboforces-<versão>`. Na ativação, apaga só os caches `boboforces-` antigos, porque a
    origem é dividida com o gamebobo (tecnico.md §15).
  - Tudo do escopo é servido do cache primeiro (cache-first). A navegação para o index, com ou sem query, responde com
    o `./`; o resto busca pelo próprio pedido, com `ignoreVary`.
  - O `ignoreVary` é necessário porque o import dinâmico do chunk da cena manda `Origin` e um `Vary: Origin` do
    servidor fazia o cache errar: o `vite preview` reprovou o "sem rede" assim.
  - No install, os arquivos com hash vêm do cache HTTP; os sem hash (`assets/<lógico>`, o index) revalidam
    (`no-cache`), para a versão nova nunca guardar um arquivo velho.
  - A versão nova fica em espera até receber `boboforces:apply-update`.
- **Contrato:** `Platform.updates?: UpdateService` (`ready` e `apply()`), opcional. Ausente no Switch, no
  `npm run dev`, no `?bench` e na prévia do título do Switch. O `main.ts` liga com `import.meta.env.PROD`.
- **Página** (`platform/updates.ts`):
  - Registra 4 s depois do `load`, para o precache não disputar a banda do menu, e procura versão nova a cada 30 min.
  - Só conta como atualização se a página já tinha controlador; na 1ª visita é a instalação.
  - O `apply` manda a mensagem. No `controllerchange`, grava o save (`storage.flush`) e recarrega.
- **Jogo:** no `step`, com a tela no título e `updates.ready`, chama `apply()`. A tela de Novidades (fase 4g) aparece
  no boot seguinte se a versão do `version.json` mudou.
- **Conferido** (`local/m2/conferir-sw.ts`, `vite preview` + Edge):
  - 1ª visita instala 59 arquivos; a 2ª é controlada.
  - Sem rede, o título abre e a partida começa.
  - Com um `sw.js` novo no disco, a versão nova espera durante a partida; ao sair para o título, a página recarrega
    nela e sobra 1 cache.
  - `smoke:web` ok. Menu em 345,7 de 350 KB (fases 8a–8c e o teste do sofá somam 1,7 KB).

### 12.53 Teclado no Switch e mira pelas setas (#73, 09/11/2026)

Pedido do Erick: mouse e teclado no Switch. **Mouse não dá:** o runtime do nx.js 1.0.0-beta.7 só liga do HID o teclado,
a tela de toque e a vibração (`hidGetKeyboardStates`, `hidGetTouchScreenStates`); não há leitura de mouse em nenhuma
versão publicada nem no código do repositório. O teclado USB já chegava ao jogo pelo `keydown`/`keyup` (casca do M0).

- **Contrato (input):** `ControlProfile.lookKeys` (direções `LOOK_DIRECTIONS`: left, right, up, down) e
  `keyLookRate` (rad/s, padrão 2,4). O mapeador gira a mira pelas teclas como um stick digital: começa em 35% e chega
  ao máximo em 0,3 s segurando (`KEY_LOOK_RAMP`), com a sensibilidade, o Y invertido, o ADS e a fricção da assistência
  valendo igual. A sensibilidade dos Ajustes multiplica o `keyLookRate` também.
- **Perfil do teclado:** as **setas miram** em todo lugar (no PC é acessibilidade; nada do jogo usava as setas).
  `createKeyboardMouseProfile({ mouse: false })` é o teclado sem mouse (`keyboard.noMouse`): atira no **Ctrl
  direito** ou no **F**, mira (ADS) no **Shift direito** ou no **Z**, corre no Shift esquerdo, aviso no N e troca de arma
  no ponto e na vírgula. Ali não há navegador para o Ctrl+W fechar a aba.
- **Jogo:** sem `platform.features.keyboardMouse` (o Switch), a partida usa o perfil sem mouse com a **assistência de
  mira do controle** (o nível salvo do controle); a aba Botões dos Ajustes mostra esses botões e não avisa do Ctrl
  (`settingsRows`/`rebindSettings` com `mouse = false`). O dispositivo segue o último usado, como no PC: apertou
  uma tecla, o jogador 1 passa para o teclado; mexeu no controle, volta.
- **Fora:** no teste do sofá o teclado não vira jogador (a tela "aperte A" do M3 resolve, com o teclado contando como 1
  slot, como na tabela do DECISOES).
- **Conferido:** testes do mapeador e da aba Botões; na web, as setas giram a mira na partida
  (`local/m2/conferir-setas.ts`). No Eden não dá: o teclado USB emulado está desligado na config do Erick (não
  mexemos nela); o console decide.

## 13. M3: Sofá e Bobo Zombies (a partir de 09/11/2026)

Plano em `docs/PLANO_M3.md`. As escolhas abaixo são decisões menores revisáveis.

### 13.1 Fase 1a: assentos na partida (09/11/2026)

- **Contrato:** `SceneRequest.seats?: readonly LocalSeat[]` (`game/src/scene/seats.ts`) no lugar do `localPads` do
  teste do sofá. `LocalSeat` = dispositivo (`DeviceBinding`: controle ou teclado) e lado (0 = com o P1, 1 = contra).
  Com 2 ou mais assentos, cada jogador fica preso ao seu dispositivo, o P1 também.
- **O P1 é sempre o controlador 0 e joga no time 0**, porque o resultado, as estatísticas e o Nêmesis falam
  com ele. Quem escolhe "contra" vai para o time 1. Assim a sim não muda: `expandRecipe` já põe os humanos do time 0
  primeiro, e `seatRecipe` devolve o controlador de cada assento (`SceneRecipe.seatControllers`).
- **Os times mantêm o tamanho:** os presets são feitos para 1 humano no time com `humans: 'all'`; cada humano a mais
  toma o lugar de um bot do próprio time, cortado do fim da lista (no FFA, de qualquer bot). No treino os alvos ficam.
- **Partida:** um mapeador por assento (`localMappers`, o 0 é o P1) e `seatOfController` para achar o mapeador de um
  controlador; a vista `k` segue o controlador do assento `k`.
- **Switch:** continua automático (um assento por controle completo, todos com o P1) até a tela "Jogar no sofá" (1b).
- **Conferido:** `seats.test.ts`; no Edge, 3 controles falsos com o P2 contra (portão da web aberto só durante o
  teste): o P2 joga no time azul, os outros dois no laranja, e o Start do P3 pausa.

### 13.2 Fase 1b: a tela "Jogar no sofá" (09/11/2026)

- **Onde:** no menu principal, depois de Modos (o JOGAR do título continua solo: quem pega outro controle não vira P2
  sem querer). No Switch o teste do sofá automático saiu; o caminho é o mesmo (Mudar → Jogar no sofá).
- **Quem é o P1:** o dispositivo que abriu a tela (`menuInput.lastDevice`). Ele passa a ser o **dono dos menus**
  (`MenuInput.setOwner`): só ele navega até o sofá acabar. Os outros entram pelo `LocalPlayers` do M0 (A, botão da
  direita ou Start no controle; Enter ou Espaço no teclado), trocam o próprio lado com esquerda e direita e saem com o
  voltar, lidos por dispositivo (`MenuInput.pressedBy`).
- **Lado:** só nos presets de times (TDM): "Com o P1" ou "Contra o P1" (a 1a põe o "contra" no time 1).
- **Partida:** o P1 escolhe entre o último preset (o do JOGAR) e os de fábrica; Começar (ou o Start dele) joga com os
  assentos. Sair da partida volta para a tela do sofá com os mesmos jogadores; Voltar fecha o sofá. Mudar regras e
  Abrir Laboratório também fecham o sofá (as telas de edição são do P1 sozinho).
- **UI:** `couchScreen` (`ui/screens/couch.ts`), 4 cartões com o símbolo e a cor do jogador. `BoxNode.icon`
  desenha o símbolo do HUD (▲ ● ■ ◆) numa caixa, sem glifo novo no atlas (que está cheio).
- **Tamanho:** o menu foi a 348,3 de 350 KB (+2,6 KB). A próxima tela de menu pede antes o chunk preguiçoso das telas de
  edição (pendência do M2).
- **Conferido:** `menu-input.test`, `couch.test`, o teste do fluxo no `game.test` (entra, lado, sai, Começar, volta
  da partida) e no Edge (`local/m3/capturar-sofa-tela.ts`): teclado como P1, o controle 2 contra e o 3 com o P1, e a
  partida em 3 vistas com o P2 no time azul.

### 13.3 Fase 1c: entrar no meio, sair e controle desconectado (09/11/2026)

- **Só nas partidas da tela do sofá** (mesmo com 1 jogador): lá o P1 fica preso ao dispositivo dele. Na partida solo do
  JOGAR, apertar um controle passa esse controle para o P1 (como desde o M0), então segurar A nele não pode significar
  "entrar".
- **Entrar no meio:** segurar o confirmar (A) por 1 s num controle livre, ou o Enter com o teclado livre. O jogador
  assume um bot do time com menos humanos locais (no FFA, o primeiro bot livre) e ganha uma vista; o layout da HUD é
  refeito. Pega o menor número de jogador livre (P2 a P4). A sim não muda: o controlador continua sendo de bot, e o
  driver escreve o quadro do jogador nele antes da IA.
- **Contrato (ai):** `BotDirector.setHumanControlled(controller, human)`: enquanto um jogador pilota, o cérebro não
  pensa. `BotDirectorConfig.standby`: os humanos 2–4 do sofá ganham um cérebro de reserva (Normal Bob do time,
  `fork('standby', c)`, fora do `botCount`), que começa pilotado. **Sair = devolver o controlador**: o bot assumido
  volta para a IA dele, e o humano do sofá passa para a reserva. Os bots da receita, o golden e o balance não mudam.
- **Contrato (game):** `LocalDriver.setHumanControlled` (avisa o diretor e escreve o quadro do bot assumido com os
  humanos, antes da IA).
- **Pausa de quem apertou:** o + do P2–P4 pausa e passa os menus para o dispositivo dele (`MenuInput.setOwner`): a
  pausa mostra o jogador e só Continuar e **Sair do sofá**. Sair: um bot assume, a vista some e os outros mantêm a cor e
  o símbolo (`ViewSlot.seat`). Ao continuar, os menus voltam para o P1.
- **Controle desconectado:** pausa, avisa "Controle do P2 desconectado" na pausa e guarda o assento. Voltou no mesmo
  índice: segue; voltou em outro índice (mesmo id): o mapeador passa a ler o índice novo.
- **Fora (para depois):** quem entra no meio aparece no placar e no kill feed com o nome do bot; o resultado e as
  estatísticas contam os humanos do começo da partida.
- **Conferido:** teste da reserva no `director.test`; no `game.test`, o controle 3 entra no meio, pausa, sai, e o do
  P2 cai e volta; no Edge (`local/m3/capturar-entrar-meio.ts`): o P1 sozinho, o controle entra como P2 no time azul
  (o sem humanos), pausa com a pausa dele e sai.

### 13.4 Fase 1d: as vistas do sofá (09/11/2026)

- **Identificação:** a borda e o símbolo na cor do jogador em cada vista já existiam (M1). O **anel no chão** virou um
  **marcador em cima da cabeça**: nas vistas dos colegas de time, o jogador local aparece com o símbolo dele (▲ ● ■ ◆)
  na cor dele, a qualquer distância, no lugar do chevron do time (`HudModel.markerSeat`). Escolha minha: o anel pedia
  um caminho novo de desenho no render (teto de 7 programas); o marcador usa a HUD. No versus, o adversário local não
  ganha marcador (como os bots inimigos).
- **Radial da arma para todos:** a tela de morte de cada vista local mostra o radial e lê o mapeador daquele jogador; a
  escolha fica por jogador (`seatPrimary`, pelo número do jogador) e vai no `InputFrame.primary` dele.
- **2 jogadores lado a lado:** `settings.video.split2` (`stacked` padrão, `sideBySide`), linha "Sofá com 2" em
  Ajustes → Vídeo; a HUD já sabia (`HudScreenOptions.vertical`). A troca no meio da partida refaz o layout. A arma na
  mão usa a escala do 3–4P na vista estreita.
- **Fica para depois:** o minimapa no 4º quadrante (com 3 jogadores, hoje o placar e o relógio); entra com a Base
  Abandonada (fase 5), onde a planta do mapa faz mais diferença.
- **Conferido:** teste da HUD (marcador do jogador) e do `settings@1`; no Edge (`local/m3/capturar-lado-a-lado.ts`):
  Ajustes → Vídeo → Lado a lado e a partida de 2 dividida ao meio.

### 13.5 As telas de edição fora do menu (09/11/2026)

- **Por quê:** o menu estava em 348,6 de 350 KB e o M3 ainda tem telas pela frente.
- **Como:** `@boboforces/game/editors` (`editors.ts`) junta a Partida personalizada, o Laboratório e a Oficina (as
  linhas, os passos e as três telas da UI). O jogo recebe o módulo por `GameDeps.loadEditors` (regra 15: o `import()`
  fica no `apps/web`; o Switch e os testes ligam direto) e o pede logo depois do menu pronto, junto com os sons. Abrir
  uma dessas telas antes de ele chegar guarda o pedido e abre no primeiro frame depois (`withEditors`). Salvar o preset
  pelo resultado também espera o módulo (o nome do preset é dele).
- **Resultado:** menu em 344,3 KB (−4,3 KB); o chunk `editors-*.js` chega depois do menu e entra no precache do service
  worker como os outros. Conferido no `vite preview` (`local/m3/conferir-editors.ts`): o chunk chega depois do título e
  as duas telas abrem.

### 13.6 Fase 1e: por jogador (09/11/2026)

- **Ajuste do P2 ao P4:** `settings.couch.p2..p4` (sensibilidade 0,3–3× em passos de 0,1 e Y invertido), mudado na
  tela do sofá pelo controle de cada um (ombros: mira; botão de cima: inverte o Y) e mostrado no cartão ("Mira 1,2× ·
  Y invertido"). Fica guardado por número de jogador. Na partida, o perfil do jogador é o do dispositivo com a mira e o
  Y dele (`seatProfile`); o P1 continua com os Controles dos Ajustes. Nome e cor seguem fixos por número (P2 ●
  ciano…); o visual próprio de cada jogador fica para quando o Meu Bobo tiver perfis.
- **Vibração:** `settings.accessibility.vibration` (ligada por padrão; Ajustes → Acessibilidade). Vibra o controle do
  jogador ao levar dano (força pelo dano, 120 ms, no máximo 1 a cada 120 ms), ao morrer (320 ms) e com explosão perto
  (pela distância, 220 ms), por `platform.input.vibrate`, só em controle. Era previsto desde o GDD e não existia.
- **Som:** "os meus sons" (prioridade, sem cooldown) passam a ser os de todos os assentos, inclusive quem entrou no meio
  (`MatchSoundDeps.humans` vira um getter). O ouvinte local mais perto já era da fase 7b do M2.
- **Fica para depois:** o volume "meus sons" por jogador (hoje, com 3 ou mais, os seus tocam a 70%, como no M2).
- **Conferido:** `save-docs.test` (padrão, limite e tipo errado), o `game.test` do sofá (o ombro sobe a mira e o botão
  de cima inverte o Y) e no Edge (`local/m3/conferir-vibracao.ts`): o cartão do P2 e 3 vibrações (2 de dano e a da
  morte) em 41 s com o P2 parado no meio dos bots.

### 13.7 Fase 2a: o Bobo Zombies na sim, modo e ondas (10/11/2026)

- **Receita (format):** `MatchRecipe.zombies` (`ZombiesRules`): `waves` só 5, 10 ou 0 (sem fim), `quantity` 0,5–3,
  `hpMul` 0,25–5, `specials`, `bosses`, `economy` 0,5–3 e `selfRevives` −1–9; ausente = `ZOMBIES_DEFAULTS`
  (Curta, 10 ondas). O id `mode:zombies` já estava registrado desde a fase 1.
- **Sim:** `mode: 'zombies'` liga `SimContext.zombiesMode`. O `SimConfig.zombies` vira o **pool** (o `game` passa o
  teto do aparelho; sem ele, 24): os zumbis começam fora de jogo (mortos, sem contagem de renascer). O **diretor de
  ondas** (`systems/zombies.ts`) ocupa o passo 8 da ordem fixa, que estava vago:
  - intervalo de 5 s antes da 1ª onda e de 10 s entre ondas; ao abrir a onda, os bobos mortos voltam;
  - um zumbi a cada 0,6 s enquanto a onda tem zumbis por soltar e o pool tem lugar; total, vida e quem corre pelas
    fórmulas do GDD (`zombiesInWave`, `zombieWaveHp`, `runnerChance`); o que corre usa
    `MOVEMENT_ZOMBIE_RUNNER` (5,2 m/s, mais que o andar do bobo, `SimState.zombieType`);
  - o zumbi nasce num ponto sem time do mapa, sorteado entre os que ficam a 12 m ou mais de todo bobo vivo (senão o
    mais longe); o `pickSpawn` do M1 não serve: sorteia entre os 3 mais longe, o que pode cair em cima dos bobos;
  - o último zumbi da onda corre e fica marcado (`MatchView.lastZombie`);
  - todos os bobos mortos = derrota; passar da última onda = vitória (`phase: 'ended'`, `winnerTeam` 0 ou −1).
  Os bobos regeneram como no Warfare; quem morre espera a próxima onda (o caído e o reviver são da 2c).
- **Vista e eventos:** `MatchView.zombieWave`, `zombiesLeft`, `zombieRestTicks` (−1 no meio da onda) e `lastZombie`;
  `SimView.zombieType`; evento `wave` (`start`/`clear`).
- **Snapshot 8:** o diretor, o `rng` dos zumbis (`fork('zombies')`) e o `zombieType` entram no snapshot e no hash
  **só no Bobo Zombies** (`SimState.zombieFields`): o golden dos outros modos não mudou.
- **Conferido:** `zombies.test` (as fórmulas; o pool fora de jogo e a 1ª onda; vitória em 5 ondas com zumbis que
  caem no vazio; derrota com os zumbis dirigidos à mão, porque a sim não tem a IA; o último zumbi corre e é marcado;
  o snapshot vai e volta) e o bloco no `match-recipe.test`.

### 13.8 Fase 2b: os pontos do Bobo Zombies (10/11/2026)

- `SimState.points` (só no Bobo Zombies, junto do `zombieType` no snapshot e no hash) e `SimView.points`. Cada bobo
  começa com 500 (escolha minha: o GDD não diz), ganha 10 por acerto que tira vida de um zumbi e o bônus do abate: 60,
  100 na cabeça, 130 de faca (`ZOMBIE_POINTS`). Tudo × a `economy` da receita, arredondado. O conserto de tábua, os
  pontos em dobro e as compras chegam com as barricadas e a economia (fases 3 e 4).
- Conferido no `zombies.test`: a soma bate com os acertos e os abates do humano, e a economia 2× dobra o que se ganhou.

### 13.9 Fase 2c: caído e reviver (10/11/2026)

- **Cair:** no Bobo Zombies, o golpe que mataria um bobo derruba (`ENTITY_FLAG.downed`, `knockDown`): rasteja a 1 m/s
  (`MOVEMENT_DOWNED`, sem pulo nem escalada, sempre agachado), só com a pistola (o slot 1; só atirar, mirar e recarregar)
  e não toma dano. O vazio continua matando na hora.
- **Levantar:** o colega de pé do mesmo time mais perto, a até 1,5 m, segurando o usar enche o reviver em 3 s
  (trocar de quem levanta recomeça; enquanto alguém levanta, o sangramento para). Volta com metade da vida (escolha
  minha). Sem ninguém de pé para ajudar na hora da queda, gasta um "levanta sozinho" (`ZombiesRules.selfRevives`,
  3 por padrão, −1 sem limite) e volta em 4 s (escolha minha). Senão sangra 30 s e morre: o golpe final sai pela fila de
  dano com a arma `WEAPON_BLEED_OUT` (253), sem matador, e o bobo espera a próxima onda.
- **Derrota:** ninguém de pé e nenhum "levanta sozinho" a caminho.
- **Estado (só no Bobo Zombies):** `downTicks`, `selfUp`, `reviveTicks`, `reviver` e `WaveState.selfRevivesLeft`;
  vista: os mesmos campos, `MatchView.selfRevivesLeft`; evento `down` (`down`, `revive`, `selfRevive`).
- **Para a fase 3:** a IA dos zumbis ainda bate no caído (ele não toma dano, mas o zumbi perde tempo); os zumbis vão
  passar a ignorar quem está no chão.
- **Conferido** (`zombies.test`, com os zumbis dirigidos pelo teste): sozinho, o humano gasta os 3 "levanta sozinho" e
  perde na 4ª queda; com um colega a 1 m segurando o usar, levanta em 3 s com 50 de vida.

### 13.10 Fase 2d: o Bobo Zombies no jogo (10/11/2026)

- **Onde:** um card nos Modos (o 4º, "Bobo Zombies"), que joga a Curta (10 ondas) no Construto, só os humanos contra
  as ondas. O Construto ganhou `zombies` nos modos do `.bfmap` e do `MAP_MODES` até a Base Abandonada chegar (fase 5).
  Pelo sofá também funciona: o preset tem um time só, então ninguém escolhe lado.
- **Pool:** o teto de zumbis do aparelho (`PlatformProfile.maxZombies`: 60 no PC, 40 no PC dividido, 24 no celular,
  30/24 no Switch), passado ao driver como `zombies`. A IA dos zumbis é a do M1 (persegue pela navegação e bate).
- **HUD:** a linha do Bobo Training no lugar do placar vira "Onda 3 · 12 zumbis", "Onda 4 em 7 s" ou "Onda 3 · o
  último!"; a plaquinha do alto mostra PONTOS (em âmbar) e ABATES; caído, uma plaquinha abaixo da retícula mostra
  CAÍDO e os segundos (vermelho), LEVANTANDO e a porcentagem, ou LEVANTANDO SOZINHO (verde); morto, "Volta na próxima
  onda" no lugar do "Renascendo".
- **Resultado:** vitória ou derrota (sem empate), "Sobreviveram às 10 ondas!" ou "Caíram na onda 7", e "Onda N" no
  lugar do placar. Os botões do Warfare continuam (nível dos bots, Mudar regras); Mudar regras leva aos Modos, porque a
  Partida personalizada ainda não sabe o Zombies (fase 6).
- **Conferido** no Edge (`local/m3/capturar-zombies.ts`): o card abre a partida, a onda 1 solta 10 zumbis, o jogador
  parado cai, gasta os 3 "levanta sozinho" e perde ("Caíram na onda 1").

### 13.11 Fase 2e: o golden do Bobo Zombies e o robô das ondas (10/11/2026)

- **Golden do modo** (`golden.test.ts`): 4 bots Normal de apoio, sem humanos, no Construto real, pool de 24, semente
  42, até 7.200 ticks: `eea4c1c8` (os bots caem na onda 3, com 32 abates e 7 quedas). O golden do Warfare não mudou.
- **Robô das ondas** (`local/m3/robo-ondas.ts`, fora do CI): partidas sem tela do modo em várias sementes. Antes da IA
  de apoio (reviver e fugir das ondas, fase 3): 4 bots Normal chegam em média à **onda 3,7** (3 a 5, sementes 1–6;
  36 a 80 abates); 1 bot chega à **onda 2** (sementes 1–4). Cada partida leva 0,1–0,5 s sem tela. É a régua para a
  fase 3: com os zumbis ignorando os caídos e os bots revivendo e recuando, a média tem que subir.

### 13.12 Fase 3a: caídos e bots de apoio (10/11/2026)

- **Zumbi:** quem está caído não é presa (`nearestPrey` e a validade do alvo pulam `ENTITY_FLAG.downed`): ele vai
  atrás de quem está de pé. Antes, o zumbi perdia tempo batendo em quem estava caído e imune, o que protegia o time sem
  querer.
- **Bot de apoio** (`AiContext.zombiesMode`): sem zumbi à vista a menos de 4 m, vai até o colega caído mais perto
  (até 30 m, que não esteja levantando sozinho) e, a 1,1 m, olha para ele e segura o usar (`AI_SUPPORT`); com zumbi a
  menos de 6 m, recua atirando, sem correr. Nada disso vale fora do Bobo Zombies (o golden do Warfare não mudou).
- **Medido** (`local/m3/robo-ondas.ts`, 4 bots Normal, sementes 1–6): a onda média foi de 3,7 (fase 2e) para **4,3**
  (3 a 5). Só ignorar os caídos derrubava para 3,3; recuar atirando é o que mais pesa (0 a 3 colegas levantados por
  partida). Golden do modo: `5a793de3`.

### 13.13 Fase 3b: especiais e o chefão (10/11/2026)

- **Tipos** (`ZOMBIE_TYPE`, `ZOMBIE_KINDS`): além do que anda e do que corre, o **Sprinter** (6,4 m/s, metade da vida,
  golpe 20), o **Chonker** (1,3×, 2,7 m/s, 1,6× a vida, golpe 30; ao morrer explode em gosma: 40 de dano em 3 m, que
  não sai no vazio), o **Spitter** (cospe um projétil de 12 m/s, 20 de dano, a cada 3 s, de 4 a 15 m) e o **Mega Bobo**
  (1,8×, 2,7 m/s, 3000 × humanos de vida, golpe 60 com 1,8 m de alcance). Os números dos especiais são escolhas minhas.
- **Quando:** o Sprinter da onda 3 (8% por zumbi), o Chonker da 4 (7%), o Spitter da 6 (7%) e o chefão uma vez a cada
  5 ondas, o primeiro a sair, a mais no total; os liga/desliga `specials` e `bosses` da receita valem.
- **Escala do corpo** (`SimState.bodyScale`, só no snapshot e no hash do Bobo Zombies): a hitbox cresce em volta dos
  pés sem montar caixas novas (`FigureHitCache.testEntity` leva o raio para o espaço do corpo em tamanho 1; o `t` do
  acerto continua o do mundo) e o render desenha na mesma escala (`ActorBuffer.scale`, previsto desde o M1).
- **As "armas" dos zumbis** (`WEAPON_GOO` 9 e `WEAPON_SPIT` 10) ficam fora de `WEAPONS` (não são do jogador: sem nome,
  modelo nem loadout); o `weaponDef` devolve as duas, e o sistema de projéteis serve o cuspe como serve o foguete. O
  cuspe usa o modelo da granada até a arte dos zumbis (fase 5).
- **IA:** o Spitter mira e cospe quando o alvo está de 4 a 15 m (anda mais devagar enquanto isso); os outros
  perseguem como o zumbi do M1, cada um no seu perfil de movimento.
- **Medido:** robô das ondas com 4 bots Normal: onda média **4,0** (4 nas 6 sementes; o Sprinter da onda 3 pesa).
  Golden do modo: `9ee60f97`. Conferido no Edge (com o chefão e os Chonkers forçados na onda 1, numa edição
  temporária): o chefão aparece 1,8× maior e o cuspe voa até o jogador.

### 13.14 Fase 3c: flow field dos zumbis (10/11/2026)

- **No `nav`** (`flow.ts`, `createFlowField`): Dijkstra de várias fontes sobre as ligações ao contrário (CSR invertido
  montado uma vez), com o mesmo custo das ligações do A*. Para cada nó: o próximo nó até a fonte mais perto, a ligação
  (para pular ou agachar) e o custo. Fatiado (`run(budget)` fecha até `budget` nós), buffer duplo (o campo pronto vale
  até o novo terminar) e sem alocação depois de criado. **Alvos** (`addTarget`, os nós dos zumbis): o cálculo para
  quando o último alvo fecha e o custo passa dele mais `FLOW_TARGET_MARGIN` (8 m); os nós que ficaram na fila guardam um
  próximo nó válido. Contrato novo do `nav` (só acrescenta; nada mudou no A*).
- **Na IA** (`ai/flow.ts`, `ZombieFlow`): um campo por diretor (só com zumbis), conferido a cada 0,5 s e refeito só
  quando um bobo de pé andou mais de 2 m desde o último, caiu, levantou ou morreu, ou quando um zumbi ficou fora do
  campo; orçamento por tick = o de nós do A* do perfil (`aiPathNodesPerTick`, 600 a 800; o tecnico.md §8.3 permite até
  3.000 células). O zumbi lê o próximo nó a partir do nó onde está; perto do alvo (4 m, mesma altura) continua indo
  direto, e sem campo pronto, fora da navegação ou sem caminho, volta ao A* do M1. A `NavPathApi` ganhou o
  `createFlowField` opcional: a navegação de teste da sim não tem e os testes antigos seguem no A*.
- **Destravar do zumbi** (`unstuckSystem`): a IA aperta depois de 8 s sem andar 2 m perseguindo (sem bater nem
  cuspir), e a sim leva o zumbi a um ponto de nascer de zumbi com a vida e o tipo que tinha. Achado pelo robô das ondas:
  um Sprinter enroscado na quina de uma cerca, no ar e sem chão para pular, segurava a onda para sempre.
- **Medido** (`local/m3/estresse-flow.ts`, Construto, 4 bots e a horda cheia renascendo, i5-12450H; ver PERF.md §1h):
  com 24 zumbis o flow empata com o A* por zumbi no JIT e ganha um pouco no `--jitless`; com 60, gasta a metade (JIT)
  ou um terço (`--jitless`). Robô das ondas: média **4,0** (igual; os pedidos de A* caíram de ~950 para ~210 por
  partida, os que sobram são dos bots). Golden do modo: `4f85c2b3`.

### 13.15 Fase 3d, parte 1: janelas com barricada e portas pagas na sim, na navegação e na IA (10/11/2026)

- **Entidades com estado** (`sim/map-objects.ts`, `SimMap.barricades` e `SimMap.doors`; até 32 janelas e 16 portas):
  janela = vão no chão (centro nos pés, lado de fora em ±X/±Z, largura; altura padrão 2 m) com 6 tábuas; porta = caixa
  e preço. Tábuas, conserto em andamento, porta aberta e os pontos de conserto da onda vão no snapshot (versão 9) e no
  hash; mapa sem janela nem porta não muda nada (o golden do Warfare é o mesmo).
- **Colisão em dois conjuntos**, montados na criação a partir das props (mesmos índices: o `ImpactEvent.prop` continua
  valendo): o dos bobos (`SimContext.colliders`, também tiros e visão) com as portas fechadas e as janelas (bobo não
  atravessa; tiro e visão passam), e o dos zumbis (`zombieColliders`) com as portas e as tábuas (a janela fecha
  enquanto sobra tábua). Mudar o estado só troca os bits `solid`; o movimento escolhe o conjunto pelo tipo.
- **Navegação:** portões no `nav` (`NavGrid.assignGates` e `setGateBlock`, contrato novo; a navegação de teste da
  sim ignora): a ligação que atravessa a caixa de uma janela ou porta fica presa a ela. Janela: fechada para os bobos (o
  A* dos bots); porta fechada: para todos (o flow field dos zumbis também); comprada: aberta.
- **Regras** (`systems/barricades.ts`, dentro do diretor de ondas; `ZOMBIE_BARRICADES`): o zumbi colado do lado de
  fora arranca 1 tábua a cada 1,5 s (o chefão, todas de uma vez); o bobo de pé do lado de dentro segurando o usar repõe
  1 por segundo, com 10 pontos até 50 por onda; o usar (na borda) a até 1,5 m de uma porta fechada compra, se o bobo tem
  os pontos (senão, o evento `door` `denied`). Eventos novos: `barricade` (`tear`, `break`, `repair`) e
  `door` (`open`, `denied`). O tempo do conserto, os alcances e a caixa (0,2 m de espessura) são escolhas minhas.
- **IA:** o zumbi colado na janela com tábua bate nelas, virado para dentro (não conta como preso); o flow field passa
  pela janela. O bot de apoio, sem colega caído e sem alvo à vista, vai até 0,8 m para dentro da janela com tábua
  faltando mais perto (até 20 m) e segura o usar; aparecendo um zumbi, atira primeiro.
- **Falta (parte 2):** marcadores no `.bfmap` e no `mapc`, desenho das tábuas e das portas, avisos no HUD
  ("Segure para consertar", "Porta: 750") e um mapa de teste com janelas e portas até a Base Abandonada.

### 13.16 Fase 3d, parte 2: o Posto Avançado, o desenho e o aviso no HUD (10/11/2026)

- **Formato** (`map@1`, sem subir a versão): `MapMarkers.barricades` e `paidDoors`, opcionais no JSON da seção MARK
  (um mapa sem nenhuma tem os mesmos bytes: o Construto e o Ringue não mudaram); o validador confere lado de fora, vão
  (0,5 a 4 m), caixa e preço, e os tetos da sim (32 e 16). O `mapc` ganhou `barricade()` e `paidDoor()`, e o
  `simMapFromMarkers` passa os dois para o `SimMap`.
- **Mapa** `posto` (`assets-src/maps/posto.ts`, conteúdo novo `map:posto`; nome provisório "Posto Avançado"): um
  cercado de muro de bloco de 3 m, sem teto, de 20×16 m, com duas salas, 3 janelas de 1 m em cada e uma porta paga de
  750 pontos entre elas; os bobos nascem na sala 1 e os zumbis em 8 pontos fora. Só Bobo Zombies; o card dos Modos
  agora abre nele (o Construto continua nos recentes). 1,9 KB, 2030 nós de navegação, linha de visão de 39,7 m. Os
  vãos de 1 m começam em metro inteiro (o `mapc` recusa corredor desalinhado da grade de navegação).
- **Desenho:** os modelos `zombie-plank` (tábua de 1,06 m) e `zombie-door` (porta de 1×2 m com faixas de aço e
  cadeado), conteúdo novo, no buffer instanciado dos projéteis e das caixinhas (programa 4, sem programa novo; o buffer
  foi de 128 para 384). Uma tábua por fileira de 1 m de vão, de baixo para cima, com a inclinação alternada; a de cima
  some quando o zumbi arranca. A porta some quando é comprada.
- **HUD:** embaixo da mira, "Segure Interagir para consertar" (do lado de dentro, com tábua faltando) ou "Interagir:
  abrir por 750" (perto da porta fechada; o preço em vermelho sem pontos), pelas mesmas regras do `barricadesSystem`.
- **Conferido no Edge** (`local/m3/capturar-zombies.ts`): a porta e as tábuas aparecem; parado na sala 1, os zumbis
  arrancam as tábuas, entram e derrubam o jogador aos 30 s. O aviso do HUD não foi visto (precisa andar até a janela).

### 13.17 Fase 3e: medição e golden da IA do Zombies (10/11/2026)

- **Robô das ondas** (`local/m3/robo-ondas.ts`, agora com `MAPA=posto` e a contagem de tábuas), 4 bots Normal,
  sementes 1–6: no Construto, onda média **4,0** (igual à 3b e à 3c); no Posto Avançado, **4,0** também, com 36 a 63
  tábuas arrancadas e 15 a 33 repostas pelos bots por partida, e partidas mais curtas (128–149 s contra 154–204 s no
  Construto: sala pequena, menos espaço para recuar atirando).
- **Goldens do modo:** Construto `deecab03` (fase 3d) e o novo do Posto, `9e25b203` (onda 3, 38 abates, 5 quedas,
  51 tábuas arrancadas e 33 repostas em 2 min). O do Warfare continua `5ee925a0`.
- **Fecha a fase 3** (a IA do Zombies). O balanço das ondas (os bots param na onda 4) fica para a fase 4, com a
  economia: armas na parede, Caixa Misteriosa e vantagens mudam a conta.

### 13.18 Fase 4a: equipamento do Zombies e armas na parede (10/11/2026)

- **Equipamento:** no Bobo Zombies o humano nasce com a pistola, a faca e 2 granadas, sem a primária (vem da parede
  ou, na 4b, da caixa); os bots de apoio continuam com a primária do loadout (são ajudantes, sem economia). Escolha minha
  (revisável): o GDD lista as compras, mas não o equipamento do começo.
- **Armas na parede** (`systems/shop.ts`, `ZOMBIE_SHOP`; `SimMap.wallBuys`, até 16; estáticas, fora do snapshot):
  ponto na face da parede na altura do chão, lado para onde ela olha, arma e preço. O usar (na borda) a até 1,5 m da
  parede e 0,9 m do centro compra: arma nova vai para o slot da primária, cheia, e direto para a mão; a que o bobo já
  tem recarrega pente e reserva pela metade do preço (só se falta munição). Evento novo `purchase` (`weapon` ou
  `ammo`, `ok` ou `denied`).
- **Mapa:** marcador `wallBuys` no `map@1` (opcional, como as janelas; o validador confere a arma no registro) e
  `wallBuy()` no `mapc`. No Posto: Buzzer (1000) e Door Knocker (900) na sala 1; Rattler (1200) e Lawnmower (1500)
  na sala 2, atrás da porta.
- **Jogo:** o modelo da arma deitado na face da parede a 1,3 m do chão (buffer instanciado); aviso
  "Interagir: Buzzer por 1.000" (ou "munição por 500"), com o preço em vermelho sem pontos. Conferido no Edge.

### 13.19 Fase 4b: a Caixa Misteriosa (10/11/2026)

- **Regras** (`mysteryBoxSystem` em `systems/shop.ts`, `ZOMBIE_BOX`; `SimMap.boxSpots`, até 3, a 1ª é onde ela
  começa): parada, o bobo de pé na frente dela aperta o usar e paga 950 (sem pontos, `denied`); ela gira 4 s e
  sorteia uma primária que ele não tem; oferece por 10 s e só quem pagou pega (vai para a primária, cheia, e para a
  mão); ninguém pegou, fecha. Depois de 4 a 8 usos sorteados (no 1º giro de cada posição), sai o ursinho: devolve os
  950 e a caixa vai para outra posição. O sorteio usa o RNG dos zumbis; o estado (`boxState`, `boxUser`) vai no
  snapshot e no hash. Evento novo `box` (`open`, `denied`, `offer`, `take`, `expire`, `move`). Tempos,
  alcance e a conta do ursinho são escolhas minhas; a arma maravilha entra no sorteio na 4e.
- **Mapa:** marcador `boxSpots` no `map@1` (opcional) e `boxSpot()` no `mapc`. No Posto: começa na sala 1,
  encostada no muro sul; as outras duas ficam na sala 2.
- **Jogo:** modelo novo `mystery-box` (baú escuro com "?" amarelos); girando, as primárias passam em cima dela
  (troca a cada 0,12 s, só desenho) e sobem; oferecendo, a sorteada flutua no alto, mais clara. Avisos
  "Interagir: Caixa Misteriosa por 950" e, para quem pagou, "Interagir: pegar Lawnmower". Sem colisão por enquanto (a
  caixa muda de lugar; o colisor dinâmico fica para a arte da fase 5). Golden do Posto: `9524ad53` (só o hash).

### 13.20 Fase 4c: as vantagens (10/11/2026)

- **Efeitos** (`PERK`, `ZOMBIE_PERKS`; `SimState.perks`, bits por bobo, no snapshot e no hash do Bobo Zombies):
  Chonky Cola, vida máxima ×1,5 (`maxHpOf`: regeneração, levantar e o HUD usam ela; comprar já soma os 50);
  Speedy Soda, recarga na metade do tempo; Buddy Brew, quem levanta o colega leva a metade dos 3 s. Cair ou morrer
  perde todas. Preços no Posto: Buddy 1500, Chonky 2500, Speedy 3000 (dentro dos 1500–3000 do GDD; escolhas minhas).
- **Máquinas** (`perkSystem` em `systems/shop.ts`; `SimMap.perkMachines`, até 8): o meio da frente no chão, o
  lado da frente, a vantagem e o preço; o usar (na borda) na frente dela compra (já tem, nada; sem pontos, `purchase`
  `perk` `denied`). A máquina é uma caixa de 1 × 2 × 0,8 m atrás da frente: entra nos dois conjuntos de colisão
  (para tiro e visão também) e é um portão da navegação sempre fechado (os nós que ela ocupa saem do caminho).
- **Mapa:** marcador `perkMachines` no `map@1` (opcional; o validador confere a vantagem) e `perkMachine()` no
  `mapc`. No Posto: Buddy Brew na sala 1; Chonky Cola e Speedy Soda na sala 2.
- **Jogo:** modelos `perk-chonky` (vermelha), `perk-speedy` (verde) e `perk-buddy` (azul), geladeiras de 1 × 2 m
  com a garrafa no painel, um pouco mais claras que a luz do lugar; aviso "Interagir: Chonky Cola por 2.500"; as
  vantagens do jogador em plaquinhas com a inicial (C, S, B) em cima da vida, que vai a 150 com a Chonky Cola.
- **Goldens:** Construto `e8669653` (só o hash); Posto `0e0d586b` (as máquinas ocupam espaço nas salas e a partida
  mudou: onda 3, 31 abates, 8 quedas, derrota antes dos 2 min).

### 13.21 Fase 4d: os drops (10/11/2026)

- **Regras** (`ZOMBIE_DROPS`; tipos novos de pickup em `PICKUP_KIND`, de `maxAmmo` a `carpenter`): o zumbi abatido
  por um bobo (não no vazio nem pela bomba) deixa um drop com chance de 2% (`SimConfig.dropChance`, para testes e
  robô), até 4 por onda; o sorteio (chance e tipo) usa o RNG dos zumbis. O drop cai nos pés do zumbi, fica 30 s (pisca
  nos 3 últimos) e qualquer bobo de pé pega passando por cima. Munição cheia: todo bobo com pente e reserva cheios.
  Bomba: todo zumbi em jogo morre pela fila de dano (`WEAPON_NUKE`, sem dono: sem pontos por abate nem drop) e quem
  pegou ganha 400. Pontos em dobro e insta-kill: 30 s (`WaveState.doubleTicks`/`instaTicks`, no snapshot); o
  insta-kill faz qualquer dano de bobo matar o zumbi, menos o chefão. Carpinteiro: todas as janelas cheias e 200 para
  quem pegou. O evento `pickup` ganhou o `kind`.
- **Jogo:** os drops usam modelos que já existiam (a caixinha, a granada, a faca, a tábua) e um novo, `drop-double`
  (moeda amarela "x2"); flutuam, giram mais rápido e brilham. A linha das ondas do HUD mostra o anúncio do drop pego
  por 2,5 s ("Bomba! · Onda 3 · 12 zumbis") e os tempos ("Pontos em dobro 25 s · Insta-kill 12 s"), refeita só quando
  um número muda. Não conferido no Edge (o drop é raro numa captura; o caminho de desenho é o da caixinha).
- **Goldens:** Construto `8feb69fb` (onda 3, 38 abates, 1 queda) e Posto `088bc2cc` (onda 3, 36 abates, 7 quedas):
  o sorteio dos drops muda as partidas.

### 13.22 Fase 4e: o Desmontador e a medição da economia (10/11/2026)

- **A arma maravilha** (`WEAPON_DESMONTADOR` = 11, `DESMONTADOR`; nome provisório, pergunta I1): fora de
  `WEAPONS`, como a gosma e o cuspe, para só sair da Caixa Misteriosa (não entra em menu, loadout, regra de bot nem
  no registro `weapon:` do Laboratório). Projétil de energia de 45 m/s, 400 de dano direto e na explosão de 2,5 m (mata
  o zumbi até a onda 7 de uma vez), sem dano em quem atira, 6 no pente e 24 de reserva. Na caixa pesa 0,35 contra 1 de
  cada primária (~5% por giro, `ZOMBIE_WONDER_WEIGHT`); o sorteio da caixa passou a ser com peso.
- **Jogo:** modelos `desmontador` (pistola de raio de metal com o tubo de energia verde, os anéis do bocal e as
  aletas; segura como fuzil) e `desmontador-bolt` (o raio em voo, verde-claro); nome e categoria no HUD; o som do
  lançamento é o do foguete bem mais agudo. Não conferido no Edge (sai da caixa só com pontos de sobra).
- **Medido** (robô das ondas, 4 bots Normal, sementes 1–6): Construto **3,8** e Posto **4,0**. Os bots não compram
  nada (a economia é dos humanos; os bots de apoio já nascem com a primária), então só os drops mexem no número. O
  balanço com humanos comprando fica para os testes do Erick e a fase 6.
- **Fecha a fase 4** (a economia do Zombies).

### 13.23 Fase 5a: a Base Abandonada (10/11/2026)

- **Mapa** `base` (`assets-src/maps/base.ts`, conteúdo novo `map:base`; nome provisório, pergunta I1), à noite:
  QG (onde se nasce; 3 janelas, Buzzer e Door Knocker, a caixa começa aqui), Refeitório ao norte (porta de 750; mesas,
  4 janelas, Rattler, Buddy Brew), Pátio a leste (porta de 1000; torre de rádio, caixa d'água, 4 janelas, Peekaboo,
  Speedy Soda), Garagem ao sul (escombros de 1250; jipe, 3 janelas, Lawnmower, Chonky Cola) e uma 2ª porta de 750
  entre o Refeitório e o Pátio (dá a volta). Muros de bloco de 3 m sem teto, lâmpadas no alto dos muros, cerca de
  arame com holofotes nos cantos, galpões de chapa no anel de fora. Os zumbis nascem em 10 pontos fora dos muros.
  3,6 KB, 1936 nós jogáveis, linha de visão de 49,4 m. O card do Bobo Zombies nos Modos agora abre nela.
- **Linha de visão:** o `mapc` exige até 50 m em todo mapa (Switch 3–4P). Com a cerca a 56 m, as diagonais do anel
  de fora passavam de 55 m por mais galpões que eu pusesse; a cerca ficou em x 12..58 e z 10..58 (o anel de 4 a 6 m
  de largura), e duas janelas alinhadas da Garagem saíram (as retas atravessavam a sala de janela a janela).
- **Janela de mão única** (`NavGrid.assignGates(boxes, count, oneWay)`, `linkOutward`): o robô das ondas achou
  zumbis presos dentro de salas fechadas. O flow field usava a sala como atalho (entra por uma janela, sai pela outra),
  mas as tábuas da outra janela só saem por fora. Agora a ligação que sai por uma janela fica fechada para os zumbis:
  sala fechada não é mais caminho. Isso mudou também o golden do Posto (`dcc24861`).
- **Medido:** robô das ondas na Base, 4 bots Normal: onda média **4,0**, partidas de 143 a 166 s (antes da mão única:
  320 a 600 s, com Destravar em ciclo).

### 13.24 Fase 5b: os zumbis por tipo (10/11/2026)

- **Looks** (`FIGURE_PRESETS`, conteúdo novo `skin:zombie-sprinter|chonker|spitter|mega`): a mesma pele verde do comum
  e o pintor de zumbi de sempre (desbota e rasga a roupa; a barriga de gosma é do tipo `chonker`), cada um com a roupa
  e o traço de rosto dele (arte-ux.md §2.8). Sprinter: agasalho vinho, faixa clara na testa, tênis claro, olho caído.
  Chonker: macacão telha, colete amarelo de segurança, boné amarelo (no lugar do capacete de obra: o boneco não tem
  acessório 3D ainda), língua de fora. Spitter: capa de chuva oliva, mullet, boca em "uuuh". Mega Bobo: camuflado
  noturno de oficial, colete marrom, boné escuro, boca costurada (a placa de "chefe" fica para quando houver acessório
  3D). Hashes das skins travados no teste do pintor; prévias em `local/skins/figura-zombie-*.png`
  (`npm run skingen:figuras`).
- **No jogo** (`SceneFiguresInput.zombieKinds`, só no Bobo Zombies): as 4 skins entram logo depois da do comum na
  prioridade do plano de skins; `SceneFigures.zombieFigureOf/zombieSkinOf(type)` dão a do `ZOMBIE_TYPE` (o que anda
  e o que corre são o comum). O zumbi do pool troca de tipo a cada entrada, e o `spawn` resolve o boneco de novo.

### 13.25 Fase 5c: leitura à noite (10/11/2026)

- **Contorno de giz** (modelo novo `chalk-outline`, moldura de 1,25 × 0,5 m com traço de 1 texel): atrás de cada arma
  na parede, encostado nela, um pouco mais claro que a luz do lugar (`luz × 1,3 + 0,3`), como o giz dos jogos do
  gênero. A Caixa Misteriosa ganhou o mesmo tipo de brilho próprio (os "?" leem no escuro).
- **A gosma do Chonker:** a explosão de `WEAPON_GOO` não tem mais bola de fogo: são 4 rajadas de cubinhos verdes
  (`pushDebris`, as cores da gosma da paleta). O raio do Desmontador solta faíscas verdes e claras além da explosão.
- **Orçamento de camadas:** com o giz, os modelos passavam de 32 camadas (o orçamento do M1 para `modelos64`). Os
  modelos pequenos do Bobo Zombies (tábua, moeda x2, raio do Desmontador e giz) passaram a dividir uma camada
  (`createPickupLayers`, criada a cada geração como a de brilho das props): 30 camadas.
- **Conferido no Edge** (Base, nascimento temporário no QG): o giz em volta da Buzzer e a caixa clara no escuro.

### 13.26 Fase 6a: resultado e recordes do Bobo Zombies (10/11/2026)

- **Tela própria** (`zombiesResultScreen` em `game/src/result-screen.ts`): o título com a onda, a configuração
  ("Base Abandonada · 10 ondas · 2 jogadores", mais "regras próprias" quando alguma regra do modo sai do padrão), a
  linha do recorde e uma tabela com os bobos do time 0 (humanos primeiro, na cor do jogador; depois os bots de apoio;
  até 8 linhas): pontos, abates, na cabeça, caídas e quantos levantou. Botões De novo · Mudar regras · Salvar preset ·
  Sair. Sem Nêmesis, prêmios, nível nem "Mais fácil/difícil" (não existe bot adversário no modo).
- **As contas** (`scene/result.ts`): o `MatchStats` ganha `headKills`, `downs` e `revives` (do `kill` com
  `headshot` e do evento `down`: `down` conta para quem caiu, `revive` para quem levantou; levantar sozinho não
  conta); `zombiesRows` monta a tabela.
- **Recorde de onda** (gameplay.md §9: "por mapa e configuração"): `stats@1` ganha `records.zombieWaves` (lista de
  `{ key, wave }`, até 64, do mais antigo ao mais recente; aditivo, sem migração). A chave sai de `zombieRecordKey`
  (format): mapa, duração, quantidade, vida, velocidade, especiais/chefões, economia, "levanta sozinho" e os
  **jogadores locais** (escolha minha, revisável: 4 no sofá não apaga o recorde solo), com os padrões preenchidos.
  Como nos outros recordes, a primeira partida numa configuração só marca a base ("Primeira partida nesta
  configuração"); depois, "Novo recorde! Antes: onda N" em âmbar ou "Recorde nesta configuração: onda N".
- **O Zombies fora dos recordes do Warfare:** a partida do Zombies soma nos totais (partidas, abates, tempo), mas não
  mexe no recorde de abates nem no de sequência (uma onda de zumbis passaria de qualquer partida). Antes desta fase ela
  mexia.
- **Aba Dados:** a linha "Melhor onda no Bobo Zombies: N (mapa)", a maior de todas as configurações.
- **Receita:** `zombies.speed` (0,5–2×; padrão 1) entra no formato agora para a chave do recorde já nascer com ela;
  a sim passa a usar na 6b.

### 13.27 Fase 6b: a Partida personalizada do Bobo Zombies (11/11/2026)

- **A linha Modo** virou um ciclo de 3 (Times → Todos contra todos → Zombies; para trás, o inverso). Entrar no Zombies
  leva para a Base Abandonada (o Posto continua na lista; o Construto também, como mapa de teste), sem tempo nem meta,
  com um time só: os aliados que já tinha viram bots de apoio (até 3). Sair do Zombies para os Times tira o bloco
  `zombies`, vai a um mapa do Warfare e cria 4 adversários do mesmo bot (10 min, 75 abates, como o JOGAR).
- **As abas do Zombies** (`customTabs`/`ZOMBIES_TABS`): Partida (modo, mapa, duração Relâmpago/Curta/Sem fim,
  quantidade, velocidade, vida dos zumbis, especiais, chefão, pontos, "levanta sozinho" e visão), Jogadores (bots de
  apoio 0–3 e qual bot, movimento, dano de queda, câmera), Armas (dano, mira, assistência, recuo, dispersão) e Tela.
  Bots e Modificadores saem (não há bot adversário). A vida, o renascer e a regeneração ficam com o modo (o caído e
  a Chonky Cola).
- **"Mudar regras"** no resultado do Zombies abre esta tela (antes ia aos Modos).
- **`zombies.speed` na sim:** multiplica o andar e o correr de todos os perfis de zumbi (comum, corredor, Sprinter e
  os lentos); em 1× é o mesmo perfil, e os goldens não mudam.
- **Resultado:** no solo, "Caiu na onda N" e "Sobreviveu às N ondas!"; a linha do recorde só fica grande quando o
  recorde cai. Conferido no Edge (`local/m3/capturar-resultado-zombies.ts`, na porta 5174 porque a 5173 era de outro
  projeto aberto).

### 13.28 Fase 6c: presets de fábrica do Bobo Zombies (11/11/2026)

- **Sofá Zombies** (gameplay.md §10.4): Base Abandonada, Curta (10 ondas), 3 bots de apoio Normal Bob. Quem entra pela
  tela do sofá toma o lugar de um bot (`seatRecipe` mantém o tamanho do time), então com 4 humanos não sobra bot.
- **Zombies Relâmpago:** Base Abandonada, 5 ondas, sem bots.
- **Onde aparecem:** nos "Prontos" da Partida Rápida (a lista rola; os 5 cards cabem), na troca de partida da tela do
  sofá e no Surpreenda-me não (ele sorteia só o Warfare).
- **Atalho do Zombies:** o card sem nome mostra o mapa ("Base Abandonada") e a linha "Zombies · 10 ondas" (antes saía
  "0 bots", porque o atalho contava o tamanho do time).

### 13.29 Fase 6d: os sons do Bobo Zombies (11/11/2026)

- **De onde vêm:** 8 arquivos dos mesmos 3 pacotes CC0 da Kenney do M2 (os zips de 09/11, com o mesmo SHA-256: nenhum
  download novo): tábua arrancada e reposta, porta paga, tampa da caixa, sino do começo da onda, "sem pontos", drop
  caindo e a gosma do Chonker. Mais 12 sintetizados em `audio/src/synth-game.ts`: 3 gemidos de zumbi e o rugido do
  Mega Bobo (tabela de onda de 1024 pontos com formantes de "uuuh", tom que cai, tremor e ronco: barato no Switch),
  o cuspe do Spitter, a compra (chiado e dois sininhos), a caixa de música do giro (4 s, freando no fim como roleta),
  o ursinho (corneta que desce), a vantagem (três goles e um arpejo), o drop pego, o fim da onda e o "levantou".
- **Na partida** (`scene/sound.ts`): cada evento do modo toca no lugar dele (janela, porta, caixa, quem comprou);
  quem comprou ou levantou sendo local ouve "na cabeça"; "sem pontos" só para quem tentou; o drop pego e as ondas são
  para todos. O Chonker estoura em gosma no lugar do estrondo. Os gemidos: cada zumbi a cada 3–8 s (sorteio por hash,
  sem `Math.random`), só até 22 m de um ouvinte e no máximo um a cada 0,45 s na partida; o Sprinter mais agudo, o
  Chonker mais grave; o chefão ruge ao chegar e a cada 6–11 s.
- **Medido no Edge** (`local/m3/capturar-som-zombies.ts`, 60 s na Base): 41 MP3 prontos, 230 sons tocados, pico de 10
  vozes (de 24), nenhum roubado, nenhum desconhecido. MP3 do jogo: 142 KB no total (o sino cortado em 1,1 s).
- **Testes:** o banco aceita até 80 sons e 150 KB de MP3 (era 60 e 120 KB de folga); a caixa de música é o único som
  sintetizado acima de 1,6 s.

### 13.30 Fase 6e: a música do Bobo Zombies em 2 camadas (11/11/2026)

- **A regra** (GDD §5.10): música desligada por padrão durante a partida, mas tocando entre as ondas e no resultado;
  o Zombies em 2 camadas pela intensidade. Então: a **calma** toca sempre no intervalo (e na contagem antes da 1ª
  onda); durante a onda, só com "Música na partida", e aí a **horda** entra por cima pelos zumbis a até 15 m dos
  jogadores locais (6 = cheia; piso de 30%; o chefão vivo enche); no resultado volta a música do menu.
- **Mixer** (`setMusicLayer`, no contrato do `audio`): uma 3ª voz de música, a camada, que entra no mesmo ponto do
  loop da faixa tocando (`(agora − início da faixa) mod duração` no `start(0, offset)`) e só muda o ganho depois.
  Trocar ou parar a faixa solta a camada. +1 nó de ganho no grafo.
- **A cena manda na música** (`Scene.ownsMusic`): `scene/zombie-music.ts` (chunk da cena) carrega as 2 faixas
  sob demanda no começo da partida e decide o que toca; o `updateMusic` do núcleo sai cedo enquanto a cena mandar.
- **A trilha provisória** (#38) é minha, composta em código (`tools/audioconv/src/zombie-music.ts`): ré menor,
  100 BPM, 8 compassos (19,2 s). Calma: bordão grave, caixinha de música assombrada, baixo pinçado e um "coração" no
  1 e no 3. Horda: marcha de brinquedo (caixa clara no 2 e no 4, notas fantasma, rufo nos compassos 4 e 8, surdo no
  1) e um ostinato de baixo em colcheias. Gravada por `npm run audioconv -- --zumbis`: mono, 22,05 kHz, 48 kbps,
  115 KB por camada, com a folga circular e o atraso do MP3 medido no Edge (correlação 0,9994 e 1,0000), como a do
  menu. As notas que passam do fim do loop voltam somadas no começo, e o bordão fecha um número inteiro de ciclos:
  a emenda não estala. Fica até o Erick escolher uma CC0 (I3).
- **Conferido no Edge** (`local/m3/capturar-som-zombies.ts`, amostras a cada 2 s): a calma na contagem, nada
  durante a onda com o Ajuste desligado (o padrão), a do menu no resultado. A horda com o Ajuste ligado ficou só nos
  testes.

### 13.31 Fase 6f: medição e rodada 15 (11/11/2026)

- **Rodada 15** (v17 da página das rodadas, `local/m2/montar-pagina-r15.mjs`): seções 66 (resultado), 67 (Partida
  personalizada) e 68 (presets), e os sons e a música do Zombies no topo da seção 54; perguntas L1–L6. Capturas por
  `local/m3/capturar-r15.ts` (duas partidas de verdade até o fim: a primeira marca o recorde, a segunda mostra o
  recorde) e `capturar-personalizada-zombies.ts`; os sons sintetizados por `local/m2/render-sinteticos.ts` e a música
  somada e a emenda por `local/m3/render-musica-zumbis.ts`.
- **Medido:** `npm run check` verde (1.711 testes); menu em 347,7 de 350 KB (era 344,3 no começo da fase 5; os textos
  do Zombies, o banco de sons e a camada do mixer); MP3 do jogo 142 KB; a música do Zombies 2 × 115 KB, sob demanda.
  NRO de 60,2 MB (zip de 24,0 MB) abriu no Eden até o menu em 2.007 ms.

### 13.32 Fase 7a: o minimapa do quadrante livre (11/11/2026)

- **Onde:** na tela dividida de 3, o 4º quadrante (antes só o placar em dobro, e vazio no Zombies) mostra o minimapa;
  o placar e o relógio, quando há, sobem para o alto do quadrante no tamanho normal (`HudSharedModel.spareMap`,
  `hudSpareTopBand`).
- **Como** (`scene/minimap.ts`, só retângulos da UI: nenhum caminho novo no render nem programa de shader): a
  planta sai da grade na 1ª vez que o quadrante aparece: o chão do mapa é a altura mais comum do topo das colunas
  (amostra 1 a cada 4×4), parede é bloco que tapa a vista entre 1 e 1,5 m acima dele, e as paredes se juntam em
  retângulos pelo guloso do mesher (corrida na linha, crescendo para baixo); as props de colisão do mapa com 0,9 m ou
  mais entram por cima (janelas e portas, sem dono, ficam de fora). Teto de 420 retângulos. Base: 40 paredes e 10
  props em 8,4 ms; Construto: 114 e 20 em 15,1 ms (no Edge, uma vez).
- **A cada quadro:** o chão da área de jogo, a planta, as portas pagas fechadas (âmbar), a posição ativa da caixa
  (branco), os zumbis (verde, só no Zombies), os aliados do time dos locais (no FFA e no versus do sofá, ninguém) e
  os jogadores locais na cor de cada um, com contorno e um risquinho para onde olham. Norte para cima, fixo. Sem
  alocar.
- **Conferido no Edge** (`local/m3/capturar-minimapa.ts`, teclado e 2 controles falsos pela tela do sofá): o Sofá
  Zombies na Base e os Times no Construto.

### 13.33 Fase 7b: o bench com 4 vistas e o Bobo Zombies (11/11/2026)

- **Cena nova do bench** (`scene=zombies`, `BenchScene`; a web pela URL e o Switch pelo `bench.json`): o Bobo
  Zombies na Base Abandonada, sem fim, com a luz do mapa (noite; o `timeOfDay` do bench não vale aqui). As vistas
  são bots de apoio Normal com 1000 de vida (a horda se acumula sem derrubar o time; o `bots=` não vale nesta cena) e
  os zumbis vêm 3× mais numerosos e com 5× a vida, para o pool (`zombies=` ou o teto do perfil, 40 no `pcSplit`)
  encher.
- **Relatório:** a linha `zumbis_vivos media= max= pool= onda=` (só no Zombies), contada a cada frame medido.
- **Medido** (PERF §2): na RTX 2050 (Edge headless com `--gpu-alto`), 4 vistas com o pool cheio (40 vivos no pico)
  a 60,01 fps, p99 17,1 ms; e 4 vistas com 24 bots no Construto também a 60,01, p99 17,1. Com isso o critério 1 do
  M3 está cumprido no PC de referência (as vistas do bench são bots; 4 controles de verdade só mudam a leitura da
  entrada). Na integrada, a Base dá 57,7 fps (o Construto com 24 bots, 36,6).

### 13.34 Fase 7c: as 10 ondas do começo ao fim (11/11/2026)

- **O robô** (`local/m3/robo-10-ondas.ts`): partidas headless na Base com bots de apoio até a vitória ou a derrota
  (até 30 min de jogo), contando por onda a duração, os especiais e o chefão que nasceram, e marcando onda travada (2
  min sem nenhum zumbi a menos). Variáveis `NIVEL`, `ONDAS`, `VIDA` (zumbis) e `HP` (bots).
- **Achado: os bots de apoio ficavam sem munição.** Eles não compram nada; o fuzil e a escopeta secavam na onda 5, a
  pistola na 7, e da onda 8 em diante os 4 bots estavam só na faca (mesmo com 1000 de vida, a partida caía na onda 8).
  **Correção:** no Bobo Zombies o bot de apoio não gasta a reserva (`freeReserve` em `sim/systems/weapons.ts`:
  controlador de bot; ele ainda recarrega o pente). O humano continua comprando na parede. Mudou os goldens do modo:
  Construto `dd27cd5e` (onda 3, 37 abates, 3 quedas) e Posto `62251b7e` (onda 4, 47 abates, 5 quedas).
- **Do começo ao fim:** com regras leves (zumbis com 1/4 da vida, bots com 1000), 4 bots Tryhard vencem as 10 ondas
  nas 3 sementes, em 399–429 s de jogo, sem onda travada. Nascem os 4 especiais (Sprinter 15–24, Chonker 15–18,
  Spitter 10–14) e o chefão nas ondas 5 e 10. As ondas duram 18–53 s.
- **Com as regras padrão** (só bots, que não compram arma, não abrem porta nem usam caixa ou vantagem): Tryhard chega
  às ondas 5–6 (média 5,3) e Normal às 4–5 (média 4,3); o paredão é o primeiro Mega Bobo, na onda 5. É um piso: o
  balanço com gente (compras, portas, caixa, vantagens) é do teste do Erick (roteiro do M3).

### 13.35 Fase 7d: o portão do marco e o roteiro (11/11/2026)

- **Portão** (commit `9c83761`): `npm run check` (1.715 testes), `build` e `build:switch` (`main.js` de 2.927 KB, 68
  assets), `portcheck --strict`, `size-check` (menu 347,7 de 350 KB; a primeira partida no Construto 794,6 KB de
  1 MB), `smoke:web` (0 erro e 0 aviso de console) e `balance` (os 5 níveis em ordem, 6,0 s). Os goldens estão no
  `check`: Warfare `5ee925a0`, Zombies no Construto `dd27cd5e` e no Posto `62251b7e`.
- **`docs/ROTEIRO_M3.md`:** o que só o Erick testa: o PC com controles de verdade (sofá do Zombies 2–4, entrar no
  meio, desconectar, o resultado, Mudar regras, a música na partida, as 10 ondas solo) e o checkpoint do Switch com 4
  controles, o bench do Zombies pelo `bench.json` e o `runtime.log`.

### 13.36 Fase 7e: rodada 16 e o NRO do M3 (11/11/2026)

- **Rodada 16** (v18 da página das rodadas, `local/m2/montar-pagina-r16.mjs`): seções 69 (o Zombies no sofá com 2,
  3 e 4) e 70 (o minimapa); perguntas M1–M4 (minimapa, a munição dos bots de apoio, o primeiro Mega Bobo e fechar e
  publicar o M3). Capturas por `local/m3/capturar-minimapa.ts` com `PADS=1..3` controles falsos.
- **NRO do M3:** 60,2 MB (zip de 24,1 MB); no Eden, menu em 1.401 ms e a sonda de áudio ok. Os 4 controles e o
  Zombies a 30 fps no console são o checkpoint do Erick (`docs/ROTEIRO_M3.md` §2).

## 14. Refino antes do M4 (a partir de 16/11/2026)

Pedido do Erick (#79); plano em `docs/PLANO_REFINO.md`.

### 14.1 Fase R1: atirar andando, arcade (16/11/2026)

- **O que estava esquisito:** no perfil Bobo a mira abria 1,5× andando e 2,5× no ar; correndo, o gatilho não fazia
  nada, e ao parar de correr o tiro ainda esperava 0,15 s; no controle, correr era "segurar o L3"; e a retícula da
  HUD abria até 60% pela velocidade, pulsando a cada passo mesmo sem atirar.
- **Agora (perfil Bobo; o Tático, estilo CS, continua como estava):** o gatilho corta a corrida (a sim não deixa
  correr com o gatilho apertado) e o tiro sai 0,05 s depois; a mira abre ×1,05 andando e ×1,75 no ar
  (`moveSpreadMul` 0,7 no Bobo); mirando (ADS) anda a 75% (era 60%).
- **Controle:** correr **alterna** com o L3 por padrão (instalação nova; quem já tem o save fica com o que tinha, e
  troca em Ajustes → Controles), e a corrida alternada **solta** quando o jogador para de ir para a frente (mapeador,
  qualquer dispositivo com a alternância ligada).
- **Retícula:** abre pelo que a sim abre de verdade (o multiplicador do perfil, andando ou no ar, some no ADS), não
  pela velocidade.
- **Goldens** (a partida dos bots muda): Warfare `34edbf41`, Zombies no Construto `b4b81b30` e no Posto
  `d7ff9e30`. O balance continua em ordem.

### 14.2 Fase R2: a granada (16/11/2026)

- **O defeito:** o G (teclado), o RB (controle) e o botão do toque mandavam o botão `grenade` do `InputFrame`, mas
  a sim não lia esse bit: para jogar granada era preciso trocar para o slot 4, segurar o gatilho e soltar.
- **Arremesso rápido** (`sim/systems/weapons.ts`): o botão granada, de qualquer arma, começa a cozinhar a granada do
  slot de arremesso (cancela a recarga; não troca de arma); soltar joga; cozinhar o pavio inteiro explode na mão;
  enquanto cozinha, a arma da mão não atira. Morrer cozinhando deixa a granada cair (a do slot de arremesso). O botão
  também corta a corrida. Estado novo `SimState.quickNade` (no snapshot, versão 10, e no hash) e, na vista,
  `cookTicks` e `quickNade`. O jeito antigo (slot 4 e gatilho) continua valendo.
- **O arco** (`predictThrow` em `sim/systems/projectiles.ts`, exportado): a mesma conta do `projectileSystem`
  (gravidade, quique com perda, parada no chão), pura e sem alocação, a partir do olho com a mira e a herança da
  velocidade; o jogo prevê por quadro (`cookTicks + 1` ticks: a granada já anda no tick do lançamento), projeta e a
  HUD pinta pontinhos que somem com a distância e um quadrado âmbar onde ela vai estar quando o pavio acabar. O teste
  confere que o ponto previsto cai a menos de 2 cm da explosão de verdade.
- **O pavio** na tela (uma barrinha embaixo da mira, âmbar e vermelha no fim) e **a granada na mão** (o viewmodel
  troca para ela enquanto cozinha no arremesso rápido).
- **Aviso de granada perto:** as granadas vivas dos outros a até 7 m (o raio da explosão é 5) aparecem como um círculo
  vermelho com contorno num anel em volta da mira, na direção delas, mais forte quanto mais perto.
- **Dica de 1 linha nova** (`tip.grenade`, "segura e solta: granada"): nas 2 primeiras partidas, depois de 25 s vivo
  com granada e sem ter jogado nenhuma.
- **Goldens:** o campo novo entra no hash (a partida é a mesma): Warfare `b36eb8e1`, Zombies `edc93590` e
  `6c4eaf90`. Conferido no Edge (`local/refino/capturar-granada.ts`): segurando o G aparecem a granada na mão, o
  pavio e o arco; soltando, ela sai e o contador vai de 2 para 1.

### 14.3 Fase R3a: os textos da partida fora do menu (16/11/2026)

- **Por quê:** o menu estava em 347,8 de 350 KB e a tabela de textos era o maior módulo dele (35,4 KB crus no
  `index.js`), inclusive com os textos que só a partida e as telas de edição usam.
- **Como:** `ui/src/strings-extra.pt-BR.ts` (`STRINGS_EXTRA_PT_BR`) leva os prefixos que nenhum módulo do chunk do
  menu usa (conferido pelo sourcemap do build, `local/refino/peso-menu.mjs`): `bobo.`, `debug.`, `death.`,
  `scoreboard.`, `drop.`, `perk.`, `prize.`, `fontSpecimen.` e `tip.` (238 entradas). `registerStrings`
  (`ui/src/text.ts`) a registra: a cena (`scene/index.ts`) e as telas de edição (`editors.ts`) chamam ao carregar;
  o `t()` procura nas duas e, sem achar, devolve a própria chave. `StringKey` é a união das chaves (só tipo). Nos
  testes da UI e do jogo, o setup do Vitest (`ui/src/test-strings.ts`) registra.
- **Medido:** `index.js` de 272,6 para 266,0 KB crus; o menu (medido comprimido, com o atlas das fontes) de 347,8
  para 345,4 KB.

### 14.4 Fase R3b: o título como centro e os Modos (16/11/2026)

- **Antes:** o título tinha JOGAR, Surpreenda-me e "Mudar"; tudo o mais (Partida Rápida, Modos, Sofá, Laboratório,
  Meu Bobo, Ajustes, Novidades) ficava atrás do "Mudar", num menu principal que nem cabia na tela (o Voltar rolava
  para fora). A Partida Rápida e os Modos eram duas portas para a mesma coisa.
- **Agora, o título:** JOGAR (largo, com a última partida embaixo) e uma grade de 2 colunas: Modos | Sofá,
  Meu Bobo | Laboratório, Ajustes | Testes (só com itens de teste: a Cena-vitrine na web, os do Teste Zero no
  Switch) e Sair (Switch). O menu principal (`main-menu.ts`) saiu.
- **Os Modos** são o lugar de escolher o que jogar: Times, Todos contra todos, Bobo Zombies, Bobo Training,
  Surpreenda-me e Partida personalizada (6 cards em 3 linhas mais compactas). Times e Todos contra todos abrem a
  Partida Rápida (a configuração rápida e os atalhos), que volta aos Modos; o Surpreenda-me também volta aos Modos; a
  Personalizada abre com a última partida.
- **Os itens de teste** saíram do título para a tela Testes (`testListScreen`): no Switch a grade de 9 encostava na
  grade nova. O teste da casca volta para ela.
- **A Novidades** foi para Ajustes → Sobre (ainda aparece sozinha uma vez depois de atualizar).
- **Testes:** os 15 do jogo que passavam pelo "Mudar" usam o ajudante `titleTo`; os do título e dos itens de teste
  foram reescritos para a grade e a tela Testes.

### 14.5 Fase R3c: os Ajustes (16/11/2026)

- **A Tela (ex-Vídeo):** a aba `video` (o id fica) se chama Tela e junta o que se vê, na ordem de quem procura: Câmera,
  Ombro, Campo de visão, Sofá com 2, e depois Qualidade, Limite de quadros e Tamanho dos menus. O Indicador de som
  saiu do Áudio para a Acessibilidade (é um aviso na tela), e as Dicas ficam no fim dela.
- **A frase de ajuda:** embaixo das linhas, uma frase curta diz o que a linha com o foco faz (e, com o foco numa aba, o
  que a aba tem). `settingsHelp` (`game/src/settings-menu.ts`) acha a frase pelo foco; cada opção tem `helpKey`
  (`settings.help.*`, 46 frases); as linhas de botão dividem uma frase só (a da captura). O `game` e a pausa refazem
  a tela quando o foco muda (`settingsHelpFocus`/`pauseHelpFocus`). No `tabbed.ts`, `help` é opcional: a
  Partida personalizada não tem.
- **Uma aba Jogo foi tentada e saiu:** com 8 abas a fileira passava da borda no celular de 640×360. Juntar Dados e
  Sobre para abrir espaço deixaria a Sobre misturada (estatísticas, backup, créditos).
- **Achado:** a fileira de 7 abas já passava da borda no 640×360 desde o Áudio (fase 7c, 634 de 608 px): o teste de
  estouro tinha só 6 abas. Agora a fixture tem as 7 e a frase mais longa, e as abas ficaram mais justas
  (`BUTTON_COMPACT.padX` 16 → 13, folga 8 → 6): 599 de 608 px no 640×360, 1054 de 1216 no 1280×720.
- **Medido:** o menu de 345,4 para 347,1 KB (as frases); sobram 2,9 KB até o teto.

### 14.6 Fase R4a: a pausa e a arma na tela (16/11/2026)

- **A pausa:** "Ajustar desafio" virou **Dificuldade** e "Destravar" virou **Estou preso** (os ids e as ações ficam). Embaixo
  dos botões, a frase do item com o foco (`pauseHelp` em `game/src/pause.ts`; as frases `pause.help.*` moram na
  tabela extra, que a cena registra: não pesam no menu). A frase pode passar da largura da coluna (centrada, dentro da
  tela: o teste da pausa confere com a mais longa).
- **A arma na 1ª pessoa:** com 1–2 jogadores a escala foi de 0,8 para 0,68 (`VIEWMODEL_SCALE_1P` no `match.ts`): o
  fuzil tampava perto de um terço da tela e escondia quem vinha pela direita. O alvo do ADS agora leva a escala em
  conta (a arma encolhe em torno da mão; alvo = −(mão + escala · (mira − mão))): antes, quanto menor a escala, mais a
  mira do ADS saía do centro. Conferido em captura: a alça da mira no centro.
- **A Partida personalizada (R4c):** ganhou a mesma frase de ajuda dos Ajustes, para cada linha e cada aba nos 3
  modos (`customHelp` em `game/src/custom-match.ts`, frases `custom.help.*` na tabela extra: a tela mora no pedaço
  das telas de edição, que registra a tabela, e não pesa no menu).
- **O MVP (R4b):** sem ninguém com abate ou assistência, o resultado diz "MVP: ninguém pontuou" (era o 1º da lista,
  com 0, e saía "MVP: P1" num empate de 0 × 0).

## 15. M4: o porte do Switch

Plano em `docs/PLANO_M4.md` (16/11/2026); perguntas P1–P9 no padrão (v20 da página das rodadas).

### 15.1 Fase 1: a LOCAL EDITION (16/11/2026)

- **A edição como dado:** `GameDeps.localEdition` (o Switch passa sempre; a web só no servidor de desenvolvimento,
  com `?edicao=local`, para ensaiar). Sem campo novo na `Platform`.
- **O lobby é a casa:** sem título; antes do `switch` de telas, `screen === 'title'` vira `enterLobby` no mesmo
  quadro, então toda volta "ao título" (Modos, Ajustes, Laboratório, Testes, a partida) cai no lobby, com os mesmos
  jogadores e a última partida na frente (`refreshCouchPresets`). O `closeCouch` não desfaz os assentos na edição
  local (Mudar regras e Abrir Laboratório saíam do sofá). O menu fica pronto (`checkMenuReady`) com o lobby na tela.
- **O 1º A é o P1:** no boot ninguém apertou nada; o lobby abre sem ninguém sentado e o 1º dispositivo que aperta A
  (ou Enter) vira o P1 e o dono dos menus. Esse aperto não começa a partida (o quadro em que o P1 entra não passa
  pelo menu). Assim, um controle que não seja o 0 também abre o jogo.
- **A tela** (`couchScreen` com `home`): o nome do jogo, os 4 cartões, a PARTIDA (a última e as de fábrica),
  COMEÇAR | Modos | Surpreenda-me e, embaixo, compactos, Meu Bobo, Laboratório, Ajustes, Testes (com itens da
  casca) e Sair. Sem Voltar (o voltar do P1 não faz nada; o dos outros tira o jogador, como no M3).
- **Sair do jogo (P6):** o 1º aperto arma (a linha embaixo do nome fica vermelha: "Aperte Sair de novo para fechar o
  jogo."), mover o foco ou apertar outra coisa desarma, o 2º chama `platform.exit()`. O rótulo é "Sair", curto: no
  4:3 com o piso de texto da TV, "Sair do jogo" passava da borda.
- **A 1e (reabrir o "aperte A" na troca de dock/portátil e no HOME)** fica para a fase 3: o M3 já pausa, guarda o
  assento de quem desconectou e deixa entrar no meio segurando A.
- **Medido:** menu da web 347,7 de 350 KB; NRO no Eden com o menu pronto em 1,47 s (só possível com o lobby na tela).

### 15.2 Fase 2: o save e os arquivos no SD (16/11/2026)

- **O que já estava (2a):** `save.json` com `save.backup.json` antes de cada escrita, `save.previous.json` por
  chave, save corrompido abrindo pelo backup e falha de escrita virando linha no `runtime.log` sem lançar (testes de
  `storage.ts`). O aviso **na tela** para SD cheio ou só leitura ficou de fora: pede um campo novo no contrato do
  `Storage` para algo que ninguém viu acontecer; o registro basta até o console mostrar o contrário.
- **A cópia do dia (2b):** na 1ª abertura de cada dia, o save que abriu bem (do principal, não do backup) vira
  `sdmc:/switch/boboforces/backup/save-AAAA-MM-DD.json`; ficam as 3 mais recentes (`DAILY_BACKUPS_KEPT`). O dia
  vem da casca (`today` no `createSdStorage`, pelo relógio do console; sem relógio válido, nada). Restaurar é
  copiar o arquivo do dia por cima do `save.json` (no PC ou num gerenciador de arquivos); um botão "Restaurar" nos
  Ajustes pediria listar arquivos pela `Platform` e fica para quando fizer falta.
- **A pasta `oficina/` (2c, P2):** `sdmc:/switch/boboforces/oficina/*.json` traz bots (`bot@1`) e presets
  (`preset@1`) feitos no PC. A casca lista e lê (`readWorkshopFiles` em `apps/switch/src/platform/files.ts`: só
  `.json`, até 200 arquivos, maior que 64 KB nem é lido) e passa ao jogo por `GameDeps.workshopFiles`;
  `importWorkshopFiles` (`game/src/workshop-files.ts`) valida pelo `format` e importa **sem passar por cima** do
  que existe (bot pelo id, preset pelo nome; preset sem nome usa o do arquivo), então ler a pasta a cada abertura não
  duplica nada nem desfaz o que o jogador mudou no Switch. O que não entra vira `[save] oficina: <arquivo> ignorado
  (<razão>)` no registro. `importar/` e `exportar/` continuam para o backup inteiro e os relatórios.
- **O backup da web também serve:** a web não exporta um bot sozinho; o caminho do PC para o Switch é o backup de
  Ajustes → Dados (`backup@1`, até 1 MB) posto na `oficina/`: entram só os bots e os presets salvos dele, pelas
  mesmas regras (os ajustes, as estatísticas e o Meu Bobo do Switch ficam como estão).
- **Onde mora o importador:** no pedaço das telas de edição (`editors.ts` exporta `importWorkshopFiles`); o jogo
  importa quando ele chega (o Switch carrega no boot). No menu da web ele pesava 0,6 KB sem nunca rodar. Menu: 347,9
  de 350 KB.

### 15.3 Fase 6a: o ícone do HOME (16/11/2026)

- **A arte (P3):** própria e sintética, sem nada baixado: `apps/switch/scripts/icon-art.ts` pinta numa grade de 32×32
  blocos a cabeça de um bobo de capacete (a pele padrão do boneco `0xe5aa84`, o verde da farda, o fundo do menu) e
  a barrinha âmbar do título. `npm run icon` sem argumento grava o `icon.jpg` (JPEG 256×256, 2,8 KB) a partir
  dela; com um PNG quadrado, usa o PNG (o caminho que o M1 deixou).
- **Gerado, não versionado:** o `npm run nro` e o `npm run nsp` rodam o `prepare-icon` antes de empacotar, e o
  `icon.jpg` está no `.gitignore` (a regra 23 fala de PNG e MP3; o JPEG é só entrada do NACP, sempre igual à arte).
  O `verify:nro` confere que o ícone embutido é o `icon.jpg`.

### 15.4 A fase 5a fica para depois do console

A malha e a navegação prontas no `.bfmap` foram medidas antes de começar: só a `NavGrid` do Construto tem ~7 mil nós
e dezenas de milhares de ligações (arrays por nó e por ligação), centenas de KB crus por mapa, e a "primeira partida no
Construto" está em 796,5 KB de 1 MB na web. O ganho (1,4 s de navegação e 0,9 s de malha com o JIT frio) só se mede no
console. Fica para quando o Switch voltar e a P1 tiver resposta: o caminho mais barato é gravar só a navegação, com
os arrays em deflate e o teste "a gravada é igual à calculada".

### 15.5 Fase 7, parte 1: o heap no registro e o roteiro (16/11/2026)

- **`[mem]` por minuto (7a, P8):** no Switch, toda partida grava `[mem] t=<n>min heap_mb=… max_mb=… limite_mb=…` no
  `runtime.log` a cada 60 s (`MEMORY_LOG_EVERY_S`, dentro do `sampleMemory` que já lia o heap 1 vez por segundo;
  o texto só é montado uma vez por minuto). É a prova do "heap estável" da partida de 20 min com o jogo de verdade.
- **`docs/ROTEIRO_M4.md` (7c):** o lote do console para quando o Switch voltar (lobby, 20 min com 4 no Zombies na
  dock e no portátil, HOME/sleep/controle, a `oficina/`, o loading a frio, o Sair), já com o que o roteiro do M3
  deixou sem log.
- O bench de 20 min (7b) e a rodada 18 (7d) ficam para depois das fases 3 e 4.

### 15.6 Fase 3: o ciclo de vida (16/11/2026)

- **A página Jogadores da pausa (3a, 3c e a 1e que veio da fase 1):** em vez de voltar ao lobby com a partida
  guardada por trás (o desenho do plano), a pausa ganhou uma página com os 4 assentos ("P2: controle 2",
  "P3: desconectado", "P4: livre") e o que fazer embaixo. Decisão menor revisável: é o mesmo efeito (refazer os
  jogadores sem perder a partida) com bem menos estado, e a partida pausada nunca sai da tela.
  - **Abre sozinha** quando um controle do sofá cai (em qualquer edição) e, na LOCAL EDITION, em toda pausa do sistema
    (dock↔portátil, HOME, sleep: `Scene.pause()` da casca vira `systemPause` na partida). Na LOCAL EDITION a
    pausa principal tem o item Jogadores; na web ele não aparece (a coluna da pausa não cabe com 6 botões de toque).
  - **A num controle livre:** fica no lugar de quem caiu (o Joy-Con que encaixou no console e voltou como outro
    controle) ou, sem ninguém caído, entra na hora (sem segurar 1 s, como no meio da partida). **B no controle do
    P2–P4:** sai do sofá. O menu continua do P1; o frame em que alguém sentou não lê o menu (o A não vira Continuar).
  - O que já existia continua: o assento de quem caiu espera, e o controle que volta no mesmo índice (ou com o mesmo
    id em outro) senta sozinho. No portátil, 1 jogador = 1 vista já valia (as vistas são os assentos).
- **A bateria (3d, P5):** os logs do console no M1 mostram que o `getBattery` do nx.js devolve o nível (88–93%,
  carregando), então o item ficou: a casca guarda a leitura (`apps/switch/src/platform/battery.ts`, uma a cada 30 s)
  e passa por `GameDeps.battery` (sem mudar o contrato da `Platform`). A pausa mostra "Bateria 64%" (ou
  "carregando") e a partida avisa **uma vez** abaixo de 20% sem carregar, na plaquinha da dica da vista do P1.
- **Achado no Eden:** lá o `getBattery()` resolve, mas ler o `level` lança (não há o serviço `psm`); o erro saía do
  `then` como promessa rejeitada sem tratamento e o nx.js parava o boot. A leitura agora fica num `try` e a falha
  vira uma linha no `runtime.log` (`bateria: sem leitura (…)`); menu-ready no Eden em 1.472 ms.
- **3b (HOME e sleep)** continua sendo o vão por amostragem do M1: só o console confirma (roteiro, item 4).

### 15.7 Fase 4: o glifo do botão e o teclado do jogo (16/11/2026)

- **O teclado do jogo (4d):** `packages/game/src/onscreen-keyboard.ts`, no chunk dos editores (fora do menu da web).
  Duas páginas (letras e números; acentos e pontuação, só o que o nome do bot aceita), Maiúsc. de uma letra (como no
  celular; apagar tudo volta a maiúscula), Espaço, Apagar e OK, com **L apaga, R maiúsculas, B cancela**. Teclas de
  60 px de referência em linhas de 10 e a linha de controle em duas (a 640×360, o piso do texto não deixa 5 botões
  numa linha). O nome digitado vai na fonte de leitura, porque a dos títulos só tem maiúsculas, e a linha do
  contador avisa quando a próxima letra sai maiúscula.
  - **Quando abre (decisão menor revisável):** no Laboratório (o único campo de texto hoje: o nome do bot), quando
    não há teclado do sistema (`textInput.available` falso), quando ele não abre (o swkbd do Switch que devolve
    `null`), e na web quando quem confirmou foi o controle (para não largar o controle atrás do teclado do PC). No
    Switch, o swkbd continua sendo a primeira escolha.
  - **O que ficou de fora:** a opção "Teclado do jogo" nos Ajustes (o menu da web está a 1,7 KB do teto, e o
    automático acima cobre os casos). O "Sem teclado: role um nome" do Laboratório saiu: sempre dá para digitar.
  - Cancelar volta o nome e também o "tem mudança" de antes (o Voltar não pede confirmação à toa).
- **O glifo genérico do botão (4a e 4b):** na plaquinha das dicas da partida, um botão de face aparece como 4
  quadradinhos em cruz com o da vez cheio, no lugar de "Botão da esquerda". É a posição, não a letra nem a marca, então
  vale em qualquer controle e acompanha o remapeamento (o glifo sai do botão ligado à ação). É desenhado com os
  retângulos da UI (sem atlas novo nem programa de shader). Os textos dos menus ("Aperte A") continuam em texto: o A é
  o mesmo botão no Switch e nos controles padrão da web.
- **Prints (rodada 18, parte):** `local/m4/capturar-fase4.ts` (Edge headless com um controle falso pela Gamepad API):
  o teclado aberto, digitando, os acentos com a maiúscula e a página Jogadores.

### 15.8 Fases 5b, 5c e 7b: o aquecimento, sem plano B e o bench de 20 min (16/11/2026)

- **Medição antes de mexer (5b):** a partida agora registra os programas de shader do fim do aquecimento contra os de
  120 frames depois (`[partida] programas: 7 no aquecimento, 7 em 120 frames`; com diferença, a linha diz "compilou
  depois do aquecimento"). No Eden, com o Bobo Zombies de 4 vistas, são 7 e 7: as travadas do item 15 no console não
  são programa novo do three.
- **O desenho do aquecimento (5b):** o `warmup` dos passes de efeitos e de bonecos só compilava e escondia as malhas
  antes do frame fora da tela, então o 1º desenho de verdade de cada programa com cada estado (mistura aditiva,
  alfa, decalque, viewmodel) acontecia no 1º tiro, e é aí que o driver do console costuma terminar o trabalho. Agora
  `ScenePass.warmDraw()` deixa toda malha instanciada visível, sem corte por frustum e com 1 instância (os dados
  zerados desenham um ponto degenerado) e desenha a cena do viewmodel, tudo no pixel do canto, e desfaz. No Eden a
  etapa "shaders" passou de 693 para 791 ms (+0,1 s de loading), sem erro de GL e com os mesmos 7 programas. Se as
  travadas do item 15 somem ou não, só o console diz (`frames_lentos` e `inicio_ms` do bench).
- **Sem plano B no Switch (5c, P4):** o preset `planB` saiu da tela Testes e o `createSwitchRenderer` usa sempre
  array + atributo inteiro, mesmo com um `bench.json` que peça a outra rota (fica uma linha `[render]` no log). A web
  continua com as duas rotas. A sonda de boot das figuras (item 4 do T0) ainda desenha as duas rotas fora da tela: é
  pequena e passou em todos os boots do console.
- **O bench de 20 min (7b):** no lugar do plano B, o "Bench 20 min" (`zombies20`: Bobo Zombies na Base, 4 vistas,
  1200 s; o mesmo preset na dock e no portátil, quem muda é o console). O heap de cada minuto fica guardado na partida, e
  o relatório do bench ganha `heap_5a10`, `heap_15a20` e a `tendencia` (a P8: até +10%) na linha `memoria_mb`.

## 16. M5: online P2P (a partir de 16/11/2026)

Plano em `docs/PLANO_M5.md`. O pacote `packages/net` nasce aqui (só web; `apps/web` é o único que importa, regra 4).

### 16.1 Fase 1: o protocolo, sem rede (16/11/2026)

- **Pacote `net`:** importa `shared`, `format`, `input` e `sim` (o `platform-api` entra com o `OnlineService` na fase
  3); `ai` só nos testes (devDependency: o host do teste tem bots). Puro e sem relógio: quem chama passa o tempo do
  frame, e o loopback tem o relógio dele.
- **Contrato novo na sim, `Sim.remote` (decisão menor revisável):** o cliente não roda a sim, ele mostra o estado do
  host. `remote.begin()` copia o estado para os `prev*`; o `net` escreve os arrays da view (o único que escreve neles
  fora da sim); `remote.commit(state)` aplica os escalares (`SimRemoteState`: tick, contagens, partida, ondas), refaz a
  tabela controlador → entidade, devolve tábuas e portas à colisão e sincroniza a view. Assim o cliente usa a mesma
  `Sim` (mapa, colisão, view), e a predição da fase 2 roda o mesmo código. Snapshot e hash da sim não mudaram (o golden
  é o mesmo).
- **O que viaja (`net/src/schema.ts`):** só os campos da `SimView`, em inteiros: posição em 1 cm (20 bits; a diferença
  para a base em 10 bits quando cabe), mira nos mesmos 16 bits do InputFrame (a dos humanos e bots volta exata),
  velocidade em 5 cm/s, vida em 0,1, ADS em 1/255, recuo em 0,1 mrad; o resto é inteiro como está. As entidades têm 11
  grupos com um bit de "mudou" cada (4 quentes: posição, mira, velocidade e estado; 7 frios atrás de um bit), e dentro
  do grupo um bit por componente. Projéteis, pickups e os escalares da partida (placar, ondas, tábuas, portas, a Caixa)
  vão do mesmo jeito. Campo novo entra no fim do grupo e sobe o `PROTOCOL_VERSION`.
- **Snapshot (`net/src/snapshot.ts`):** delta contra o último snapshot completo que o cliente confirmou (o host guarda
  32, ~1 s a 30 Hz; ack mais velho ou nenhum = completo), dividido em partes de até 1.100 B. Ordem dos itens: os
  escalares, a entidade do próprio jogador, as outras pela distância até ela, projéteis e pickups. Cada parte se lê
  sozinha, e o snapshot só vale (é aplicado e vira base) com todas as partes. O cliente guarda 64 completos e monta até 4
  ao mesmo tempo. Host e cliente guardam os mesmos inteiros (o teste confere, inteiro a inteiro).
- **Entradas (`net/src/inputs.ts`):** uma mensagem por tick com o frame novo e os 3 anteriores, e o ack. No host, uma
  fila por cliente consome um frame por tick em ordem. Um frame perdido de vez é pulado. Sem frame novo, repete o último
  (o gatilho segue apertado). Com mais de 3 esperando, pula para perto do mais novo, somando os botões do que pulou (um
  toque de pulo não se perde). O snapshot leva o último `seq` usado, para a reconciliação da fase 2.
- **Drivers:** o `net` não importa o `game`, então o `MatchDriver` é repetido pela forma (`NetMatchDriver`).
  `createHostDriver(net, inner)` embrulha o `LocalDriver`: lê a rede antes dos ticks e manda o snapshot depois. O
  `writeHumanFrame` do driver de dentro chama `net.writeRemoteFrame` nos slots remotos. `createClientDriver` manda a
  entrada a cada tick e aplica o snapshot completo mais novo. O `alpha` anda do snapshot anterior ao novo ao longo do
  intervalo entre eles. O handshake (`hello` → `welcome` ou `reject`) leva o `PROTOCOL_VERSION`, a versão do jogo e o
  hash das tabelas que mexem na sim (`SIM_CONTENT_TABLES`). Quem está na versão mais antiga vê "atualize".
- **`createLoopback`:** a rede de mentira em memória, com latência, variação, perda e duplicação no canal não
  confiável, e com o confiável sempre em ordem. É determinística pela semente.
- **Critério 1 do plano:** host e 3 clientes, a 80 ms com 25 ms de variação e 5% de perda, jogam uma TDM de 40 s com 8
  bots até o fim. Nos 4, o resultado é igual: vencedor, placar, abates e mortes de cada entidade. O último snapshot de
  cada cliente é, inteiro a inteiro, o que o host guardou (`net/src/match.test.ts`). Números no `PERF.md` §1i.
- **De passagem, no `shared`:** o `checkBits` do BitWriter/BitReader montava a mensagem de erro em toda escrita. Agora
  só monta quando falha (a rede escreve milhares de campos por snapshot).
- **Desvio do plano:** os eventos da sim (tiro, acerto, morte, som) ainda não viajam. O cliente mostra o estado, sem
  efeitos e sem som. Eles entram na fase 2, pelo canal confiável, antes da sala (fase 4).

### 16.2 Fase 2a: os eventos pelo canal confiável (16/11/2026)

- **`net/src/events.ts`:** os 19 tipos de `SimEvent` com os campos na ordem em que viajam (`EVENT_SCHEMA`; tipo novo
  no fim, campo novo no fim do tipo). Ids em 32 bits, enums pelo índice, reais em f32 (o render usa o ponto e a direção
  exatos). Uma mensagem leva os eventos de até 255 ticks a partir do primeiro, com até 1.100 B.
- **Host:** `NetHost.recordEvents(events)` (o `onEvents` do `LocalDriver` chama a cada tick) escreve na hora. A
  mensagem aberta fecha na hora do snapshot, ou antes, quando enche, e vai a todos os clientes pelo canal confiável.
- **Cliente:** `EventQueue` lê para objetos de pool (um por tipo, no formato do evento da sim) e solta os eventos no
  `onEvents` do `ClientDriver` quando o snapshot aplicado chega no tick deles: o efeito e o som saem junto com o
  boneco. Como na sim, o objeto só vale durante a chamada.
- **Teste:** uma amostra de cada tipo (o TypeScript exige todos os campos, então campo que faltar no schema não volta
  igual) e os eventos de 20 s de partida com bots e granadas voltam iguais. Na partida pelo loopback, os abates chegam a
  cada cliente na mesma ordem do host, e nenhum evento sai antes do tick mostrado.
- **Banda:** os eventos somam ~2,6 KB/s por cliente (host → cliente 8,4 KB/s com 8 bots). Os reais em f32 são a maior
  parte: quantizar o ponto e a direção fica para a medição da fase 7.

### 16.3 Fases 2b e 2c: a predição do próprio boneco e os outros 100 ms atrás (16/11/2026)

- **Contrato novo na sim, `Sim.predict` (decisão menor revisável):** `save`/`load` do estado de movimento de uma
  entidade (`PREDICT_STATE_SIZE` = 16: posição, velocidade, flags, botões, coiote, pulo guardado, deslize e a recarga
  dele, direção do deslize, pico do ar e o atraso do tiro depois de correr) e `step(e, frame)`, um tick do movimento
  de uma entidade só com o mesmo código do `step`. Para isso, o `movementSystem` virou um laço sobre
  `moveBody(ctx, e)` (com `moveOne` para uma entidade) e o passo de entrada virou `applyInput(e, f)`, sem mudar
  nenhuma conta: o golden é o mesmo. Teste da sim: carregar o estado e repetir as entradas dá a mesma posição do `step`,
  bit a bit, por 600 ticks com pulo e deslize.
- **O bloco privado:** a 1ª parte do snapshot de cada cliente leva o estado de movimento do boneco dele (posição e
  velocidade em f32; o resto em 16 bits; ~50 B), além do último `seq` de entrada que o host usou.
- **Predição (2b):** o cliente move o próprio boneco a cada tick local (`Sim.predict.step`). A cada snapshot novo,
  carrega o estado do host e refaz as entradas guardadas depois daquele `seq` (até 64). O que não é movimento (vida,
  arma, munição, placar, caído) vem do snapshot mais novo. Nas flags, os bits de movimento (no chão, agachado,
  correndo, deslizando, mirando) ficam os previstos.
- **Os outros (2c):** ficam `INTERP_DELAY_S` (100 ms) atrás do host. O "tick mostrado" anda com o relógio do cliente
  e puxa devagar para "o snapshot mais novo + o tempo desde que chegou − 100 ms". A posição, a mira e a velocidade vêm
  da interpolação entre os dois snapshots em volta dele, e o resto do snapshot de antes. Os eventos saem nesse mesmo
  tick. Teleporte (mais de 3 m entre os dois) não desliza. Os outros ficam com `prev` igual ao atual, e o `alpha`
  do driver é o do passo fixo local (o do próprio boneco).
- **Medido no loopback** (80 ms ± 25 ms, 5% de perda; `net/src/match.test.ts`):
  - **predição:** erro médio de 0,02 a 0,06 cm por reconciliação; 1 a 3 das ~1.130 passaram de 10 cm (o host repetiu
    ou pulou uma entrada); os teleportes do respawn ficam fora da conta;
  - **interpolação:** a 0,37 cm do host em média e 2 cm no p99;
  - **banda:** o bloco privado sobe o host → cliente para 9,8 KB/s.
- **Revisão da fase 1 (um revisor independente):** o codec, os zeros e as partes passaram em 9.000 idas e voltas
  aleatórias. Corrigido:
  1. **A fila de entradas do host era funda de menos.** Ela pulava com 3 esperando e ficava com 1, então passava fome
     e pulava frames com a variação normal. Agora pula acima de 3 e fica com 2. Na simulação do revisor, os ticks com
     fome caíram de 77 para 2.
  2. **A fome não tinha limite.** Depois de 8 ticks sem entrada nova, o boneco para e solta o gatilho, e a mira fica
     onde estava.
  3. **Mensagem estragada.** Uma parte truncada completava um snapshot errado e a exceção escapava do laço. Agora a
     parte é lida antes de ser marcada, o snapshot dela é descartado, e o host e o cliente ignoram mensagens estragadas
     (`stats.bad`).
  4. **Despejo das partes pendentes.** A base é procurada antes de ocupar um slot, e a parte de um snapshot mais velho
     não despeja a de um mais novo.
  5. **Slot de projétil reaproveitado.** O dono entra na identidade do slot, então o projétil novo não desliza a partir
     do velho.
- **Pendente:** a predição do próprio tiro (o clarão, o som e o recuo saem já na tela do cliente, sem esperar o host)
  e a suavização da correção da reconciliação ficam para quando o online estiver na tela (fases 4 e 6). Antes delas,
  não dá para sentir.

### 16.4 Fase 2d: o tiro no que eu vi (16/11/2026)

- **Contrato novo na sim, `Sim.rewind` (decisão menor revisável):** `enable()` liga o histórico (`sim/src/rewind.ts`:
  24 ticks de posição, mira e flags de cada corpo, gravados no fim de cada `step`; ~1 MB, só no host online).
  `set(controller, ticks)` diz quanto o tiro hitscan daquele controlador volta no tempo. No `castRay`, voltando, cada
  alvo é posto onde estava (posição, mira e a postura daquele tick), testado com o tick antigo como chave do cache das
  caixas do boneco, e devolvido ao presente. Vivo e morto são os do presente. Foguete, granada e faca não voltam. O
  golden e o Switch não mudam: sem `enable`, nada é gravado.
- **A rede:** cada entrada do cliente leva o tick que ele mostrava dos outros (16 bits). O host, ao usar a entrada,
  põe na sim `tick atual − tick mostrado` para aquele controlador (`NetHostConfig.lagCompensation`, padrão ligado).
- **Desvio do tecnico.md §13.3 (o teto):** o plano dizia "rewind limitado a 200 ms". Medido no loopback a 80 ms de
  ida, o tiro precisa voltar **300 ms** (18 ticks): a ida do snapshot, os 100 ms da interpolação, a ida da entrada e a
  fila do host. Com o teto em 200 ms, o cliente acertava 7 de 25 tiros. O teto agora é `REWIND_MAX_S` = 350 ms:
  200 ms de rede (o ida e volta que o §13.3 queria cobrir), mais os 100 ms da interpolação, mais ~50 ms da fila. Acima
  disso, o jogador com rede ruim precisa mirar à frente.
- **Teste:** na sim, mirar onde o alvo estava 10 ticks antes acerta voltando 10 ticks e erra no presente. Pela rede
  (`net/src/lagcomp.test.ts`), o host anda de lado e o cliente mira no que vê, a 80 ms com 5% de perda: **25 de 25**
  acertos com a compensação, **1 de 25** sem.

### 16.5 Fase 3: o transporte de verdade (16/11/2026)

- **Dependências** (com o OK do Erick, O2): `@trystero-p2p/core` 0.26.0 e `@noble/secp256k1` 3.2.0, as do FutBobo
  (`docs/DEPENDENCIAS.md`). O `net` ganhou a lib DOM nos tsconfigs (os tipos do WebRTC e do WebSocket, como o
  `render`); o guard continua barrando os globais do navegador nele (regra 1), e a rede só existe nele (regra 4).
- **A sinalização Nostr** (`net/src/rtc/nostr-strategy.ts`) é a do FutBobo, sem mudar uma linha de código. Ela traz as
  correções que ele mediu no celular: o relógio errado (`since` = agora − 15 min e o desvio pelo `Date` do
  `net.json`), as ofertas velhas que os relays repetem e a vida dos sockets. O `appId` "boboforces" separa as salas
  dos dois jogos.
- **A sala** (`net/src/rtc/room.ts`, `joinNetRoom`) é o `NetEndpoint` sobre o Trystero:
  - **confiável:** a action `bf`;
  - **não confiável:** um `RTCDataChannel` negociado (`bf-u`, id 300, sem ordem e sem reenvio) na mesma
    `RTCPeerConnection`, sem sinalização nova;
  - **reserva:** se o não confiável não abre em 4 s, as mensagens dele vão pelo confiável (o reserva do §13.2);
  - **fila cheia:** com mais de 64 KB esperando no não confiável, a mensagem é descartada;
  - **numeração:** os amigos ganham números locais na ordem em que entram.
- **A sinalização local** (`createLocalJoinRoom`): as mesmas ofertas por um canal entre abas, que a casca passa (o
  `BroadcastChannel`). Serve para testar o WebRTC sem relay nenhum.
- **O teste de verdade** (`npm run rtc:web`, `apps/web/scripts/rtc-web.ts`): duas abas do Edge se acham pela
  sinalização local, conectam por WebRTC (os candidatos do próprio aparelho) e jogam uma TDM de 20 s com 6 bots.
  Medido:
  - conectaram em ~1 s, e o não confiável abriu nas duas;
  - foram 654 snapshots por ele (~30 Hz) e 985 eventos pelo confiável, sem nada pelo reserva;
  - a partida acabou com o mesmo placar e os mesmos abates e mortes nas duas abas;
  - a predição errou 0 vezes em 654 reconciliações.
- **A configuração:** `apps/web/public/net.json` (os 11 relays que o FutBobo mediu em 01/11 e o STUN da Cloudflare) é
  igual à cópia embutida (`DEFAULT_NET_CONFIG`), e o teste confere. Ela fica fora do service worker: nem precache, nem
  cache no fetch, porque o `Date` dela acerta o relógio.
- **O carregador** (`apps/web/src/online.ts`, `loadOnline`) baixa o chunk do `net`, o `net.json` (prazo de 2,5
  s; sem ele vale a cópia embutida) e acerta o relógio. Ainda não é chamado: a tela Online é da fase 4. Por isso o
  `net` ainda não está no bundle e o menu continua em 348,3 KB.
- **Pendente:** jogar pelos relays de verdade, entre aparelhos e redes diferentes. Isso é a sala (fase 4), o checkpoint
  com amigos (fase 8) e o TURN (O3). Os testes daqui não publicam nada em relay público.

### 16.6 Fase 4a: o protocolo do lobby (16/11/2026)

- **O código da sala** (`net/src/room-code.ts`): 5 caracteres de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (sem 0/O/1/I). O que
  se digita vira maiúsculas, sem espaço nem traço. O link é `#sala=XXXXX` (o hash não vai a servidor nenhum).
- **O repartidor** (`net/src/mux.ts`, `createEndpointMux`): o lobby (o handshake e os tipos 7 a 11) e a partida
  (snapshot, entradas e eventos) usam o mesmo canal. O que é do outro lado fica guardado até o `poll` dele.
- **O lobby** (`net/src/lobby.ts`): mensagens JSON pelo canal confiável, poucas e raras. O host manda o estado inteiro
  a todos a cada mudança: o código, se está travada, o resumo da partida e os jogadores, cada um com slot, nome, time,
  Meu Bobo (o `bobo@1` como texto, até 4 KB) e pronto.
  - **Handshake:** o oi passou para o lobby, que responde com o welcome, sala cheia, sala travada (também depois de
    começar) ou versão diferente.
  - **O Trystero liga todo mundo com todo mundo:** o cliente manda o oi a cada amigo que aparece, e só o host
    responde.
  - **Saídas:** o host trava e expulsa. A saída do host fecha a sala ("host saiu = fim").
  - **O começo** leva a receita (o `game` valida), a semente e o controlador de cada um. A partida começa com o cliente
    já aceito: `NetHost.addClient(peer, slot, true)` e `ClientDriver` com o `welcome` do lobby.
  - **O que vem de um amigo é validado:** nome limpo de até 16 caracteres, time de −1 a 3, e mensagem estragada não
    derruba o frame.
- **Teste por loopback** (40 ms com 5% de perda):
  - entram 3 (os oi chegam fora de ordem) e o 4º ouve "cheia";
  - a versão nova ouve "seu amigo precisa atualizar";
  - o host trava, expulsa um, e quem chega depois ouve "travada";
  - o começo chega igual aos que ficaram;
  - do lobby à partida no mesmo canal, o cliente entra jogando sem handshake, e a saída dele chega ao lobby do host
    durante a partida.

### 16.7 Fase 4b: a partida com amigos na cena (16/11/2026)

- **O contrato do online fica no `game`** (`game/src/online-api.ts`; decisão menor revisável, como no plano). Ele fala
  de `Sim`, `SimEvent` e `InputFrame`, que o `platform-api` não enxerga.
  - **`OnlineSession`:** o papel, os humanos, o meu controlador, os dos amigos e se a sala fechou, mais
    `attachHost(sim)` e `attachClient(sim, …)`;
  - **quem implementa:** a casca web, com o `net` (`apps/web/src/online-session.ts`), entregando à cena pelo
    `SceneRequest.online`. No Switch ele não existe, e o `platform.online` segue nulo (regra 18).
- **A receita da sala** (`onlineRecipe`): cada um no time que escolheu, no lugar de bots do mesmo time; quem disse
  "tanto faz" vai para o lado com menos gente. O miolo do `seatRecipe` do sofá virou `placeHumans(recipe, sides)`, e o
  sofá não mudou (o P1 segue no time 0). Na cena, a receita online vale inteira, com só os limites do motor nos bots:
  o cliente num celular não corta o que o host montou (a sim mudaria). A distância de visão corta pelo aparelho, porque
  a sim usa a dela.
- **O driver da cena** (`scene/scene-driver.ts`, `createSceneDriver`):
  - **solo e sofá:** o `LocalDriver` de sempre;
  - **host:** o mesmo, com os controladores dos amigos lendo da rede, os eventos e o snapshot indo ao link, e quem sai
    virando bot pelo cérebro de reserva do sofá (M3);
  - **cliente:** a sim criada igual à do host (`createMatchSim`, tirado do `LocalDriver`) e conduzida pelo link, sem
    diretor;
  - a cena fala só com o `SceneDriver`. Diretor opcional (sem "Ajustar desafio" nem pings de bot no cliente), a sim
    não pausa no online e a sala fechada volta ao menu.
- **O "eu" da cena:** a cena supunha em 18 lugares que o jogador local é o controlador 0. Agora é `me = seatCtrl[0]`,
  o mesmo 0 no solo e no sofá; no online, o que o lobby deu.
- **Testes:**
  - a receita com times escolhidos e com "tanto faz";
  - o celular não corta os bots;
  - o driver do host e o do cliente com um online de mentira;
  - de ponta a ponta em Node (`apps/web/src/online-session.test.ts`): o lobby do `net` pelo loopback, o começo, as duas
    sessões e os dois drivers da cena. O amigo anda no host e o cliente vê o mesmo mundo;
  - o golden, o jogo e o `smoke:web` seguem verdes, o menu em 348,3 KB e o Switch com +4 KB.

### 16.8 Fase 4c: as telas do Online (16/11/2026)

- **O caminho:** título → Online (O4: ao lado de Modos; só aparece com `GameDeps.loadOnline`, que só a web passa) → o
  aviso de privacidade na 1ª vez → a casa (o nome, Criar sala, Entrar com código, Privacidade) → a sala → a partida (a
  cena de sempre, com a `OnlineSession`) → de volta à sala.
- **Onde mora:**
  - as árvores das telas em `ui/src/screens/online.ts` e os textos numa terceira tabela (`strings-online.pt-BR.ts`),
    registrada pelo fluxo ao carregar (o menu só ganhou a chave `menu.online`);
  - o fluxo em `game/src/online-screens.ts` (`@boboforces/game/online`). O `game.ts` só tem o botão, a tela `online`
    que delega ao fluxo, o "Usar na sala" da Partida personalizada e a volta da cena;
  - a sala de verdade em `apps/web/src/online-rooms.ts`: o contrato `OnlineRooms`/`OnlineRoom` do `online-api.ts`
    (decisão menor revisável, como o da 4b) feito com o lobby, o repartidor e o transporte do `net`.
- **Os pedaços do build (decisão menor revisável):**
  - o fluxo, as telas, a sala e o núcleo do `net` vão no pedaço da cena; só a rede de verdade
    (`@boboforces/net/rtc`: o Trystero, o noble, as sinalizações e a sala WebRTC) fica num pedaço próprio, de 28,5 KB
    com gzip, pedido junto ao abrir o Online;
  - **motivo:** com o `net` inteiro num pedaço próprio, a `sim` (que o núcleo dele usa) vira um pedaço comum com a cena
    e o empacotador (Rolldown) tira o núcleo do `format` do menu para pedaços à parte; o menu foi a 351,2 KB. Medido
    nas 4 montagens: com o `net` sozinho, 351,2; pedido do `main.ts` direto, 350,0; com o grupo "core" no
    `vite.config`, a `sim` entra na carga inicial; só o `rtc` à parte, 349,2 (o menu volta a ser um arquivo só);
  - **o custo:** quem joga solo baixa o núcleo do `net` e as telas do Online com a cena (~25 KB com gzip); a primeira
    partida fica em 831,9 KB de 1 MB. O teclado do jogo chega pelo pedaço dos editores (`createKeyboard`) pelo mesmo
    motivo (importado direto, ele vira pedaço comum e arrasta o `menu.ts`).
- **O perfil `online@1`** (`format/src/online-profile.ts`, chave `online` do storage, fora do backup): o nome (16
  caracteres, com o filtro do atlas) e a versão do aviso já lido (`ONLINE_PRIVACY_VERSION`; quando sobe, o aviso volta).
- **O aviso de privacidade (O5):** o texto é meu e espera a revisão do Erick antes de publicar. Diz que a conexão é
  direta (quem está na sala pode ver o IP), que os servidores públicos (Nostr e STUN) veem o código e o IP e nunca a
  partida, que não há conta, chat nem servidor do jogo, e pede para jogar só com quem se conhece (menor de 18 combina
  antes com quem cuida dele).
- **A sala:**
  - o código grande, os 4 lugares (nome, time, "host", "você" ou "no resultado"), o "Seu time" (laranja, azul ou tanto
    faz; some quando a partida não tem times), Copiar link e Sair da sala. O host tem também Começar, Escolher partida
    (a Partida personalizada de sempre, com "Usar na sala"), Trancar e Tirar;
  - Voltar não sai da sala (o host a fecharia para todos): leva o foco ao Sair da sala;
  - o lobby ganhou `playing` e `teams` no estado e o `reopen()` do host: no fim da partida a sala volta ao lobby, os
    amigos voltam a `in` e reenviam a escolha, e dá para começar outra;
  - o amigo valida a receita do host (regra 19) antes de entrar; se não passar, a sala acaba com o aviso;
  - os nomes que chegam de outro aparelho passam pelo filtro do atlas (o mesmo do nome de bot, agora em
    `game/src/names.ts`);
  - o código digitado aceita o link inteiro colado (sai do `#sala=`); sem ninguém responder em 20 s, "ninguém respondeu
    nesse código".
- **Na partida:** os humanos com o nome da sala (placar, kill feed e resultado); o amigo sem "Ajustar desafio"; o Sair
  da pausa do amigo sai da sala (um bot assume o lugar dele) e o do host leva todo mundo de volta à sala; o resultado
  online só tem "Voltar à sala"; a sala que fecha não tira ninguém do resultado.
- **O título no celular:** com o Online, a 4ª fileira de botões de toque não cabia (o logo saía da tela). No celular a
  Cena-vitrine sai do título; no PC, fica.
- **Testes:**
  - as telas cabem nos 6 alvos da web e no Switch, com o nome mais largo, e tudo anda no D-pad;
  - o lobby volta da partida e começa outra (`net`); o perfil `online@1` (`format`);
  - a sala da web por uma internet de mentira (`online-rooms.test.ts`): entrar, escolher time, começar, quem chega no
    meio é recusado, quem sai vira bot, a volta ao lobby, outra partida, o host sair, expulsar, sala cheia e o prazo;
  - o jogo inteiro com uma sala de mentira (`game.test.ts`): o aviso na 1ª vez, Criar sala, Começar, a partida do host
    e a volta à sala; o amigo pelo link colado, a sala, a partida, a volta e o Sair da pausa; a receita torta; o Switch
    sem o botão;
  - 1.795 testes; `smoke:web` e `rtc:web` verdes; menu 349,2 KB; Switch 2.996 KB.
- **Revisão (Opus), 5 correções:**
  - **o Começar espera quem está no resultado** ("Esperando Bia voltar do resultado."), e o lado "partida" do
    repartidor é esvaziado a cada começo (no host e no amigo): uma entrada velha de seq alta faria o host recusar as
    novas do amigo pela partida inteira, e um evento velho de tick alto travaria a fila dos novos;
  - **quem sai no meio vira bot pela diferença do estado do lobby**, e não pelo aviso do transporte: o "saí" do amigo
    costuma chegar antes do aviso do Trystero, e aí o peer já não tinha lugar (o teste agora entrega o aviso atrasado);
  - **o nome aparece enquanto é digitado** pelo teclado do sistema, com a dica "Digite e aperte Enter"; no controle,
    sem o teclado do jogo (o pedaço dos editores ainda não chegou), o do sistema não abre (sem Enter nem Esc, o
    jogador ficaria preso);
  - **o pedaço dos editores que chega atrasado** não abre a Partida personalizada da sala por cima de uma partida já
    começada;
  - **um começo torto** acaba a sala para o amigo em vez de derrubar o jogo; os nomes reserva ("Host", "Amigo 2") vêm
    da tabela; o resumo do host passa por um filtro do atlas do HUD (`cleanHudText`).
- **Visto no navegador:** o aviso, a casa e a sala com o código, no servidor de desenvolvimento. Essa sala, sem
  `?sinal=local`, anunciou o código pelos relays públicos (só a sinalização efêmera, como o jogo faz) e foi fechada em
  seguida.

### 16.9 Fases 4d e 4e: o link da sala e a prova pelo jogo de verdade (16/11/2026)

- **O link (4d):**
  - quem abre o jogo por `…#sala=XXXXX` cai no Entrar com o código já posto, depois do aviso de privacidade se for a 1ª
    vez; um aperto entra. Um link sem código válido abre a casa do Online;
  - a casca só repassa o hash (`GameDeps.onlineLink`); quem lê e valida o código é o pedaço do Online
    (`OnlineRooms.codeFromLink`), então o menu não ganha nada do `net` (+0,2 KB, 349,4 no total);
  - o hash não vai a servidor nenhum, e a casca o tira da barra assim que o lê (`history.replaceState`): quem
    recarrega, ou o jogo ao aplicar uma versão nova no título, não cai de novo na mesma sala.
- **A prova (4e, `npm run online:web`):** o build servido pelo `vite preview` e duas abas no Edge headless, pelo
  teclado, como um jogador:
  - o host vai do título ao Online, lê o aviso e cria a sala; o amigo abre o link e entra; o host começa; os dois jogam
    10 s pela rede (WebRTC de verdade entre as abas); o host sai pela pausa e os dois voltam à sala; o host sai da sala
    e o amigo vê "o host saiu";
  - o gancho `window.__bfDebug.online` dá o código, o papel, o estado e quantos estão na sala;
  - a aba de trás roda devagar (o navegador segura os quadros dela): o roteiro traz para a frente a aba que recebe a
    tecla e segura a tecla por 3 quadros do jogo;
  - **sinalização local** (`?sinal=local`, padrão): o amigo entrou em 1,9 s; depois de 10 s o amigo estava 7 ticks
    atrás do host (os 100 ms da interpolação);
  - **relays de verdade** (`--relays`, uma rodada só, como o jogo faz: eventos efêmeros de sinalização nos relays da
    `net.json` e o STUN da Cloudflare): o amigo entrou em 4,4 s; 8 ticks atrás do host; a volta à sala e o fim, iguais.
- **Os prints (4f):** `npm run online:web -- --prints` guarda em `local/m5/prints/` as 21 telas do caminho (título, aviso,
  casa, link, procurando, as salas do host e do amigo, Escolher partida, as duas partidas e pausas, o resultado online, a
  volta e o "host saiu") e o host num celular de 667×375 com toque. A aba que vai para trás volta pausada (o jogo pausa
  quando ela some; no online a partida não para): o roteiro só aperta Esc quando ela não está.


### 16.10 Fase 5a: as ausências (16/11/2026)

- **O host em segundo plano:** quando a aba some (`platform.lifecycle.onVisibility`), o driver do host avisa os amigos
  pelo canal confiável (`MSG.hostAway`, do lado "partida" do repartidor); os amigos também contam 3 s sem snapshot novo
  (`HOST_SILENT_S`) como host ausente. Ausente, o cliente não prediz nem manda entradas, e a cena mostra a faixa na
  plaquinha da dica:
  - **coop (Bobo Zombies):** "O host saiu do jogo por um instante." e a partida espera (`waitsForHost`);
  - **PvP:** "O host saiu do jogo: acaba em N s." e, aos 10 s (`HOST_AWAY_END_S`), o resultado do último snapshot. O
    host que volta depois de 10 s encerra a dele com o placar daquela hora (`Sim.finish()`, novo: a partida acaba com
    quem está na frente, ou empatada).
- **O amigo AFK ou com a aba escondida:** o host conta as entradas de verdade que chegam de cada amigo
  (`RemoteInputBuffer.activeReceived`: algo apertado, andando ou a mira mexendo). 60 s sem nenhuma (`AFK_S`) e um bot
  assume a vaga (o cérebro de reserva do sofá); a próxima devolve. Com o bot no lugar, a entrada do amigo não é lida (o
  tiro do bot não volta no tempo pelo que o amigo via). Medir pelo que chega, e não pela fila consumida, evita o vaivém
  da volta: a fila atrasada ainda tinha entradas paradas e o bot voltava logo depois de sair.
- **Testes:** o aviso e o silêncio de 3 s no `net` (a predição para e volta); o AFK de ponta a ponta pela sessão da web
  (61 s parado, o bot assume; um passo devolve); o driver da cena (o PvP acaba com o host fora por 10,5 s; não com 9 s
  nem no coop); a faixa e o resultado no jogo inteiro. 1.804 testes; menu em 349,4 KB.
- **No Edge headless** a aba de trás não fica "escondida" (o `online:web` não vê o aviso); o aviso fica coberto pelos
  testes do `net` e da cena.

### 16.11 Fase 5b: a queda e a volta (16/11/2026)

- **O id do aparelho:** 16 dígitos hexadecimais, sorteados na 1ª vez e guardados no perfil `online@1` (campo `id`). Vai
  no hello, que ganhou 64 bits no fim: o **protocolo passou a 2** (quem estiver no 1 ouve "atualize"; o `net.json`
  publicado acompanha). A recusa do host continua levando só o hello sem id.
- **O host lembra:**
  - quem sai durante a partida (por queda, pelo Sair ou pelo aviso do transporte) fica guardado pelo id; se o mesmo
    aparelho voltar com a partida rodando, entra mesmo com a sala trancada, no lugar antigo se estiver livre, e recebe
    o começo com o lugar novo. A sessão do host devolve a ele o controlador (que estava com um bot): o cliente antigo
    sai do `NetHost`, o novo entra, e o primeiro snapshot vai completo;
  - quem ele tirou fica barrado por id (`REJECT_REASON.kicked`: "O host tirou você da sala"), mesmo com a sala aberta;
  - de volta ao lobby, a lista de quem caiu se apaga (quem voltar entra como qualquer um).
- **O amigo que perde o host:**
  - se o host fechou a sala de propósito, ele avisa antes (`MSG.close`; a conexão só fecha 300 ms depois): "O host
    saiu: a sala acabou";
  - sem o aviso, a conexão caiu (a do amigo ou a do host): o amigo sai da sala do Trystero, entra de novo no mesmo
    código e manda o hello com o mesmo id, por até 20 s (`RECONNECT_TIMEOUT_MS`), com a tela "A conexão caiu: voltando à
    sala XXXXX…". No meio de uma partida, a cena fecha e abre de novo quando o começo chega (decisão menor revisável:
    trocar a conexão por baixo da cena seria mais trabalho para um caso raro).
- **Testes:** o lobby e o hello com o id; na sala da web, a queda no meio da partida (a internet de mentira derruba a
  conexão sem aviso): o amigo volta jogando, com o mesmo controlador, e o link do host entrega a volta; quem foi tirado
  é barrado ao tentar de novo e outro aparelho entra; o host que fecha não faz ninguém tentar voltar; sem o host,
  desiste em 20 s; no jogo, "voltando à sala" e de volta à partida. `online:web`, `rtc:web` e o smoke verdes; menu em
  349,4 KB.
- **De passagem:** os testes de áudio que sintetizam e renderizam (o `synth-game` e a música do Bobo Zombies) ganharam
  30 s de prazo: sozinhos levam ~2 s, mas passavam dos 5 s com a suíte inteira em paralelo.

### 16.12 Fase 5c: versões diferentes (16/11/2026)

- **Quem está na versão antiga** (a sala acabou com `update-self`): a tela diz "Seu jogo está desatualizado: falta a
  versão nova", o jogo pede ao service worker que procure agora (`UpdateService.check()`, novo e opcional: a web chama
  o `registration.update()`) e o botão Atualizar acende quando ela chega ("A versão nova chegou: aperte Atualizar.",
  com o foco nele); apertar aplica e recarrega (`apply()`, o mesmo do título). Sem service worker (o servidor de
  desenvolvimento), a linha diz para recarregar a página.
- **O host** fica sabendo de quem a versão recusou (`LobbyHost.onVersionReject`, com o veredito do lado dele, e
  `OnlineRoom.takeVersionNotice()`): "Um amigo tentou entrar com o jogo desatualizado: ele precisa recarregar a
  página." ou, quando é o host que está atrás, "Um amigo tem uma versão mais nova: atualize o jogo antes da próxima
  partida." (e a procura começa).
- **Quem está na mais nova** continua ouvindo "O jogo do host está desatualizado: ele precisa recarregar a página."
  (desde a 4a).
- **De passagem:** dois testes do `mapc` que montam o mundo e compilam o Construto ganharam prazo (6,4 s e 32,9 s com a
  suíte inteira em paralelo).

### 16.13 Fase 5d: ping e emotes (16/11/2026)

- **Pela sim, como os outros botões** (vale no sofá e no online; o evento vai aos amigos como os outros): os botões de
  aviso e de emote já existiam no `InputFrame` e no mapeador (aviso: botão do meio do mouse, N no outro perfil do
  teclado, direcional para cima; emote: B, direcional para baixo), mas nada os usava. O `signalSystem` (novo, depois do
  corpo a corpo) lê o aperto (`inButtons & ~prevButtons`) e solta o evento `signal`:
  - **kind 0, o ping:** o ponto onde a mira bate no que tapa a vista, até 80 m (sem bater, no fim do alcance);
  - **kind 1..4, os emotes:** um dos 4 balões fixos ("Boa!", "Valeu!", "Bora!", "Ops!"), e cada aperto passa para o
    próximo;
  - um aviso por bobo a cada 0,75 s, e segurar não repete. Os contadores ficam no `SimContext` (`signals`), fora do
    hash e do snapshot: o golden não mudou.
- **Na tela:** o ping aparece para o time de quem mandou (no FFA, só para ele) como o losango âmbar dos avisos dos bots,
  por 2,5 s; o emote vira um balão na plaquinha do HUD, em âmbar, em cima da cabeça do bobo, para todos, por 2,5 s (um
  balão por bobo: o novo troca o anterior).
- **Decisão menor revisável:** balões de texto no lugar das 4 poses do `arte-ux` (o contrato de emote do
  `ActorBuffer` ainda não existe). As 4 frases são da tabela (`emote.1..4`).
- **Testes:** a sim (o ping no chão olhando para baixo e no fim do alcance olhando para o céu, segurar não repete, o
  intervalo, o emote de 1 a 4 e de volta ao 1), o formato do evento pela rede, o balão no HUD (dentro da vista; fora
  dela, nada) e, no Edge, o balão e o ping numa partida em 3ª pessoa. Switch +6 KB.

### 16.14 A revisão da fase 5 (16/11/2026)

Um revisor (Opus) leu as 4 partes e achou 5 problemas e 3 menores, todos corrigidos:

- **AFK e depois saiu de vez:** a saída zerava a atividade (-1), o que parecia "voltou", e o bot soltava a vaga sem
  ninguém no lugar. Agora sem cliente não há o que medir, e o código da mudança separa "voltou do AFK" de "caiu e
  voltou" (`ONLINE_CONTROL`: `away`, `back`, `rejoined`, em `controlador * 4 + código`); só a volta depois de cair
  devolve o controlador à rede.
- **A volta antes de o host ver a queda** (o celular trocou de rede: o lado do amigo cai na hora, o do host só depois
  do prazo do ICE): o hello novo com o mesmo id ouvia "sala trancada" e a sala acabava. Agora o host tira a conexão
  antiga e trata a nova como volta; e o amigo que ouvir "trancada" ou "cheia" enquanto volta tenta de novo a cada
  1,5 s até o prazo de 20 s.
- **A queda e a volta na mesma leitura do lobby** (a aba do host parada): a diferença do estado não via a saída e a
  sessão não trocava o peer. Agora a volta põe a saída antes dela.
- **"Host ausente" falso no começo:** um amigo cuja cena carregava 3 s antes da do host (o celular demora) via a faixa e
  parava. Agora antes do 1º snapshot não é ausência (só o aviso do host conta).
- **O PvP acabando pela minha queda:** 10 s de silêncio também podem ser a conexão do amigo caindo, e aí a sala já
  tenta voltar. Agora só o aviso do host (`hostAwayNotified`) conta os 10 s; o silêncio mostra só a faixa.
- **Menores:** o id do aparelho sai do sorteio forte do navegador (`OnlineRooms.newDeviceId`, com o `crypto`; antes
  vinha de um RNG semeado pelo relógio do boot); `takeLeftSlots` e `takeRejoined` devolvem a mesma lista vazia em vez de
  alocar a cada quadro; o evento `signal` foi para o fim do esquema (os índices dos outros eventos não mudam).
- **Testes novos:** a queda só do lado do amigo (a volta pega o boneco e o aviso atrasado da conexão antiga não a
  tira), o AFK seguido da saída, o 1º snapshot demorado e o silêncio sem fim no PvP. O teste de capacidade da sim
  ganhou prazo (passava dos 5 s com a suíte em paralelo).

### 16.15 Fase 6a: a partida da sala (17/11/2026)

- **Os cards da sala** (`onlineMatchScreen`, no pedaço do Online): o mesmo desenho dos Modos (`modesScreen`, que
  ganhou o `titleKey`), com Times, Todos contra todos, X1, Bobo Zombies, Surpreenda-me e Personalizada. O Escolher
  partida do host abre os cards com o foco no último escolhido; Voltar volta à sala.
- **As receitas** (`game/src/online-presets.ts`, puro): feitas para 1 humano no time 0, como os presets do sofá, e o
  `onlineRecipe` põe os amigos no lugar de bots. Times: 4 contra 4 no Construto; Todos contra todos: 8 bobos; X1: TDM de
  1 por lado no Ringue, que não tem FFA (com 4 jogadores vira 2 contra 2); Bobo Zombies: o Sofá Zombies (Base
  Abandonada, 10 ondas, 3 bots de apoio). Todas com 5 min (o Zombies, sem tempo). O Surpreenda-me é o sorteio de
  sempre (`rollSurprise`, por `OnlineFlowDeps.surprise`); a Personalizada é a de sempre, e o Voltar dela volta aos
  cards sem mudar a partida.
- **Decisão menor revisável:** o X1 é um TDM e não um FFA, porque a arena pequena (o Ringue) não tem FFA. Com 2
  jogadores dá no mesmo; os presets "X1 Sniper" e "X1 livre" do GDD continuam para quando o FFA tiver arena pequena.
- **Teste** (`apps/web/src/online-modes.test.ts`): FFA (3 humanos e 5 bots), X1 (só os 2) e Bobo Zombies (2 humanos e
  1 bot de apoio, 1 onda, pool de 16) pela rede de mentira (60 ms, variação e 3% de perda), com os mapas de verdade. O
  amigo termina com o mesmo fim, placar, mortes, pontos, onda e portas que o host. FFA: 6,0 KB/s do host para cada
  amigo; X1: 3,0 KB/s; Zombies: 5,3 KB/s. Os 3 rodam em 12 s.
- **A tela dos Modos:** o teste de layout só montava 3 cards. Com os 6 de verdade, "PARTIDA PERSONALIZADA" passava do
  botão em 1280×720 (440 px em 416) e, no celular de 1334×750, o título entrava na margem de cima. O card agora diz
  "Personalizada" (`mode.name.custom`; o título da tela continua "Partida personalizada") e os cards ficaram mais
  justos (respiros menores). O teste monta os 6 cards nos dois lugares.

### 16.16 Fase 6b: o host no celular (17/11/2026)

- **O teto da sala** (`roomLimits` e `capRoomRecipe`, em `game/src/online-presets.ts`): o do aparelho do host como
  host (`hostMaxBots`/`hostMaxZombies` dos perfis: 8 e 16 no celular, 40 e 60 no PC). **Decisão menor revisável:**
  com um celular entre os amigos, vale também o teto do celular (12 bots, 24 zumbis, 90 m de visão), pela regra do GDD
  §2 ("no online vale o menor teto entre os participantes"), para o amigo no celular não desenhar 40 bots. A escolha de
  cada um leva `mobile` (`LobbyChoice.mobile`, só quando é `true`: um jogo de antes manda sem, e o protocolo não
  muda). O corte tira bots do lado com mais bobos, um de cada vez, do fim da lista (empate: o adversário do host), e
  baixa o `viewDistanceM`; dentro do teto, a receita fica a mesma (o mesmo objeto). O resumo que os amigos veem é o
  da partida cortada e muda quando um celular entra ou sai; o host vê "Com celular na sala, a partida vai com até N
  bots".
- **O pool de zumbis** (`LobbyStart.zombies`, 0..64): o host manda o dele (o `maxZombies` da sala) no começo, e a
  cena do amigo cria a sim com o mesmo número (`OnlineSession.zombiePool`). Antes, um amigo no celular (24) com host no
  PC (60) tinha uma sim de outro tamanho que a do host.
- **Os snapshots a 20 Hz:** `OnlineRooms.create(choice, snapshotHz)`; o flow pede 20 no celular e 30 no PC
  (`hostSnapshotHz`). O welcome leva o ritmo ao amigo, e a sessão do cliente usa o do welcome. A interpolação continua
  em 100 ms: a 20 Hz o p99 sobe de 2 para 5 cm (PERF §1i), invisível num bobo, e não vale somar 25 ms de atraso a
  todos os amigos de um host no celular.
- **O aviso:** na sala, o host no celular vê "Você é o host: não troque de app durante a partida" (`hints` da
  `onlineRoomScreen`, no lugar onde o amigo vê "Esperando o host começar"). O Wake Lock da partida já existia
  (`platform/lifecycle.ts`).
- **Testes:** os tetos e o corte (`online-presets.test.ts`); a escolha com `mobile` e o pool no começo
  (`lobby.test.ts`); a sala da web com celulares e o pool chegando à sessão do amigo (`online-rooms.test.ts`); o host
  no celular e o host no PC com um amigo no celular pelo jogo (`game.test.ts`); a partida do `match.test` também a
  20 Hz; e Times nos mapas de verdade a 20 e a 30 Hz (`online-modes.test.ts`). O layout da sala com as duas linhas
  novas cabe nos 6 alvos.

### 16.17 Fase 6c: a prova dos modos (17/11/2026)

- **`npm run online:web`** passa pelos cards: o host escolhe o X1 antes de o amigo chegar, os dois jogam 10 s no
  Ringue pela rede (WebRTC de verdade entre as abas), voltam à sala, o host escolhe o Bobo Zombies e os dois jogam na
  Base Abandonada (com o pool do host), voltam e o host fecha a sala. O roteiro confere pelo log do host que cada
  partida começou com o modo certo. Com `--prints`, as capturas novas: `partida-da-sala`, `sala-amigo-zombies` e
  `zombies-amigo`; a sala do host no celular já mostra o aviso.
- **O texto dentro do card** (`expectCardsFit` no `fonts-in-use.test.ts`): o `expectNoOverflow` só conferia a tela, e
  as capturas mostraram as descrições do X1 e do Surpreenda-me passando por baixo do card vizinho. Com a checagem nova
  nos 8 alvos, apareceram também as do Bobo Zombies (3 px) e do Training (12 px) nos Modos do Switch 4:3. Todas
  ficaram mais curtas; o respiro entre o botão e a descrição voltou a 8 (o contorno do foco encostava no texto).

### 16.18 A revisão da fase 6 (18/11/2026)

Um revisor (Opus) leu as 3 partes. Nada grave; 2 problemas e 6 menores, todos corrigidos:

- **O resumo era o da partida escolhida, não o da jogada:** no X1 com 4, os amigos liam "1 contra 1" e jogavam 2
  contra 2, sem bot (e sem o "Normal"). Agora o resumo sai da receita com os jogadores de agora nos times
  (`playedRecipe`: o teto e o `onlineRecipe`, o mesmo que o Começar monta) e muda quando alguém troca de time.
- **O aviso "até N bots" com bot nenhum cortado:** o `capRoomRecipe` devolve outra receita também quando só baixa a
  visão. O aviso agora compara o total de bots (`botsCut`).
- **Menores:** o foco do Escolher partida voltava no card da sala anterior (o `lastCard` volta ao Times numa sala
  nova); o comentário de um teste do corte dizia 7 bots onde são 8; a checagem do card confere também a borda de
  baixo, e o comentário do `expectNoOverflow` voltou para cima dele.
- **Testes que faltavam:** a cena do amigo cria a sim com o pool que veio na sessão (`game.test.ts`: 2 humanos e 5
  zumbis, e não os 60 do PC); o resumo cortado quando um celular entra e o inteiro quando ele sai ("10 contra 10" →
  "7 contra 6" → "10 contra 10"); o começo que volta para quem caiu leva o pool; e o teste dos modos cria cada sim com o
  pool da própria sessão, como a cena faz. Os mapas de verdade no Node ficaram num ajudante só
  (`apps/web/scripts/real-maps.ts`), que o bench de rede também usa.

### 16.19 Fase 7a: a rede à vista (18/11/2026)

- **Os números** (`OnlineNetStats` no `online-api`, `stats` nos dois links): bytes mandados e recebidos pela partida,
  amigos ligados, snapshots (montados no host, aplicados no amigo), o atraso do que o amigo mostra (ticks atrás do
  snapshot mais novo) e as reconciliações e predições erradas. A casca web conta os bytes num repassador do lado
  "partida" do repartidor (`countingEndpoint`, sem alocar por quadro: o `poll` passa sempre o mesmo repassador); o
  resto vem do `NetHost` e do `ClientDriver`. O `SceneDriver` expõe `net` e `lastNetMs` (o host mede o `receive`
  e o `afterTicks` com o `now` da cena).
- **O F2** (`DebugPanelModel.net*`): uma linha a mais só no online, "Rede (host)" ou "Rede (amigo)", com as taxas de
  cada segundo. Os textos ficam na tabela extra (o menu não paga).
- **A linha `[rede]`** a cada 30 s de partida online, com as médias da janela: no host, a rede, a sim e a IA por
  quadro, o fps, o que sobe e desce por amigo e os snapshots por segundo; no amigo, o que desce e sobe, os snapshots,
  o atraso, as predições erradas, o host ausente e o fps. As janelas usam o relógio da plataforma (KB/s de verdade): o
  `dt` da cena tem teto de 0,1 s, e a aba de trás contaria o tempo devagar. A 1ª amostra é a base (a carga e o 1º
  snapshot completo não entram).
- **O bench de rede** (`npm run bench:rede`, `apps/web/scripts/bench-rede.ts`, no Node): o host com os mapas de verdade
  (`real-maps.ts`), a IA e 3 amigos pela rede de mentira, nos casos do celular (8 bots, 20 Hz), do PC (40 bots, 30 Hz)
  e do Bobo Zombies (pool de 16 e de 60, com a horda no máximo). O relógio da rede envolve o `receive` e o
  `afterTicks` do link; o trabalho dos amigos de mentira fica à parte. Números no PERF §1i.
- **`online:web`:** `--partida N` deixa o X1 rodar N segundos (com 40, sai uma linha `[rede]` de cada lado, que o
  relatório guarda em `steps.rede`); com `--prints`, o F2 do host e do amigo.

### 16.20 Fase 7b: o roteiro e o Online escondido (19/11/2026)

- **O roteiro** (`docs/ROTEIRO_M5.md`): o teste com amigos da fase 8, com os critérios 2 e 3 do plano. O host no PC
  com 3 amigos (cada modo, ping e emote, as quedas, o AFK, o host ausente, Tirar e sair) e o host no celular (8 bots, o
  Bobo Zombies, trocar de app). O que mandar no fim: o relatório de cada aparelho, com as linhas `[rede]`.
- **Decisão menor revisável: o Online escondido no site** (`ONLINE_OPEN` em `apps/web/src/main.ts`). Para o teste
  com amigos precisar só do "pode publicar" (e não de abrir o Online ao público, O6), o título só oferece o Online:
  - no `npm run dev`;
  - com `?online` no endereço (o aparelho lembra, na chave `boboforces:online-teste`);
  - para quem abre o link de uma sala (`#sala=`);
  - no teste das abas (`?sinal=local`).

  Sem isso, o `loadOnline` não vai ao `startGame` e o título fica como antes do M5. Abrir ao público é
  `ONLINE_OPEN = true`. O `online:web -- --relays` abre o host com `?online`. O menu continuou em 349,5 KB.
- **No celular não há F2:** os números do host no celular (o critério 3) vêm das linhas `[rede]` do "Copiar relatório",
  que trazem o fps, a sim, a IA e a rede (fase 7a).

### 16.21 Fase 7c: a rodada 20 de prints (19/11/2026)

- **As capturas novas** (`npm run online:web -- --prints`): os Modos no PC e no celular (do título: baixo e
  confirmar, e o roteiro recarrega a página para o foco voltar ao Jogar), e a faixa do host ausente no Bobo Zombies. Para
  ela, o roteiro para o JavaScript da aba do host pelo depurador do Edge (`Debugger.pause` numa sessão CDP), como o
  celular que suspende a aba sem avisar; o amigo vê a faixa depois de 3 s e a partida espera. O
  `Page.setWebLifecycleState` (congelar) não pegou no headless.
- **A página** (`local/m2/montar-pagina-r20.mjs`, por cima do montador gerado da rodada 19): seções 88–94 e as
  perguntas T1–T5; as imagens da rodada 19 saem das cópias dela (`pagina-r19/`), porque o `local/m5/prints` foi
  recapturado com outras partidas. Publicada como versão 24 da página das rodadas.

### 16.22 A revisão da fase 7 (19/11/2026)

Um revisor (Opus) leu as 3 partes e achou 5 problemas e 3 menores, todos corrigidos:

- **Os snapshots por segundo do host saíam divididos pelos amigos:** o contador do `NetHost` é um por snapshot (para
  todos), não um por amigo. Com 3 amigos a 20 Hz, o F2 mostrava 7. Agora só os bytes são por amigo.
- **O Online escondido sumia para quem veio pelo link e recarregou:** o hash sai da barra no boot, e o Atualizar (versão
  antiga) ou a aba que o Android descarta recarregam sem ele. O link agora também fica lembrado no aparelho.
- **A aba de trás diluía a média de 30 s:** o `sampleNet` só roda com quadros, e a janela seguinte dividia pelo tempo
  parado (2 min no WhatsApp viravam "fps 7"). Uma amostra que chega depois de 2,5 s recomeça a janela.
- **O "por amigo" usava os amigos do fim da janela:** agora soma amigos × segundos a cada amostra.
- **A base:** a 1ª janela começa quando a partida anda (o host mandou o 1º snapshot; o amigo já mostra um), sem a carga
  de cada lado nem o 1º snapshot completo.
- **Menores:** o roteiro das abas solta o JS do host num `finally` (uma captura que falha não deixa a aba parada); o
  repassador dos bytes devolve o handler de antes; o PERF diz que os KB/s são da carga útil (sem o envelope da WebRTC).
- **Testes novos:** a linha do host com 3 amigos (10 snapshots/s, 10 KB/s por amigo) e 2 min de aba atrás que não diluem
  a linha seguinte do amigo.

### 16.23 O Online no ar (19/11/2026)

- **Decisão #80:** o Erick pediu para publicar e deixar o Online aberto. `ONLINE_OPEN = true`; o push `153bcce..2980ed8`
  levou o refino, o M4 sem o console e o M5 até a fase 7 (46 commits). CI e deploy no Pages verdes.
- **No site publicado:** o `smoke:web -- --url` passou (na 1ª rodada o splash levou 1,13 s, com a CDN fria logo depois
  do deploy; na seguinte, dentro do 1 s). O `online:web -- --relays --url https://erereck.github.io/boboforces/` (a
  opção nova `--url` roda o roteiro das abas contra o site, sem o servidor local) jogou o X1 e o Bobo Zombies entre duas
  abas pelos relays de verdade: o amigo entrou em 5,0 s, e a sala acabou para ele quando o host saiu.
- **O que fica para o Erick** (fases 8 e 9 do plano): o teste com amigos (`docs/ROTEIRO_M5.md`), o TURN (O3) e a revisão
  do aviso de privacidade (O5), que foi ao ar com o texto do Claude.

## 17. M6: modos de festa (plano em `docs/PLANO_M6.md`)

### 17.1 Fase 0: a página Mais modos (19/11/2026)

- **O card:** nos Modos, o Bobo Training deu lugar a "Mais modos" (os 6 cards já ocupavam as 3 fileiras que cabem no
  celular). A página (`screen: 'more'`) usa o desenho dos Modos (`modesScreen` com `titleKey`); os cards e as receitas
  (`MORE_MODE_CARDS`, `moreModePreset`, em `game/src/more-modes.ts`) e os textos (a tabela extra) moram no pedaço dos
  editores, fora do menu da web (349,7 de 350 KB). Cada card começa direto, como o Bobo Zombies dos Modos.
- **Decisão menor revisável:** o Training foi para a página nova, como 1º card (fica a 2 cliques). A pergunta vai à
  próxima rodada de prints.
- **Achado:** a chamada `registerStrings(STRINGS_EXTRA_PT_BR)` solta no topo do `editors.ts` sumia do build da web (o
  pacote é `sideEffects: false`): antes da 1ª partida, os textos da tabela extra (a frase de ajuda da Partida
  personalizada e a página nova) ficavam crus. Agora o `editors.ts` exporta a tabela (`EXTRA_STRINGS`) e o `game` a
  registra ao receber o módulo; no build, a tabela foi para um pedaço que os editores e a cena dividem.

### 17.2 Fase 1: Domination (19/11/2026)

- **A sim** (`sim/src/systems/domination.ts`, passo entre o dano e as regras): os pontos vêm do mapa
  (`markers.domination` → `SimMap.controlPoints`), só com `mode: 'warfare.domination'`. O progresso vai de -1 (do time
  1) a +1 (do time 0): o ponto do outro time primeiro volta a neutro. Captura em 5 s com 1, 3,75 s com 2 e 2,5 s com 3+;
  com os dois times em cima, nada anda; vazio, volta devagar ao estado do dono. Cada ponto dominado soma 1 por segundo
  ao time (`scoreTicks`); os abates não contam no placar do time. O estado entra no hash e no snapshot da sim só nesse
  modo (`SNAPSHOT_VERSION` 11; os goldens do Warfare e do Zombies não mudaram). Evento novo: `point` (`captured` ou
  `neutralized`).
- **A IA** (`pickPointGoal` no `soldier.ts`): no Domination, o objetivo de passeio é um ponto. Um ponto do time sendo
  tomado vem primeiro; quem ataca vai ao ponto que não é do time (o mais perto, às vezes outro); 1 em cada 3 defende.
  Golden: 4 contra 4 bots Normal no Construto, `97f2f078` (capturas 2/3, o time 1 fecha 200 a 101).
- **O HUD:** embaixo do placar, A, B e C na cor do dono, com a barra da captura na cor de quem ganha o ponto
  (`HudSharedModel.points`); em cima de cada anel, a letra (`HudModel.pointMarks`); no kill feed, "Laranja capturou
  Ponto B". O anel do chão do Construto ainda não muda de cor.
- **A rede:** o dono e o progresso (em milésimos) de cada ponto entram nos globais do snapshot, só nesse modo, e o evento
  `point` no fim do esquema: `PROTOCOL_VERSION` 3. Pela rede de mentira, com o Construto de verdade, o host, 1 amigo e
  6 bots terminam com os mesmos pontos e o mesmo placar (5,2 KB/s do host para o amigo).
- **Os menus:** o Domination entra no ciclo de modos da Partida personalizada (Times → Todos contra todos →
  Domination → Zombies; com os times do TDM e a meta 200), e por ela na sala do Online; o Construto lista o modo no
  `.bfmap`.

### 17.3 Fase 2: Gun Game e Infection (19/11/2026)

- **A receita:** os dois são regra sobre o Warfare, sem modo novo (e sem nome novo no menu, que está no teto). O Gun
  Game é `weapons.ladder` (ids de arma, 2 a 12, na ordem) sobre o FFA; o Infection é o bloco `infection` (`speed`, a
  velocidade dos infectados, padrão 1,2) sobre os Times. O validador conhece os dois.
- **A sim** (`sim/src/systems/party.ts`, `ctx.party`):
  - **Gun Game:** o nível mora nos pontos (`SimState.points`, que o snapshot e a rede já levam; o protocolo não muda). O
    loadout do spawn vira só a arma do nível (`partyLoadout`); o abate sobe um nível e troca a arma na hora
    (`partyKill`); morrer pela faca desce um; quem abate com a última arma vence (`winnerEntity`); no fim do tempo,
    vence o nível mais alto (o `leader` do FFA olha os pontos).
  - **Infection:** time 0 sobrevivente, time 1 infectado. Na largada, sem infectado, um sobrevivente sorteado
    (`rngParty`) vira infectado na hora; quem morre vira infectado ao renascer (a faca e a velocidade pelas regras do
    bobo, `rules.speed`). O `partySystem` põe no placar quantos há de cada lado e decide: ninguém sobrou, os
    infectados; o último tick do tempo, os sobreviventes. O `rulesSystem` encerra com o que o modo decidiu.
  - O estado (o sorteio, quem venceu) entra no hash e no snapshot da sim só nesses modos (`SNAPSHOT_VERSION` 12).
- **Goldens** (8 bots Normal no Construto, semente 42): Gun Game `6595bdd9` (um bot fecha a escada em 3.707 ticks);
  Infection `ffb3e5cb` (os 8 infectados em 7.648 ticks). Os do Warfare, do Zombies e do Domination não mudaram.
- **O jogo:** os cards Gun Game e Infection na página Mais modos (`moreModePreset`). No Gun Game, o HUD mostra "NÍVEL n"
  no lugar dos abates (`HudModel.pointsIsLevel`); nos dois, a tela de morte não oferece a escolha da arma. O infectado
  tem a cara do bobo-zumbi comum (a figura troca quando o time muda, inclusive o 1º infectado, que muda vivo).
- **Espaço no menu:** as ações das telas de edição (Partida personalizada, Laboratório e Oficina) foram para um módulo só
  delas (`ui/src/screens/editor-actions.ts`). Com as ações no mesmo arquivo da tela, o `game.ts` (o menu) puxava a tela
  inteira para o pedaço do menu; agora as telas vão com os editores, e o menu caiu de 349,8 para 349,1 KB.
- **O infectado pela rede:** a velocidade dele (1,2x) mora nas regras do bobo, que não viajam no snapshot; a predição do
  amigo infectado andava como sobrevivente e era puxada de volta a cada snapshot. Agora o `Sim.remote.commit` acerta a
  velocidade pelo time (que viaja). Teste: o amigo infectado desde o começo, 0,4% de predições erradas (21 em 5.308).

### 17.4 Fase 3: Juggernaut (19/11/2026)

- **A receita:** `mode: 'juggernaut'` (o id de conteúdo já existia), com os caçadores no time 0 e o time 1 vazio; o
  card é a variante Rodízio (`moreModePreset('juggernaut')`: Construto, 8 bobos, 150 pontos ou 10 min). O modo joga
  com as regras do Warfare (`isWarfareMode`: regeneração, respawn, caixinha de munição). A variante Fixo (rodadas de
  3 min com rodízio) fica para quando houver rodadas (BoboStrike, M7).
- **A sim** (`sim/src/systems/party.ts`, `PartyState.jugg`):
  - O Jugg é o único bobo do time 1. Na largada (e sempre que falta um), um caçador vivo sorteado (`rngParty`) vira o
    Jugg; quem dá o golpe final no Jugg vira o próximo na hora (o time, a vida cheia de Jugg, só a Big Brrt na mão), e o
    caído volta a caçar (renasce com o loadout e a vida de sempre).
  - **As regras do Jugg** (vida de `300 × caçadores`, mínimo 1000; 0,75x; `headshotImmune`; reserva infinita) vão nas
    regras do bobo (`ctx.rules`, fora do estado). As de antes ficam guardadas em `PartyState.jugg` e voltam quando ele
    cai. Como as regras saem do time (que o estado leva), o `syncJuggRules` as acerta a cada tick no host, ao ler um
    snapshot e no `Sim.remote.commit` do amigo (a predição do amigo Jugg anda a 0,75x como no host).
  - **Os pontos:** cada segundo vivo como Jugg vale 1 ponto (`SimState.points`; o relógio do segundo é
    `PartyState.juggTicks`). A meta (`scoreLimit`) dá a vitória a ele (`winnerEntity`); no fim do tempo, o `leader`
    olha os pontos de cada um, como no FFA (o Juggernaut é de cada um, mesmo com os caçadores no mesmo time). O placar
    dos times não anda.
  - **Os spawns:** todos começam espalhados (o sorteado não nasce no meio dos caçadores) e os caçadores renascem em
    qualquer ponto (longe do Jugg), não numa base.
  - O estado (o sorteio, o vencedor, `juggTicks`) entra no hash e no snapshot só no modo (`SNAPSHOT_VERSION` 13).
- **A Big Brrt** (`WEAPON_BIG_BRRT` = 12, fora de `WEAPONS` como o Desmontador): 15 de dano, 1200/min. O pente é o
  calor: 120 tiros são os 6 s de fogo contínuo; parada por 0,3 s, ela esfria 60 tiros por segundo; no zero, a recarga
  (2,5 s) é o superaquecimento. O modelo (`model:big-brrt`, 15 caixas, 180 triângulos: o feixe de 4 canos, a caixa de
  munição amarela, a alça) usa a 31ª das 32 camadas do `modelos64`; o tiro é o da SMG uma quarta abaixo, 20% mais
  baixo.
- **A IA:** no Juggernaut, o passeio do caçador é um nó a até 5 m do Jugg (o grupo cerca, em vez de fazer fila) e o do
  Jugg é o caçador vivo mais perto (`pickJuggGoal`).
- **O jogo:** o HUD mostra os PONTOS de Jugg e, para o Jugg, a vida dele (a mesma conta da sim); a plaquinha JUGG fica
  sempre na tela de quem caça (`projectToEdge`: fora da vista ou atrás, vai para a borda na direção dele); o kill feed
  avisa "Fulano virou o Jugg"; o placar do alto mostra só o relógio; o resultado é de cada um (o vencedor e os pontos).
- **A rede:** nada novo no protocolo (o time, a vida e os pontos já viajam); a Big Brrt, o Jugg e os pontos do
  Domination entraram no hash de conteúdo (quem está com o jogo velho vê "Atualize a página").
- **Golden** (8 bots Normal no Construto, semente 42, 3 min): `f7c0ff3a`, com 4 Juggs e o melhor com 71 pontos. Os
  outros goldens não mudaram.
- **A revisão (Opus)** achou 7 coisas, corrigidas antes do commit:
  - **(alta)** quem a sala ou o sofá punha no time 1 começava Jugg com 100 de vida (ou dois Juggs). Agora todos nascem
    caçando (o `createSim` põe o time 0 no Juggernaut), o `juggernautSystem` rebaixa qualquer Jugg a mais, e a sala e
    o sofá não oferecem a escolha de time no modo;
  - a Big Brrt não recarrega no botão (o R do bot no passeio a travava 2,5 s): só o superaquecimento trava;
  - o som do fim é o de cada um (`soloWinner`), como o resultado;
  - a predição do amigo acerta as regras do Jugg pelo time mais novo (`SimPredict.load`), e a barra de vida do Jugg
    não passa do cheio enquanto os times atrasados chegam;
  - o Destravar que manda o Jugg para um spawn não o cura nem dá proteção;
  - o placar do Tab é de cada um (pelos pontos de Jugg) e o Ajustar desafio mexe em todos os bots;
  - o P1 que vira o Jugg continua com o Meu Bobo.
- **O smoke da web** (`scripts/smoke-web.ts`): o mesmo build deu de 0,4 a 3,1 s de splash no runner do CI (a 1ª aba de
  um navegador recém-aberto paga a partida do processo da GPU), e o CI do 72a34e5 caiu por isso. Acima do limite, o
  splash é medido de novo em até 2 abas novas e vale a menor (`splashTriesMs` no relatório). Decisão minha, revisável.
- **Online:** o amigo caçando numa sala de 90 s (a meta não chega): o Jugg troca de mãos igual nos dois lados, o mesmo fim e os mesmos pontos, 0,33% de predições erradas (9 em 2.694).

### 17.5 Fase 4a: os modificadores e o Bobo Chaos (19/11/2026)

- **A receita** (`format`): `modifiers` (lista de ids de `MODIFIERS`, em qualquer modo; o índice na lista é o bit da
  máscara da sim, então a lista só cresce no fim) e `chaos` (a Roleta: `count`, padrão 3; `everyS`, padrão 60). O
  validador tira repetidos, desconhecidos e os que conflitam (`MODIFIER_CONFLICTS`: a Lua e a gravidade pesada).
- **A sim** (`sim/src/systems/chaos.ts`, `ctx.chaos`):
  - O estado são 3 números (`masks`): a máscara ligada, a da próxima troca (igual fora do aviso) e os ticks até ela.
    Entram no hash e no snapshot (`SNAPSHOT_VERSION` 14), com o `rngChaos`.
  - O `chaosSystem` roda antes do movimento (a gravidade nova vale no mesmo tick): na largada sorteia `count` do que
    não está ligado e não conflita; 5 s antes da troca, um da Roleta (nunca um fixo) sai e outro entra; na troca, a
    próxima vira a ligada.
  - O `applyChaos` (quando a máscara muda) troca o perfil de movimento da partida (`ctx.profile`, agora mutável: um dos
    6 feitos na criação, gravidade × velocidade, sem alocar; o `ProfileTicks` do movimento recalcula pela identidade
    do perfil) e liga só na cabeça e um tiro mata na cópia das regras de arma (`ctx.mods`). Os outros olham a máscara
    na hora (`modOn`): munição infinita (`weaponSystem`, como o pente infinito), Vampiro (`damageSystem`: quem fere um
    inimigo ganha o que tirou, até a vida máxima), Tudo explode (`kill`: a explosão `CHAOS_BLAST`, código 13, de quem
    morreu) e a troca por abate (`kill`: uma primária sorteada, fora dos modos de festa).
- **A rede:** os 3 números vão como globais (`chaosActive`, `chaosNext`, `chaosLeft`) só nas partidas com
  modificador; o `Sim.remote.commit` aplica a máscara que chegou (a predição do amigo anda com a gravidade e a
  velocidade do host). `PROTOCOL_VERSION` 4.
- **O jogo:** o card Bobo Chaos (Times 4 contra 4, 50 abates ou 10 min); a linha dos ligados embaixo do placar
  (`HudSharedModel.modsLine`, refeita só quando a máscara muda) e, no aviso, "ROLETA: SAI X, ENTRA Y" em destaque; a
  aba Modificadores da Personalizada com Pressa, Vampiro, Tudo explode, troca por abate e a Roleta (a gravidade, só na
  cabeça e um tiro mata já estavam lá).
- **Golden** (Bobo Chaos, 8 bots Normal, semente 42, 3 min): `9c9aabae` (a largada e 2 trocas; 24 × 21). Os outros
  não mudaram. **Online:** a Roleta a cada 20 s numa sala de 90 s, a máscara igual nos dois lados e 0,45% de predições
  erradas (12 em 2.685).
- **A revisão (Opus)** achou 12 coisas (7 médias, 5 baixas; nenhuma de determinismo), corrigidas antes do commit:
  - a predição do amigo usava a máscara do snapshot atrasado (um puxão a cada troca de gravidade ou de velocidade):
    agora o `reconcile` passa a do snapshot mais novo (`SimPredict.modifiers`, `ChaosState.predictMask`), e a view
    continua com a do atrasado;
  - a **gravidade pesada** não baixa mais o pulo (a 0,44 m, nem o Tático nem o Bobo alcançavam as ligações de pulo de
    1 m da navegação, e os bots travavam): ela só faz cair mais rápido. A **Lua** não tem dano de queda (o pulo dela
    passa da queda segura de 5 m);
  - o Vampiro só cura bobo (no zumbi, o teto era a vida de bobo e cortava a do zumbi);
  - o Tudo explode não roda no Infection e no Juggernaut (o time de quem morre troca antes de a explosão ferir); no Gun
    Game, quem já morreu não sobe de nível pelo abate da própria explosão;
  - a munição infinita não vale para a granada (saíam 8 por segundo) nem para a Big Brrt (o pente dela é o calor);
  - a troca por abate respeita as armas permitidas, não dá primária a quem não tem (só faca), não roda no Bobo Zombies
    e troca de verdade (o tempo de troca, o evento e o som);
  - a Roleta não põe "um tiro mata" com "tudo explode" (a corrente matava todo mundo em volta), e os bots miram na
    cabeça quando só a cabeça fere;
  - a linha dos modificadores aparece também com a linha da onda e no quadrante livre do 3P, e quebra em duas quando
    não cabe;
  - a Personalizada mostra e desliga os 9 (Lua e gravidade pesada ganharam linha; "só na cabeça", "um tiro mata" e a
    munição mostram e desligam também o modificador).
- **O menu:** 349,5 de 350 KB (o validador mora no menu). Ver os riscos do PLANO_M6.

### 17.6 Fase 4b: Cabeção, Invisíveis e Festa (19/11/2026)

- **Os ids** `bigHead`, `invisible` e `confetti` entram no fim de `MODIFIERS` (bits 9 a 11: os presets da 4a não
  mudam). Novo conflito: Invisíveis com um tiro mata (o exemplo do GDD §4.5.3).
- **Cabeção:**
  - Na sim, o `FigureHitCache` (`setHeadScale`, chamado pelo `applyChaos`) cresce a caixa da cabeça 2x a partir do
    pescoço: as meias medidas dobram e o centro sobe meia altura pelo eixo de cima da caixa. A fase larga ganha 0,55 m
    no topo e 0,2 m no raio (a caixa da cabeça tem 0,44 m de altura: em dobro, o topo sobe 0,48 m com a cabeça
    inclinada).
  - No render, o `ActorBuffer.headScale` escala o osso da cabeça (a origem é o pescoço), e o cabelo e o chapéu, que
    copiam o osso, vão junto (sem o recorte no teto, que é para a cabeça normal). Só as poses recalculadas são
    escaladas (a "shifted" soma o deslocamento ao quadro anterior, já escalado); quando a escala muda, todo boneco
    recalcula, inclusive os manequins. A esfera do LOD da animação cresce junto.
  - Teste: tiros de sniper 25 e 50 cm acima do centro da cabeça erram normalmente e acertam a cabeça com o Cabeção.
  - A IA ainda mira e enxerga pelo centro da cabeça normal (que fica dentro da grande: os tiros dela acertam), e a lag
    compensation usa a escala do tick atual (na troca da Roleta, por até 350 ms o tiro do amigo vê o outro tamanho).
- **Invisíveis:**
  - Na cena, os bobos que não atiraram (nem golpearam, nem lançaram foguete ou granada) no último segundo não entram
    nos atores (o corpo, o cabelo e a sombra somem), não puxam a mira assistida (`hiddenNow`) e não mostram o balão
    de emote. O próprio corpo dos jogadores da tela fica (em 3ª pessoa e no sofá). Quem morre invisível solta só o
    "poof", no lugar certo (sem pose recente para desmontar).
  - Na IA, o `canSee` não vê quem não atirou no último segundo (`SimView.lastShotTick`, o tick do último tiro da sim),
    a não ser a menos de 2 m.
- **Festa:** a cena solta 2 punhados de 4 cubinhos de confete (as cores do "poof" da morte) em cada acerto e em cada
  impacto, no máximo 4 pedidos por quadro (a Big Brrt são 20 tiros por segundo).
- **Os conflitos e a regra de arma:** o "um tiro mata" da regra de arma (`weapons.oneShot`) conta como o modificador:
  o validador tira os modificadores que conflitam com ele, a Roleta não os sorteia (`ChaosState.baseBits`) e a
  Personalizada desliga um quando liga o outro. Passar para o Bobo Zombies na Personalizada tira os modificadores e a
  Roleta (o modo não tem a aba).
- **A revisão (Opus)** achou 15 coisas (1 alta: a fase larga cortava o topo da cabeça grande; 6 médias), corrigidas
  antes do commit, menos duas baixas que ficam anotadas acima (a mira da IA e a lag compensation na troca).
- **Golden** do Bobo Chaos com os 12 modificadores: `c1b4cd36` (Lua, Pressa e Cabeção; sai a Lua e entra a Festa; sai o
  Cabeção e entram os Invisíveis; 25 × 31). Os outros não mudaram.
- **Ficam para depois:** Mini e Bots gigantes (a sim escala as hitboxes de um corpo com o `bodyScale`, mas a caixa de
  colisão, a câmera e a navegação não), Arcade e Ricochete.

- **Espaço no menu (antes do Paintball):** os 166 textos da Partida personalizada, do Laboratório e da Oficina
  (`custom.*`, `lab.*`, `labIntro.*` e `workshop.*`, menos os 3 que as Configurações usam) foram para a tabela extra,
  que chega com os editores logo depois do 1º quadro do título (as telas deles já moravam lá). O menu caiu de 349,5
  para 347,8 KB.

### 17.7 Fase 5: Bobo Paintball (19/11/2026)

- **A receita:** `mode: 'paintball'` com o bloco `paintball` (`hits`, 1 a 3, padrão 1). O card (`moreModePreset`):
  Times 4 contra 4 no Construto, 50 abates ou 5 min, `respawnS` 1 e a reserva infinita. O modo joga com as regras do
  Warfare (`isWarfareMode`), menos a regeneração e a caixinha de munição.
- **As armas de tinta** (`WEAPON_PAINT_*`, códigos 14 a 17, fora de `WEAPONS` como a Big Brrt):
  - O Marcador (automático, 45 m/s), o Pump (65 m/s) e a Sniper de tinta (110 m/s) atiram uma bola: um projétil de
    contato com queda (o ramo do foguete, com `projectileGravity` e raio 0: só o acerto direto).
  - O Balde é uma granada que espirra em 3 m.
  - Números meus, revisáveis.
- **A sim** (`sim/src/systems/paintball.ts`, `ctx.paintHits`): todo dano de tinta (a bola ou o respingo) vira um acerto
  inteiro (`ceil(vida máxima ÷ hits)`). O `paintLoadout` (no `respawn`) troca a primária escolhida pela de tinta
  dela (sniper → a de tinta, escopeta → o pump, o resto → o marcador), põe o balde no slot de arremesso e tira a
  pistola e a faca.
- **A IA:** os projéteis que não são de área (a bola) são mirados no ponto de sempre, adiantados pelo tempo de voo e
  mais altos pela queda (½·g·t²).
- **A cena e o render:**
  - A bola em voo é um ponto de FX na cor do time (`FX_KIND.paintBall`), não um modelo. O balde voa com o modelo da
    granada; as armas de tinta usam os modelos do arsenal (o pacote de modelos está com 31 das 32 camadas).
  - O estouro vira a mancha (`FX_KIND.paint`, a partícula `paint` do mesmo programa de shader: o respingo irregular na
    cor) e um respingo de cubinhos. A normal da superfície sai da grade (o bloco sólido vizinho mais perto do ponto,
    o chão primeiro), sem mudar o protocolo; sem bloco por perto (num bobo ou numa prop), só o respingo.
  - O anel das manchas dá a volta no teto da plataforma (`ParticleRing.limit`, que vem em cada pedido): 96 no PC, 48 no
    celular e 32 no Switch (U6).
  - O som: o tiro da arma parecida mais agudo (um "pop") e o estouro da gosma.
- **Golden** (8 bots Normal no Construto, semente 42): `855196e7` (43 × 35 em 3 min). **Online:** uma sala de 90 s com
  um amigo em cada time, o mesmo fim (18 × 17) e 0,64% de predições erradas (17 em 2.671).
- **A revisão (Opus)** achou 18 coisas (6 médias, 12 baixas; nenhuma de determinismo), corrigidas antes do commit, menos
  as que ficam anotadas abaixo:
  - a própria bola tapava a mira (agora fica escondida até 1,5 m do olho, como o foguete); a luz da mancha era a do
    efeito anterior (agora a do lugar dela); no amigo, a bola que trocava de lugar no pool riscava o mapa (agora um
    salto de mais de 12 m não é interpolado); as bolas ganharam um anel delas (empurravam a fumaça do anel alfa);
  - os bots não jogavam o balde (agora qualquer arma de arremesso serve) e, no Paintball, não recuam para regenerar
    (a vida não volta: `AiContext.noRegen`);
  - o acerto de tinta vem antes do fogo amigo e do "um tiro mata" (o fogo amigo pela metade dá meio acerto; os
    multiplicadores de dano não mudam o acerto);
  - só o arsenal (`WEAPONS`) serve de primária escolhida (`isPrimaryWeapon`): um amigo online não pede arma de modo;
  - o loadout de tinta respeita a lista de armas do bot (o só de faca fica sem primária e sem balde) e não passa por
    cima dos modos de festa; a troca por abate não roda no Paintball;
  - fora da grade não há mancha; o balde conta no HUD e no aviso como a granada; a sniper de tinta usa o ajuste do
    viewmodel da sniper; o tiro de tinta marca o indicador de som e o estouro não.
  - **Ficam anotados:** a bola acerta sempre o tronco (o "só na cabeça" não vale para ela, como para o foguete); a
    normal da mancha é a do bloco inteiro (numa rampa ela deita); a mancha nova fica por baixo das velhas depois que o
    anel dá a volta; a tela de morte ainda oferece as 6 primárias (fuzil, SMG, LMG e foguete viram o Marcador).

### 17.8 Fase 6a: Bobo Zombies Fortress (19/11/2026)

- **A receita:** `zombies.variant` (`classic`, `armed` ou `fortress`; `ZOMBIES_VARIANTS`). O card Fortaleza
  (`moreModePreset('zombiesFortress')`) é o Bobo Zombies no Posto Avançado com `variant: 'fortress'`.
- **A sim** (`sim/src/systems/fortress.ts`, `ctx.fortress`):
  - O gerador é estado (a vida, `FortressState.hp`: hash, snapshot v15 e rede), não cenário. O lugar sai do mapa: o
    ponto de spawn humano mais perto do centro deles, 1,5 m para um lado livre com chão (sem marcador novo). Não tem
    colisão.
  - O `fortressSystem` (no diretor de ondas): cada zumbi colado (1,8 m) tira 20/s (o chefão, 4x); o humano de pé
    segurando o usar a até 2,2 m conserta 60/s; o gerador no zero perde a partida.
- **A rede:** a vida inteira no global `fortressHp`, só no modo. `PROTOCOL_VERSION` 5.
- **A IA:** metade dos zumbis (pelo índice e pela onda: o chefão, sempre o primeiro, vai em metade das ondas) vai no
  gerador, a não ser com um bobo a menos de 5 m ou sendo o último da onda (que corre atrás dos bobos). O caminho é um
  segundo flow field, com o gerador de fonte fixa (`ZombieFlow` com `fixed`, calculado uma vez): ele atravessa as
  janelas com tábua, como o dos bobos (a rota A* direto no gerador tratava a janela como fechada e o zumbi parava do
  lado de fora, travando a onda). Colados no mesmo andar, batem; presos no caminho, Destravar.
- **O jogo:** o modelo de prop `generator` no buffer dinâmico (o das tábuas e portas); a vida em % na linha da onda; a
  plaquinha GERADOR sempre na tela (a do Jugg, com `HudModel.juggMarkLabel`).
- **A página Mais modos:** com mais de 6 cards, a tela dos Modos usa 3 colunas de cards de 370 px; as frases da página
  ficaram curtas para caber (o teste de caber no card passou a montar a página inteira).
- **Golden** (Fortress no Posto, 4 bots Normal de apoio, semente 42, 7.200 ticks): `cfb8db3d` (onda 3, o gerador cai
  para 2.541 e a partida acaba). **Online:** 1 onda com 2 amigos parados: o mesmo fim e a mesma vida do gerador nos dois lados.
- **A revisão (Opus)** achou 7 coisas (1 alta: o zumbi do gerador parava do lado de fora da parede e travava a onda),
  corrigidas antes do commit: o campo até o gerador, a linha da onda no quadrante livre do 3P, o chefão em metade das
  ondas, o golpe só no mesmo andar e a variante `armed` fora do validador até a 6b. O bot de apoio também conserta o
  gerador (de pé, segurando o usar). **Fica anotado:** numa simulação de 30.000 ticks no Posto (semente 7), o último
  zumbi ficou 103 s do lado de fora de uma janela que os bots consertavam sem parar (ele arranca, eles repõem, ninguém
  atira): é um laço da IA do Bobo Zombies (as janelas), não do Fortress; e há uma prop de gerador no Posto e na Base a
  6 a 9 m do objetivo (só a plaquinha separa os dois).

### 17.9 Fase 6b: Bobo Zombies Armed Horde (19/11/2026)

- **A receita:** `zombies.variant: 'armed'` (`ZOMBIES_VARIANTS` volta a ter as três). O card Horda Armada
  (`moreModePreset('zombiesArmed')`) é o Bobo Zombies na Base Abandonada com o time 1 só de bots (6 Chill + 6 Normal) e
  2 bots Normal de apoio no time 0.
- **A sim** (`ctx.zombieArmed`; `HORDE`, `hordeInWave`, `hordeMaxAlive`, `hordeHpMul` em `config/zombie.ts`):
  - A horda são os bobos do time 1 (`isHorde` no `context.ts`: o zumbi ou, na Horda armada, o bobo do time 1). Eles
    começam mortos e sem contagem (fora de jogo), sem pontos, e o pool de zumbis fica vazio. Humano é sempre do time 0.
  - O diretor de ondas conta os soldados como os zumbis da onda; o lado dos humanos é só o time 0. O `spawnHorde`
    solta o soldado morto de índice menor no ponto dos zumbis (a horda reusa os primeiros: os Chill), com uma primária
    sorteada entre as liberadas (2 na 1ª onda, mais uma a cada 2) e a vida da onda (o `maxHpOf` do soldado cresce 10%
    por onda, derivado da onda: nada novo no snapshot). Total da onda: metade da dos zumbis (mínimo 2); em jogo ao mesmo
    tempo: 2 + 0,5 por onda + 2 por humano a mais (até o tamanho da horda); um a cada 1,5 s; sem chefão; a granada só
    da 3ª onda em diante.
  - O soldado da horda morre (não cai), dá os pontos do acerto e do abate, pode deixar drop (o Carpinteiro vira Munição
    Máxima), morre na bomba e no insta-kill, não pega drop nem recebe a Munição Máxima.
  - **As janelas abertas** (`MapObjects.openWindows`): 0 tábua, o colisor dos bobos e o portão da navegação abertos
    (todo mundo passa pelo vão); o `barricadesSystem` não roda e o HUD não oferece o conserto.
- **A IA:** `AiContext.hordeArmed`. O passeio do soldado do time 1 é caçar o bobo de pé do time 0 mais perto (a até
  3 m dele, para chegar por janelas diferentes); o do bot de apoio é ficar a até 3 m do humano mais perto (com as
  janelas abertas, o passeio do Warfare o levaria para fora). O apoio não conserta janela. O resto é a IA do Warfare.
- **O jogo:** o pool 0 (o mesmo nos dois lados do online), a linha "Onda 2 · 7 soldados", o placar do Tab sem a horda;
  o Bobo Zombies (todas as variantes) passou a não ter escolha de time no sofá e no online (`placeHumans` põe todo
  humano no time 0).
- **Golden** (Base Abandonada, 4 bots Normal de apoio contra 12 Normal, semente 42, 7.200 ticks): `0bc0e8ca` (o apoio
  derruba 4 dos 5 soldados da 1ª onda em 2 min; sem humano, ele passeia como no Warfare). **Online:** 1 onda com 2 amigos parados (um pediu o time 1): os dois no time 0, nenhum zumbi e o
  mesmo fim nos dois lados.
- **A revisão (Opus) achou 9 coisas, corrigidas antes do commit:**
  - As portas pagas continuam valendo com as janelas abertas (o `barricadesSystem` pula só as janelas).
  - Quem entra no meio da partida no sofá só assume bot de apoio (no Bobo Zombies, o time 0).
  - No Bobo Zombies a IA não mira em caído (o dano nele não pega).
  - O recorde de onda tem a variante na chave (`|armed`, `|fortress`; a clássica continua igual).
  - Sem bot no time 1, a onda passa.
  - O abate não soma no placar dos times no Bobo Zombies.
  - O humano que a receita pôs no time 1 nasce com o time 0.
  - A música e o minimapa contam os soldados.
  - O apoio levanta o caído só sem soldado perto.
  - O soldado destravado no ponto continua com a vida que tinha.
- **Limitações conhecidas:** a horda nasce nos pontos dos zumbis (fora da base) e entra pelas janelas; a dificuldade
  (o tamanho da onda, o teto em jogo e os níveis dos bots do card) é um palpite e fica para a rodada de testes com o
  Erick.

### 17.10 Fechamento do M6 (19/11/2026)

- **Os modos:** a página Mais modos tem 9 cards (o Bobo Training, Domination, Gun Game, Infection, Juggernaut, Bobo
  Chaos, Bobo Paintball, Fortaleza e Horda Armada); os modificadores valem em qualquer modo pela Partida personalizada
  (a aba Modificadores) e pela Roleta do Bobo Chaos. Todos rodam sozinhos com bots, no sofá, no online e no Switch.
- **As versões:** snapshot 15 e `PROTOCOL_VERSION` 5 (cada modo pôs o estado dele no fim do esquema); as tabelas de
  conteúdo novas entram no hash de conteúdo da sala (`SIM_CONTENT_TABLES`).
- **Os goldens do M6** (`game/src/scene/golden.test.ts`): Domination `97f2f078`, Gun Game `6595bdd9`, Infection
  `ffb3e5cb`, Juggernaut `f7c0ff3a`, Bobo Chaos `c1b4cd36`, Bobo Paintball `855196e7`, Fortaleza `cfb8db3d` e Horda
  Armada `0bc0e8ca`; os de antes do M6 (TDM `b36eb8e1`, Zombies `edc93590`, Posto `6c4eaf90`) não mudaram no fechamento.
- **O custo:** `PERF.md` §1j (sim + IA de cada card, headless).
- **Fica para depois do M6:** os modificadores Mini, Bots gigantes, Arcade e Ricochete; a arte própria das armas de
  tinta (o pacote de modelos está com 31 das 32 camadas); o laço do zumbi na janela em conserto e a mira da IA no
  centro da cabeça normal com o Cabeção (§17.5 a §17.8); e o ajuste da dificuldade da Horda Armada.

## 18. M7: BoboStrike e Bobo Royale Mini

Plano em `docs/PLANO_M7.md` (decisão #81).

### 18.1 Fase 0: as rodadas e o Juggernaut Fixo (19/11/2026)

- **O motor** (`sim/src/systems/rounds.ts`, `ctx.rounds`): `RoundRules` (os ticks da compra, da rodada e da pausa,
  `winRounds`, `totalRounds`, `swapAfter` e se há respawn na rodada) e o estado num `Int32Array` (`ROUND`: a rodada,
  a fase, os ticks na fase, as vitórias dos times 0 e 1, os lados trocados e o vencedor da rodada), que vai no hash, no
  snapshot (v16) e na rede (7 globais; `PROTOCOL_VERSION` 6).
  - A rodada: compra (ninguém anda nem atira: `roundFrozen` no `applyInput`, também na predição do amigo) → valendo
    (o modo decide o vencedor; no fim do tempo, o vencedor do tempo do modo) → fim (a pausa, congelada) → a próxima
    rodada ou o `finishMatch` (quem está na frente). As vitórias também vão para o `teamScore`.
  - Na largada, todo mundo renasce com a vida cheia, cada um num ponto diferente (`roundSpawn`: os do time; no Jugg,
    qualquer ponto, girando a cada rodada). Sem respawn na rodada (o BoboStrike), o `spawnSystem` deixa quem morreu
    esperando.
  - Roda depois do `partySystem` e antes do `rulesSystem`.
- **O Jugg Fixo** (`recipe.juggernaut.variant: 'fixed'`, `JUGG_FIXED`): tantas rodadas quanto participantes (até 8),
  de 3 min, com 3 s de largada e 4 s de pausa. Antes do spawn, todo mundo volta a caçar (`juggRoundReset`); depois, o da
  vez pela ordem das entidades (os humanos primeiro) vira o Jugg (`juggRoundStart`). Derrubar o Jugg acaba a rodada (a
  coroa não passa); o tempo acabando dá a rodada ao Jugg. Os pontos de Jugg só contam com a rodada valendo.
- **O jogo:** o card `juggernautFixed`, a linha da rodada no lugar do relógio ("Rodada 2 de 4 · 2:31", "começa em 3",
  "O Jugg caiu!"). A página Mais modos com mais de 9 cards fica apertada (o título menor, os cards mais juntos e o
  Voltar na última linha quando ela tem lugar), para caber 4 linhas no celular.
- **Golden** (Construto, 4 bots Normal, semente 42, a partida inteira): `9074d33b` (cada bot é o Jugg uma vez; pontos
  105, 180, 180 e 109; 36.227 ticks). **Online:** o Jugg Fixo com 2 amigos, 2 rodadas: as rodadas e os pontos iguais nos
  dois lados, 15 predições erradas em 10.948.
- **A revisão (Opus) achou 4 coisas, corrigidas antes do commit:**
  - O fim do Jugg Fixo empatava quase sempre (quem aguenta a rodada faz 180 pontos): agora desempata pelos abates e depois
    por menos mortes (escolha minha, revisável).
  - Nas rodadas, o tempo e a meta da receita não valem (`timeLimitS` e `scoreLimit` vindos da Partida personalizada
    acabavam a partida na rodada 1 ou abriam a morte súbita congelada).
  - A predição do amigo usava a fase da rodada atrasada: agora o `SimPredict.round` leva a fase e os ticks do snapshot
    mais novo, e cada entrada refeita conta um tick do host (a compra vira valendo na hora certa).
  - O 1º tick valendo, antes da rodada 1, não congelava (um tiro segurado na contagem saía do lugar antigo).
- **O que fica para o BoboStrike:** os lados que trocam (`swapped` já existe, os spawns por lado não), a câmera de quem
  morre e o vencedor por eliminação (já no motor, sem modo que use ainda).

### 18.2 Fase 1: a Base Bobo (19/11/2026)

- **O mapa** (`assets-src/maps/airbase.ts`, `map:airbase`, "Base Bobo"): grade de 72 × 24 × 72 m, área jogável de 64 ×
  64 m, de dia; modos `strike` e `warfare.tdm`. O hangar (site A) no noroeste, o pátio de carga (site B) no nordeste,
  a pista (spawn dos atacantes, o time 0 na largada) no sul e o pátio dos defensores (o time 1) no norte, atrás de um QG
  com as saídas pelos lados (da pista não se vê o pátio). Três rotas (oeste, meio, leste) separadas por barracões;
  corredores curtos do meio aos dois sites; 6 spawns por time.
  - O `mapc`: maior linha de visão medida 49 m (o teto é 50 m: quebra-vistas em zigue-zague nas rotas e na pista);
    travessia TDM de ~8 s correndo (o GDD pede 12–18 s: aviso, o mapa é de 64 m); 2.683 nós jogáveis.
- **O marcador `bombSites`** (`MapMarkers.bombSites`, opcional como as janelas: os mapas sem ele saem com os mesmos
  bytes): letra, centro e raio. O validador pede 2 sites com `strike` nos modos, com nome único e dentro da área; o
  `mapc` ganhou `bombSite` e desenha os sites na vista de cima; o `SimMap` aceita os sites (a sim usa na fase 2).
- **O jogo:** a Base Bobo na lista de mapas (Partida rápida e personalizada, só TDM até o BoboStrike existir) e a cena
  de bench `scene=airbase` (o TDM nela), que serve aos prints das câmeras `print:airbase`, `print:siteA`,
  `print:siteB` e `print:meio` (`local/m7/capturar-mapa.ts`).
- **Golden** (TDM 4 contra 4, semente 42, 2 min): `e3158452` (17 × 18).
- **A revisão (Opus) achou 4 coisas, corrigidas antes do commit:** um beco sem saída de 3 m entre os barracões do
  oeste (escondido pelo telhado: agora os blocos se encostam); a Base Bobo sem teto de bots no menu (20 contra 20 no PC
  em 6 spawns por time: agora 9 bots, 5 contra 5 com o humano); as saídas do pátio dos defensores de 1,5 m (agora 2 m;
  no TDM o pátio ainda é fácil de segurar, travessia de ~8 s: fica para a rodada de prints); e um caixote que entrava no
  QG.

### 18.3 Fase 2: o BoboStrike na sim (19/11/2026)

- **O modo** (`mode: 'strike'`, `sim/src/systems/strike.ts`, `ctx.strike`): as rodadas do motor da fase 0 com as regras
  `STRIKE` (15 s de compra, 1:45 de rodada, 5 s de pausa, MR12: troca na 6ª, vence quem fizer 7; sem respawn; o tempo e
  a meta da receita não valem). Sem regeneração, sem caixinha de munição e sem proteção de spawn.
  - **Os lados:** o time 0 ataca no 1º tempo; depois da troca, o 1. Os pontos de spawn são do lado (os do time 0 do mapa
    são os de ataque): trocados, cada time nasce nos do outro (`roundSpawn` pelo lado). Na volta do intervalo o
    dinheiro volta a 800, as derrotas seguidas zeram e todo mundo volta só de pistola.
  - **A Boom Box** (`StrikeState.data` pelos índices de `STRIKE_DATA`, a posição em `pos`): na largada, um atacante
    sorteado (`rngStrike`) leva. O portador que cai larga a bomba onde estava; um atacante vivo a 1,2 m pega. Plantar:
    o portador dentro do site (o raio do marcador), no chão, segurando o usar por 3 s; soltar ou sair recomeça. Plantada,
    o relógio da rodada vira o da bomba (40 s; a rodada não acaba mais no tempo). Desarmar: o defensor vivo mais perto, a
    até 1,5 m, no chão, segurando o usar por 7 s (5 s com o kit); trocar de quem desarma recomeça. A explosão
    (`BOOM_BOX`, código 18, sem dono) faz 500 no centro, caindo até 0 em 20 m (mata a até 10 m mesmo de colete).
  - **Quem vence a rodada:** a explosão (atacantes), o desarme (defensores), os defensores eliminados (atacantes, mesmo
    com a bomba plantada), os atacantes eliminados sem a bomba plantada ou o tempo sem a bomba plantada (defensores).
  - **A economia** (`points` é o dinheiro, até 16.000): 800 na largada; vitória 3.000; derrota 1.900 mais 500 por
    derrota seguida do time (até 3.400); abate 300; plantar 300.
  - **A compra** (`STRIKE_SHOP`, só na compra): o `InputFrame.primary` de `STRIKE_BUY_BASE` (200) + o item vira um
    pedido (`buyRequest`), que a sim consome. Comprar o que já tem não faz nada (a entrada repetida da rede não compra
    duas vezes). A arma comprada vai para a mão.
  - **Quem sobrevive** guarda o loadout (as armas, os pentes e a reserva), o colete e o kit; quem morreu volta com a
    pistola e a faca.
  - **O colete** (`armor`, 0..100): absorve metade do dano fora da cabeça, até o que sobra dele.
- **Estado, snapshot e rede:** `strike.data`, `strike.pos`, o RNG e os campos dos bobos (`strikeFields`: o dinheiro, o
  colete, o kit e o pedido) só no modo (snapshot v17); na rede, 10 globais da bomba, a posição dela e o grupo `strike`
  (o colete e o kit) por bobo. `PROTOCOL_VERSION` 7.
- **A revisão (Opus) achou 10 coisas, corrigidas antes do commit (as regras novas são escolhas minhas, revisáveis):**
  - Nas rodadas, os abates não somam no placar dos times (uma granada na pausa da última rodada desempatava a partida).
  - A compra é na borda do `primary` (`lastPrimary`, no estado): o valor persiste no quadro, e a compra negada numa
    rodada saía sozinha na seguinte.
  - A bomba largada cai até o chão embaixo do portador; no vazio, passa a um atacante vivo sorteado.
  - O colete entra antes do "um tiro mata" e não segura a queda, o vazio nem o sangrar.
  - Quem já está desarmando continua (outro defensor chegando mais perto zerava o progresso).
  - A arma comprada e a da largada ficam na mão (o `inWeapon` acompanha).
  - O kit é só de quem defende.
  - Os dois lados zerados no mesmo tick, sem a bomba plantada: a defesa leva.
  - Ficam como estão: a explosão respeita parede (um caixote salva), e o dano dela entra no tick seguinte.
  - Para a IA (fase 3): o bot portador planta; não há como largar a bomba de propósito.
- **Testes:** a sim (`strike.test.ts`: comprar, plantar, desarmar, explodir, o dinheiro, o colete guardado, a troca de
  lado e o fim em 7) e a rede (o BoboStrike na Base Bobo por 3 min: a rodada, a bomba e o dinheiro iguais no amigo; 35
  predições erradas em 5.247). Ainda sem a IA do modo: os bots brigam como no Times.

### 18.4 Fase 3: a IA do BoboStrike (19/11/2026)

- **O módulo** (`ai/src/strike.ts`): o `soldier.ts` pergunta o objetivo, o passeio e a compra.
  - **O site da rodada:** na largada de cada rodada, o diretor sorteia o site do ataque (`strikeRng`, o mesmo para o
    time todo; `AiContext.strikeSite`).
  - **O objetivo** (`strikeObjective` → `STRIKE_ACT`): o portador vai ao site e, a meio raio do centro, para,
    agacha e segura o usar até plantar; com a bomba no chão, o atacante vivo mais perto vai buscar; com ela plantada, o
    defensor vivo mais perto vai até ela e segura o usar. Com inimigo à vista de perto, briga antes (`closeFight`).
  - **O passeio** (`strikeWander`): os atacantes, um nó perto do site da rodada; os defensores, um dos sites pelo
    controlador (metade em cada); com a bomba no chão ou plantada, todos em volta dela.
  - **A compra** (`strikeBuy`, uma por tick na compra, pela borda do `primary`): o fuzil se sobram 650 para o
    colete; a SMG só com folga para o colete e a granada (2.600); abaixo disso, sem arma, é rodada de economia (só a
    granada); com arma, o colete de 100 (com o fuzil) ou o de 50, o kit (defesa) e a granada. Fora da compra, o
    `primary` dos bots é 0 (zera a borda para a rodada seguinte).
- **A revisão (Opus) achou 7 coisas, corrigidas antes do commit:** o Destravar não valia andando até o objetivo (agora
  só parado segurando o usar não conta como preso; a rota que falha larga o objetivo por um passeio); o "mais perto"
  contava humanos (um humano perto da bomba deixava os bots sem desarmar); indo ao objetivo o bot não revidava de
  longe (agora briga com quem estiver à vista, e só chegando ignora quem está longe); o desarme trocava de dono (quem já
  desarma continua, e há uma folga de 1,5 m para trocar); não havia economia; os defensores iam à bomba largada (o
  marcador dela é só do ataque); o passeio demorava a ir à bomba plantada (agora refaz quando ela muda de estado).
- **Medido** (`local/m7/medir-strike.ts`, 5 contra 5 de bots Normal, 3 sementes): 7,4–8,5 min por partida, 10–12
  rodadas, 4 plantas por partida, 0–2 desarmes, 16–28 fuzis comprados. A meta dos 30 s (os atacantes vão direto ao
  site) já é o comportamento de sempre: eles passeiam pelo site da rodada desde a largada.
- **Golden** (5 contra 5, semente 42, a partida inteira): `9bf9f851` (12 rodadas, 6 × 6, 6 plantas). Os goldens dos
  outros modos não mudaram (o `primary` dos bots já era 0).

### 18.5 Fase 4: o BoboStrike no jogo (19/11/2026)

- **O card** `strike` (`moreModePreset('strike')`): 5 contra 5 na Base Bobo (o humano e 4 bots contra 5). A página
  Mais modos tem 11 cards (4 linhas, o Voltar na última).
- **O HUD** (`ui/src/screens/hud.ts`, campos novos e genéricos do `HudModel`): `pointsLabel` (o "$" do dinheiro no
  lugar de PONTOS), `waitText` (quem morreu: "Volta na próxima rodada"), `centerLabel`/`centerValue` (a plaquinha do
  meio: PLANTANDO e DESARMANDO com os segundos que faltam), `HUD_INTERACT.text` (o aviso de plantar ou desarmar em
  `interactName`) e `buyTitle` (o anel da compra vivo: as opções do radial da primária com os preços; o título é o
  "COMPRAR · $800"). No alto, o placar das rodadas (o `teamScore`) com o relógio da rodada (o da bomba depois de
  plantada) e, na linha de baixo (`modsLine`), o estado: "Rodada 3 · Compra", "Rodada 3", "Boom Box no A!" (em
  destaque) ou "Vitória do ataque/da defesa" (com "Troca de lado" na 6ª).
- **A compra** (`updateBuys`): na compra (com a rodada já valendo: a contagem antes da 1ª também é a fase 0), o
  giro de mira do humano move o cursor do anel a partir da mira da abertura (a câmera fica nela), a troca de arma e o
  D-pad andam pelas opções, e o tiro ou o usar compra a apontada; no toque, só o toque curto que começa e termina na
  mesma opção. O pedido vai no `primary` (`STRIKE_BUY_BASE` + item) e volta a 0 fora da compra (a sim compra na
  borda e avisa a troca de arma: a mão do mapeador segue a arma comprada).
- **A Boom Box** (o modelo `boom-box`, na camada compartilhada dos modelos pequenos: o pacote continua com 31 das 32
  camadas): desenhada no chão largada ou plantada (`fillBomb`, no buffer dinâmico do gerador), com a plaquinha BOOM
  BOX através das paredes (a do Jugg): a largada só para o ataque, a plantada para todos.
- **Quem morre** vê a câmera de morte e, depois de 3 s, assiste o primeiro aliado vivo em 3ª pessoa (a câmera de ombro,
  centrada, que encurta na parede) até a próxima rodada; sem o radial da primária (a arma se compra).
- **A revisão (Opus) achou 8 coisas, corrigidas antes do commit:** a compra travava a mira no ângulo 0 do mundo e o
  cursor pulava no 1º quadro (agora parte da mira da abertura); no toque, arrastar o dedo comprava (agora só o toque
  curto); a câmera de quem assiste atravessava parede; o anel não andava pelo D-pad; o anel abria na contagem inicial;
  a arma comprada no último tick da compra saía da mão (a sim avisa a troca); o título da compra era um cache só para
  todas as vistas; a Boom Box sumia ao ser desarmada.
- **Fica para depois:** os sons do modo (o bipe da bomba, plantar e desarmar), largar a bomba de propósito, a escolha
  de quem assistir (hoje é o primeiro aliado vivo) e o modelo da Boom Box nas costas de quem carrega.

### 18.6 Fase 5: a Ilha Tropical (19/11/2026)

- **O mapa** (`assets-src/maps/island.ts`, `map:island`, "Ilha Tropical", nome provisório): grade de 200 × 32 × 200 m
  (400 × 64 × 400 células), área jogável de 184 × 184 m (a água rasa em volta entra), de dia; modo só `royale.mini`
  (aberta demais para os outros: o FFA pediria largadas que não se enxergam). Gerado por código: o relevo é um ruído de
  valor da semente do mapa, em degraus de meio bloco, com a borda da ilha ondulada. O morro com o farol (só de enfeite)
  e a casinha do faroleiro ao norte; a vila (praça e 10 casas de 3 m com porta, janela e luminária) ao sul do centro; o
  píer de tábua e 3 barracas na praia; estradas de terra; 140 árvores, mato e arbustos na grama.
  - **54 pontos de loot** (2 em cada casa, o píer, as barracas e caixotes soltos no campo, só em chão plano) e **32
    largadas sem time** (um anel pela ilha e 4 na praça; o Royale sorteia). As árvores evitam as largadas, os
    declives e umas às outras; o mato e os caixotes evitam os troncos; as barracas ganham um chão aplainado.
  - O `mapc`: 39.668 nós (33.068 jogáveis), maior linha de visão 189 m (declarada 190); 2 avisos que ficam (a
    cobertura do campo aberto, até 14,8 m, e a grade de 10,7 MB, PERF §1k). `.bfmap` de 28 KB.
- **O marcador `lootSpots`** (`MapMarkers.lootSpots`, opcional como os sites: os mapas sem ele saem com os mesmos
  bytes): id, o chão onde o item aparece e um raio. O validador pede 24 ou mais com `royale.mini` nos modos, com nome
  único e dentro da área; o `mapc` ganhou `lootSpot` e desenha os pontos na vista de cima.
- **O formato:** `MAX_DECLARED_SIGHT_LINE_M` foi de 140 para 200 m (o mapa do Royale; a distância de visão da partida
  continua limitando o que se vê). O `MapScript` ganhou `analysis.sightLimitM` (o teto da análise de linhas de visão
  do `mapc`; padrão 50 m).
- **O bloco `sand`** (`block:sand`, 3 variações, passo de terra) com as texturas `sand`, `sand_b` e `sand_c`
  (`ISLAND_TEXTURES`).
- **O jogo:** a ilha na lista de mapas só para o `royale.mini` (some da Partida rápida e da personalizada até o modo
  existir) e a cena de bench `scene=island` (o FFA com as vistas e os bots, para medir a memória, o loading e o quadro
  no mapa grande), que serve aos prints das câmeras `print:island`, `print:vila`, `print:farol` e `print:praia`.
- **A revisão (Opus) achou 4 coisas no mapa, corrigidas antes do commit:** o loot das barracas dentro da lona (agora na
  frente da porta); a casinha do faroleiro na encosta com grama dentro e um vão sob a laje (as casas ganharam alicerce e
  o interior limpo); árvores no meio da estrada oeste e mato na terra das estradas e dentro das barracas (a vegetação
  só nasce onde o topo é grama); arbustos flutuando ou afundados (encaixados na célula antes de medir a altura, e
  cruzados como o mato). Também: os caixotes longe das largadas, a base do farol meio bloco abaixo, o `mapc` confere
  os pontos de loot como as largadas (fora de bloco, perto de um nó da navegação principal) e o validador exporta
  `MIN_ROYALE_LOOT_SPOTS` (24) e o teto `MAX_LOOT_SPOTS` (96, o pool da sim; 64 depois da revisão da fase 6).
- **Fica para a fase 6:** o `SimMap` com os pontos de loot (a sim do Royale).

### 18.7 Fase 6: o Bobo Royale na sim (19/11/2026)

- **A receita:** o bloco `royale` (`RoyaleRules`: `squad` = `solo` (padrão), `duo` ou `quad`; `royaleSquadSize`). O
  Royale usa um time só na receita (como o FFA); a sim reparte os participantes em esquadrões na ordem (os humanos
  primeiro: no sofá e na sala, os humanos caem no mesmo esquadrão) e o `team` de cada bobo é o esquadrão (até 24).
  Sem tempo nem meta (quem acaba é o último esquadrão).
- **O sistema** (`sim/src/systems/royale.ts`, `ROYALE` com as minhas escolhas marcadas):
  - **A largada:** cada esquadrão num ponto sem time, o 1º sorteado e depois sempre o mais longe dos escolhidos; só a
    pistola (com 2 pentes de reserva), a faca e a granada vazia; sem colete nem kit; sem regeneração nem respawn.
  - **O loot** (`spawnRoyaleLoot`, no tick 0, pelo `rngRoyale`): um item por ponto de loot do mapa (35% com um 2º):
    arma 45% (SMG, escopeta, fuzil ou sniper; comum 60%, rara 30%, épica 10%), colete 20% (o de 100 é um terço), kit
    de cura 20% e caixinha de munição 15%. Os itens são pickups com tipos novos (`PICKUP_KIND.armor50`, `armor100`,
    `heal` e `weaponBase` + código da arma) que não somem: o `pickTicks` deles guarda a munição da arma
    (`ROYALE_AMMO_BASE` + pente + reserva × 1000), para a troca não encher o pente de graça.
  - **As raridades** (`ROYALE_RARITY`, `ROYALE_WEAPONS`): a rara e a épica são códigos de arma novos (19 a 26) com o
    pente e a reserva × 1,25 e × 1,5 e o recuo × 0,8 e × 0,6; o dano é o da comum (`royaleWeaponCode`,
    `weaponRarity`, `weaponBase`).
  - **Pegar:** passando por cima, o colete se for melhor, o kit até 3 e a arma com a primária vazia; com a primária
    ocupada, apertar o usar perto da arma troca (a de agora cai no lugar, com a munição dela), como a troca do sistema
    de armas (o tempo de troca; nunca com a granada cozinhando). **Curar:** segurar o usar longe de aliado caído, 3 s,
    cura 60 (o tiro cancela; o aperto perto de uma arma é a troca).
  - **A zona** (`royaleZoneSystem`, antes do dano): começa cobrindo a área; 5 fases de espera e encolher
    (90+60, 70+50, 55+40, 40+35, 30+30 s: 8,3 min) até 80, 50, 28, 12 e 0 m (nunca maior que o círculo de agora); o
    centro de cada fase é um ponto de loot sorteado que caiba dentro do círculo de agora. Fora dele, o dano da fase (2 /
    5 / 10 / 20 / 40 HP/s), sem dono, que o colete não segura (`WEAPON_ZONE`), em pulsos de 0,5 s (um acerto por pulso:
    um por tick eram 60 eventos por segundo por bobo na rede). O dano entra na fila antes do passo de dano do mesmo tick:
    a fila não vai no snapshot, e o dano que sobrasse para o tick seguinte fazia a cópia divergir.
  - **O caído** (duplas e quartetos): com alguém do esquadrão de pé, quem zera cai (o caído do Bobo Zombies, sem
    "levanta sozinho") com 100 de vida de caído, que o tiro e a zona tiram; o aliado levanta segurando o usar 3 s. O
    esquadrão que só tem caídos sai na hora e sangra inteiro no tick seguinte. O reviver e o sangrar rodam com a zona,
    antes do dano (o golpe vale no mesmo tick, pelo mesmo motivo).
  - **O fim** (`royaleSystem`, depois do dano): o esquadrão sem ninguém de pé ganha a colocação (`place`, empate entre
    os que caem no mesmo tick); com um só, ele vence (no solo, o `winnerEntity` é o bobo); nenhum, empate. O fim
    forçado (o host que volta do segundo plano) dá a vitória ao esquadrão com mais gente de pé. Quem morre deixa a
    primária (com a munição), o colete e os kits no chão.
- **O estado e a rede:** `RoyaleState` (`data` pelos índices de `ZONE`, `circle` pelos de `CIRCLE`, `place`), os
  campos `heals` e `healTicks` (com o colete e os do caído no hash e no snapshot do Royale); `SNAPSHOT_VERSION` 18. Na
  rede, o grupo `royale` das entidades, os globais da zona (o círculo em centímetros) e da colocação, o tipo do pickup
  com 8 bits e o tempo dele com 32; `PROTOCOL_VERSION` 8 (`net.json`). Os campos cabem com até 68 participantes e
  240 Hz (o card terá 24). A IA usa o calor e o perigo num quadro só no Royale (os esquadrões passam do teto de times
  do quadro); os pings continuam por esquadrão.
- **A Ilha Tropical:** as largadas viraram uma grade de 18 m sobre a terra (41 pontos; com 24 participantes no solo,
  a largada fica a 18 m ou mais do vizinho; nas duplas, 32 m; nos quartetos, 51 m). O loot ficou com 52 pontos.
- **Medidas** (`local/m7/medir-royale.ts`, 24 bots Normal com a IA do FFA, que ainda não looteia nem foge da zona):
  solo, duplas e quartetos acabam em 1 a 4 min com um vencedor, a 0,03–0,07 ms por passo (p99 0,2–0,5 ms).
- **Testes:** `sim/src/royale.test.ts` (a receita, as raridades, o solo inteiro com o snapshot no meio, as duplas com o
  caído e o reviver, a zona até fechar e o empate, o determinismo) e o Royale em duplas pela rede de mentira
  (`apps/web/src/online-modes.test.ts`). Os 14 goldens não mudaram.
- **A revisão (Opus) achou 4 coisas, corrigidas antes do commit:** o caído que sangrava depois do dano deixava o golpe
  na fila e a cópia do estado (snapshot) divergia; a zona soltava um acerto por tick por bobo (60 eventos por segundo
  na rede: agora em pulsos de 0,5 s); pegar uma arma com a granada cozinhando travava a mão até morrer; e o quadro único
  da IA juntava os pings de todos os esquadrões. Também: o teto de pontos de loot caiu para 64 (cabe no pool com as
  quedas), os campos da rede alargados, o caído não pega munição e o fim forçado.
- **Fica para a fase 8** (o jogo ainda não abre o Royale): o modelo e o nome das armas raras (`weaponModel` tem o
  tamanho de `WEAPONS`), os modelos dos itens no chão (hoje o anúncio e o desenho são os dos drops do Zombies), a
  morte pela zona no kill feed (hoje sai como queda) e o retorno de dano da zona.

### 18.8 Fase 7: a IA do Royale e o LOD C (19/11/2026)

- **O objetivo** (`ai/src/royale.ts`, `AI_ROYALE` com as minhas escolhas): o soldado pergunta `royaleObjective` (como
  no BoboStrike) e ganha um `ROYALE_ACT`: **zona** (fora do círculo de agora, ou fora do próximo com ele encolhendo ou
  a menos de 20 s de encolher: vai ao ponto de loot dentro do próximo círculo mais perto, que já está na navegação),
  **cura** (abaixo de 65% da vida, com kit, sem inimigo à vista a menos de 35 m e sem arma no pé: parado, agachado,
  segurando o usar), **loot** (o item que mais vale pela nota valor ÷ (1 + distância/14 m), até 45 m: a arma melhor —
  fuzil, SMG, escopeta e sniper, com a raridade —, o colete melhor, o kit até 3, a munição quando falta) ou **troca**
  (a arma melhor com a primária ocupada: colado nela, o usar alternado, porque a sim troca na borda do botão).
- **Sem amontoar:** quem mira cada item fica em `RoyaleClaims`; ninguém corre atrás do item que outro bobo mais perto
  já mira, do item com um bobo de outro esquadrão a menos de 6 m e mais perto, nem do item com o inimigo à vista mais
  perto dele (sem isso, as brigas pelo mesmo item acabavam a partida em 30–60 s).
- **Brigar ou não** (`royaleEngage`, `royaleChase`): na 1ª espera da zona, só de muito perto (5 m) ou ferido (a até
  40 m); depois, só de pistola a até 8 m, armado a até 30 m (45 m da 3ª fase em diante). O inimigo fora disso fica para
  depois (o bot segue o objetivo), e a perseguição de onde o inimigo foi visto ou ouvido (a 3ª parte da luta alheia)
  só vale armado e com a zona já fechando.
- **O resto:** sem regeneração (`noRegen`: quem recua não espera a vida voltar); em grupo, o colega caído é levantado
  como no Bobo Zombies; o passeio é um ponto de loot dentro do próximo círculo.
- **O LOD C** (`AI_LOD.farM` 60 m, só no Royale e só com humano na partida): o bot a mais de 60 m de todo humano
  percebe a 1 Hz e replaneja a cada 4 s. Decisão minha (revisável): a luta entre bots longe continua sendo a da sim
  (hitscan determinístico, barato: o passo inteiro com 24 bobos custa < 0,1 ms no PC), sem a "luta por probabilidade" do
  tecnico.md §8.3, que pediria uma regra nova na sim só para economizar o que já não pesa. Medido (`local/m7/
  medir-lodc.ts`, 1 humano parado e 23 bots, 60 s): 0,079 → 0,074 ms por passo (p99 0,36 → 0,35).
- **A rede:** o Royale em duplas pela rede de mentira gasta 4,2 KB/s por amigo (24 bobos, 30 Hz); o "snapshot manda as
  entidades longe a 5–10 Hz" ficou de fora (pediria uma base por amigo no lugar da base comum da história de quadros).
- **Medidas** (`local/m7/medir-royale.ts`, 24 bots Normal): solo 143 s, duplas 167 s, quartetos 63 s; 21 a 24 bots
  acabam armados; as brigas são de perto (a ilha tem ~150 m de terra para 24). Com 6 e 12 bots, 77 a 107 s (pergunta Y7
  do plano).
- **Testes e golden:** `ai/src/royale.test.ts` (o valor dos itens; ir até a arma e pegar; trocar pela melhor no usar;
  entrar na zona; curar com o kit) e o golden do Royale solo com 24 bots na Ilha Tropical (semente 42): `38d57bd4`
  (100 s, 22 com primária). Os 14 goldens de antes não mudaram.
- **A revisão (Opus) achou 4 coisas, corrigidas antes do commit:** na última fase da zona (raio 0) o bot ficava parado
  no ponto sem objetivo, o Destravar o renascia longe e ele morria na zona (agora "segurar posição", `ROYALE_ACT.hold`);
  o colega caído nunca era levantado (o caído rastejava para longe e o reviver soltava o usar: agora o caído fica
  parado com um colega de pé perto, e o reviver segura o usar até ~1,4 m); o bot oscilava entre o loot e a zona na
  borda do círculo (o item fora do círculo fica de fora); e a troca pegava a arma mais perto em vez da que o bot queria
  (ele só aperta o usar em cima dela). Também: o claim guarda o tipo do item (o slot reaproveitado não herda), só é
  gravado quando o objetivo é adotado, a rota que falha bloqueia só o loot, o usar perto de um aliado caído não troca a
  arma (na sim) e a arma trocada cai na altura certa. Sem JIT (como no nx.js), a IA do Royale custa 4,2 ms por tick com
  24 bots nos primeiros 10 s (1,0–1,4 ms no FFA na mesma ilha; já era assim antes desta fase): o bench do console da
  fase 8 diz se o LOD C precisa ir além.

### 18.9 Fase 8: o Bobo Royale no jogo (19/11/2026)

- **O card** `royale` (`moreModePreset('royale')`): o Royale solo na Ilha Tropical, você e 23 bots (o teto de bots do
  aparelho corta no celular e no Switch com 2 ou mais: pergunta Y5, no padrão). A página Mais modos tem 12 cards; com a
  última linha cheia, o Voltar sobe para a linha do título (a mesma altura de antes no celular). Na **partida da sala**
  (online), o card Bobo Royale em duplas (o host e o 1º amigo juntos); a tela da sala ficou em 2 colunas (`wide`), com
  o "Todos contra todos" inteiro.
- **O HUD:** no alto, o relógio da zona (a espera ou o encolher) e "12 VIVOS · ZONA 2 DE 5" ("A ZONA ESTÁ FECHANDO!" em
  destaque, e também com o jogador fora dela); o colete e os kits no lugar dos pontos ("COLETE 100 · KITS 2"); "USAR:
  TROCAR POR RATTLER ÉPICA" embaixo da mira com uma arma ao alcance; "CURANDO" com os segundos na plaquinha do meio; a
  marca ZONA na borda da tela com o jogador fora dela (ou fora do próximo círculo, com ela fechando); o caído do Bobo
  Zombies; morto, "FORA · 3º LUGAR" e, em grupo, assiste um colega vivo (o do BoboStrike). O resultado mostra a
  colocação do esquadrão ("3º de 24"); a morte pela zona aparece como "A zona" no kill feed e na faixa.
- **A parede da zona** (`Renderer.setZone`, `PARTICLE_KIND.wall`): 64 pedaços em pé em volta do círculo (do chão a
  60 m, faixas diagonais translúcidas que somem para o alto), no material aditivo do programa 5 (sem programa novo: os
  7 continuam 7). O render só reescreve o anel quando o círculo muda.
- **Os itens no chão:** a arma pelo modelo da base (a rara e a épica brilham azul e roxo); o colete (`armor-vest`) e o
  kit (`medkit`) são modelos novos na camada compartilhada dos pickups (o pacote continua com 31 de 32 camadas).
  Flutuam e giram como os drops do Zombies, sem o anúncio nem a fanfarra deles (só quem pega ouve).
- **As armas raras e épicas** (códigos 19 a 26): o modelo, o som do tiro e a categoria da base; o nome com a raridade
  ("Rattler épica").
- **O resto:** sem colete de time no Royale (o esquadrão vai até 24); os marcadores dos colegas numa cor só; o "Ajustar
  desafio" vale para todos os bots; sem o radial da arma na morte (ninguém volta).
- **O bench** `scene=island` agora é o Royale solo (as vistas e os bots); os prints usam o gancho novo `setZone` (fixa
  a zona num círculo, só para os prints: `local/m7/capturar-royale.ts`).
- **O bench no Eden** (PERF §4, pergunta Y5): o Royale com 24 participantes a 58 fps com 1 vista e a 57 fps com 2 vistas
  (sim 0,75 e IA 1,25 ms por tick; até 48 draws e 65 mil triângulos por vista; 7 programas; heap 45 MB). O console e
  o celular ainda confirmam o tempo de quadro; até lá vale o teto de bots de cada aparelho.
- **A revisão (Opus) achou 5 coisas, corrigidas antes do commit:** quem morria em dupla via "volta na próxima onda"
  (agora "assistindo o colega"); no solo, quem morria ficava preso até o último bot (agora o resultado sai 4 s depois,
  fora do online, e a partida segue por trás); o colete mostrava a faixa e não o que sobra (agora o valor); a sniper rara
  e a épica ficavam sem o ajuste do viewmodel; e o resultado podia mostrar "1º de 24" com o esquadrão vivo (agora só com
  a colocação). Também: as faixas da parede de fato diagonais, a parede que volta depois de trocar de mapa, o gancho
  `setZone` fora do online, o bench com 1.000 de vida (a partida dura o bench todo), o colete de 100 brilhando no chão e
  o aviso de troca só quando a sim troca. O resultado (e o registro) dá a vitória ou a derrota pela colocação.
- **Fica para depois:** a zona no minimapa (o minimapa só aparece no 4º quadrante de 3 jogadores), o modelo da arma nas
  costas e a escolha do formato (duplas e quartetos) no card.

### 18.10 Fase 9: o Aquário (19/11/2026)

- **Onde entra:** o botão "Aquário: desligado/ligado" na linha do título da página Mais modos (ligado, o card escolhido
  começa só com bots; o Bobo Training continua sendo jogado) e o "Assistir" da Partida personalizada (o TDM, o FFA e o
  Zombies com as regras dela). Decisão menor revisável: o GDD põe o Aquário no menu principal, mas o menu da web está
  a 1,6 KB do teto de 350 KB; os dois botões moram no pedaço dos editores (o menu cresceu 0,1 KB). Fora do online (a
  partida da sala é a do host) e sem virar o último preset do JOGAR; o "De novo" do resultado repete o Aquário.
- **A receita** (`spectateRecipe`, `SceneRequest.spectate`): o lugar do jogador vira um bot do mesmo time (o 1º bot
  daquele time, ou o do pedido), então os times ficam do mesmo tamanho e o Royale continua com 24; a cena começa com
  `humans = 0`. O teto de bots do aparelho corta depois, no validador, como sempre.
- **As câmeras** (o botão da câmera troca, na ordem): seguindo (a câmera de ombro atrás do bot, com a HUD dele), nos
  olhos (a 1ª pessoa do bot), livre (voa com o mapeador do P1: andar e olhar, pular sobe, agachar desce, correr 3×;
  presa na área jogável com 20 m de folga) e de cima (24 m sobre o bot, um pouco para trás, girando com a mira). A roda
  (ou o botão de trocar arma) passa para o próximo bobo vivo. Com o bobo seguido morto, a câmera de morte e, depois de
  3,5 s, quem matou (ou o próximo vivo).
- **A lista grande:** o botão do placar liga e desliga o placar do Tab (a linha do bobo seguido em destaque); também
  pelo item "Mostrar a lista" da pausa (o toque não tem o botão do placar).
- **A faixa** embaixo, no meio: "AQUÁRIO · 2× · SEGUINDO NORMAL BOB" e os botões do dispositivo, lidos do perfil ("T:
  câmera · Roda para baixo: outro bobo · E: assumir · Tab: lista · Esc: pausa"). Os textos só são refeitos quando a
  câmera, o bobo seguido, a velocidade ou o dispositivo mudam.
- **A pausa** assistindo: Continuar, a velocidade, "Assumir o bobo", a lista, os Ajustes e Sair (6 itens, o que cabe no
  celular; a Dificuldade fica para o bot assumido e para o "Mais fácil/Mais difícil" do resultado, e no Aquário ela vale
  para todos os bots).
- **A velocidade** (na pausa; cada aperto passa para a próxima): 0,25×, 0,5×, 1×, 2× e 4× no PC; até 2× no celular e
  no Switch (`aquariumMaxSpeed`, pela família do perfil). É só `driver.update(dt × velocidade)`: o passo fixo faz no
  máximo 4 ticks por frame (`MAX_STEPS_PER_FRAME`) e corta o frame em 0,1 s, então 4× a 60 fps e 2× a 30 fps cabem;
  abaixo disso, a aceleração fica no teto sem avisar (e a sim continua determinística: são os mesmos ticks). O resto da
  cena (a câmera de morte, o kill feed, o som) anda no relógio do render.
- **Assumir um bot** (o usar, ou o item da pausa): o bobo seguido vira o P1, com a posição, a vida e a arma dele; a IA
  para de pensar por ele (`setHumanControlled`, o mesmo do "entrar no meio" do sofá). Na cena, `humans` e `me`
  viraram `let`: 0 assistindo e 1 com o bot (`me` = o controlador dele, `seatCtrl = [ele]`); a receita, os nomes e as
  regras continuam os da criação. Com o bot, a partida anda a 1× e a pausa troca a velocidade por "Largar o bobo"
  (devolve à IA e volta a seguir ele). No Royale, morto e sem colega vivo, volta a assistir sozinho depois de 3,5 s (no
  BoboStrike o mesmo bot volta na próxima rodada). Assumir e largar zeram o mapeador do P1 (os apertos guardados
  enquanto se assistia não vão para o bot) e o usar que assumiu só vale depois de solto; o bot assumido continua com a
  cara dele (sem o Meu Bobo). A assistência de mira passou a ler o bobo do P1 (`me`) e não o do controlador 0: no online, o
  cliente que não era o 0 lia o bobo do host.
- **O resultado** assistindo: quem venceu ("Normal Bob venceu", "Vitória do time Azul"), o MVP e os prêmios, sem o
  Nêmesis, o Freguês e os seus números (`ResultScreenData.watching`); no FFA e no Royale, sem a linha do placar. O
  Aquário não grava estatística (nem com um bot assumido).
- **A IA:** os observadores do LOD são os controladores 0..3; no Aquário não há nenhum, então todos os bots pensam no
  ritmo cheio (o LOD C fica desligado, inclusive com um bot assumido). Ver o PERF §1m (o Royale a 2× no Switch).
- **Os testes:** a receita, as velocidades, as câmeras, a câmera livre e o próximo bobo vivo (`aquarium.test.ts`); o
  botão do Mais modos; o resultado sem os números pessoais; a pausa (assistindo e com o bot), o botão do Mais modos e o
  "Assistir" cabem nas 6 telas do teste de textos (web, celular e Switch). No Edge (`local/m7/capturar-aquario.ts`):
  o Domination e o Royale com as 4 câmeras, a lista, a pausa, a velocidade, assumir e largar, e o Royale a 4× até o
  resultado.
- **A revisão (Opus) achou 8 coisas, corrigidas antes do commit:** os apertos guardados enquanto se assistia (o clique
  que trava o mouse, pular e agachar da câmera livre, o próprio usar) iam todos para o bot no primeiro tick; acelerado,
  a sonda da qualidade contava os frames de 4 ticks e podia baixar a qualidade de vez (agora não conta acima de 1×); o
  "Ajustar desafio" mexia só no time 1; o bot assumido vestia o Meu Bobo de outro; a volta sozinha no BoboStrike a cada
  rodada perdida; o resultado do Zombies assistindo ("0 jogadores" e o recorde); os botões da faixa depois de trocar um
  botão nos Ajustes; e a troca de câmera do morto contava no relógio do render (agora no da partida). Também: a vista do
  P1 começava seguindo o controlador 0, e não o `me` (no online, o cliente que não é o 0 começava na vista do host).
- **Fica para depois:** o Aquário no sofá (cada controle assume um bot), a camada da IA (ícones de intenção, linha de
  visão e rota: gameplay.md §6.9), o "Entrar no time X" (um lugar novo), o Aquário pela sala online (a 1×) e a câmera
  do Aquário como observador do LOD da IA.

### 18.11 Fechamento do M7 (19/11/2026)

- **Os modos:** a página Mais modos tem 12 cards (os 9 do M6, o Jugg Fixo, o BoboStrike e o Bobo Royale) e o botão do
  Aquário; a Partida personalizada joga o TDM na Base Bobo e tem o "Assistir". O BoboStrike (5 contra 5 na Base Bobo,
  MR12) e o Royale (24 na Ilha Tropical; solo no card, duplas na sala online) rodam sozinhos com bots, no sofá, no
  online e no Switch; o Aquário assiste qualquer modo e assume um bot no meio.
- **Os mapas novos:** a Base Bobo (`airbase`, 144 × 48 × 144 células, de dia, 2 sites e 3 rotas) e a Ilha Tropical
  (`island`, 400 × 64 × 400 células, ~150 m de terra, a vila, o loot e as largadas do Royale).
- **As versões:** snapshot 18 e `PROTOCOL_VERSION` 8 (as rodadas, a bomba e o dinheiro, o Royale com a zona e o loot);
  as tabelas `ROYALE`, `ROYALE_RARITY` e `ROYALE_WEAPONS` entram no hash de conteúdo da sala.
- **Os goldens do M7** (`game/src/scene/golden.test.ts`): Jugg Fixo `9074d33b`, TDM na Base Bobo `e3158452`,
  BoboStrike `9bf9f851` e Royale solo com 24 `38d57bd4`. Os 11 de antes não mudaram no M7 (TDM `b36eb8e1`, Zombies
  `edc93590`, Posto `6c4eaf90` e os 8 do M6).
- **O custo:** `PERF.md` §1k (a ilha), §1l (o Royale e o LOD C), §1m (o Aquário) e §1n (sim + IA de cada card do M7).
  Nenhum modo do M7 pesa mais que o dobro do TDM no PC; no Eden, o Royale com 24 roda a 57–58 fps (§4).
- **O menu da web** fechou o M7 em 348,4 KB (o teto é 350 KB): os modos novos moram no pedaço dos editores e da cena.
- **Perguntas abertas** (no padrão até a resposta): Y5 e AB2 (24 no celular e no Switch com 2 ou mais, depois do
  bench no console), Y7 e AB3 (o Royale só com bots acaba em 1 a 3 min), Y8 e AC1 (o Aquário fora do menu principal),
  AB1 (a parede da zona), AB4 (o formato do card do Royale), AC2 (os bots com o mesmo nome) e AC3 (a velocidade só
  pela pausa).
- **Fica para depois do M7:** o Bobo Sandbox completo (Y6); a zona no minimapa, a arma nas costas e o seletor de duplas
  e quartetos no card do Royale; o Aquário no sofá, a camada da IA no Aquário, o "Entrar no time X", o Aquário pela sala
  online e a câmera do Aquário como observador do LOD da IA; e o bench do Royale no console (o Eden não mede o tempo
  de quadro).

## 19. M8: compartilhar, o Diretor e o Arcade

Plano em `docs/PLANO_M8.md` (P-004, no padrão do #81; pergunta Z1).

### 19.1 Fase 0: o código comum (19/11/2026)

- **Os códigos** (`format/src/share-code.ts`): `<prefixo>` + base64url(deflate nível 9 do JSON). O bot é `BF1-`, o
  preset `BFP1-`, o esquadrão `BFS1-` e a semente do Surpreenda-me `BFR1-` (o número é a versão do código; o JSON
  tem a dele). No máximo 4.000 caracteres (o prefixo incluso) e 64 KB descompactado: o inflate é em fatias e para no teto
  (um código pequeno que abriria em 1 MB volta `tooBig`). O base64url é próprio (sem `btoa`). Colado com espaços,
  quebras de linha, os invisíveis de alguns apps ou o prefixo em minúsculas, o código abre igual.
- **Os links:** `#bot=` e `#p=` com o código sem o prefixo (`shareLinkHash`, `shareCodeFromHash`); a casca da web lê
  o hash (fase 1) e o `format` só vê a string (regra 3).
- **A importação** (`share-import.ts`, `importShareCode`): abre o código, valida pelo tipo (`validateBot`,
  `validateMatchRecipe` com o teto do aparelho), recusa mais de 16 bots embutidos e id de bot com mais de 48
  caracteres, normaliza o `look` e passa o filtro nos nomes (o do bot, o do preset, os dos times e os dos embutidos: o
  barrado fica vazio, com o aviso `name.blocked`, e quem importa dá um nome do gerador). Os esquadrões e a semente
  abrem nas fases 2 e 3.
- **O filtro de nomes** (`name-filter.ts`, `isNameAllowed`): pt-BR e inglês, local. Sem `normalize`/`Intl` (o
  Switch pode não ter os dados de Unicode): os acentos saem por tabela; os invisíveis somem; números e `@ $ !` viram
  letra só na palavra que tem letra ("Bot 455" passa); as letras repetidas se juntam (3 ou mais viram 2, e também 1).
  As raízes longas casam dentro de cada palavra; as palavras curtas só sozinhas, com a vizinha ("vi ado") ou com as
  letras soltas ("p u t a"). Falsos positivos conhecidos (uma raiz dentro de um nome de verdade): Shitake, Scunthorpe,
  Penistone.
- **As armas das regras do bot** (`validateBot`): só os ids de arma conhecidos (a aposentada vira a substituta); o
  resto cai com `content.missingWeapon`. Antes, um texto qualquer passava e aparecia cru no card e no placar.
- **A revisão (Opus) achou:** o texto das armas acima; os falsos positivos de juntar as palavras ("Push It", "Bo
  Stark", "Dona Zica", "Bot 455", "Dick Vigarista", "Bob kkk") e os furos das letras triplicadas, dos invisíveis, da
  palavra partida e do 6 e 9; o teto dos embutidos também depois da validação; o `look` e o `id` sem teto; e a ordem
  do prefixo antes do tamanho. Tudo corrigido antes do commit.
- **O menu da web** não mudou (348,4 KB): nada do menu importa estes módulos (o `format` não tem efeito colateral);
  a fase 1 os usa só no pedaço dos editores.

### 19.2 Fase 1: a Oficina com códigos (19/11/2026)

- **Compartilhar** (`game/src/share.ts`, `ui/src/screens/share.ts`, no pedaço dos editores): o botão Compartilhar no
  card da Oficina (o bot) e a linha "Compartilhar (código e link)" no fim da aba Partida da Partida personalizada (o
  preset; fora da sala do Online). A tela mostra o tamanho do código e tem Copiar código, Copiar link e Colar um código.
- **Receber:** o código colado (o campo escondido da web; colado inteiro, abre sem o Enter) ou o link `#bot=` / `#p=`
  (a casca lê o hash uma vez, como o `#sala=`, e limpa a barra; quem abre é o pedaço dos editores) mostra o que veio
  e o resumo do que mudou (os avisos do validador e os nomes barrados). O bot vira um bot seu (id novo; o nome barrado
  ganha um do gerador; o repetido, "Jorge 2"); a partida joga ou vira um preset salvo.
- **Só na web:** no Switch os botões não aparecem (sem colar texto nem rede; os arquivos do SD continuam, pergunta Z2).
- **O deflate dos códigos** (`format/src/deflate-lite.ts`): um bloco com o Huffman fixo e o LZ77 guloso (janela de 32
  KB). O `deflateSync` do `fflate` punha o compressor inteiro no menu da web (o `fflate` é um módulo só, e o menu já
  leva o inflate dele para o atlas das fontes): +2,8 KB em gzip, acima do teto. O deflate pequeno mora só nos editores e
  a volta usa o inflate de sempre. Um bot vira ~750 caracteres (o `fflate` no nível 9 faria ~580) e um preset com 16
  bots embutidos ~1.900. O UTF-8 também é próprio (o `strToU8` do `fflate` traria o `TextEncoder` dele).
- **O menu da web** ficou em 348,9 KB (+0,4: a cola no `game.ts` e na casca).
- **A revisão (Opus) achou, corrigido antes do commit:** a tela de colar não saía sem teclado (agora o Voltar anda pelo
  mouse, pelo toque e pelo B do controle com o campo aberto); o link da carga podia tirar o jogador de uma partida (o
  pedaço dos editores chegava depois do JOGAR) ou se perder (agora espera o jogador no título); os nomes de fora agora
  só com o que a fonte desenha (sem controle, quebra de linha nem marca de direção); o link colado no lugar do código
  abre; a partida recebida salva uma vez só e o nome com o sufixo cabe no teto; o aviso do bot salvo na volta à Partida
  personalizada; o Bobo Training recebido não vira o último preset; e a linha Compartilhar só na aba Partida.
- **Limites conhecidos:** sem a área de transferência (o navegador recusou), o código não aparece em texto para copiar
  à mão; e um link aberto numa aba onde o jogo já está aberto não faz nada (o hash é lido só na carga, como o
  `#sala=`).

### 19.3 Fase 2: os esquadrões (19/11/2026)

- **O formato** `squad@1` (`format/src/squad.ts`): o nome (até 24), até 8 entradas (o bot e quantos, de 1 a 16) e, só no
  código, os bots da Oficina embutidos. No save, as entradas apontam para os bots de fábrica (`builtin:`) e para os da
  Oficina (`embedded:<id>`, resolvidos na hora de usar: o bot que sumiu vira o Normal Bob, como no preset). Até 100
  esquadrões na web e 30 no Switch; a chave `squads` do save; o `backup@1` leva os esquadrões (o backup antigo sem
  eles: nenhum). A leitura das listas do save (os bots e os esquadrões) virou uma função só (`readDocList`).
- **A Oficina** saiu do `game.ts` (o menu da web) para o pedaço dos editores (`game/src/workshop.ts`): a lista ganhou o
  grupo Esquadrões (com o "+ Novo esquadrão"), o card do esquadrão (as entradas e o total; sem o Favoritar), as ações
  (Editar, Duplicar, Apagar, Compartilhar) e o editor (o nome pelo teclado do sistema ou o do jogo, cada bot com
  quantos, "+ Adicionar bot"; o "–" no 1 tira o bot; Voltar com mudança pede confirmação). O compartilhar abre por cima
  da Oficina. O `game.ts` só abre, volta e leva ao Laboratório: o menu caiu de 349,4 para 349,0 KB com os esquadrões.
- **O código** `BFS1-` (sem link: o GDD só dá link ao bot e ao preset) leva os bots da Oficina do esquadrão. Quem
  recebe ganha os bots na Oficina (ids novos, nomes pelo filtro) e o esquadrão com as entradas apontando para eles; sem
  lugar para todos, nada entra.
- **Na Partida personalizada:** os esquadrões entram no fim das escolhas do bot de cada time (não no apoio do Zombies);
  o time recebe as entradas do esquadrão e a linha mostra o primeiro bot e quantos tipos a mais ("Jorge the Immortal
  +1"). Com várias entradas, a quantidade mexe na última (que sai a 0), e o corte do mapa respeita as entradas.
- **A revisão (Opus) achou 8 coisas, corrigidas antes do commit:** fechar o compartilhar aberto pela Oficina repetia o
  aperto na Oficina (o B voltava ao título; o A reabria o compartilhar): agora espera soltar e põe o foco no que chegou;
  o esquadrão de um bot só e a cópia de um esquadrão travavam a escolha na Partida personalizada (agora ficam de fora, e
  a linha mostra o nome do esquadrão); o bot que não existe (o de fábrica desconhecido, o da Oficina que sumiu) virava
  uma chave crua (agora o Normal Bob, com aviso); um código feito à mão podia deixar bots soltos na Oficina; o teste de
  id do esquadrão não pegava colisão; cancelar a digitação marcava mudança; o editor perdia o foco da lista; e um frame
  em branco ao abrir o compartilhar.

### 19.4 Fase 3: o Surpreenda-me completo (19/11/2026)

- **O sorteio** (`game/src/surprise.ts`, no pedaço dos editores): um dos 14 modos com card (com peso: os Times 6, o FFA
  3, os de festa 1 ou 2), o mapa (só os Times, o FFA e o Zombies clássico sorteiam: os outros dependem do mapa deles), a
  arma (35% das vezes uma arma só da escada do Gun Game) e de 0 a 3 modificadores sem conflito (só nos modos de regra
  livre: Times, FFA e Domination; o Confete fica de fora), o nível dos bots e de 0 a 2 bots estrela (Jorge the Immortal,
  Camper Carl, Knife Ninja, Scaredy Sam, Hunter Hank, Goofy Gus) no lugar de bots do time adversário (o time não
  cresce). A receita leva o nome "Surpreenda-me". A mesma semente dá o mesmo sorteio.
- **O cadeado:** cada linha (Modo, Mapa, Armas, Modificadores, Inimigos) trava com um aperto ("· travado"); o Rolar de
  novo muda só as outras. O mapa travado que não vale para o modo novo é sorteado de novo; tudo travado, o Rolar de novo
  solta tudo.
- **O código** `BFR1-` guarda o sorteio em si (com a versão da tabela, `v: 1`), não a semente: quem colar joga a mesma
  partida mesmo com o conteúdo mudando. O "Colar um código" da Oficina abre o sorteio (Jogar ou Salvar preset); o que
  não existe mais é recusado e o campo estragado cai no padrão. O Copiar código é uma linha no fim (4 botões embaixo
  não cabem no celular).
- **O menu da web:** o Surpreenda-me saiu dele (a tela antiga, o `rollSurprise` dela e o estado no `game.ts`); o menu
  caiu para 348,9 KB. O sorteio simples (Times ou FFA) continua só para a partida da sala do Online.
- **O card:** cada linha mostra o valor curto (o 1º modificador e quantos a mais; o nível e quantas estrelas): a área do
  valor tem ~23 letras. Embaixo do título, o que não cabe (o tamanho e o tempo dos Times e do FFA, os modificadores e as
  estrelas pelo nome); o cadeado vai no rótulo ("INIMIGOS · TRAVADO"); direita trava, esquerda solta, o confirmar
  alterna (segurar não pisca). O teste de textos confere o valor entre as setas nas 6 telas.
- **A revisão (Opus) achou, corrigido antes do commit:** o tamanho dos Times passava do teto do mapa (o Ringue com 6
  contra 6; agora o teto da Partida Rápida); a Infection mostrava estrelas que não entravam (o time dela é o dos
  infectados: sem estrela) e o Zombies, um nível que não vale; o nome "Surpreenda-me" apagava o do card (o Gun Game, a
  Fortaleza: agora o nome do modo fica); o mapa travado que não coube no modo novo ficava travado num mapa que o jogador
  não escolheu (agora o cadeado sai); o código colado não cortava no teto do aparelho (agora valida e avisa, com o
  "versão mais nova"); o "troca por abate" e a munição infinita da faca com uma arma só; e a tela abria mesmo com o
  jogador já em outra (o pedaço dos editores chega depois).

### 19.5 Fase 4: o Nêmesis com memória (19/11/2026)

- **A memória** (`stats@1`, o campo opcional `nemesis`, sem mudar a versão): o rival é guardado pelo id do documento
  do bot (o de fábrica, como `normal-bob`, ou o da Oficina: vários bots com o mesmo id contam juntos), com o nome,
  quantas vezes te pegou, quantas você o pegou e em quantas partidas. A cena grava pelo núcleo (`SceneStats.setNemesis`).
- **A regra** (`scene/nemesis.ts`, `updateNemesis`): numa partida em que o rival está do lado de lá (no FFA, qualquer
  um; o rival aliado, como o bot de apoio do Zombies, não conta), ele soma os abates dos dois lados e mais uma partida;
  o Nêmesis da partida (o que mais te pegou) vira o rival novo se te pegou mais que o de antes nesta partida. Sem abate
  no jogador, não há Nêmesis. Só nas partidas que gravam estatística (fora do Aquário e do bench).
- **O aviso:** na contagem do começo, uma 2ª linha em âmbar ("Seu Nêmesis voltou: Jorge the Immortal · te pegou 7,
  você 3") quando ele está do lado de lá; a linha mais comprida encolhe para caber em 640×360.
- **No resultado:** embaixo do Nêmesis, "Na rivalidade: te pegou 12, você 4 · 3 partidas" quando o Nêmesis da partida
  é o rival guardado.
- **A IA não muda** (pergunta Z3): um Nêmesis que "te persegue" mudaria a partida e os goldens.
- **A revisão (Opus) achou, corrigido antes do commit:** o jogador do sofá que entrou no meio contava como o bot que
  ele assumiu (agora o controlador que um jogador já assumiu fica de fora); o "lado de lá" errava na Infection (quem é
  infectado muda: agora todos contam) e no aviso do Royale (os esquadrões saem da largada: todos); o candidato vinha da
  entidade, e não da soma do id (5 Normal Bobs com 1 abate cada perdiam para um Jorge com 2); a rivalidade aparecia já
  na 1ª partida ("· 1 partidas": agora com 2 ou mais, e com o nome do rival); o id longo demais (não volta igual do
  save) fica de fora e o nome é cortado por letra; e o aviso usa o nome de agora (o bot da Oficina renomeado). Na Horda
  Armada, os soldados da horda são bots do time 1: eles também viram rival.

### 19.6 Fase 5: o Diretor de Partida (19/11/2026)

- **A receita** ganha o bloco opcional `director` (`{ goal?: 'relax' | 'balanced' | 'challenge' }`; sem o bloco,
  desligado; sem o objetivo, Equilibrado). O validador do `preset@1` lê o objetivo da lista (fora dela, aviso); a
  versão não muda (campo novo opcional). Vai junto nos presets salvos e nos códigos `BFP1-`.
- **A medida** (`ai/match-director.ts`, `MatchDirector`; números em `AI_DIRECTOR` no `ai/config.ts`): a cada 10 s de
  sim, soma os abates e as mortes das entidades de quem é humano agora (no sofá, o grupo) e guarda num anel de 19
  amostras; a cada 3 amostras (30 s) compara o K/D da janela de 3 min (no começo, desde a linha de base) com a faixa
  do objetivo (Relax 2–3, Equilibrado 1–1,5, Desafio 0,7–1). Acima, os bots melhoram 1/4 de nível; abaixo, pioram;
  dentro, nada. Precisa de 4 eventos na janela; o ajuste fica em ±1 nível (±4 quartos) e dentro da folga dos bots.
  Só lê a `SimView` nos ticks da sim: determinístico (o replay e o golden reproduzem).
- **Quem é humano agora:** os controladores `0..humans-1` no começo; o `setHumanControlled` (o jogador do sofá que
  assume um bot, o que sai e volta a ser o cérebro de reserva, o amigo online que cai) marca e desmarca. Quando muda,
  o conjunto de bots que mudam é refeito e a janela recomeça dos totais de agora (o placar de quem chegou não vira um
  salto no K/D).
- **O ajuste** (`ai/skill.ts`, `skillShift`): multiplica a reação, o erro de mira, a aquisição e o giro do bot. Cada
  campo anda na tabela dos 5 níveis a partir de onde o valor do bot está nela (o inverso da interpolação; fora da
  tabela, a ponta, na proporção): num bot de nível, a mira fica exatamente entre os dois níveis; num da Oficina, com a
  mira de um nível e o cérebro de outro, vale a mira. Inteligência, personalidade, regras, recuo e cabeça não mudam.
  Sem ajuste os multiplicadores são 1 exato: os goldens não mudam. O "Ajustar desafio" da pausa troca o nível; o
  ajuste continua valendo sobre o nível novo, dentro da folga nova.
- **A folga** (`skillRoom`): quanto a mira dos bots que mudam ainda pode melhorar e piorar na tabela (em quartos; o
  campo com mais folga, até ±1 nível). O ajuste não passa dela: com inimigos Tryhard o placar não mostra "+1" sem
  mudar nada, e a volta não espera ajustes vazios.
- **Quem muda:** só os bots da receita (os cérebros de reserva do sofá são dos humanos), fora os que um jogador pilota,
  dos times de agora sem humano (o `team` da `SimView`: no Royale, o esquadrão, então os colegas do humano ficam de
  fora); no FFA e na Infection (quem é infectado muda), todos; com humano em todo time (o sofá dividido), todos.
  Desligado no Bobo Zombies (a Partida personalizada tira o bloco ao passar para lá), no Aquário (sem humanos) e sem
  bots.
- **Na tela:** no placar do Tab, "Diretor: bots –½" em âmbar embaixo do título (`ScoreboardModel.note`; sem espaço, o
  placar cheio em 640×360, na ponta direita da linha do título); na pausa, "Diretor de Partida (Equilibrado): bots –½";
  na Partida personalizada, a linha "Diretor de Partida" na aba Bots (Desligado → Relax → Equilibrado → Desafio); no
  resumo da partida, "Diretor ligado". O sinal de menos é o travessão – e as frações ¼ ½ ¾ do Latin-1 (estão na fonte
  do HUD; o − matemático não está).
- **Online (pergunta Z4):** os bots rodam só no host, então só ele ajusta e só o placar dele mostra o ajuste; o resumo
  que o host publica no lobby leva o "Diretor ligado" para os clientes. Sem mudar o protocolo nem o snapshot.
- **A revisão (Opus) achou, corrigido antes do commit:** a frase de ajuda da aba Bots com 196 letras saía da tela
  (agora tem 74, e um teste com o atlas real mede a mais longa da Partida personalizada); o ajuste subia no placar nas
  pontas da tabela sem fazer nada (a folga); o bot da Oficina andava pela inteligência e não pela mira (de 6° para 15°
  com −1 nível); quem conta como humano e quais bots mudam eram fixos desde a criação (o sofá que entra no meio e o
  cérebro de reserva de quem saiu); e, no Royale em dupla ou quarteto, os colegas de esquadrão do humano também
  mudavam. O custo no pedaço do menu: ~114 B gzip (o validador e a pausa também estão nele); o menu ficou em 349,2 KB.
- **Fica para depois** (gameplay.md §6.8): o modo Personalizado do Diretor (sliders), a agressividade, o número de
  bots ativos e o ritmo e a distância de spawn, e o Zombies (ritmo da horda, especiais e drops); trocar o objetivo na
  pausa (a pausa só mostra).

### 19.7 Fase 6: as ordens aos bots aliados (19/11/2026)

- **No quadro** (`input/actions.ts`): a ordem vai nos bits 12 a 14 do campo de botões do `InputFrame`, fora da
  `BUTTON` (não tem tecla: sai da roda): `ORDER` (1 Vem comigo, 2 Segura aqui, 3 Ataca ali, 4 Me cobre), com
  `frameOrder`/`withOrder`. O tamanho do quadro não muda; o protocolo sobe para 9 (`PROTOCOL_VERSION` e o
  `net.json`), para um host e um cliente de versões diferentes não se misturarem. O `game` segura a ordem no quadro
  por 6 ticks (a rede pode perder um); a sim e a IA agem na borda (o valor mudou para uma ordem).
- **A roda** (`game/scene/match.ts`, `updateOrders`): a ação local `orders` é o aviso segurado (`holdSources`: o
  mouse do meio, o N sem mouse, o D-pad de cima), e o aviso desse botão passou a valer no toque curto (`tapSources`:
  ao soltar antes de 0,3 s, um pulso do mapeador), para abrir a roda não soltar um aviso antes; remapear o aviso leva
  os dois junto. No toque, um botão Ordens novo (ao lado da Vista). Segurando, a roda abre: o giro move o cursor e o
  quadro leva a mira da abertura enquanto a roda está aberta e a ordem sai (o boneco não treme para os outros, o tiro
  não sai torto e o Ataca ali cai onde a mira estava); soltando com uma ordem apontada, ela vai. No toque, o botão abre e fecha e tocar numa ordem manda. Desenhada pelo anel da compra
  do BoboStrike (`buyTitle`, `primaryNames`, `primarySelected` e o acerto do toque por `primaryHit`): no alto Vem
  comigo, à direita Segura aqui, embaixo Me cobre (no Zombies e no Royale em grupo, Me revive), à esquerda Ataca ali.
  Fechada fora dos times (FFA, Juggernaut), morto, na compra do BoboStrike e na pausa.
- **Na sim** (`systems/signals.ts`): na borda da ordem, um balão em cima de quem mandou (os tipos 5 a 8 do evento
  `signal`, sem mudar o formato) e, no Ataca ali, o ping onde a mira bate; a espera das ordens é à parte da do aviso
  (o aviso apertado ao segurar o botão não segura a ordem). O `game` mostra o balão da ordem só ao time de quem
  mandou.
- **Na IA** (`ai/orders.ts`, `director.ts`, `soldier.ts`): o diretor dos bots lê a ordem de cada humano de agora na
  borda e passa aos até 4 bots aliados mais perto (em 50 m) da receita que ninguém pilota; do N2 para cima, cada um
  sorteia pela lealdade (o fluxo `fork('orders')`, à parte dos cérebros). Obedecendo: Vem comigo e Me cobre andam até
  ficar atrás de quem mandou (3 m e 2 m; voltam passando de 6 m e 4 m); Segura aqui fica a 2,5 m do ponto; Ataca ali
  vai até o ponto (chegando, a ordem acaba e ele caça dali); no Zombies e no Royale em grupo, o Me cobre levanta quem
  mandou antes do caído mais perto. A ordem entra no passeio antes da caça (com inimigo à vista, o bot briga antes)
  e cai quando vence (60, 45, 40 e 60 s), quando o bot morre ou (Vem comigo, Me cobre) quando quem mandou morre.
  Parado pela ordem, o bot não pede rota nem conta como empacado (sem o Destravar). A resposta (quantos ouviram e
  quantos obedeceram) vai para a plaquinha da dica de quem mandou ("Vem comigo: 2 de 3 bots").
- **O aviso dos humanos** também vale para os bots: entra no quadro do time como o aviso de um bot N3 (quem ouve
  avisos vai conferir o ponto), marcado como do humano para não virar um segundo marcador na tela.
- **A lealdade** (`bot@1`, `personality.loyalty`, 0..1): o documento sem ela ganha a do preset (sem mudar a versão).
  Pergunta Z6: Suporte 100%, Estrategista 90%, Equilibrado, Covarde e Camper 70% (com os cortes do Covarde no Ataca
  ali, 50%, e do Camper no Vem comigo, 30%), Rusher, Kamikaze, Caçador e Palhaço 40%, Lunático 20%; o boneco de
  treino não obedece. O Laboratório ganhou a linha Lealdade.
- **Online:** o cliente manda a ordem no quadro dele; o host lê e os bots (que só rodam lá) obedecem. O balão e o
  ping vêm pelos eventos de sempre; a resposta "2 de 3 bots" é só de quem joga no host (o cliente, sem o diretor, vê
  "Vem comigo: ordem dada"). Pulando quadros atrasados, o host guarda a última ordem dos pulados (é um valor, não
  bandeiras: somar 2 e 4 daria 6).
- **A revisão (Opus) achou, corrigido antes do commit:** o ponto atrás de quem mandou caía do outro lado da parede
  (agora um raio para trás o prende do lado de cá, dentro do raio de parar, e "parado" exige o mesmo andar); o Ataca
  ali para o céu ou o vazio virava um laço de Destravar (agora o ponto cai no chão embaixo da mira, sem chão a ordem
  não vale e a tela pede para mirar no chão; sem rota, o Segura aqui e o Ataca ali caem e o Vem comigo espera);
  reenviar a ordem vencia a lealdade (quem recusou não sorteia de novo a mesma ordem do mesmo humano por 15 s, e quem
  já cumpre só renova); abrir a roda soltava um aviso; a mira do quadro mexia com a roda aberta; o Me revive mandado
  caído não mostrava balão (a sim agora deixa a ordem passar caído; a IA ignora o que a sim ignora: a contagem, fora
  da rodada valendo e o aviso de quem está caído); as ordens atravessavam as rodadas do BoboStrike (a rodada nova
  tira todas); e a rede somava ordens dos quadros pulados.
- **Fica para depois:** a resposta para o cliente online (uma mensagem curta do host) e o filtro do Me cobre pelos
  inimigos que atacam quem mandou (hoje ele só cola e levanta).

### 19.8 Fase 7: o perfil Arcade (20/11/2026)

- **O perfil** (`sim/config/movement.ts`, `MOVEMENT_ARCADE`): os números do GDD §4.2.2 (andar 5,5 e correr 8,0 m/s,
  pulo de 1,3 m, escalar até 2,0 m, sem dano de queda) e as escolhas da fase, revisáveis (`ARCADE_TUNING` e o
  perfil): aceleração 70 m/s², controle no ar 0,45, deslize de 0,9 s que começa em 9 m/s ou na velocidade que já
  tinha e termina em 3/4 dela, o pulo duplo com 0,9 da velocidade do pulo (e virando para onde o jogador aponta), a
  janela do bunny hop de 0,1 s no chão e o empurrão do wall jump de 5,5 m/s. Liga pela regra `players.movement:
  'arcade'` ou pelo modificador novo `arcade` (fixo na receita; fora da Roleta do Chaos, que troca no meio da
  partida); a Partida personalizada mostra os dois (a linha Movimento e a aba Modificadores), e o Surpreenda-me pode
  sortear o modificador.
- **O movimento** (`systems/movement.ts`): o pulo duplo (um por pulo); o bunny hop (pulando logo depois de pousar, a
  velocidade do pouso ou a de agora, a maior, +5%, até 12 m/s; no ar, o controle do Arcade vira sem frear, para o
  momento chegar ao pouso); o wall jump (no ar, encostado a até 0,15 m de uma parede em ±X ou ±Z, um degrau acima
  dos pés: sobe e é empurrado para longe dela; cada parede, pelo lado e pelo plano da face no contato, uma vez por
  voo, e no máximo duas por voo; senão o toque vira o pulo duplo); o deslize que mantém o momento; correr não corta o
  tiro e a dispersão correndo é a de "no ar" (`weapons.ts`, e a mira da HUD acompanha). O teto de 12 m/s (com a
  regra de velocidade do bobo) vale também no wall jump e no deslize. O bunny hop e o wall jump são só de quem joga,
  pela marca de quadro de jogador (`FRAME_HUMAN`, o bit 15 dos botões, que o mapeador liga e a IA nunca): quem
  pilota um bot faz, e o cérebro de reserva no lugar de quem saiu, não; os bots não fazem (gameplay.md §3.6), mas
  pulam duplo. Caindo com o chão ao alcance do pulo guardado, o toque é o pulo do pouso (o bunny hop), não o duplo. A escalada no ar continua no
  teto do degrau de 0,5 m (1,8 m com o pulo de 1,3 m); com o pulo duplo, os 2,0 m sobram.
- **O estado** (`state.ts`, `arcadeFields`: pulos no ar, ticks no chão desde o pouso, as velocidades do pouso e do
  deslize e as chaves das duas paredes do voo): zera no nascer e ao cair, e só entra no hash e no snapshot com o
  Arcade (`ctx.arcade`), como os campos do Zombies e do Royale: os goldens dos outros perfis não mudam. O snapshot da
  sim sobe para 19.
- **A predição do cliente online** leva os 6 campos (`PREDICT_STATE_SIZE` 16 → 22), e o estado privado do snapshot da
  rede também (os contadores em 16 bits; as velocidades e as chaves das paredes em f32: as chaves são inteiros abaixo
  de 2^24, exatas). `MOVEMENT_ARCADE` e `ARCADE_TUNING` entram no hash de conteúdo do handshake. O protocolo sobe
  para 10 (e o `net.json`); a marca de quadro de jogador não conta como atividade na rede.
- **Na tela:** com o modificador ligado, a linha Movimento mostra Arcade (mexer nela tira o modificador) e a linha
  Dano de queda mostra o padrão do perfil (desligado no Arcade).
- **A revisão (Opus) achou, corrigido antes do commit:** o wall jump guardava só a última parede (num corredor, A-B-A-B
  subia 40 m: agora duas paredes por voo, uma vez cada); o pulo duplo com o analógico pela metade freava (de 8 para
  2,4 m/s); quem é humano pelo índice do controlador errava nos dois sentidos (agora a marca do quadro); a sonda da
  parede pegava o meio-fio; o wall jump e o deslize passavam de 12 m/s; as tabelas do Arcade fora do hash de
  conteúdo; a tela mostrava dano de queda e o perfil errado com o modificador; o pulo duplo comia o pulo guardado do
  pouso; o estado do Arcade ficava no caído; o bunny hop ignorava a regra de velocidade (o Jugg); a janela do bunny
  hop dependia do Hz; e a chave da parede saía da ponta da sonda. Os testes agora cobrem a mesma parede de verdade,
  o corredor, o meio-fio, o bot, o analógico, os 30 Hz e a predição.

### 19.9 Fechamento do M8 (20/11/2026)

- **O que entrou:** os códigos e os links de compartilhar (o bot, o preset, o esquadrão e o Surpreenda-me), os
  esquadrões na Oficina e nos times, o Surpreenda-me completo (14 modos, o cadeado e o código), o Nêmesis com memória,
  o Diretor de Partida, as ordens aos bots aliados (com a lealdade) e o perfil Arcade (perfil e modificador). O Bobo
  Sandbox e os modificadores Mini, Bots gigantes e Ricochete ficam para o M9 (pergunta Z1).
- **As versões:** `PROTOCOL_VERSION` 10 (a ordem nos bits 12 a 14 do quadro, a marca de jogador no 15 e o estado do
  Arcade no privado do snapshot) e o `net.json` junto; snapshot da sim 19 (os campos do Arcade, só com ele); formatos
  novos `squad@1`; os campos opcionais `director` (receita) e `loyalty` (bot) sem mudar versão.
- **Os goldens:** os 15 de antes do M8 não mudaram (TDM `b36eb8e1`, Zombies `edc93590`, Posto `6c4eaf90`, os 8 do
  M6 e os 4 do M7): o Diretor só mede com humanos, as ordens só sorteiam no fluxo delas e o estado do Arcade só entra
  no hash com ele. O golden novo do M8: o TDM com o Arcade no Construto (`3e7df5b3`, 15 × 18). A partida pela rede de
  mentira (`net/src/match.test.ts`) roda também com o Arcade (os humanos pulando duplo): termina igual no host e nos
  3 amigos, com a predição abaixo de 1% de erro.
- **O custo:** `PERF.md` §1o (sim + IA por tick com o Arcade e com o Diretor: iguais à referência, no ruído). O menu
  da web ficou em 349,6 KB de 350: o que o M8 pôs nele (os textos curtos, o validador do `director`, a lealdade, as
  ordens no `input`) está no limite, e a próxima coisa do menu precisa tirar algo antes (pendência para o M9).
- **As revisões:** uma do Opus por fase, todas com achados corrigidos antes do commit (as listas nas §19.1 a §19.8).
- **Fica para depois:** a resposta das ordens para o cliente online, o Diretor no Zombies e nos spawns, o Personalizado
  do Diretor, trocar o objetivo do Diretor na pausa e o filtro do Me cobre pelos atacantes de quem mandou.

## 20. M9: o Bobo Sandbox e os modificadores de tamanho

Plano em `docs/PLANO_M9.md` (#82; pergunta AH1). As fases andam em pistas paralelas (agentes com worktree próprio) e
entram no `main` uma por vez, com o portão, a revisão e o commit de cada uma; a ordem dos commits é a de chegada.

### 20.1 Fase 2: o Sandbox na receita e na sim (20/11/2026)

- **A receita** (`format/src/match-recipe.ts`): no time, `hp` (1 a 1000, arredondado) e `weapons` (validadas como
  o `weapons.allowed`); o bloco `sandbox: { objective }` (`points`, `elimination` ou `none`; o padrão é
  `points`), que fora do modo `sandbox` cai com `recipe.invalidField`. Sem versão nova de formato. Para o menu
  não crescer, os leitores dos blocos do Juggernaut, do Royale e do Diretor viraram um só, e a checagem de lista de
  armas um ajudante.
- **O objetivo** (`sim/systems/sandbox.ts`, `SANDBOX_DEFAULTS` em `sim/config/rules.ts`): em `points` e
  `elimination`, o tempo e a meta que faltam na receita viram os do TDM (600 s e 75 abates); o 0 explícito continua
  "sem limite". A eliminação ignora a meta: ninguém renasce, vence o último time com alguém vivo (os últimos morrendo no
  mesmo tick dão empate) e só decide partidas que começaram com 2 times ou mais. No fim do tempo, vence o time com mais
  vivos; no empate, os abates entre os empatados; depois a morte súbita de 60 s; depois o empate. O `finish()` usa a
  mesma regra. `none` ignora os dois limites.
- **As regras por time:** só no modo `sandbox`, para humanos e bots. O HP próprio do bot (`bot@1`, quando não é
  o padrão de 100) e a lista de armas dele (quando não vazia) valem sobre as do time. As armas do time cruzam com o
  `weapons.allowed` da partida (sem nada em comum, fica a da partida) e são tudo o que o time carrega: `['shotgun']`
  tira a pistola, a faca e a granada. O renascer remonta o equipamento pela mesma máscara.
- **As casas dos times 2 e 3:** quem tem spawn no mapa fica com eles. Cada time sem spawn ganha uma casa no meio do
  maior vão de ângulo entre as bases que existem, na distância média delas ao centro da área de jogo (no Construto, o
  time 2 a oeste e o 3 a leste), com até 4 pontos em cruz a 2,5 m pela grade de navegação; os spawns "de qualquer time"
  mais perto de uma casa que de outra base viram daquele time. Sem navegação, os "de qualquer time" mais perto. Os
  outros modos usam os spawns do mapa como sempre.
- **A sim:** o Sandbox tem a regeneração, as caixas de munição e o placar por abate do TDM (`isWarfareMode`). Nada
  entra no estado, no hash ou no snapshot (a versão fica 19): as regras saem da receita, que o amigo também tem.
- **A IA:** na eliminação, o bot sem alvo anda até o inimigo vivo mais perto (com 6 m de desvio sorteado). A
  hostilidade já era `time !==` e o quadro do time já tinha 4 times.
- **O golden do Sandbox:** `35764306` (4 times de 3 bots Normais no Construto, cada time com HP e armas próprios,
  eliminação; 38 s, vence o time 2 com 1 de pé). Os 16 de antes não mudaram.
- **A revisão (Opus) achou:** a eliminação sem tempo podia não acabar (um time escondido onde a navegação não chega):
  agora ela sempre tem tempo (o 0 vira os 600 s do Sandbox), e a caça pula o inimigo que a navegação não alcança; o
  Destravar na eliminação curava (o renascer completo): agora fica com a vida e sem proteção, como o Jugg; o time que
  começa vazio ganhava casa e roubava o ponto sem time do vizinho; e os zumbis do teste de carga liam os spawns do mapa
  em vez dos da partida. Tudo corrigido antes do commit; o golden do Sandbox ficou `35764306` (38 s; o Verde vence
  com 1 de pé). Para a fase 3: o HUD ler o tempo e a meta de verdade (não os da receita), a tela de morte da eliminação
  sem contagem para renascer e o "entrar no meio" do sofá sem cair num bot morto.
- **O menu da web:** 349,7 KB (+0,1): o validador ficou do mesmo tamanho com a junção dos leitores de bloco.

### 20.2 Fase 0: a dieta do menu da web (20/11/2026)

- **O número:** o menu (HTML + JS + atlas MSDF, `size-check`) foi de 349,6 para **332,3 KB** (331,7 antes da revisão) (o `index-*.js` de
  96,1 para 78,9 KB); a primeira partida subiu de 900,1 para 902,3 KB (o código mudou de pedaço, não sumiu). A medida
  de antes, módulo por módulo, saiu de um build com sourcemap; o `three` (130 KB) continua no menu, e só desenhar o
  menu em WebGL2 cru chegaria na meta de 300 KB (fica como ideia, não como fase).
- **Os textos** (`ui/src/strings*.pt-BR.ts`): a tabela do menu ficou com as 127 chaves que o pedaço do menu lê de
  fato (achadas pelo build); 466 foram para a tabela extra (Configurações, nomes de botão, pausa, HUD, armas,
  resultado, cards de bot, mensagens do validador), que a cena e os editores registram; 35 só do Switch foram para
  `strings-switch.pt-BR.ts` (o Switch registra no começo do `t0/strings.ts` e do `main.ts`); 34 sem uso saíram. O
  `hasString()` responde "existe em alguma tabela"; um teste novo reprova chave repetida entre tabelas, e os testes
  de fonte e de largura olham as quatro.
- **As Configurações** viraram um fluxo do pedaço dos editores (`game/src/settings-flow.ts`), como a Oficina: abrem
  pelo `withEditors` (o pedaço já vem logo depois do título) e conferem que o jogador ainda está na tela de onde
  abriu. O backup foi para `game/src/save-backup.ts` e `format/src/backup-file.ts`; as linhas de estatística para
  `game/src/stats-lines.ts`; os prefixos das abas para `ui/src/screens/tabbed-ids.ts` (sem isso, o módulo das telas
  com abas puxava as Configurações de volta para o menu).
- **Os miúdos:** o `stepLevel` foi para `format/presets.ts` (a pausa inteira vinha junto por 3 linhas); o
  `RECRUIT_LOOK` em `figure-recruit.ts` (o boneco padrão puxava a tabela de looks inteira); o renderizador nulo saiu
  da web (`GameDeps.nullRenderer`, obrigatório quando `createRenderer` é `null`: o Switch e os testes passam o
  deles); o relatório de diagnóstico e a prévia do título do Switch (`?titulo=switch`) viraram `import()` na casca
  da web.
- **Já estava assim antes (não mexi):** quando as Novidades abrem no boot da web, o splash fica por cima delas até o
  jogador chegar ao título (a checagem de "menu pronto" só olha o título e o lobby).
- **A revisão (Opus) achou:** os Ajustes podiam "não responder" logo depois do título (o pedaço dos editores só era
  pedido no 1º frame do título, e nem isso com as Novidades no boot): agora ele é pedido no 1º frame de qualquer tela;
  e nada impedia o próximo `t()` no código do menu de cair numa chave das outras tabelas (crua na tela, só na web de
  produção, porque os testes registram todas): o `size-check` agora procura no JS da carga inicial as chaves que não
  moram na tabela do menu (`tools/size-check/src/strings-check.ts`, com as exceções desenhadas só depois do registro).
  Na primeira passada ele achou 34 que a dieta tinha tirado do menu cedo demais, entre elas o `mode.zombies` do resumo
  do JOGAR (com o último preset do Zombies, o título mostraria a chave): elas voltaram para a tabela do menu (+0,6 KB).
  Também: o contrato do `startGame` (o `nullRenderer`) e os lugares do backup e das linhas de estatística nesta
  ARCHITECTURE, e o teste de largura do Laboratório que não achava os rótulos. O menu fechou em **332,3 KB**.

### 20.3 Fase 1: Mini, Bots gigantes e Ricochete (20/11/2026)

- **Os ids** (`format/src/match-recipe.ts`): `mini`, `giantBots` e `ricochet` nos bits 13 a 15 de `MODIFIERS`
  (o código da máscara na rede é de 16 bits: a lista está cheia, e um 17º pede código mais largo e protocolo novo; um
  teste conta). Conflitos novos: Mini com Gigantes (as escalas ficam em 0,5, 1 e 3), Gigantes com Cabeção (uma cabeça
  de 2,6 m) e Ricochete com Um tiro mata (morrer de um tiro que quicou de onde não se vê).
- **O tamanho sem estado novo** (`sim/hitbox.ts`, `CHAOS_SCALE` e `chaosScale`): um multiplicador puro da máscara,
  do controlador e do tipo: o Mini dá 0,5 a todo corpo (zumbis também); os Gigantes dão 3 aos bobos de controlador de
  bot. O tamanho de verdade é o `bodyScale` (Chonker, chefão) vezes esse. Quem assume um lugar fica com o corpo do
  lugar: o humano que assume um bot (o sofá no meio da partida, o "assumir bot" do Aquário) vira gigante, e o bot que
  fica no lugar de um humano que saiu continua normal (decisão menor: um sinal de "humano" replicado pedia protocolo e
  snapshot novos).
- **O que acompanha o tamanho:** as hitboxes (o raio vai ao espaço do corpo em tamanho 1, como no Chonker; o corte do
  braço fica constante no mundo), a altura do olho (`simEyeHeight`: no Mini, a metade; no gigante, até 0,1 m abaixo
  do primeiro bloco em cima, para não atirar através do teto), os pontos de mira dos bots e da mira assistida (no
  gigante debaixo de teto, eles param no olho dele, que fica no corpo; na fase 1b, §20.7, o encolher substituiu isso),
  o desenho
  (a pose é refeita quando a Roleta muda o tamanho), os marcadores em cima da cabeça, o clarão e o traçado do tiro, e o
  efeito da morte (agora `bodyScale` × caos, então a morte do Chonker também sai do tamanho dele).
- **O que não acompanha (decisão menor):** a caixa de colisão e a navegação (os gigantes não entalam nas portas, e os
  mapas e os goldens não mudam); os gigantes só preferem caminhos com teto alto (`NavPath.headroomM`/`headroomCost`:
  custo 2 por nó com menos de 5,25 m livres; o cache da busca compara a altura pedida). Também ficam: a compensação
  de atraso usa o tamanho de agora (só uma janela de < 200 ms quando a Roleta troca), as explosões medem pela caixa
  de colisão e o spawn seguro olha do olho normal.
- **O Ricochete** (`sim/systems/weapons.ts`): a bala e cada chumbo que batem no cenário com uma normal (não de dentro
  de um bloco) refletem uma vez (r = d − 2(d·n)n), saem 5 cm da parede e andam o alcance que sobrou, com hitboxes e
  compensação de atraso; o dano é o da distância total, e a direção do acerto é a refletida. Quem atira não se acerta.
  Sem sorteio novo. Foguete, granada, tinta e cuspe não quicam. O evento novo `ricochet` (quem, arma, ponto,
  direção e comprimento) vai à rede (`PROTOCOL_VERSION` 11, com o `net.json`) e vira um traçado a partir do ponto do
  quique; o impacto na parede já soltava as faíscas (o som do quique fica para depois).
- **Os goldens:** os 15 que não usam a Roleta não mudaram; o do Bobo Chaos mudou porque a Roleta ganhou 3 opções
  (`c1b4cd36` → `ae3a48fd`; na corrida ela sorteia o Ricochete e depois os Gigantes).
- **A revisão (Opus) achou:** os gigantes debaixo de teto não se viam nem eram mirados (o olho parava no teto, mas os
  pontos de mira da cabeça e do tronco ficavam dentro da laje: 0 tiro em 40 s numa sala de 3 m; depois da correção, 102
  tiros e 9 abates, como sem teto); o cache de mira visível usava o corte do braço do tamanho 1; e o humano que assume
  um bot vira gigante (documentado acima). Corrigido antes do commit.

### 20.4 Fase 4: as Ferramentas do Dono na sim (20/11/2026)

- **A opção** (`SimConfig.owner?: { reserve }`, não um campo da receita): liga as ferramentas e separa a **reserva**,
  até 16 bots dormentes (e até 64 menos os bots da receita), Normal Bob, no time 0, nos controladores logo depois dos
  bots da receita (`ownerReserveSlots`, a mesma conta na sim e na IA). Dormente = morto com `respawnTicks = -1` (o
  renascer normal nunca traz de volta); `isOwnerDormant(view, e)` diz quem está fora (para as listas da fase 5). A
  mesma opção vai ao `BotDirectorConfig`, ao `HeadlessMatchConfig` (com `ownerScript`) e ao `LocalDriverConfig`.
  `ownerAllowed(recipe)` diz se o modo aceita: TDM, FFA, Domination, Paintball, Treino e Sandbox (os modos que
  trazem de volta ou contam cada jogador pelas regras deles, Zombies, BoboStrike, Royale e os de festa, recusam; o
  `createSim` usa a mesma conta).
- **Os comandos** (`sim/systems/owner.ts`, `OwnerCommand`, os tipos em `OWNER_COMMANDS`): `spawnBot { team, x, y,
  z, yaw }`, `remove { entity }`, `freeze { entity, on }`, `setTeam { entity, team }`, `giveWeapon { entity,
  weapon }` e `setModifier { modifier, on }`. O `sim.command(cmd)` põe na fila (32; devolve o número do comando, ou
  -1 sem as ferramentas ou com a fila cheia) e todos valem num ponto só, no começo do próximo `step()`, antes das
  entradas, na ordem de chegada. O evento `owner` (número, comando, entidade, ok e o motivo da recusa: `ended`,
  `entity`, `human`, `dormant`, `team`, `weapon`, `reserve`, `place`, `modifier`, `conflict`) fica no host
  (fora da tabela de eventos da rede).
- **As escolhas** (decisões menores): só bots são alvo (humano é recusado, também no time e na arma); o `spawnBot`
  usa a reserva primeiro e depois os bots da receita tirados da partida, no nó livre de navegação mais perto (até 8 m,
  os 16 mais perto, dentro da área de jogo; sem navegação, o spawn mais perto), virado para onde pediu (a entrada velha
  da IA não vale naquele tick); o `remove` tira sem morte, sem placar e sem crédito (os projéteis dele no ar somem,
  quem ele acertou esquece, e o `leader()` pula os dormentes); o `freeze` zera a entrada do bot na sim (a IA dele
  continua pensando, a sim ignora), passa pela morte e solta a granada que ele segurava sem jogar; o `giveWeapon` põe
  na mão, vira a escolha do próximo renascer e alarga a lista de armas do bot (no Paintball, a versão de tinta); o
  `setModifier` desliga o par que conflita, recusa o que conflita com uma regra fixa da receita (inclusive desligar
  o "só na cabeça" ou o "um tiro mata" que vêm das regras de arma) e não mexe no Arcade; com a Roleta, o primeiro
  sorteio parte da máscara de agora (o que o dono ligou antes fica).
- **No Sandbox:** o bot criado ou trocado de time pega o HP e as armas do time novo (as regras do próprio bot ainda
  ganham; `slotRules`, a mesma da criação). No `setTeam` de um bot vivo, o HP máximo novo vale na hora sem curar (a
  vida acima do teto é cortada), só as armas que o time novo não deixa são trocadas (a primária vira a primeira
  permitida, cheia), e o resto chega no próximo renascer.
- **O estado:** só com as ferramentas, as marcas de congelado e a lista de armas de cada bot entram no hash e no
  snapshot, e o estado dos modificadores existe desde o tick 0 (`SNAPSHOT_VERSION` 20; sem as ferramentas, o layout
  é o de antes). **Offline só, por enquanto:** o amigo online não sabe que a opção está ligada (o layout da rede ganha 3
  globais), então o `createNetHost` e o `createClientDriver` recusam uma sim com dono até a fase 5 mandar a opção no
  começo da partida.
- **A IA:** os cérebros da reserva existem desde o começo; o "Ajustar desafio" filtra pelo time de agora só com as
  ferramentas (sem elas, pelo time da receita, como antes); o Diretor de Partida recalcula quando um bot troca de time.
- **O replay:** `createOwnerScript([{ tick, cmd }]).feed(sim)` e o `OwnerLog` do `LocalDriver` (até 4.096
  comandos; cheio, o `command()` recusa, para o replay nunca perder um comando que valeu) dão o mesmo hash.
- **A revisão (Opus) achou:** o bot criado virava para onde mirava antes (a entrada velha); o "dar arma" no Paintball
  entregava arma de verdade; o modificador ligado pelo dono sumia no primeiro sorteio da Roleta; o "Ajustar desafio"
  mudava no Infection sem as ferramentas; desligar a regra de arma da receita dizia "ok" sem fazer nada; o bot tirado
  ainda podia pontuar; o ponto fora da área de jogo; o online desalinhado (acima); e as regras do time do Sandbox no
  bot criado ou trocado. Tudo corrigido antes do commit; nenhum golden mudou.

### 20.5 Fase 3: o Sandbox no jogo (20/11/2026)

- **A Partida personalizada** (`game/src/custom-match.ts`): o Sandbox é o último da linha Modo; entra a partir dos 2
  times de agora (o Diretor sai) e, ao sair, vira Times com o seu time contra todos os outros bots juntos. Na aba
  Partida, a linha **Objetivo** depois do mapa (Pontos, Eliminação, Nenhum): a eliminação esconde a meta e não tem
  "sem limite" no tempo; o Nenhum esconde os dois. A aba **Times** (no lugar da Bots): "Times" de 2 a 4 (o time novo
  copia o bot e a quantidade do último, cortado no teto do aparelho e do mapa), "Seu time" (com o quadradinho da cor)
  e, por time, o nome, o bot, quantos, a vida (1, 10, 25 … 1000) e as armas ("Todas" ou uma primária).
- **O nome do time** (`game/src/name-entry.ts`, a mesma lógica da Oficina): o confirmar abre o teclado do aparelho
  (o swkbd no Switch, o campo do navegador na web) ou o teclado do jogo (com o controle na web, ou sem teclado do
  sistema); até 15 caracteres (cabem ao lado do quadradinho); vazio volta ao nome da cor; cancelar devolve a receita
  de antes inteira.
- **O Cenário:** no Sandbox o botão é "Salvar Cenário" e o preset se chama "Cenário 3×3×2"; os resumos de 3 e 4 times
  são "3×3×2×2"; o resultado também diz "Salvar Cenário". Os mapas do Sandbox: Construto e Ringue (o `.bfmap` deles
  só ganhou o modo na lista). A Base Aérea fica de fora: 3 dos 4 pontos que a sim dá aos times 2 e 3 caem em cima dos
  muros de 2,5 m (no M10, fase 8, §21.1, ela entrou).
- **O que supunha 2 times:** o sofá (os jogadores 2 a 4 escolhem o time contando a partir do do P1; com 3 ou 4 times o
  card mostra o nome da cor); a sala online (o lobby manda quantos times há, um campo que o cliente antigo ignora, e a
  escolha vai do "Tanto faz" ao Roxo; no empate, o "Tanto faz" cai primeiro no time de casa da receita); o HUD (os 4
  placares); o placar do Tab (o nome de cada time depois do placar, em 2 colunas; a 640×360, uma lista com a faixa da
  cor; os modos de 2 times também ganharam o nome); o resultado ("{time} venceu · 12 × 20", com o placar de quem
  venceu), o feed do Domination e o resultado do Aquário com os nomes; o "Ajustar desafio" mexe em todo time que não é
  o seu; a linha "Hoje" da contagem e o máximo da barra de vida seguem o seu time.
- **Os limites de verdade** (`sim/recipe.ts`, `matchLimits(recipe)`): a mesma conta do `createSim` (a eliminação
  sempre com tempo), que o HUD e a dica da derrota feia leem no lugar da receita crua. Na eliminação, quem cai vê
  "Fora até o fim da partida" e, passada a câmera de morte, assiste um aliado vivo (como no BoboStrike); o sofá que
  entra no meio pega um bot vivo (na eliminação, nunca um morto).
- **Os textos:** os do Sandbox moram na tabela extra, menos os que o JS do menu cita (o Cenário, o teclado do nome, o
  `mode.short.sandbox` do resumo do JOGAR e os nomes de time do card do sofá), que foram para a do menu (o `size-check`
  conferiu). O menu ficou em **332,8 KB**.
- **A revisão (Opus) achou:** as chaves do menu acima (o `mode.short.sandbox` e os nomes de time do sofá apareceriam
  crus na web até o pedaço dos editores chegar); gravar o nome vazio não voltava à cor e cancelar cortava o nome
  importado (de até 24 caracteres); o resultado juntava o nome de quem venceu com o maior placar dos outros (na
  eliminação, nem sempre o dele); o "Tanto faz" do online ignorava o "Seu time"; a linha "Hoje" pegava o time do
  controlador 0 (no sofá, nem sempre o P1); e quem caía na eliminação ficava 10 min na câmera de morte. Corrigido antes
  do commit. Ficam: o placar do Tab numa lista só passa da tela de 640×360 a partir de 15 linhas (o TDM 2×8 já
  passava); os nomes de time vão ao amigo online sem o filtro de nomes (como os nomes dos jogadores hoje).

### 20.6 Fase 3b: o Sandbox pelos prints (20/11/2026)

- **Os prints da rodada 32** (`local/m9/capturar-sandbox-*.ts`) acharam: o menu "Arma da próxima vida" na tela de
  morte da eliminação (não há próxima vida) e oferecendo armas que o time não pode pegar (a sim trocava para a primeira
  permitida no renascer, sem avisar); o resultado com o placar de quem perdeu primeiro; e as setas na linha do nome do
  time (o confirmar abre o teclado; as setas não faziam nada).
- **O radial** (`scene/death.ts`, `primaryChoices(recipe, team)`): as opções são as primárias que a sim deixaria (as
  armas do time no Sandbox cruzadas com o `weapons.allowed`, a mesma conta das regras por entidade); com 0 ou 1
  opção, ou na eliminação do Sandbox, o radial não aparece. Vale também para a lista de armas da partida fora do
  Sandbox (que antes oferecia todas).
- **O resto:** o "{time} venceu · {o dele} × {o seu}"; a linha do nome do time é só para ler (`valueOnly`: sem setas,
  o confirmar abre o teclado); o teste dos mapas do Sandbox ganhou 30 s (a navegação do mapa real, com a suíte toda).
- **Ficam:** quem assiste o aliado na eliminação não vê o nome dele nem a vida dele no quadro de baixo; o placar do Tab
  é translúcido sobre o feed; com 4 times, os bots de mesmo preset têm o mesmo nome.

### 20.7 Fase 1b: os gigantes debaixo do teto (20/11/2026)

- **Os prints da rodada 32** (`local/m9/prints/gigantes-*.png`) mostraram os gigantes atravessando o teto dos
  abrigos de spawn (o tronco e a cabeça dentro da laje, um pedaço da arma flutuando embaixo), o gigante colado no
  jogador cobrindo a tela inteira (na câmera da morte, a perna dele), o clarão do tiro do tamanho de sempre num Mini e o
  traço do ricochete quase invisível (2,5 cm, 40 ms num quique curto).
- **O encolher** (`sim/hitbox.ts`, `CHAOS_SQUEEZE`; `sim/systems/chaos.ts`, `updateChaosScales`): o corpo com
  escala de máscara k > 1 fica com clamp((livre − 0,1) / topo, 1, k), onde livre é a altura dos pés até o primeiro
  bloco sólido, que para bala ou que tapa a vista (um raio na grade para cima, do olho normal, por gigante por tick) e
  topo é 2 m em qualquer postura (a altura desenhada com cabelo e chapéu; a hitbox em pé vai a 1,81 m; agachar nunca
  faz o gigante crescer). O Mini e os corpos normais nunca encolhem. O valor mora em `SimState.chaosScale` (fora do hash e do
  snapshot: sai do estado que já está neles), calculado na criação, no fim de cada `step`, no `readSnapshot` e no
  `remote.commit`, e também logo depois do movimento (a porta e o teletransporte valem no mesmo tick; o amigo online
  calcula com a grade e as posições dele); a compensação de atraso guarda o tamanho de cada tick junto da pose; as hitboxes, o olho da sim, a mira da faca e
  dos bots, a vista deles, a mira assistida e o desenho leem dele (`SimView.chaosScale`, `chaosScaleOf`); o
  `viewAimCeiling` saiu. O `chaosMaskScaleOf` (sem o encolher) decide se o bot prefere caminho de teto alto, para a
  escolha não piscar em cada porta. Dentro de um tick vale o valor do tick anterior (o mesmo que a IA viu); o limite do
  olho debaixo do teto fica como rede de segurança para esse tick.
- **No desenho** (`game/scene/body-scale.ts`, `approachScale`): o corpo anda até o valor da sim (encolhe a 10/s, cresce
  a 8/s), pula direto ao nascer e quando a Roleta muda o tamanho (a pose é refeita uma vez quando o tamanho assenta, não
  a cada quadro); o corpo, os marcadores, o clarão, a quebra da morte e a câmera da morte usam esse
  valor; as hitboxes usam o da sim, na hora.
- **A câmera:** a câmera da morte mira no peito × o tamanho de quem matou e recua na horizontal até o gigante caber
  (`DEATH_CAM.fitM`, até 6 m, parando 0,3 m antes de parede; `deathCamBackoff`); o gigante cujo corpo contém a câmera
  em 1ª pessoa some só naquela vista (o mesmo caminho que esconde o próprio corpo, sem programa novo; na tela dividida,
  só uma vista por vez).
- **O clarão e o traço:** `pushMuzzleFlash` recebe o tamanho (o desenhado de quem atira); `pushTracer` recebe um estilo
  (`render/src/fx/tracer.ts`): o do ricochete tem 5 cm, é mais claro e opaco, tem cauda de 4 m e vive de 0,12 a
  0,35 s; o traço normal não mudou (um teste prende os valores). No Mini, a arma na mão continua do tamanho normal (de
  propósito: um comentário diz).
- **O golden do Chaos:** `ae3a48fd` → `566e5be9` (as mesmas trocas da Roleta, 24 × 22); os outros não mudaram.
- **Ficam:** o encolher olha um raio só, no centro do corpo (meio debaixo da beira do teto, o ombro ainda pode
  atravessar).
- **A revisão (Opus) achou:** a compensação de atraso testava a pose antiga com o tamanho de agora (um tiro do teto
  acertava a cabeça acima da laje); agachado, o gigante debaixo do teto dobrava de tamanho, e no tick de levantar a
  cabeça passava a laje; no tick de cruzar a porta, a hitbox usava o tamanho de fora; o corpo desenhado crescia devagar
  (até 0,67 s de hitbox maior que o desenho); a pose refeita a cada quadro fora da tela; a mira dos bots com o desvio
  do tamanho velho; e o clarão do foguete fora do lugar. Corrigido antes de publicar (três testes repetem os cenários:
  a porta, o levantar e a compensação); nenhum golden mudou.

### 20.8 Fase 5: as Ferramentas do Dono no jogo (20/11/2026)

- **Quando ligam** (`game/src/owner-reserve.ts`): só no Sandbox (`ownerAllowed` e o modo), offline, no sofá (só o
  P1) e no online (só o host). A reserva é 8 (AH7), cortada no teto de bots do aparelho (ou da sala) menos os bots da
  receita; o host calcula e manda no começo da partida (`PROTOCOL_VERSION` 12, com o `net.json`), e os dois lados
  recusam começar se a reserva da sim não bater com a mandada. Os bots da reserva têm o mesmo nome e o mesmo visual
  no host e no amigo. O amigo monta a mesma sim, sem a página (`command()` devolve -1).
- **A página** (`game/src/scene/owner-tools.ts`, no pedaço da cena, pela `PauseState.items` como o Aquário): o botão
  compacto "Ferramentas do Dono" no canto de cima à direita da pausa do P1 (e do Aquário); no D-pad, para cima a
  partir do Continuar (um 7º item na coluna estourava o celular, medido). Sem rolagem (o toque não rola lista): Criar
  bot, Trocar de time e Dar arma são linhas com o valor nas setas (o time, a primária); Congelar/soltar e Tirar da
  partida lado a lado; Modificadores (os 15 que ligam ao vivo, todos menos o Arcade, em 3 colunas: aceso = ligado; a
  página se refaz quando a sim responde, então a recusa e o par que desliga aparecem); Câmera lenta (cada aperto
  passa por 1×, 0,5× e 0,25×; só offline e fora do Aquário, que já tem a velocidade dele).
- **A ferramenta armada:** escolher fecha a pausa com a ferramenta armada; uma faixa embaixo do centro mostra
  ("CRIAR BOT · LARANJA") e a dica do aparelho. Enquanto armada, o tiro e a mira saem do bobo: aplicar = clique
  esquerdo, gatilho direito ou o botão Tiro do toque; cancelar = clique direito, gatilho esquerdo ou o botão Mira (e
  a pausa cancela e reabre direto na página). Ela fica armada entre usos. O alvo é o bot na mira (`crosshairTarget`)
  ou o chão (o raio da câmera); nunca um jogador do sofá, o bot que você pilota no Aquário ou o que a câmera segue.
  Com o P1 morto, nada se aplica ("Só com o seu bobo em jogo"). A resposta da sim vira um aviso curto ("Bot criado:
  Sergeant Noodle", "Jorge congelado", ou a recusa: "Mire no chão", "Acabaram os bots da reserva").
- **A entrada:** o mapeador ganhou `release(action)`: armar, cancelar e pausar com a ferramenta soltam a mira
  alternada; depois de cancelar, a mira fica travada até soltar o botão, e a mira assistida não puxa; na web, o clique
  sem o mouse preso não aplica (é o clique de pegar o mouse de volta). No online, com a pausa do P1 aberta, o quadro
  dele vai sem botões e sem movimento (antes, os cliques da pausa atiravam no host, e o confirmar pulava).
- **Os dormentes** somem do placar, da lista do Aquário, do resultado e dos prêmios, e do "entrar no meio" do sofá (que
  também pula os congelados; assumir um bot congelado no Aquário o solta). O feed, o minimapa, os marcadores e os
  nomes já pulavam os mortos.
- **A câmera lenta** multiplica o dt antes do teto do passo fixo (o mesmo caminho da velocidade do Aquário), volta a
  1× em cada partida e fica fora da sonda de qualidade. O `LocalDriver` grava os comandos (até 4.096; cheio, o aviso
  diz "Esta partida chegou ao limite de comandos do dono").
- **A revisão (Opus) achou:** o bot congelado assumido por alguém ficava preso; com "Mirar: alternar", o cancelar
  falhava e o bobo ficava mirando; o aperto de cancelar vazava como mira; no online, os cliques da pausa do host
  chegavam à sim; a faixa da ferramenta cobria a do Aquário; o log cheio dava um aviso errado; a ferramenta valia pela
  câmera da morte; o clique de pegar o mouse aplicava; uma string por quadro; e a sonda de qualidade na câmera lenta.
  Corrigido antes do commit.
- **Fica para depois:** as ferramentas no amigo online (pedir ao host), o "criar bot" escolhendo o bot da Oficina (a
  reserva é de Normal Bob, com nomes do gerador) e a câmera lenta no online (a sim do host não para).

### 20.9 Fase 5b: as Ferramentas do Dono pelos prints (20/11/2026)

- **Os prints da rodada 33** (`local/m9/capturar-dono*.ts`) acharam: o botão Voltar das páginas do dono em cima do
  contador de abates; o bot criado nascendo longe da mira (4 a 5 m ao lado, no Aquário) ou fora da vista (mirando o
  alto de um muro); o congelado sem sinal nenhum depois do aviso; e todos os bots da reserva chamados "Normal Bob".
- **O lugar do bot** (`game/scene/owner-tools.ts`, `ownerSpawnSpot`): antes de mandar o `spawnBot`, o jogo escolhe o nó
  livre de navegação mais perto do ponto mirado (até 4 m) que a câmera vê (um raio da câmera até o nó, no peito ou no
  olho); na parede, recua 0,6 m pelo raio e desce ao chão; sem nada visível, recua para a câmera de 1 em 1 m (até 4
  vezes, pulando o recuo que anda menos de 0,5 m no chão), e se nada servir recusa ("Sem lugar livre perto da mira")
  sem mandar o comando. Tudo numa passada só pelos nós (os 12 mais perto de cada recuo, até 16 com o teste de vista);
  a câmera dentro de um bloco (a livre do Aquário) começa os raios no primeiro ponto livre (até 3 m). O filtro de nó
  livre é o mesmo da sim (`ownerSpotNode`, `ownerSpotNodes`, `ownerSpotTaken`, `navMainComponent`), e o jogo manda o
  centro do nó, então a sim escolhe o mesmo; o nó mandado e ainda sem resposta conta como ocupado (dois cliques no
  mesmo tick, fácil na câmera lenta). Medido nos mapas de verdade (4.000 miras cada): no Construto, os bots fora da
  vista foram de 588 a 0; no Ringue, de 60 a 0.
- **O congelado:** uma plaquinha azul-gelo "CONGELADO" em cima da cabeça, no HUD de cada vista (como os balões dos
  emotes; até 12 por vista, os mais perto), na posição desenhada do corpo; some com a pausa, a mais de 40 m, no bot
  invisível e no bot de cujos olhos a câmera vê. Vale para o amigo online (o congelado vem no snapshot).
- **Os nomes da reserva:** o gerador de nomes da Oficina (`game/src/bot-names.ts`) dá a cada bot da reserva um nome
  bobo, pela semente da partida e a ordem da reserva, sem repetir os nomes de antes (bots da receita e humanos) — o
  mesmo no host e no amigo, e o visual junto.
- **O HUD:** a vista do P1 esconde o HUD com a página das ferramentas ou dos modificadores aberta (volta na pausa
  simples e com a ferramenta armada).
- **A revisão (Opus) achou:** a câmera dentro de um bloco sempre recusava; o custo de um clique recusado (5 passadas
  pelos nós e 240 raios, um tranco no Switch); dois cliques no mesmo tick caindo no mesmo nó; a plaquinha por cima do
  HUD de cada vista e um passo à frente do corpo; e o nome da reserva igual ao de um humano. Corrigido antes do
  commit; nenhum golden mudou.

### 20.10 Fechamento do M9 (20/11/2026)

- **O que entrou:** a dieta do menu da web (349,6 → 332,9 KB, com o `size-check` reprovando texto que o menu
  desenharia cru), os modificadores Mini, Bots gigantes (o gigante encolhe debaixo do teto) e Ricochete, o Bobo
  Sandbox completo (até 4 times com nome, vida e armas; Pontos, Eliminação ou Nenhum; o Cenário; jogar ou assistir) e
  as Ferramentas do Dono (criar bot onde mira, congelar, trocar o time, dar arma, tirar da partida, os modificadores ao
  vivo e a câmera lenta offline; no online, só o host). Com isso, o "M6+" do roadmap está todo feito.
- **Como andou (#82):** as frentes independentes rodaram ao mesmo tempo, cada uma num agente com a própria cópia do
  repositório (worktree com `node_modules` próprio: sem ele, os `@boboforces/*` resolvem para o `main`); cada fase
  entrou no `main` por squash, com o portão inteiro, uma revisão do Opus e os achados corrigidos antes de publicar.
  Lição: o ramo de um agente que juntou o ramo de outro antes do squash dá conflito em massa; aplicar só a diferença da
  fase (`git diff --binary --full-index base fase | git apply -3 --index`) resolve.
- **As versões:** `PROTOCOL_VERSION` 12 (o evento `ricochet` no 11; a reserva do dono no começo da partida no 12) e o
  `net.json` junto; snapshot da sim 20 (os campos do dono, só com as ferramentas); os campos opcionais `hp`/`weapons`
  do time e o bloco `sandbox` sem mudar a versão da receita.
- **Os goldens:** dos 16 de antes do M9, 15 não mudaram; o do Bobo Chaos foi para `566e5be9` (a Roleta sorteia os 3
  modificadores novos); o do Sandbox é `35764306`.
- **O custo:** `PERF.md` §1q (sim + IA por tick com o Mini, os Gigantes, o Ricochete, o Sandbox de 4 times e a reserva
  do dono: no ruído da referência).
- **As revisões:** uma do Opus por fase (as listas nas §20.1 a §20.9), mais as duas rodadas de prints, que acharam o
  gigante atravessando o teto, a câmera engolida, o menu de arma na eliminação e as armas fora do time.
- **Fica para depois:** a Base Aérea no Sandbox (os pontos dos times 2 e 3 em cima dos muros), as cores de time
  escolhidas, o nome e a vida do aliado assistido na eliminação, o placar do Tab opaco, as ferramentas no amigo online,
  o "criar bot" com os bots da Oficina, o som do ricochete e o encolher pelo ombro (um raio só, no centro).

## 21. M10: mapas e armas novos

Plano em `docs/PLANO_M10.md` (#83; pergunta AK1). As fases andam em ondas paralelas, como no M9 (§20); a ordem dos
commits é a de chegada.

### 21.1 Fase 8: as pendências do M9 (20/11/2026)

- **A Base Aérea no Sandbox** (`sim/systems/sandbox.ts`, `SANDBOX_SPAWN`): cada ponto da casa dos times 2 e 3 prefere um
  nó "no chão" (piso a menos de 1 m do pé mais baixo dos spawns de time do mapa, até 8 m do ponto); sem nenhum, o mais
  perto, como antes. Na Base Aérea, os 8 pontos foram de cima dos muros (y 3,5) para o chão (y 1,0), a 36–37 m das
  bases; no Construto e no Ringue, os pontos são os mesmos de antes (o golden do Sandbox não mudou). A Base Aérea entrou
  no `MAP_MODES` do Sandbox e no `meta.modes` do mapa (só o `airbase.bfmap` foi refeito).
- **A cor do time** (AK6): `TEAM_PALETTE` (`ui/src/tokens.ts`) com 8 cores (Laranja, Azul, Verde e Roxo, as de sempre, e
  Vermelho #E8283C, Amarelo #FFD60A, Rosa #F03CBE e Ciano #2EE6F0), escolhidas pela distância de cor (ΔE CIELAB) às de
  sempre, entre si e ao cenário, simulando os três daltonismos (o par novo mais difícil é Rosa × Ciano na deuteranopia;
  o Azul × Roxo de sempre é pior); o ícone do time segue pela posição. Na receita, `TeamRecipe.color` (0 a 7, opcional,
  só no Sandbox, sem versão nova): o validador limita e, se dois times ficam com a mesma cor (contando a da posição de
  quem não escolheu), o de depois pega a primeira livre (`recipe.duplicateTeamColor`). Na Partida personalizada, a linha
  "{time}: cor" depois do nome (as setas pulam as cores dos outros; a cor da posição apaga o campo). Tudo lê a tabela da
  partida (`teamColorTable`, `game/src/team-colors.ts`): as skins, o placar de cima e o do Tab, o feed, os marcadores, a
  tinta, o card do sofá e os chips da sala online (o estado do lobby ganhou `teamColors`, opcional; o cliente antigo
  ignora). Sem nome digitado, o time leva o nome da cor. O Domination e o Jugg (nunca Sandbox) seguem pela posição.
- **O som do ricochete** (`audio/src/synth-game.ts`, `synthRicochet`): um assobio descendo, sintetizado (sem MP3; os sons
  essenciais seguem em 130,4 KB), no ponto do quique, com o tom variando ±12% e 0,06 s de intervalo (os chumbos da
  escopeta quicando juntos viram um som só).
- **A revisão (Opus) achou:** o validador acertava a cor também fora do Sandbox (agora só nele); a cor escolhida perdia
  para a cor da posição de outro time sem escolha (agora as escolhidas vêm primeiro); o seu ricochete podia ser
  engolido pelo cooldown de um bot longe (agora só os chumbos do mesmo tiro viram um som só, e o seu não espera); e o
  lobby aceitava mais cores que times. Corrigido antes do commit. Fica: a plaquinha do congelado (#A8E6FF) perto do
  Ciano, e o Amarelo e o Ciano perto das cores do P1 e do P2 (diferem pela forma dos marcadores).

### 21.2 Fase 0: o kit dos mapas novos (20/11/2026)

- **Os blocos** (`assets-src/blocks/blocks.ts`, `assets-src/textures/blocos16/*.ts`): 38 ids novos e 48 camadas novas
  no fim do `blocos16` (de 70 para 118 de 256; as 70 de antes, com os mips, ficaram iguais byte a byte, e um teste
  prende a ordem publicada). Porto: contêineres em 4 cores (corpo e porta), asfalto (3 variantes) e a faixa pintada, a
  treliça do guindaste (sólida, mas bala e vista passam, como a laje de grade), o cabo (painel fino, sem colisão) e o
  bloco de aviso; Canteiro: o tubo do andaime, a viga e o pilar de aço, o vergalhão (cruz, sem colisão), a brita (3
  variantes), a barreira e os sacos de cimento; Galpão: a grama sintética (3 variantes), a faixa e a rede (segura o
  movimento, deixa passar bala e vista, como a cerca de arame); Lua: o regolito (3 variantes, uma com cratera), o painel
  e o piso da estação, o neon (emissivo) e a porta da eclusa (as janelas são o vidro de sempre); Fazenda: a madeira do
  celeiro, a porta do celeiro (o X branco, lido certo dos dois lados), o acabamento, o lambri, o feno, a terra arada, o
  milho (cruz; segura a vista, bala passa; empilha sem emenda) e a cerca de ripas. Tudo na paleta mestra de 64 cores
  (que já estava cheia), sem texto e sem contorno preto.
- **As peças** (`assets-src/models/map-kit.ts`): o cabeço, o silo, o trator (6 caixas de colisão em degraus), o rolo de
  feno e os infláveis (o cilindro, o cubo, a cunha — `model:inflatable-wedge`, nunca o nome de uma marca — e a parede),
  em 2 camadas novas do `modelos64` (de 31 para 33). O teto do gerador de modelos subiu de 32 para 40 camadas (decisão
  menor revisável: as armas novas também usam; o teto real do array é 55).
- **Os ajudantes de montagem** (`assets-src/maps/kit.ts`, não é mapa): `container()` (põe o contêiner com as portas
  viradas certo e devolve a altura para empilhar), `towerCrane()` (o guindaste de treliça com lança, contrapeso, cabine
  e a carga pendurada; recusa parâmetro fora da lança), `barnDoor()` (o padrão das portas, em metros inteiros) e
  `harborWater()` (o mar do porto: o fundo a mais de 3 m abaixo do cais e a 1,5 m abaixo da água, para a navegação não
  descer no mar, e a altura do plano de morte entre os dois).
- **O contraste com as cores de time** (a pergunta AK6 pede que elas não se confundam com o cenário): os vermelhos
  (o contêiner vermelho, o celeiro, as vigas, o trator e o inflável) foram para o óxido escuro, os amarelos (o
  guindaste, a faixa e a cunha) para o ocre fosco, o painel da estação para o cinza médio e o neon para um branco
  quente, longe do Ciano (`local/m10/kit/contraste.png`: as 8 cores de time na frente de cada parede, em cor e em
  cinza). Ficam perto em cinza o celeiro e a viga do Vermelho (separados pela saturação) e a parede da estação de
  quase todas (8 cores de 0,32 a 0,82 de luma não deixam nenhum cinza a 0,25 de todas).
- **O custo:** a primeira partida foi de 919,2 para 941,1 KB (de 1 MB); as texturas de 64,4 para 80,1 KB (de 150).
- **A revisão (Opus) achou:** as cores do kit perto das cores de time novas (acima); o milho que escondia o jogador de
  quem joga mas não dos bots (agora segura a vista); as caixas de colisão da cunha e do trator maiores que a forma; os
  ajudantes sem checagem; o milho empilhado partido; o andaime com o friso fora do trilho; o nome de marca; e o mar do
  porto que deixaria os bots descerem nele. Corrigido antes do commit.

### 21.3 Fase 2: o Canteiro de Obras (20/11/2026)

- **O mapa** (`assets-src/maps/construction.ts`, `construction`, "Canteiro"): área de 72 × 80 m numa grade de
  80 × 24 × 88 m, espelhado norte-sul (o time B no norte, o A no sul), de dia. Térreo a 1 m, 1º andar a 4 m e 2º a 7 m
  (só o terço leste do prédio); o poço do elevador sobe a 11 m e o guindaste a 19 m. Três rotas: o pátio de materiais
  (oeste, com o escritório de contêiner de 2 andares), o prédio (o térreo em zigue-zague em volta do poço) e o pátio do
  guindaste (leste, com o depósito de contêiner e o guindaste; a carga fica pendurada sobre o prédio). Os andaimes
  levam ao 1º (oeste) e ao 2º (leste) andar com passarela coberta embaixo; 6 subidas para o 1º e 3 para o 2º, para
  nenhum alto se segurar sozinho. Modos: TDM, FFA e Sandbox (jogadores 2/12/16; 12 bots no Switch 3–4P).
- **As medidas do `mapc`:** a maior linha de visão 47,93 m (declarada 50); 6 + 6 spawns no TDM e 16 no FFA, nenhum
  visto de um inimigo; a travessia de spawn a spawn de 12,2 a 13,3 s; a cobertura a no máximo 5 m; 0 avisos;
  `construction.bfmap` com 9,2 KB. Um teste do `mapc` (`tools/mapc/src/construction.test.ts`) prende tudo isso, mais
  o "poleiro": nenhum topo sem navegação a até 3,7 m de um piso alcançável no máximo 0,5 m abaixo (o pulo correndo) nem
  a até 1,2 m de um piso no máximo 1,5 m abaixo (o mantle). A cena de bench `scene=construction`.
- **Os bots:** nas partidas da sim (TDM, FFA e Sandbox), ninguém travou e 3 a 10 bots chegam ao 1º andar; o 2º quase
  não é escolhido como destino pela IA (o passeio sorteia um nó qualquer com 15 s de prazo; a fase 1c mexe nisso). As
  escadas são em L e em U com lances de 1,5 m: a suavização da rota juntava um lance reto de 3 m num segmento só, e o
  seguidor de caminho largava a rota (o defeito é da IA e vale para todo mapa; a fase 1c corrige), e um palete de 1 m
  no deque do andaime quebra uma linha reta de subida até lá.
- **A revisão (Opus) achou:** um poleiro só de humano (do andaime leste para o telhado do depósito, com visada de
  52,2 m) e mais um do mesmo tipo; os dois avisos de "visto sem ver" nas escadas de dentro; a falta de um teste do
  `mapc` e da cena de bench; e a travessia mínima abaixo de 12 s. Corrigido antes do commit.

### 21.4 Fases 6 e 7: as armas novas (20/11/2026)

- **As cinco** (`sim/config/weapons.ts`; TTK sem errar, corpo/cabeça; medida pelo robô, Tryhard contra Tryhard):

  | Arma (id, código) | Dano | Cabeça | Cadência | Pente + reserva | Alcance | TTK | Medido |
  |---|---|---|---|---|---|---|---|
  | DMR "Pinpoint" (`rifle.dmr`, 27) | 46 | 2,0x | 300/min, semi | 10 + 30 | cheio até 50 m, 34 a 90 m; luneta 2,5x | 0,40 / 0,20 s | 0,33 s a 30 m |
  | Revólver "Hand Cannon" (`pistol.revolver`, 28, secundária) | 50 | 1,5x | 120/min | 6 + 18 | cheio até 22 m | 0,50 s | 0,54 s a 12 m |
  | Escopeta automática "Leafblower" (`shotgun.auto`, 29) | 8 × 9 | 1,25x | 180/min, auto | 8 + 24 | cheio até 6 m, zero a 16 m | 0,33 s | 0,44 s a 6 m |
  | Besta "Twang" (`sniper.crossbow`, 30) | 90, sem queda | 2,0x (a cabeça mata) | 1 virote por recarga | 1 + 12 | virote a 70 m/s, gravidade 5 m/s² | 1,50 s / 1 virote | 0,70 s a 25 m |
  | Lança-granadas "Bloop" (`rocket.grenade-launcher`, 31) | 85 direto; explosão 85 → 0 em 3,5 m | — | 90/min | 6 + 12 | 30 m/s em arco, 60 m | 0,67 s | 0,88 s a 16 m |

  A besta é um tipo de disparo novo (`WEAPON_FIRE.bolt`): no corpo, dano por parte como a bala; no bloco, o evento
  `stick` (o virote fica 5 s cravado, só no desenho, até 24 de uma vez; some na rodada nova, na troca de fase e na porta
  do Zombies que abre). Mira solta sem a mira (3,5°), custa $3.500 e os bots só atiram com a mira cheia; o "Sniper mata
  no corpo" não vale para ela (a categoria é outra). O lança-granadas explode no contato com o corpo ou o bloco, sem
  quicar (quicar pedia estado novo no hash), com 50% de dano em quem atira.
- **Os ids e os códigos:** ids com ponto, cujo prefixo é a categoria (o DMR é um fuzil para quem não o conhece); os
  códigos 27 a 31 depois das armas de modo e das raridades do Royale (um assert na carga impede que um dia se
  encontrem); a lista `ARSENAL` com as 14; os bits 9 a 13 da máscara (16 bits). Os validadores de lista de armas, de
  escada do Gun Game e das regras do bot passaram a aceitar o "cai na categoria" (`resolveWeaponId`): uma arma
  desconhecida vira a categoria dela com aviso, e uma lista que ficaria vazia vira a pistola, não "todas". Os builds já
  publicados descartam o id desconhecido (eles não têm isso).
- **O revólver é secundária** (AK5): a secundária é o revólver quando a lista de armas o nomeia, senão a pistola (o
  Laboratório, as regras da partida e do time, e o dono); sem restrição, nada muda. As armas da parede e da loja vão
  para o espaço delas (o revólver troca a pistola).
- **Onde aparecem:** no radial da morte (10 primárias: o anel largo a partir de 667 × 375, duas linhas a 640 × 360, uma
  linha no 3–4P; `MAX_PRIMARY_OPTIONS` 16), nas Ferramentas do Dono, nas regras de arma da partida e do time, no
  Laboratório, no card do bot, na loja do BoboStrike (13 itens; DMR $3.300, escopeta automática $2.000, besta $3.500,
  lança-granadas $3.800, revólver $700; em vista pequena, a loja cai para linhas ou uma linha só, nunca esconde item),
  nas escadas do Gun Game feitas à mão, nas armas da parede que um mapa puser e no Paintball (as versões de tinta).
  **De fora, de propósito (os goldens não mudam):** o sorteio da primária dos bots, a escada padrão do Gun Game, o loot
  do Royale, a troca do Chaos, a Caixa Misteriosa, o Surpreenda-me e as compras dos bots do BoboStrike: num jogo
  normal, os bots só carregam as novas quando uma regra dá.
- **A IA:** alcance e mira de cada uma, o arco e a antecipação da besta e do lança-granadas (os bots não atiram a
  granada à queima-roupa). **Os sons** são sintetizados (os sons essenciais seguem em 130,4 KB).
- **Os modelos** (`assets-src/models/weapons.ts`): um por arma (o id do modelo é o id da arma), o virote e a granada
  numa camada só; 6 camadas no fim do `modelos64` (39 de 55: o teto do gerador subiu de 40 para 55, o real do array).
  O DMR é arma de luneta (`hasScope`: com a mira cheia, a arma some e a moldura da luneta aparece, como na sniper); a
  besta e a SMG miram meio texel acima da mira (antes, o bloco da mira tapava o centro da tela).
- **O online:** `PROTOCOL_VERSION` 13 (a ação `stick` do evento de projétil), com o `net.json`.
- **O custo:** a primeira partida em 954,7 KB de 1 MB (o kit e os modelos); gerar os mips no carregamento liberaria uns
  34 KB, mas mexe no carregador, no Switch e no size-check (fica para quando precisar).
- **As revisões (Opus) acharam:** na sim, os builds antigos que viram "todas as armas" com uma lista só de armas novas,
  a loja do BoboStrike que escondia as novas no 3–4P, a besta forte demais pelo preço, o assert dos códigos, o cache do
  anel sem a fonte e o virote cravado que ficava depois da rodada; nos modelos, a mira da besta tapando o centro, a mira
  do DMR por cima da luneta, o virote atravessando painel fino, a mira solta da besta e o teto de camadas. Corrigido
  antes do commit.

### 21.5 Fase 1: o Porto de Contêineres (25/11/2026)

- **O mapa** (`assets-src/maps/port.ts`, `port`, "Porto"): área de 88 × 71,5 m numa grade de 96 × 28 × 96 m,
  espelhado em x = 48 (o time A a oeste, o B a leste), de dia. O cais a 4,5 m, o topo dos contêineres a 7 m (a
  plataforma B e a "trilha de cima") e o mezanino do armazém a 7,25 m. Três rotas: o cais (norte: a beira d'água com o
  navio; o ponto A num canal entre as pilhas), o pátio de contêineres (o meio: corredores entre pilhas de 2, a trilha de
  cima com pontes de grade, um túnel numa pilha e a praça com o guindaste e a plataforma B) e a rua com o armazém (sul:
  o ponto C dentro, mezanino e claraboias). Modos: TDM, FFA, Domination (A, B, C) e Sandbox (jogadores 2/12/16; 12
  bots no Switch 3–4P). A cena de bench `scene=port`.
- **As medidas:** a maior linha de visão 49,65 m (declarada 50); 8 + 8 spawns de time e 20 no FFA, nenhum visto de um
  inimigo; a travessia de 12,0 a 12,7 s; a cobertura mais longe a 5,7 m; `port.bfmap` com 7,7 KB; 8.851 nós de
  navegação (o Construto tem 7.161).
- **O mar** (`harborWater` do kit): o fundo a 4 m abaixo do cais (mais que a queda de 3 m da navegação) e o plano de
  morte entre a água e o fundo; a área de jogo para na face de dentro do muro do cais (z 14,5), que tem 0,5 m (a altura
  do degrau automático: antes, dava para cair no mar sem pular).
- **Os testes:** as partidas da sim em cada modo (TDM 6×6 terminando aos 141 s com 73 abates; FFA, Domination e
  Sandbox de 3 min), o seguidor de caminho dos bots subindo a trilha e a plataforma B, os pontos do Domination trocando
  de mão numa varredura de 4 sementes, e no `mapc` (`tools/mapc/src/port.test.ts`) o "poleiro": o que um humano alcança
  com o mantle (1,5 m) ou o pulo correndo (vão até 3,7 m, subida até 0,5 m) e a maior visada de lá.
- **Achado para a IA:** no Domination, o time 0 vence a maioria das sementes, e a vantagem segue o time 0 mesmo com os
  spawns trocados de lado (o mapa é espelhado célula a célula): é um viés da sim ou da IA, não do mapa (pendência).
- **A revisão (Opus) achou:** um poleiro só de humano (da trilha para o contêiner do caminhão, com visada de 57–60 m) e
  outro na caixa de 2 m; o muro do cais que deixava cair no mar (e a casa do time 3 do Sandbox em cima dele); a escada
  do mezanino que os bots não sobem (o defeito do seguidor de caminho; os testes desse trecho estão marcados para
  voltar com a fase 1c); o Domination com um time zerado em duas sementes; e a altura das grades. Corrigido antes do
  commit (os caminhões e a fileira da rua com 2 de altura, a caixa a 5 m da trilha).

### 21.6 Fase 4: a Estação Lunar (26/11/2026)

- **O mapa** (`assets-src/maps/moonbase.ts`, `moonbase`, "Estação Lunar"): área de 72 × 72 m numa grade de
  80 × 24 × 80 m, espelhado norte-sul, à noite (o céu escuro com estrelas faz o espaço). Três rotas: o regolito a oeste
  (a cratera de 1,5 m, rochas e o módulo de pouso), a estação no meio (24 × 28 m e 8 m de pé-direito, com eclusas,
  vestíbulos de portas desencontradas, o átrio com o reator, sacadas e passarelas a 4 m com 4 rampas, neon e janelas) e
  a antena a leste (o deque a 3 m com a sala do rádio embaixo, os painéis solares, o radiador, os tanques e a carga). A
  maior linha de visão 47,9 m (declarada 50; dos poleiros que só o pulo lunar alcança, no máximo 41 m); 8 spawns por
  time nos hangares (as saídas só pelos lados, com anteparo) e 17 no FFA; a travessia de 12,7 s; 7,6 KB. Modos: TDM, FFA
  e Sandbox, e o card do Bobo Chaos agora joga aqui (o GDD lista a Estação como o mapa do Chaos; decisão menor). A cena
  de bench `scene=moonbase`.
- **A gravidade do mapa** (AK3): o campo opcional `gravity` no META do mapa (`MapMeta`/`SimMap`, de 0,25 a 2; aqui
  0,35), lido pela sim com as contas do modificador Lua (o pulo sobe 2,9 m, sem dano de queda); sem o campo, nada muda
  (os outros mapas e os goldens). O amigo online monta a sim pelo mesmo mapa, então a predição usa a mesma gravidade
  (o Chaos online na Lua: 0,7% de predições erradas, no padrão). Com as regras: a Lua é absoluta (sem efeito num mapa
  lunar, e a Roleta não a sorteia aqui); a pesada multiplica (0,35 × 1,8 = 0,63); a gravidade total nunca fica abaixo
  de 0,25 (`mapGravityFloor`); o Arcade desliga em mapa de gravidade baixa (o perfil e o bit do modificador,
  `resolveMapMovementProfile`), e o Surpreenda-me não sorteia o Arcade nem a Lua aqui; a Pressa fica (a geometria
  segura os telhados com ela). A HUD mostra "LUA" fixo, e a Partida personalizada mostra a gravidade que vale ("×1
  (×0,35)"). Zumbis e granadas ficam com a gravidade de sempre (este mapa não tem Zombies).
- **A revisão (Opus) achou:** o holofote em cima da mureta como escada para o telhado do hangar (visada de 76 m); o topo
  dos tanques olhando para dentro do spawn inimigo; o Arcade, a Pressa e a regra de gravidade abrindo o mapa inteiro
  junto com a gravidade lunar; a travessia de 10,5 s; e os contratos sem registro. Corrigido antes do commit (os
  holofotes no chão, os tanques a 6,5 m, a pilha de carga a 2,5 m, o hangar fechado na frente). Fica: a regra de
  gravidade da Partida personalizada em 0,25 ainda alcança telhados (escolha de quem monta a partida); as rampas da
  estação esperam a correção do seguidor de caminho (fase 1c) para os bots subirem.

### 21.7 Fase 3: o Galpão de Paintball (26/11/2026)

- **O mapa** (`assets-src/maps/paint-hall.ts`, `paint-hall`, "Galpão"): um galpão coberto de 64 × 84 m (grade de
  72 × 16 × 108 m), espelhado no meio, de dia, para o Bobo Paintball (o card de Mais modos agora começa nele, e o
  Surpreenda-me segue o card), o TDM e o Sandbox. 8 spawns por time em 3 caixas atrás de cada parede de largada, cada
  uma com o seu portão e um anteparo em L. Três rotas: as passarelas de grade a 3,75 m a oeste (cobertas por uma
  grade, sem altura para ficar em cima do parapeito) até a casa do compressor no meio; a torre do juiz, a parede de
  madeira, os paletes e os contêineres no centro; o pátio de contêineres a leste. A ponte rolante passa a 2,5 m do chão.
  Os infláveis são de 2 modelos só (o cilindro e o cubo), arrumados em 8 grupos de 32 m (o teto de grupos do Switch
  3–4P; um teste prende). O teto tem frestas com vidro em pé: a luz passa, ninguém passa, e a navegação do teto fica em
  pedaços (um teto inteiro virava a maior área, que a sim usa para as casas do Sandbox e o Destravar).
- **As medidas:** a maior linha de visão do chão 49,98 m; nenhum poleiro alcançável (pelo pulo de até 1,5 m) passa de
  50 m; a travessia de 13,5 a 15,2 s; nada de fora de uma caixa vê os spawns dela (as paredes da largada, das caixas e
  do portão do meio vão do chão ao teto; um teste prende); `.bfmap` com cerca de 5,5 KB.
- **Os bots:** Paintball 32 × 34 (66 abates), TDM 17 × 22, Sandbox de 4 times, ninguém preso. As passarelas esperam a
  correção do seguidor de caminho (fase 1c); o piso de grade delas deixa a tinta passar de propósito.
- **A revisão (Opus) achou:** atirar para dentro das caixas de spawn de poleiros do lado de fora (com o renascer de 1 s,
  um laço de matar no spawn) e ver dentro das caixas laterais pelos portões; poleiros só de humano com visada de até
  74 m; os infláveis em 32 grupos (o Switch 3–4P desenha 8 e escondia cobertura que ainda segura a tinta); o teto
  alcançável com a gravidade baixa e o Arcade; e as passarelas que os bots não sobem. Corrigido antes do commit. Fica: a
  câmera de cima do Aquário (24 m) mostra o teto.

### 21.8 Fase 5: a Fazenda à noite (26/11/2026)

- **O mapa** (`assets-src/maps/farm.ts`, `farm`, "Fazenda"): o 2º mapa do Bobo Zombies (e do Fortress), à noite, com área
  de 100 × 100 m numa grade de 120 × 20 × 120 m. A casa (onde se nasce: sala, cozinha, 3 janelas), o terreiro (o poço,
  o galinheiro), o galpão de máquinas (o trator atrás de uma tela até o teto), o celeiro (o jirau a 3 m, as baias e o
  paiol até o teto) e o pátio dos silos (uma ilha de blocos para rodar os zumbis em volta); por fora, os campos com
  sebes de 2,5 m, o milharal, o moinho, o pomar e a estrada. 18 janelas de 6 tábuas, 6 portas pagas (750 a 1.250, em
  dois laços), 6 armas na parede, 3 lugares da Caixa Misteriosa e 3 vantagens; o gerador do Fortress na sala. A maior
  linha de visão 49,73 m (as sebes e o feno na frente das janelas seguram); 8,7 KB. Sem Sandbox: as janelas e as portas
  pagas valem em todo modo num mapa que as tem, e os times ficariam presos na casa. A cena de bench `scene=farm`.
- **O ritmo:** 10 pontos de zumbi, todos nos campos do sul e do leste (perto da casa); a rota até a casa com as portas
  fechadas tem 30,9 m em média (a Base Abandonada tem uns 33; um teste reprova acima de 40). Com 4 bots de apoio, as
  ondas 1 a 4 levam de 20 a 37 s (a Base: 21 a 38 s); o robô das ondas chega em média à onda 4,8 no clássico e 4,3 no
  Fortress, e todo Fortress vai até o fim.
- **Nada de lugar seguro:** o jogador sobe beiradas de até 1,55 m, mas o zumbi planeja subidas de até 1 m e bate até 1 m
  de altura; o mapa não deixa nenhum degrau perto de pilha de 2 m, as pilhas de 2 m ficam a 3 m das cercas de 3 m, e
  as peças de 1 m ficam na grade de 1 m da navegação, para o zumbi subir. Um teste anda, sobe e pula por tudo o que se
  alcança (2.444 nós) e não acha nenhum poleiro; quem fica parado no jirau, num fardo de 1 m, no poço ou no banco da
  cozinha apanha em 20 a 46 s.
- **A revisão (Opus) achou:** jogadores parados em pilhas de feno e caixas onde os zumbis nunca chegam, nas quatro áreas
  de fora (a horda nunca os pegava, e o Destravar dos zumbis disparava 30 vezes por minuto); a escada do jirau que os
  bots de apoio não sobem (o defeito do seguidor de caminho; o teste espera a fase 1c); os zumbis nascendo longe demais
  (ondas de 40 a 76 s); a falta da cena de bench; e o Fortress que nenhum card oferece na Fazenda (fica para o Erick).
  Corrigido antes do commit. Fica: 7.103 nós de navegação fora da área ou em telhados e sebes (memória, não tempo de
  campo de fluxo).

### 21.9 Fase 1c: os bots sobem escada reta e o mapc vê os pulos (26/11/2026)

- **A escada** (`ai/src/paths.ts`): a suavização da rota junta um lance reto num segmento só, e o seguidor de caminho
  achava que o bot tinha caído (a regra `y < py - 2,5`) assim que ele chegava ao pé da escada, pedia a mesma rota e
  ficava em laço. Agora a queda se mede contra a ponta de BAIXO do segmento de agora (`AI_PATH.fellM`, 2,5 m). No
  Construto, o topo da torre (lance de 5 m) e o 1º andar dos Prédios de Teste 1 e 3 viraram alcançáveis em 8 a 20 s
  (antes, 55 a 80 rotas largadas e nunca chegavam); os mezaninos do Porto e o andar de cima da Estação Lunar também (os
  testes que esperavam esta fase voltaram; o deque da antena da Lua segue em espera numa semente). Testes:
  `ai/src/stairs.test.ts` (lances sintéticos de 3, 4 e 5 m) e `game/scene/climb.test.ts` (o Construto de verdade).
- **Os andares de cima** (`ai/src/soldier.ts`, `ai/src/levels.ts`): o passeio sorteia, com chance de 0,3, um andar acima
  do bot e um nó nele, só entre os lugares de onde dá para ir e voltar (calculado uma vez por mapa); o prazo do passeio
  cresce com o tamanho da rota (rota ÷ 3 m/s, até 45 s); e o destino do passeio só conta no mesmo andar. No Canteiro, o
  2º andar passou de nunca visitado para visitado em 4 de 5 sementes; no Construto, as amostras no 1º andar foram de 73
  para 199.
- **Os goldens** mudaram (os bots sobem): TDM `293f84c7`, Zombies no Construto `07976714`, Domination `b68b0dee`, Gun
  Game `5f4a962e`, Infection `274706cf`, Juggernaut `d8fc313c`, Chaos `bcdb24cc`, Paintball `eb58a2e1`, Horda `72bfc919`,
  Jugg Fixo `727af431`, Base Bobo `3a5f0053`, Royale `5d105b0b` e Arcade `030ef885`; o Posto, o Fortress, o BoboStrike e
  o Sandbox não mudaram. Cada um tem a nota "M10 fase 1c: os bots sobem escada reta".
- **Os pulos no mapc** (`tools/mapc/src/jump-reach.ts`): os topos aonde só o pulo correndo leva (pelo perfil de
  movimento de verdade: a corrida de 6,8 m/s, o pulo, a gravidade do mapa, o coyote de 0,1 s e o mantle de 0,5 m no ar;
  conferido contra a sim: 6 m de vão no plano, 5,5 m subindo 0,5 m, 12 m na Lua) entram como aviso, com as coordenadas,
  e na medida da maior linha de visão; passar da declarada é erro, a não ser que o mapa marque
  `analysis.jumpSightTodo` (vira aviso). Cinco mapas passam hoje e ficam marcados (decisão do Erick, pergunta AK7): o
  Construto (66 m, os telhados do Bloco Leste pelo pulo da escada da torre), a Base Bobo (61 m), o Canteiro (85 m, os
  contêineres das bases), a Estação Lunar (76 m, os topos de 4–5 m no pulo lunar) e a Fazenda (106 m, um topo de
  ~4,5 m perto de (19,5; 40,5), que pode ser lugar aonde o zumbi não chega: a corrigir no ajuste da Fazenda). O aviso de
  "peça sem chão" deixou de acusar a caixa de colisão apoiada noutra caixa da mesma peça (o banco do trator, a cunha).
- **Achado:** no Construto, um poço fechado ao lado da escada da torre (x 42–44, z 39–44; a escada não tem guarda do
  lado oeste) prende o bot que cai até o Destravar (fechar muda o mapa e os goldens).

### 21.10 Os consertos do navegador: o nome cru dos modos e os defensores do Domination (26/11/2026)

- **O nome cru dos modos** (achado no teste do site de verdade, na tela virtual: o link `#p=` de um preset do
  Paintball mostrava "mode.paintball" na partida recebida e "mode.short.paintball" no JOGAR). As chaves do nome são
  montadas com o id (`mode.${recipe.mode}`), então o size-check não as vê, e 6 modos tinham o nome só na tabela
  extra, que chega com a cena. Agora os 11 modos da lista travada têm `mode.<id>` e `mode.short.<id>` na tabela do
  menu (os 6 saíram da extra). O teste `game/src/mode-names.test.ts` carrega só a tabela do menu, como a web no
  boot, e confere o resumo do JOGAR, o atalho e as linhas da partida recebida de todo modo. O menu da web: 334,1 KB.
- **Os defensores do Domination** (`ai/src/soldier.ts`, `markPointDefenders`): 1 bot em cada 3 defende um ponto do
  time, mas a conta era pelo controlador global (`controller % 3`), e no 5 contra 5 o time 0 tinha 1 defensor e o
  time 1, 2. A vantagem do time 0 que a revisão do Porto viu (7 de 8 sementes) era ruído de amostra pequena: em 256
  sementes por lado (3 min cada), o time 1 é que vencia (111 a 142 com o time 0 no oeste, 103 a 148 no leste). Agora
  o terço conta dentro de cada time (o 2º, o 5º…): 133 a 120 e 133 a 121, dentro do ruído. Teste:
  `ai/src/point-defenders.test.ts`. O golden do Domination (4 contra 4 no Construto) foi de `b68b0dee` para
  `5ceddb7e`: o número de defensores é o mesmo (1 por time), muda qual bot do time 0 defende (o 2º, antes o 3º).

### 21.11 Fase 10: os poleiros de pulo nos mapas novos (26/11/2026)

O padrão da pergunta AK7: fechar nos mapas novos os topos aonde só o pulo correndo leva (o passe da fase 1c), e o
Construto (66 m) e a Base Bobo (61 m) seguem marcados com `analysis.jumpSightTodo` (fechá-los muda os goldens).

- **O Canteiro** (`assets-src/maps/construction.ts`): o toco de pilar de 1 m da quina do 2º andar, rente ao
  parapeito, e o patamar e o lance de cima da escada em U do andaime leste eram os degraus do pulo correndo para o
  teto dos contêineres e dali para o mapa todo por cima (920 nós em 47 lugares, visada de 85 m). O pilar da quina
  sobe 3 m (até a laje do 3º andar) e a tela da escada vai do 1º ao 2º assoalho. Nenhum topo fica só para o pulo, e
  o mapc compila sem aviso (`tools/mapc/src/construction.test.ts`).
- **A Estação Lunar** (`moonbase.ts`): o pulo lunar correndo vence ~12 m de vão, e do alto de uma rocha baixa, da
  pilha de carga, das muretas da frente do hangar ou do radiador (2 a 2,5 m) o olho passava por cima de todas as
  rochas e a vista corria as rotas de ponta a ponta (76 m). As rochas dos 4 cantos, da beira oeste, do meio da rota
  oeste, da quina do hangar e do lado da estação viraram rochedos de 6 m (`boulder`: ninguém sobe, e a vista de cima
  para neles); as muretas e o radiador subiram para 6 m; o anteparo do vestíbulo, para 3,5 m (a reta do topo da
  pilha passava entre as portas); e a rocha de 2 m ficou 1 m mais curta. Os topos do pulo seguem como atalhos, como
  os do Arcade: medido, 208 nós de pulo em 20 lugares e a maior visada de lá em 47,3 m (antes, 76 m).
- **A Fazenda** (`farm.ts`): o trator e os 2 rolos de feno dos campos (paisagem, com o topo a 1,4–1,5 m, que dá
  para escalar) eram o começo de uma escada de pulos para as pilhas de 2 m, o paiol e o alto das cercas vivas de
  2,5 m: 368 nós aonde o zumbi não chega e uma visada de 106 m. Saíram. O teste `game/scene/farm.test.ts` passou a
  somar o passe de pulos do mapc aos lugares que o bobo alcança (os poleiros contam com ele) e confere, a partir de
  todos os spawns e com as janelas abertas (a Horda armada abre), que nenhum topo fica só para o pulo.
- **Os goldens** não mudaram (nenhum joga nesses três mapas).

### 21.12 Fechamento do M10 (26/11/2026)

- **O que entrou:** os 5 mapas que faltavam da lista do GDD (o Porto de Contêineres, o Canteiro de Obras, o Galpão
  de Paintball, a Estação Lunar com a gravidade do mapa e a Fazenda à noite, o 2º mapa do Bobo Zombies), as 5 armas
  do arsenal futuro (o DMR com luneta, o revólver secundário, a escopeta automática, a besta com o virote cravado e
  o lança-granadas), o kit de blocos e peças deles, as pendências do M9 (a Base Bobo no Sandbox, as 8 cores de time
  e o som do ricochete), os bots que sobem escada reta alta, o passe de pulos do mapc e os poleiros de pulo fechados
  nos mapas novos. Com isso, a lista de mapas do GDD (§4.6.4) está toda feita.
- **Como andou (#82):** as frentes em ondas, até 6 agentes ao mesmo tempo, cada um no seu worktree; cada fase entrou
  no `main` com o portão inteiro, uma revisão do Opus e os achados corrigidos antes de publicar. As listas de
  registro (os mapas, os ids de conteúdo, os textos, o `runtime-assets.json`, o bench) conflitam a cada mapa: guardar
  todas as entradas, na ordem de chegada. Os mapas também foram jogados no site publicado, num Edge de verdade numa
  tela virtual (com a aba no mudo), o que achou o nome cru dos modos no link de preset (§21.10).
- **As versões:** `PROTOCOL_VERSION` 13 (a ação `stick` do virote) com o `net.json`; o snapshot da sim segue no 20;
  o campo opcional `gravity` no META do mapa (0,25 a 2) sem mudar a versão do `.bfmap`; os ids de conteúdo dos 5
  mapas e das 5 armas (códigos 27 a 31) só acrescentados.
- **Os goldens:** as armas e os mapas novos não mexeram em nenhum (as armas ficam fora dos sorteios de propósito).
  Mudaram pela IA: os 13 com bots no Construto e na Base Bobo, na fase 1c (os bots sobem escada reta; a lista na
  §21.9), e o do Domination de novo nos consertos (`5ceddb7e`, os defensores por time). O Posto, o Fortress, o
  BoboStrike e o Sandbox não mudaram.
- **O custo:** `PERF.md` §1r (sim + IA por tick em cada mapa novo). O menu da web: 334,1 KB de 350; a primeira
  partida: 958,7 KB de 1 MB (o kit e os modelos das armas).
- **Os prints:** a rodada 34 (seções 135 a 141: os 5 mapas e as 5 armas, capturados depois da fase 10), com as
  perguntas AK1 a AK7.
- **Fica para depois:** os pickups de arma no mapa e o Royale Grande (AK1); os poleiros de pulo do Construto (66 m)
  e da Base Bobo (61 m), que mudam os goldens (AK7); o poço ao lado da escada da torre do Construto (§21.9); o deque
  da antena da Lua em espera numa semente; o Fortress, que nenhum card oferece na Fazenda; e gerar os mips no
  carregamento (uns 34 KB da primeira partida), quando o teto apertar.

## 22. M11: as pendências do M10

Plano em `docs/PLANO_M11.md` (#84). As 5 frentes rodam em paralelo, como no M10 (§21); a ordem dos commits é a
de chegada.

### 22.3 Fase 3: o Fortress na Fazenda (26/11/2026)

- **A escolha** (decisão menor, pergunta AL3): o card da Fortaleza (Mais modos) começa na Fazenda à noite, o mapa do
  Fortress no GDD (§4.6.4), com o gerador na sala. É o que o card do Bobo Zombies já faz: começa direto no mapa dele
  (a Base Abandonada), porque os cards não têm linha de opção. O Posto Avançado (o mapa do M6) segue alcançável pela
  Partida personalizada (a linha Mapa troca sem tirar a variante), pelos recentes e pelo Surpreenda-me. A lista
  `FORTRESS_MAPS` (`game/src/maps.ts`: a Fazenda, depois o Posto) é a fonte: o card usa a primeira e o Surpreenda-me
  sorteia entre as duas. Os códigos `BFR1-` de antes, com o Posto, continuam valendo, sem subir a versão da tabela.
  Na Partida personalizada, com a variante, a linha Mapa passa pelos 4 mapas do Bobo Zombies (o gerador nasce ao lado
  dos spawns dos bobos em qualquer um; só a Fazenda e o Posto foram medidos). A sala online não tem card da Fortaleza
  e o Surpreenda-me dela é o antigo (Times e FFA); nada mudou lá.
- **A sim na Fazenda** (`game/scene/farm-fortress.test.ts`, com o mapa de verdade): o gerador nasce na sala, em
  (58,5; 77), com 4.000; o conserto (segurar o usar a até 2,2 m) devolve 60 por segundo. 4 bots de apoio vencem uma
  partida de 2 ondas em 54 a 66 s (sementes 1 a 3). Com um bobo parado que levanta sozinho sem limite, a horda
  derruba o gerador na onda 1 (69 s) e a partida acaba em derrota. Na Curta inteira, os bots caem entre a onda 4 e a
  5 (149 a 192 s), levantam o colega, e a partida acaba pelos bobos, com o gerador entre 1.862 e 3.043. O
  `game.test.ts` abre o card pelo menu e confere a cena carregando a Fazenda com o gerador na sala;
  `game/src/fortress-maps.test.ts` confere o card, a Personalizada e o sorteio.
- **O golden novo**, Fortress na Fazenda (`golden.test.ts`, 4 bots Normal de apoio, semente 42, até o fim):
  `02c04767` (onda 5, o gerador cai para 1.011, 11 quedas e 2 levantadas pelo colega, 13.441 ticks). Os outros goldens
  não mudaram (o do Fortress no Posto segue `cfb8db3d`); o teste online do Fortress
  (`apps/web/src/online-modes.test.ts`) fixa o Posto.
- **Os textos:** nenhum novo (a frase do card não cita mapa). O menu da web segue em 334,1 KB.
- **Fica:** a Fortaleza da Fazenda e a do Posto aparecem com o mesmo nome nos recentes (só o resumo do JOGAR mostra o
  mapa); a sala online não oferece a Fortaleza em mapa nenhum (seria um card novo).

### 22.2 Fase 2: os bots sobem — o deque, o jirau e a passarela (26/11/2026)

- **As causas:** o jirau da Fazenda (escada de 3 m) e a passarela do Galpão (2,75 m) esperavam a correção do seguidor
  de escada, que chegou na fase 1c do M10 (`AI_PATH.fellM`); os testes só tinham ficado desligados (o seguidor sobe do
  chão do celeiro ao jirau em 7,4 s). Mas a passarela passava por sorte: no sorteio por ANDAR (faixas de 3 m acima do
  piso mais baixo), ela (piso a 3,75 m, 2,75 m acima do chão) caía na faixa do chão e só o sorteio uniforme por nó a
  escolhia (3 de 8 sementes em 3 min de TDM). O deque da antena da Lua (16 nós, a 3 m) dividia a faixa com o anel da
  estação (a 4 m; 623 nós na faixa) e quase nunca saía (2 de 8 sementes em 90 s). O mapa só resolveria mudando alturas
  que outras regras seguram (o pulo lunar e os tanques de 6,5 m; a cobertura e a visada da passarela), então a
  correção é na IA.
- **Os lugares** (`ai/src/levels.ts`, `NavLevels`): o índice guarda LUGARES, pisos planos: os nós em pé do grupo
  principal ligados com degrau de no máximo `AI_SOLDIER.upperPlaceStepM` (0,25 m: o piso de 3,75 e 4 m é um lugar só;
  o degrau de 0,5 m da escada e a rampa separam), com pelo menos `upperPlaceMinNodes` nós (4, 2×2 m), por componente,
  do mais baixo ao mais alto; a revisão (Opus) pediu também 2 colunas em X e 2 em Z (a fila de 1 nó em cima dos fardos
  do jirau ou de uma viga não é lugar) e `upperPlaceMinNodes` nós dentro da área jogável (na Lua, 37 dos 41 lugares
  altos vistos do fundo da cratera eram beiradas de fora do mapa e gastavam o sorteio). O passeio que sobe (`pickUpperGoal`) sorteia, com a mesma chance de 0,3, um dos lugares
  com o piso a pelo menos 2,5 m acima dos pés do bot e um nó nele; cada lugar tem a mesma vez. Montado uma vez por mapa
  (1,7 a 9 ms; a Ilha, com 39.686 nós, é o mais caro; o por andar custava de 0,9 a 6,4 ms), sem alocar depois.
- **Medido** (TDM 4×4 Normal, sementes 42 e 1 a 7): o deque em 90 s foi de 0, 0, 0, 0, 218, 0, 146 e 0 amostras para
  88 (a 1ª aos 57 s), 199, 87, 11, 254, 0, 25 e 245 (7 de 8 sementes); a passarela em 3 min, de 7, 0, 32, 0, 0, 51, 0
  e 0 para 84 (a 1ª aos 5 s), 47, 10, 31, 41, 268, 149 e 41 (8 de 8). Bot-segundos no alto em 3 min (média de 6
  sementes): Construto 73 → 53 (agora são 5 lugares altos, os 4 primeiros andares e o topo da torre, em vez da faixa
  da torre), Lua 78 → 68, Galpão 4 → 25, Canteiro 210 → 232, Porto 59 → 48; os abates, iguais. Robô das ondas:
  Construto 4,6 → 4,6 (16 sementes), Fazenda 4,4 → 4,8 (12). O `npm run balance` não mudou (arena plana).
- **Os testes:** os três voltaram (`moonbase.test.ts`, `farm.test.ts`, `paint-hall.test.ts`) sem mudar o que conferem.
  O `ai/src/levels.test.ts` ganhou o deque de 8 nós ao lado de um mezanino de 66 na mesma faixa: 8 amostras de deque
  em 2 min, contra 2 no sorteio por andar (5 a 25 contra 2 a 4 nas sementes 1 a 8). O golden do TDM conferia placar =
  abates e quebrou com um foguete no próprio pé (o suicídio não pontua, `life.ts`); agora confere placar = abates −
  mortes sem matador inimigo, e no máximo 1 delas (o suicídio é o foguete numa cobertura colada; o `canFire` só olha
  a distância até o alvo).
- **Os goldens** mudaram (o passeio sorteia por lugar): TDM `293f84c7` → `0feaeddd`, Zombies `07976714` → `17ab056d`,
  Gun Game `5f4a962e` → `d6c258a7`, Infection `274706cf` → `b3d188b9`, Juggernaut `d8fc313c` → `3cc792a8`, Chaos
  `bcdb24cc` → `30c55d7b`, Paintball `eb58a2e1` → `1417c604`, Jugg Fixo `727af431` → `a685af0d` e Arcade `030ef885` →
  `83c6e9fc`; e o Fortress na Fazenda da fase 3, `02c04767` → `30d56a36`. O Posto, o Domination, o Fortress no Posto,
  a Horda, a Base Bobo, o BoboStrike, o Royale e o Sandbox não mudaram (sem lugar alto alcançável, ou o modo escolhe
  o destino antes do passeio que sobe). Cada um tem a nota "M11 fase 2". O teste das personalidades (Rusher e
  Equilibrado) ganhou prazo de 30 s (estourava os 5 s com as frentes em paralelo).
- **Fica:** na semente 5 da Lua ninguém chega ao deque em 90 s (o teste usa a 42, com folga).

### 22.5 Fase 5: o Bobo Royale Grande (26/11/2026)

- **Medir primeiro** (`local/m11/medir-grande.ts`, Node com JIT, i5-12450H, máquina dividida com outras frentes): com
  48 participantes no Arquipélago, a sim + IA custa 0,16–0,27 ms por passo em média (p99 1,3–1,8 ms; sim p99 ≤ 0,54,
  IA p99 ≤ 1,34), contra o orçamento de 2 + 2 ms do PC (tecnico.md §16.2); o Mini com 24 custa 0,06–0,13 (p99
  0,4–0,9). Com 64 (o teto do motor), 0,28–0,35 ms (p99 2,2–2,4). No Edge headless com a RTX 2050, 60 fps com 48
  (quadro p99 17,4–18,0 ms, CPU p50 3,0–4,6 ms, 102 draws e 102 mil triângulos por vista). **O número é 48** (o alvo do
  GDD; pergunta AL1): cabe com folga; 64 caberia na CPU, mas o mapa tem 59 largadas e o render e a memória não foram
  medidos lá. Números no `PERF.md` §1s.
- **O mapa** (`assets-src/maps/archipelago.ts`, `map:archipelago`, "Arquipélago", nome provisório): grade de
  400 × 32 × 400 m (800 × 64 × 800 células), área jogável de 380 × 380 m, de dia, gerado por código como a Ilha (o
  relevo é um ruído de valor da semente do mapa, em degraus de meio bloco; o mar é raso e andável). A ilha grande no
  meio (a vila com a praça, 16 casas e o galpão de 14 × 10 m; o morro do norte com a caixa d'água; as estradas de
  terra) e 4 ilhas ligadas a ela por baixios de areia: a do Farol, a do Porto (o pátio de contêineres, o depósito e o
  píer), a da Fazenda (o celeiro, a casa, o silo, o feno e a roça de milho) e a do Acampamento (6 barracas em roda, a
  cabana e a torre de rádio de 14 m). 6 ilhotas com um coqueiro, 480 árvores, mato. Modo só `royale.grande`;
  `meta.botCaps` 0 fora do PC.
  - **104 pontos de loot** (as casas, o galpão, o porto, o celeiro, as barracas e caixotes no campo) e **59 largadas
    sem time** (uma grade de 24 m em quincunce sobre a terra e 4 na praça; com 48 solo, o Royale escolhe as mais
    afastadas).
  - **O `mapc`:** 158.850 nós de navegação (142.047 jogáveis, 25 componentes), `.bfmap` de 77,3 KB (294,5 KB cru),
    629 chunks densos (39,3 MB na memória); 3 avisos que ficam (a grade, a cobertura do campo aberto até 15,8 m e 10
    nós de topo de pulo em 4 lugares: caixotes do galpão, o feno, a torre). Compila em 60–100 s.
  - **A visada:** declarada 560 m. Nenhum mapa aberto de 380 m cabe nos 200 m de antes (sobre a água a vista vai de
    ponta a ponta), e a medida par a par é quadrática nos nós (horas aqui). `MAX_DECLARED_SIGHT_LINE_M` foi para 600;
    o mapa se declara aberto (`analysis.openSight`) e o `mapc` pula a medida quando a declarada cobre a diagonal da
    área com a altura da grade (aqui 538,4 m); o aberto com a declarada abaixo da diagonal é erro. O que se vê continua
    limitado pela distância de visão da partida (140 m no PC). Os outros mapas medem como sempre.
  - **O mapc mais rápido:** os colisores das props em baldes de 8 m no plano, visitados na ordem dos índices: o mesmo
    resultado (os 12 `.bfmap` de antes iguais byte a byte).
  - **O loot:** `MAX_LOOT_SPOTS` foi de 64 para 112. O chão nunca passa da largada (quem morre só solta o que pegou do
    chão, a troca de arma solta uma e pega outra, o colete trocado some): 112 × 2 = 224, dentro do pool de 256. A
    escada de armas, que dava uma primária a mais por abate, agora só vale no FFA e no TDM (`LADDER_MODES`; fora deles
    o validador a tira com aviso).
- **O modo** (`mode:royale.grande`, "Bobo Royale Grande", só acrescentado): um id novo e não uma variante do Mini,
  porque o `royale.mini` diz "Mini" no id (que nunca muda) e o build antigo recusa o modo desconhecido (não roda a zona
  do Mini num mapa de 400 m). `ROYALE_MODES` e `isRoyaleMode` (`format`) no lugar das comparações com `royale.mini`
  (a sim, a IA, a cena, o dono; o validador do mapa pede o loot nos dois). A mesma sim e a mesma IA do Mini, com:
  - **A zona** (`ROYALE.zoneGrande`): 6 fases, 120+90, 90+70, 75+55, 60+45, 45+35 e 30+30 s (12,4 min até fechar),
    até 170, 110, 65, 35, 15 e 0 m, com 2, 4, 8, 12, 20 e 40 HP/s. O HUD lê "ZONA 1 DE 6".
  - **O teto:** `PlatformProfile.royaleGrandeMaxParticipants` (48 no PC; 0 no PC em 3–4 vistas, no celular e no
    Switch), à parte do `maxBots` (os 40 do PC seguem em todo o resto). No Grande, os bots são cortados em 48 − humanos;
    0 recusa a receita (`recipe.modeNotOnPlatform`, "Este modo só roda no PC.").
  - **Onde aparece:** o botão "Grande" ao lado do Bobo Royale, no mesmo card da página Mais modos, só no PC; você e
    47 bots, solo. O Aquário assiste (48 bots). Na sala online, o mesmo botão no card do Royale, só com o host no PC,
    em duplas (os amigos tomam lugar de bots; com um celular na sala, o menor teto: 12 bots). A cena de bench
    `scene=archipelago`.
- **A revisão (Opus) achou**, e foi corrigido antes do commit:
  - **o jogo caía em vez de recusar o Grande** fora do PC (o sofá com 3 controles depois de jogar o Grande, ou um
    backup do PC com ele nos recentes, no celular): o menu agora confere se o aparelho roda a receita antes de abrir a
    cena (`playableOn` em `game/src/maps.ts`). O JOGAR, os recentes e os favoritos e a receita inicial da sala pulam
    o Grande fora do PC, e o sofá nunca o oferece; se algum caminho ainda chegar com ele, o `requestScene` volta ao
    título com "Este modo só roda no PC." no lugar do resumo do JOGAR (`TitleState.note`). O save guarda o preset (o
    backup que volta ao PC não o perde). A cena abre o Grande sempre com 1 vista (`sceneViews`, perfil `pc`);
  - **alguém entrava no meio do Grande pelo sofá:** quem decide é o `couchJoinAllowed` (`scene/match.ts`), que nega
    no Grande (o GDD: "local web não");
  - **a sala com host no celular não recusava o Grande:** o `roomRecipeFor` (`online-presets.ts`) troca o Grande
    pelos Times quando o host não é PC;
  - **a escada de armas no Royale** podia estourar o pool de pickups (acima).
  Testes: `game.test.ts` (os dois cenários pelo jogo), `royale-grande.test.ts`, `share-import.test.ts`,
  `match-recipe.test.ts` e `ui/screens/title-note.test.ts`.
- **A IA:** o LOD C do Mini (60 m) vale igual. No Grande, o bot vai para o círculo novo 40 s antes de encolher (20 s no
  Mini; `AI_ROYALE.zoneHurryGrandeS`). O `bestItem` olha o valor (barato) antes da disputa (que olha todos os bobos):
  o mesmo resultado, mais barato com 48. A rota longa fica no orçamento de A* de sempre (800 nós por tick; ~3.300
  pedidos por partida).
- **O loading:** a cena guardava o `doc` do mapa a partida toda com os chunks decodificados, que já foram copiados para
  a grade do world; agora saem dele (39 MB a menos no Arquipélago, 11 MB na Ilha). No Edge: 5,0 s (a Ilha 1,5 s); heap
  máximo 320 MB (a Ilha 152; o tecnico.md §16.3 pede menos de 200 MB; o limite do PC é 4,4 GB); malhas 8,1 MB.
- **O golden** do Royale Grande (`game/scene/golden.test.ts`): 48 bots Normal no Arquipélago, semente 42, a partida
  inteira: `64065dca` (140 s, 45 com primária), mais o teste das duplas (24 esquadrões, o caído e o reviver: acaba com um esquadrão de pé). Os
  de antes não mudaram.
- **A rede:** sem versão nova (`PROTOCOL_VERSION` 13, snapshot 20); o hash de conteúdo da sala muda (a `ROYALE` ganhou
  a `zoneGrande`), então o build antigo pede atualização. No `npm run bench:rede` (o caso novo `royale-grande`: host
  no PC, 4 humanos + 44 bots em duplas, 30 Hz): 12,4 KB/s do host para cada amigo (o TDM do PC com 4 + 40: 18,6 KB/s).
- **O custo do download:** o mapa só carrega quando é jogado. A primeira partida foi de 958,7 para 959,8 KB (o código
  do modo); o menu da web, de 334,1 para 334,7 KB de 350.
- **Fica:** o heap de 320 MB no Edge (a grade, a luz, a navegação de 159 mil nós e o pool do A*); o índice de lugares
  da IA (`NavLevels`) custa ~50 ms no 1º tick (dá para montar no loading); o `.bfmap` do Arquipélago vai no romfs do
  Switch sem uso (77 KB); o Royale só com bots acaba em 2,5 a 7 min (como o Y7 do Mini); o Surpreenda-me não sorteia o
  Grande; o amigo no celular que entra na sala do Grande carrega o Arquipélago inteiro (não medido).

### 22.4 Fase 4: as armas no mapa (26/11/2026)

- **A regra** (`weapons.pickups`, GDD §4.3.2 e §4.4, perguntas AK1 e AL2): campo opcional do bloco `weapons` do
  `preset@1` (sem versão nova). Vale nos modos de `WEAPON_PICKUP_MODES` (Times, FFA, Domination, Sandbox e
  Juggernaut, onde só os caçadores pegam); fora deles, com a escada do Gun Game ou no Infection (o sobrevivente aguenta
  com o que tem), o validador tira com aviso. `recipeWeaponPickups` é a conta da sim, da IA e das telas. Com
  `weapons.allowed`, a arma não permitida de um ponto vira uma permitida, em rodízio; sem primária permitida ou num
  mapa sem ponto, a regra não vale (o loadout de sempre).
- **O mapa:** o marcador opcional `weaponSpots` do `map@1` (id, o chão e a arma; teto 24; os mapas sem nenhum ficam
  com os mesmos bytes), no campo `weaponSpots` do script (um bloco só, fora do `build`). O `mapc` confere: primária do
  arsenal, fora de bloco, um nó da navegação principal a menos de 1 m, a 5 m ou mais de toda largada (e, nos mapas do
  Sandbox, das casas dos times 2 e 3, com a mesma conta da sim, `sandboxSpawns` com 4 times) e a 2,5 m ou mais das
  outras armas; a vista de cima marca cada uma. 61 armas: Construto 9, Ringue 5, Base Bobo 9, Canteiro 9, Porto 9,
  Estação Lunar 9 e Galpão 11; as fortes (foguete, sniper, lança-granadas) no meio ou em lugar exposto, os pares à
  mesma distância das duas bases (espelhados onde o mapa é espelhado).
- **A sim** (`systems/map-weapons.ts`; `MAP_WEAPONS` em `config/rules.ts`): cada arma é um pickup da partida toda: com
  a arma, o tipo é o da arma do Royale (`weaponBase` + código); pega, o mesmo pickup vira o ponto vazio
  (`PICKUP_KIND.spotBase` 64 + código) com o `ticksLeft` até a volta (20 s). Nasce-se sem a primária só quando a regra
  de armas da pessoa permite pegar alguma arma dos pontos e tem uma arma de mão (`mapWeaponsDropPrimary(mask,
  spotMask)`); senão, o loadout de sempre (o "Só fuzil", o Camper Carl, o Jorge, o "Só X" do time no Sandbox), e o
  radial da morte usa a mesma conta. Passar por cima com a primária vazia põe a arma na mão (pente e reserva cheios);
  com a mesma arma, enche a munição; outra arma se troca no usar (a de agora some). O Jugg não pega. A troca e a busca
  valem em toda fase viva (`isLivePhase`, a morte súbita também). Determinístico e sem alocação no passo.
- **A rede:** o estado das armas mora no pool de pickups (snapshot, hash e rede; o `kind` de 8 bits cabe 64 + 31), e a
  máscara das armas de cada bobo passou a viajar no grupo frio `rules` (o dono online muda a máscara no host com o
  `setTeam`, o `spawnBot` e o `givePrimary`): **`PROTOCOL_VERSION` 14**, com o `net.json`; o snapshot da sim segue no
  20. `MAP_WEAPONS` entrou no hash de conteúdo. A rede de mentira termina igual no host e nos 3 amigos.
- **A IA** (`ai/src/map-weapons.ts`): o bot só de pistola (ou com a primária quase vazia) vai à arma que mais vale por
  perto (a nota cai pela metade a cada 12 m, até 40 m), pesando o perigo como o loot do Royale; ferido há pouco
  (`alertUntil`), briga com o inimigo à vista até 40 m antes de seguir. O ponto vazio não é arma: quem chega tarde vai
  à seguinte ou volta a lutar; o bot com regra de armas restrita não corre atrás.
- **O desenho e as telas:** a arma do chão é a do loot do Royale; o ponto vazio é o contorno de giz deitado no chão, que
  pisca nos 3 s antes da volta; a dica "Usar: trocar por X"; sem o radial da morte. "Primária: Livre / No mapa" no topo
  da aba Armas ("No mapa (sem efeito)" quando a regra não vale ali); o Surpreenda-me sorteia "No mapa" (25% com as
  armas livres, por último), com o campo opcional `pickups` no código `BFR1-` (o de antes joga com as armas livres);
  "Armas no mapa" no resumo e no card do preset só quando vale (`mapWeaponsInEffect`, a mesma conta da sim).
- **A revisão (Opus) achou**, e foi corrigido antes do commit: a mão ia para a faca ou a granada logo depois de pegar
  a arma (um laço antigo da cena mandava o CÓDIGO da arma do evento `weapon`/`switch` como slot ao mapeador; só o
  fuzil, código 0, caía certo; valia também no loot do Royale, na loja do BoboStrike e na troca por abate; agora o slot
  sai da arma do evento, `scene/switch-slot.ts`); gente que nascia sem arma nenhuma (a máscara restrita sem arma de
  mão); armas em cima da casa dos times 2 e 3 do Sandbox (7 pontos mudaram); a troca e a busca paradas na morte
  súbita; a máscara do amigo online desatualizada com o dono; "Armas no mapa" no resumo quando a sim usava o loadout;
  e o bot de pistola que não revidava indo buscar arma.
- **Os números:** o golden novo (FFA de 8 bots Normal no Porto, semente 42) `6df27838` (220 s, 86 abates, 51 armas pegas, 43 depois da volta); os goldens de antes iguais. O
  menu da web em 335,0 KB de 350; a primeira partida em 963,0 KB de 1 MB.

### 22.1 Fase 1: os poleiros de pulo do Construto e da Base Bobo e o poço da torre (26/11/2026)

A pergunta AK7 ("fechar também no Construto e na Base Bobo", #84): os dois mapas saem do `analysis.jumpSightTodo` e,
como o Canteiro, compilam sem nenhum topo só do pulo correndo (o passe de `jump-reach.ts`, §21.9) e sem nó alcançável
que não volte aos spawns. Nenhum mapa fica marcado.

- **A escada da torre do Construto** (`assets-src/maps/construto.ts`, `tower` e `stairScreens`): do lance (x 44–46,
  z 39–44, de 4 a 9 m) um pulo correndo de ~6 m descendo 1,75 m chegava ao telhado do Bloco Leste (64 nós) e dali às
  paredes em zigue-zague (31), com visada de 66 m; do outro lado, ao topo do contraforte (6 m). O lance ganhou tela de
  arame (`fence-wire`) dos dois lados, com o topo reto a 11 m (1 m acima do pulo mais alto dali: do patamar C os pés
  chegam a 10,0 m): a oeste em x 43,5–44 (z 39–44, em cima do maciço), a leste em x 46–46,5 (z 39–43,5, cobrindo
  também o 1º degrau, de cima do corrimão da passarela). Uma travessa de tela de 6 a 11 m (x 42–43,5, z 41,5–42)
  fecha o vão entre a quina sudeste da torre e a tela oeste (do patamar C, pulando rente à parede, virava-se no ar até
  o topo do contraforte); embaixo dela, o topo do maciço segue passagem. A tela não tapa visão nem bala (as linhas da
  escada continuam), só o corpo.
- **O poço** (x 42–44, z 39–44, §21.9): virou maciço de concreto até o patamar A (4 m), e os 10 nós presos no fundo
  saíram. O topo é uma faixa de 1 m entre a parede da torre e a tela, que liga ao patamar A (o corrimão oeste do
  patamar começa em z = 45, era 44) e cai para o chão sob o patamar C. A coluna de 3 m sob o canto do patamar C
  (42,75; 37,75) saiu: ficava a 0,75 m do topo novo (um poleiro de pulo), e o patamar já se apoia na parede da torre.
- **O resto do Construto:** no setor oeste, o degrau de 1 m da pilha de caixotes (8; 30) subiu para 2 m (a pilha
  6–9 × 30–32 não se sobe mais), e a cobertura de concreto (12; 32) foi de 2 para 2,5 m (da plataforma de 1 m, um pulo
  por cima do corrimão chegava a ela). No galpão, a divisória (10–11 × 69–75,5) e a pilha (16–18 × 64–66), de 2 m,
  ganharam degrau de 1 m (11–12 × 73,5–75,5 e 15–16 × 64–66), como a pilha do fundo: viraram chão da navegação (o
  zumbi sobe). O degrau da pilha fica a oeste porque a leste caía na frente da câmera de um caso sorteado do "criar
  bot". No sul, a parede de teste (42–46 × 64–65) foi de 2 para 3 m (os sacos de areia logo atrás, com o topo a 2 m,
  davam o pulo).
- **A Base Bobo** (`airbase.ts`): as 4 pilhas de 1,5 m — (22; 6) e (9; 21) no hangar (site A), (54; 12) no site B e
  (64; 44) na rota leste — e a de 1 m da rota oeste (11; 50) foram para 2 m. A escalada no ar vence 1,5 m e a
  navegação só 1,0: o topo delas era poleiro só de humano e o começo dos pulos para os quebra-vistas e os contêineres
  (visada de 61 m). O jipe do hangar andou 0,5 m para leste (x = 15,5), com as pontas na grade de 1 m da navegação: o
  capô (0,94 m) liga ao chão pelo pulo da navegação. Os sites, as rotas e a maior linha de visão (49,04 m) não mudaram.
- **Os números:** no Construto, de 123 nós de pulo em 12 lugares (visada 66,1 m) para 0; a maior linha medida foi de
  47,75 para 46,32 m (a de 47,75 saía do topo da pilha do setor oeste); a navegação foi de 7161 nós (4599 jogáveis,
  25 componentes) para 7159 (4602, 24); o `.bfmap` foi de 10.381 para 10.434 bytes (já com as armas da fase 4; a Base Bobo, de 3.683 para 3.676). Na Base Bobo, de 156 nós em 12
  lugares (61,1 m) para 0; a navegação foi de 4880 (2648, 7) para 4884 (2653, 6). Teste:
  `tools/mapc/src/perches.test.ts`.
- **A revisão (Opus) achou** que a 1ª versão das telas (2 m acima de cada degrau) dava pé: o lance desce 1 m por metro
  e o pulo leva os pés a 1,0 m acima do piso, então quem pulava de um degrau para baixo pousava em cima da tela (o
  painel não é degrau nem se escala, mas dá pé por cima) e dali chegava ao telhado do Bloco Leste (os 66 m de volta) e
  ao teto da cabine (um poleiro novo, só de humano). Daí o topo reto a 11 m e a travessa. O passe de pulos do `mapc`
  não vê topo sem nó de navegação (tela, corrimão, poste, prop), então a conferência é na sim:
  `game/scene/perch-jumps.test.ts` roda os roteiros da revisão e varreduras de 16 direções × 2 tempos de pulo × 3
  passos de lado (4.512 roteiros em volta da torre, 3.840 em volta das pilhas e do jipe da Base Bobo): ninguém fica no
  telhado do Bloco Leste, no teto da cabine, no contraforte, em cima das telas nem acima do patamar C. Ensinar o passe
  a contar pouso em painel acusaria ~100 corrimãos e topos de muro só no Construto: fica para uma fase própria.
- **Os goldens** mudaram nos 13 com bots nos dois mapas (nota "M11 fase 1", re-gravados por cima das fases 2 e 4):
  TDM `1efd48f4`, Zombies `e247f81d`, Domination `f723261d`, Gun Game `1d861d5b`, Infection `0f81a8cf`, Juggernaut
  `d7a3fab5`, Chaos `a43b1644`, Paintball `cdeef769`, Jugg Fixo `2572d1aa`, Arcade `0693e3d1`, Sandbox `aca32899`, TDM na
  Base Bobo `b61757db` e BoboStrike `6fd11dc0`. O Posto, o Fortress, a Horda e o Royale não mudaram.
- **Fica:** a classe inteira (topo de painel e de poste que dá pé em todos os mapas: uma regra na sim fecharia de uma
  vez, mas muda os goldens); entre o patamar C (9 m) e o telhado do Bloco Leste, a única barreira é o corrimão leste de 1 m (o passe o
  conta como bloqueio; pular por cima e voar ~6 m fica no limite da física).

### 22.6 Os consertos achados nos prints (26/11/2026)

As capturas da rodada 35, num Edge headless de verdade, acharam três defeitos visíveis:

- **O gerador do Fortress não aparecia** (era assim desde o M6: só a plaquinha "GERADOR" flutuava). O passo dos atores
  (`render/src/actors/actor-pass.ts`, `buildWeapons`) só montava desenho instanciado para modelos `weapon` e `pickup`;
  o gerador é `prop`, e o `fillFortress` o punha no buffer dos projéteis, onde o passo pulava a entrada. Agora os
  modelos `prop` também ganham um conjunto instanciado pequeno (4 instâncias, `prop-<id>`): ~19 malhas a mais,
  invisíveis quando vazias, e até ~216 KB de vértices a mais na GPU no aquecimento. Teste em `passes.test.ts` (o
  gerador desenha em (58,5; 1; 77) e some quando sai do buffer).
- **O nome do card do Bobo Royale passava por baixo do botão "Grande"** ("BOBO ROYALEGRANDE" a 1280×720; na Partida
  da sala do PC também estourava). O "Grande" virou um botão compacto que depende da largura do card
  (`ui/src/screens/modes.ts`): no card largo (a Partida da sala) fica na linha do nome; no estreito (o Mais modos), na
  linha da descrição, à direita; fora do PC o card é o de antes. O `expectCardsFit` passou a pegar sobreposição dentro
  do card (o texto centrado que vaza do botão), em todos os cards e alvos; um teste novo passa pelo Mais modos e pela
  Partida da sala do PC (inclusive 640×360, 4:3 e notebooks com toque, alvos de 44 px) e pelo D-pad até o Grande (no
  Mais modos, ↓ a partir do Bobo Royale).
- **A câmera `print:archipelago` saía cinza** (a 290 m do alvo, além da visão): foi para (235; 45; 240) mirando
  (290; 4; 295), do canto sudeste da vila, com o baixio e a ilha do Acampamento. O card do Royale Grande joga com a
  visão padrão da partida (100 m); a vista geral da rodada 35 foi tirada com 140 m (o teto do PC).

### 22.7 Fechamento do M11 (26/11/2026)

- **O que entrou:** tudo o que o M10 deixou para depois (#84): os poleiros de pulo e o poço do Construto e os poleiros
  da Base Bobo (nenhum mapa fica mais marcado com `jumpSightTodo`), os bots que sobem aonde o mapa pede (os 3 testes em
  espera voltaram), o Fortress na Fazenda, as armas no mapa (a regra `weapons.pickups`, 61 armas em 7 mapas) e o Bobo
  Royale Grande (48 participantes, só no PC, no Arquipélago de 400 m). De quebra, dois defeitos antigos: a mão que ia
  para a faca ou a granada depois de pegar uma arma do chão (o código da arma ia como slot; também no Royale e no
  BoboStrike) e o gerador do Fortress que nunca aparecia.
- **Como andou (#82):** as 5 frentes ao mesmo tempo, cada uma num agente com o próprio worktree; uma revisão do Opus
  por frente, com os achados de volta à própria frente; a junção na ordem de chegada (3, 2, 5, 4, 1), com o portão
  inteiro a cada fase e os goldens re-gravados por cima do que já tinha entrado (o script de re-gravação lê o par
  esperado/recebido do vitest e anota cada constante). A revisão achou um defeito alto em três das cinco frentes (as
  telas da torre davam pé, a mão ia para a granada, o jogo caía ao abrir o Grande fora do PC). Depois, os prints acharam
  mais três (§22.6).
- **As versões:** `PROTOCOL_VERSION` 14 (a máscara das armas no grupo frio `rules` da rede), com o `net.json`; o
  snapshot da sim segue no 20. Só acrescentados: o modo `mode:royale.grande` e o mapa `map:archipelago`; o marcador
  opcional `weaponSpots` do `map@1` (os mapas sem ele ficam com os mesmos bytes) e o `analysis.openSight` do script; o
  campo opcional `weapons.pickups` do `preset@1` e o `pickups` do código `BFR1-`; o campo
  `royaleGrandeMaxParticipants` do perfil. O `mapc` aceita visada declarada de até 600 m e 112 pontos de loot.
- **Os goldens:** 21 no fim. Novos: o Fortress na Fazenda `30d56a36`, o Royale Grande `64065dca` e as armas no mapa
  `6df27838`. Mudaram (os poleiros e o passeio por lugar): TDM `1efd48f4`, Zombies `e247f81d`, Domination `f723261d`,
  Gun Game `1d861d5b`, Infection `0f81a8cf`, Juggernaut `d7a3fab5`, Chaos `a43b1644`, Paintball `cdeef769`, Jugg Fixo
  `2572d1aa`, Arcade `0693e3d1`, Sandbox `aca32899`, TDM na Base Bobo `b61757db` e BoboStrike `6fd11dc0`. Não mudaram: o
  Posto, o Fortress no Posto, a Horda e o Royale Mini.
- **O custo:** `PERF.md` §1s (o Royale Grande) e §1t (o resto: pareado com o código do M10, no ruído). O menu da web:
  335,0 KB de 350; a primeira partida: 963,1 KB de 1 MB.
- **Os prints:** a rodada 35 (seções 142 a 145: os poleiros, as armas no mapa, o Royale Grande e o Fortress na
  Fazenda), com as perguntas AL1 a AL5, na versão 39 da página das rodadas.
- **Fica para depois:**
  - o topo de tela, de corrimão e de poste que dá pé em todos os mapas (pergunta AL4; o passe de pulos do `mapc` não
    os vê; uma regra na sim fecharia todos, mudando os goldens);
  - o Royale Grande: o heap de 320 MB no Edge (pergunta AL5), o índice de lugares da IA (~50 ms no 1º tick, dá para
    montar no loading), o `.bfmap` do Arquipélago no romfs do Switch sem uso, o Surpreenda-me que não o sorteia, o
    amigo no celular carregando o Arquipélago (não medido);
  - a Fortaleza da Fazenda e a do Posto com o mesmo nome nos recentes; a sala online sem a Fortaleza;
  - a semente 5 da Lua, em que ninguém chega ao deque da antena em 90 s;
  - gerar os mips no carregamento (uns 34 KB da primeira partida), quando o teto apertar.

## 23. M12: o refino

Plano em `docs/PLANO_M12.md` (#85). As frentes rodam em paralelo, como no M11 (§22); a ordem dos commits é a
de chegada.

### 23.1 Fase 1: a câmera e a arma na mão (27/11/2026)

- **Onde:** `game/src/scene/view-feel.ts` (puro, com `view-feel.test.ts`). Uma `ViewFeel` por vista (`ViewSlot.feel`,
  no lugar do `shake` do M2). O `match.ts` só cola: `feelTickFrom` (o tick novo da entidade seguida), `feelFrameFor`
  (o tiro novo pelo `shotAt`, o arremesso pelo pavio e o `feelFrame`), `dropMagazine` e `ejectCasing`. A vista que
  não passa pelo `feelFrame` (Aquário, aliado, câmera de print) zera a `ViewFeel`, para nada acumulado chegar de uma
  vez ao assumir um bot.
- **FPS:** tudo é mola de solução exata (`springStep`), curva em função do tempo (`landCurve`, `easeOutBack`, o ruído
  de hash `valueNoise`) ou `approachExp`; o teste roda a 30, 60 e 144 Hz.
- **Degrau e escalada pelo estado** (vale igual na predição do online). O relógio dos ticks são os passos da sim deste
  lado (`feelTicks`, a soma dos `lastTicks` do `driver.update`): no cliente online o `SimView.tick` só anda com o
  snapshot, e o degrau virava um tranco duplo. No chão conta o salto ≥ 4 cm acima da rampa de 45°; no ar,
  Δy − vy·dt > 0,15; mais de 0,6 m é teleporte. A câmera absorve o que o `alpha` mostrou e volta por mola crítica
  (ω 60, teto ±0,3 m): o τ 0,06 do levantamento batia no teto na escada correndo (desvio por frame: 0,137 m sem
  suavizar, 0,046 a 60 Hz e 0,019 a 144 Hz com a mola). Com 2 ticks num frame, o chão do tick do meio é deduzido pelo
  Δy fora do balístico; o degrau para baixo não sobe a câmera para dentro do teto (`headroomAbove`).
- **Pouso:** pela borda do `onGround`, desce `clamp((v−3)·0,015, 0, 0,12)` m e pende de 0,5° a 1,5° na curva
  ωt·e^(1−ωt) (ω 20); a arma afunda até 4 cm.
- **FOV:** +4° correndo (mantido no ar se a corrida continua) e +7° deslizando (entra em 0,15 s, sai em 0,25 s), via
  `verticalFov(fovDeg + extra)`, no teto de 110°.
- **Balanço:** a réplica do acumulador de passos do `scene/sound.ts` (1,7 e 2,3 m), com a fase visual puxada para a do
  som; 2 e 3 cm na vertical, 1 cm de lado, zero no ADS, no ar e no deslize.
- **Arma:** atraso no giro pela velocidade da mira (±2,5°, 1,5 cm, ω 14); inclinação de 3° (0,15 rad no deslize);
  pose de corrida (pitch −0,25, roll 0,2, −4 cm). Coice por mola (k 300, amortecimento 22), com a força por categoria
  em `VIEW_KICK` (pistola 1, SMG 0,5, fuzil 0,8, escopeta 2,2, sniper 3, foguete 2,5) e roll de ±1,5° alternado. ADS
  em smoothstep, saindo em 0,7× o `adsInS` (o `slot.adsBlend` é o valor suavizado). Troca: 0,25 m e 15°, um quinto do
  tempo embaixo e depois easeOutBack em 0,4 s (a compra na loja do BoboStrike não anima, `quietSwitch`). Recarga: 6 cm
  e 20°, com o pente (cubinho do soquete `mag`) a 35%. Faca: estocada de 0,18 s e tranco de 30 ms no acerto. Granada:
  fim do arremesso de 0,25 s.
- **Tremor:** trauma² com ruído de hash (0,012 rad e 3 cm); "punch" de +2% por 80 ms na escopeta, sniper e foguete,
  antes do teto de 110°; o solavanco do dano (0,0075 de trauma por ponto e 0,5° a 1° para longe do tiro, teto de 1°,
  um empurrão a menos de 150 ms do anterior não entra; sem direção, a queda empurra para baixo e a zona e o sangrar só
  dão trauma). "Reduzir efeitos" (o ajuste ou o `platform.features.reducedMotion`) zera tremor, balanço, FOV de
  velocidade, pouso, solavanco e o clarão na arma, e deixa as molas e o coice da arma pela metade
  (`REDUCED_SHAKE = 0`, AM1).
- **Recuo e velocidade** interpolados entre ticks (a 144 Hz o coice não anda mais em degraus de 60 Hz); o olho segue
  com `1 − exp(−18·dt)`.
- **3ª pessoa:** o ombro desliza (τ 0,05); o braço vai de 2,6 a 1,6 m e o lado de 0,7 a 0,5 no ADS
  (`placeShoulderCamera(…, ads)`); histerese de 0,9/1,2 m para entrar e sair da 1ª pessoa encostado na parede.
- **Cápsulas:** `pushDebris` com tamanho e vida (contrato novo, `data[9]` e `data[10]`; 0 = o padrão de antes):
  2,5 cm e 0,8 s, uma por tick por entidade (a escopeta emite um `shot` por chumbo). A local nasce por cima da arma só
  com o viewmodel na tela; a dos bots, a até 12 m de uma câmera, do corpo; no 3–4P, uma a cada duas.
- **Vibração:** pulso fraco por arma no próprio tiro (`rumble(…, low)`, que o dano e a morte sobrepõem) e pulso duplo
  no abate (o 2º é cancelado na própria morte).
- **Luvas:** a mão do viewmodel tem a flag `solid`; no fragment do programa 4, a cor sólida com vermelho negativo
  devolve a amostra da skin (a luva do time); no FFA e no Royale, `ViewmodelDesc.glove` = a cor do P1–P4. Continuam 7
  programas.
- **Revisão (Opus):** 1 achado alto (o degrau no cliente online), 5 médios (8 cápsulas por tiro de escopeta, o
  solavanco sem teto sob fogo contínuo, cápsula e estado do Aquário, o clarão com Reduzir efeitos) e 6 baixos,
  corrigidos todos antes da junção.
- **Contratos:** `ViewmodelDesc.glove?`, `pushDebris(…, size, life)`, `placeShoulderCamera(…, ads)` e os campos
  `THIRD_PERSON.adsBackM/adsSideM/exitFirstArmM`, `viewmodelSocketOffset` em `@boboforces/render/data`, `rumble(…, low)`.
  Nenhum golden mudou.

### 23.6 Fase 6: a mira, o toque e o movimento (27/11/2026)

- **ADS pelo zoom** (`input/src/ads-look.ts`, a cola `adsAimScale` em `match.ts`): o multiplicador do ADS era 0,7 fixo,
  aplicado no aperto do botão enquanto o FOV entrava devagar; na sniper (4×) a mira andava 2,8× mais rápido na tela
  que no quadril. Agora `adsLookScale(adsMul, blend, zoom) = (1 + (adsMul−1)·blend) / (1 + (zoom−1)·blend)`, que é
  `tan(fovADS/2)/tan(fovQuadril/2)` vezes o ajuste do jogador, seguindo o `slot.adsBlend` (o mesmo valor suavizado da
  fase 1 que o zoom do FOV lê). Entra no `aimScale` do mapeador junto com a fricção, para o P1 e os do sofá. A base
  `adsSensitivityMul` virou 1: ×1 na "Sensib. na mira" = a mira anda na tela como fora dela, em qualquer zoom (a ajuda
  diz isso). Sem migração: quem tinha mudado o ajuste sente a diferença.
- **O toque (AM10):** o ADS alterna por padrão (`DEFAULT_SETTINGS.controls.touch.toggleAds` e o perfil de toque); vale
  para quem ainda não tem o documento de ajustes gravado (ele só é gravado quando algum ajuste muda). O ADS alternado
  solta ao começar a correr (`mapper.ts`) e na morte, no renascer e na troca de arma (`match.ts`). O PULO e o ADS miram
  ao arrastar (`aims: true` em `input/src/touch.ts`). A base do joystick nasce onde o dedo encosta e, além dos 60 px,
  vem atrás dele (base = dedo − direção·raio): voltar o dedo freia na hora e a corrida (92% do raio) fica fácil de
  segurar. O botão de uma ação alternada fica aceso.
- **A assistência honesta** (`game/src/scene/aim-assist.ts`, `steerAim`): o ímã puxa o yaw até o eixo do alvo e o pitch
  só até o segmento quadril–cabeça (0,8–1,55 m; agachado 0,45–0,8; × a escala do corpo); dentro dele, nada. Mexendo a
  mira, acompanha `nível·0,5·ω`, com ω a velocidade angular do alvo vista do olho pelo movimento relativo dos dois em
  `view.velocity` (no online o `prev` dos outros é igual ao atual), limitada a 4 rad/s por eixo (`maxRateRadS`; perto
  do polo passava de dezenas). O Forte trava em 0,1 s. Tudo antes do `InputFrame`: nenhum golden mudou por isto.
- **O deslize no pouso** (`sim/src/systems/movement.ts`): o agachar apertado no ar vindo de corrida arma
  `slideBufferTicks` por `slide.landBufferS` (0,1 s, como o buffer do pulo). No 1º tick no chão, com o agachar seguro,
  sem a recarga, a ≥ 0,9 × andar e sem o pulo saindo no mesmo tick (guardado ou apertado: senão o pulo saía com a
  velocidade do deslize), desliza. Campo novo no estado (`SNAPSHOT_VERSION` 21), na predição (`PREDICT_STATE_SIZE` 23;
  o `priv` ganhou um i16) e no protocolo (`PROTOCOL_VERSION` 15, com o `apps/web/public/net.json`). Os 20 goldens
  mudaram de hash pelo campo novo no estado.
- **A correção do online sem estalo** (`net/src/client.ts`): cada reconciliação soma `posição prevista antiga − nova` a
  um deslocamento de render (`ownOffset`) de até 0,15 m (`RECONCILE_SMOOTH.maxM`; o que passa disso salta na hora), que
  some com τ 0,1 s; acima de 1 m tudo salta. Entra na view (posição e `prevPosition` do próprio boneco) no fim do
  `update` e sai no começo do seguinte: a predição, o erro medido e as entradas usam os valores exatos. O teto existe
  porque o deslocamento também move a câmera de 1ª pessoa e o tiro sai do olho exato no host.
- **O "P1 gira sozinho" do Edge headless** (`apps/web/scripts/edge.ts`): o playtest viu o P1 girar sem entrada. Era o
  pointer lock com `unadjustedMovement`, que no Edge headless do Windows recebe o movimento bruto do mouse do PC
  (medido: os `mousemove` da página batiam com o cursor do Windows; com o lock comum, nenhum). O `launchEdge` headless
  põe `plainPointerLockInit` em todo contexto (smoke, prints, bench, drivers); numa janela de verdade o lock só existe
  com o foco. Teste: sem entrada, o P1 fica parado depois da contagem.
- **Revisão (Opus):** nenhum achado alto; 2 médios (o deslize fantasma com o pulo guardado e o ADS alternado que não
  soltava) e 4 baixos, corrigidos antes da junção. A quina de porta (empurrão lateral na varredura) ficou de fora:
  mexeria de novo nos goldens, nos bots e na navegação.
- **Contratos:** `InputMapper.update` (o `aimScale` traz o ADS), `ControlProfile.adsSensitivityMul` 1,
  `SlideParams.landBufferS`, `ClientDriver.ownOffset`, `RECONCILE_SMOOTH`, `AimAssistState` e `steerAim` no lugar do
  `pullAim`, `AIM_ASSIST.maxRateRadS`.

### 23.4 Fase 4: o som (27/11/2026)

- **O cooldown** (`game/src/scene/sound.ts`): o som próprio passa sempre e não marca mais o `lastPlayed` (com o seu
  fuzil a 600 rpm, uns 40% dos tiros do inimigo com a mesma arma sumiam); o `playFlat` respeita o cooldown no retorno
  (dano 0,12 s, morte 0,5, coração 0,5, abate 0,05) e só a própria arma passa (`own`). A escopeta manda um `shot` por
  chumbo: o som sai um por tick e atirador.
- **A variação** (`scene/sound-feel.ts`): tiro com tom 0,96–1,04 e −1–0 dB pelo `hash2(tick, atirador)`; impacto ±8%
  pela célula e pelo tick; a LMG com o tiro do fuzil a 0,92. O `hash2` multiplica em 32 bits (`Math.imul`); só o som o
  usa, e com números pequenos dá o mesmo de antes.
- **A parede abafa:** o que tem amostra de longe toca ela a −3 dB (`occludedFarGain` 0,708; o passa-baixa de 900 Hz é
  o abafado); o resto, −6 dB. Acima de 30 m o cooldown da amostra de longe é conferido antes do raio; perto, o raio
  roda antes (ele escolhe o som).
- **O dano e o coração:** o `dano` com o pan de onde veio a 70% (`hurtPan`, só com 1 jogador); o coração com
  `hp ≤ 0,3·máxima` (`MatchSoundDeps.maxHealth`, a vida da HUD; o mesmo limite da vinheta da HUD), de 1 s a 0,55 s com
  10% ou menos, volume 0,6 → 1.
- **O foley em tempos** (em ticks da sim, `v.tick`, para seguir o Aquário acelerado e a câmera lenta do dono): o
  `ferrolho` 0,3 s depois do tiro da pump e da sniper; o cartucho quando o pente sobe recarregando; a recarga de pente
  de 2,4 s ou mais com sons aos 40% e 70% (a LMG ficava 4,5 s muda); o tom pela classe (pistola 1,15; revólver e SMG
  1,06; DMR, besta e lança-granadas 0,94; LMG, sniper e escopetas 0,88).
- **O zunido** (`zunido`, 0,13 s): o tiro do inimigo (nos chumbos, o parentesco do primeiro) a menos de 1,5 m da
  cabeça, de 3 m do cano a 1 m antes do fim do raio (o tiro que acerta não zune); cooldown 0,1 s.
- **O plic, o pente, o abate e o colete:** sem plic nem dano no dano 0; o plic +3% por acerto seguido em 0,3 s (até
  +15%); o `tique` nas 3 últimas balas (ou no último quarto do pente pequeno), o tom subindo 12% por bala; o abate
  1/1,06/1,12/1,19 em 4 s; o colete que zera no tick em que o último acerto foi seu toca o `impacto-vidro` a 0,75 no
  `frame()` seguinte.
- **Passos e pouso:** correndo ×1,25, andando ×0,85, ±10%, passo ímpar a 0,94 (as passadas de 1,7/2,3 m ficam: a
  câmera da fase 1 segue elas); o pouso pisa no material do chão.
- **Os objetivos** (`scene/sound-objectives.ts`, por diferença de estado, sem disparar ao entrar no meio da partida
  online): a Boom Box armada, o bipe de 1 s a 0,15 s pelo `bombTicks`, quem planta e quem desarma, desarmada; o ponto
  do Domination em dois tons; a zona fechando; o começo e o fim da rodada (a decisiva, `decisive`, fica só com a
  vinheta); a Roleta; o ping do time posicionado (longe, de 8 m na direção dele); a arma do mapa que volta (a 0,35, até
  12 m).
- **As vinhetas de 3 s e o empate** (`audio/src/synth-game.ts`): o rufar e a fanfarra, o "uá-uá-uááá", duas notas
  iguais; a música −8 dB durante (o `duckMusic` com `holdS`). No Bobo Zombies (`MatchSoundDeps.coop`), o fim sem
  vencedor (`winnerTeam` −1) é a derrota.
- **O mundo abafado** (1 jogador, sem "Reduzir efeitos"): `Mixer.duckBus` (os canais de efeitos e de interface ganharam
  um ganho de "duck"). Na morte os efeitos caem 10 dB na hora e voltam em 1,5 s, com o som da morte por cima
  (`PlayOptions.noDuck`); a explosão a menos de 4 m abaixa 8 dB depois de 0,12 s e toca o `zumbido` por cima. Um duck
  novo junta com o que ainda segura (fica o mais fundo e o que acaba mais tarde): a explosão logo depois do fim não
  encurta a vinheta.
- **O roubo de voz** (`mixer.ts`): rampa de 5 ms e o som novo em `now + 6 ms`; o `cancelScheduledValues` quando o
  runtime tem.
- **O pan no sofá:** `Mixer.setPanWidth` (`ListenerSet.panWidth`), 0,5 com 3–4 vistas.
- **O silêncio dos MP3** (`audio/src/onset.ts`, `loadSoundFiles`): o lamejs não grava "gapless"; no decodificador do
  Windows o ataque vem a ~13,1 ms (as 576 amostras do LAME). O `leadingSilenceS` acha o ataque (−20 dB do pico,
  recuando pela subida a −30 dB) só nos primeiros `maxS` + 100 ms, e o `crop` corta até 1 ms antes, no máximo 30 ms
  (nos 45 MP3: de 6,1 a 30 ms, média 12,1). A música e os laços não passam por ele.
- **O alcance:** `PlayOptions.range`; tiros e explosões até 150 m; além de 60 m caem para a prioridade `world` (cedem a
  voz aos passos perto). No Royale Grande o pico de vozes fica em 24 nos dois alcances.
- **O ambiente:** `Mixer.setAmbient`, 2 laços fora das 24 vozes no canal de efeitos; o vento a −30 dB (menos na Lua) e
  os grilos a −32 dB à noite; o mesmo laço que saía volta só ao ganho (a pausa online), e o `fadeTo` segura o valor de
  agora antes da rampa.
- **A síntese:** 14 sons novos (53 no total, 0 KB de MP3); as notas, o gemido e o zumbido por tabelas. No Node: de
  181 ms (39 sons) para 109 ms (53); sem JIT, de 2,72 para 3,06 s (os 14 novos, 9,1 s de áudio: 9,5 ms com JIT e
  259 ms sem; as vinhetas de 3 s: de 96 para 365 ms sem JIT).
- **Revisão (Opus):** nenhum achado alto; 3 médios (a derrota do Zombies tocava o empate, a bala do aliado zunia, os
  tiros de longe calavam os passos perto) e 7 baixos, corrigidos antes da junção. Nada foi ouvido de verdade: a
  mixagem espera a escuta do Erick.
- **Contratos:** `Mixer` (`duckBus`, `setPanWidth`, `setAmbient`, `leadingSilenceS`, `duckMusic.holdS`),
  `PlayOptions.range` e `noDuck`, `ListenerSet.panWidth`, `MatchSoundDeps` (`maxHealth`, `reduceEffects`, `ambient`,
  `coop`). Nenhum golden mudou.

### 23.2 Fase 2: a HUD da partida (27/11/2026)

A HUD confirma o que aconteceu e mostra o estado. A lógica dos tempos fica em `game/src/scene/hud-feel.ts` (puro, com
teste); o desenho, em `ui/src/screens/hud.ts` e `match-hud.ts`; a cena só faz a cola.

- **Hitmarker e X de abate:** o hitmarker fica cheio 60 ms e some em 0,2 s (~0,26 s visível; antes 0,15 s e o playtest
  não o pegava), com um pop de 50 ms, cinza com dano 0 e contorno escuro. O X de abate tem 4 passos por braço, em
  `perigo` (âmbar na cabeça), começa 1,4× e encolhe em 80 ms, e o ABATES dá uma batida. Embaixo da retícula ficam, por
  1,2 s, o nome da vítima e a sequência (VINGANÇA > 5 SEGUIDOS > 3 SEGUIDOS > ABATE DUPLO > NA CABEÇA, fora do Zombies;
  AM11), e depois o "R recarrega" com o mesmo desenho da dica; cada item só entra se couber acima da faixa de baixo.
- **Vida e dano:** a vida tem um rastro que escorre em 0,4 s e uma vinheta de 3 faixas a ≤ 30% (pulsa a 1 Hz, fixa com
  Reduzir efeitos; o mesmo limite do coração do som). Até 4 indicadores de dano guardam a origem no mundo (quem atirou
  ou o centro da explosão) e giram com a vista, a 1,5× o anel do som, medidos a partir do bobo da vista (na 3ª pessoa
  também).
- **Munição:** o pente fica âmbar a ≤ 25% e vermelho vazio; a barra de recarga fica no lugar da do pavio e só aparece
  com a sim recarregando (na escopeta, segue o pente que enche). No toque, a munição vai para o lado da vida (espelhada
  no canhoto) e o nome da arma some (o botão PULO a cobria).
- **Kill feed e placar:** a sua linha tem fundo âmbar a 18% e você na cor do P1–P4; a arma é âmbar na sua linha e cinza
  nas outras; a linha nova entra com 8 px em 150 ms. A posição do feed e do aviso central sai de `placeOverlay`
  (`match-hud.ts`): no 3P, no quadrante livre; no 1P, o feed desce para baixo do placar quando não cabe ao lado; no 2P e
  no 4P, o aviso fica à esquerda da plaquinha do cruzamento, menor. O feed encolhe até o piso do texto. O placar ganhou
  o traço do seu time (nenhum no versus do sofá), a batida de 150 ms e o relógio âmbar a ≤ 60 s. O placar do Tab
  limitado (Royale) mostra as primeiras linhas mais as suas e não cobre o relógio.
- **Avisos, contagem e pontos:** os avisos centrais (`detectMoments`: morte súbita, onda, rodada, Boom Box, zona, Jugg)
  usam a fonte display, ficam 1,5 s e esperam a contagem sair. A contagem entra com escala 1,2→1 e termina num
  "VALENDO!" de 0,6 s (também no fim do descanso do Zombies). Os "+N" (Zombies, BoboStrike) sobem 8 px em 0,8 s; ganhos
  em 0,5 s se somam.
- **Morte:** a cena escurece só enquanto a câmera de morte e o seletor estão na tela (`deathVeil`; o espectador fica
  limpo). Com mais de 8 opções, a fileira compacta substitui o anel largo; no toque, tudo fica fora da coluna dos
  botões. O seletor fica travado ao menos 0,35 s e só espera soltar o que estava apertado na hora da morte
  (`snapshotHeld`; destrava sozinho em 1,5 s): antes, a seta segurada para girar caía no seletor. A arma destacada é a
  que nasce (sem escolha, a padrão da sim; antes o destaque partia do índice 0 e o boneco nascia com outra). A faixa
  diz "· NA CABEÇA" e a barra do renascer esvazia. O aliado caído no Zombies e no Royale fica em `perigo`, piscando a
  2,5 Hz, a qualquer distância e preso na borda.
- **Royale:** o aviso da ZONA fica entre as faixas de cima e de baixo (cobria a vida e a munição) e aparece também perto
  da borda; o relógio ganhou rótulo ("FECHA EM" / "FECHANDO"); "Kits" virou "Kits de cura".
- **Granada:** os pontos do arco ficaram maiores, com contorno, e com a marca de onde ela cai.
- **Fim e resultado:** a faixa do fim (VITÓRIA!/DERROTA/EMPATE/"Fulano venceu") é por vista e tira a retícula, a
  munição e as dicas; offline e fora do Aquário, a sim anda a 0,35× por 0,8 s pelo mesmo caminho da câmera lenta do
  dono (AM9; depois de `ended` não há mais dano: o resultado, o golden e o replay não mudam). O resultado fica travado e
  esmaecido por 0,5 s (pular ou agachar na hora pulava o resultado); o B leva ao Sair; as linhas entram em cascata de
  40 ms; os 3 números contam em 0,4 s; o MVP fica em âmbar quando é você; o placar diz "Seu time" quando todos os
  jogadores locais estão no mesmo time; a arma na mão some atrás dele; o "Salvar na Oficina" é compacto, ao lado da
  linha do Nêmesis (também no online).
- **Reduzir efeitos** (`reduceShake` ou `reducedMotion`) desliga pop, escala, batida, pulso, pisca, subida, faixa,
  cascata, contagem e deslize; a trava de 0,5 s do resultado fica (é proteção de entrada).
- **Revisão (Opus):** 2 achados altos (a fileira de baixo do resultado saía da tela com o Nêmesis; a barra de recarga
  ficava cheia ao trocar de arma no meio dela), 5 médios e 8 baixos, corrigidos antes da junção; o layout do resultado
  ganhou um teste com o atlas real em 7 alvos.
- **Contratos** (só acréscimos opcionais): `HudModel` (hitmarker com peso, X de abate e sequências, rastro e vinheta,
  indicadores de dano, recarga e "R recarrega", toque, "+N", faixa do fim, barra do renascer e "na cabeça", aliado
  caído, `deathVeil`), `HudSharedModel.ownTeam/teamBeat/clockLabel`, `KillFeedModel.mine`, `drawHudShared(…, bounds)`,
  `drawCenterNotice`, `drawMatchGo`, `placeOverlay`, `ResultScreenData.mvpIsYou/locked/teamScore`, `DeathState`
  (`headshot`, `armed`). Strings novas: `hud.go`, `hud.streak.*`, `result.scoreTeam`, `hud.royale.clock*`. Nenhum
  golden mudou.

### 23.5 Fase 5: o visual (27/11/2026)

- **O strafe sem patinar** (`render/src/actors/anim/rig.ts`, `motion-config.ts`): acima de `strafeStrideFromUs`..`ToUs`
  (25–45 u/s, smoothstep) o deslocamento lateral entra na passada (fase e amplitude pela velocidade do plano). As
  pernas viram para o rumo até `strafeYawMax` 1,2 rad (era 0,35; `strafeYawLow` 0,35 no passinho), seguidas a
  `strafeYawRate` 10/s, com histerese frente/ré (`FLAG.back`, cos δ ±0,34); o tronco fecha a diferença pelo
  `compensateTorso`. O passinho do goleiro vai a no máximo `shuffleMaxHz` 3 (eram ~6,8 aberturas de quadril por
  segundo no ADAD dos bots). O balanço lateral e a inclinação do tronco só valem na passada de frente (E.2). Pé no
  chão: desliza 0,60 do que o corpo anda (antes 1,0; de frente 0,42). A hitbox vem da pose da tabela e não muda;
  `ANIM_FIELDS` 48 → 49; o hash E.17 do rig (`rig.test.ts`, do render) foi re-gravado.
- **A noite legível** (AM7): `BF_LIGHT_FLOOR` 0,045 × AO × `dark` na `bfSceneLight` (`shared/glsl-common.ts`, contrato
  do M1), com `dark` = clamp((0,5 − luminância(uSkyLightColor) × uSkyStrength) × 5; 0; 1) (noite 1, entardecer ~0,6,
  dia 0: de dia a conta é a de antes); e `ACTOR_SKY_FLOOR` 0,3 (`actors/layout.ts`) no céu dos bonecos, da arma na mão,
  do desmonte e do viewmodel. Pretos puros (≤ 2/255): celeiro da Fazenda 27,9% → 0,3%, casa 4,7% → 0,1%; o Construto
  de dia igual.
- **A sombra-blob das props e do chão** (`actors/blob-shadows.ts`, `actor-pass.ts`): a malha "sombra-blob" leva um
  prefixo estático com uma sombra por prop com `MODEL_FLAG.blobShadow` (a flag existia e o render não a usava),
  refeito no `setMap`/`setModels`, até 2048; cada disco encolhe até assentar no chão (`fitBlobToGround`: 8 pontos da
  borda, frações 1/0,75/0,55; nenhuma assenta, sem disco). Por vista, o uniform `uBlobMaxDist` (programa 5) apaga os
  discos de prop além do grupo mais perto que o teto de draw calls cortou (sem ele, a sombra ficava sem a prop).
  Depois vêm a dos bonecos e a dos itens do buffer de projéteis com a flag, no centro da pegada e no tamanho dela (piso
  0,3 m), sem a arma da parede e a da Caixa Misteriosa (`ProjectileBuffer.noShadow`). Zero draw a mais. O disco ganhou
  miolo cheio até 55% do raio e borda em 2 degraus: na rampa antiga o pé cobria o que escurecia, e a sombra dos próprios
  bonecos quase não aparecia. Flag nos modelos de `assets-src/models` (armas, pickups, pinheiro, jipe, gerador, tenda…)
  e o `.bfmodel` regenerado.
- **A explosão com peso** (`fx/fx-pass.ts`, `scene/visual-fx.ts`): marca chamuscada de 0,7·raio (1–2,8 m; a forma da
  mancha de tinta na cor do chão a 32%, 20 s no anel de marcas) se há chão sólido a até 0,6·raio, um anel de 10
  baforadas na cor do chão, e o clarão das vistas com ganho 1 segurando 150 ms × a contribuição da vista (`VISUAL_FX`);
  a gosma do Chonker clareia como um tiro. Com "Reduzir efeitos", no máximo 3 clarões por segundo por vista (também os
  do tiro).
- **O pó do chão** (`FX_KIND.dust`, `pushDust`): 4–6 cubinhos na cor do texel do topo do bloco embaixo e uma
  nuvenzinha, sem marca, no pouso acima de 6 m/s de queda; no deslize, só a nuvem e 1 cubinho a cada 0,1 s (0,2 s com
  "Reduzir efeitos").
- **O headshot que se vê** (`FxDeath.headshot` no `data[13]` do pedido `death`, `figure-corpses.ts`): a cabeça sobe
  +4 m/s e gira o dobro, com 14 confetes saindo dela (GDD §5.5).
- **O aquecimento que desenha e a cortina** (`shared/warm-twins.ts`, `scene/curtain.ts`): cada malha ganha no
  aquecimento um gêmeo de 1 instância válida na frente da câmera (o mesmo material: nenhum programa novo), que gera
  fragmento de verdade (o aquecimento antigo desenhava um ponto degenerado) e é descartado no mesmo `warmup()`. Na
  entrada da partida, uma pré-rodada de 20 quadros ou 0,5 s de jogo (o que vier antes) desenha sem dar passo na sim
  (fora do online), atrás de uma cortina preta que sai em 0,3 s (instantânea com "Reduzir efeitos"); `Curtain.done`
  libera o `readyForPrint` e o `whenReady`. O item 15 do T0 conta os quadros da pré-rodada e separa as travadas dela
  (`travadas_cortina`, também no relatório do bench). Sem ganho mensurável no PC carregado: a travada do 1º uso
  continua, mas atrás do preto; medir no console.
- **O Meu Bobo vivo** (`scene/wardrobe.ts`): o manequim do vestiário tem entidade própria (`WARDROBE.entity`): respira,
  pisca e dá o passinho no giro; a cada troca de peça as partes caem e encaixam em 0,4 s. Os manequins da entidade 0
  (prints, testes) continuam congelados.
- **Revisão (Opus):** 1 achado alto (a pré-rodada quebrava dois testes da cena e cegava a medição das travadas), 3
  médios (prints e smoke dentro da cortina, sombras fantasmas das props cortadas, armas da parede com sombra no chão) e
  6 baixos, corrigidos antes da junção. O bloom falso nas luzes ficou de fora.
- **Contratos:** `FX_KIND.dust` e `pushDust(…, slide)`, `FxDeath.headshot`, `FigureCorpseSpec.headPop`,
  `ProjectileBuffer.noShadow`, `ParticleUniforms.uBlobMaxDist`, `startupMs.curtainStalls?`, o `BF_LIGHT_FLOOR` na
  `bfSceneLight`, os campos novos do `FigureMotionConfig`. Primeira partida 975,1 KB de 1.000 (com as fases 1 e 6).
  Nenhum golden mudou.

### 23.3 Fase 3: os menus e o fluxo (27/11/2026)

- **Um destaque por tela** (AM2): o primário sem foco é a chapa com contorno e texto âmbar (`ui/src/draw.ts`); só o
  foco é cheio (os prints mostravam dois destaques ao mesmo tempo).
- **Entradas secas** (`game/src/menu-entry.ts`): a tela nova sobe 8→0 px (× a escala da UI) e aparece em 150 ms
  (`fadeCommands`, §23 fase 0), sem o fundo que cobre o alvo (a tela não pisca); instantânea com `reduceShake` ou
  `reducedMotion`. O `game.ts` aplica no `presentMenu`; a `match.ts`, em cada página da pausa.
- **Pausa:** o Sair em dois apertos (`createQuitGuard`, `pause.ts`; "Aperte de novo para sair." em vermelho; outra
  ação, o voltar ou o foco saindo desarmam; vale no host, no cliente e no Aquário); o Esc numa página volta um nível, o
  + fecha tudo.
- **Loading:** o mapa da receita (no Meu Bobo, "MEU BOBO") e o resumo desde o quadro do chunk; as etapas com ms só no
  bench ou com o F2; 12 dicas (`loading.tip.N` na tabela extra, `loadingTipIndex` por hash da semente, trocam a cada
  5 s, nunca cruas).
- **Toda tecla responde:** "Abrindo…" no título enquanto chega o pedaço dos editores ou do Online, e nos Modos só pelos
  editores; "Sem conexão: tente de novo." com o `ui-erro` (o som existia e nunca tocava); o `ui-erro` a 35% na borda do
  D-pad, uma vez por aperto; o começar com o `recarga-poe` a 0,8; o P1–P4 entrando no sofá com o `ui-confirmar` a
  1/1,12/1,26/1,41. O +/Start começa a Rápida, a Personalizada e o Surpreenda-me (não o resultado); com o sofá, só o do
  P1 (`startButtonHeld`, `game/src/menu-memory.ts`).
- **Memória da sessão:** o foco no card da última partida (`modesCardFor`, `moreCardFor`), a aba dos Ajustes, o
  rascunho da Personalizada aberta pelos Modos (`createCustomDraft`: só guarda com mexida na receita ou na aba; qualquer
  partida começada limpa); a Oficina escolhe o bot com o foco; o Surpreenda-me volta para onde abriu (os Modos ou o
  lobby do Switch). Nada vai para o disco.
- **Nomes** (AM3): "Personalizada" no card, no botão da Partida Rápida (era "Mais regras"), no título da tela (era
  "Partida personalizada") e no resultado (era "Mudar regras"); "Oficina" no título, no lobby e nas chamadas (o botão
  era "Laboratório"); "Laboratório" é só o editor do bot; "Reduzir efeitos" (AM1; o campo do save continua
  `reduceShake`).
- **Mais modos:** a linha de ajuda com o nome e o resumo do card com o foco ("N bobos" no Infection e no Juggernaut) e o
  que o Aquário faz; no toque, os cards sem descrição (`bare`); o vão do card até a descrição foi para 11/12 px de
  referência (o foco encostava no texto).
- **Fortaleza: \<mapa\>** (`fortressName`) nos recentes, na Personalizada e no Surpreenda-me; o Royale Grande no
  Surpreenda-me com peso 1 só onde o perfil aceita (no fim da lista: os códigos `BFR1-` antigos decodificam igual), e o
  código dele fora do PC diz "Este modo só roda no PC."; a linha Modo da Personalizada usa `mode.short.<modo>` (aberta
  pelo Training dizia "Times").
- **Logo em blocos** (#43, AM8; `ui/src/screens/logo.ts`): o mesmo do splash (o teste confere bloco a bloco com o SVG
  do `index.html`), 5×7 blocos de 12 px de referência com bisel de 1/8 do bloco e a faixa laranja das placas, ~1.100
  retângulos por quadro numa draw call, sem textura. No Switch o título não aparece (vai ao lobby).
- **Link recebido com o jogo aberto:** o `hashchange` da web chama `GameHandle.receiveLink`; a "Partida recebida" abre
  na volta ao título.
- **Revisão (Opus):** nenhum achado alto; 2 médios (o + de qualquer controle começava a partida no sofá; o rascunho da
  Personalizada guardado sem mudança) e 8 baixos, mais 2 defeitos de antes (as telas de edição puxavam o jogador de
  outra tela quando o pedaço chegava; o Surpreenda-me do lobby voltava aos Modos), corrigidos antes da junção.
- **Contratos:** `GameHandle.receiveLink`; `LoadingModel.summary/details` e o `tipKey` começando em `null`;
  `TitleState.opening?`, `ModesState.note?/help?/bare?`, `PauseState.quitArmed?`; o `MenuSound` `'edge'` e o
  `playUiSound(…, scale, rate)`. Custo: menu 337,3 KB (+2,3), primeira partida 966,7 KB. Nenhum golden mudou.

### 23.7 Fase 7a: os bots percebem e miram como gente (27/11/2026)

- **Onde:** a lógica nova fica em `packages/ai/src/senses.ts` (percepção) e `packages/ai/src/aim-feel.ts` (mira); o
  `soldier.ts` só faz a cola. Os números ficam em `AI_FEEL` (`config.ts`).
- **Proteção de spawn:** o corpo com `F.spawnProtected` não entra como candidato nem segue como alvo (a sim zera o dano
  dele; antes o bot gastava a reação nele e, quando a proteção caía, já estava mirado). É por isso que a precisão do
  robô de balanceamento subiu: antes os dois atiravam um no outro nos 1,5 s de proteção.
- **O alvo também pelo cone:** o alvo atual precisa do cone (`rules.visionDeg`) ou do alerta de dano, e do alcance
  (antes era visto em 360°, sem alcance); colado (menos de 2 m), basta sentir; o zumbi-alvo, a até 4 m. Sumiu por mais
  de 0,35 s: voltar custa 50% da reação, ou 25% segurando o ângulo com o alvo a até 10° da mira. A memória de 3 s conta
  do último tick em que ele foi visto (`targetSeenTick`).
- **A reação varia e aparece:** × (1 + 0,15·N(0,1)) presa em 0,7–1,5, e × 1,4 fora dos 60% centrais do cone. Durante a
  reação o bot gira a 30%, sem andar, correr, pular, ADS nem atirar (inclusive o gatilho da personalidade; a granada que
  o Kamikaze já cozinha segue na mão). O pulinho de esquiva do Suado e do Tryhard foi para a recarga.
- **O olhar:** ferido há pouco e sem alvo, olha para de onde veio o dano. Com pista a até 30 m e a até 100° do rumo,
  olha para ela na altura do olho e ainda corre com ela a até 60° do rumo. Com `orderHold` (parado por uma ordem de
  seguir ou cobrir), o `travel` não gira para a ameaça nem para a pista.
- **O mato** (GDD §4.4.1): candidato novo no capim alto ou no arbusto (pelos ids de conteúdo; vale a célula dos pés ou
  a de cima, porque a planta tem uma célula de altura) é notado a 50% do alcance; agachado, a 25% com teto de 12 m;
  normal a menos de 3 m ou tendo atirado há até 1 s. Sem raio.
- **O vidro:** um raio com `blocksBullets` até o ponto mirado, na aquisição e a cada 0,5 s. Só o que deixa ver e tapa a
  bala (bloco ou prop sem `blocksSight`: o vidro) faz o bot andar pela pista em vez de atirar. Se bate em algo opaco (o
  muro baixo na frente do tronco), testa a cabeça (+1 raio) e passa a mirar nela; se nada passa, briga como antes. Com
  a faca na mão, nunca contorna.
- **A mira:** erro Ornstein-Uhlenbeck (passo de 0,1 s, ρ 0,7, a escala de antes) e a velocidade estimada do alvo com
  τ = 0,3·reação, com a mira em pos − (v − v̂)·τ: trocar de lado no strafe faz o bot errar atrás e corrigir. Os
  adiantamentos de projétil usam v̂.
- **Revidar quem bate (`targetSwitchS`):** dano de outro inimigo mais perto que o alvo e com linha de visão (até 2
  raios, no máximo a cada 0,5 s) troca para ele com a reação de troca e o erro inicial 2×.
- **Rajadas (`triggerHold`):** arma automática acima de 12 m dá 3 + 10·`triggerHold` tiros e pausa de 0,15–0,3 s.
- **Sem fila indiana:** a pista ganha um desvio lateral de 1,5–3 m pelo índice (no máximo metade da distância), refeito
  quando a pista anda mais de 2 m; sem rota até o ponto desviado, vai ao exato; "chegou" vale perto do ponto desviado
  ou, no mesmo andar (`arriveDy`), perto do ponto da pista.
- **O passeio que vai ao tiroteio (N1+):** no lugar do nó ao acaso, com 50% de chance, um nó a até ±10 m de quem atirou
  nos últimos 2 s, entre o raio de audição de tiro e 120 m × `hearing` (é o som, não wallhack).
- **Os níveis fáceis:** o Pela vibe e o De boa sorteiam a primária sem foguete e com 5% de sniper
  (`BOT_PRIMARY_WEIGHTS_EASY`); o N0 ouve tiro até 25 m e nenhum passo.
- **O Laboratório vale:** `visionDeg`, `visionRange` (até 1×: o alcance da partida já é o teto da plataforma, regra
  19), `hearing` × os raios de audição, `knowledge: 'area'` (a pista do inimigo mais perto ±15 m a cada 10 s) e
  `'wallhack'` (vê sem raio; só bot do Laboratório: nenhum bot de fábrica usa). Os valores padrão dão a percepção de
  antes.
- **O bot devolvido:** `SoldierBrain.restart()` faz o reinício do renascer no bot que volta para a IA (chamado pelo
  `setHumanControlled(c, false)` do `director.ts`: Aquário e sofá).
- **Custo:** a bala, 1 raio por aquisição + 2/s com alvo à vista (+1 quando bate em algo opaco); o revide, até 4/s; o
  resto, 0. No golden do M1 foram 35,5 → 34,0 raios por bot por segundo; a IA do `bench:sim` ficou ~3–15% mais cara
  por tick (medir no Switch).
- **Balance** (`npm run balance`, semente 42; K/D e precisão): Pela vibe 0,05 / 11,9%, De boa 0,40 / 25,7%, Normal
  1,03 / 44,1%, Suado 2,75 / 68,9%, Tryhard 12,64 / 93,5%; a ordem continua estritamente crescente.
- **Revisão (Opus):** 1 achado alto (o raio da bala desligava o combate atrás de qualquer cobertura baixa, não só do
  vidro: 3 tiros contra 48 atrás de um muro de 1 m), 1 médio (a junção com a 7b) e 6 baixos, corrigidos antes da
  junção. Testes ajustados com o motivo no comentário (`spawnProtectionS: 0` nos que medem outra coisa, as barricadas
  de 7 para 9 s pela reação).
- **Contratos:** nenhum mudou. Exports novos do `@boboforces/ai`: `AI_FEEL`, `BOT_PRIMARY_WEIGHTS_EASY`,
  `easyBotRef`, o `easy` opcional de `botPrimary`, `SoldierBrain.restart()` e `orderHold`. Os 20 goldens com soldados
  mudaram (re-gravados por cima da fase 6).

### 23.9 Os mips gerados no carregamento (28/11/2026)

Com as fases 3 e 7a, a primeira partida da web chegou a 999,1 KB de 1.000 (o teto do `size-check`, `tecnico.md`
§16.4), e a 7b passava dele. O M10 tinha deixado anotado o recurso para quando o teto apertasse (§21.7): gerar os mips
no carregamento.

- **O que mudou:** os níveis 1..n−1 dos 2 texture arrays saem do nível 0 no loading, e não mais de um
  `<base>.mips.png`. O código está em `format/src/layer-mips.ts`; quem chama é o `assembleTextureArray`
  (`render/src/texture-assets.ts`) quando a tira chega sem mips, com um rascunho por array (`createLayerMipScratch`).
  Como é antes da GPU, vale para a rota array e para o plano B atlas, na web e no Switch. O texgen e o modelgen não
  gravam mais o `.mips.png`; os 3 arquivos saíram do `runtime-assets.json`, do build da web, do service worker e do
  RomFS (73 assets). A folha de contato do texgen usa o mesmo código.
- **Dois filtros, um por ferramenta** (`LAYER_MIP_FILTER[source]`), byte a byte iguais aos arquivos de antes (conferido
  nas 166 camadas antes de apagá-los; o teste `layer-mips.test.ts` guarda o código antigo como referência): `linear`
  (texgen: média da área 2^k em luz linear; a cutout preserva a cobertura com a ordem de Bayer) e `premultiplied`
  (modelgen: caixa 2×2 em cascata em double; a cutout escolhe o limiar que mais aproxima a cobertura).
- **As contas exatas que barateiam:** somas inteiras em cascata no `linear`; ordenação nativa do typed array com chave
  empacotada; linear→sRGB por faixas; histograma do limiar; o nível 1 do `premultiplied` direto dos bytes. A tabela
  sRGB→linear com `**` fica a mais de 1e−4 milionésimo da borda de arredondamento: qualquer V8 dá a mesma.
- **O ganho:** primeira partida 992,1 → 935,9 KB (texturas 88,6 → 30,4 KB; o chunk da cena +2,0 KB).
- **O custo:** sem JIT (`node --jitless`, aproximação do Switch), a etapa de texturas passou de ~1,5 para ~62 ms, mas a
  decodificação das tiras caiu de ~208 para ~128 ms (−19 ms no total); no Edge, `texturas` 19–26 → 37–44 ms e `assets`
  225–243 → 199–204 ms (o loading empata). Medir no console.
- **Contratos:** `TextureStrip.mips` opcional (ausente = gerar); `textureStripPaths` sem `mips`; o comentário do
  `layers@1` (o `mipLevels` são os níveis da cadeia). Nenhum golden mudou.

### 23.8 Fase 7b: os bots em grupo, os zumbis e o spawn (28/11/2026)

- **O índice de lugares no loading** (`ai/src/levels.ts` `prepareNavLevels`; `game/src/scene/load.ts`, a etapa `aiIndex`
  depois da navegação, em `LoadingTimes.aiIndex` e na linha 13 do Teste Zero como `indice_ia`): o `NavLevels` montava no
  1º tick. O loading monta com a navegação e a área jogável e guarda num `WeakMap` por navegação; o `bind` do 1º tick
  só copia as referências. É o mesmo índice (o `levels.test.ts` confere arrays e hash iguais com e sem ele); sem IA (o
  amigo online, o provador), a etapa é pulada. 1º tick: Construto ~21 → 9,6 ms (índice de 11–12 ms no loading); Royale
  Grande 85–136 → 17–18 ms (57–61 ms no loading).
- **Aliados em vaga** (`ai/src/group.ts`; `persona.ts`, `orders.ts`, `context.ts`; constantes em
  `ai/src/config-group.ts`): o Vem comigo, o Me cobre e o Suporte vão a uma vaga atrás do líder (antes, todos ao mesmo
  ponto 1,8 m atrás pelo yaw: quando o humano olhava para trás o ponto ia para a frente dele). "Atrás" é pelo rumo do
  líder (`AiContext.heading`), que gira no máximo 180°/s até o do movimento (acima de 1,5 m/s) ou, parado há 0,5 s, até
  o yaw dele: quem entra, para e vira para a porta fica com os seguidores nas costas, e o A/D não troca o lado das
  vagas. A vaga sai da ordem do seguidor: +40°, −40°, +80°, −80° a 2,5 m (Me cobre 1,6 m), do lado de cá de parede e
  presa num nó do mesmo piso à vista do líder, pelo chão do líder (o último tick no chão; sem nó bom, a anterior).
  Parado, o seguidor olha para fora (yaw do líder + π + setor, varrendo ±20°), com `orderHold` (o `travel` da 7a não
  gira por cima).
- **Os zumbis cercam** (`zombie.ts` `ringSteer`): a menos de 4 m, vaga no anel de 0,9 m no ângulo de chegada +
  ((índice % 5) − 2)·0,45 rad, fixo por alvo até ele passar para o outro lado. O freio nos últimos 0,3 m só vale com o
  alvo abaixo de 0,5 m/s (na revisão, o freio deixava o zumbi fora do `attackM` de quem recua: 0 golpes contra 12).
  Atrás de quem anda, o espalhamento lateral foi de 2,29 para 3,39 m e o arco de 95° para 127°.
- **O spawn do FFA perto da ação** (AM5; `sim/src/systems/life.ts`, `MATCH_DEFAULTS.ffaSpawnIdealDistM` = 35): entre os
  seguros (> 20 m e sem linha de visão), os 3 com o inimigo mais perto mais próximo de 35 m (antes, os 3 mais longe).
  Sem ponto seguro, como antes.
- **O nascido olha para o lado aberto** (`sim/src/spawn-facing.ts`, no `simMapFromMarkers`, uma vez por mapa, sem mudar
  o ponto; `SPAWN_FACING` em `sim/src/config/rules.ts`): se a vista no rumo do marcador ou a ±22,5° acaba a menos de
  4 m (pelo que tapa a vista), o yaw vira o rumo mais aberto de 16; vale também para as casas dos times sem ponto do
  Sandbox. Viram 10/28 spawns do Construto, 16/28 do Ringue, 14/36 do Porto, 16/28 do Canteiro e poucos nos outros.
- **A comemoração** (`persona.ts`, `AI_CELEBRATE`): só o Palhaço, depois do abate e sem alvo à vista, com chance
  bobeira·0,5; por 0,4 s, parado, um pulinho ou um giro (pelo tick e pelo bot), recarregando; nunca agacha.
- **O Me cobre** (`orders.ts` `coverThreat`): o `AiContext` guarda os 3 últimos que feriram cada bobo; com a ordem
  valendo, o alvo vem primeiro dos que feriram quem mandou nos últimos 3 s e que o bot vê (pelos sentidos da 7a: sem
  proteção de spawn, alcance do bot), fora do cone só até `hearShotM`. Com histerese: o alvo atual fica enquanto é
  atacante e está à vista; outro só toma o lugar a menos de 70% da distância.
- **Os bots repetidos ganham número** (`game/src/scene/death.ts` `numberRepeatedBots`): "Chill Bob 2"… (antes, sete
  "Chill Bob" no feed), também quando um humano da sala tem o nome, cortado para caber em `BOT_RANGES.nameMaxLength`.
  Só da receita e dos nomes da sala: igual no host e no amigo; fora da sim e do hash. O Nêmesis guarda o nome base.
- **A Estação Lunar:** os bots escolhem o deque da antena, mas caem da rampa de 2 m (1:1, sem corrimão lateral) quando
  brigam ou cortam a curva; quem chega em 90 s depende da semente. Fica como pendência do mapa.
- **Revisão (Opus):** 1 achado alto (o freio do cerco), 2 médios (as vagas na linha de tiro do líder parado; o Me cobre
  sem histerese) e 5 baixos, corrigidos antes da junção. O caído da Fortaleza na Fazenda usa as sementes 1, 3 e 4 (em 8
  sementes o gerador cai primeiro em 2).
- **Contratos:** `LoadingTimes.aiIndex`, a fase `'aiIndex'` do loader, `prepareNavLevels`/`PlaceArea`/`coverThreat`
  exportados, `MATCH_DEFAULTS.ffaSpawnIdealDistM`; o config morto das ordens e da dancinha saiu. Os goldens (19 de 21)
  foram re-gravados sobre a 7a e a fase 6; o TDM na Base Bobo não mudou.

### 23.10 Os consertos achados nos prints (28/11/2026)

As capturas da rodada 36, num Edge headless de verdade, acharam seis defeitos visíveis:

- **A lente limpa** (`render/src/fx/fx-pass.ts`, `actors/actor-pass.ts`, `actors/shader.ts`, `fx/shader.ts`): quando o
  próprio jogador levava headshot, a câmera da morte (no olho da vítima) enchia a tela de confete gigante e de blocos
  do desmonte. O desmonte, os cubinhos e o confete de quem é uma vista local levam a vista dela
  (`FxDeath.ownerSlot` no `data[14]`, `pushActorImpact(…, ownerSlot)` no `data[8]`) e somem na câmera da morte dela; as
  outras vistas veem. Os VFX do mundo a menos de 0,6 m da câmera somem (`uNearCut` nos programas 4 e 5; nem o material
  dos atores nem o clarão do viewmodel). Sem programa novo.
- **O aliado colado na câmera:** um aliado colado no jogador virava um bloco grande na vista (no nascer do Construto).
  Por vista, outro boneco com a origem de um osso ou a arma na mão a menos de 0,8 m da câmera some com a arma
  (`uNearHide0/1`, até 2 por vista); o da própria vista continua (a 3ª pessoa).
- **O pente da recarga** (`dropMagazine`, `VIEW_FEEL.magScreen*`): nascia no soquete `mag`, atrás do viewmodel, que é
  desenhado por cima do mundo, e não aparecia. O soquete é projetado pela câmera do viewmodel e levado, na tela, para a
  esquerda da arma e logo abaixo da mira; o cubinho de 6 cm nasce ali a 0,9 m pela câmera do mundo e cai por ~0,3 s.
- **A faixa do fim do Zombies solo** dizia "CAÍRAM NA ONDA 1" e o resultado "Caiu na onda 1": a faixa usa a mesma
  escolha do resultado (`result.zombiesLossSolo` com 1 jogador).
- **O "R recarrega" quase nunca aparecia:** a sim recarrega sozinha o pente vazio, então "pente vazio sem recarregar"
  só valia por instantes. Agora aparece com o pente a ≤ 25%, reserva, sem recarregar e 0,6 s sem atirar, uma vez por
  pente (`reloadPrompt` em `hud-feel.ts`).
- **O marcador sobre a contagem:** o chevron de um aliado aparecia pela plaquinha da contagem (70%): a caixa da contagem
  e do "VALENDO!" foi a 95%.
- **De quebra:** com aliados Pela vibe ou De boa (o padrão da Partida Rápida), o "Vem comigo" respondia "nenhum bot
  obedeceu" sem dizer por quê; agora diz que esses níveis não seguem ordens (`OrderAnswer.lowLevel`, só um contador na
  resposta: a decisão dos bots e o RNG não mudam).

### 23.11 Fechamento do M12 (28/11/2026)

- **O que entrou:** o refino que o Erick pediu (#85), sem modo, mapa ou arma novos: a câmera e a arma na mão (§23.1),
  a HUD (§23.2), os menus e o fluxo (§23.3), o som (§23.4), o visual (§23.5), a mira, o toque e o movimento (§23.6), os
  bots que percebem e miram (§23.7) e os bots em grupo, os zumbis e o spawn (§23.8); os mips das texturas gerados no
  carregamento para caber no teto da primeira partida (§23.9) e os consertos achados nos prints (§23.10).
- **Como andou (#82):** um levantamento com 9 agentes (8 lendo o código por área, 1 jogando no Edge headless, no mudo)
  deu ~130 candidatos; o plano juntou os que mudavam a sensação por pouco custo em 8 frentes, cada uma num agente com o
  próprio worktree. A primeira noite parou no limite de uso com as frentes pela metade; elas retomaram do ponto salvo.
  Uma revisão do Opus por frente, com os achados de volta à própria frente; os altos: o degrau que dava tranco duplo no
  cliente online, a fileira do resultado fora da tela, a barra de recarga presa, a pré-rodada da cortina que quebrava
  testes e cegava a medição, o freio do cerco que deixava o zumbi sem alcançar quem recua e o raio da bala que desligava
  o combate atrás de muro baixo. A junção foi na ordem 1, 6, 4, 2, 5, 3, 7a, os mips, 7b; dois choques (o campo `feel`
  das fases 1 e 2; o `acquire` e o giro duplo das fases 7a e 7b) foram resolvidos pelas próprias frentes, juntando o
  main no ramo delas. Com a 7a, a primeira partida chegou a 999,1 KB de 1.000 e a 7b passava: o recurso anotado no M10
  (gerar os mips no carregamento) virou a frente extra §23.9 e abriu 56 KB.
- **O playtest achou o "P1 gira sozinho":** não era o jogo; o Edge headless recebia o mouse do PC pelo pointer lock com
  `unadjustedMovement` (§23.6). Os roteiros headless pedem o lock comum desde então.
- **As versões:** `PROTOCOL_VERSION` 15 e `SNAPSHOT_VERSION` 21 (o deslize no pouso, §23.6), `PREDICT_STATE_SIZE` 23;
  o `.mips.png` deixou de existir (§23.9).
- **Os goldens** (21; todos re-gravados: o deslize no estado, a IA da 7a e da 7b): TDM `732c3e74`, Zombies `117dbb8a`,
  Posto `25d66819`, Domination `b6466aeb`, Gun Game `08bd54ae`, Infection `578196ea`, Juggernaut `b6af71cc`, Chaos
  `d24b9daf`, Paintball `ca9640fd`, Fortress `abdaa211`, Fortress na Fazenda `5a2328d5`, Horda `667a249b`, Jugg Fixo
  `a12f9f08`, TDM na Base Bobo `989b29f8`, BoboStrike `a2f0ff5b`, Royale `f29f520e`, Royale Grande `d4b23254`, Arcade
  `79fcc3a7`, Sandbox `ed886cb6`, armas no mapa `f52131cc`. O `npm run balance` segue em ordem estritamente crescente.
- **O custo:** `PERF.md` §1u (pareado com o M11: no ruído; a IA nova ~+5% no Construto). O menu da web: 338,7 KB de
  350; a primeira partida: 947,2 KB de 1.000. 2.652 testes.
- **Os prints:** a rodada 36 (seções 146 a 151, as perguntas AM1 a AM13), na versão 40 da página das rodadas.
- **Fica para depois:**
  - medir no console a cortina (as travadas atrás do preto), os mips no carregamento (~60 ms num quadro do loading
    sem JIT) e a IA nova;
  - a escuta do som (AM12): nada da fase 4 foi ouvido;
  - o bloom falso nas luzes (§23.5) e a quina de porta (§23.6);
  - o deque da antena da Lua: os bots caem da rampa de 2 m sem corrimão lateral (do mapa);
  - os bots trocando de arma entre vidas (AM6, "Ainda não");
  - o aliado colado na câmera: o caso real não apareceu em print depois do conserto (o caminho foi provado com o
    limiar forçado);
  - os prints que faltaram: "ABATE DUPLO" e "3 SEGUIDOS", a faixa VITÓRIA, o nascer no Ringue.

## 24. M13: mais refino e a reforma dos menus

Plano em `docs/PLANO_M13.md` (#86). As frentes rodam em paralelo, como no M12 (§23); a ordem dos commits é a
de chegada.

### 24.3 O hub de Modos e o briefing (29/11/2026)

- **O catálogo** (`game/src/modes-catalog.ts`, puro): todas as entradas jogáveis em 6 fileiras (`HUB_CATEGORIES`:
  continue, classics, party, survival, create, ready). Cada card de modo tem os mapas, as linhas que valem para ele
  (`BRIEF_ROWS`: map, level, size, minutes), as durações próprias e a receita de série (a da Mais modos ou
  `quickToPreset`: a Partida Rápida virou as linhas de cada modo). `briefRecipe(entrada, linhas, limites)` monta a
  receita, e `cardForRecipe` generaliza o `moreCardFor` e o `modesCardFor`. O Royale Grande só aparece onde o perfil
  aceita, com o chip "Só no PC"; o Bobo Training não tem ASSISTIR nem PERSONALIZAR.
- **O nível que segue:** o nível escolhido num briefing vale para todos os cards de modo na sessão (sem partida, De boa);
  as outras linhas ficam guardadas por card, e uma partida nova, jogada de qualquer lugar, puxa o nível e as linhas do
  card dela. Os cards do Continuar e dos Prontos jogam a receita como foi (os níveis misturados ficam); só um nível
  escolhido no briefing põe todos os bots nele.
- **As telas** (`ui/src/screens/modes-hub.ts` e `briefing.ts`) medem o alvo com as fontes (`hubMetrics`,
  `briefingMetrics`, guardadas por tamanho de tela). Os cards por fileira saem do nome mais largo no piso de texto (6 em
  1280×720, 5 em 640×360); a fileira que não cabe quebra em outra linha; a vitrine é uma árvore à parte, animada por
  `motion.ts` quando o card muda. Um card é um botão do tamanho dele com a miniatura (`mode:<id>`) por cima e a faixa da
  cor da categoria; os nomes longos são cortados com "…". O briefing tem a imagem do mapa a 3× (encolhe se faltar
  lugar), a tira dos mapas, as linhas (LB/RB também trocam o mapa), o resumo, a ajuda da linha com o foco, e VOLTAR ·
  PERSONALIZAR · ASSISTIR · COMEÇAR com o foco no COMEÇAR (o ASSISTIR é o Aquário daquela partida).
- **O fluxo** `createModesHubFlow` (`game/src/modes-hub.ts`, no pedaço `editors`) devolve play/watch/custom/surprise/
  back; o + é do `game` (`start()`). O teto da linha Bots é o do perfil com os assentos do sofá (`ModesHubDeps.seats`).
  A rolagem das fileiras com o dedo ficou de fora (as fileiras quebram em linhas e a coluna rola pelo foco).
- **Revisão (Opus):** 1 achado alto (os cards do Continuar punham todos os bots num nível só, mesmo sem mexer), 5 médios
  (o hub não acompanhava partidas de fora, nomes longos estourando, testes lentos, o treino indo para os recentes pela
  Personalizada, o teto de bots no sofá) e 8 baixos, corrigidos antes da junção.
- **Custo:** o pedaço `editors` +9,4 KB (a primeira partida contava com ele até a fase 9, §24.5). Nenhum golden mudou.

### 24.7 O jogo junto: sofá, Online e Switch (29/11/2026)

- **Onde:** `game/src/scene/couch-seats.ts` (puro, com teste): `seatName`, `nameSeats`, `seatNumbers`, `endSeats`,
  `freeSeatNumber`, `joinHoldProgress`, `drawJoinHold`, `drawSeatBadge`, `drawWeakSignal`, `switchFaceLetter`; no
  `match.ts`, a cola.
- **Nomes pelo assento:** o `controllerNames` numera pelo controlador, que segue o time (`placeHumans`), e o P2 "Contra"
  virava "P3"; agora `names[seatCtrl[k]] = P{seatNum[k]+1}`. Quem entra no meio ou troca de time vira "P{n}"; o boneco
  de um P2–P4 que sai ou troca ganha um nome de bot livre ("Normal Bob 2"…), resolvido no começo, e cada número lembra o
  boneco com que começou (`homeCtrl`): voltar ou trocar de volta o devolve.
- **O sofá lembra:** `LocalSeat.player` leva o número (o P1 é sempre o 0). `Scene.couchSeats()` entrega `EndSeat`
  (dispositivo, número, `padId` e o lado pelo time do boneco na receita, `recipeTeamOf`, não pelo time vivo: o
  infectado não muda de lado). O `leaveScene` grava com `LocalPlayers.place`: o lobby e o "De novo" saem com quem
  terminou a partida.
- **Entrar no meio que se vê:** a barrinha "P3 entrando…" depois de 0,12 s segurando A (enche em 1 s); o aviso central
  "P3 entrou no lugar de Chill Bob 2"; a página Jogadores também na pausa da web (com o P1 fora do toque), com o símbolo
  em cada linha. **Trocar de time** (P2–P4, na pausa; no BoboStrike só na compra; some no FFA, Zombies, Royale, Jugg,
  Infection, Treino e na eliminação do Sandbox). A pausa do P2–P4 abre no Continuar.
- **O perfil das vistas** (`refitViewProfile`): entrar ou sair muda a distância de visão e o teto de detritos para o
  perfil do número novo de vistas.
- **A contagem e o minimapa:** na tela dividida, cada vista mostra o símbolo e "P{n}" na contagem; o minimapa do 3P
  desenha os símbolos por número de jogador, os pontos do Domination, os sítios da Boom Box e as zonas do Royale (sem os
  pontinhos fora da planta).
- **Switch:** `registerStringOverrides` (`ui/text.ts`) passa na frente de todas as tabelas; a casca registra
  `STRINGS_SWITCH_BUTTONS_PT_BR` ("L/R: mira · X: inverte o Y", "B: sai", `bind.pad.*`). A plaquinha da HUD mostra a
  letra no lugar da cruz. O Joy-Con sozinho não senta (`LocalPlayers.refusedPad`) e avisa.
- **Online, a sala:** "Seu nome" no Entrar e "Nome" na sua linha da sala; sons de quem entra e sai; a linha "Rede: X de
  Y relays" (olhada 2 vezes por segundo só com a sala na tela; "procurando os relays…" nos primeiros 5 s); o
  "Compartilhar" pelo `navigator.share` no celular (host e amigo); `#sala=` com o jogo aberto abre o Entrar.
- **Os relays:** o `net.json` e a cópia embutida ficam com 9 (fora `0x-nostr-relay.fly.dev`, que não abre, e
  `nostr-pub.wellorder.net`, que responde 503; os 9 conferidos com evento assinado de ida e volta). `idleRelays()` (na
  estratégia vendorizada) desliga os relays 2 s depois da última sala e o `resumeRelayReconnection()` os acorda na
  próxima.
- **Protocolo 16:** `REJECT_REASON.playing`. O amigo que chega com a sala jogando fica `busy` e pede de novo a cada 3 s,
  até 3 min, pela mesma conexão (`LobbyClient.retry`: só o oi outra vez, sem par WebRTC novo nem eventos nos relays).
- **Online, a partida:** "Sem sinal do host: esperando a conexão…" quando não veio o aviso do host; `createLoadGate`: o
  host não roda ticks até a 1ª entrada de cada amigo (teto de 15 s; quem não carregou começa com um bot no lugar e a 1ª
  entrada devolve a vaga), com "Esperando {nome} carregar…" e "Esperando o host…"; o ping pelo `inputSeq` devolvido
  (anel próprio de 512, "Ping N ms" na pausa e o sinal fraco abaixo da plaquinha de ABATES acima de 200 ms); o amigo
  volta sozinho do resultado em 12 s, ou quando o host reabre a sala.
- **Revisão (Opus):** nenhum achado alto; 5 médios (o retry que reabria a sala inteira a cada 3 s, o lado do infectado,
  dois "P2" depois de trocar de time, a troca de time no Strike para voltar a jogar morto, o amigo parado 60 s no
  spawn) e 8 baixos, corrigidos antes da junção.
- **Contratos:** `LocalSeat.player?`, `EndSeat`, `Scene.couchSeats?()`, `LocalPlayers.place()`/`refusedPad`,
  `SceneDriver.waitingFor/waitingHost`, `OnlineHostLink.loading?(out)`, `OnlineNetStats.pingMs?`, `LobbyClient.retry()`,
  `ClientNetStats.pingMs`, `idleRelays()`, `registerStringOverrides`, campos opcionais nas telas. `PROTOCOL_VERSION` 16.
  Nenhum golden mudou.

### 24.4 A casa, o loading e o sofá (29/11/2026)

- **A casa** (`ui/src/screens/title.ts`, medidas em `TITLE_HOME`: coluna de 608 + 36 + vitrine de 508 = os 1152 de
  largura útil de todo alvo). Quando ela não cabe (`titleFits`: menos de 1152×620 de referência, como no Tamanho da
  interface ×1,3 ou com safe area), fica compacta (`TitleState.compact`): sem a vitrine e com o logo pela metade. Abaixo
  de ×1, a escala da casa não desce de onde o piso de 13 px passaria de 26 de referência (`titleUserScale`; o `game`
  monta a casa no quadro de `TitleHome.frame`).
- **O JOGAR** é uma linha de opção (valor = o nome em caixa alta, área de 400; o que não cabe entre as setas é cortado
  com "…": `fitWidth` no `layout.ts`, também para `TextNode.maxWidth`; com uma partida só, sem setas: `valueOnly`) que
  anda pelas 5 últimas (`TitleState.recent`, `recentIndex`; o `game` trata `play` com `delta` ±1 como passo e com 0 como
  jogar; jogar por outro caminho volta o índice a 0).
- **A vitrine** (o último nó da árvore, a cauda da DrawList) mostra o que o foco aponta: a partida (`mode:<card>` a 3×,
  categoria `icon:<id>` + `category.<id>`, nome, frase, chips com teto na largura dela), o destino
  (`dest:sofa|online|oficina|meu-bobo`, com `title.pitch.*`) ou o giro do SURPREENDA-ME (a cada 140 ms, `spinTitle`
  troca só o id das miniaturas nos nós já montados, sem refazer a árvore; parado com Reduzir efeitos); quando
  `titleShowcaseKey` muda, `TitleHome.fadeVitrine` refaz a entrada de 150 ms/8 px só nela.
- **Os cards** MODOS (mosaico 2×2, "17 modos / em 5 fileiras", os 4 ícones) e SURPREENDA-ME (3 janelinhas, "?" na do
  meio) são um botão sem texto do tamanho do card com o conteúdo por cima. Canto MEU BOBO · AJUSTES (↑ do JOGAR; ↓
  volta), TESTES/SAIR só com itens da casca (2ª linha). O TESTES sai da web (AN4): `TITLE_ACTION.vitrine =
  'test:vitrine'` fica para Ajustes › Sobre.
- **A cola** mora em `game/src/title-home.ts`: `homeCard` (receita → card), `homeCategory`, `homeName` (o do preset; o
  "Modo: Variante" que repete o card fica com o card), `homeSummary` (começa pelo card; 2º time vazio = "N bobos";
  Training = "1 jogador"), `presetChips` (`presets-ui.ts`), `HOME_MOSAIC`/`HOME_POOL`, `MAP_FACTS` (área jogável dos 12
  mapas, à noite base/farm/moonbase), `TitleHome.recents` (as últimas que o aparelho roda e as vistas delas, refeitas
  só quando a lista do save ou `stringsRevision()` muda) e `fillLoading`.
- **O loading** (`ui/src/screens/loading.ts`) ganha a ficha embaixo da barra: a miniatura `map:<id>` (até 4×, 58% da
  largura, encolhe para a coluna da ficha caber inteira) e, à direita, O MAPA (tamanho, `map.about.<id>`) e o modo (nome
  e frase); o desenho da miniatura chega por `LoadingScreenOptions.sprite`. As dicas têm onde valem (`LOADING_TIPS`:
  `*`, só esses cards, todos menos): `startLoadingTip` sorteia pela semente entre as do modo e `nextLoadingTip` gira pela
  lista dele; o `game` e a cena chamam o mesmo `fillLoading`.
- **O sofá da web e o lobby do Switch** (`ui/src/screens/couch.ts`) trocam a linha PARTIDA por um painel
  (`COUCH_MATCH`: 128 de altura, miniatura 224×112, nome do preset, resumo, ◀ n/N ▶; `CouchState.matchView`; o nome e o
  resumo têm teto até antes do ◀); a web ganha MODOS e PERSONALIZAR (`COUCH_ACTION.custom`), o lobby o logo em blocos
  pela metade (`drawTitleLogo` na caixa `logo`). Cartões 290 → 246. A tabela extra que chega depois refaz o lobby
  (`couchSig = -1`).
- **Revisão (Opus):** 1 achado alto (a casa estourava no Tamanho da interface ×1,3 e encolhia abaixo do piso em ×0,8) e 8
  médios e baixos (◀ ▶ depois de jogar por outro caminho, o corte do nome por letras, a linha do JOGAR e os chips sem
  teto, a estreia fora da lista filtrada, as setas com uma partida só, o giro que refazia a árvore, o lobby sem a tabela
  extra, o painel PARTIDA), corrigidos antes da junção. O sofá da web a ×1,3 ainda passa da tela (os 4 cartões já
  passavam antes).
- **Contratos (aditivos):** `TextNode.maxWidth`, `TitleState.compact`, `titleFits`, `titleUserScale`, `spinTitle`,
  `TITLE_HOME.height`/`textFloor`, `stringsRevision()`. **Custo:** menu da web 338,7 → 343,7 KB. Nenhum golden mudou.

### 24.8 Os editores (29/11/2026)

- **A Personalizada e o Laboratório no pedaço `editors`.** Os controladores saíram do `game.ts` para
  `game/src/custom-flow.ts` e `game/src/lab-flow.ts`, no molde do `createWorkshopFlow`. O `game` só abre a tela e segue o
  que ela devolve (`back`, `start`, `watch`, `test`). O rascunho (`CustomDraft`) guarda a mexida de qualquer origem menos
  a sala do Online; de fora dos Modos, só a receita mexida vira rascunho (vindo dos Modos, `fromModes`, a aba sozinha
  também). O 1º Voltar com mudança avisa (`custom.backAsk`; na sala, `lab.discardAsk`); editando uma partida salva, ele
  diz que só o Salvar grava nela (`custom.editBackAsk`), sem rascunho.
- **A linha Modo** anda pelos 16 cards (`CUSTOM_CARDS`; o Royale Grande só com `CustomLimits.grandeBots`, o teto dele de
  47 bots, que vale no `fitMap`, na linha Quantos e na ficha: `botCap`; na sala do Online, só Times, Todos contra todos,
  Domination, Royale, Zombies e Sandbox: `CustomLimits.room`). Os 5 modos de antes transformam a partida (`switchTo`); os
  outros começam da receita do card com o nível e a visão de agora (`toCard`). Voltando de um card para um dos 5 modos, a
  tela devolve a receita de antes do card (`customFromBase`); `plainOf` tira a escada e a munição do Gun Game. BoboStrike,
  Royale e Jugg Fixo ficam sem as linhas Tempo e Meta (`noLimits`); o Royale, o Infection e o Juggernaut mostram só Bot e
  Quantos. O nome é o do card (`customCardName`), na linha e no começo do resumo, e `mode.short.strike` passou a
  "BoboStrike".
- **A linha "Nível dos bots"** fica depois do Mapa (`LEVEL_ROW`, `withPresetLevel`) e mostra "Misto" quando há mais de
  um nível. Na aba Bots continuam os 5 níveis e os especiais (o nível por time; `CUSTOM_BOTS`); a Horda Armada não se
  achata ao entrar (`toCard` só aplica o nível a cards de um nível só); o time zerado volta no nível da partida.
- **A ficha à direita** (`ui/screens/custom-match.ts`, `CUSTOM_SIDE`: até 328 px, com miniatura de 328×164) traz o
  `SpriteNode` `map:<id>` e as linhas de `game/src/map-card.ts` (`MAP_SIZE_M`, conferido com o `.bfmap`; `NIGHT_MAPS`).
  Com o foco na linha de um bot, mostra o card dele (`customSide`, `wrapSideLines`). Estreita com a tela
  (`customSideWidth`: sai abaixo de 200; ×1,1 = 211, ×1,3 = sem ficha) e quebra as linhas na largura dela.
- **O corte do mapa avisa** (`refitBots`, `custom.mapCut`) e o pedido volta no mapa que cabe (GDD §4.5.1). "Voltar ao
  padrão" por aba (`customReset`) devolve os campos da aba aos do card e leva o foco à última linha dela; a Roleta ligada
  à mão é um modificador (o padrão a desliga). Os modificadores mexidos ganham o quadradinho âmbar (`MOD_ON_SWATCH`
  0xf2b233), e o resumo diz "Ligados: …" (`customModsOn`). No Sandbox, um time por vez (`CustomView`, `editTeam`,
  `rowTeam`). O Domination e o Juggernaut contam "pontos".
- **A Oficina** (`workshop.ts`) ganhou o grupo Partidas (`preset:<nome>`), com Jogar, Editar (com o nome: o Salvar grava
  por cima), Favoritar (até 6), Renomear (`startNameEntry`; aceita × e :, fica no mesmo lugar da lista e dos favoritos,
  `SaveStore.renamePreset`, e corta antes do " 2"), Apagar em 2 apertos e Compartilhar; "+ Novo bot" e "Jogar contra"
  (`versusRecipe`); "Colar código" (só na web); o confirmar que leva o foco à 1ª ação, e LB/RB que pulam de grupo. As
  ações chegam montadas no card (`WorkshopState.actions`, fileiras de 2). A lista esconde o que o aparelho não roda
  (`WorkshopDeps.playable`), mostra o nome do card ("Gun Game") e se refaz na volta da Personalizada (`refresh`).
- **O Laboratório explica cada linha** (`labHelp`, `lab.help.*`) e mostra "N2 · Esperto" (`lab.mind.N`). No esquadrão,
  o Nome ficou sem setas e há a frase `squad.help`. No teclado do jogo (`onscreen-keyboard.ts`): o L segurado repete o
  apagar (24 quadros e depois 1 a cada 4), o + grava e X/Y põem espaço, lidos só no controle do dono dos menus e sem
  alocar (`keyboardButtons`).
- **O Surpreenda-me** lembra o sorteio e os cadeados na sessão; o LB volta até 10 sorteios (`SURPRISE_HISTORY`) e o RB
  rola de novo. O cadeado é o quadradinho âmbar. "Ajustar regras" abre a Personalizada, também na partida recebida
  (`ShareFlowDeps.adjust`).
- **O Meu Bobo** (`scene/wardrobe.ts`): Desfazer com até 20 mudanças por visita (`BOBO_UNDO_MAX`); a câmera da cabeça
  (`WARDROBE.cameraHead`, a 1,3 m e 40°) nas abas Rosto, Cabelo e Acessórios; o giro à mão (analógico direito a 180°/s,
  ou arrasto) e a linha Girar (de 45 em 45; abas Pronto e Roupa) para o D-pad. A pose é calculada a cada quadro para o
  bobo ficar no meio do espaço à esquerda do painel (`wardrobeCameraPose`).
- **Revisão (Opus):** 1 achado alto (o Royale Grande pela linha Modo começava com 41 e não 48) e os médios e baixos (a
  linha Modo que apagava as regras, o nível por time que tinha sumido, a sala com modos que ela não joga, o padrão, o
  Renomear, a Oficina que não se refazia, a ficha larga demais a ×1,3), corrigidos antes da junção. Fica para o Erick:
  no Switch, a partida apagada ou renomeada que veio da pasta `oficina/` volta no próximo boot.
- **Custo:** menu 338,7 → 337,4 KB; primeira partida +8 KB (955,2 sozinha). Nenhum golden mudou.

### 24.1 Os sprites na UI (29/11/2026)

- **O desenho** (`ui/src/sprites.ts`, `paintSprite`): o `SpriteNode` passa a ser desenhado. A miniatura cobre o
  retângulo cortando o excesso no centro (sem distorcer); o ícone (`icon:<categoria>`) sai inteiro e centrado em escala
  inteira. Sem o sprite (página que não chegou ou id que não existe), desenha-se a chapa (`COLORS.chapa`) com o
  `fallback` (o ícone da categoria) a 40% do menor lado, no mesmo retângulo: o layout mede 168×84 (16×16 no ícone) ou
  segue a proporção com um lado só, e a tela não pula quando a miniatura chega. O ícone sai da página se ela chegou;
  senão, da forma em retângulos dos 6 ícones de categoria (`paintCategoryIcon`: `icon:continue` ▶, `classics` mira,
  `party` estrela, `survival` escudo, `create` ✚, `ready` raio; no chunk do menu, +0,2 KB); sem forma, o losango
  (`paintIcon` ◆). O ícone sozinho, como no cabeçalho das fileiras, segue a mesma ordem.
- **O registro e as páginas:** o registro (`setUiSprites`, id → página, UV e tamanho) é um só para o jogo inteiro, como
  o atlas. As páginas (512×256, RGBA) entram no mesmo `TEXTURE_2D_ARRAY` das fontes, depois delas (`withSpritePages` em
  `ui/src/sprite-sheet.ts`; `spriteBase` = camadas de fonte; +512 KB de VRAM por página). O manifesto é o
  `boboforces/thumbs@1` (`format/src/thumbs.ts`: páginas `{ path, width: 512, height: 256 }`, até 8; entradas
  `{ id, page, x, y, w, h }`; ids `prefixo:nome` com o nome do id de conteúdo, maiúsculas e ponto aceitos,
  `mode:gunGame`); a entrada quebrada é descartada com uma linha no log (`onDropped`; o `thumbgen` a trata como erro), e
  formato e páginas quebrados lançam.
- **O shader:** o ramo do sprite no shader da UI usa "sharp bilinear" (`fwidth(vUv)` no topo do `main`, fora dos
  desvios, só no filtro `sharp`; o sprite lê com `textureLod` nível 0; o `ui-batch` manda o tamanho da página em
  `data0.zw`): pixel nítido em qualquer escala com o LINEAR das fontes, nos mesmos 7 programas. A reserva
  `UI_SPRITE_FILTER = 'nearest'` usa `texelFetch`, sem derivada nenhuma, se o Switch reclamar.
- **O carregador** (`game/src/thumbs.ts`, no pedaço `editors`, fora do menu) roda quando esse pedaço chega, logo depois
  do `checkMenuReady`: lê `ui/miniaturas.json` e as páginas por `platform.assets`, decodifica com `decodePng` e chama
  `setUiAtlas` uma vez (a cena recebe pelo `swapRenderer`). Se chegarem com a partida rodando, atlas e registro esperam
  o `leaveScene` (`flush`), para não dar soluço. É tolerante a falta: sem manifesto fica a chapa, e página que falta
  fica vazia com os sprites dela na chapa. O bench pula as miniaturas.
- **Revisão (Opus):** 1 achado alto (o validador recusava os ids reais em camelCase e derrubava o manifesto inteiro) e
  os médios e baixos (os ícones de categoria sem forma, o `fwidth` também na reserva, a leitura do sprite sem
  `textureLod`, o atlas trocado no meio da partida, a promessa sem `catch`), corrigidos antes da junção.
- **Custo:** menu +1,1 KB; o carregador e o validador vão no `editors` (+1,2 KB).

### 24.2 As miniaturas: a captura, as páginas e o orçamento (29/11/2026)

- **O manifesto das tomadas** (`assets-src/ui/miniaturas.ts`, novo): uma tomada por miniatura (`ThumbShot`: id,
  receita sem carimbo e semente, semente, tick, câmera `ThumbPose` na convenção da `MapCamera`, hora do dia, zona do
  Royale, manequins e o grupo de manequins de print), as montadas (`THUMB_COMPOSITES`: `mode:custom` = 4 mapas em 2×2
  com a chave inglesa; `mode:surprise` = 6 modos escurecidos com o "?" âmbar `SURPRISE_GLYPH`), os 6 ícones 16×16
  desenhados por código (`iconPixel`; corpo branco, volume cinza e contorno escuro posto pelo thumbgen, para a UI tingir)
  e as 4 páginas (`THUMB_PAGES`: os modos de dia; o resto dos modos, as montadas e os destinos; os mapas de dia; a noite
  e os ícones; a paleta é por página, então as noturnas ficam juntas). Ids: `mode:<id do card>` como no código
  (camelCase: `warfare.tdm`, `gunGame`, `zombiesFortress`, `royaleGrande`…), `map:<id>`,
  `dest:sofa|online|oficina|meu-bobo`, `icon:<categoria>`.
- **Os ganchos** (`GameDebugApi`, `bench/types.ts`): `setCameraPose(x, y, z, yaw, pitch, fovYDeg, group?)` (a vista 0
  numa pose livre, como uma câmera nomeada; `group` = a câmera `print:*` cujos manequins aparecem) e
  `freezeAtTick(tick, speed = 4)` (`scene/print-freeze.ts`: dá à `FixedStep` exatamente o tempo que falta até o tick,
  então a sim para NELE em qualquer ritmo de quadros; até 16×, limitado pelos 4 passos por quadro). No `game.ts`,
  `GameHandle.playForPrint?(recipe, { spectate, seed })` (joga do título com a semente pedida, no Aquário, sem virar a
  última partida); na web, `__bfDebug.playForPrint` e `__bfDebug.actors()` (os bobos e zumbis vivos: posição, yaw, time,
  flags). A cola no `match.ts` são 3 linhas no passo da sim e os 2 membros do gancho.
- **A captura** (`scripts/miniaturas.ts`, Edge headless SEMPRE mudo pelo `launchEdge`): por tomada, um contexto novo de
  1344×672 (8× a miniatura, 2:1: a redução é a média exata de cada bloco 8×8, sem recorte), o save de quem já jogou e a
  qualidade Alta fixa; joga, congela no tick, esconde HUD e arma, põe hora, zona, manequins e câmera, espera o
  `readyForPrint` e 8 quadros, tira o print (o grande fica em `local/m13/miniaturas/`), reduz na luz linear
  (`downscaleBox`) e grava `assets-src/ui/miniaturas/<kind>-<nome>.png` (o `:` vira `-`: o Windows não aceita) e a trava
  `capturas.json` (o sha-256 do `.bfmap` e da tomada). Ferramentas de afinar: `--varrer de:até:passo` (congela em cada
  tick da faixa e lista os de briga mais quente; `--perto x,z` conta quem está num lugar) e `--explorar` (a vista de
  cima, os bobos vivos e câmeras candidatas: `scripts/miniaturas-camera.ts` lê a grade do `.bfmap` e procura, em volta
  dos duelos, poses com raio livre até o peito e a cabeça de cada bobo; `--foco t<n>` centra num time, o Jugg).
- **As tomadas:** ação real congelada onde a partida mostra o modo (Times, TcT no Porto, Domination, Jugg, Jugg Fixo,
  Chaos com os cabeções, Paintball, Fortaleza, Horda Armada ao entardecer, BoboStrike com a fila na porta, Royale com a
  parede da zona, Royale Grande do alto, Sandbox com as 4 cores, Zombies); encenadas com os manequins do Construto
  onde a partida espalha demais (Gun Game: a escada das armas na vitrine; Infection: 3 infectados contra 3
  sobreviventes; Sofá: 4 bobos das 4 cores; Oficina: a fila `linha:*` com os 8 visuais dos bots de fábrica; Meu Bobo:
  o manequim `densidade`); os mapas numa vista alta de 3/4 que reconhece o lugar, sem neblina.
- **O `tools/thumbgen`** (novo; `npm run thumbgen`, `-- --check` também no `assets:check`, `-- --folha <pasta>`): lê as
  168×84, monta as montadas e os ícones, põe cada miniatura no seu lugar da página 512×256 (3×3; x = 2, 172, 342 e
  y = 0, 86, 172; 2 px entre elas com a borda esticada 1 px para o filtro LINEAR não pegar a vizinha; as bordas da página
  ficam no CLAMP_TO_EDGE), quantiza cada página em 128 cores (o índice 0 transparente, para a volta dos ícones; 127 por
  corte mediano pesado pelo olho e pela população, mais 4 passos de k-médias; sem pontilhado; o pixel repete o índice do
  vizinho quando a cor fica perto, `RUN_SLACK` = 9·9², o que leva as páginas de 186 a 154 KB com PSNR de 32,7 a 34,0
  dB), grava o PNG de paleta (`encodeIndexedPng`, novo no `format`: tipo 3, filtro 0, PLTE e o tRNS só do prefixo com
  alfa) e o manifesto `thumbs@1` (`ui/miniaturas.json`, com o campo a mais `maps`: o hash de cada mapa na captura). O
  `--check` reprova página ou manifesto desatualizado, captura que falta e o `runtime-assets.json` sem as 5 entradas, e
  AVISA da miniatura velha (o mapa ou a tomada mudou depois do print).
- **O orçamento:** grupo `thumbs` "Miniaturas da UI (sob demanda)" no `tools/size-check` (teto 160 KB; `THUMB_FILES`;
  `^assets/ui/miniaturas` em `ON_DEMAND_ASSETS`: fora do menu e da primeira partida, dentro do build inteiro): 36
  miniaturas em 4 páginas, 154,8 KB. O Switch leva as páginas no RomFS pelo `runtime-assets.json` (o `bundle.ts` copia
  tudo dele; RomFS 8,13 MB). As 33 capturas de origem (168×84, RGB) somam ~800 KB no repositório e não vão para o build.
  Nenhum golden mudou.
- **A 2ª passada (29/11/2026):** depois da fase 12, o `--check` acusou 19 miniaturas velhas; recapturadas, e afinadas de
  novo onde a partida andou diferente com o mapa novo (Zombies tick 3990, Horda Armada 1410, Chaos 3180). As que liam
  mal a 168×84 foram refeitas com os bobos de frente ou de 3/4: o Juggernaut mostra o Jugg com a Big Brrt em
  teleobjetiva; o BoboStrike, a Boom Box plantada no sítio B com os atacantes; o TcT foi para o Construto com 16 (as
  vielas do Porto isolam cada bobo); o Jugg Fixo e o Sandbox passaram a ser encenados na vitrine (a partida real os
  espalha demais); o Construto e a Base Bobo ganharam vistas que reconhecem o lugar (o prédio de tijolo com a torre; a
  boca do hangar acesa). O `scripts/miniaturas.ts` ganhou `--tentar`, `--semente` e `--todos`; o `--foco` só conta quem
  o Jugg vê e o diretor de câmeras pesa a cara dos bobos. Grupo "Miniaturas da UI": 156,9 KB de 160. Pendente: a piscada
  de dano congelada deixa o bobo branco (os ticks com ela foram evitados).



### 24.6 A partida que se explica (29/11/2026)

- **Onde:** `game/src/scene/mode-brief.ts` (puro, com teste). Concentra o tipo do card (`briefKind`), o objetivo
  (`modeObjective`), o título do Tab (`sceneModeTitle`), a linha do Gun Game e do FFA (`modeLine`), o estado da loja
  (`strikeShopStates`) e os avisos de momento (`watchBrief`: 1º infectado, último sobrevivente, nível que sobe e cai,
  Boom Box na mão, caixa que mudou de lugar, recorde). O `match.ts` só cola. O resumo do loading vem do `homeSummary`
  (frente D).
- **Contagem:** o objetivo na 1ª linha (`drawMatchCountdown(…, objective)`); o "Hoje" desce para cinza; sem linha no
  Sandbox e no Treino, que começa sem contagem.
- **Zombies sozinho (sim):** levantar sozinho dá `ZOMBIES_DOWN.selfUpGraceS` = 2 s sem dano, com a proteção no
  `downTicks` de quem está de pé (sem campo novo no snapshot; o renascer zera o resto do caído). Os zumbis a até 2,5 m
  voam para trás (7 m/s, 4 m/s para cima) e esperam 1,5 s para golpear. O golpe não cruza janela com tábua
  (`behindBarricade`) nem parede (a reta do peito ao peito, `wallBetween`, `melee.ts`). A Base Abandonada nasce no meio
  do QG.
- **Câmera:** o `nearHide` (`render/src/actors/actor-pass.ts`) conta também o centro das caixas e esconde os 2 mais
  perto. Só com a câmera baixa (`ViewDesc.lowCamera`, o dono caído), a caixa acima do olho (> 0,3 m) a até 1,1 m no
  plano também esconde; de pé, a regra do M12.
- **BoboStrike:** a contagem já com a pistola (`strikeWarmupLoadout`); a linha e o aviso da rodada pelo papel (neutro
  com os jogadores da tela em times opostos); "RODADA 3 · VOCÊ ESTÁ COM A BOOM BOX" na largada; A e B presos na borda
  (`pointMarks`); a loja com `HudModel.primaryState` (Já tem / Só defesa / sem dinheiro em vermelho; uma lista de preços
  por combinação de estados, nunca alterada no lugar); o título do anel largo no meio; "TIRO COMPRA"; o som pela
  `MatchSound.cue`.
- **Gun Game e FFA:** a linha embaixo do relógio, pelos assentos locais (some na contagem e com o jogador morto); o Tab
  ordena pelo nível e mostra a coluna NÍVEL (`ScoreboardModel.killsLabel`); o resultado usa o mesmo nível da HUD
  (`summarizeMatch(…, ladder)`); o nome do card no Tab.
- **Infection, Paintball, Jugg:** os avisos do Infection, "PINTADO POR" e "JUGG 62%" (o texto só é montado quando a
  porcentagem muda).
- **Zombies:** "ÚLTIMO" e "CAIXA" (por 10 s) na marca do Jugg, fora do Fortress (lá a marca é do gerador); "ONDA 3 DE
  10"; "NOVO RECORDE!".
- **Reviver e cura:** "SEGURE [botão] LEVANTAR" ou "CURAR" no lugar do "R recarrega" e, segurando, "LEVANTANDO" com os
  segundos; quem levanta sozinho não pede ajuda. A zona que vem já durante a espera. O Tab abaixo do pé da HUD
  compartilhada (`drawScoreboard(…, topFloor)`). No Royale local, quem sai assiste até o Pular; a partida é gravada
  quando o último jogador local sai (`recordMatchOnce`), e o "Pular: resultado" só aparece quando vale.
- **Treino:** "Zerar números" na pausa (`trainingPauseItems`); o Testar do Laboratório conta desde o Zerar.
- **Assistência:** "ASSISTÊNCIA" em cinza (`feelAssist`, `streakDim`) e "10 SEGUIDOS".
- **Revisão (Opus):** 1 achado alto (a caixa acima do olho valia de pé e escondia o Chonker no alcance do golpe) e 12
  médios e baixos (o resto do caído virando proteção, a linha do Gun Game no online, o papel do BoboStrike no sofá, o
  Royale que não gravava, a marca do gerador, o golpe pela parede, o anel da loja, o "SEGURE LEVANTAR" errado, o nível
  do resultado, o "Pular" cedo, o Testar, o aviso da Boom Box), corrigidos antes da junção.
- **Goldens:** Posto `26585781`, Fortress `f740b00a`, Fortress na Fazenda `d91f6877`, Horda `f8a7f0f2`.
- **Contratos:** `ViewDesc.lowCamera?` (render), `ScoreboardModel.killsLabel?` (ui), o parâmetro opcional `ladder` de
  `summarizeMatch`, `HudModel.primaryState`, `drawMatchCountdown(…, objective)`, `drawScoreboard(…, topFloor)`.
  **Custo:** primeira partida ~+7 KB.

### 24.9 A primeira hora, a acessibilidade e o progresso (29/11/2026)

- **O resultado** (`game/src/result-screen.ts`, `scene/result.ts`, cola em `match.ts`):
  - A média de antes (`averageLine` sobre `stats.versus`, a conta só das partidas versus jogadas sozinho, com os
    totais de antes do `addMatch`, da 3ª em diante) fica ao lado de "Seus números". Os totais de antes são tomados na
    gravação única da partida (`recordMatchOnce`, §24.6).
  - O passeio (`MatchSummary.stomp`: vitória com placar ≥ 2× o do 2º colocado e K/D ≥ 2) mostra "Fácil demais? Mais
    difícil." e põe o foco no Mais difícil (um foco só: o passeio ganha da dica da derrota feia).
  - O "Outro modo" (sinal `modes`, também no Sandbox) fica na fileira de cima; o "Calibrar mira" compacto (sinal
    `calibrate`) aparece na 1ª partida, no controle ou no toque.
  - O sofá ganha uma tabela por jogador (`localRows`, com a cor e o símbolo pelo número do jogador, `seatNum`) e um
    título neutro quando os locais não são um time só.
  - `resultTight` (toque ou altura ≤ 540 px) aperta a coluna: gap 4, sem respiros, no máximo 2 prêmios.
  - `createHoverGate` esconde o ponteiro do menu até ele andar: o `menu.ts` começa com `lastPointerX = NaN`, e o hover
    roubava o foco (a mesma causa vale para o título).
- **O Nêmesis por bot** (`scene/nemesis.ts`): a identidade é o id mais a cópia (`botCopies` em `scene/rival-names.ts`,
  guardada em `nemesis.slot`). A soma por tipo e o "voltou" com qualquer cópia saíram; o Nêmesis salvo na Oficina leva
  o nome sorteado.
- **Os nomes** (`scene/rival-names.ts`, `game/src/player-name.ts`):
  - As cópias de fábrica repetidas ganham `rollBotName` com semente `id#cópia`; a 1ª fica com o nome do bot, e o tipo
    aparece no Tab ("· Chill Bob", `ScoreboardModel.tag`, `scoreboard.botType`, no tamanho das regras; nunca num lugar
    de jogador, `everHuman`). Os da Oficina continuam numerados.
  - Offline, o jogador usa o nome do `online@1` ("Você" se vazio), editável em Ajustes › Dados; com alguém entrando no
    meio, o "Você" do P1 vira "P1". O Online relê o perfil ao abrir.
- **Seus números** (`stats-lines.ts`): V/D/E, K/D, assistências, o rival atual e as melhores ondas (uma por mapa). O
  tempo das partidas abandonadas entra pelo `SceneStats.playTime` e pelo `addPlayTime`.
- **Ajustes:**
  - O Reduzir efeitos segue o sistema até o jogador mexer (`reduceShakeSystem`, `withSystemReducedMotion` na carga; o
    OU com `features.reducedMotion` saiu).
  - "Sem limite" no lugar de "60 por segundo"; Arma na mão (`video.viewmodel`); Balanço da câmera (`cameraBob` →
    `FeelFrameSample.noBob`); "Ajustando" só com os dispositivos que existem (`controlDevices`); "Padrão desta aba" em
    dois apertos (`resetSettingsTab`).
  - Tamanho da HUD de 80 a 130% (`layoutHudScreen` com `hudScale`): com 2 a 4 vistas até 120%, no 2P lado a lado até
    110% (`HUD_SCALE_STACKED_MAX`, `HUD_SCALE_SIDE_MAX`), no toque até 110% (`ctx.touchHud`).
  - Retícula com cor e tamanho (`HudModel.crosshairColor` e `crosshairScale`).
  - Alto contraste (`applyHudContrast` sobre a `DrawList`): as plaquinhas a 92% e o `textoBaixo` num cinza claro
    (`0xc8d0c9`), não o branco, para o morto no Tab, o X do acerto sem dano e as granadas zeradas continuarem diferentes.
  - Times para daltônicos (`team-colors.ts`, `COLORBLIND_TEAM_COLORS = [0, 1, 7, 4]`, por Machado: ΔE mínimo de 5,3
    para 28,6), só entre partidas; a Personalizada compara com `positionColorIndex`, e a cor trocada que bate numa cor
    escolhida vira a 1ª livre; a sala online manda a cor crua (`teamColorIndexRaw`) e cada aparelho remapeia
    (`displayColorIndex`).
- **Dicas** (`scene/tips.ts`): `tipsActive` (as 2 primeiras partidas, as 2 depois do "Rever as dicas" com `tipsSince`,
  e sempre no Training); as dicas `weapon` e `orders`; no sofá, as dicas por vista e pelo número do jogador, com a
  letra do Switch; a dica cede para a plaquinha do meio; o "Rever as dicas" tira só as dicas da partida (`TIP_IDS`). O
  card da Oficina sai com `matches ≥ 1` e no sofá com 1 jogador.
- **Novidades** (`strings.pt-BR.ts`): os 5 itens do M3 ao M12.
- **Revisão (Opus):** nenhum achado alto; 4 médios (o nome dos Ajustes que não chegava à sala, o daltônico que travava a
  cor do Sandbox e repetia cores, a média que somava Zombies e sofá, o alto contraste que apagava significado) e 9
  baixos (os tetos da HUD na tela dividida, a dica sobre o aviso do meio, o "Você" para quem entra, o nome sorteado na
  Oficina, o foco duplo, a etiqueta do Tab, as cores da sala), corrigidos antes da junção.
- **Contratos e formatos:** `MatchRecord.versus`, `stats@1.versus` (opcional, sem migração), `SettingsContext.touchHud`,
  `OptionDef.step` recebe `ctx`, `ScoreboardModel.tag`, `HudModel.crosshairColor/crosshairScale`. Nenhum golden mudou.
  **Custo:** menu +0,9 KB; primeira partida ~+6 KB.

### 24.5 A integração do fluxo (29/11/2026)

- **O hub no lugar das telas velhas** (`game.ts`, `followHub`): MODOS (a casa, o sofá da web e o lobby do Switch) abre o
  `createModesHubFlow` do pedaço `editors`; o `+` chama `start()`; `ModesHubDeps.seats` são os assentos do sofá. Saíram
  a Mais modos (AN1), a Partida Rápida (AN2), a tela "Partida da sala", o `modesScreen` e o `quickMatchScreen` do `ui`,
  o `modesCardFor`, a lógica que só servia à Rápida (`quickFromPreset`, `stepQuick`, `quickValue`) e as chaves de texto
  delas. Ficam as receitas (`moreModePreset`, `quickToPreset`, `factoryPresets`).
- **O foco e as voltas:** `ModesHubFlow.open({ focus, focusId })`. O "Outro modo" do resultado abre no card da partida
  que acabou (mesmo vinda do Aquário). Uma partida pedida pelos Modos (o hub, o briefing, a Personalizada ou o
  Surpreenda-me abertos por eles: `nextFromModes` / `playingFromModes`, também no "De novo") volta aos Modos no Sair; o
  Voltar deles leva à casa ou ao sofá (`modesReturn`); na LOCAL EDITION, ao lobby com o foco no COMEÇAR. O "Conheça o
  Laboratório" vem antes da volta aos Modos; eles só abrem se o card não abriu.
- **O Aquário por partida** (AN3): o ASSISTIR do briefing é `playPreset(receita, true)`. **A Cena-vitrine** (AN4) é a
  linha "Cena-vitrine" em Ajustes › Sobre, só na web (`SettingsDeps.vitrine`, resultado `'vitrine'`); a volta é para os
  Ajustes; o item da Cena-vitrine da tela Testes da web saiu (`VITRINE_ITEM_ID`). No Switch, o TESTES fica.
- **A sala do Online pelo hub** (protocolo 16 sem mudança): o "Escolher partida" chama
  `OnlineFlowDeps.pickMatch(receita, card, done)` e o `game` abre um 2º hub com `room`. Cards: `ROOM_HUB_IDS` (Times,
  Todos contra todos, X1, Bobo Zombies, Domination, Royale, Royale Grande só com host no PC, Personalizada, Sandbox,
  Surpreenda-me), mais o Continuar e os Prontos que a sala joga (`roomPlays`). Receitas: as de `roomPreset` (o X1 no
  Ringue, miniatura `map:ringue`; o Bobo Zombies coop com 3 de apoio; o Royale em duplas). Na sala, os cards não abrem
  com as linhas da última partida solo e ninguém mostra o chip do sofá. Briefing da sala: o título é "Partida da sala";
  o COMEÇAR vira "Usar na sala" (`BriefingState.startLabel`); sem ASSISTIR; a Personalizada abre com
  `CustomLimits.room`; o Surpreenda-me sorteia como antes. Na sala, o nível começa no das receitas dela (Normal) e só
  segue o que o host escolhe nos briefings da sala, sem as partidas solo; a linha Bots usa o teto de host (`roomLimits`:
  no celular, 8); a Personalizada da sala ganha o Royale Grande com o host no PC.
- **O sofá da web:** MODOS (com os assentos) e PERSONALIZAR (a partida do painel) ligados, com o teto do perfil pelos
  assentos; o Voltar volta ao sofá. **O loading** mostra a miniatura do mapa (`sprite: paintSprite`, no `game` e na
  cena).
- **Os apertos** (medidos em teste, a partir da casa): JOGAR 1, 2ª a 5ª última 2 a 5, Gun Game 5, BoboStrike 8, Bobo
  Royale 8; no toque, 3 toques para os cards visíveis. Para o Gun Game caber em 5, ele abre a Festa (como no mockup
  p02).
- **Decisão menor revisável: o pedaço `editors` é sob demanda** (`ON_DEMAND_CODE`, pergunta AN7). Ele não conta na
  primeira partida, e o `game` só o pede sozinho com o menu parado 1,5 s (`EDITORS_IDLE_MS`) e nenhuma cena carregando
  (`autoLoadEditors`): o JOGAR logo de cara baixa a cena sozinho, e o pedaço vem depois que ela carrega. Quem abre uma
  tela dele (MODOS, PERSONALIZAR, Ajustes, Oficina, Escolher partida) pede na hora (`withEditors`) e vê "Abrindo…" na
  casa, no sofá e no lobby (`CouchState.opening`) e na sala, até ela abrir. As miniaturas começam quando o pedaço chega.
  O bench não pede. O size-check reprova import estático de código sob demanda (`onDemandImports`). Pela regra antiga,
  com o `editors` contado, a primeira partida seria ~990,6 KB.
- **Revisão (Opus):** nenhum achado alto; 3 médios (o `online:web` que não acompanhou o hub da sala, o nível da sala que
  seguia as partidas solo, o `editors` pedido antes da cena) e 10 baixos (o card do Laboratório, o "Abrindo…" fora da
  casa, uma alocação por quadro, uma chave órfã, os tetos de bots da sala e do sofá, o Royale Grande na Personalizada da
  sala, testes que faltavam, o item morto da Cena-vitrine), corrigidos antes da junção.
- **Contratos:** `OnlineFlowDeps.pickMatch(recipe, card, done)` (saiu o `surprise()`), `ModesHubDeps.room?`,
  `ModesHubFlow.open(options?)`/`ModesHubOpen`, `HubContext.room?`, `HubEntry.room?`, `ROOM_HUB_IDS`, `roomPlays`,
  `BriefingState.startLabel?`, `SettingsDeps.vitrine?`, `CouchState.opening?`, `entryChips(…, maxBots?)`; saíram
  `GameScreen` 'quick' e 'more' e as exportações das telas apagadas.
- **Custo:** menu da web 344,9 → 343,2 KB; primeira partida 992,4 → 946,0 KB. Nenhum golden mudou.

### 24.10 A navegação dos menus (29/11/2026)

- **O D-pad sem saltos** (`ui/src/focus.ts`): as regras do FocusFinder do Android inteiras, com uma diferença: no ↑/↓, o
  item fora da faixa e "inteiro mais perto" só ganha do alinhado lá longe dentro da mesma lista com rolagem (no hub, o
  card da fileira curta logo abaixo, e não o alinhado duas seções depois); fora disso, o alinhado ganha (do Voltar, ↑
  não cai numa lista que corre ao lado). Entrar de fora numa lista por um item fora da faixa fica por último (depois da
  volta do laço). ←/→ só andam na fileira (a faixa do botão ou a lembrada): no fim dela, a borda (o hub para; LB/RB
  pulam fileira). O `focusOverride` pode nomear uma coluna com rolagem (entra-se pelo item à vista mais perto): o Voltar
  das telas de abas usa `up: 'rows'`. A busca anda em passadas: 0 = só a lista que a exceção nomeia; 1 = todos, menos
  entrar de fora numa lista por item fora da faixa; 2 = esses também, mas só inteiros do lado de lá (do Editar da
  Oficina, ↑ entra na lista pelo item à vista); então a volta do laço; 3 = todos. A exceção que aponta para a frente
  vale sempre; a que dá a volta (↑ nas abas) cede ao passo de volta.
- **A memória do D-pad** (`FocusMemory`, uma por `createMenuController`, sem alocar): a faixa da coluna estreita para a
  parte comum com o alvo; sem parte comum, fica a de antes só dentro da mesma lista (a fileira curta do hub); de fora
  para dentro vale a do alvo. O passo contrário volta para onde estava só se ele está à vista ou na direção (a tela
  refeita, como outra aba, não leva ao item de mesmo id escondido). Só vale com o foco onde o passo parou (o ponteiro e
  o `focus()` a invalidam).
- **A volta do fim ao começo:** `wrap` num contêiner (pausa, desafio, Oficina e o resultado, só as fileiras `actions` e
  `more`, numa coluna `buttonRows`: o Salvar na Oficina e o Calibrar ficam fora): ↑/↓ sem vizinho vão à fileira da outra
  ponta, no item mais perto da faixa (numa fileira só, a borda fica borda; o som de borda continua nas grades). Nas
  telas de abas (`buildTabbed`), por exceções: ↑ nas abas vai ao último botão do canto, ↓ nos botões à aba escolhida, ↑
  na 1ª linha à aba escolhida. A volta só acontece num aperto novo: segurada, a auto-repetição para na ponta até 1 s
  solto. No briefing, a última linha desce ao COMEÇAR.
- **A roda e o dedo** (`menu.ts`, `scrollLayoutBy`/`scrollAt` no `layout.ts`): rolam no lugar a lista debaixo do
  ponteiro (os retângulos dos filhos andam, sem refazer o layout), pela fração do quadro (`RawInputState.wheelFine`,
  novo; 68 px de referência por passo; a fração de pixel fica para o quadro seguinte). O dedo leva a lista pela âncora
  do começo do arrasto (10 px de limiar, `DRAG_SLOP`); o toque mostra o foco no item e o arrasto o devolve (o toque
  curto confirma, o arrasto não). Depois da roda ou do dedo, o 1º aperto (confirmar ou direção) só traz o foco escondido
  à vista; com o mouse mandando, a roda põe o foco no item debaixo dele.
- **O hover em toda tela** (`menu.ts`): o ponteiro só mexe no foco depois de andar 6 px de layout (`HOVER_SLOP`) desde
  que o portão fechou, ou de um clique; fecha na tela que abre ou volta (outro controlador andou no meio), com pointer
  lock ou fora da tela, e a cada ação do D-pad ou do teclado, ou quando a tela pulou quadros (`tickMenuFrame`, chamado
  1x por quadro no `game.ts`: a pausa que reabre). O `createHoverGate` do resultado (§24.9) fica por cima.
- **As listas pela altura da tela:** `StackNode.fill` (teto em px de referência) numa coluna com rolagem: o layout faz
  uma 1ª passada e dá à coluna a altura que leva o filho da raiz até o pé da área útil, ou até 16 px acima do que está
  ancorado embaixo e cruza a faixa dela e do que vem embaixo (os botões do canto); com filhos da mesma altura, em linhas
  inteiras. O cálculo mora em `ui/src/layout-fill.ts` (ligado uma vez, no carregamento de `tabbed.ts` e `workshop.ts`,
  fora do menu da web); a 2ª passada reaproveita as medidas e só mede de novo a coluna e os pais (Personalizada 20,6 →
  27,1 µs, Oficina 27,2 → 44,3 µs no Node). Tetos: linhas das abas 560 (6 linhas inteiras nos Ajustes em 1280×720; a
  Personalizada fica nas 5, pelos 4 botões), lista e card da Oficina 640 (a lista desce até o pé da tela).
- **Testes:** `ui/src/focus-memory.test.ts` (grades irregulares, memória, laço, abas, alturas em 5 alvos, rolagem no
  lugar e a busca em largura de que nenhuma tela prende o foco: casa, abas, Oficina, hub, briefing e Personalizada, em 3
  tamanhos; conferido também no Edge com o hub e o briefing ligados) e o `menu.test.ts` (portão do hover, roda, arrasto,
  memória pelo controlador).
- **Contratos (aditivos):** `StackNode.fill`, `wrap` em caixa, linha e coluna, `focusOverride` com o nome de uma lista,
  `LayoutResult.wraps`, `ScrollInfo.clip` (e o `offset` que muda), `moveFocus`/`navigateMenu` com `memory`,
  `FocusMemory`, `scrollLayoutBy`, `scrollAt`, `setFillResolver`, `enableLayoutFill`, `TABBED_LAYOUT.rowsMaxHeight`,
  `WORKSHOP_LAYOUT.listMaxHeight`/`cardMaxHeight`, `HOVER_SLOP`, `DRAG_SLOP`, `WHEEL_STEP`, `RawInputState.wheelFine`,
  `tickMenuFrame()`, `FocusMemory.noWrap/wrapped`.
- **Revisão (Opus):** nenhum achado alto; 3 médios (o ↑ do Editar da Oficina que pulava ao fim da lista, o foco
  escondido pela roda que agia numa linha fora da vista, a volta do resultado na fileira errada) e 8 baixos (a memória
  numa tela refeita, a exceção das abas, a volta na auto-repetição, o arrasto lento, o custo do `fill`, a ligação dele,
  o portão na pausa que reabre, a roda fora da lista), corrigidos antes da junção.
- **Custo:** menu da web 343,2 → 344,9 KB; primeira partida 946,0 → 948,3 KB. Nenhum golden mudou.

### 24.11 O toque e a mira (29/11/2026)

- **Onde:** `game/src/scene/touch-fit.ts`, `use-key.ts`, `reticle.ts`, `spawn-guard.ts`, `touch-board.ts`,
  `training-weapon.ts`; `sim/src/systems/training.ts` (todos com teste); `input/touch.ts` e `mapper.ts`;
  `ui/screens/hud.ts`. No `match.ts`, só a cola (`fillAimHud`, `syncTouchFit`, a página do Treino).
- **O USAR e o placar no toque:** o controle `use` (no fim de `TOUCH_CONTROLS`) fica em (300, 216), `aims: false`, com
  `TouchButtonDef.confirmS = 0.12`: vale depois de 0,12 s no raio ou num toque curto que solta dentro dele; o dedo que
  sai do raio antes vira mira (nada se compra sem querer). Aparece com a plaquinha de interagir, o "segure:
  levantar/curar", o kit do Royale que cura (`royaleHealAvailable`) e o assumir do Aquário (`TouchFit.hidden`, ignorado
  pelo acerto); quando o aviso some, fica 0,25 s apagado e sem aceitar aperto (`TouchFit.hidden = 2`, `useButtonState`).
  O `touchBounds` não conta o USAR (o kill feed não pula). Tocar na plaquinha do placar do alto (área de 44 px no
  mínimo) abre e fecha o Tab (`stepTapToggle`), desenhado por cima dos botões; ele fecha quando o P1 morre.
- **O encaixe dos botões:** `TouchLayout.fit` (`TouchFit`) é reescrito no lugar quando a tela muda (`refitTouchLayout`).
  Cada lado ganha a margem segura; o vão entre a margem morta e a borda do botão encolhe com a escala, de 1 até 0,6 em
  passos de 0,02, e o raio nunca fica abaixo de 22. Tudo precisa caber dentro da área segura, fora da metade do
  analógico, com 8 px entre botões e os botões de cima longe da plaquinha do placar pela meia largura de verdade dela
  (`keepOutPx`, a maior da partida; no mínimo 12% da largura). Nas telas de sempre a escala é 1; em 568×320, 0,84. O
  rótulo encolhe para caber no botão.
- **A tecla na plaquinha:** `actionKeyCap` dá a tecla ligada no teclado ("E"), o glifo do botão no controle da web, a
  letra no Switch (`switchFaceLetter`) e "USAR" no toque, sempre sem o "(segurar)". A plaquinha desenha a tecla com
  contorno âmbar e põe "SEGURE:" quando a fonte é segurada e o texto ainda não diz; no toque, ela desliza para fora da
  coluna dos botões. Os textos perderam o "Interagir:". O gerador da Fortaleza ganha o aviso "SEGURE: CONSERTAR"
  (`generatorRepairNear`, as regras do `fortressSystem`).
- **O nascer protegido:** a regra é da sim (1,5 s, acaba ao atirar ou jogar granada). `trackSpawnGuard` guarda o tick em
  que a bandeira acende. A HUD mostra "PROTEGIDO 1,2" com a barrinha em cima da vida, e os outros brilham pela
  `ActorBuffer.damageFlash` entre 0,10 e 0,22, abaixo do limiar de 0,3 do encolher; pulsa a 2 Hz e fica em 0,16 com
  Reduzir efeitos. Sem programa novo.
- **A retícula:** `enemyAtReticle` lança o raio da câmera a partir do plano do olho e para no primeiro bloco que segura
  a vista ou a bala, na folhagem que balança (`swaysInWind`, só para a retícula) e no primeiro corpo (o colega tapa).
  Vale até o `min(rangeM, 0,8 × visão)` e pula o invisível do caos. Com inimigo, a cor vira `perigo` por cima da dos
  Ajustes, segurando 0,12 s; com Reduzir efeitos, nenhuma troca antes de 0,34 s.
- **O seletor:** `primaryCaption` monta "Fuzil · 30/90" (a arma de tinta no Paintball; só o tipo com munição infinita).
  A fileira da tela de morte tenta a legenda (`drawPrimaryRow(…, tallCheck)`) e, sem espaço, volta só com o nome; o anel
  redondo (até 8) mostra só o tipo (`HudModel.primaryShort`). O piso de texto da legenda vale só na fileira da tela de
  morte.
- **A calibração:** `calibrationFit` calcula as tangentes até a borda útil de cada lado (campo de visão, proporção,
  folgas de 12%, 24% e 30% e a coluna de toque). Cada alvo nasce a partir da mira atual, numa fração do espaço livre
  (0,55, 0,75 e 0,85), e o lado com menos da metade do espaço do outro cede.
- **O clique que prende o mouse:** `ControlProfile.lockClicks`, ligado só na web. O botão apertado sem o lock, ou
  apertado na mesma leitura em que o lock chega, não vale até ser solto.
- **Treino, "Trocar arma":** fica no canto da pausa (`PauseState.corner`, alcançado pelo D-pad para cima do Continuar),
  com as armas em 2 colunas (nome e legenda de 310 de largura). A escolha vai no `InputFrame.primary`; a sim do Treino
  (`trainingPrimary`, só com `SimContext.training`, só para o humano vivo) troca na borda do pedido (`lastPrimary`) e
  põe o slot da primária na mão; a cena pede também o slot, e pedir a mesma arma de novo manda 0 por um passo e enche.
  Golden do Treino `602dd07d` (`sim/systems/training.test.ts`).
- **Contratos:** `TOUCH_CONTROLS` + `'use'`, `TouchLayout.fit`/`createTouchFit`, `ControlProfile.lockClicks`,
  `HudModel.interactKey/interactGlyph/interactHold/protectS/protectFrac`, `PauseState.corner`, `training.weapon`,
  `TRAINING_WEAPON_CORNER`, `rayBody` e `givePrimary` exportadas, `CalibrationFit`, `TouchButtonDef.confirmS`,
  `touchControlGhost`, `HudModel.primaryShort`. Nenhum golden de modo mudou.
- **Revisão (Opus):** nada bloqueante; 3 médios (o "Trocar arma" que não punha a arma na mão com a pistola, o USAR que
  comprava sem querer quando um arrasto começava nele, o gerador da Fortaleza sem USAR) e 8 baixos (a cura do Royale, o
  assumir do Aquário, a retícula na folhagem e na neblina, o placar sobre o seletor, a legenda do Paintball, o USAR que
  piscava, o golden do Treino, o anel e o preço da loja), corrigidos antes da junção.
- **Custo:** menu 344,9 → 345,5 KB; primeira partida 948,3 → 953,5 KB.

### 24.12 O mundo (29/11/2026)

- **Os interiores do Construto** (`construto.ts` `interiorLights`): o céu entra pelas portas e perde 1 de 15 a cada 0,5
  m; por isso o 1º andar do Prédio 3 (sem janela) e os cômodos do fundo dos Prédios 1 e 2, do Bloco Leste e do mezanino
  do galpão ficavam em luz 0, pretos de dia. Luminárias embutidas na laje e painéis embutidos nas paredes, na altura do
  olho, com as mesmas flags do concreto: colisão, bala, visão e navegação iguais. O 1º andar do Prédio 3 foi de 100%
  para 2,4% de pixels pretos (luminância 4,1 → 44,8); o `print:dia` não mudou (153,5 → 153,6). As luminárias da laje
  são o `block:lamp-ceiling` (id novo: luz só na face de baixo, concreto em cima e nos lados, som de concreto: o
  telhado não acende). Câmeras `print:interior-*`; o mapa foi de 10.434 para 10.830 bytes.
- **O Porto** (`port.ts` `ffaSpawns`): o 1º ponto de FFA saiu de dentro da guarita para o canto nordeste do pátio do
  portão, olhando o corredor (25 m livres). A lista alterna os lados: a largada do FFA põe o k-ésimo no k-ésimo ponto, e
  antes os 8 nasciam todos no oeste. Os cantos do armazém ficaram onde estavam, porque o TDM e o Domination também
  renascem nos pontos sem time.
- **A largada sem aliado na cara** (`sim/src/start-spawn.ts`, `spawn-facing.ts` `startYawAwayFromMates`, `sim.ts`
  `initialSpawn`, `rounds.ts` `roundSpawn`; `SPAWN_FACING.mateRadiusM` 0,5 e `mateFloorM` 1): na largada da partida e na
  de cada rodada, o humano que nasceria olhando a nuca de um aliado de verdade a menos de 4 m vira para outro rumo. Só
  vale entre os rumos com a vista do cenário pelo menos tão boa quanto a do rumo do ponto (o da 7b, §23) e sem aliado no
  leque; sem nenhum, fica o da 7b (`start-facing.test.ts` confere nos 12 mapas). Os bots e o respawn ficam com o rumo da
  7b; fora do FFA, do Juggernaut e do Royale. Com mais gente que pontos, quem sobra (`startPointSlot`, também nas
  rodadas) volta para os pontos dos bots, nunca para o de um humano; com tantos humanos quanto pontos, vai para os
  pontos sem time (sem nenhum, o limite é dividir ponto com um humano). Na contagem, nenhum aliado na frente no
  Construto; no sofá, o pior caso é o 4º jogador a 2,24 m e 35°.
- **A rampa do deque da Lua** (`moonbase.ts` `rampRails`): mureta até o topo de cada degrau e corrimão de 1 m dos dois
  lados das rampas. Sem poleiro novo (linha de visão 47,89 m; 208 nós de pulo em 20 lugares). Os bots no deque foram de
  756 para 872 amostras em 8 sementes (6 de 8 chegam; eram 5).
- **O halo das luzes à noite** (`render/src/fx/light-halos.ts`, `fx-pass.ts`, `PARTICLE_KIND.halo` no programa 5,
  `RenderMap.lightEmitters`): um halo aditivo por balde de 2 m de luz emissiva à mostra e por fonte de prop, montado no
  1º quadro de noite. A luz de um lado só guarda a normal (em `pC`): o halo só aparece e só é puxado 0,45 m para a
  câmera do lado de onde ela sai (de trás, em ângulo, vazava pela parede; na Lua, 166 dos 392 são de um lado só); dos
  dois lados, fica como antes. Apaga a menos de ~1 m e acende pela conta do `BF_LIGHT_FLOOR`: de dia, zero draw; no
  entardecer (o Posto) a 58%, de propósito (a luz já está acesa). As fontes das props entram antes dos blocos no teto de
  512, com aviso no log quando corta. Continuam 7 programas; à noite, +1 draw por vista. A montagem custa 5,0 ms na Lua
  e 10,2 ms na Fazenda (Node; 12–14 ms na 1ª chamada), na pré-rodada.
- **Goldens:** só o das armas no mapa (FFA do Porto) mudou, `05f17f4c` (212 s, 75 abates, 45 armas pegas): o ponto da
  guarita e a lista alternada.
- **Revisão (Opus):** 1 achado alto (o rumo com aliados no mapa fazia o Ringue, o Porto e a Base Bobo nascerem de cara
  para a parede de novo) e 2 médios (as rodadas sem a reserva dos pontos dos humanos, o halo que vazava pela parede),
  mais os baixos (o excedente de humanos, a luminária acesa no telhado, as notas dos goldens, o custo do halo),
  corrigidos antes da junção. **Custo:** primeira partida ~+3 KB.
- **Contratos:** `RenderMap.lightEmitters?`, `PARTICLE_KIND.halo = 9`, `startYawAwayFromMates`/`FacingMate`,
  `SPAWN_FACING.mateRadiusM`/`mateFloorM`, `startPointSlot`, `block:lamp-ceiling`.

### 24.13 Os consertos dos prints da rodada 37 (29/11/2026)

- **O Meu Bobo em pé de novo** (`scene/wardrobe.ts` `WARDROBE.actorKind`, cola no `match.ts`): o `figure-frame.ts` só
  posa um manequim quando a chave dele muda. Sem o giro sozinho (fase 7), o boneco congelava no 1º quadro do nascer, com
  as partes no alto e a sombra no chão. Ele passou a ser do tipo bobo, como o boneco do clipe. A câmera da cabeça sai do
  espaço à esquerda do painel (`cameraHead.headM`/`fill`: 1,8 m no 16:9, ~2,1 no 640×360, ~1,3 no celular).
- **A contagem da tela dividida** (`placeOverlay` → `OverlayPlace.count*`, `drawMatchCountdown`/`drawMatchGo(…, place)`):
  na escala da vista, no meio da emenda (2P/4P) ou no quadrante livre (3P). O símbolo e o "P{n}" de cada vista ficam à
  mostra.
- **Navegação:** o ↑ do COMEÇAR da Personalizada vai à última linha da aba (`TabbedButton.upToLastRow`). Ao entrar numa
  lista vindo de fora, a memória do D-pad fica com a faixa do alvo (`focus.ts`): a faixa da aba ficava nas linhas e o ↑
  pulava para ela. A rolagem pelo foco para em linha inteira com os filhos da mesma altura (`layout.ts`, folga de 2 px).
- **O halo das luzes** (`render/fx/light-halos.ts`, `shader.ts`): um halo por lado com faces à mostra, cada um de um lado
  só (o lado com menos de 34% das faces do mais cheio fica sem; a luz solta, com 5–6 lados, fica com um). O raio vai até
  o bloco que tapa a vista mais perto na frente da luz (`freeRadius`; abaixo de 0,2 m, sem halo), e o shader encolhe o
  disco visto de lado para ele não entrar na parede de onde sai: acabaram os quadros retos nos pilares da Lua. Teto 512
  → 1024: a Lua tem 794 halos, menores, com a mesma área somada e um draw só. Montagem: 8,6 ms na Lua e 10,9 ms na
  Fazenda (Node).
- **Uma tabela do tamanho dos mapas** (`game/src/map-facts.ts` `MAP_AREA_M`, `NIGHT_MAPS`, no lugar de `MAP_FACTS` e
  `MAP_SIZE_M`): a área jogável do `.bfmap` (`playArea`) e a hora dele, no loading e na ficha (o Porto 88 × 72, a Ilha
  184, o Arquipélago 380; a Lua à noite), com teste nos 12 mapas.
- **O Tamanho da interface que as abas aguentam** (`ui` `tabbedUserScale`, `game/src/tabs-fit.ts`): nos Ajustes e na
  Personalizada, desce de 0,05 em 0,05 até as abas e os botões do canto caberem, nunca abaixo de ×1.
- **A partida:** a pausa sem o kill feed e, no toque, sem o título (`PauseState.compact`); na loja, o item com o foco e
  sem dinheiro com contorno âmbar e preço vermelho (`chosenPlate`); no toque, o anel da loja no espaço livre ao lado da
  coluna de botões (`freeViewOf`); no Tab, a etiqueta do tipo em todo bot de nome sorteado (a coluna cresce; sem espaço,
  o nome é cortado com "…", guardado por linha); o brilho do protegido em 0,10–0,28 (parado em 0,19).
- **Textos:** a miniatura do modo e o resumo do card (`homeSummary`) também no hub; "Boom Box" em `mode.desc.strike`,
  `hub.line.strike` e `lab.help.objective` (era "bomba").
- **Contratos (aditivos):** `drawMatchCountdown(…, place)`, `drawMatchGo(…, place)`, `CountdownPlace`,
  `OverlayPlace.count*`, `TabbedButton.upToLastRow`, `tabbedUserScale`, `PauseState.compact`, `HALO.capacity`/
  `radiusTight`/`loneSides`/`sideShare`, `MAP_AREA_M`/`NIGHT_MAPS`.
- **Custo:** menu 345,5 → 345,6 KB; primeira partida 956,5 → 958,2 KB. Nenhum golden mudou.

### 24.14 Fechamento do M13 (29/11/2026)

- **O que entrou:** a reforma dos menus que o Erick pediu (#86: "com prints de cada modo ao invés de um botão escrito
  mais modos, tudo organizado da melhor forma possível") e mais uma rodada de refino: os sprites e as miniaturas
  (§24.1, §24.2), o hub de Modos e o briefing (§24.3), a casa, o loading e o sofá (§24.4), a integração do fluxo, com a
  Mais modos e a Partida Rápida fora (§24.5), a partida que se explica (§24.6), o jogo junto (§24.7), os editores
  (§24.8), a primeira hora e a acessibilidade (§24.9), a navegação dos menus (§24.10), o toque e a mira (§24.11), o
  mundo (§24.12) e os consertos achados nos prints (§24.13).
- **Como andou:** um levantamento (o desenho dos menus com mockups em `local/m13/menus/`, e ~130 candidatos de refino)
  virou 8 frentes na 1ª onda e 4 na 2ª, cada uma num agente com o próprio worktree, cada uma com uma revisão do Opus
  devolvida à própria frente antes da junção. Os achados altos: os ids de miniatura em camelCase recusados (A), os níveis
  achatados no Continuar (C), a casa estourando no Tamanho ×1,3 (D), o Royale Grande com 41 e não 48 pela linha Modo
  (Q3a), a caixa acima do olho que escondia o Chonker de pé (Q1a) e o Ringue de cara para o abrigo (Q5). Os choques
  entre frentes foram resolvidos na junção (a gravação única da Q1a com a média "de antes" da Q4) ou pela própria frente
  depois de mesclar o main (a E com a Q3b). Duas paradas no limite de 5 h; as frentes retomaram do ponto salvo. A rodada
  de prints 37 achou 12 defeitos (o Meu Bobo flutuando, a contagem do sofá cobrindo o P1, o halo de borda reta…),
  consertados antes de publicar (§24.13), e uma 2ª passada refez as miniaturas velhas e as mais fracas (§24.2).
- **O orçamento:** a primeira partida passou de 1.000 KB no meio do marco (992,4 com as fases 5 e 8, ~1.001 pela regra
  antiga no fim); a fase 9 tirou da conta o pedaço `editors`, que só é baixado com o menu parado e nenhuma partida
  carregando (decisão menor revisável, pergunta AN7). No fim: menu da web 345,6 de 350 KB, primeira partida 958,2 de
  1.000, miniaturas 156,9 de 160 (PERF §1v).
- **As versões:** `PROTOCOL_VERSION` 16 (`REJECT_REASON.playing`, §24.7); `SNAPSHOT_VERSION` e `PREDICT_STATE_SIZE` sem
  mudança; `stats@1` ganhou `versus` (opcional, sem migração); o manifesto `boboforces/thumbs@1` é novo.
- **Os goldens:** Fortress no Posto `f740b00a` (o golpe que não cruza parede, §24.6), armas no mapa `05f17f4c` (o FFA
  do Porto, §24.12) e o golden novo do Treino `602dd07d` (§24.11); os outros iguais ao M12.
- **As perguntas da rodada 37** (AN1–AN13, todas no padrão "Assim"): as 7 do plano (a Mais modos e a Rápida que saem, o
  Assistir, o TESTES, as miniaturas e o pedaço dos editores sob demanda, o JOGAR pelas 5 últimas) e 6 achadas no
  caminho (a pasta `oficina/` do Switch, o Chonker de perto, o gerador da Fortaleza na Fazenda, o halo, o nível da sala
  do Online, o Gun Game abrindo a Festa).
- **Fica para depois:** a plaquinha da contagem na emenda cobre por 3 s o placar do meio (2P) e uma plaquinha da HUD
  (4P); no FFA do Porto, um bot pode nascer perto do 1º ponto e derrubar quem ficou parado logo depois do VALENDO; os
  bots ainda passam correndo na frente da câmera logo depois do VALENDO; o pulo da Lua passa por cima do corrimão da
  rampa; Construto e Canteiro com 6 pontos por time para 8 contra 8; a piscada de dano congelada nas miniaturas; e o
  teste do Switch real (o `fwidth` do sharp bilinear, o halo e o custo dos 794 halos da Lua no console).

## 25. Depois da v3

### 25.1 O Royale de faca (29/11/2026)

- **O pedido (Erick, #88):** no Bobo Royale e no Royale Grande, venham do card, da Personalizada, do Surpreenda-me, da
  sala do Online ou do Aquário, todos começam só de faca, as armas ficam no chão e o abate dá pouquíssimas balas da
  arma.
- **A largada** (`royaleLoadout`, `sim/src/systems/royale.ts`): a faca na mão de todos (a regra de armas do bot não tira
  ela no Royale), sem primária nem pistola, a granada vazia. Sai o `ROYALE.startPistolClips`.
- **O loot:** a pistola entra em `ROYALE.lootWeapons`, com o novo `lootWeaponWeights` (1 para cada uma das 5 armas); a
  arma sobe de 45 para 55 em `itemWeights` (agora [55, 17, 16, 12]: arma, colete, kit, munição). A pistola entra na
  secundária passando por cima, só com ela vazia, e vai para a mão só se a mão está na faca ou na granada; a troca no
  usar (`royaleSwapSlot`, a mesma conta na sim, na IA e na dica "USAR: TROCAR POR") é a da primária com a primária
  ocupada e a da pistola sem reserva por uma do chão com mais bala.
- **A munição do abate** (`royaleKillReward`, chamado no `kill` de `life.ts`): vale no golpe final e na finalização do
  caído (sangrar e a zona não têm dono); vai para a reserva da arma da mão; de faca ou granada na mão, para a primária,
  senão para a pistola; sem arma de fogo, nada. Quantidade em `ROYALE.killAmmo`, pela arma base: pistola 4, SMG 8, fuzil
  6, escopeta 2, sniper 1 (fora da tabela, 1/4 do pente, `royaleKillAmmo`); não passa da reserva cheia e sai no evento
  novo `ammo` (`entity`, `weapon`, `amount`).
- **O que quem morre deixa** (`royaleDrops`): a primária, a pistola, o colete e os kits; as armas caem com o pente e até
  `ROYALE.deathDropReserveClips` pentes da reserva (hoje 0: o resto some, para a munição continuar escassa). Arma sem
  bala nenhuma não cai (nem a trocada no usar), e arma do chão vazia não entra sozinha.
- **O caído sem pistola** (`sim.ts`, só no Royale): faca na mão e sem atirar, como a regra "o caído só usa a pistola".
- **A HUD** (`game/src/scene/ammo-gain.ts`, `HudModel.ammoGain*`, `drawAmmoGain` em `ui/src/screens/hud.ts`): o "+N"
  âmbar em cima da munição (com o nome da arma quando não é a da mão), 1,4 s subindo e sumindo; outro abate com a mesma
  arma em até 0,6 s soma no mesmo "+N"; "Reduzir efeitos" tira a subida; o som da munição baixinho, só para quem ganhou.
- **A troca de arma:** no Royale, a próxima e a anterior arma pulam os slots vazios (`InputMapper.setUsableSlots`,
  `game/src/scene/usable-slots.ts`).
- **A IA** (`ai/src/royale.ts`): sem arma de fogo com bala (`royaleHasGun`), só briga de faca a até 6 m
  (`engageKnifeM`); longe disso, segue para a arma, deixando de fora o item com o inimigo mais perto; levando tiro de
  quem ela vê a 6 m ou mais, foge para a cobertura do outro lado do atirador ou, sem cobertura, para um ponto a 14 m do
  outro lado por 2 s (`royaleFleeSpot`, `fleeM`, `fleeS`), e o loot espera. Sem arma, a arma do chão vale +4
  (`unarmedBonus`) e a procura vai até 60 m (`lootRadiusUnarmedM`: 1,10 ms por tick nos primeiros 10 s do Arquipélago
  com 48, contra 1,64 a 90 m e 1,22 antes). A pistola só vale com a secundária vazia (ou sem reserva, por uma com mais
  bala); com a primária sem bala, troca por qualquer arma com bala; a arma do chão sem bala não vale nada; andando sem
  primária, a mão vai da faca para a pistola.
- **A troca da sim e o online** (`sim/src/systems/hand.ts`, `WeaponEvent.forced`): o amigo que pegava uma arma do chão
  ficava trocando entre ela e a arma pedida antes para sempre, sem atirar (desde o M7; duas trocas rápidas em qualquer
  modo também prendiam): o host reaplicava a cada tick o pedido antigo, que só muda ~RTT depois. Agora, quando a sim põe
  uma arma na mão por conta própria (o loot, a arma do mapa, as compras do Zombies e do BoboStrike, o dono, o renascer),
  o pedido antigo do humano fica travado (`SimState.staleWeapon`, fora do hash e do snapshot) e vale "fica na que está"
  enquanto o quadro de humano o repetir; e o evento `weapon` ganha `forced` (no fim do schema), e a cena só faz o
  mapeador seguir as trocas forçadas. Efeitos: quem é levantado (Zombies, duplas) volta para a arma pedida, não para a
  pistola; a arma comprada no Zombies fica na mão. Testes em `online-modes.test.ts`: o fuzil nos pés do amigo no Royale
  (uma troca só) e as duas trocas rápidas no TDM.
- **Os textos:** o card, o briefing (solo e em grupo), as linhas do hub do Royale e do Grande e duas dicas novas no
  loading (`loading.tip.royaleKnife`; `loading.tip.royaleAmmo`: "Cada abate dá umas poucas balas para a sua arma de
  fogo.").
- **As medidas** (`local/rf/medir-rf.ts`, só bots Normal): Ilha com 24 (sementes 1–8), todos os vivos armados em 15–36
  s, 2–3 morrem antes de se armar, partida de 65–221 s (mediana ~100; antes 71–128); Arquipélago com 48 (sementes 1–6),
  todos armados em 32–57 s (uma semente 103 s), 2–9 morrem antes, partida de 160–335 s (mediana ~233; antes 127–225,
  mediana ~154: a fuga alonga; ainda nos 2,5 a 7 min do M11).
- **A rede:** `PROTOCOL_VERSION` 17 (o evento `ammo` e o `forced` no fim do `EVENT_SCHEMA`; `net.json` 17); o hash de
  conteúdo da sala muda.
- **Revisão (Opus):** 1 achado alto (o vai-e-volta da arma no online, anterior, que a largada de faca tornava grave), 1
  médio (a arma vazia que se pegava sozinha) e baixos (o slot no começo da partida, a IA de faca parada sob tiro, o
  custo da busca, a troca da pistola, um texto), corrigidos antes da junção.
- **Os goldens:** Royale `2785fc2b`, Royale Grande `b84e9745`; os outros 19 não mudaram.

### 25.2 Os botões do controle (19/12/2026)

- **O relato (Erick):** no Zombies não dava para consertar nem pegar arma com o botão de ação da esquerda. A causa era o
  perfil do controle: recarga no toque (`reload: [pad('faceLeft')]`) e usar só segurando 0,3 s (`use: [pad('faceLeft',
  true)]`). A sim compra e pega na borda do usar, então o toque recarregava, e o segurado começava a recarga junto com o
  usar.
- **O botão dividido** (`input/src/mapper.ts`, `InputMapper.setUseReady(USE_READY)`; `profiles.ts`, `isContextualUse`):
  a fonte segurada do usar que divide a entrada com uma ação de toque é marcada na compilação (`share`: o usar e a ação
  que cede a ele), e o papel do aperto (`mode`) é decidido na descida: `tap`, o usar já no aperto, sem a recarga;
  `hold`, a recarga vira o toque curto (ao soltar antes de `holdS`) e o usar segue o segurado de sempre, nunca os dois
  no mesmo aperto; `none`, como sempre (recarrega no aperto e usa segurando).
- **O jogo decide pela HUD já preenchida** (`scene/use-ready.ts`, `sharedUseMode`): "há o que usar" é `hudUseNear` (a
  plaquinha acesa ou o "segure: levantar"), fora a compra sem pontos (`interactAfford`), a munição da parede já cheia
  (`wallAmmoFull`) e, no Royale, a troca de volta pela arma que o jogador acabou de largar (`isSwapBack`, `SWAP_BACK`: 2
  s ou até se afastar além de `swapReachM` + 0,5 m, pelo evento `pickup` `drop`). Com algo para usar, o papel é `hold`
  se a recarga faria algo (`reloadWouldAct`: arma de pente, não faca, granada nem Big Brrt, pente incompleto, com
  reserva, sem recarregar já) e `tap` se não. O papel vai por assento a cada mapeador (`seatUseReady`,
  `syncUsableSlots`; sofá: cada jogador; online: a vista prevista do amigo, um pouco velha, o que se aceita). A
  plaquinha põe "SEGURE:" no botão dividido só fora do `tap` (`KeyCap.shared`); o botão USAR do toque usa `hudUseNear`;
  no Aquário o papel é `tap` com um bobo vivo para assumir.
- **A faca:** a sim não tem golpe rápido para o bobo (`BUTTON.melee` só vale para os zumbis); o botão da faca (LB, V,
  Faca do toque) põe a faca na mão (`MELEE_SLOT` = `WEAPON_SLOT.melee`) e, com ela na mão, volta para a arma anterior
  (vazia: a primária ou a pistola, nunca a granada; sem nenhuma, fica). Caído, o jogo deixa usável só a arma da mão
  (`setUsableSlots(1 << weapon)`), e a faca e a próxima arma não mudam o pedido.
- **A próxima arma:** `setUsableSlots` em todo modo, não só no Royale (no Zombies sem primária, um aperto em quatro caía
  no slot vazio).
- **O que está apertado não vale até soltar** (`InputMapper.holdUntilReleased`): na volta da pausa (P1 e todos do sofá),
  no assumir e devolver do Aquário e em quem entra no meio do sofá. Antes, o A do Continuar pulava na web e agachava no
  Switch, e o ombro das abas jogava granada. Correr e mirar alternados ficam ligados.
- **A corrida de dois toques e a parada curta** (pedido do Erick; `input/src/sprint-assist.ts`, `SPRINT_ASSIST`:
  `doubleTapS` 0,3, `firstTapMaxS` 0,25, `graceS` 0,4, `sideDropS` 0,1, frente 0,7/0,3, centro abaixo de 0,3): o 1º
  toque para a frente só conta curto e voltando ao centro, e o 2º até `doubleTapS` depois; ligam o alternado ou, no
  "segurar", a corrida dos dois toques (`sprintAuto`). A corrida guardada (`stepSprintKeep`) aguenta uma parada de até
  `graceS`; andando de lado ou para trás, cai depois de `sideDropS`; mirar e agachar derrubam; o tiro só pausa (a sim
  decide pela regra). Com `dt` 0 (a pausa) nada anda, e o `holdUntilReleased` zera a janela e a corrida dos dois toques
  (o alternado fica). Ajuste `DeviceControls.sprintDoubleTap` ("Correr com 2 toques", ligado por padrão), no teclado e
  no controle. Tudo no bit `sprint` do `InputFrame`: nada muda na sim nem no protocolo.
- **Testes:** `mapper.test.ts` (os dois toques e os casos falsos: o analógico girando pela borda, a parada curta, W → A
  → W, a pausa), `sprint-assist.test.ts`, `use-ready.test.ts`, `use-key.test.ts`, os do `settings` e o ponta a ponta
  `scene/pad-use.test.ts` (o Zombies e o Royale com o controle na cena de verdade: o pente pela metade recarrega e
  segurar compra; cheio, o toque compra; a troca do Royale não destroca).
- **Revisão (Opus):** 2 achados altos (o toque de recarregar que comprava e trocava sem querer; a corrida de dois toques
  disparando sozinha), 1 médio (a pausa ligando a corrida) e baixos, corrigidos antes da junção.
- **Custo:** menu 345,7 → 347,0 KB; primeira partida 960,7 → 963,0 KB. Nenhum golden mudou.

### 25.3 As ondas do Zombies (19/12/2026)

- **O pedido (Erick, #90):** "segunda rodada já tem muito zumbi". No robô das ondas (`local/z1/medir-ondas.ts`: o humano é
  o cérebro de reserva do sofá, de pistola, que pode "comprar" a SMG e a munição), o jogador sozinho caía na onda 2 em
  15 de 16 partidas: os 14 zumbis saíam em 8 s (um a cada 0,6 s) e chegavam juntos (14 vivos, 13 no pico a até 6 m).
- **A rampa** (`sim/src/config/zombie.ts`, `ZOMBIES_MODE`, `waveRamp`, `zombieRampUntil`): vai da 1ª onda até a última
  da partida, no máximo a 10ª (o Relâmpago acaba na 5ª; a Curta e o Sem fim na 10ª). O total é a conta do GDD × a rampa
  (de 0,55, pelo quadrado do caminho até 1): na Curta, 6, 8, 10, 13, 17, 21, 26, 31, 38 e 46 zumbis; no Relâmpago, 6,
  8, 12, 18 e 26 + o chefão. Na última onda da rampa vale a conta do GDD inteira.
- **A vida** tem a rampa dela (`hpRamp`, de 0,1, pelo quadrado do caminho): 100, 107, 117, 136, 167, 213, 280, 371, 489
  e 640. A 2ª onda fica abaixo de 110 (pistola: 5 tiros no tronco ou 3 na cabeça; faca: 2 golpes).
- **O ritmo** (`zombieSpawnIntervalS`): de 2 s a 0,6 s em linha reta dentro da rampa; depois, os 0,6 s de antes.
- **O teto de vivos** (`zombieMaxAlive`, no diretor `systems/zombies.ts`): de 4 a 22 dentro da rampa (sozinho), depois +6
  por onda até o pool (40 na 13ª, 60 na 17ª), tudo × os humanos (+50% por humano a mais) e a quantidade; quem passa do
  teto espera um cair.
- **A pistola no Zombies:** o humano (fora da Horda) nasce e enche com 96 de reserva (`ZOMBIE_SHOP.pistolReserve`; antes
  36, que acabavam na onda 2). Os bots não gastam reserva.
- **O abate na rampa:** o bônus do abate de zumbi é a base ÷ a rampa da contagem, em dezenas (`zombieKillBonus`: 110, 110,
  100, 100, 90, 90, 80, 70, 70 e 60): a onda menor paga em abates quase o mesmo que a do GDD (o chefão da 5ª continua
  com 3000 × humanos, #78).
- **A Horda Armada** conta como antes (`hordeInWave` sem a rampa).
- **Os benches:** `SimConfig.zombieRamp` / `LocalDriverConfig.zombieRamp` = `false` devolve as ondas de antes, para medir
  com o pool cheio (o `bench-rede` e o bench da cena passam).
- **As medidas** (Base Abandonada, sementes 1–8, `local/z1/tabela.md`; a partida acaba em média na onda): sozinho de
  pistola (bot Normal) 2,0 → 3,1, passando a 2ª em 8 de 8 (antes 0 de 8); sozinho comprando a SMG 2,6 → 5,1; sozinho
  com 3 bots de apoio (o card) 4,6 → 7,3; 4 bots Normal na Curta 5,0 → 6,5; Fortaleza na Fazenda 4,9 → 7,1 (o gerador
  cai em 5 de 8); Horda 4,5 → 4,5. A onda 5 (o primeiro chefão, os primeiros que correm) é o primeiro teste de verdade.
- **Revisão (Opus):** nenhum achado alto; os médios (a vida da onda 2 acima dos pontos de quebra da pistola, o
  Relâmpago preso na rampa, o teto baixo depois da 10ª no PC, o bench) e baixos (a Horda, a economia) corrigidos antes da
  junção.
- **Os goldens:** Zombies `a99a8f21`, Posto `fbe32a3d`, Fortress `f33a52e6`, Fortress na Fazenda `86f8bc1b`, Horda
  `f8a7f0f2` (o de antes); os outros 16 não mudaram. O caído da Fortaleza na Fazenda usa as sementes 2, 4 e 5.

## 26. O M14: o arsenal novo e o Gun Game (dez/2026)

Plano em `docs/PLANO_M14.md` (#91): 16 armas novas (códigos 32 a 47) e o Gun Game com escada longa e sorteada.

### 26.1 A base do arsenal (23/12/2026)

- **Onde moram:** `WEAPONS_M14` (`sim/src/config/weapons-m14.ts`), somadas ao `ARSENAL` e nunca ao `WEAPONS` (a lista que os sorteios usam). O tipo `WeaponDef` e os valores neutros (`WEAPON_BASE`) foram para `weapon-def.ts`, com o contrato dos comportamentos novos (rajada, quique, calor, giro, carga, atravessar, empurrão, grudar, voltar).
- **Os limites que mudaram:** a máscara de armas tem 32 bits (`Uint32Array`, sempre com `>>> 0`; o arsenal tem 30 armas); os pontos vazios de arma no mapa começam em 128 (`PICKUP_KIND.spotBase`; antes 64, que colidia com o código 32); a escada aceita de 2 a 32 armas; a lista de armas do bot, até 32, com aviso ao cortar.
- **A categoria e o rótulo:** a categoria rege a IA e as regras, e nenhuma nova foi criada; o tipo que o jogador lê é por arma (`weapon.label.<id>`), com o da categoria de reserva. Exceções por arma: `AI_WEAPON_USE_BY_CODE` (`aiWeaponUse`) na IA e uma tabela por código na sensação.
- **A reserva pela família:** `weaponFamily(código)` é a arma do M2 do prefixo do id. Sem modelo, projétil ou som próprio, a arma usa o da família (`scene/weapon-models.ts`).
- **Escolher a arma de cada slot:** o `InputFrame.primary` (código + 1) vale para a primária, a secundária e o corpo a corpo: o slot vem da arma, e a troca é no próximo renascer. O mapeador guarda **um pedido por slot** (`requestWeapon`, `requestedWeapon`) e o repete até a escolha aparecer na view (`confirmWeapons`; `primaryChoice`, `secondaryChoice`, `meleeChoice`), o que resiste a um soluço de 500 ms na rede. Em Zombies, BoboStrike e Royale só a primária obedece. As escolhas vão sempre no snapshot e só entram no hash quando existe alguma de secundária ou corpo a corpo.
- **O calor** virou campo (`heatPerShot`, `heatCoolPerS`, `heatCoolDelayS`): a Big Brrt, o Hair Dryer e o Blender usam a mesma regra, o pente é o calor e a reserva não gasta.
- **"Tudo menos a sniper"** não troca a pistola nem a faca de ninguém: a arma de sempre ganha se estiver na lista (a exceção do revólver, AK5, continua).
- **Versões:** protocolo 18, snapshot 22. Golden: só o das armas no mapa mudou (`c0314ecc`), pelo número do ponto vazio; a partida é a mesma.
- **Revisão (Opus):** 2 achados altos (pedidos de arma que se apagavam) e 7 médios, corrigidos antes da junção. Menu 347,0 → 347,5 KB; primeira partida 963,5 → 967,0 KB.

### 26.2 Os sons e a sensação do arsenal novo (23/12/2026)

- **A síntese** (`audio/src/synth-m14.ts`): 49 sons a 22.050 Hz (os de antes, 44.100), 0 KB de MP3. A amostra de longe sai da de perto (dois passa-baixas e uma cauda escura). O custo é só na primeira partida da sessão (a fila pula o que o mixer já tem): +42 a 53 ms com JIT e +0,3 a 0,5 s sem JIT, no PC; no Switch, não medido.
- **Os laços** (`audio/src/loops.ts`, `createLoopVoices`): 6 vagas fora das 24 vozes, pela tomada do mixer (`Mixer.tap`), no canal dos efeitos (o mudo, o volume e o mono valem). Volume, lado e tom andam em rampa de 50 ms. A espera do laço conta em ticks da sim (câmera lenta), e a cena os cala ao pausar, ao falhar e ao sair, mesmo sem quadros novos.
- **O banco** (`game/src/scene/sound-bank-m14.ts`): fora do pedaço do menu; `MATCH_SOUNDS` junta os dois. Nenhum som passa do Kaboomer (RMS de 50 ms × volume ≤ 0,395), com teste.
- **As armas** (`scene/sound-m14.ts`): `arsenal.state` para os sons de uma vez e `arsenal.hum` para os laços, que duram enquanto a cena chama. As armas do M14 saem antes da reserva pela família: o Hair Dryer é só laço, sem amostra por tiro, e marca o indicador visual de som a cada 0,25 s. O golpe soa pela arma do `MeleeEvent.weapon` (no Gun Game a mão troca no mesmo tick). O superaquecer e o esfriar vêm do `reloadStart`/`reloadEnd` da arma de calor.
- **O Gun Game** (`scene/sound-gungame.ts`): subir anda pela escala maior, de 262 a 1.047 Hz, qualquer que seja a escada; cair não é abafado pela morte; o aviso da faca é para todos e cala quando a última arma é a sua; o líder espera 0,5 s. Uma chamada por bobo e por tick, com o nível de antes e o de depois.
- **A sensação** (`scene/view-feel-m14.ts`, `viewKick`): coice, vibração, cápsula (a pipoca, o gelo, o farelo), ferrolho e foley por código, antes da categoria.
- **Revisão (Opus):** nenhum achado alto; 4 médios e 6 baixos corrigidos antes da junção. Menu 347,5 → 347,6 KB; primeira partida 967,0 → 975,8 KB. Nenhum golden mudou.

### 26.3 Os modelos do arsenal novo (23/12/2026)

- **As receitas** das 16 armas e dos 3 projéteis (`bottle-rocket`, `gumdrop`, `boomerang`) ficam em `assets-src/models/weapons-m14.ts`, nas regras de sempre (6 a 20 caixas, até 240 triângulos, 32 px/m, cano para −Z). A marreta e o bumerangue são malhas (retos perdiam a silhueta); o `modelBoxCount` conta uma caixa a cada 12 triângulos.
- **Duas armas por camada** (`mdl_m14_1` a `mdl_m14_8`; 47 de 55): a camada "apertada" do `LayerCanvas` reserva só as faces da cruz de UV, e o `planCrosses` encaixa da maior caixa para a menor, com uma 2ª ordem quando a 1ª não cabe. As camadas de antes não usam esse modo: os 51 modelos antigos saem idênticos.
- **A tira `modelos64-modelos.png`** passou a PNG de paleta (`strip-png.ts`, 61 cores): 26,8 → 11,4 KB, menos que os 15,5 KB de antes do M14. O leitor de PNG do jogo já lia esse formato.
- **A 1ª pessoa** está em `game/src/scene/viewmodel-m14.ts` (escala, posição e o giro da marreta e do bumerangue na mão, só fora do ADS e só quando o modelo mostrado é o da arma); a mira do ADS vem do soquete `sight` de cada modelo, acima da peça mais alta.
- **Revisão (Opus):** a armadilha era da junção (os nomes dos projéteis não batiam com os da base, com os testes verdes); a mira tapada de três armas, o cabo da marreta no antebraço e quatro detalhes de textura, corrigidos antes.

### 26.4 As animações do arsenal novo (23/12/2026)

- **A peça solta:** 12 armas têm uma parte que se mexe (os canos do Blender, as torradas, a tampa da chaleira, a dentadura, o fole, a manivela…). Ela vai num 2º draw com os mesmos vértices, o mesmo material e o mesmo programa (`VIEWMODEL_LOOSE_PART` no `render`, `ViewmodelDesc.part?`, `ModelBinding.parts`): +1 draw por vista, só nessas armas. As outras 18 seguem com um draw só.
- **A pose** vem de `game/src/scene/viewmodel-anim-m14.ts`, em função do tempo e sem alocar por quadro. O giro e a carga chegam de 0 a 1; −1 quer dizer "a sim não diz" (é o que vale até a frente dos tiros especiais entrar: o giro sai dos tiros e a chaleira não ferve).
- **A recarga da animação segue a flag `reloading`**, não o evento: a sim zera a recarga na troca de arma sem emitir `reloadEnd`, e a pose da arma seguinte ficava presa. Morrer ou trocar de bobo observado zera a animação (`resetAnimM14`).
- **`reloadSeconds(def, speedy)`** (`weapon-models.ts`) é o tempo de recarga que a tela usa, com o Speedy do Zombies, na 1ª e na 3ª pessoa.
- **Reduzir efeitos:** nada treme, o giro cai a um terço, os pulos vão pela metade e o chiclete clareia sem piscar. Sem o ajuste, ele pisca 3 vezes antes de explodir.
- **Mirando,** nenhuma peça chega ao centro da tela (a revisão mediu: a dentadura cobria o alvo em 23 de 90 quadros).
- **A Kettle** ganhou 2 pés sob a luneta, 1,5 texel mais alta (a tampa a atravessava com a carga cheia); no teto de 20 caixas, saíram o gatilho e o guarda-mato.

### 26.5 O Gun Game na sim (23/12/2026)

- **As escadas** (`game/src/gun-game.ts`, puro): Sorteada (15 armas, pela semente da partida: começa fácil, nunca duas da mesma família nem duas lentas seguidas, secundárias da metade em diante, a faca no fim), Clássica, Relâmpago, Maluca e Arsenal completo. A receita guarda só a opção (`gunGame.ladder`); quem abre a partida monta a lista (`resolveGunGame`: a cena no jogo local, a sala no Online) e ela viaja pronta em `weapons.ladder`. A sim só conhece a lista. Para trocar a escada de uma receita, `withLadder` (`more-modes.ts`).
- **A regra** (`sim/src/systems/gun-game.ts`): os abates do tick são contados juntos no fim do dano, primeiro as subidas e depois as quedas, então o resultado não depende da ordem dos bobos (a facada mútua no último degrau). Dois fechando no mesmo tick: mais abates, depois menos mortes.
- **A facada** (só a faca comum) sobe quem deu e rebaixa quem levou; a marreta e o bumerangue contam como abate normal. **O empurrãozinho** (`GUN_GAME.catchUpGap`, `farGap`): mais de 1/4 da escada atrás do líder sobe 2, mais da metade sobe 3, uma vez por tick, nunca até o último degrau. O tiro de quem já morreu (a explosão ao morrer) não sobe ninguém.
- **O evento `ladder`** (`from`, `to`, `reason`, `stab`, `by`) sai depois dos `kill` do tick: as subidas, o vencedor, as quedas.
- **`clearHand`** (`systems/hand.ts`) é o ponto único que zera o que a arma da mão deixa pela metade (recarga, pavio, recuo, mira, rajada, carga, giro). A compra, o BoboStrike e a tinta seguem com o `dropStaleAct` (trocar mudaria a mira e os goldens).
- **Medido** (8 bobos Normal, Construto): a Sorteada dura 239 s em média (p10 a p90: 190 a 301), contra 98 s do Gun Game de antes; o último do placar vê 63% da escada (era 44%). A Big Sneeze fica fora da Sorteada (`stuck`: 84 s no degrau) e no 7º da Maluca.

### 26.6 Os tiros especiais (23/12/2026)

- **O gatilho** (`sim/src/systems/weapon-acts.ts`): a rajada (Hiccup), o giro (Blender: 0,5 s para pegar, 0,7 s para parar; mirar mantém girando) e a carga (Kettle: segura e solta, sem limite). Quando é o JOGO que tira o dedo do gatilho (pausa, menu do online, ferramenta do dono, fim da rodada), a carga apaga em vez de atirar: soltar com o Recarregar apertado cancela (`scene/trigger-guard.ts`), sem botão novo na entrada.
- **O calor** ignora a reserva (Hair Dryer, Blender): a HUD troca o número pela barra (`scene/weapon-state-hud.ts`; também na Big Brrt), e a carga é um anel em volta da mira.
- **O empurrão** (`systems/knockback.ts`) só mexe na velocidade; quem anda é sempre o `movement.ts`. Abaixo de 1,5 m/s não é empurrão; o crédito da queda (3 s, a partir de 3 m/s) é do mais recente entre o empurrão e o último dano de inimigo. **O teto é de altura** (`PUSH.maxRiseM`, 2,25 m acima do último chão pisado, `pushGroundY`; os contêineres do Porto têm 2,5 m, e com o teto neles sobravam 152 topos, agora 73), e não de velocidade: com o teto de velocidade, o pulo + o canhão passavam de 7 m na Lua e abriam telhados que os mapas fecham.
- **O baque:** quem foi empurrado e bate num bloco a 6 m/s ou mais, até 0,6 s depois, leva 28 (evento `move` com a ação `slam`; era 35 até a revisão da fase 8: o tiro mais o baque nunca derrubam quem está com 100 de vida). Com 35 e a ficha antiga, o Big Sneeze foi de 26 para 63 duelos decididos em 72; com os números de agora os duelos não foram remedidos.
- **Os projéteis** (`systems/projectile-acts.ts`): o chiclete gruda em bobo ou parede, e quem está com ele leva 110, nunca somado com a área; o bumerangue atravessa os bobos na ida e na volta (no máximo 2 acertos por alvo), não fere através de cerca nem vidro, e volta sozinho. Some quando o time do dono muda (Infecção). Estado em `PROJECTILE_STATE`.
- **No Online** (protocolo 19, snapshot 23, os mesmos da §26.5): o amigo não prevê o empurrão; o host manda a conta deles no bloco privado (`PREDICT_PUSH`), e só quando ela muda a correção desliza inteira (`PUSH_SMOOTH`). Adivinhar pela velocidade confundia erro comum de predição com empurrão e a câmera escorregava até 1,5 m.
- **Os bots** seguram a carga até ter alvo na mira e mantêm o giro com inimigo visto há pouco (`ai/src/weapon-acts.ts`): a Kettle foi de 44 tiros fracos em 47 para nenhum, o Blender de 14 para 37 abates.
- **Goldens:** nenhum antigo mudou fora o do Gun Game (`c425a697`). Os das 16 armas estão em `weapon-golden.test.ts`, com um caso de recuo, corrida, recarga e troca para as três de gatilho novo.
- **Revisão (Opus, em duas metades):** 3 altas (os telhados, a rajada guardada que atirava sozinha depois de correr, o bot soltando a chaleira sem carga), 7 médias e 16 baixas, corrigidas antes.

### 26.7 A escolha de armas (23/12/2026)

- **As classes** (`game/src/weapon-classes.ts`): 8, com até 4 armas cada; a granada só entra na página das armas e no Arsenal.
- **O seletor da morte** em dois passos (classe → arma): a lógica em `scene/weapon-picker.ts`, a cola em `scene/picker-scene.ts`, o desenho em `ui/src/screens/weapon-picker.ts` (em volta do anel, ou empilhado sem espaço: celular, 3 e 4 vistas). O `match.ts` só chama. A classe em foco vale na hora e só vai para a memória depois de 0,5 s. Zombies, BoboStrike e os dois Royales não têm seletor nem memória (o teste percorre a lista de modos do `format`); com uma arma só, também não.
- **A memória** (`loadout@1`, chave `loadout`, P1 a P4): a última escolha por slot e por classe, as usadas há pouco e as já experimentadas. Fora do backup; guarda os ids que não conhece e nunca regrava um documento de versão maior.
- **A 1ª vida:** offline, a primária, a secundária e o corpo a corpo guardados valem já no 1º nascer (`SimConfig.primaries`, `secondaries?`, `melees?`; sem eles, nada muda). No online valem do 2º em diante.
- **A página das armas** (`weapons-page.ts` sobre `weaponGridScreen`): Personalizada, time do Sandbox e Laboratório. A receita só muda se o conjunto mudar.
- **O Arsenal** (`arsenal.ts`): as 30 armas girando na cena do Ringue à noite, sem shader novo, no pedaço `editors` (a cena o recebe por `SceneRequest.arsenal`). O Testar abre o Treino com a arma na mão e volta para ela.
- **A tabela `strings-editors.pt-BR.ts`** é nova: os textos que só as telas dos editores mostram (617) saíram da primeira partida (~9,5 KB). O que a partida mostra fica em `strings-extra`, mesmo que um editor também mostre; o que o menu mostra antes de baixar qualquer coisa, em `strings.pt-BR.ts`. Cada chave numa tabela só, e o `size-check` reprova a partida que citar um texto dos editores.
- **Revisão (Opus):** 1 alta (o seletor abria no Royale, porque o código comparava com um nome de modo que não existe), 2 médias e 7 baixas, corrigidas antes.

### 26.8 O Gun Game na tela (23/12/2026)

- **Onde mora:** a tira, os avisos, a coroa e a seção do resultado ficam em `game/src/gun-game-hud.ts` (a lógica) e `ui/src/screens/gun-game.ts` (o desenho), dentro do pedaço `editors`: na cena, a primeira partida passava de 1.000 KB. O `game.ts` passa a fábrica em `SceneRequest.gunGame`; com `weapons.ladder` na receita, o loading espera `loadEditors()` e continua desenhando. A sim chega por uma porta (`GunGameSim`), então o pedaço não a importa.
- **A tira** (7 a 29 degraus) fica embaixo do relógio com 1 vista e embaixo do chip P1–P4 no sofá; na contagem, vai para o alto. O kill feed para à direita dela ou desce para o pé (`placeOverlay`, parâmetro `strip`). Em vista com menos de 200 px de altura o cartão encolhe (`LOW_VIEW_PX`). Com o Tab aberto o aviso some.
- **O cartão de subir** mostra a arma nova girando 1 s (`ViewDesc.item` no render: +1 draw só com ela na tela, sem shader novo), a próxima, "+2 de empurrãozinho" e de quem foi a facada. Cair aparece embaixo do "RENASCENDO".
- **A coroa** só aparece com linha de visão (`scene/sight.ts`, um raio a cada 6 quadros por vista) e nunca em cima de um líder invisível. **A marca "NA FACA"** atravessa parede e aponta até o invisível, de propósito: no último degrau, todos sabem onde você está.
- **O fim:** "FULANO FECHOU A ESCADA!" no lugar da faixa de vitória, e o MVP é quem fechou (no fim do tempo, quem chegou mais alto, com o desempate da sim). O resultado mostra o tempo por arma, até o tick do `ended`.
- **Os menus:** as linhas do modo em `gun-game-rows.ts` (Escada no briefing e na Personalizada; Abates por nível, Facada e Empurrãozinho na Personalizada); as que não valem no Gun Game somem sem perder o valor. O modo entrou na lista da sala do Online.
- **Achados no caminho, de antes do M14:** no amigo online, o evento de fim chegava antes do vencedor na view, e a faixa e o som podiam dizer "EMPATE" em qualquer modo: agora os dois esperam a view (`endPending` em `match.ts` e `sound.ts`). No sofá, a vitória do P2 no todos contra todos tocava a derrota.
- **Revisão (Opus):** nenhuma alta, 2 médias (a coroa no invisível, o kill feed em cima da tira) e 8 menores, corrigidas antes.

### 26.9 Os bots e os modos com o arsenal novo (23/12/2026)

- **O jeito de cada arma** (`AI_WEAPON_USE_BY_CODE`, `ai/src/config.ts`): `fireMaxM` (não atira além), `rushM` (corre até lá), `pistolBeyondM` e `swapEmpty` (quando a secundária cobre a primária) e `ladderM` (a distância no Gun Game, hoje só da besta). A troca de mão mora em `weapon-acts.ts` (`sideNow`, `backToPrimary`). O defeito de partida era o alcance: o bot soltava o confete a 11 m, e ele chega a 9.
- **Onde as novas aparecem** (`sim/src/config/weapon-pools.ts`): `ROYALE_LOOT` (as 5 de antes com 65% do peso, as sérias 26%, as malucas e o corpo a corpo 10%), `BOX_POOL` (a Caixa Misteriosa; o Desmontador segue em ~5,5% dos giros) e `spotWeaponFor` (40% dos tipos de arma do mapa viram uma prima nova, por tipo e pela semente, sem mudar o `.bfmap`: nenhum time leva vantagem). O Bobo Chaos também sorteia as novas. As armas de calor ficam fora do Royale: não gastam bala.
- **O corpo a corpo no chão:** a marreta e o bumerangue entram no lugar da faca (`lootSlotFree`) e nunca contam como arma gasta (`pickupSpent`).
- **As primárias dos bots:** 40% novas, também no Zombies (lá só o humano nasce sem a primária). O valor de cada arma no chão está em `ai/src/weapon-worth.ts`. A compra do BoboStrike não mudou.
- **As fichas que mudaram:** a Big Sneeze (dano 10 → 14 por chumbo, mínimo 3 → 6, cone 10° → 7°; K/D na arena 0,06 → 0,39) e a Party Popper (a queda de dano de 3–9 para 4–10 m). As 14 antigas não mudaram.
- **O Gun Game remedido** (8 Normal, Construto): Sorteada 244 s e o último vê 64% da escada; Clássica 203 s e 62%; Maluca 249 s e 61% (era 290 s, com 113 s só na Big Sneeze; agora 49 s); Relâmpago 92 s; Completa 570 s e 72%. A Big Sneeze segue fora da Sorteada (57 s no degrau, acima do teto de 45).
- **A dificuldade não mudou** além do erro: Zombies (onda média 7,3 → 7,2), Horda, Royale Mini (108 s nos dois).
- **Goldens:** nenhum de partida mudou com a IA e as fichas; 20 mudaram de propósito com as armas novas nos modos (as primárias dos bots, a Caixa, o loot, os pontos do mapa), cada um com o motivo no comentário em `golden.test.ts`.
- **Com lista de armas** (`botWeaponMask`, `sim/src/weapon-rules.ts`): o bot sorteia só entre as que a regra dele, a do time e a da partida deixam. Antes toda proibida virava a 1ª permitida (com "Só as novas", 64% de Hiccup; agora 13%). Sem lista, o sorteio é idêntico. O Royale passou a respeitar a lista também: o loot é filtrado ao criar a partida; sem nenhuma arma do loot, só faca, coletes e kits. A regra de armas de um bot não filtra o que ele pega do chão.
- **Revisão (Opus):** nenhuma alta, 3 médias (a mistura por lista, a Big Sneeze que matava de um tiro contra a parede, a lista ignorada no Royale) e 5 baixas, corrigidas. Conferido em 96 sementes: o gerador da Fazenda cai tanto quanto antes (38 e 33 quedas, z = 0,75).

### 26.10 O fechamento do M14 (24/12/2026)

- **O critério de pronto** (`PLANO_M14.md`): as 16 na mão, com som, modelo, animação e bots que as usam; o Gun Game do começo ao fim no Edge headless (mudo), no sofá e com um convidado no Online; menu 348,1 KB, primeira partida 998,7 KB, 7 programas de shader, `portcheck` verde; a Sorteada em 244 s.
- **Falta o que só o Erick faz:** ouvir os sons (tudo foi testado no mudo), principalmente os laços do Hair Dryer e do Blender no Switch, e as perguntas AO1–AO7.
- **Para depois:** guardar o melhor tempo de cada escada; uma dieta da primeira partida (sobra 1,3 KB); as armas novas na loja do BoboStrike e na Horda Armada.
