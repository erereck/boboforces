# Plano do M13: mais refino e a reforma dos menus (28/11/2026)

> Pedido do Erick (#86): "faça mais uma rodada de qol e refinações, ta ficando MUITO BOM, a ultima rodada melhorou
> insanamente o jogo, acho q o proximo overhaul insano deveria vir no menu, com prints de cada modo ao inves de um
> botao escrito mais modos, tudo organizado melhor possivel, me impressione". Fonte: um levantamento com seis agentes
> (um desenhando os menus a partir do inventário de hoje, com 48 prints e 12 mockups em `local/m13/menus/`; um
> jogando no Edge headless, no mudo; quatro lendo o código: a partida, a primeira hora e a acessibilidade, o jogo
> junto, os editores). `docs/DECISOES.md` manda sobre este plano.

## Objetivo

**1. A reforma dos menus**, o centro do marco. Hoje o título tem 7 a 9 botões do mesmo peso, os Modos mostram 3 modos
e um botão "Mais modos" que esconde 12 dos 17, cards iguais fazem coisas diferentes, e a Partida Rápida, os Atalhos e a
Mais modos repetem a mesma escolha. O desenho novo (mockups `local/m13/menus/proposta/p01` a `p12`):

- **As miniaturas:** cada modo, cada mapa e cada destino ganha uma imagem tirada do próprio jogo (168×84, pixel-art
  nítida em qualquer escala, em páginas de 512×256 quantizadas em paleta; ~140 KB num grupo sob demanda que não conta
  no menu nem na primeira partida). Um roteiro local joga cada receita no Edge headless (mudo), congela no momento
  certo, põe a câmera e grava; o resultado é commitado.
- **O título (a casa):** o logo em blocos; o JOGAR vira uma linha que anda pelas 5 últimas partidas, com a vitrine da
  miniatura à direita; o card MODOS com o mosaico; o SURPREENDA-ME; SOFÁ, ONLINE e OFICINA embaixo; MEU BOBO e AJUSTES
  no canto.
- **O hub de Modos** (substitui Modos, Mais modos e a Partida Rápida): a vitrine do card em foco (miniatura, categoria,
  nome, frase e chips de mapa, jogadores, nível, sofá) e fileiras de cards com miniatura por categoria (Continuar,
  Clássicos, Festa, Sobrevivência, Criar e treinar, Prontos). O D-pad anda, LB/RB pulam fileira, A abre o briefing, +
  começa na hora.
- **O briefing:** o card que cresce, com a imagem do mapa, a tira dos mapas do modo e as linhas que valem para ele
  (Mapa, Nível, Bots, Duração), e VOLTAR · PERSONALIZAR · ASSISTIR · COMEÇAR (o Aquário vira "Assistir" por partida).
- **Em volta:** o loading com a miniatura e a ficha do mapa; a Personalizada com a ficha do mapa; o sofá da web com
  Modos; o lobby do Switch com o logo em blocos e a partida com miniatura; a Cena-vitrine (TESTES) vai para Ajustes ›
  Sobre na web.

**2. Mais uma rodada de refino** (o método do M12), com os candidatos do levantamento que mudam a sensação por pouco
custo: a partida que se explica (o objetivo de cada modo na contagem, o BoboStrike, o Gun Game, o Infection, o Zombies,
o reviver e a cura), o toque que consegue "usar" e ver o placar, a calibração com o alvo na borda, o jogo junto (os nomes
do sofá pelo assento, o sofá que lembra quem jogou, o resultado com cada jogador, a sala online mais clara), os editores
(as partidas salvas que hoje ninguém vê, o nível dos bots na Personalizada, o Desfazer do Meu Bobo), a primeira hora e
a acessibilidade (as estatísticas, a média no resultado, o tamanho da HUD e o modo daltônico que existem no save e
ninguém usa, a Novidades parada no M2).

## Critério de pronto

1. **Os menus:** do título a qualquer modo só com D-pad + confirmar/voltar, no toque e no mouse; a Mais modos e a
   Partida Rápida como telas saem; nenhum modo fica escondido; as miniaturas aparecem em 1280×720, 640×360, 4:3,
   celular e no Switch (Eden), com a chapa e o ícone enquanto não chegam.
2. **Os orçamentos:** o menu da web ≤ 350 KB, a primeira partida ≤ 1.000 KB, as miniaturas no grupo sob demanda (teto
   próprio), o Switch no `portcheck`, os 7 programas.
3. **Cada frente** com teste onde a lógica é pura e print onde é visual; os goldens só mudam onde a sim ou a IA mudam,
   re-gravados com nota.
4. **Publicado a cada fase verde** (#80 a #82), com a rodada de prints no fechamento.

## Como o trabalho anda (#82)

As frentes rodam ao mesmo tempo, cada uma num agente com o próprio worktree, sem dois agentes no mesmo arquivo de
tela; a junção é uma por vez (portão, revisão do Opus, docs, commit e publicação). As frentes dos menus seguem o
contrato do `SpriteNode` (`ui/src/tree.ts`: `{ kind: 'sprite', sprite: '<id da miniatura>' }`): a frente dos sprites
o desenha, as outras o usam. A integração do fluxo novo (o `game.ts`) vem depois das telas.

## Fases

0. **O plano.**

Primeira onda (em paralelo):

1. **Os sprites na UI** (A): o `SpriteNode` desenhado (com a chapa e o ícone da categoria enquanto a página não chega),
   as páginas de miniatura no atlas da UI, o ramo do sprite nítido no shader da UI, o carregador sob demanda.
   - **feita em 29/11** (ARCHITECTURE §24.1): o SpriteNode desenhado (miniatura, ícone e a chapa), as páginas no atlas
     da UI, o sharp bilinear e o carregador sob demanda.
2. **As miniaturas** (B): o manifesto das tomadas, os ganchos de câmera, o roteiro de captura, o `tools/thumbgen`
   (paleta e páginas), o grupo sob demanda no `size-check`, o RomFS do Switch; a captura feita e afinada.
   - **feita em 29/11** (ARCHITECTURE §24.2): as 36 miniaturas capturadas no Edge, o tools/thumbgen (paleta de 128
     cores, 4 páginas, 154,8 KB) e o grupo sob demanda.
3. **O hub de Modos e o briefing** (C): o catálogo dos modos (puro), as telas novas, o nível que segue entre os modos.
   - **feita em 29/11** (ARCHITECTURE §24.3): o catálogo, o hub e o briefing (ligados ao menu na fase 9).
4. **O título, o loading e o sofá** (D): a casa nova, o loading com a ficha do mapa e a dica do modo, o sofá da web com
   Modos, o lobby do Switch.
   - **feita em 29/11** (ARCHITECTURE §24.4): a casa com o JOGAR pelas últimas 5 e a vitrine, os cards MODOS e
     SURPREENDA-ME, a casa compacta no ×1,3, o loading com a ficha do mapa e as dicas do modo, o sofá da web e o lobby
     do Switch com a partida em miniatura.
5. **A partida que se explica** (Q1a): o objetivo na contagem; o BoboStrike, o Gun Game, o Infection, o Paintball, o
   Jugg, o Zombies (e a onda 1 sozinho que não perdoa), o reviver, a cura e a zona do Royale; o Treino.
   - **feita em 29/11** (ARCHITECTURE §24.6): o objetivo na contagem, o BoboStrike, o Gun Game e o FFA, o Infection, o
     Paintball, o Jugg e o Zombies que se explicam, a onda 1 sozinho com 2 s de proteção e o empurrão, o golpe que não
     cruza parede, o reviver e a cura com o botão, o Treino com Zerar números.
6. **O jogo junto** (Q2): os nomes do sofá pelo assento, o sofá que lembra quem jogou, entrar no meio visível, a sala
   online (nome, sons, conexão, relays), o amigo que volta do resultado, o ping, o Switch.
   - **feita em 29/11** (ARCHITECTURE §24.7): os nomes do sofá pelo assento, o sofá que lembra, entrar no meio visível,
     trocar de time, a sala com nome, sons e rede, protocolo 16 (sala jogando), ninguém começa antes de todos
     carregarem, o ping e o Switch com as letras dos Joy-Con.
7. **Os editores** (Q3a): as partidas salvas, o nível dos bots e a ficha do mapa na Personalizada, o Desfazer e a câmera
   do Meu Bobo, "Jogar contra", "+ Novo bot", o Laboratório que explica (e sai do menu).
   - **feita em 29/11** (ARCHITECTURE §24.8): as partidas salvas na Oficina, a Personalizada e o Laboratório no pedaço
     editors (a linha Modo com os 16 cards, o nível dos bots, a ficha do mapa, o rascunho), + Novo bot, Jogar contra,
     Colar código, o Surpreenda-me que lembra e o Meu Bobo com Desfazer, a câmera da cabeça e o giro.
8. **A primeira hora, a acessibilidade e o progresso** (Q4): as estatísticas, a média e o "Outro modo" no resultado, o
   resultado do sofá por jogador, o Nêmesis coerente, os nomes, a Novidades, os ajustes que existem e ninguém usa
   (tamanho da HUD, daltônico), a retícula, o balanço separado.
   - **feita em 29/11** (ARCHITECTURE §24.9): o resultado com a média, o passeio, Outro modo e Calibrar mira, o sofá por
     jogador e o portão do hover; o Nêmesis por bot com nome próprio; o seu nome; Seus números; os Ajustes de
     acessibilidade (HUD, retícula, alto contraste, daltônicos, balanço, arma na mão); as dicas que voltam; a Novidades
     em dia.

Segunda onda (depois das telas novas):

9. **A integração do fluxo** (E): o `game.ts` com as telas novas, a saída da Mais modos e da Partida Rápida, o Assistir
   por partida, a Cena-vitrine no Sobre, a sala do Online no hub, o "Outro modo" e o Sair que volta aos Modos.
   - **feita em 29/11** (ARCHITECTURE §24.5): o MODOS abre o hub em todo lugar, saem a Mais modos e a Partida Rápida, o
     ASSISTIR por partida, a Cena-vitrine no Sobre, a sala do Online pelo hub, o Outro modo e o Sair que voltam aos
     Modos, o loading com a miniatura, e o pedaço dos editores fora da primeira partida (AN7).
10. **A navegação dos menus** (Q3b): o D-pad sem saltos, a volta do fim ao começo, a rolagem por arrasto e pela roda, o
    hover que roubava o foco, as listas que usam a altura da tela.
   - **feita em 29/11** (ARCHITECTURE §24.10): o D-pad sem saltos e com memória, a volta do fim ao começo, a roda e o
     arrasto que rolam no lugar, o hover que só mexe no foco quando o mouse anda, e as listas pela altura da tela.
11. **O toque e a mira** (Q1b): "usar" e o placar no toque, os botões de toque, a calibração, a plaquinha com o botão
    real, o protegido visível, a retícula que reage, o seletor de arma com o tipo, o clique que prende o mouse sem atirar.
   - **feita em 29/11** (ARCHITECTURE §24.11): o USAR e o placar no toque, o encaixe dos botões com a safe area, a
     calibração dentro da tela, a plaquinha com o botão real, o protegido visível, a retícula que reage, o seletor com o
     tipo, o clique que prende o mouse sem atirar e o Trocar arma do Treino.
12. **O mundo** (Q5): o corredor escuro de dia no Construto, o nascer apertado no Porto, o aliado na cara na largada, a
    rampa do deque da Lua, o brilho das luzes à noite.
   - **feita em 29/11** (ARCHITECTURE §24.12): os interiores do Construto iluminados, o Porto sem nascer na guarita, a
     largada dos humanos sem aliado na cara, o corrimão das rampas da Lua e o halo das luzes à noite.
13. **Fechamento:** o portão, a rodada de prints 37, os consertos que ela achar, o `CHANGELOG`, a `ARCHITECTURE` (§24) e
    o `PERF`.
   - **consertos dos prints (29/11)** (ARCHITECTURE §24.13): o Meu Bobo em pé, a contagem da tela dividida, o ↑ da
     Personalizada, o halo sem quadros retos, uma tabela do tamanho dos mapas, as abas a ×1,3, a pausa, a loja, a
     etiqueta do Tab, os textos e o brilho do protegido.
   - **feita em 29/11** (ARCHITECTURE §24.14): o portão verde, a rodada de prints 37 (versão 41 da página, perguntas
     AN1–AN13), os consertos que ela achou, a 2ª passada das miniaturas, o CHANGELOG, a §24 e o PERF §1v; o NRO do
     Switch mandado zipado.

## Perguntas para o Erick (sigo no padrão enquanto ele não responde)

| # | Pergunta | Padrão |
|---|---|---|
| AN1 | **A Mais modos sai**: todos os modos ficam num hub só, em fileiras por categoria (Continuar, Clássicos, Festa, Sobrevivência, Criar e treinar, Prontos), com miniatura. | Assim |
| AN2 | **A Partida Rápida vira o briefing** de cada modo (mapa, nível, bots, duração, e COMEÇAR); os Atalhos viram as fileiras Continuar e Prontos. | Assim |
| AN3 | **O Aquário vira "Assistir"** no briefing de cada partida (sai o liga/desliga global da Mais modos). | Assim |
| AN4 | **O TESTES sai do título da web** (a Cena-vitrine vai para Ajustes › Sobre); no Switch fica. | Assim |
| AN5 | **As miniaturas** (~140 KB) num grupo próprio, carregado depois do menu, que não conta no menu nem na primeira partida. | Assim |
| AN6 | **O JOGAR do título** anda pelas 5 últimas partidas (◀ ▶), com a imagem da partida à direita. | Assim |
| AN7 | **O pedaço dos editores** (o hub, o briefing, a Personalizada, a Oficina e o carregador das miniaturas, ~45 KB) fica fora da conta da primeira partida: ele é baixado depois do menu, só com o menu parado e nenhuma partida carregando, e na hora quando se abre uma tela dele. | Assim |
