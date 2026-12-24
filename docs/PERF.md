# Desempenho: medições e tetos

> Orçamentos são medidos, não estimados (tecnico.md §1.8). Este arquivo guarda as **medições** (painel F2, bench
> headless, size-check, Teste Zero) e o **histórico dos tetos** por perfil. Os orçamentos-alvo estão em
> `docs/design/tecnico.md` §16; não copie os números de lá para cá, registre o que foi medido.
>
> Estado: medições do port do boneco do FutBobo (04–07/11/2026: §1e e as linhas novas no topo das demais seções; as
> linhas anteriores de skins, rig, bobo e hitbox são do bobo A e estão marcadas como históricas), do M0 (02/11/2026), da integração do M1, da etapa de medições do M1 (03/11/2026: Construto no PC de
> referência com a RTX 2050 e a Intel UHD, e no Eden), da verificação do M1 (rodada curta no PC com o relatório v2) e
> das escolhas dos prints (#50–#54: custos no §1d; Eden, PC e tamanhos do passo 5 no §1b, §2, §3 e §4). As do Switch
> real (Teste Zero no console, 08/11/2026) estão no topo do §1b e do §4.

## Como registrar

- Uma linha por medição, a mais nova no topo da tabela da seção.
- Sempre com: data, versão/codinome + commit (ou "local"), aparelho, cena e configuração (viewports, bots, perfil).
- Mudança de teto de perfil vai na seção "Histórico dos tetos", com o motivo e a medição que justificou.
- Itens marcados [T0] no tecnico.md são confirmados aqui.

## 1. Sim + IA headless (bench)

Golden: Bobo Warfare TDM, 8 bots, semente 42, 3.600 ticks.

| Data | Build | Máquina | Bots | ms/tick sim (p50/p90) | ms/tick IA (p50/p90) | Hash golden | Observação |
|---|---|---|---|---|---|---|---|
| 09/11/2026 | 0.0.1 local (M2, fase 3h: assistência de mira) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `5ee925a0` | Igual à 3g: a assistência é do cliente e o golden não tem humanos. Fecha a fase 3 (IA). |
| 09/11/2026 | 0.0.1 local (M2, fase 3g: personalidades) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `5ee925a0` | 11 abates, 87 tiros, placar 5×6, 2 caixinhas, 7 granadas: a semente 42 sorteou um minuto mais parado. Média de 8 sementes (1–8): 14,8 abates e 238 tiros por minuto (sem personalidade: 15,4 e 256; alongando a distância do Camper e do Estrategista: 13,6 e 225). Balance em ordem (Tryhard × Suado 79,0%, 6,1 s). As fases 3e e 3f não mudaram o golden. |
| 09/11/2026 | 0.0.1 local (M2, fase 3d: N2 da IA) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `856785f5` | 17 abates, 134 tiros, placar 8×9, 5 caixinhas, 8 granadas. Os bots Normal seguram o ângulo, flanqueiam, recuam e jogam granada. Balance em ordem (Tryhard × Suado 83,7%, 5,8 s). |
| 09/11/2026 | 0.0.1 local (M2, fase 3c: N1 da IA) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `c3f257c6` | 18 abates, 152 tiros, placar 5×13, 7 caixinhas. Os bots Normal (N2) sabem de onde tomaram dano, correm para a cobertura e patrulham olhando em volta. Balance em ordem (Tryhard × Suado 83,7%, 5,2 s). As fases 3a e 3b não mudaram o golden. |
| 08/11/2026 | 0.0.1 local (M2, fase 2b: caixinha e Destravar) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `d0ba0eca` | 22 abates, 205 tiros, placar 8×14. Quem morre deixa a caixinha de munição e os bots pegaram 4; nenhum bot precisou do Destravar em 60 s no Construto. Balance igual (Tryhard × Suado 84,0%, 6,2 s). |
| 08/11/2026 | 0.0.1 local (M2, fase 2a: regras da partida) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `b26c3ec1` | mesmo combate da fase 1d (24 abates, 204 tiros, 9×15): só o hash mudou, porque o estado ganhou assistências, agressores recentes, contagem e vencedor do FFA. O spawn pontuado não trocou nenhum ponto no Construto. Balance igual (Tryhard × Suado 84,0%, 5,0 s). |
| 08/11/2026 | 0.0.1 local (M2, fase 1d: a IA usa as armas) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `b66afdf7` | 24 abates, 204 tiros, placar 9×15. Os bots sorteiam a primária (`botPrimaries`) e a IA usa cada arma; o foguete não gera `shot` e a escopeta gera 8 por disparo. `npm run balance` (fuzil): os 5 níveis em ordem, o par mais apertado é Tryhard × Suado com 84,0% |
| 08/11/2026 | 0.0.1 local (M2, fase 1b: projéteis) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `28969b8b` | mesmo combate da fase 1a (21 abates, 304 tiros, 7×14): só o hash mudou, porque o estado ganhou a granada cozinhando e o pool de projéteis (os bots do golden não usam foguete nem granada) |
| 08/11/2026 | 0.0.1 local (M2, fase 1a das armas) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `81150d3b` | 21 abates, 304 tiros, placar 7×14 (antes 22, 334, 8×14). Muda por causa dos campos por slot no estado (loadout, munição, ADS, rajada) e do padrão horizontal fixo do recuo do fuzil (0,12°, ruído de 0,15° para 0,08°), que muda a mira dos bots |
| 07/11/2026 | 0.0.1 local (port do boneco, CP2, portão final) | i5-12450H, Node 26.7 (Vitest; e `--jitless` sobre bundle) | 8 | — | — | `cb50303f` | 22 abates, 334 tiros, placar 8×14; igual com e sem JIT (partida 1.958 ms jitless, medida pela F5). Muda por causa das 12 hitboxes por osso e da tabela de jogo (`9324de80`), da mira da IA e do corte dos braços; os bots Normal do golden passaram 0 tick agachados ou deslizando, então a cabeça que só levanta e o corte dos braços não mexeram nele (dos 30 acertos de braço, nenhum foi alterado). Antes do port: `372dcaea` |
| 04/11/2026 | 0.0.1 local (port do boneco, CP1, passo 1: altura B + 5 aberturas) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `079f5850` | bobo A ainda (hitbox de 6 partes), mas com 1,75 m, olho 1,55 m e as 5 aberturas do Construto a 2,0 m; o mesmo hash saiu no passo 2 (contratos aditivos) |
| 03/11/2026 | 0.0.1 local (correção da revisão das escolhas) | i5-12450H, Node 26.7 (Vitest; e `--jitless` sobre bundle) | 8 | — | — | `372dcaea` | 22 abates, 231 tiros, placar 8×14, 0 ticks agachados; igual com `--jitless` (partida 2.092 ms). Causa: a régua `print:altura` foi para o plano z = 78,5 (sem paralaxe) com o fundo de concreto liso e a cobertura de parede de teste: 4 nós a menos FORA da área (7.165 → 7.161), e o passeio sorteia `rng.int(0, nodeCount)`. Nada mudou dentro da área jogável (4.599 nós jogáveis, 25 componentes, as mesmas ligações) |
| 03/11/2026 | 0.0.1 local (escolhas dos prints, ponto de controle 2, FINAL) | i5-12450H, Node 26.7 (Vitest; e `--jitless` sobre bundle) | 8 | — | — | `cf65a778` | 22 abates, 359 tiros, placar 13×9, 0 ticks agachados; igual com `--jitless`. Causas: a #53 (corpo e AABB 1,625, olho 1,425: colisão, visão dos bots, hitbox em pé) leva `00f01aac` → `4346c24a` no mesmo mapa; a régua `print:altura` tira 9 nós (7.174 → 7.165) e o passeio sorteia `rng.int(0, nodeCount)` → `cf65a778`. A hitbox agachada não entra (os bots Normal não agacham) |
| 03/11/2026 | 0.0.1 local (escolhas dos prints, ponto de controle 1, intermediário) | i5-12450H, Node 26.7 (Vitest; e `--jitless`) | 8 | — | — | `00f01aac` | só a #52: as 7 props do dobro colidem e entram na navegação, e o barril do dobro foi de x 23,9 para 23,6 (no lugar antigo dá `8578936f`); 20 abates, 275 tiros, 10×10 |
| 03/11/2026 | 0.0.1 local (verificação do M1) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `b452f553` | o mapa mudou na verificação (pista de leitura com sebe, estrada e fecho na borda, painéis do galpão, contraforte de densidade); 18 abates e 228 tiros |
| 03/11/2026 | 0.0.1 local (medições do M1) | i5-12450H, Node 26.7 | 8 | — | — | `a15e05de` | golden conferido de novo depois da correção do hash do céu (só shader; a sim não muda). `npm run balance`: 3.000 duelos em 2,1 s, ordem dos 5 níveis ok (o par mais apertado: De boa × Pela vibe, 84,6%) |
| 03/11/2026 | 0.0.1 local (integração do M1) | i5-12450H, Node 26.7 (Vitest) | 8 | — | — | `a15e05de` | golden no **Construto real** (`.bfmap` + blocos + props do `.bfmodel` + `nav`), montado pelo caminho do loading do jogo; 26 abates e 208 tiros em 3.600 ticks; ~0,6 s por partida no Vitest |
| 03/11/2026 | 0.0.1 local (frente sim-ia) | i5-12450H, Node 26.7, máquina dividida | 4 humanos + 24 zumbis | 0,111 média / 1,463 p99 | 0,072 / 0,981 | — | total 0,182 / 2,923 (máx 8,28); variou entre rodadas (outra deu total p99 1,18) |
| 03/11/2026 | 0.0.1 local (frente sim-ia) | idem | 4 humanos + 48 bots | 0,076 / 0,191 | 0,069 / 0,383 | — | total 0,145 / 0,512 (máx 2,70) |
| 03/11/2026 | 0.0.1 local (frente sim-ia) | idem | 1 humano + 24 bots | 0,052 / 0,192 | 0,043 / 0,357 | — | total 0,095 / 0,445 (máx 2,51) |
| 03/11/2026 | 0.0.1 local (frente sim-ia) | idem | 4 humanos + 12 bots | 0,046 / 0,272 | 0,031 / 0,285 | `bf9caca1` (sintético) | total 0,077 / 0,499 (máx 2,13); colunas = média / p99 por tick a 60 Hz, com o `nav` real (`npm run bench:sim`) |
| 02/11/2026 | 0.0.1 `b01de7b` publicado | 9,7 KB (index.html servido) | 339,0 KB | — | **432 ms (FCP)**: critério 2 do M0 ok | 1.789 ms / — | `smoke:web --url https://erereck.github.io/boboforces/` daqui (Edge 156 headless, perfil limpo, 1ª visita; HTML em 325 ms). No CI do GitHub (Edge 156 + SwiftShader, servidor local): splash 736 ms, menu 2.098 ms |
| 02/11/2026 | 0.0.1 local (revisão do M0) | i5-12450H, Node 26.7 | 8 | — | — | `e3f37a6e` | 36.000 ticks depois do aquecimento em 314 ms (8,7 µs/tick sim + IA). **Alocação no laço quente (regra 11) ainda existe:** 16 GCs menores (total 3,5 ms, maior 0,65 ms) e heap +3,3 MB nesses 36.000 ticks; vem de doubles encaixotados em funções numéricas não inlinadas, não de arrays/closures no fonte. Acompanhar no F2 e no Teste Zero (pausa de GC ≤ 5 ms) antes de mexer (tecnico.md §16.3) |
| 02/11/2026 | 0.0.1 local (revisão do M0) | i5-12450H, Node 26.7 | 8 | — | — | `a1a14dc9` (30 Hz) | mesma partida com `hz: 30`: 50 × 51 abates e 1.608 × 1.562 tiros em 60 s (60 × 30 Hz), 36 ms para 1.800 ticks |
| 02/11/2026 | 0.0.1 local | i5-12450H, Node 26.7 | 8 | 0,004 / 0,010 | 0,006 / 0,013 | `f991a92c` | 3.600 ticks em ~49 ms (0,014 ms/tick com IA), 2ª execução (JIT aquecido) |
| 02/11/2026 | 0.0.1 local | i5-12450H, Node 26.7 | 2 (duelo) | — | — | — | `npm run balance`: 3.000 duelos em 1,9 s, ordem dos 5 níveis ok |

## 1b. Loading do Construto (M1)

Etapas do `scene/load.ts` (o relatório do bench traz a mesma linha `loading_ms`). Meta do Switch: ≤ 4 s (tecnico.md
§24.3).

| Data | Build | Onde | Total | assets | texturas | luz | malha | nav | skins | shaders | Observação |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 08/11/2026 | 0.0.1 local (`2d17e81+`, `nxjs.ini` sem Sparkplug) | **Switch (console)**, nx.js 1.0.0-beta.7 com JIT (Maglev + TurboFan), **1ª cena depois do boot**, 3 boots (JOGAR no portátil, JOGAR na dock, bench GPU na dock) | **4.979–5.041 ms** | 447–456 | 155–161 | 706–718 | 890–906 | **1.416–1.431** | 182–189 | **940–1.001** | figuras 131–144. **Item 13 reprova** (meta 4 s): é a 1ª cena que o jogador vê. A nav é a maior etapa e os shaders compilam frios (~1 s). Assets = chegada 78–94 + decodificação 358–361 |
| 08/11/2026 | idem | Switch, **2ª cena** do mesmo boot (renderer e programas já prontos) | 3.106–3.154 ms | 368–371 | 41–43 | 661–670 | 868–874 | 864–874 | 107–109 | 74–106 | figuras 74–76. Dentro da meta: shaders −0,9 s (programas no cache do three) e nav −0,55 s (JIT mais quente) |
| 08/11/2026 | idem | Switch, **3ª e 4ª cenas** | 1.451–1.525 ms | 177–190 | 24–53 | 205–254 | 408–417 | 247–457 | 60–62 | 72–92 | figuras 88–99. Com o JIT aquecido, luz, malha e nav caem 2–6× contra a 1ª cena |
| 08/11/2026 | idem | Switch, plano B (atlas + float) depois de 4 cenas, renderer recriado | 2.812 ms | 761 | 129 | 175 | 409 | 95 | 53 | 1.040 | figuras 60. Shaders e texturas de novo (o renderer novo não tem cache). **O app caiu ~1 s depois** (TESTE_ZERO.md §8c) |
| 07/11/2026 | 0.0.1 local (port do boneco, portão final) | Eden, NRO (caminho novo), 4 vistas, 12 bots, 50 m, 20 s | 4.993 ms | 1.071 | — | 773 | 770 | 661 | 226 (meta 180; antes ~300) | 687 | etapa nova **figuras 250 ms** (tabela de jogo + gabaritos; o plano pedia ≤ 75 ms: não cumpre, plano B = tabela gerada no build). Antes do port 4.980–5.090 ms. 10 skins, 0 estouro |
| 08/11/2026 | 0.0.1 local (farda #58) | Eden, NRO, 4 vistas, 12 bots, 50 m, 20 s (aberto no virtual display) | 5.310 ms | 1.117 | — | 795 | 807 | 703 | 237 | 802 | figuras 259 ms. Todas as etapas subiram 4–6% juntas (shaders +17%), inclusive as que a farda não toca: é o estado da máquina, não a pintura (no PC a skin com a farda custa 0,36–0,48 ms jitless). 10 skins, 0 estouro |
| 08/11/2026 | 0.0.1 publicado (`2d17e81`) | Galaxy A36, Brave, em pé (576×966, dpr 1,5), 1 vista, 12 bots, 50 m | 573 ms | 131 | 16 | 107 | 150 | 107 | 12 | 43 | figuras 15 ms; 10 skins, 0 estouro |
| 08/11/2026 | 0.0.1 publicado (`2d17e81`) | Galaxy A04s (Exynos 850, Mali-G52 MP1: mais fraco que o Redmi Note 13), Brave, em pé (617×1102, dpr 1,5), 1 vista, 12 bots, 50 m | 5.121 ms | 1.101 | 95 | 477 | 839 | 700 | 76 | 1.586 | figuras 98 ms; os shaders no Mali são a maior etapa (1,6 s). O M1 não tem meta de loading no celular (a de 4 s é do Switch) |
| 07/11/2026 | 0.0.1 local (port do boneco, portão final) | Edge 156 headless (Intel UHD), `smoke:web`, 4 vistas, 8 bots | 600 ms | — | — | — | — | — | 10 | — | figuras 12 ms (tabela de jogo + gabaritos). Antes do port: skins 12 ms e total 326 ms (linha de 03/11, mesma máquina e método); o aumento não foi decomposto etapa a etapa no relatório do portão |
| 04/11/2026 | 0.0.1 local (port do boneco, integração do jogo) | Edge 156 headless, `npm run bench -- --views 4 --bots 12 --duration 8` (pcSplit) | — | — | — | — | — | — | 14 | 240 | figuras 13 ms; 19 skins (6 looks × 3 + zumbi), 0 estouro, 7 gabaritos |
| 03/11/2026 | 0.0.1 local (escolhas dos prints, passo 5) | Edge 156 com janela, RTX 2050 (`--gpu-alto`), 4 vistas, 24 bots, 2 rodadas | 571–624 ms | 82–107 | 12–13 | 54–58 | 94–98 | 58–69 | 12–13 | 236–286 | contra a verificação (570 ms: 86 / 19 / 64 / 89 / 64 / 8 / 234): skins +4–5 ms (o custo da #51 no PC); malha +5 a +10%, dentro da faixa 77–114 das medições do M1; o resto no ruído |
| 03/11/2026 | 0.0.1 local (escolhas dos prints, passo 5) | Eden, NRO, 1 vista, 24 bots, 90 m | 5.087 ms | 1.264 | 313 | 758 | 777 | 660 | 300 | 748 | assets = chegada 715 (a maior das 4 rodadas, amostra única: é a espera do 1º frame do título) + decodificação 533. Log `local/eden/runtime-2026-11-04T00-14-23-964Z.log` |
| 03/11/2026 | 0.0.1 local (escolhas dos prints, passo 5) | Eden `master-faaf1bac64`, NRO 57,22 MB (sha256 `9111a7cb…`), 4 vistas, 12 bots, 50 m, 3 rodadas, bench aberto depois de um frame do título | 4.975–5.066 ms | 1.131–1.195 | 314–327 | 740–750 | **775–826** | 667–685 | **299–305** | 724–767 | Contra a pós-verificação (4.994–5.170 ms), o **total fica igual**. **Assets:** chegada 579–603 + decodificação 531–598 ms, 17 arquivos em 2 frames (antes 548–574 + 643–663, 18 arquivos). A decodificação caiu ~115 ms com o `skinparts@2` e sem a `densidade32.png`; a frente previa −160 a −180. **Skins** +85 ms (+40%): 10 aparências × (compor + `expandSkin` + nível 1 + 4 camadas), ~30 ms por skin. A integração previa ~1,7× (~365 ms) e deu 1,4×. **Nav** −50 ms (7.165 nós). **Shaders** até −45 ms (programa 4 sem casco). **Malha +9 a +17%, sem causa fechada.** A geometria não mudou: 165.821 vértices, eram 166.073. No Node, com JIT frio, a malha deu 104 ms (era 99); jitless deu 890–967 (a referência era 849, amostra única). Hipóteses: uma coleta de memória dentro do loading (o heap depois do loading é 23,8–24,5 MB, era 32,5) ou o `setMap` (props do dobro, passe de atores). Ainda **passa de 4 s**. Logs: `local/eden/runtime-2026-11-04T00-12-06-810Z.log`, `…T00-13-22-244Z…` e `…T00-16-00-694Z…` **[histórico: medido com o bobo A; o port está no §1e]** |
| 03/11/2026 | 0.0.1 local (escolhas dos prints) | Edge 156 headless (Intel UHD), 4 vistas, 8 bots | 326 ms | 65 | 14 | 59 | 91 | 53 | 12 | 30 | `smoke:web` com shaders quentes. Skins = 10 aparências × (compor + `expandSkin` + nível 1 + 4 camadas subidas em laço); no Eden falta medir (a proporção prevê ~1,7× as 215 ms de antes, menos ~0,17 s de decodificação do `partes64` na etapa assets) **[histórico: medido com o bobo A; o port está no §1e]** |
| 03/11/2026 | 0.0.1 local (pós-verificação) | Eden, NRO, 1 e 4 vistas, bench aberto DEPOIS de um frame do título | 4.994–5.170 ms | 1.194–1.240 | 305–311 | 737–745 | 708–710 | 729–730 | 215–217 | 769 | o bench passou a esperar o título (como JOGAR no menu): −0,25 s em assets. Assets = chegada dos arquivos ~0,55 s (só 2 frames; ler os 18 do RomFS leva < 10 ms, e a leitura síncrona não mudou nada) + decodificação ~0,65 s. Ainda **passa de 4 s** |
| 03/11/2026 | 0.0.1 local (pós-verificação) | Eden, NRO, bench aberto no boot (como antes) | 5.263–5.541 ms | 1.439–1.450 | 302–312 | 787–795 | 699–714 | 722–745 | 211–223 | 753–768 | mesma build: a diferença para a linha de cima é o primeiro desenho da UI (programa, atlas) dentro do loading |
| 03/11/2026 | 0.0.1 local (pós-verificação) | Node 26.7 `--jitless` (esbuild), etapas isoladas, sem frames | — | 263 (só decodificação) | 2 | 568 (83 grade e colisores + 485 job) | 849 | 223 | — | — | referência de interpretador: a malha e a luz andam parecido com o Eden; a nav fica 3,3× mais rápida que lá. 166.073 vértices, 9 regiões. Com JIT: decodificação 41, luz 67, malha 99, nav 83 |
| 03/11/2026 | 0.0.1 local (verificação do M1) | Eden, NRO, 4 vistas, 12 bots, 50 m (sondas tardias DEPOIS do bench) | 5.453 ms | 1.487 | 316 | 845 | 731 | 771 | 223 | 781 | ainda **passa de 4 s**; o A/B com as sondas por cima deu 6.175 ms (+0,7 s) e o seguinte, sem elas, 5.335 ms |
| 03/11/2026 | 0.0.1 local (verificação do M1) | Edge 156 com janela, RTX 2050, 4 vistas, 24 bots | 570 ms | 86 | 19 | 64 | 89 | 64 | 8 | 234 | depois das correções (mapa novo: sebe, fecho, painéis; nada mudou no custo) |
| 03/11/2026 | 0.0.1 local (medições do M1) | Eden `master-faaf1bac64` (i5-12450H + RTX 2050), NRO, 4 vistas, 12 bots, plano B (atlas + float) | 6.347 ms | 1.742 | 389 | 794 | 980 | 819 | 231 | 873 | o atlas sobe 70 ms a mais que o array |
| 03/11/2026 | 0.0.1 local (medições do M1) | Eden, NRO, 1 vista, 24 bots, 90 m | 6.285 ms | 1.722 | 319 | 790 | 1.005 | 812 | 233 | 853 | |
| 03/11/2026 | 0.0.1 local (medições do M1) | Eden, NRO, 4 vistas, 12 bots, 50 m | 6.035 ms | 1.503 | 325 | 790 | 1.013 | 808 | 241 | 839 | **passa de 4 s** de novo (5,8 s na integração; a variação vem de assets e shaders). **Verificação do M1:** nas 3 rodadas de 03/11 9h as sondas tardias (8, 19, 20, 21) rodaram no meio do loading (caminho do `bench.json`) e somaram 0,2–0,5 s, quase tudo em `assets`; o loading limpo no Eden é ~5,8 s (rodadas sem a sonda por cima: 5,82–5,84 s). Corrigido: com o `bench.json` elas rodam depois do relatório. Luz + malha + nav = 2,6 s: é o que a pré-malha e a navegação no `.bfmap` tirariam |
| 03/11/2026 | 0.0.1 local (medições do M1) | Edge 156 com janela, RTX 2050 (`--gpu-alto`), 9 rodadas do bench | 536–667 ms | 85–132 | 12–24 | 54–81 | 77–114 | 58–78 | 8–13 | 219–281 | com o cache de shader do Edge já quente |
| 03/11/2026 | 0.0.1 local (medições do M1) | Edge 156 com janela, Intel UHD, 4 vistas, 24 bots | 1.072 ms | 73 | 11 | 58 | 92 | 55 | 8 | 767 | primeira rodada na Intel depois de trocar o shader: compilação fria |
| 03/11/2026 | 0.0.1 local (medições do M1) | Edge 156 headless (Intel UHD), 4 vistas, 8 bots | 879 ms | 130 | 12 | 52 | 95 | 54 | 10 | 525 | `smoke:web` logo depois do `npm run build` (shaders frios) |
| 03/11/2026 | 0.0.1 local (integração) | Eden (i5-12450H + RTX 2050), NRO, fatia de 90 ms | 5.808 ms | 1.426 | 303 | 789 | 1.000 | 813 | 237 | 736 | **passa de 4 s** (item 13). Etapas somam 5,3 s. (Correção depois da verificação: o nx.js 1.0.0-beta.7 roda V8, não QuickJS; o `Switch.memoryUsage()` devolve o `HeapStatistics` do V8. Se o console tem JIT, só o Teste Zero diz.) Se o console der o mesmo, entram a pré-malha e a navegação no `.bfmap` (tecnico.md §6.2) |
| 03/11/2026 | 0.0.1 local (integração) | Eden, NRO, fatia de 24 ms | 7.069 ms | 1.440 | 305 | 780 | 737 | 755 | 220 | 675 | 2,2 s do total eram espera de frame entre fatias curtas: por isso a fatia subiu para 90 ms |
| 03/11/2026 | 0.0.1 local (integração) | Edge 156 com janela (Intel UHD), 4 vistas, 24 bots | 530 ms | 162 | 12 | 52 | 87 | 73 | 9 | 133 | `npm run bench` |
| 03/11/2026 | 0.0.1 local (integração) | Edge 156 headless (Intel UHD), 4 vistas, 8 bots | 475 ms | 143 | 15 | 60 | 91 | 53 | 8 | 93 | `smoke:web` |
| 03/11/2026 | 0.0.1 local (frente mundo) | Node 26.7, Construto sintético | — | — | — | 58 frio / 32–47 quente | 94 frio / 48–73 quente | — | — | — | 98 fatias de luz (maior 1,8–6,6 ms); 25.320 quads opacos de 93.748 faces; 62.596 triângulos, 1,79 MB de malha |
| 03/11/2026 | 0.0.1 local (frente mapa-nav) | Node 26.7, `.bfmap` real | — | — | — | — | — | 40 (63 na 1ª) | — | — | 7.187 nós; A* entre spawns média 0,18 ms, p99 0,84 ms |
| 03/11/2026 | 0.0.1 local (frente render-mundo) | Edge, cena sintética | — | — | — | — | — | — | — | 98–304 frio / 20–54 com cache | aquecimento dos programas |

## 1c. Custos medidos pelas frentes do M1 (03/11/2026, 0.0.1 local, i5-12450H)

Medidos por cada frente na sua bancada, antes da integração (Node 26.7 ou Edge 156 deste PC). Valem como ordem de
grandeza do custo de cada peça; o frame de verdade está nas seções 2 e 4.

| Frente | Onde | Medida | Valor | Observação |
|---|---|---|---|---|
| world | Node, Construto sintético 160×48×160 (29 chunks, 18 regiões, 12 com conteúdo) | luz (céu, sol, emissivo) | 58 ms frio, 32–47 quente, 98 fatias (maior 1,8–6,6 ms) | `BF_WORLD_BENCH=1 npx vitest run --project world src/construto-synthetic.test.ts` (sob o Vitest sai 10–20× mais lento que no Node puro) |
| world | idem | malha (greedy por textura, AO, vértice de 12 bytes) | 94 ms fria, 48–73 quente; 93.748 faces → 25.320 quads (4.642 sem luz nem AO; 6.457 só com AO); 62.596 triângulos, 125.392 vértices, 1,79 MB (região: média 153 KB, máx 488 KB) | o gradiente de céu dentro dos prédios é o que mais segura a fusão |
| world | idem | `sweepAabb` só com cubos | 0,5–0,9 µs (M0: 0,3 µs) | resultado idêntico bit a bit ao do M0 |
| mapa-nav | Node, `.bfmap` real | arquivo | 9,6 KB comprimido (79 KB cru); 80.998 células, 25 chunks, 1,6 MB na memória, 35 tipos de bloco | |
| mapa-nav | idem | navegação | 7.187 nós (4.609 jogáveis); montagem 40 ms (63 ms na 1ª; 76–87 ms no `mapc` desta etapa) | |
| mapa-nav | idem | A* | entre spawns (756 buscas): média 0,17–0,18 ms, p99 0,73–0,84 ms, máx 1,4 ms; pares sorteados: p99 1,5 ms, até 19 fatias de 256 nós | pool de 8 áreas de trabalho (~1,4 MB) |
| mapa-nav | idem | linha de visão | maior medida 47,75 m (declarada 50 m); 3,77 milhões de raios em ~1,0 s no `mapc` | travessia TDM 10,2 s (GDD pede 12–18 s; M2) |
| texturas | Node | `texgen` | geração 1,7 s, `--check` 0,5 s; PNG `blocos16` 5,9 + 11,1 KB de mips, `modelos64-materiais` 3,1 + 4,3 KB; na GPU com mips: 82,6 KB e 192 KB | saída idêntica byte a byte em duas execuções |
| skins-modelos | Node | `skingen` / `modelgen` | ~1,6 s / ~1,0 s; 37 peças em 65 camadas; `.bfmodel` 9.374 B com 15 camadas (o caixote grande entrou na integração); armas 132/168/228 triângulos, props ≤ 300 (jipe 268) | **[histórico: medido com o bobo A; o port está no §1e]** |
| render-mundo | Edge, cena sintética | `gpuMs` (do começo do `renderViews` até o `gl.finish` voltar) | 0,2–0,4 ms com 1 vista, 1,0 ms com 4 | as 4 rotas (array/atlas × int/float) sem erro de GL e com os mesmos pixels |
| render-mundo | idem | memória projetada dos arrays completos | `blocos16` 349 KB e `modelos64` 2,80 MB; no atlas 737 KB e 3,42 MB | |
| render-atores | Edge headless, passes empacotados | bobo inteiro | 146 triângulos (6 partes + rosto, caixa interna e externa); cena de teste 19 draws e 2.452 triângulos | 2 programas para todos os materiais **[histórico: medido com o bobo A; o port está no §1e]** |
| render-atores | CPU deste PC | rig de 68 atores / 500 cubinhos / 96 corpos do desmonte | 0,07–0,15 / 0,10–0,18 / 0,12–0,22 ms por frame | sem alocação nem iterador nos laços por frame (o nx.js interpreta) **[histórico: medido com o bobo A; o port está no §1e]** |
| ui-fontes | Node | 4 HUDs + placar + F2 | 28–39 µs; 44–50 comandos por vista, 16 do placar, 372 do F2 | ~1 coleta de memória a cada 11 s com o F2 aberto e a cada 44 s com o HUD de 4 vistas (encaixotamento de números no V8) |
| ui-fontes | Node | atlas das fontes | `ui-fonts` em uso 134 KB (mesmo SHA-256); candidatas: Russo One 90,6 KB, Chakra Bold 102,3, Saira 119,7, Chakra SemiBold 127,5 (encolhida para 22 px) | qualquer par de candidatas passa dos 131 KB de hoje: o par escolhido vai precisar de corte de glifos |
| switch-audio | Node | `audioconv` | 4 MP3 mono, 14,7 KB, ~3 s (Edge decodifica o OGG) | rodado de novo nas medições: byte a byte igual |

## 1d. Escolhas dos prints do M1 (#50–#54; 03/11/2026, 0.0.1 local, i5-12450H)

Custos medidos pelas frentes e pela integração ao aplicar as escolhas do Erick. "jitless" = Node 26.7 `--jitless` sobre
bundle do esbuild (referência de interpretador para o nx.js); "JIT" = Node normal. A máquina estava dividida com as
outras frentes, então valem como ordem de grandeza; a etapa skins no Eden e no console é o que confirma.

| Frente | Onde | Medida | Antes → depois | Observação |
|---|---|---|---|---|
| skins-modelos (#51) | jitless, 3 rodadas alternadas | decodificar `partes64.png` | 87,7–104,6 → **24,2–32,0 ms** | `skinparts@2`: só os ladrilhos 32×32 usados (66 ladrilhos; a tira tem 67.584 px, era 266.240). Estimativa no Eden pela proporção de 2,5×: −0,16 a −0,18 s na etapa assets (falta medir) **[histórico: medido com o bobo A; o port está no §1e]** |
| skins-modelos | jitless | compor uma skin (`composeSkin`) | 2,3–3,5 → 1,8–2,5 ms | varre só os ladrilhos usados **[histórico: medido com o bobo A; o port está no §1e]** |
| skins-modelos | jitless | ampliar uma skin | `buildDensitySkin` 6,6–9,7 → `expandSkin` **1,4–1,8 ms** (1,5–2,3 com o nível 1) | tabelas feitas uma vez por processo: 2,4–2,6 ms **[histórico: medido com o bobo A; o port está no §1e]** |
| skins-modelos | jitless / JIT | compor + ampliar + nível 1, por skin | **3,7–4,4 ms** / 0,37 ms | o M1 compõe 10 skins no loading **[histórico: medido com o bobo A; o port está no §1e]** |
| skins-modelos | arquivos | `partes64.png` / `.json` | 8.625 → **4.682 B** / 4.215 → 3.786 B | `densidade32.png` (7.721 B) saiu **[histórico: medido com o bobo A; o port está no §1e]** |
| render-mundo (#51) | jitless, 10 skins sintéticas (~45% opacas) | mips na CPU por skin | 1 camada a partir do nível 0: 2,0–2,1 ms → 4 camadas com o nível 1 dado e cobertura por histograma: **1,59–1,66 ms** (JIT: 0,21 → 0,12) | sem o histograma 2,05–2,33 ms; sem o nível 1 dado 5,5–5,6 ms |
| render-mundo | jitless | células do atlas (plano B) por skin | 3,44–3,56 → **0,45–0,49 ms** | o 3º nível do `modelos64` soma ~0,04 ms |
| render-mundo | jitless | `setTextures` na rota atlas | `blocos16` (256 camadas) 23,6 → **10,0 ms**; `modelos64` (90 camadas, 3 níveis) **12,5 ms** (81,7 texel a texel) | o 3º nível soma 116.640 B ao atlas (`modelos64` = 2,34 MiB) |
| render-mundo | Edge headless, Intel UHD (ANGLE/D3D11) | GPU de verdade, as duas rotas | rota array: 7 níveis × 10 camadas iguais à CPU (0 bytes de diferença); atlas: níveis 0–2 iguais; `getError` 0 | 28 `texSubImage3D` por skin (4 camadas × 7 níveis, profundidade 1); 12 células no atlas |
| render-atores (#50, #51) | — | programa 4 | uniforms próprios 9 → 2 nomes (23 → 2 vec4); bobos 13 → 7 `InstancedMesh` por conjunto; 146 triângulos por bobo | sem casco, sem `uDensity*`; a camada da parte é conta em float (`aVert.x = −1 − k`) **[histórico: medido com o bobo A; o port está no §1e]** |
| render-atores (#52) | 348 cenas sorteadas (≤ 8 grupos a ≤ 10 m, teto 8) | teto de grupos de props | corte pelo centro esconderia grupos a ≤ 10 m em 77 cenas → pela superfície (`max(0, dist − raio)`) em **0** | sem alocar |
| render-atores | — | rascunho da CPU do cache de skins | 16 → 80 KB (64 + 16) | reserva de 64 camadas = 16 skins; as 10 do M1 cabem sem estouro **[histórico: medido com o bobo A; o port está no §1e]** |
| sim-ia (#53) | 400 mil tiros sorteados contra o agachado, 5 a 30 m | hitbox agachada | envolvente (AABB) 0,108 µs → orientada (OBB) **0,120 µs** por chamada | a envolvente acertava ar em 7,9% e trocava a categoria em 22,9%; cabeça nos acertos 32,7% → 46,3% **[histórico: medido com o bobo A; o port está no §1e]** |
| sim-ia | `npm run balance`, semente 42 | robô de balanceamento | precisão 3,4 / 7,9 / 16,9 / 31,0 / 37,5%; headshot 35,4 / 46,4 / 57,6 / 55,7 / 66,1% | ordem dos 5 níveis ok; mexe no máximo 0,4 ponto; TTK igual; 2,2 s **[histórico: medido com o bobo A; o port está no §1e]** |
| mapa-nav (#52) | `npm run mapc` | dose dobro jogável (passo 1) | nós 7.183 → 7.174 (jogáveis 4.608 → 4.599), componentes 25, fontes de luz 5 → 6, `.bfmap` 9.765 → 9.772 B | o barril do dobro foi para x = 23,6 (o nó ilhado religou; em 23,7 ilha de novo) |
| mapa-nav (#53) | `npm run mapc` (combinado, integração) | Construto final | **7.165 nós (4.599 jogáveis), 25 componentes**; walk 45.140, step 222, jump 179, drop 468, crouch 10; montagem 94 ms; 28 spawns (6 + 6 + 16), A* 756 buscas média 0,17 ms, p99 0,73–0,78, máx 1,4; travessia TDM 10,1–10,4 s; linha de visão 47,75 m; cobertura mediana 1,5 / p95 3,5 / máx 7,0 m; `.bfmap` **9.863 B**; compilação 1,5 s | −9 nós = a fileira do fundo da régua `print:altura`, fora da área; aviso novo "visto sem ver": 25 nós |
| mapa-nav | Node com JIT | `buildMapWorld` / `buildMapNav` (passo 1) | 4,4–5,3 / 13–17 ms | dentro do ruído com as 7 props do dobro |
| ui-fontes (#54) | `npm run fontbake` | atlas `ui-fonts` baixado | Barlow 134.472 + 6.635 = 141.107 B → Russo One + Saira **111.895 + 7.594 = 119.489 B** | PNG cru + JSON em gzip -9; folga de 511 B sob o teto de 120.000 B; duas gerações seguidas com o mesmo SHA. **Corrigido na revisão (abaixo):** o gzip -9 subestima o GitHub Pages |
| correção da revisão (fontes) | `npm run fontbake` + `curl` no site do M0 | atlas `ui-fonts` baixado, calibrado pelo host | 119.489 B (gzip -9) → **111.895 + 7.710 = 119.605 B** (JSON em gzip -4, kerning ≥ 0,25 px) | O Pages serve gzip de outro compressor (XFL = 0, sem Brotli; bate com zlib-ng 5/6): JSON das fontes do M0 servido com 6.951 B contra 6.635 do zlib -9 (+4,8%). Com o JSON novo, o download real ficaria entre ~119.950 e ~120.050 B (folga de −50 a +150 B). O size-check e o fontbake medem o JSON no nível 4 (limite de cima nos 8 textos do site); o kerning passou a começar em 0,25 px (1.357 → 1.120 pares; JSON 42.667 → 37.550 B crus); PNG igual (`f601669b…`). Folga calibrada 395 B. Conferir com `curl -sI -H 'Accept-Encoding: gzip, br' …/assets/fonts/ui-fonts.json` depois do deploy do M1 |
| ui-fontes | Node com JIT, mediana | ler o atlas no boot | 11,8 → 12,0 ms | igual dentro do ruído |
| switch-audio | `npm run build:switch` | romfs | `main.js` 1.981 KB, 27 arquivos (com o manifesto), 3,40 MB; `licencas.txt` 11,2 KB (242 linhas); NRO 57,22 MB | sem `fontes-candidatas.*` nem `densidade32.png` |
| integração | `npm run smoke:web` (Edge headless, Intel UHD), 4 vistas, 8 bots | loading do bench | total 326 ms: assets 65, texturas 14, luz 59, malha 91, nav 53, **skins 12**, shaders 30 | splash 188 ms, menu 741 ms, Construto pronto em 902 ms; 7 programas; `erros=0` |
| integração | jitless, golden (8 bots, 3.600 ticks) | Construto + partida | montagem 431 ms, partida 2.032 ms (JIT: 125 e 164 ms) | hash `cf65a778` igual com e sem JIT |
| medições (passo 5) | Eden, NRO, 4 rodadas | etapa skins / decodificação dos assets | 211–223 → **299–305 ms** / 643–663 → **531–598 ms** | as estimativas das linhas acima, agora medidas: skins +85 ms, decodificação −115 ms; o loading total não mudou (§1b) |

## 1e. Port do boneco do FutBobo (decisões #55 e #56; 04–07/11/2026, 0.0.1 local, i5-12450H)

Custos medidos pelas frentes e pela integração (relatórios em `local/futbobo-port/`). "jitless" = Node 26.7 `--jitless`
sobre bundle do esbuild (referência de interpretador para o nx.js); "JIT" = Node normal; Edge 156 com Intel UHD
(headless) ou RTX 2050 deste notebook. A máquina estava dividida com as outras frentes (±5% na CPU), então valem como
ordem de grandeza; o Eden e o console são o que confirma. "Base A" = o bobo A, medido de novo na cópia do passo 0 quando
a comparação precisou.

| Frente | Onde | Medida | Valor | Observação |
|---|---|---|---|---|
| format (F1) | jitless (5 × 6 rodadas, CPU a 45%) | montar a tabela de jogo (`createFigureGameTable`) | meta ≤ 15 ms → **12,8–13,4 ms**; com JIT ~3 ms | a F5 mediu 13–14 ms com JIT na 1ª montagem e 17,8 ms jitless com a máquina dividida; hash igual com e sem JIT. **No Eden: 250 ms** (etapa "figuras"; meta do plano ≤ 75). Tabela de 166.288 B (o plano estimava ~110 KB) |
| format (F1) | jitless | 12 gabaritos (`createFigureTemplateSet`) | 0,08–0,13 ms | 187 gabaritos conferidos nos testes; média de 17,75 caixas nos 8 visuais |
| format (F1) | hash FNV da tabela | `poses` / `boxes` / `broad` / `slack` / `grip` / `reload` / `bulge` | `af21071d` / `b677fdca` / `50e0375d` / `17ddd47d` / `eb1e3906` / `1dd9bf95` / `01277f2c`; total **`9324de80`** | era `8c741111` antes da cabeça agachada que só levanta (decisão 2) |
| format (F1) | varredura de 0,005 | topo da hitbox | em pé 1,80375 m (teto 1,81); agachado 0,95978 m (pitch < 0: 0,94013); deslize 0,94875 m; teto agachado 0,97 | a fase larga mede 0,9698 e não conta |
| format (F1) | 22 posturas, pitch −1,2..1,2 | centro da cabeça ao eixo do olho | em pé 0,759 px; agachado 0,000 px (era 0,110); deslize 6,47; zumbi 6,84 | E.4: ≤ 1 px em pé e ≤ 2 agachado; deslize e zumbi aceitos |
| format (F2) | jitless, 6 × 8 execuções | pintar uma skin (`paintFigureSkin`) | 3,7–4,4 → **0,361–0,44 ms** (meta ≤ 2,4); JIT 0,37 → 0,031–0,039 ms | a 1ª pintura do processo leva 3,9–4,5 ms; ~4,2–5,3 KB alocados por skin (só no loading); rascunho de CPU 80 → 40 KB |
| format (F2) | 2.311 aparências | cabeça × código do FutBobo | **0 texels diferentes** em 8.282.624 | cruz 12.288 e expressões 16.384 texels também iguais ao protótipo |
| format (F2) | `cobertura.ts` | cor do time na frente da camisa | com número do peito **37,1–38,1%**; sem 38,6%; zumbi 35,8% | o plano pedia ≥ 38% (pergunta G9) |
| format (farda #58, 07/11) | jitless, 3 × 6 rodadas de 130 skins (13 looks × 5 times) | pintar uma skin com a farda | **0,357–0,48 ms** (meta ≤ 2,4; um pico de 0,78); JIT 0,038–0,051 ms | a 1ª pintura do processo (tabelas da cabeça + a máscara do woodland) 5,0–8,2 ms jitless, 5,1–7,5 ms JIT; cada tecido camuflado faz a máscara na 1ª pintura dele (antes de ficar preguiçoso, as 5 juntas levavam 25–31 ms jitless); ~6,5 KB em caixa por skin no interpretador (só no loading), 19–107 B com JIT |
| format (farda #58) | teste de cobertura (1.356 t) / projeção ortográfica de frente com o cabelo | cor do time na frente | **38,1–39,0%** (■ 38,1, ● 38,4, ▲ e ◆ 39,0; os 12 looks nos 4 times) / 32,8–38,2% | colete de time, cinto, braçadeira, luvas e joelheiras; na projeção, a barba longa (32,8%) e o afro (33,5–34,0%) ficam abaixo de 35% |
| render (F3) | Edge, jitless, 16 bobos, 4 vistas | envio ao GL | 2,5 → **0,6 ms** (meta ≤ 1,4; o plano partia de 2,71) | 1 draw por vista contra 7 |
| render (F3) | Node jitless, rig real, 16 / 64 bobos em L0 | rig + instâncias | **1,00 ms** (rig 0,82 + F3 0,18; meta 0,9) / **3,2 ms** (meta 3,5) | com JIT 0,08 / 0,145 ms (meta 64 ≤ 0,2); com frustum real e L1: 0,93 / 2,78 ms |
| render (F3) | Edge, jitless | `update` de 16 / 64 bobos | 1,2–1,38 / **8,1–8,3 ms** | o Node dá 2,8 ms com o mesmo frustum; a diferença do Edge para 64 bobos (só PC) segue sem causa |
| render (F4) | bancada `bench-figure.ts --jitless`, melhor de 9, depois das decisões 3 e 4 | rig, 16 em L0 | **0,847 / 0,868 ms** (mediana 0,935 / 0,946; meta 0,9); antes das decisões 0,885 ms | 596 KB por quadro (era 628) |
| render (F4) | idem | rig, 16 do Switch (4 L0, 6 L1, 6 L2) / 64 do PC | **0,396–0,407 ms** (teto do risco F4: 1,5 ms) / **3,43–3,54 ms** (meta 3,5; mediana 3,6–4,0) | por bobo 49,8–64,1 µs (meta 55 no pior papel: no limite); com JIT ~2,05 µs por bobo e 52–91 B por quadro com 1 bobo |
| render (F4) | idem | heap, 64 atores × 10 mil quadros | Δ 8,1 KB (teto 64 KB) | |
| render (F4) | E.2, 30 / 60 / 144 / 240 Hz, 11 roteiros × 2 tabelas | cabeça e tronco × pose base | pior regime 0,970 / 0,942 / 0,953 / 0,976 px (teto 1); pico 1,862 px (teto 2; "arrancar e parar") | o coice caiu de 1,8 para 1,6 (a 120–240 Hz passava de 1 px); nas quinas da cabeça o pico vai a 2,16–2,30 px |
| render (F4, passo 5) | rig, decisões 3 e 4 | arma pela moldura da mira; recarga | cano 9,69° → **0,0000°** fora da mira; mão E × telha 0,845 px (em pé) / **1,634 px** (deslize, sniper) / 1,53 px com o motor; recarga: cabeça 1,268 → **0,679 px** | `reloadNeckX` 0,35 → 0,17 e a respiração some na recarga (só o 0,17 dava 1,268 px). Hash E.17: `9cd6df1e` → **`3ecdbb31`** |
| sim (F5) | JIT / jitless, 4.096 raios | raio da sim, cache quente | **0,18–0,39 µs** (meta ≤ 0,6; bobo A 0,108–0,253) / 5,8 µs; frio 1,5–4,4 µs; `rayVsBobo` livre 0,8–4,2 µs | ~0 B por raio; o corte dos braços (decisão 1) não mudou o custo (6,8–7,5 µs jitless) |
| sim (F5) | idem | `figureHitBoxes` / mira visível da IA (`visibleAimLocal`) | 1,1 µs JIT, 26–29 µs jitless / 9,7–11 µs JIT, 227–263 µs jitless | teto de 2 miras por tick; 18/s (4 humanos + 12 bots) a 58/s (4 + 48); IA por tick 0,53 ms contra 0,32 sem ela (4 + 12, jitless, máquina dividida) |
| sim (F5) | 3 sementes × 10 mil tiros | E.1 (visual × hitbox) / E.3 (agachado atrás de 1,0 m) | 99,53% nas amostras, 99,37% entre elas, categoria 99,68%, por osso 99,2% (pedia 99,5) / 0 acerto em 7–30 m, D_max 6,81 m | E.5: cabeça 5.500 de 5.500, tronco 97,2% |
| sim-ia | `npm run balance`, semente 42, 3.000 duelos | precisão (base A → agora) | 3,4 / 7,9 / 16,9 / 31,0 / 37,5% → **3,2 / 7,2 / 15,6 / 28,6 / 35,5%** | ordem dos 5 níveis ok; par mais apertado De boa × Pela vibe **84,4%** (base A 85,7%) |
| sim-ia | idem | headshot (base A → agora) | 35,4 / 46,4 / 57,6 / 55,7 / 66,1% → **41,7 / 39,0 / 44,5 / 46,4 / 59,4%** | Normal −13,1 pontos (o plano previa −3 a −11); Tryhard 59,4% (critério 60) |
| sim-ia | idem | TTK (base A → agora) | 1,60 / 2,13 / 1,21 / 0,52 / 0,29 s → **2,72 / 2,31 / 1,57 / 0,66 / 0,35 s** | +70% (só 48 vitórias) / +8% / +30% / +27% / +21%; mirando o centro da caixa em vez da parte visível o headshot seria 38,6 / 45,7 / 52,9 / 50,9 / 58,5% |
| mapa-nav (F6) | `npm run mapc` | Construto | **7.161 nós (4.599 jogáveis), 25 componentes**, iguais aos do CP1 (só 2 nós da régua mudam de lugar, fora da área jogável; o 7.165 de 03/11 caiu para 7.161 na correção da revisão do M1); `.bfmap` 9.923 → **10.194 B** (`e2ea6164`) → **10.214 B** (`05e90a1f`, com `print:altura-45`); compilação 2,1–2,3 s | "visto sem ver" 25 → **10** nós (faixa 1,55–1,81 m); cobertura alta em [1,75; 1,81) 8 nós; cobertura baixa 0; travessia TDM 10,21 s |
| mapa-nav (F6) | `membros-tabela.ts` | braço armado através de barreira (nós) | visual **1.256** (1.213 em pé com a sniper, alcance 0,82 m; 1.256 agachado, 0,98 m) → hitbox com o corte de 0,75 m **15** (14 cerca de tábua + 1 rampa) | deslize: 1.244 → 15; custo das duas medidas no `compileMap` +0,4 a 0,9 s |
| render (F3, F4) | Node, 16 bobos | vértices por vista / upload por quadro | 4.672 → **6.816** (média; pior caso 16.128) / 9,7 → **18,2 KB** (64 bobos: 38,9 → 72,7 KB) | em 1 faixa de matrizes; 24 vértices por caixa |
| integração (passo 5) | `npm run smoke:web` (Edge headless, Intel UHD), 4 vistas, 8 bots | draws | **bonecos = 1 draw por vista** em todas as tomadas; draws por vista 22–28 (antes ~34); 7 programas; 0 erro e 0 aviso; `figure_lod` l0 8,3 / l1 0 / l2 3,7 | `figureWarnings` vazio |
| integração | `npm run size-check` | tamanhos | menu 294,7 KB (teto 350); primeira partida 533,2 → **518,5 KB**; build 554,1 → **539,5 KB**; `scene-*.js` 424,07 → **409,69 KB** (gzip 158,09; no size-check 156,8 KB) | motor, pintor e tabela fora do chunk do menu; texturas 45,4 KB; saíram 5 arquivos aposentados (12.735 B) |
| integração | cálculo | `modelos64` na GPU | 90 → 88 camadas | ~43,7 KB a menos com os mips (conta, não medida) |
| Eden (integração, passo 4–5) | Eden portátil, NRO, bench 4 vistas, 12 bots, 50 m, 20 s | contorno do instanciamento adiado | sonda das figuras **20/108 → 108/108** nas rotas array e atlas; detecção 28–29 ms no Eden (8 ms na 2ª chamada); fps 57,50 / 56,69 sem o contorno e 54,60 / 57,62 com (30 s, 2 rodadas: ruído) | o caminho antigo (7 `InstancedMesh`) também saía truncado no Eden; no console a detecção deve dar "normal" (não testado) |

**Pendente (mesmo método):** tabela no Eden (250 ms contra a meta de ≤ 75; plano B = tabela gerada no build), skins no Eden (226 ms contra a meta de 180), console (Teste Zero: detecção do instanciamento, fps, `figure_lod` real), update de 64 bobos no Edge (8 ms) e o tempo da tabela sem JIT medido na máquina livre.


## 1f. Áudio do M2 (fase 7; 09/11/2026, 0.0.1 local, i5-12450H)

"jitless" = Node 26.7 `--jitless` sobre bundle do esbuild (referência de interpretador para o nx.js); "JIT" = Node
normal. Scripts em `local/m2/` (`tempo-sintese.ts`, `capturar-som.ts`).

| Fase | Onde | Medida | Valor | Observação |
|---|---|---|---|---|
| 7a | `npm run audioconv` | MP3 do banco (33 arquivos, mono, 44,1 kHz, 96 kbps) | **83 KB** (98 KB com os 4 do Teste Zero) | sons essenciais da primeira partida: 85,3 KB de 150 no `size-check` |
| 7a/7b | JIT / jitless | sintetizar os 19 sons (487 mil amostras) | **~100 ms / 614 ms** | depois de trocar as exponenciais por amostra por multiplicação; o loading fatia um som por vez dentro do orçamento do frame. No Switch, se passar de ~1 s, os sintetizados vão pré-renderizados em MP3 no romfs |
| 7b | Edge 156 headless (Intel UHD), `npm run dev`, JOGAR no Construto, 25 s sem mexer | sons tocados / pico de vozes / roubados / perdidos / desconhecidos | **260 / 18 de 24 / 0 / 0 / 0** | frame p50 16,7 ms, CPU 3,1 ms (painel F2, "Vozes 0 / 18") |

## 1g. Qualidade na primeira abertura (fase 8b; 09/11/2026, 0.0.1 local, i5-12450H)

Lista de GPUs fracas na **versão 1** (`format/quality.ts`, `WEAK_GPU_PATTERNS`). Mudou a lista, a tabela ou o limite
da sonda, registra aqui.

| Onde | Leitura | Automática | Sonda na 1ª partida | Observação |
|---|---|---|---|---|
| Edge headless (`npm run dev`), 1280×720, DPR 1 | Intel UHD (ANGLE D3D11) | **Média** | 0 de 601 quadros acima de 25 ms em 10 s: fica | Leve = buffer 1088×612 (0,85); Média e Alta = 1280×720 com DPR 1 |

## 1h. Flow field dos zumbis (M3, fase 3c; 10/11/2026, 0.0.1 local, i5-12450H)

`local/m3/estresse-flow.ts`: Construto, 4 bots Normal e a horda cheia (teste de estresse do M1, os zumbis renascem),
semente 7, com o A* por zumbi e com o flow field. "jitless" = Node 26.7 `--jitless` sobre bundle do esbuild.

| Zumbis | Onde | Partida | A* por zumbi (fila) | Flow field (campo + fila dos bots) | Campos |
|---|---|---|---|---|---|
| 24 | JIT, 60 s | 555 → 426 ms | 119 ms (1.207 pedidos) | 103 + 14 ms (134 pedidos) | 117 |
| 60 | JIT, 60 s | 1.160 → 941 ms | 253 ms (2.846 pedidos) | 101 + 24 ms (172 pedidos) | 105 |
| 24 | jitless, 30 s | 4.068 → 3.884 ms | 761 ms | 514 + 126 ms | 60 |
| 60 | jitless, 30 s | 10.288 → 9.122 ms | 1.854 ms | 448 + 265 ms | 53 |

Um campo no Construto (7161 nós, 45.975 ligações) custa **0,76 ms** inteiro no JIT (`local/m3/medir-flow.ts`), em 6
fatias de 800 nós; criar (CSR invertido e buffers) 2,7 ms no loading. No jitless, ~8,6 ms por campo (~1 ms por fatia
de 800). Nas primeiras ondas (poucos zumbis vivos) o A* por zumbi sai mais barato, mas é no pico, com a horda cheia, que
o orçamento aperta.

## 1i. Rede (M5, fase 1; 16/11/2026, 0.0.1 local, i5-12450H)

Snapshot pela rede, sem rede de verdade (`packages/net`, Node com JIT). Construto sintético, TDM, 4 humanos
andando e atirando; os tempos são por snapshot, médias de 600 depois de 100 de aquecimento (sonda em
`local/m5/medir-rede.test.ts.txt`). "Codificar" é por cliente (o host codifica uma vez para cada um).

| Partida | Completo | Delta médio | Banda a 30 Hz | Partes | Captura | Codificar | Montar | Aplicar |
|---|---|---|---|---|---|---|---|---|
| 4 humanos + 8 bots (12 entidades) | 565 B | 131 B | **3,8 KB/s** | 1 | 17 µs | 39 µs | 18 µs | 13 µs |
| 4 humanos + 48 bots + 24 zumbis (76 entidades) | 3.527 B | 663 B | **19,4 KB/s** | 4 | 133 µs | 486 µs | 147 µs | 90 µs |

- **Loopback, a partida inteira** (`net/src/match.test.ts`: host + 3 clientes, 80 ms ± 25 ms, 5% de perda, 1% de
  duplicação, TDM de 40 s com 4 humanos e 8 bots): host → cada cliente **5,8 KB/s** (snapshots a 30 Hz e o
  handshake); cliente → host **3,2 KB/s** (entradas a 60 Hz com 3 repetidas); maior mensagem 559 B; 21 snapshots
  completos (os do 1º ack de cada cliente).
- **Com os eventos (fase 2a)**, a mesma partida: host → cada cliente **8,4 KB/s** (os eventos somam ~2,6 KB/s, quase
  tudo reais em f32 de tiro, impacto e passo).
- **Predição e interpolação (fases 2b e 2c)**, a mesma partida: o bloco privado (o estado de movimento do boneco de
  cada cliente, ~50 B por snapshot) sobe o host → cliente para **9,8 KB/s**; a predição erra em média 0,02–0,06 cm por
  reconciliação (~13 entradas refeitas em cada uma, o ida e volta de ~210 ms); a interpolação fica a **0,37 cm** do
  host em média e **2 cm** no p99.
- **O tiro no que eu vi (fase 2d):** o histórico do host ocupa ~1 MB (24 ticks × 1.024 corpos de posição, mira e
  flags; só no host online) e grava `count` corpos por tick (3 cópias de typed array). A 80 ms de ida, o tiro do cliente
  volta **18 ticks** (300 ms) e acerta 25 de 25 (1 de 25 sem a volta).
- **WebRTC de verdade (fase 3, `npm run rtc:web`):** duas abas do Edge headless na mesma máquina, sinalização local:
  conectaram em 0,85–1,05 s; 654 snapshots pelo canal não confiável em 22 s (~30 Hz) e 985 eventos pelo confiável, sem
  nenhum pelo reserva; a predição errou 0 vezes em 654 reconciliações. O chunk do Online pesa ~25 KB com gzip a mais pelo
  Trystero e pelo noble (medido com o esbuild); ainda fora do build (a tela é a fase 4).
- **Os pedaços do Online (fase 4c, `size-check`):** a rede de verdade (`@boboforces/net/rtc`: Trystero, noble e as
  sinalizações) num pedaço de **28,5 KB** com gzip, pedido ao abrir o Online; o núcleo do `net` e as telas vão com a
  cena (~25 KB a mais na primeira partida). Com o `net` inteiro num pedaço só dele, o empacotador tirava o núcleo do
  `format` do menu para 4 pedaços à parte e o menu ia a 351,2 KB (ARCHITECTURE §16.8). `rtc:web` depois da divisão:
  conectou em 0,86–1,04 s, 654 snapshots, 933 eventos, 0 predição acima de 10 cm.
- **O Online pelo jogo de verdade (fases 4d e 4e, `npm run online:web`):** duas abas do Edge headless na mesma
  máquina, do título até a sala pelo teclado. Do link aberto à sala: **1,9 s** com a sinalização local e **4,4 s**
  pelos relays de verdade (uma rodada). Depois de 10 s de partida, o amigo estava 7–8 ticks atrás do host (a
  interpolação de 100 ms). O menu foi a 349,4 KB com o link (+0,2).
- **Laço por tipo de array:** capturar e aplicar campo a campo num laço só deixava a leitura e a escrita megamórficas
  (7 tipos de typed array no mesmo ponto). Com um laço por tipo, aplicar 76 entidades caiu de 568 para **90 µs** e a
  captura de 178 para **133 µs** (antes disso, com uma closure por campo e item, a captura era 635 µs).
- **Orçamento do host no celular** (tecnico.md §13.4: rede 2 ms com 3 clientes e 8 bots): no PC, 17 + 3 × 39 =
  **134 µs** por snapshot. Ainda falta medir no celular (fase 7).
- **Os modos da sala (fase 6a, `apps/web/src/online-modes.test.ts`):** os mapas de verdade pela rede de mentira (60 ms
  ± 15 ms, 3% de perda), host → cada amigo: Todos contra todos (3 humanos e 5 bots, Construto) **6,0 KB/s**; X1 (só os
  2, Ringue) **3,0 KB/s**; Bobo Zombies (2 humanos, 1 bot de apoio, pool de 16, Base Abandonada) **5,3 KB/s**.
- **O host no celular, snapshots a 20 Hz (fase 6b):** a partida do `match.test` (80 ms ± 25 ms, 5% de perda, 4
  humanos e 8 bots) a 20 Hz: host → cliente **7,3 KB/s** (9,8 a 30 Hz); a interpolação fica a **0,52 cm** do host em
  média e **5,3 cm** no p99 (0,37 e 2,0 a 30 Hz: a espera de 100 ms cobre só 2 snapshots); a predição não muda (erro
  médio 0,02–0,14 cm). Nos mapas de verdade, Times com o host e 1 amigo: **4,3 KB/s** a 20 Hz contra 5,8 a 30 Hz.
- **O bench de rede (fase 7a, `npm run bench:rede`, 18/11/2026):** o host com os mapas de verdade, a IA e 3 amigos pela
  rede de mentira (40 ms ± 10 ms, 1% de perda), 60 s de partida depois de 5 s de aquecimento. Custo por quadro a
  30 fps (o custo de cada segundo ÷ 30), contra o orçamento do host no celular do tecnico.md §13.4 (sim 2,5, IA 1,0,
  rede 2,0 ms). Os amigos de mentira rodam no mesmo processo, medidos à parte:

  | Caso | Bobos (em jogo) | Sim | IA | Rede | Host → amigo | Amigo → host | Maior mensagem |
  |---|---|---|---|---|---|---|---|
  | Host no celular: 4 humanos + 8 bots, 20 Hz | 12 (10,9) | 0,07 ms | 0,06 ms | **0,06 ms** | 5,3 KB/s | 3,6 KB/s | 785 B |
  | Host no PC: 4 humanos + 40 bots, 30 Hz | 44 (39,6) | 0,40 ms | 0,41 ms | **0,44 ms** | **17,3 KB/s** | 3,6 KB/s | 1.091 B |
  | Bobo Zombies, host no celular: pool de 16, 20 Hz | 20 (18,7) | 0,21 ms | 0,09 ms | **0,16 ms** | 3,7 KB/s | 3,6 KB/s | 509 B |
  | Bobo Zombies, host no PC: pool de 60, 30 Hz | 64 (42,4) | 0,22 ms | 0,17 ms | **0,28 ms** | 6,1 KB/s | 3,6 KB/s | 1.094 B |

  No PC, a rede do host fica abaixo de 0,5 ms por quadro em todos os casos (o orçamento do celular é 2 ms). Com 40 bots,
  o host manda 17,3 KB/s para cada amigo, um pouco acima dos ~16 KB/s estimados no tecnico.md §13.3 (44 entidades);
  com 3 amigos, ~52 KB/s de subida. A CPU do celular sai do F2 e da linha `[rede]` no teste real (ROTEIRO_M5).
  Os KB/s daqui, do F2 e da linha `[rede]` contam só a carga útil das mensagens: o envelope da WebRTC (cerca de
  50–70 B por pacote, a 20–30 por segundo) fica de fora, então o tráfego de verdade no plano de dados é um pouco maior.
- **No navegador, pela WebRTC de verdade (fase 7a, `npm run online:web -- --partida 40`):** a linha `[rede]` de 30 s
  do X1 (2 humanos, sem bot) no host: rede **0,16 ms** por quadro, sim 0,15, IA 0,02, 60 fps, sobe 2,5 KB/s, 29,6
  snapshots/s; no amigo: desce 2,2 KB/s, sobe 3,4, atraso de 4 ticks, 0 predições erradas em 846. O F2 mostra o último
  quadro (um quadro que manda snapshot chega a ~2 ms); a média é a da linha.
- **No site publicado (19/11/2026):** `npm run online:web -- --relays --url https://erereck.github.io/boboforces/`,
  duas abas do Edge pelos relays de verdade: o amigo entrou em **5,0 s** pelo link; o X1 e o Bobo Zombies rodaram com o
  amigo a 5–6 ticks do host.

## 1j. Os modos do M6 (fechamento; 19/11/2026, 0.0.1 local, i5-12450H)

Sim + IA por tick, headless (Node 26.7 com JIT), cada card da página Mais modos com a semente 42 e sem humano (o time
dos humanos ganha 4 bots Normal quando não tem bot; os Zombies clássicos com o pool de 24 zumbis). 600 ticks de
aquecimento e 3.600 medidos (60 s a 60 Hz); sonda em `local/m6/medir-modos.ts`. O TDM roda primeiro (com o JIT ainda
esquentando: o p99 dele sai alto).

| Modo | Mapa | Bots (+ zumbis) | Média (ms) | p50 | p99 | Máx |
|---|---|---|---|---|---|---|
| TDM (referência) | Construto | 8 | 0,040 | 0,029 | 0,219 | 2,52 |
| Domination | Construto | 7 | 0,029 | 0,022 | 0,147 | 0,77 |
| Gun Game | Construto | 7 | 0,025 | 0,018 | 0,178 | 0,51 |
| Infection | Construto | 7 | 0,028 | 0,020 | 0,192 | 1,46 |
| Juggernaut | Construto | 7 | 0,024 | 0,018 | 0,135 | 0,53 |
| Bobo Chaos (Roleta) | Construto | 7 | 0,026 | 0,018 | 0,188 | 1,05 |
| Bobo Paintball | Construto | 7 | 0,025 | 0,019 | 0,161 | 0,84 |
| Fortaleza | Posto Avançado | 4 (+ 24) | 0,050 | 0,043 | 0,182 | 1,25 |
| Horda Armada | Base Abandonada | 2 + 12 da horda | 0,015 | 0,012 | 0,059 | 0,39 |

- Nenhum modo novo pesa mais que o TDM ou o Bobo Zombies de antes: o mais caro é a Fortaleza (os 24 zumbis com os
  dois flow fields, o dos humanos e o do gerador). A Horda Armada é barata porque a horda entra aos poucos (2 a 6
  soldados em jogo).
- **A dificuldade da Horda Armada** (`local/m6/medir-horda.ts`, 3 bots Normal de apoio sem humano, 4 sementes, até
  4 min): eles caíram na onda 3, 4, 5 e 2 (de 112 a 218 s; 10 a 34 abates). Antes do ajuste (3 soldados em jogo na
  1ª onda, granada desde o começo e a horda mirando em caído), caíam na onda 2 ou 3 em 68 a 110 s.

## 1k. A Ilha Tropical (M7, fase 5; 19/11/2026, 0.0.1 local, i5-12450H)

O mapa do Royale Mini (`island`, 200 × 200 m). O FFA com 24 bots é o modo de bench (`scene=island`) até o Royale
existir (fase 6). Sondas em `local/m7/medir-ilha.ts` (headless) e `local/m7/travadas-ilha.ts` (as travadas no Edge).

| Medida | Ilha Tropical | Referência |
|---|---|---|
| `.bfmap` (download) | 28,3 KB | orçamento do mapa: ≤ 10 MB |
| Grade em memória | 171 chunks densos = 10,7 MB (13 × 13 no chão; o farol sobe para a 2ª camada) | Construto < 2 MB |
| Navegação (`mapc`) | 39.668 nós (33.068 jogáveis), montagem 92 ms; maior linha de visão 189 m | Base Bobo: 2.683 jogáveis |
| Montar o mapa no Node (grade + nav + sim) | 260 ms | — |
| Sim + IA headless, FFA 24 bots, 180 s (2 sementes) | 0,10 ms por passo (p95 0,19, p99 0,33–0,40); 23 de 24 andaram mais de 10 m; ~240 abates | TDM 8 no Construto: 0,04 ms |
| Edge 157 headless (Intel UHD), `views=1&bots=23&visao=140`, 60 s | loading 3.060 ms (assets 731, malha 323, luz 313, nav 174, shaders 284); 52,7 fps, p50 17,9 / p99 20,0; cpu p50 2,4 / p99 4,4; 59,8 draws e 78,7 mil triângulos; heap máx 171 MB; malhas 2,9 MB | Construto no mesmo dia e na mesma linha: loading 1.281 ms, heap 113 MB |
| Eden, portátil (`switch1p`, 50 m), `views=1&bots=23`, 30 s | loading 13.358 ms (assets 1.612, malha 2.206, luz 2.283, nav 2.830, shaders 847); 35,2 draws e 56 mil triângulos (metas 60 e 200 mil); sim 1,32 e IA 1,33 ms por tick; heap máx 45 MB (limite 537) | Construto no Eden (09/11): loading 6.990 ms, heap 40 MB |

- **As travadas de ~1 s a cada ~11 s no Edge headless** (6 no bench da ilha, `acima250`) não são do mapa: a sonda
  mostra os mesmos quadros na Base Bobo e no Construto no mesmo dia, sem longtask nem queda de heap (a espera é fora do
  JS). Os benches de 16/11 no Construto não tinham: é do Edge 157 headless (ou da máquina) neste dia.
- **O que pesa é o loading no Switch:** a malha, a luz e a nav crescem com a área (~5× a do Construto). No console, o
  Construto carrega bem mais rápido que no Eden; o bench do Royale no console (fase 8) diz se a ilha precisa da nav
  pré-calculada no `.bfmap` ou de malha por partes.
- A grade densa (2 bytes por célula) é a mesma do resto do jogo: 10,7 MB cabem no Switch (o heap do JS fica em 45 MB no
  Eden; os `ArrayBuffer` grandes não entram nessa conta) e no celular (o perfil do celular já tem 90 m de visão).

## 1l. O Bobo Royale (M7, fases 6 e 7; 19/11/2026, 0.0.1 local, i5-12450H)

Sim + IA headless (Node 26.7) na Ilha Tropical. Sondas em `local/m7/medir-royale.ts` e `local/m7/medir-lodc.ts`.

| Cenário | Duração | Passo médio (ms) | p99 (ms) | Observação |
|---|---|---|---|---|
| Solo, 24 bots (semente 1) | 143 s | 0,059 | 0,44 | 21 de 24 armados; a zona não chega a encolher |
| Duplas, 24 bots (semente 2) | 167 s | 0,055 | 0,31 | a zona na 2ª fase no fim |
| Quartetos, 24 bots (semente 3) | 63 s | 0,078 | 0,36 | todos armados |
| 1 humano parado + 23 bots, 60 s, sem o LOD C | — | 0,079 | 0,36 | (2ª rodada; a 1ª, com o JIT esquentando: 0,103 / 0,67) |
| Idem, com o LOD C (a mais de 60 m de todo humano: 1 Hz) | — | 0,074 | 0,35 | o ganho é pequeno: a IA já é barata |
| Duplas pela rede de mentira (host + 1 amigo + 22 bots, 30 Hz) | até o fim | — | — | 4,2 KB/s do host por amigo |

- No Eden (fase 5, o FFA com 24 bots na ilha) a sim e a IA custam 1,3 ms cada por tick: o bench do Royale no console
  (fase 8) diz se o LOD C precisa ir além.
- **Sem JIT** (Node com `--jitless`, a referência do nx.js; medido pela revisão da fase 7): a IA do Royale custa
  4,2 ms por tick com 24 bots nos primeiros 10 s, contra 1,0–1,4 ms no FFA na mesma ilha (o loot e a zona olham todos
  os itens). Sem humano na partida o LOD C não liga; com humano, os bots longe pensam a 1 Hz.

## 1m. O Aquário (M7, fase 9; 19/11/2026, 0.0.1 local, i5-12450H)

A aceleração é `driver.update(dt × velocidade)`, com o teto de 4 ticks por frame do passo fixo.

| Cenário | Medida | Observação |
|---|---|---|
| Royale só com bots, 4×, Edge headless 1280×720 | 668 ticks em 3 s (3,7×) | o Edge headless não segura 60 fps o tempo todo |
| Royale só com bots, 0,25× | 45 ticks em 3 s | exato |
| Domination com um bot assumido (1×) | 121 ticks em 2 s | exato |
| Royale só com bots a 4× até o fim | 13.500 ticks (3 min 45 s de partida) em ~1 min | o resultado do Aquário saiu certo |

- **O Switch a 2×** são 4 ticks por frame a 30 fps. No Aquário não há observador do LOD da IA, então o LOD C não liga:
  no Royale, sem JIT, a IA custaria até 4 × 4,2 ms por frame nos primeiros segundos (§1l); no Eden, a sim e a IA somam
  2 ms por tick (8 ms por frame a 2×). Se o console não segurar, a aceleração fica no teto sem travar (o passo fixo
  descarta o tempo que sobra) e a câmera do Aquário como observador do LOD vira o próximo passo.

## 1n. Os cards do M7 (fechamento; 19/11/2026, 0.0.1 local, i5-12450H)

Sim + IA por tick, headless (Node 26.7 com JIT), cada card do M7 com a semente 42 e a receita do Aquário (o lugar do
jogador vira um bot do mesmo time). 600 ticks de aquecimento e 3.600 medidos (60 s a 60 Hz); sonda em
`local/m7/medir-modos.ts`.

| Modo | Mapa | Bots | Média (ms) | p50 | p99 | Máx | Vivos no fim |
|---|---|---|---|---|---|---|---|
| TDM (referência) | Construto | 8 | 0,040 | 0,029 | 0,219 | 0,92 | 7 |
| Jugg Fixo | Construto | 4 | 0,015 | 0,011 | 0,087 | 0,73 | 4 |
| BoboStrike | Base Bobo | 10 | 0,040 | 0,030 | 0,236 | 0,92 | 6 |
| Bobo Royale (solo) | Ilha Tropical | 24 | 0,050 | 0,037 | 0,231 | 0,76 | 3 |

- O Royale com 24 custa 1,25× o TDM com 8: o loot e a zona olham todos os itens, mas a luta acaba cedo (3 vivos aos
  70 s). Sem JIT ele é mais caro (§1l), e é o que o bench no console precisa confirmar (pergunta Y5).

## 1o. O que o M8 pôs na partida (fechamento; 20/11/2026, 0.0.1 local, i5-12450H)

Sim + IA por tick, headless (Node 26.7 com JIT), no Construto com 8 participantes (4 contra 4), semente 42, sem limite
de tempo. 600 ticks de aquecimento e 3.600 medidos (60 s a 60 Hz); sonda em `local/m8/medir-m8.ts`. O humano das duas
últimas linhas fica parado (o Diretor mede o K/D dele).

| Caso | Média (ms) | p50 | p99 | Máx |
|---|---|---|---|---|
| TDM (referência) | 0,042 | 0,031 | 0,224 | 0,85 |
| TDM com o Arcade (modificador) | 0,035 | 0,026 | 0,191 | 0,98 |
| TDM com 1 humano | 0,024 | 0,018 | 0,182 | 0,44 |
| TDM com 1 humano e o Diretor (Equilibrado) | 0,023 | 0,018 | 0,172 | 0,46 |

- O Arcade e o Diretor não aparecem no custo (as diferenças são ruído da luta, que muda com o movimento). O Diretor lê
  o placar a cada 10 s; o Arcade só faz as sondas de parede e de chão no tick em que o pulo é apertado no ar.
- O menu da web: 349,6 KB de 350 (size-check). As ordens e a roda ficaram no pedaço da cena; o que entrou no menu foi
  pouco (os textos curtos, o validador do `director`, a lealdade e as ordens no `input`).

## 1p. A dieta do menu da web (M9, fase 0; 20/11/2026)

| Parte (`size-check`, gzip) | Antes | Depois |
|---|---|---|
| Menu interativo (HTML + JS + atlas MSDF) | 349,6 KB | 332,3 KB |
| `index-*.js` | 96,1 KB | 78,9 KB |
| Primeira partida no Construto (acumulado) | 900,1 KB | 902,3 KB |

O que saiu do menu está na ARCHITECTURE §20.2. Os maiores pedaços que ainda ficam: o `three` (130,1 KB), o atlas das
fontes (119,6 KB), a tabela de textos do menu, o `game.ts` e o validador da receita.

## 1q. O que o M9 pôs na partida (fechamento; 20/11/2026, 0.0.1 local, i5-12450H)

Sim + IA por tick, headless (Node 26.7 com JIT), no Construto com 8 bots, semente 42, sem limite de tempo. 600 ticks
de aquecimento e 3.600 medidos (60 s a 60 Hz); sonda em `local/m9/medir-m9.ts`, medida com outros agentes rodando
testes na mesma máquina (o máximo da referência, 5 ms, é um GC/JIT do aquecimento).

| Caso | Média (ms) | p50 | p99 | Máx |
|---|---|---|---|---|
| TDM 4 contra 4 (referência) | 0,063 | 0,041 | 0,403 | 5,03 |
| TDM com o Mini | 0,041 | 0,029 | 0,250 | 1,11 |
| TDM com os Bots gigantes | 0,044 | 0,033 | 0,246 | 0,73 |
| TDM com o Ricochete | 0,033 | 0,023 | 0,206 | 1,38 |
| Sandbox 4 times de 2 (Nenhum) | 0,034 | 0,024 | 0,202 | 0,78 |
| Sandbox 4×2 com a reserva do dono (8) | 0,037 | 0,027 | 0,226 | 0,69 |

- Nada do M9 aparece no custo: os gigantes fazem até 2 raios curtos para cima por tick (o encolher), o Ricochete um
  raio a mais por tiro que bate na parede, e os 8 bots dormentes da reserva não pensam nem andam (a IA só os guarda).
- O menu da web: 332,9 KB de 350 (size-check), depois da dieta da fase 0 (§1p).

## 1r. Os mapas novos do M10 (fechamento; 26/11/2026, 0.0.1 local, i5-12450H)

Sim + IA por tick, headless (Node com JIT), semente 42, sem limite de tempo, 600 ticks de aquecimento e 3.600
medidos (60 s a 60 Hz); sonda em `local/m10/medir-m10.ts`. O TDM é 4 contra 4 bots Normal; o Domination, 5 contra
5; o Zombies, 4 bots de apoio.

| Caso | Média (ms) | p50 | p99 | Máx |
|---|---|---|---|---|
| TDM no Construto (referência) | 0,044 | 0,030 | 0,261 | 0,86 |
| TDM no Canteiro de Obras | 0,028 | 0,022 | 0,140 | 0,95 |
| TDM no Porto de Contêineres | 0,030 | 0,022 | 0,182 | 1,22 |
| Domination 5 contra 5 no Porto | 0,036 | 0,029 | 0,147 | 6,44 |
| TDM na Estação Lunar | 0,032 | 0,025 | 0,181 | 0,65 |
| Bobo Chaos na Estação Lunar | 0,029 | 0,023 | 0,166 | 0,68 |
| Bobo Paintball no Galpão | 0,033 | 0,024 | 0,202 | 0,76 |
| TDM no Galpão de Paintball | 0,029 | 0,022 | 0,190 | 0,70 |
| Bobo Zombies na Fazenda (4 de apoio) | 0,038 | 0,031 | 0,123 | 1,11 |

- Todo mapa novo fica no ruído do Construto, ou abaixo dele. O máximo de 6,44 ms do Domination é um pico só (GC ou
  JIT): o p99 dele (0,147 ms) é dos mais baixos da tabela.
- A gravidade da Lua e a Roleta do Chaos não aparecem no custo; o Zombies na Fazenda (18 janelas, 6 portas, as ondas)
  custa o mesmo que o TDM.
- O menu da web: 334,1 KB de 350; a primeira partida no Construto: 958,7 KB de 1 MB (size-check).

## 1s. O Bobo Royale Grande (M11, fase 5; 26/11/2026, 0.0.1 local, i5-12450H)

O Royale Grande (`royale.grande`) no Arquipélago (`archipelago`, 400 × 400 m), solo. Sim + IA headless (Node com JIT),
cada partida até o fim; sonda em `local/m11/medir-grande.ts` (`node --expose-gc local/m11/medir-grande.ts 48 900
1,2,3`; o Mini com `MODO=royale.mini MAPA=island … 24`), medida com outras frentes rodando testes na mesma máquina. O
humano das linhas "1 +" fica parado (liga o LOD C).

| Caso | Duração | Média (ms) | p50 | p99 | Máx | Sim média / p99 | IA média / p99 |
|---|---|---|---|---|---|---|---|
| Mini, 24 bots na Ilha (ref., sementes 1–2) | 94–127 s | 0,064–0,126 | 0,035–0,052 | 0,39–0,93 | 15–45 | 0,026–0,045 / 0,12–0,32 | 0,039–0,081 / 0,30–0,64 |
| Grande, 48 bots (sementes 1–3) | 167–289 s | 0,207–0,266 | 0,088–0,145 | 1,48–1,77 | 57–110 | 0,083–0,099 / 0,41–0,54 | 0,124–0,167 / 1,05–1,34 |
| Grande, 1 humano + 47 bots (sementes 1–3) | 186–402 s | 0,164–0,258 | 0,073–0,130 | 1,30–1,80 | 44–62 | 0,079–0,107 / 0,41–0,49 | 0,085–0,151 / 0,94–1,29 |
| Grande, 64 bots (o teto do motor, semente 1) | 177 s | 0,349 | 0,200 | 2,44 | 62 | 0,126 / 0,77 | 0,223 / 1,76 |
| Grande, 1 humano + 63 bots (semente 1) | 210 s | 0,278 | 0,109 | 2,19 | 80 | 0,113 / 0,62 | 0,165 / 1,62 |

- O máximo é o 1º tick: o índice de lugares da IA (`NavLevels`, Tarjan nos 159 mil nós), uma vez por partida (no
  Mini, 15–45 ms). Fora dele, os picos ficam abaixo de 5 ms (64 ticks acima de 2 ms em 14 mil;
  `local/m11/picos-grande.ts`).
- Com 48, a média é ~2,5× a do Mini com 24 e o p99 fica abaixo de 2 ms, dentro do orçamento do PC (sim 2 + IA 2 ms,
  tecnico.md §16.2). Com 64, ainda cabe (p99 2,2–2,4 ms), mas o mapa tem 59 largadas: o número é o do GDD, 48.
- A partida só com bots acaba em 2,5 a 7 min: os bots brigam cedo e ninguém morre pela zona (como o Y7 do Mini).

| Medida | Arquipélago (Royale Grande, 48) | Ilha Tropical (Royale Mini, 24) |
|---|---|---|
| `.bfmap` | 77,3 KB (294,5 KB cru) | 27,5 KB |
| Grade em memória | 629 chunks densos = 39,3 MB | 171 = 10,7 MB |
| Navegação | 158.850 nós (142.047 jogáveis) | 39.686 (33.086) |
| Montar no Node (decode / grade e props / navegação) | 50 / 170 / 593–623 ms | 34 / 66 / 262 ms |
| `mapc` (compilar o mapa, máquina dividida) | 60–100 s (a visada não é medida: a declarada cobre a diagonal) | 31 s (30,7 na visada) |
| Edge headless, RTX 2050 (`--gpu-alto`), 1 vista, visão 140, 60 s | loading 5.019 ms (malha 1.837, luz 1.266, nav 832); 60,0 fps, quadro p99 17,4 / máx 19,7 ms; cpu p50 4,6 / p99 9,8 ms; 102 draws e 102 mil triângulos; heap máx 320 MB (351 antes de tirar os chunks do `doc`); malhas 8,1 MB | loading 1.507 ms; 60,0 fps, p99 17,9; cpu 1,8 / 5,0; 57,8 draws e 51,6 mil triângulos; heap máx 152 MB; malhas 2,9 MB |

- O bench do Edge: `npm run build && npm run bench -- --scene archipelago --vistas 1 --bots 47 --visao 140
  --duration 60 --gpu-alto` (todos com 1.000 de vida: a partida dura o bench todo).
- **O heap passa do orçamento** do tecnico.md §16.3 (menos de 200 MB; o limite do heap no PC é 4,4 GB): a grade (39
  MB), a luz, a navegação de 159 mil nós e o pool do A* (8 áreas × 24 B × 159 mil = 30 MB). Sem efeito no quadro; fica
  como pendência.
- **A rede** (`npm run bench:rede -- --caso royale-grande`, host no PC, 4 humanos + 44 bots em duplas, 30 Hz, 60 s):
  12,4 KB/s do host para cada amigo e 3,6 KB/s de volta, a maior mensagem no teto (1.100 B, o snapshot vai em partes);
  no host, por quadro a 30 fps: sim 0,69, IA 1,48 e rede 0,56 ms. O TDM do PC (4 + 40) no mesmo dia: 18,6 KB/s.

## 1t. O que o M11 pôs na partida (fechamento; 26/11/2026, 0.0.1 local, i5-12450H)

Sim + IA por tick, headless (Node com JIT), semente 42, 600 ticks de aquecimento e 3.600 medidos, com outras tarefas
rodando na máquina (o ruído é grande: os números absolutos ficaram acima dos do §1r). Por isso a comparação com o M10 é
pareada: o mesmo caso (TDM 4 contra 4 bots Normal) rodado aqui e numa cópia do código do M10 (`723695d`), alternando,
nas mesmas condições (`local/m11/medir-ab.ts`).

| Caso (TDM 4×4) | M11 média / p99 (ms) | M10 média / p99 (ms) |
|---|---|---|
| Estação Lunar | 0,058 / 0,360 · 0,070 / 0,405 | 0,062 / 0,387 · 0,057 / 0,326 |
| Galpão | 0,056 / 0,364 · 0,052 / 0,324 | 0,059 / 0,346 · 0,065 / 0,388 |
| Construto | 0,059 / 0,341 · 0,050 / 0,267 | 0,059 / 0,346 · 0,054 / 0,312 |

- O passeio por lugar (fase 2) e os mapas sem poleiro (fase 1) não mudam o custo: as diferenças trocam de lado entre
  as rodadas.
- **As armas no mapa** (`local/m11/medir-m11.ts`, a mesma rodada): TDM no Construto 0,067 / 0,420 sem e 0,057 / 0,420
  com a regra; FFA de 8 no Porto 0,049 / 0,324 sem e 0,054 / 0,353 com. O sistema das armas e a busca da IA ficam no
  ruído.
- **O Fortress na Fazenda** (4 bots de apoio): 0,096 / 0,566, na faixa do Zombies na Fazenda do §1r.
- **O Royale Grande:** §1s.

## 1u. O que o M12 (o refino) pôs na partida (fechamento; 28/11/2026, 0.0.1 local, i5-12450H)

Sim + IA por tick, headless (Node com JIT), semente 42, 600 ticks de aquecimento e 3.600 medidos, pareado com uma cópia
do código do M11 (`1088241`), alternando, nas mesmas condições (`local/m11/medir-ab.ts`, a máquina sem as frentes).

| Caso (TDM 4×4 Normal) | M12 média / p99 (ms) | M11 média / p99 (ms) |
|---|---|---|
| Construto | 0,052 / 0,239 · 0,049 / 0,232 | 0,047 / 0,243 · 0,045 / 0,236 |
| Estação Lunar | 0,051 / 0,262 · 0,051 / 0,274 | 0,049 / 0,271 · 0,050 / 0,248 |
| Galpão | 0,048 / 0,283 · 0,049 / 0,274 | 0,045 / 0,246 · 0,051 / 0,331 |

- **A IA nova (fases 7a e 7b):** a percepção, a mira e as vagas custam uns +5% na média no Construto (~0,003 ms por
  tick), no ruído nos outros. O `bench:sim` da fase 7a deu de +3 a +15% por tick (dock-12, 1p-24, stress-48), com
  ruído de ±10%; os raios por bot no golden do M1 caíram de 35,5 para 34,0 por segundo (o protegido e o alvo fora do
  cone não gastam raio).
- **O Royale Grande** (`local/m11/medir-grande.ts 48 180 1`, a mesma rodada): só bots, média 0,170 / p99 1,140 ms
  (M11: 0,157 / 0,982); com 1 humano parado, 0,130 / 0,927 (M11: 0,143 / 1,063). O 1º tick com o índice de lugares já
  montado (fase 7b: no loading) cai de ~80 ms de pico para ~4 ms; no headless sem o loading o índice continua no 1º tick.
- **O 1º tick** (fase 7b, Node): Construto ~21 → 9,6 ms (o índice, 11–12 ms, foi para o loading); Royale Grande 85–136
  → 17–18 ms (57–61 ms no loading).
- **As texturas** (os mips no carregamento, §23.9): a primeira partida da web 992,1 → 935,9 KB (947,2 KB no fim do M12,
  com tudo); a etapa de texturas sem JIT ~1,5 → ~62 ms, a decodificação das tiras ~208 → ~128 ms (−19 ms no total); no
  Edge, `texturas` 19–26 → 37–44 ms e `assets` 225–243 → 199–204 ms.
- **O som** (fase 4): 14 sons sintetizados a mais (53 no total); a síntese no Node com JIT foi de 181 para 109 ms (as
  notas por tabela barateiam as antigas); sem JIT, de 2,72 para 3,06 s. O corte do silêncio do começo dos MP3 custa de
  0,01 a 0,05 ms por som.
- **A cortina** (fase 5): a travada do 1º uso dos programas continua, mas cai atrás do preto (a pré-rodada de até 20
  quadros ou 0,5 s); o item 15 do T0 conta à parte as travadas da cortina (`travadas_cortina`). Medir no console.
- **O menu da web:** 338,7 KB de 350 (o logo em blocos e as entradas animadas, +2,3 KB; a HUD, o som e a mira, +1,4 KB).

## 1v. O que o M13 (os menus e mais refino) pôs no download e na partida (29/11/2026, 0.0.1 local, i5-12450H)

O `size-check` depois de cada junção (o portão de cada fase, no `main`):

| Junção | Menu da web (teto 350) | Primeira partida (teto 1.000) |
|---|---|---|
| Fim do M12 (`ad1ef89`) | 338,7 KB | 947,2 KB |
| Fase 3, o hub e o briefing (no `editors`) | 338,7 | 957,1 |
| Fase 6, o jogo junto | 339,3 | 963,1 |
| Fases 4, 7, 1 e 2 (a casa, os editores, as miniaturas) | 344,1 | 979,6 |
| Fases 5 e 8 (a partida se explica, a primeira hora) | 344,9 | 992,4 |
| Fase 9, os menus no lugar (o `editors` sob demanda, AN7) | 343,2 | 946,0 |
| Fase 10, a navegação | 344,9 | 948,3 |
| Fase 11, o toque e a mira | 345,5 | 953,5 |
| Fase 12, o mundo | 345,5 | 956,5 |

- **As miniaturas** (fases 1 e 2): 36 em 4 páginas de 128 cores, 154,8 KB num grupo próprio sob demanda (teto 160),
  fora do menu e da primeira partida; +2 MB de VRAM (as páginas no `TEXTURE_2D_ARRAY` da UI). `decodePng` ~3 ms por
  página. A quantização com `RUN_SLACK` levou as páginas de 186 a 154 KB (PSNR 32,7–34,0 dB).
- **O pedaço `editors`** (o hub, o briefing, a Personalizada, a Oficina, o Laboratório e o carregador das miniaturas):
  44,6 KB; sob demanda desde a fase 9 (pedido com o menu parado 1,5 s e nenhuma cena carregando, ou na hora quando se
  abre uma tela dele). Pela regra antiga a primeira partida estaria em ~1.001 KB no fim do M13.
- **O `fill` das listas** (fase 10, no Node com JIT): o `layoutTree` da Personalizada 20,6 → 27,1 µs e o da Oficina 27,2
  → 44,3 µs (a 2ª passada só mede de novo a coluna e os pais); refeito a cada passo do foco, não por quadro.
- **O halo das luzes à noite** (fase 12): a montagem no Node, 1ª chamada / seguintes, Lua 12,4 / 5,0 ms, Fazenda 14,4 /
  10,2 ms, Base 4,0 ms, Posto 1,4 ms (na pré-rodada, atrás da cortina). Bench Edge headless à noite (1 vista, 8 bots, 40
  s), com / sem halo: Lua 25,9 / 24,9 draws por vista, 75.467 / 74.682 triângulos, CPU p50 1,2 / 3,1 ms; Fazenda 36,5 /
  35,5 draws, 72.557 / 72.333 triângulos, CPU p50 2,8 / 2,9 ms (a CPU no ruído, com o PC carregado; o tempo de GPU não
  se mede no headless). Continuam 7 programas. De dia, zero draw.
- **A retícula** (fase 11): um raio na grade e o laço dos corpos por vista e por quadro, sem alocar.
- **A sim:** as fases 5 (o golpe que não cruza parede, o empurrão de quem levanta), 11 (o Treino) e 12 (a largada) não
  mexeram no custo por tick de forma mensurável no `golden.test`; nenhum bench de sim novo.

## 1w. O que o M14 (as 16 armas e o Gun Game) pôs no download e na partida (24/12/2026, v3 local, i5-12450H)

O `size-check` depois de cada junção (o portão de cada fase, no `main`):

| Junção | Menu da web (teto 350) | Primeira partida (teto 1.000) |
|---|---|---|
| Fim da rodada do Zombies (`§25.3`) | 347,0 KB | 963,5 KB |
| Fase 1, a base das 16 armas | 347,5 | 967,0 |
| Fase 2, os sons (sintetizados, 0 KB de MP3) | 347,6 | 975,8 |
| Fase 3, os modelos | 347,6 | 976,8 |
| Fase 4, as animações | 347,6 | 980,0 |
| Fases 5 e 6, os tiros, o Gun Game na sim, a escolha e o Arsenal | 348,0 | 993,9 |
| Fase 7, o Gun Game na tela | 348,1 | 997,2 |
| Fase 8, os bots e os outros modos | 348,1 | 998,4 |
| Fechamento, os consertos da revisão | 348,1 | 998,7 |

- **Sobra pouco:** ~1,3 KB na primeira partida. O próximo marco começa por uma dieta (os textos que só os editores usam já
  saíram da partida na fase 6, ~9,5 KB).
- **Os modelos** entraram quase de graça: a tira passou a PNG de paleta (26,8 → 11,4 KB).
- **O desenho:** 7 programas de shader, como antes. A arma nova que gira no cartão de subir é +1 draw, só com ela na tela;
  a peça que se mexe (os canos, as torradas, a tampa) é um 2º draw com os mesmos vértices e o mesmo material.
- **O quadro não mudou:** bench pareado no Edge headless (placa integrada, 1280×720, 24 bots de fuzil, 25 s), antes do M14
  (`55268c5`) / agora (`03496e6`). 1 vista: CPU p50 3,6 / 3,7 ms, 44,8 / 44,8 draws. 4 vistas: CPU p50 7,1 / 7,8 ms, 32,2 /
  32,3 draws na 1ª vista, 33 / 30 fps (outra rodada do mesmo build deu 37: é ruído). 7 programas nos dois. O bench põe todos
  de fuzil: o custo das armas novas atirando não está medido aqui.

## 2. Frame no aparelho (painel F2)

| Data | Build | Aparelho | Cena | Viewports | Bots | FPS p50/p90 | ms sim / IA / render / UI | Draw calls (por viewport) | Triângulos | Programas | Heap / maior pausa de GC | Observação |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 11/11/2026 | 0.0.1 local (M3, fase 7b) | **PC de referência na RTX 2050**: Edge 157 headless com `--gpu-alto` (`npm run bench -- --scene zombies --views 4 --duration 120 --gpu-alto`), perfil `pcSplit`, 1280×720 | **Bobo Zombies na Base Abandonada** à noite (bench 120 s, 50 m; zumbis 3× e com 5× a vida, sem fim) | 4 | 4 de apoio + **40 zumbis** (pool cheio; vivos: média 23,5, máximo **40**; onda 2) | **60,01 fps**; p50 16,7 / p90 16,8 / **p99 17,1**, máx 20,0; 0 quadro lento | sim 0,33 / IA 0,24 por tick (máx 19,7 e 3,6) / render 3,5 / UI 0,3 (CPU p50 4,5, p99 7,7) | 37,2 | 35,8 mil | 7 | heap máx do relatório; 0 pausas | **critério 1 do M3 cumprido (lado Zombies)**: 4 vistas com o pool de 40 zumbis do `pcSplit`. Em 90 s com 3× a vida: média 18,6 vivos, máx 38, também 60,01. `local/m1/bench/2026-11-11-0136-4v-12b-50m-dgpu.txt` (o `12b` do nome é o `bots=` padrão, que a cena do Zombies não usa) |
| 11/11/2026 | 0.0.1 local (M3, fase 7b) | idem, RTX 2050 headless (`--views 4 --bots 24 --duration 120 --gpu-alto`) | Construto (bench 120 s, 50 m) | 4 | **24** + 4 locais | **60,01 fps**; p50 16,7 / p90 16,8 / **p99 17,1**, máx 19,6; 0 quadro lento | sim 0,39 / IA 0,35 por tick / render 3,5 / UI 0,3 (CPU p50 4,8, p99 7,9) | 35,8 | 88,7 mil | 7 | 0 pausas | **critério 1 do M3 cumprido (lado Warfare)**: 24 bots armados com 4 vistas. Na integrada continua 36,6 fps (linha de 09/11). `local/m1/bench/2026-11-11-0139-4v-24b-50m-dgpu.txt` |
| 11/11/2026 | 0.0.1 local (M3, fase 7b) | Intel UHD headless (sem `--gpu-alto`) | Bobo Zombies na Base (bench 60 s) | 4 | 4 de apoio + 40 zumbis (vivos: média 11,3, máx 25) | **57,74 fps**; p50 16,7 / p90 16,9 / p99 33,4, máx 50,1; 3 quadros de 40–60 ms | — | — | — | 7 | — | Na integrada, a Base (~35 mil triângulos por vista, à noite) pesa bem menos que o Construto (~89 mil): 57,7 contra 36,6 fps |
| 09/11/2026 | 0.0.1 local (M2, fase 8d: `9522d50`) | **PC de referência na integrada**: Edge 157 headless, Intel UHD (i5-12450H), 1280×720 (`npm run bench -- --vistas 1 --bots 40 --visao 100 --duration 60`) | Construto (bench 60 s, visão 100 m = a padrão da partida) | 1 | **40** | **60,01 fps**; p50 16,7 / p90 16,9 / p99 17,8, máx 22,7; 0 quadro lento | CPU p50 4,0 / p99 7,0 | 43,9 | 102,8 mil | 7 | — | **critério 4 do M2 cumprido** (60 fps com 40 bots) na GPU integrada, mais fraca que a Iris Xe da referência. Com 50 m: 60,01 fps, p99 18,0; com 90 m: 60,01, p99 17,9. `local/m1/bench/2026-11-09-2001-1v-40b-100m.txt` |
| 09/11/2026 | 0.0.1 local (M2, fase 8d) | idem, Intel UHD headless (`--vistas 4 --bots 24 --duration 60`, perfil `pcSplit`) | Construto (bench 60 s, 50 m) | 4 | 24 | **36,61 fps**; p50 33,2 / p90 33,5 / p99 50,0, máx 52,8; 82 quadros de 40–60 ms | CPU p50 5,7 / p99 11,4 | 30,8–38 | 75,5–95,1 mil | 7 | — | A meta de 60 fps com 4 vistas e 24 bots (tecnico.md §17.1) **não passa na integrada**: o limite é a GPU (CPU com folga). A tela dividida no PC é do M3; lá entra a escala dinâmica (#60). Na RTX 2050 o M1 deu 60. `local/m1/bench/2026-11-09-1958-4v-24b-50m.txt` |
| 07/11/2026 | 0.0.1 local (port do boneco, portão final) | PC, Edge 156 headless (ANGLE, Intel UHD), 1280×720 | Construto (`smoke:web`) | 4 | 8 + 4 locais | headless (sem vsync real) | — | **22–28 por vista** (antes ~34) | — | 7 | — | bonecos = 1 draw por vista; 0 erro de console; `figure_lod` l0 8,3 / l1 0 / l2 3,7 |
| 04/11/2026 | 0.0.1 local (port do boneco, integração do jogo) | PC, Edge 156 headless, pcSplit (`npm run bench -- --views 4 --bots 12 --duration 8`) | Construto (bench 8 s) | 4 | 12 + 4 locais | p50 16,8 ms; p99 50,0 ms (headless) | CPU p50 4,9 / render 3,8 | — | — | 7 | — | `bonecos=1` nas 4 vistas, `figure_lod` l0 9,2 / l1 0 / l2 3,2, `erros=0` |
| 03/11/2026 | 0.0.1 local (escolhas dos prints, passo 5) | PC de referência, Edge 156 com janela, **RTX 2050** (`npm run bench -- --janela --gpu-alto --views 4 --bots 24 --view 50 --duration 60`), vsync, 1280×720, 2 rodadas | Construto (bench 60 s, relatório versão 2) | 4 | 24 + 4 locais | **60,0** (60,01 nas duas); p50 16,7 / p90 16,8 / **p99 17,1**, máx 17,6–17,8; `frames_lentos` todos 0; começo: 1º frame 20,2–23,2 ms, 0 travadas nos 120 primeiros | sim média 0,17 (p99 0,4–0,5, máx 0,8–1,1; 0,17 ms/tick) / IA 0,21 (p99 0,9, máx 1,5–1,6; 0,21 ms/tick) / render 2,1–2,2 / UI 0,1 (CPU p50 2,7, p99 4,4) | 34,5–38,2 | 77,1–85,8 mil | 7 | 34,3–34,6 MB / 0 pausas; texturas 3,1 MB | Contra a verificação: CPU p50 3,2 → 2,7 e p99 5,3 → 4,4; render 2,6 → 2,1 (sem casco e com menos uniforms no programa 4; não isolado). Por vista: +1,2 a +2,3 mil triângulos e 5,6–6,6 props (as do dobro agora entram). Texturas +0,7 MB (reserva de skins de 32 → 64 camadas). Loading no §1b. Arquivos: `local/m1/bench/2026-11-03-2118-4v-24b-50m-dgpu.txt` e `…-2120-…` |
| 03/11/2026 | 0.0.1 local (verificação do M1) | PC de referência, Edge 156 com janela, **RTX 2050** (`npm run bench -- --janela --gpu-alto --views 4 --bots 24 --view 50 --duration 60`), vsync, 1280×720 | Construto (bench 60 s, relatório versão 2), critério 5 depois das correções | 4 | 24 + 4 locais | **60,0** (nesta rodada a janela pegou os 60 Hz; antes ficava em 56,6); p50 16,7 / p90 16,9 / **p99 17,2**, máx 18,0; `frames_lentos` todos 0; começo: 1º frame 23,1 ms, máx 33,2 nos 120 primeiros | sim média 0,19 (p99 0,6, máx 1,1; 0,19 ms/tick) / IA 0,21 (p99 1,0, máx 1,9; 0,21 ms/tick) / render 2,6 / UI 0,1 (CPU p50 3,2, p99 5,3) | 34,8–37,1 | 75,9–83,5 mil | 7 | 34,3 MB / 0 pausas | `detritos=500` (pcSplit; antes o render ficava no padrão 200), 6 manequins da vitrine por vista em vez de 15 (os de print só com a câmera deles), sombra-blob ligada, clarão por vista. `erros=0` agora conta os erros do three. Arquivo: `local/m1/bench/2026-11-03-0720-4v-24b-50m-dgpu.txt` |
| 03/11/2026 | 0.0.1 local (medições do M1) | PC de referência, Edge 156 com janela, **RTX 2050** (`--gpu-alto`), **sem vsync** (`--sem-vsync`), `gpu=1` (`gl.finish` por frame), 1280×720 | Construto, preset do Switch na dock, **rotas do plano B**, 60 s (amostras: os primeiros 27–29 s, buffer de 240 fps × duração) | 4 | 12 + 4 locais | array+int 529,7 fps (p50 1,4 / p90 2,2 / p99 4,0 ms); **atlas+int** 508,5 (1,5 / 2,1 / 3,8); **array+float** 530,6 (1,4 / 2,1 / 3,7); **atlas+float** 492,1 (1,4 / 2,2 / 4,0) | CPU p50 1,2 / p99 3,3–3,4; GPU (`gl.finish`) p50 1,1 / p99 3,1–3,3 nas 4 rotas | 33,9–37,2 (iguais nas 4 rotas) | 67–75 mil por vista | 7 | 36,7 / 38,9 / 36,9 / 40,6 MB; texturas 2,4 MB (array) e 2,9 MB (atlas) | as 4 rotas custam o mesmo na RTX (diferença dentro do ruído); `max` 368–440 ms = 1 tranco por rodada só sem vsync. `gc_pausas` não vale sem vsync (a média de ~1,4 ms faz qualquer frame de 3 ms contar) |
| 03/11/2026 | 0.0.1 local (medições do M1) | PC, Edge 156 com janela, RTX 2050, **sem vsync**, 1280×720 | Construto (bench 60 s; amostras: os primeiros 13 s) | 1 | 24 | **1.111,8 fps**; p50 0,9 / p90 1,4 / p99 2,0 ms, máx 4,0 | CPU p50 0,6 / p99 1,5; render 0,5 | 35,2 | 72,8 mil | 7 | 37,3 MB | folga do 1P com 24 bots e visão de 90 m |
| 03/11/2026 | 0.0.1 local (medições do M1) | PC, Edge 156 com janela, RTX 2050, vsync, 1280×720 | Construto (bench 120 s), **critério 3 no PC** | 1 | 24 | 56,7 (teto do Edge); p50 17,8 / p90 18,3 / p99 18,8, máx 19,6 | 0,2 / 0,1 / 1,2 / 0,1 (CPU p50 1,7, p99 3,3) | 35,6 | 72,6 mil | 7 | 36,6 MB / 0 pausas | colado no teto do vsync, como a página vazia |
| 03/11/2026 | 0.0.1 local (medições do M1) | PC, Edge 156 com janela, RTX 2050, vsync, 1280×720 | Construto, **preset do Switch na dock por 600 s** | 4 | 12 + 4 locais | 56,8 (teto do Edge); p50 17,8 / p90 18,3 / **p99 18,8, máx 19,9** | 0,1 / 0,1 / 2,1 / 0,1 (CPU p50 2,5, p99 4,7) | 34,7–35,6 | 67,8–71,4 mil | 7 | 44,0 MB / 0 pausas | 10 min sem nenhum frame acima de 20 ms; heap estável |
| 03/11/2026 | 0.0.1 local (medições do M1) | PC, Edge 156 com janela, **Intel UHD** (o padrão do Edge neste notebook), vsync, 1280×720 | Construto (bench 120 s), critério 5 | 4 | 24 + 4 locais | **49,6**; p50 17,9 / p90 35,4 / p99 36,6, máx 39,3 | 0,2 / 0,2 / 2,5 / 0,1 (CPU p50 3,3, p99 6,8) | 35,5–35,7 | 74–77 mil | 7 | 35,5 MB / 12 pausas prováveis | **reprova** os 60 fps: a GPU integrada perde um vsync em ~13% dos frames. É o que o Edge usa sem configurar (pede `high-performance`, mas o Chromium no Windows ignora) |
| 03/11/2026 | 0.0.1 local (medições do M1) | PC, Edge 156 com janela, RTX 2050, **sem vsync**, 1280×720 | Construto (bench 120 s; amostras: os primeiros 59,4 s), critério 5 | 4 | 24 + 4 locais | **484,8 fps**; p50 1,3 / p90 2,2 / p99 4,8 ms, máx 488,6 (1 tranco) | 0,0 / 0,0 / 0,9 / 0,0 (CPU p50 1,0, p99 4,0) | 35,3–35,6 | 73,4–76,4 mil | 7 | 39,1 MB | folga de ~13× sobre os 60 fps |
| 03/11/2026 | 0.0.1 local (medições do M1) | PC de referência, Edge 156 com janela, **RTX 2050** (`npm run bench -- --janela --gpu-alto`), vsync, 1280×720 | Construto (bench 120 s), **critério 5 do PLANO_M1** | 4 | 24 + 4 locais | 56,6 (teto do Edge com janela neste notebook: uma página vazia também dá 56,2 fps / 17,8 ms); p50 17,8 / p90 18,3 / p99 18,9, máx 19,4 | 0,2 / 0,2 / 2,1 / 0,1 (CPU p50 2,7, p99 4,9) | 35,7–35,8 | 74,7–77,0 mil | 7 | 35,2 MB / 0 pausas | **critério 5 ok na RTX 2050**: o jogo não perde nenhum vsync (p99 18,9 ms = intervalo do vsync) e sem vsync roda a 485 fps. Os 56 fps são do Edge/tela, não do jogo |
| 03/11/2026 | 0.0.1 local (integração) | PC de referência, Edge 156 **com janela**, mas na Intel UHD (o Edge não pegou a RTX 2050), 1280×720 | Construto (bench, 60 s) | 4 | 24 + 4 locais | 51,3 médio; p50 17,9 ms, p90 19,2, p99 36,4 | 0,2 / 0,2 / 2,2 / 0,1 (CPU do frame p50 3,0, p99 6,9) | 34–38 por vista | 72–81 mil por vista | 7 | 34,2 MB / 4 pausas prováveis | GPU integrada é o gargalo (CPU 3 ms); falta medir na RTX 2050 (Configurações do Windows › Gráficos › Edge = alto desempenho) para o critério 5 |
| 03/11/2026 | 0.0.1 local (integração) | PC, Edge 156 headless (ANGLE, Intel UHD), 1280×720 | Construto (bench 5 s, `smoke:web`) | 4 | 8 + 4 locais | headless (sem vsync real) | 0,2 / 0,2 / 2,9 / 0,2 | 28–34 por vista | 44–59 mil por vista | 7 | 32,1 MB | o smoke confere 4 vistas, `erros=0` e ≤ 7 programas |
| 03/11/2026 | 0.0.1 local (integração) | PC, Edge 156 headless, 1280×720 e 667×375 | Construto (JOGAR, 1 vista) | 1 | 11 | — | — | 45 | 84 mil | 7 | — | `smoke:web` |
| 02/11/2026 | 0.0.1 local | PC, Edge 156 headless (ANGLE), 1280×720 DPR 1 | título | 0 | 0 | — | — | 1 (UI) | — | 1 | — | `smoke:web`; sem painel F2 ainda |
| 02/11/2026 | 0.0.1 local | PC, Edge 156 headless (ANGLE), 1280×720 DPR 1 | cena de teste (arena 64×16×64 células) | 1 | 4 | — | — | 7 (4 malhas de chunk + 2 instanciados + 1 UI) | — | 3 | — | `smoke:web`; teto 7 (regra 8) |

## 3. Download e tempo (web, size-check e e2e)

| Data | Build | HTML + splash | Menu interativo | Primeira partida | Tempo até o splash | Tempo até o menu (PC / celular) | Observação |
|---|---|---|---|---|---|---|---|
| 16/11/2026 | 0.0.1 local (M5, fase 4c) | 3,8 KB | **349,2 KB** (teto 350, meta 300) | **831,9 KB** (teto 1 MB) | — | — | `size-check` ok. O menu cresceu 0,9 KB (o botão Online, a tela `online` e a volta da sala). O pedaço `rtc` (Trystero, 28,5 KB) conta como sob demanda; o núcleo do `net` e as telas do Online, na primeira partida. Maior arquivo: `scene-*.js`, 258,5 KB. `smoke:web` ok |
| 09/11/2026 | 0.0.1 local (M2, fase 8d: `9522d50`) | — | **345,7 KB** (teto 350, meta 300) | **707,6 KB** (teto 1 MB) | — | — | `size-check` ok. O menu cresceu 1,7 KB com as fases 8a–8c e o teste do sofá. O `sw.js` (4 KB) não entra na carga inicial: registra 4 s depois do `load`. Precache de 59 arquivos, sem a música. `smoke:web` ok |
| 07/11/2026 | 0.0.1 local (port do boneco, portão final) | — | **294,7 KB** (teto 350) | **518,5 KB** | — | — | `size-check`: build inteiro 539,5 KB (554,1 antes das remoções), maior arquivo `scene-*.js` 156,8 KB, texturas 45,4 KB; motor, pintor e tabela de jogo fora do chunk do menu. Antes das remoções: primeira partida 533,0 KB |
| 03/11/2026 | 0.0.1 local (correção da revisão) | 3,8 KB | **294,7 KB** (fontes 119,6 KB de 120, JSON em gzip -4) | 489,4 KB | 236 ms | 621 ms / — | o JSON das fontes passou a ser medido no gzip nível 4 (limite de cima do GitHub Pages; ver §1d) e o kerning começa em 0,25 px. Construto 20,5 KB; texturas 54,9 KB; build inteiro 510,4 KB; maior arquivo three 130,1 KB. `smoke:web` ok: Construto em 1.008 ms, 7 programas, 0 erros de console (Edge headless, Intel UHD) |
| 03/11/2026 | 0.0.1 local (escolhas dos prints, passo 5) | 3,8 KB | **294,6 KB** (fontes 119,5 KB de 120) | 488,8 KB | — | — | `size-check` de novo, depois do `npm run build` do passo 5: os mesmos números da integração. Contra a verificação: menu −21,3 KB (−6,7%), primeira partida −32,5 KB (−6,2%). Construto 20,4 KB; texturas 54,8 KB; build inteiro 509,8 KB |
| 03/11/2026 | 0.0.1 local (escolhas dos prints) | 3,8 KB | **294,6 KB** (fontes 119,5 KB de 120) | 488,8 KB | 188 ms (FCP) | 741 ms / — | atlas Russo One + Saira (#54) no lugar da Barlow (141,1 → 119,5 KB); Construto 20,4 KB; texturas 54,8 KB; build inteiro 509,8 KB; maior arquivo three 130,1 KB. `smoke:web` ok: Construto em 902 ms, pausa e F2 conferidos, 7 programas |
| 03/11/2026 | 0.0.1 local (verificação do M1) | 3,8 KB | **315,9 KB** | 521,3 KB | 192 ms (FCP) | 747 ms / — | cena 315,8 KB (119,8 KB gzip; era 310,0 / 117,5: bench v2, manequins, clarão por vista); `smoke:web` ok: Construto pronto em 746 ms, 1 vista 45 draws e 87,8 mil triângulos, bench de 4 vistas com 30–38 draws por vista, 7 programas |
| 03/11/2026 | 0.0.1 local (medições do M1) | 3,8 KB | **315,9 KB** | 519,3 KB | 180–572 ms (FCP; 2 rodadas do smoke) | 1,2–1,5 s / — | `size-check` depois da correção do hash do céu: cena 116,5 KB (era 116,4); build inteiro 1,16 MB (o build LOCAL leva as fontes candidatas, 585 KB + 233 KB, seção `local`; o publicado não). `smoke:web`: menu em 1.181 e 1.491 ms com o Edge frio (a integração mediu ~600 ms), Construto pronto em 770–1.074 ms |
| 03/11/2026 | 0.0.1 local (integração do M1) | 3,8 KB | **315,9 KB** | 512,1 KB | ~200 ms (FCP) | ~600 ms / — | menu = HTML + JS do menu 40,9 KB + three 130,1 KB + atlas MSDF 141 KB; a cena (116,4 KB) e o renderer completo vêm por `import()` ao entrar no Construto e contam na primeira partida. Antes da integração: menu 364,9 KB (estourava) |
| 02/11/2026 | 0.0.1 local (revisão do M0) | — | — | — | 176 ms (FCP); 632 ms com `CI=1` (SwiftShader) | 561 ms / — | `smoke:web` em 127.0.0.1, agora também em 667×375. **A URL publicada (critério 2 do M0) ainda não existe**: falta o repositório e o push (P-002) |
| 02/11/2026 | 0.0.1 local | 3,8 KB | 338,3 KB | 340,2 KB (build inteiro) | 160 ms (FCP) | 547 ms / — | `size-check` + `smoke:web` (vite preview em 127.0.0.1, Edge headless, cache vazio). Menu = HTML + JS (three 131 KB, core 54 KB, casca 10 KB) + atlas MSDF (134 KB + 7 KB) |
| 02/11/2026 | 0.0.1 local | 3,8 KB | 375,2 KB | — | 2.088 ms (FCP) | — | antes dos ajustes: atlas RGBA com minúsculas na display (170 KB) estourava os 350 KB; criar o contexto WebGL2 antes do primeiro pixel segurava o splash |

## 4. Switch (Eden e hardware)

| Data | Build | Onde (Eden / dock / portátil) | Cena | Jogadores | Bots | FPS mínimo | Boot até o menu | Heap | romfs | Observação |
|---|---|---|---|---|---|---|---|---|---|---|
| 19/11/2026 | 0.0.1 local (M7 fase 8) | Eden, portátil | **Bobo Royale** na Ilha Tropical, bench 40 s (`scene=island&views=1&bots=23`, `switch1p`, 50 m) | 1 (bot) | 23 | 58,03 fps; p50 17 / p90 21 / p99 45, máx 121 | — | 45 MB (limite 537) | — | 24 participantes (a IA do Royale e o LOD C sem humano): sim 0,76 e IA 1,26 ms por tick; 39,3 draws e 56 mil triângulos; 7 programas (a parede da zona no programa 5), 0 erro; loading 12.644 ms (nav 2.824, luz 2.294, malha 2.205). Log `local/eden/runtime-2026-11-19T17-52-42-397Z.log` |
| 19/11/2026 | idem | Eden, portátil | **Bobo Royale**, bench 40 s (`views=2&bots=22`, 2 vistas) | 2 (bots) | 22 | 56,92 fps; p50 17 / p90 22 / p99 51, máx 237 | — | 45,8 MB | — | **pergunta Y5:** 24 participantes com 2 vistas no Eden: 48,4 draws e 65 mil triângulos por vista (metas 60 e 200 mil), sim 0,74 e IA 1,25 ms por tick. O console (e o celular) ainda precisam confirmar o tempo de quadro. Log `local/eden/runtime-2026-11-19T17-53-57-793Z.log` |
| 19/11/2026 | 0.0.1 local (M7 fase 5), NRO 60,63 MB | Eden, portátil | **Ilha Tropical**, bench 30 s (`scene=island&views=1&bots=23&duration=30&warmup=5`, `switch1p`, 50 m) | 1 (bot) | 23 | 46,63 fps; p50 17 / p90 22 / p99 110, máx 521 (o Eden não serve para tempo de quadro) | — | 45,2 MB (limite 537) | — | O mapa de 200 m: loading 13.358 ms (assets 1.612, malha 2.206, luz 2.283, nav 2.830, shaders 847), o dobro do Construto no Eden; 35,2 draws e 56 mil triângulos; sim 1,32 e IA 1,33 ms por tick; 7 programas, 0 erro, 0 aviso; 36 pausas de GC. Log em `local/eden/runtime-2026-11-19T15-24-36-657Z.log` |
| 09/11/2026 | 0.0.1 local (M2 até a fase 7 + teste do sofá), NRO 59,61 MB | Eden, portátil | Construto, bench 30 s (`views=3&bots=12&duration=30&warmup=5`, `switch34p`) | 3 (bots) | 12 | 54,27 fps; p50 17 / p90 25 / p99 66, máx 207 (o Eden não serve para tempo de quadro) | 1,5 s | 40 MB (limite 537) | 5,78 MB | Primeiro NRO com o código do M2: 7 programas, 0 erro, 0 aviso; por vista 25,8–35,3 draws e 51,6–74,8 mil triângulos (metas 45 e 120 mil); loading 6.990 ms (assets 1.465, nav 980, luz 940, malha 828, shaders 674); os 33 sons e a música carregam depois do menu (`[audio]` no log). Log em `local/eden/runtime-2026-11-09T22-00-01-067Z.log` |
| 08/11/2026 | 0.0.1 local (`2d17e81+`, `nxjs.ini` sem Sparkplug; NRO 60.466.365 B) | **console, dock** (Horizon 22.5.0, Atmosphère 1.11.2 emuMMC, nx.js 1.0.0-beta.7 com JIT) | Construto, bench `dock` **600 s** (50 m, `switch34p`) | 4 (bots) | 12 | **59,57 fps**; p50 17 / p90 17 / **p99 18**, máx 321; `frames_lentos` 40–60: 9, 60–100: 19, 100–250: 7, ≥ 250: 2; `vaos_1s` 0 | 540–583 ms | 41,3 MB (limite 537) | — | **critério 1 do Teste Zero cumprido com folga** (30 fps estáveis, p99 ≤ 40). Item 16 ok: p50 17 ms no 1º minuto e nos últimos 60 s. Por vista 28,5–30,1 draws e 64,4–68,5 mil triângulos (metas 45 e 120 mil); 7 programas, 0 erro, 0 aviso; CPU p50 16 / p99 17; sim 0,30 e IA 0,31 ms por tick; 21 pausas de GC. Instanciamento detectado como normal (4/4), contorno do Eden desligado. `figure_lod` l0 4,8 / l1 5,5 / l2 2,6. Os picos (`[bench] pico`) têm CPU de 11–27 ms: a espera é fora do JS. Log em `local/console/runtime-2026-11-08-b.log` |
| 08/11/2026 | idem | console, portátil | Construto, bench `solo` 300 s (90 m, `switch1p`) | 1 (bot) | 24 | **57,55 fps**; p50 17 / p90 17 / p99 34, máx 315; `frames_lentos` 8 / 17 / 3 / 3; `vaos_1s` 0 | 544 ms | 39,2 MB | — | **critério 2 cumprido** (30 fps; p99 34 contra o alvo × 1,2 = 40). Item 16 ok no portátil (p50 17 no início e no fim). 30,2 draws, 69,2 mil triângulos (metas 60 e 200 mil); CPU p50 16 / p99 32; sim 0,44 e IA 0,43 ms por tick; `figure_lod` l0 3 / l1 4,9 / l2 12,3; 18 pausas de GC |
| 08/11/2026 | idem | console, dock | bench `zombies` 120 s | 4 (bots) | 12 + 24 zumbis | **58,84 fps**; p99 27, máx 316; 4 / 7 / 4 / 1 | — | 40,7 MB | — | sim 0,77 e IA 0,60 ms por tick (item 12); até 29,2 draws e 75,9 mil triângulos por vista; loading 1.451 ms (3ª cena) |
| 08/11/2026 | idem | console, dock | bench `bots48` 120 s | 4 (bots) | 48 | **59,21 fps**; p99 25, máx 138; 3 / 5 / 2 / 0 | — | 38,6 MB | — | sim 0,80 e IA 0,71 ms por tick; até 31,5 draws e 81,1 mil triângulos por vista; `figure_lod` l0 17 / l1 16,9 / l2 7,8 |
| 08/11/2026 | idem | console, dock | bench `gpu` 60 s (`gl.finish()` por frame) | 4 (bots) | 12 | 51,53 fps (cai de propósito); p99 51 | 583 ms | 43,7 MB | — | **GPU p50 15 / p99 31 ms** no cenário da dock: folga de 2× sobre os 30 fps; para 60 fps sobra pouco. CPU p50 17 / p99 46 com o `finish` |
| 08/11/2026 | idem | console, dock | bench `planB` (atlas + float), depois de 4 cenas | 4 (bots) | 12 | **caiu ~1 s depois de começar** (3 frames no log, 136 draws; frame 1 com 1.020 ms de CPU) | — | 34 MB no frame 3 | — | sem relatório. Não reprova o Teste Zero: o texture array passou. Causa em aberto (`TESTE_ZERO.md` §8c) |
| 07/11/2026 | 0.0.1 local (port do boneco, portão final), NRO (caminho novo + contorno do Eden) | Eden portátil | Construto, bench 20 s (`views=4&bots=12&view=50`, 50 m) | 4 (bots) | 12 | **57,97 fps**; p99 50 ms | — | — | — | 7 programas, erros 0; draws por vista **25,6–32** (meta ~28, teto 45); 1 draw de bonecos por vista; `figure_lod` l0 4,2 / l1 6,2 / l2 2,7; 10 skins, 0 estouro; loading total 4.993 ms (§1b: figuras 250 ms, skins 226 ms). Detecção do instanciamento = adiado, contorno ativo; sondas das figuras 108/108. **No console falta testar** (a detecção deve dar "normal") |
| 08/11/2026 | 0.0.1 local (farda #58), NRO + contorno do Eden | Eden | Construto, bench 20 s (`views=4&bots=12&view=50`, 50 m) | 4 (bots) | 12 | **54,52 fps**; p99 61 ms | — | — | — | 7 programas, erros 0; draws por vista 25,6–31,7; 1 draw de bonecos por vista; `figure_lod` l0 4,2 / l1 6,2 / l2 2,7; 10 skins, 0 estouro. O Eden não serve para tempo de quadro (picos vêm e vão com a máquina) |
| 08/11/2026 | 0.0.1 local (farda #58, depois do port do boneco) | Edge 157 headless, RTX 2050 (`--gpu-alto`), 1280×720 | Construto, bench 60 s (`views=4&bots=24`, 50 m) | 4 (bots) | 24 | **60,01 fps**; p99 17,0 ms, máx 19,4 | — | — | — | **critério 5 do M1 (PC) cumprido** depois do port: 0 quadro lento, cpu p50 2,8 / p99 6,0 ms; draws por vista 29,2–31,3; 1 draw de bonecos por vista; `figure_lod` l0 18,3 / l2 4,4; 19 skins, 0 estouro; loading 608 ms (skins 15, figuras 12, shaders 284). `local/m1/bench/2026-11-08-0022-4v-24b-50m-dgpu.txt` |
| 08/11/2026 | 0.0.1 publicado (`2d17e81`) | Galaxy A36 (Brave; o Brave esconde o nome da GPU) | Construto, bench 180 s (`views=1&bots=12&duration=180`), em pé 576×966, dpr 1,5 | 1 | 12 | **60,00 fps**; p99 16,8 ms, máx 17,0 | — | — | — | referência (#47): 0 quadro lento, cpu p50 2,3 / p99 4,6 ms; 30,5 draws, 64,5 mil triângulos; heap máx 33 MB; 0 pausa de GC |
| 08/11/2026 | 0.0.1 publicado (`2d17e81`) | Galaxy A04s (no lugar do Redmi Note 13, sem bateria; Brave) | Construto, bench 180 s (`views=1&bots=12&duration=180`), em pé 617×1102, dpr 1,5 | 1 | 12 | **59,91 fps**; p99 16,8 ms, máx 50 | — | — | — | **critério 5 do M1 (Android de entrada a 30 fps) cumprido com o dobro**, num aparelho mais fraco que o Redmi: 3 quadros de 40–60 ms em 3 min, 1 travada no início (146 ms); cpu p50 5,0 / p99 8,6 ms; heap máx 31 MB (limite 1 GB); 7 pausas de GC. Em pé: a rodada deitado (como se joga) fica para confirmar |
| 03/11/2026 | 0.0.1 local (correção da revisão), NRO 57,22 MB sha256 `f81ebc4b…` | Eden `master-faaf1bac64`, portátil | Construto, bench 30 s (`views=4&bots=12&view=50&duration=30&warmup=10&atlas=1&float=1`), 1 rodada | 4 (bots) | 12 | **59,1 fps**; p50 17 / p90 19 / **p99 38**, máx 94; `frames_lentos` 40–60: 10, 60–100: 5, ≥ 100: 0 | 1,4 s | 43,0 MB | 3,39 MB | rota do ATLAS (plano B) depois da #51 e do `bfAtlasCorner` endurecido (divisão com +0,5, sem `mod`): `textura=atlas atributos=float`, 7 programas, erros 0, avisos 0; texturas 3,7 MB; 36,2 draws e 74,9 mil triângulos na vista mais cara, 4,6–6,5 props por vista; loading 5.254 ms (assets 1.271, texturas 421, malha 716, luz 810, nav 693, skins 299, shaders 788). Fecha a rota que faltava no Eden depois da #51; sem print da vitrine nessa rota (o Eden não tem captura no script) |
| 03/11/2026 | 0.0.1 local (escolhas dos prints, passo 5), NRO 57,22 MB sha256 `9111a7cb…` | Eden `master-faaf1bac64`, portátil | Construto, bench 30 s (`views=1&bots=24&view=90&duration=30&warmup=5`) | 1 (bot) | 24 | **58,5 fps**; p50 17 / p90 19 / **p99 50**, máx 146; `frames_lentos` 40–60: 12, 60–100: 12, 100–250: 2, ≥ 250: 0 | 1,6 s | 43,6 MB | 3,40 MB (27 arquivos) | Perfil `switch1p` (critério 3 no Eden). Por vista: 36 draws, 67,9 mil triângulos, **6,7 props** e 25 atores. Loading 5.087 ms. Sim 0,92 e IA 0,91 ms por tick; CPU p50 16 / p99 50. O máximo (146 ms, t = 6 s) teve 87 ms de `render` na CPU. **Item 15:** 1º frame com 454 ms, 4 travadas no começo, 2 frames ≥ 100 ms. Contra as medições do M1 (p50 22, p99 589, 33 draws, 64 mil triângulos): os picos sumiram; +3 draws e +6% de triângulos |
| 03/11/2026 | 0.0.1 local (escolhas dos prints, passo 5), NRO 57,22 MB sha256 `9111a7cb…` | Eden `master-faaf1bac64`, portátil | Construto, bench 30 s (`views=4&bots=12&view=50&duration=30&warmup=5`), 3 rodadas | 4 (bots) | 12 | **58,7–58,9 fps**; p50 17 / p90 19 / **p99 41–43**, máx 92–106 ms; `frames_lentos` 40–60: 12–15, 60–100: 6–7, 100–250: 0–1, ≥ 250: 0 | 1,3–1,6 s | 41,9–42,7 MB | 3,40 MB (27 arquivos) | Loading 4.975–5.066 ms (§1b). Por vista: 33,7–34,7 draws, 62,1–65,1 mil triângulos, **5,1–5,6 props** e 18,6–18,7 atores; 7 programas. CPU p50 16 / p99 41–42; sim 0,67–0,68 e IA 0,63–0,66 ms por tick; 25–29 `gc_pausas`. Memória: texturas 3,1 MB (era 2,4, pela reserva de 64 camadas), malhas 2,5 MB. **Picos** (`[bench] pico`): 5–6 por rodada, todos ≤ 106 ms, com CPU ≤ 33 ms; o resto é espera no GL do Eden. **Item 15:** 1º frame da partida com 486–501 ms de CPU, 5 travadas nos 120 primeiros, 0–1 frame ≥ 100 ms no regime. Contra a verificação (58,5 fps, p99 46, máx 90): igual ou melhor. **Os picos ainda não têm causa isolada:** nas 6 rodadas da pós-verificação (03/11 ~17h20–17h40, logs `…T20-2x`/`…T20-3x`, só no §1b) voltaram os picos de ~500 ms (p99 555–730), e nestas 4 não apareceram. **Boot até o menu bimodal:** 1.316 ms na 1ª rodada e 1.620–1.649 nas outras, com a mesma build (pós-verificação 1.265–1.342; medições da manhã 1.623–1.648) |
| 03/11/2026 | 0.0.1 local (verificação do M1), NRO 58,0 MB sha256 `5543a47c…` | Eden `master-faaf1bac64`, portátil | Construto, bench 30 s (`--bench-params views=4&bots=12&view=50&duration=30&warmup=5`) | 4 (bots) | 12 | **58,5 fps**; p50 17 / p90 20 / **p99 46**, máx 90 ms; `frames_lentos` 40–60: 20, 60–100: 6, **≥ 100: 0** | — | 42,8 MB | 4,18 MB | **os picos de 250/500 ms sumiram** (antes: p90 512, p99 620, ~45% dos frames ≥ 100 ms; 30 s de bench agora levam ~30 s de relógio, não ~90). Loading 5.453 ms (sem as sondas tardias por cima). 34–36 draws e 62–70 mil triângulos por vista, 22 atores (16 bobos + 6 da vitrine), 7 programas, `detritos=120`. Sim média 0,71 ms (p99 9, máx 50) e IA 0,72 (p99 8, máx 65): 0,70 ms por tick. Item 15: 1º frame da partida com 521 ms de CPU e 5 frames ≥ 100 ms nos 120 primeiros. **A/B no mesmo dia** (uma mudança de volta por rodada, 30 s cada): índice dinâmico no `uEmissiveLayers` → 58,5 fps; sondas tardias no meio do bench → 58,5 fps (mas loading 6.175 ms e `decode_ms` 2.812); sombra-blob com `fadeStart = 2,0` → 58,8 fps. Nenhuma das três era a causa; a causa dos picos antigos **não está isolada** (sobram: alocação por frame no laço da partida, 9 manequins de print a menos, clarão por vista, teto de detritos 120, piso de céu, ou o próprio Eden). Logs: `local/eden/runtime-2026-11-03T10-26-09-858Z.log` (final), `…T10-27-31…` (índice), `…T10-28-54…` (sondas), `…T10-30-30…` (blob) |
| 03/11/2026 | 0.0.1 local (medições do M1) | Eden `master-faaf1bac64`, portátil, i5-12450H + RTX 2050 | Construto, bench 60 s (`--bench-params views=4&bots=12&view=50&duration=60&warmup=10&atlas=1&float=1`) | 4 (bots) | 12 | p50 26 ms; **p90 512, p99 607**, máx 779 (6,1 fps médios) | 1,4 s | 44,0 MB | 4,16 MB | **plano B** (atlas + float) roda no Eden sem erro, 7 programas, 138 draws e 258 mil triângulos; os picos são iguais aos do array: não vêm da rota de textura nem do formato do vértice |
| 03/11/2026 | 0.0.1 local (medições do M1) | Eden, portátil | Construto, bench 60 s (`views=1&bots=24&view=90`) | 1 (bot) | 24 | p50 22 ms; **p90 511, p99 589**, máx 778 (6,1 fps médios) | 1,4 s | 44,1 MB | 4,16 MB | critério 3 no Eden: 33 draws, 64 mil triângulos, perfil `switch1p`; 540 de 1.154 frames ≥ 100 ms. Também com 1 vista os picos estão no `render` |
| 03/11/2026 | 0.0.1 local (medições do M1) | Eden, portátil | Construto, bench 60 s (`views=4&bots=12&view=50`), preset da dock encurtado | 4 (bots) | 12 | p50 22 ms; **p90 513, p99 620**, máx 780 (6,3 fps médios; 60 s de bench levaram 181 s de relógio) | 1,4 s | 43,3 MB | 4,16 MB | NRO de 58,0 MB com a correção do hash do céu: compila e roda no Eden (nenhuma das 3 construções proibidas). 138 draws, 258 mil triângulos, 7 programas, perfil `switch34p`; 513 de 1.137 frames ≥ 100 ms. Os picos de `render` caem em degraus de ~250 ms (170–270 e 480–570 ms), cara de espera com prazo fixo no GL do emulador; sim e IA ficam em 0–15 ms. Áudio: 4 MP3 em 0,9–2,9 s (no boot, junto com o loading do bench automático) |
| 03/11/2026 | 0.0.1 local (frente switch-audio) | Eden, portátil | título (sondas da casca, sem a cena) | — | — | — | 2,9 s com as sondas de GL (2,5 s sem) | — | 3,77 MB (NRO 57,4 MB) | three r187 em 159–290 ms com 0 avisos; texture array 16×16×256 em 31–72 ms e 64×64×128 em 6–16 ms; MSAA 2× clear + blit 720p em 1,7–3,3 ms; 4 MP3 em 209–359 ms; detalhes no `TESTE_ZERO.md` §9 |
| 03/11/2026 | 0.0.1 local (integração) | Eden `master-faaf1bac64`, portátil, i5-12450H + RTX 2050 | Construto, bench 30 s | 4 (bots) | 12 | p50 25 ms; **p90 511, p99 756 ms** (6,5 fps médios) | 1,3 s | 42,5 MB | 4,2 MB | 128 draws e 233 mil triângulos (4 vistas), 7 programas. Os picos são do `renderViews` (200–550 ms de CPU esperando o GL; `[bench] pico` no log), também sem atores: suspeita de sincronização de buffer dinâmico (UI e instâncias com `bufferSubData`) no Mesa/Eden. Primeiro item a medir no console |
| 03/11/2026 | 0.0.1 local (integração) | Eden, portátil | Construto, bench 30 s | 1 (bot) | 12 | p50 24 ms; picos de 100+ ms em ~10% dos frames | 1,3 s | 42,5 MB | 4,2 MB | 33 draws, 56 mil triângulos, visão 90 m. Antes das correções de shader o app fechava sozinho depois do 1º frame (ver `TESTE_ZERO.md` §10) |
| 02/11/2026 | 0.0.1 local | portcheck (node:vm, sem GPU, NullRenderer) | título | — | — | — | frame 1 (17 ms simulados) | — | main.js 1.415 KB + 4 assets | não é o Switch real: prova o boot do bundle com os globais do nx.js |

## 5. Teste Zero (M1)

Checklist e critério de aprovação em tecnico.md §24. Resultado de cada item aqui, com print/arquivo em `local/` (fora
do git) quando houver.

| Item (tecnico.md §24.2) | Resultado | Data | Observação |
|---|---|---|---|
| 1 `webgl2` | Eden: ok (WebGL 2.0, OpenGL ES 3.2 Mesa 20.1.0-rc3, `NV120`, nouveau) | 03/11/2026 | **Console: falta** (modo aplicativo e applet) |
| 2 `drawing-buffer` | Eden portátil: 1280×720 | 03/11/2026 | console: falta dock e portátil |
| 3 `three-shim` | Eden: ok, three r187 em 111 ms, 0 avisos | 03/11/2026 | |
| 4 `texture-array` | Eden: ok (2.048 camadas, upload 24 + 6 ms, REPEAT na camada certo); bench com array e com atlas sem erro | 03/11/2026 | |
| 5 `int-attributes` | Eden: ok (`u16_para_uvec2`); bench com int e com float sem erro | 03/11/2026 | |
| 6 `vertex-texture` | Eden: 32 unidades | 03/11/2026 | informativo (o jogo não lê textura no vertex shader) |
| 7 `offscreen-canvas` | Eden: ok (103 ms) | 03/11/2026 | |
| 8 `fontface` | Eden: `FontFace` e `fonts.add` existem; `fonts.check` não implementado | 03/11/2026 | informativo (o texto do jogo é MSDF) |
| 9 `msaa-blit` | Eden: ok, 2× em 1,6 ms | 03/11/2026 | |
| 10 `frame-time` | Eden: **falha** (p50 22–26 ms, p99 589–620 ms); na verificação: p50 17, **p99 46** (alvo ×1,2 = 40 ms), máx 90, 58,5 fps; nas escolhas (passo 5): p50 17, **p99 41–43** com 4 vistas e 50 com 1 vista, 58,5–58,9 fps | 03/11/2026 | os picos de `render` em degraus de ~250 ms sumiram no build da verificação (causa não isolada, ver §4); ainda é o primeiro número a olhar no console |
| 11 `render-info` | Eden: ok, 7 programas; 4 vistas 138 draws / 258 mil triângulos; 1 vista 33 / 64 mil | 03/11/2026 | |
| 12 `sim-ai-cost` | Eden: sim e IA ~0 ms de mediana (12 e 24 bots) | 03/11/2026 | estresses `zombies` e `bots48` só no console. A mediana dava 0 porque o relógio do nx.js é em ms inteiros: desde a verificação o item e a linha `sim_ia_ms` trazem média, p99, máximo e custo por tick (o número para decidir `SIM_HZ`) |
| 13 `loading` | Eden: **falha**, 6,0–6,3 s nas medições, 5,0–5,2 s na pós-verificação e **4,98–5,09 s** nas escolhas (meta 4 s) | 03/11/2026 | luz + malha + nav = 2,6 s nas medições e 2,2–2,3 s nas escolhas; candidata a pré-malha e navegação no `.bfmap` se o console confirmar. Skins 0,30 s com a #51 (era 0,22) |
| 14 `gc-memory` | Eden: ok, heap máx 43–44 MB (meta < 200); 41,9–43,6 MB nas escolhas | 03/11/2026 | |
| 15 `shader-stalls` | Eden: **falha**, 513–540 frames ≥ 100 ms em ~1.150; nas escolhas: 1º frame da partida com 454–501 ms de CPU, 4–5 travadas nos 120 primeiros, 0–2 frames ≥ 100 ms no regime | 03/11/2026 | os mesmos picos do item 10 (não são compilação: o `warmup` roda no loading e o programa não muda). Desde a verificação o item mede os 120 primeiros frames da partida (`primeiro_frame_ms`, `max_inicio_ms`, `travadas_inicio`), e os picos de regime ficam só no item 10 |
| 16 `thermal` | Eden: ok (p50 igual no começo e no fim) | 03/11/2026 | só vale no console com o preset `dock` de 10 min. O `p50_fim` cobria as últimas 14.400 amostras (8 min a 30 fps); desde a verificação são os últimos 60 s por tempo, e abaixo de 180 s medidos o item sai `pulado` (o "ok" do Eden em 60 s não valia) |
| 17 `controllers` | — | — | console (tela de teste com o Erick) |
| 18 `keyboard` | — | — | console |
| 19 `audio` | Eden: ok, 4 MP3 + 2 sintetizados, 24 vozes, 48 kHz | 03/11/2026 | console: latência, pan, `resume` |
| 20 `lifecycle` | Eden: bateria falha (serviço `psm` não existe no emulador); vão de 1,0 s no boot = `js_ocupado` | 03/11/2026 | console: dock ↔ portátil, HOME, sleep |
| 21 `intl-decompression` | Eden: `Intl` não existe; `DecompressionStream` ok | 03/11/2026 | informativo |

Os números do Eden não aprovam nada (tecnico.md §24.3 vale para o console); eles provam que tudo roda, dão o loading e
mostram onde olhar primeiro. Logs em `local/eden/runtime-2026-11-03T09-07-29-978Z.log` (4 vistas),
`…T09-11-52-643Z.log` (1 vista) e `…T09-15-57-064Z.log` (plano B). Passo 5 das escolhas: `…T00-12-06-810Z.log`,
`…T00-13-22-244Z.log` e `…T00-16-00-694Z.log` (4 vistas) e `…T00-14-23-964Z.log` (1 vista), todos de 04/11 em UTC.

## 6. Histórico dos tetos por perfil

Valores iniciais em tecnico.md §16.1 (conservadores). Registre só as mudanças.

| Data | Perfil | O que mudou (de → para) | Medição que justificou |
|---|---|---|---|
| 03/11/2026 | `pc`, `pcSplit` | `aiRaysPerTick` / `aiPathNodesPerTick`: — → 16 / 800 [PROPOSTA] | campos novos do M1 (orçamento da IA por perfil, sim-ia + integração); bench do PC: IA média 0,21 ms por tick com 28 bots (verificação) |
| 03/11/2026 | `mobile`, `switch1p`, `switch2p`, `switch34p` | `aiRaysPerTick` / `aiPathNodesPerTick`: — → 12 / 600 [PROPOSTA] | campos novos do M1; Eden: IA ~0 de mediana (relógio em ms inteiros), picos de 2–3 ms nas linhas `[bench] pico`. O console decide |
| 03/11/2026 | todos | `maxBots`, visão e `maxDebris` **mantidos** até o Teste Zero no console | o Eden não aprova nada (tecnico.md §24.3); a RTX 2050 passa com 24 + 4 bobos em 4 vistas. O `maxDebris` só passou a valer no render na verificação (antes todo perfil rodava com 200) |
| 26/11/2026 | todos | `royaleGrandeMaxParticipants` (campo novo, M11 fase 5): — → 48 no `pc`; 0 no `pcSplit`, no celular e no Switch (o Royale Grande só roda no PC; o `maxBots` 40 do PC não mudou) | §1s: com 48 no Arquipélago, sim + IA 0,16–0,27 ms por passo (p99 1,3–1,8) e 60 fps no Edge com a RTX 2050 |
