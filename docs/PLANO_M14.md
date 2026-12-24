# Plano do M14: o arsenal novo e o Gun Game (23/12/2026)

> Pedido do Erick (#91): "quero q tu adicione uma variedade irada de novas armas, quero um monte, principalmente pra
> melhorar o gungame q é um dos melhores modos". Fonte: dois levantamentos (o sistema de armas; o Gun Game, com ~430
> partidas headless medidas, em `local/m14/gungame-medicoes/`). `docs/DECISOES.md` manda sobre este plano.

## Objetivo

**1. Dezesseis armas novas** (de 14 para 30), a maioria com um jeito próprio de atirar, e não só outros números.
**2. O Gun Game como vitrine delas:** a escada passa de 7 armas fixas (~100 s de partida) para 15, sorteadas a cada
partida (iguais para todo mundo), com escadas prontas, a faca sempre à mão, som, prévia da próxima arma e o líder à
vista.

## As armas

Ids permanentes (`weapon:<id>`), nomes provisórios (AO1). Os números são o ponto de partida: o robô de balanceamento
(`npm run balance -- --weapons`) manda, dentro das faixas de TTK da classe (GDD §4.3).

| Código | Id | Nome | Slot | O que é |
|---|---|---|---|---|
| 32 | `rifle.burst` | Hiccup | primária | Fuzil de rajada: 3 balas por aperto (30 cada, 900/min na rajada, 0,28 s entre rajadas), pente de 30 |
| 33 | `rifle.heavy` | Woodpecker | primária | Fuzil pesado e lento: 40 no corpo, 380/min, pente de 20, coice que se aprende |
| 34 | `rifle.ricochet` | Pinball | primária | Fuzil cuja bala quica 2 vezes na parede e bate 25% mais forte a cada quique; 32 no corpo, 480/min, pente de 24 |
| 35 | `smg.rapid` | Popcorn | primária | SMG que cospe bala: 15 no corpo, 1.100/min, pente de 40 que some num segundo |
| 36 | `smg.drum` | Sewing Machine | primária | SMG de tambor: 26 no corpo, 520/min, 50 balas, quase sem coice |
| 37 | `smg.beam` | Hair Dryer | primária | Jato contínuo de ar quente até 12 m; não recarrega, esquenta |
| 38 | `pistol.auto` | Chatterbox | secundária | Pistola automática: 15 no corpo, 900/min, pente de 20 |
| 39 | `pistol.pocket` | Party Popper | secundária | Escopetinha de confete de 2 tiros: mata de colado |
| 40 | `shotgun.double` | Toaster | primária | Cano duplo: 12 chumbos × 9, dois tiros quase juntos, recarga de 2 s |
| 41 | `shotgun.air` | Big Sneeze | primária | Canhão de ar: até 70 de dano num cone e um empurrão grande (era 45 no plano); atirar no chão joga você para cima |
| 42 | `sniper.charge` | Kettle | primária | Segura para ferver (0,7 s), solta para atirar: 40 a 110 no corpo conforme a carga, e atravessa os bobos |
| 43 | `lmg.minigun` | Blender | primária | Metralhadora giratória: demora 0,5 s para pegar, 1.000/min, 14 no corpo, não recarrega, esquenta |
| 44 | `rocket.mini` | Bottle Rocket | primária | Foguetinhos rápidos: 5 no pente, 150/min, 55 direto e explosão de 2 m |
| 45 | `rocket.sticky` | Gumdrop | primária | Chiclete-bomba: gruda na parede ou no bobo e explode 1,1 s depois |
| 46 | `knife.hammer` | Squeaky Hammer | corpo a corpo | Marreta de borracha: lenta, mata de frente e joga longe |
| 47 | `knife.boomerang` | Comeback | corpo a corpo | Bumerangue: vai, atravessa os bobos (60 por passada) e volta para a mão |

**Comportamentos novos na sim**, cada um um campo do `WeaponDef` com valor neutro (as armas de antes não mudam): rajada,
quique da bala, calor (o da Big Brrt vira campo), giro para pegar, carga, atravessar corpos, empurrão, grudar e voltar.
O estado novo por entidade entra num grupo condicional (como o `arcadeFields`), para não mudar os goldens de quem não usa.

## O Gun Game

- **As escadas:** *Sorteada* (o padrão: 15 armas novas a cada partida, pela semente, sem duas da mesma classe seguidas
  nem duas lentas seguidas), *Clássica* (fixa, 12), *Relâmpago* (7), *Maluca* (só as esquisitas) e *Arsenal completo*
  (todas). A faca é sempre o último degrau.
- **A faca sempre à mão:** a facada sobe você e rebaixa a vítima (hoje a regra existe e quase nunca acontece: 2 vezes em
  430 partidas).
- **O empurrãozinho:** quem está a mais de um quarto da escada atrás do líder sobe 2 por abate, e a mais da metade, 3
  (sem passar do penúltimo degrau; os números vieram das medições).
- **O final:** no último degrau, a faca é dourada, você corre mais, e todo mundo é avisado.
- **O que se vê e ouve:** o som de subir (mais agudo a cada nível) e o de cair, a escada em fichas no lugar da frase, a
  próxima arma girando no canto, a coroa no líder, a arma de cada um no Tab, o aviso no sofá e o resultado por arma.
- **Onde se mexe:** a linha Escada no briefing e na Personalizada; o modo na sala do Online.
- **Os consertos:** a troca de arma herda o tempo do tiro anterior e não toca som; o vencedor podia terminar rebaixado; o
  abate perdido no mesmo tick; o fogo amigo que sobe nível.

## Frentes

Cada uma num worktree, com revisão do Opus antes da junção.

1. **A base (A0):** os códigos acima do 31, a máscara de 32 bits, os pickups, as 16 definições, os ids, os textos, os
   laços pelo `ARSENAL`, a escolha de secundária e de corpo a corpo, o modelo e o som reserva pela arma-base.
   - **feita em 23/12** (ARCHITECTURE §26.1).
2. **Os modelos (M):** 16 receitas de caixas e os projéteis, a 1ª pessoa de cada uma.
   - **feita em 23/12** (ARCHITECTURE §26.3).
3. **Os sons (S):** os tiros sintetizados, a sensação (coice, vibração), os sons do Gun Game.
   - **feita em 23/12** (ARCHITECTURE §26.2).
4. **O Gun Game na sim (G):** as escadas, a facada, o empurrãozinho, o final, os consertos, os bots.
   - **feita em 23/12** (ARCHITECTURE §26.5).
5. **Os comportamentos (C):** depois da base; rajada, quique, calor, giro, carga, atravessar, empurrão, grudar, voltar.
   - **feita em 23/12** (ARCHITECTURE §26.6).
6. **O Gun Game na tela (T):** depois da base; as fichas, a prévia, a coroa, o Tab, o resultado, os menus, o Online.
   - **feita em 23/12** (ARCHITECTURE §26.8).
7. **A escolha de armas (E):** depois da base; o seletor em 2 passos (classe → arma), a Personalizada, o card do bot, o
   Laboratório.
   - **feita em 23/12** (ARCHITECTURE §26.7).
8. **As animações (V):** depois dos modelos; uma peça solta na mão (os canos do Blender, as torradas, a tampa da
   chaleira, a dentadura) e os projéteis em voo.
   - **feita em 23/12** (ARCHITECTURE §26.4).
9. **Os bots e os outros modos (B):** depois dos comportamentos; a IA de cada arma, o balanceamento, o loot do Royale, a
   Caixa Misteriosa, as armas no chão e as dos bots.
   - **feita em 23/12** (ARCHITECTURE §26.9).
10. **Fechamento:** portão, prints, `CHANGELOG`, `ARCHITECTURE` §26, `PERF`, NRO.
    - **feito em 24/12** (ARCHITECTURE §26.10; PERF §1w; prints na rodada 38).

## Critério de pronto

1. As 16 armas na mão, em 1ª e 3ª pessoa, com som próprio, usadas pelos bots, nos modos em que cabem.
2. O Gun Game do começo ao fim no Edge headless (mudo), no sofá e com um convidado no Online.
3. O menu ≤ 350 KB (hoje 347,0), a primeira partida ≤ 1.000 KB (hoje 963,5), 7 programas de shader, `portcheck` verde.
4. Todas as armas de fogo dentro das faixas do robô; o Gun Game sorteado entre 3 e 6 min com 8 bobos Normal.

## Perguntas ao Erick

| # | Decisão menor | Padrão |
|---|---|---|
| AO1 | **Os nomes** das 16 armas novas (tabela acima). | Assim |
| AO2 | **A escada padrão é a sorteada** (15 armas, muda a cada partida); a antiga de 7 sai. | Assim |
| AO3 | **A facada sobe você e rebaixa a vítima**, com a faca sempre à mão no Gun Game. | Assim |
| AO4 | **O empurrãozinho:** quem ficou muito para trás (mais de 1/4 da escada) sobe 2 por abate, ou 3 se passou da metade. | Assim |
| AO5 | **As armas novas nos outros modos:** no loot do Royale, na Caixa Misteriosa e na mão dos bots. | Assim |
| AO6 | **O salto do Big Sneeze:** atirar no chão sobe você até 2,25 m acima do último chão (alcança muros e caixotes, não os contêineres nem os telhados), em qualquer mapa e gravidade. | Assim |
| AO7 | **O BoboStrike sem as armas novas** na loja, e a Big Sneeze fora da escada Sorteada (demora demais para render abate). | Assim |
