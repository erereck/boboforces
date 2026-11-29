import type { ExtraStringKey } from './strings-extra.pt-BR.ts';
import type { OnlineStringKey } from './strings-online.pt-BR.ts';
import type { SwitchStringKey } from './strings-switch.pt-BR.ts';

/**
 * TABELA DE TEXTOS (decisão #14, regra 13). Todo texto de interface sai daqui, desde o primeiro dia.
 * Chaves estáveis em inglês com ponto (`area.item`); valores em pt-BR. Parâmetros entre chaves: `{name}`.
 * Nomes bobos de modos/armas/bots ficam em inglês (decisão #15); o resto da interface é pt-BR.
 * M9 (fase 0): esta é a tabela do MENU (o que aparece antes de qualquer outro pedaço chegar: título, Modos, Partida
 * Rápida, sofá, Novidades, loading). O resto mora nas tabelas que chegam depois (`strings-extra.pt-BR.ts`, com a cena
 * e os editores; `strings-online.pt-BR.ts`; `strings-switch.pt-BR.ts`, só no Switch): o menu da web tem teto de 350 KB.
 */
export const STRINGS_PT_BR = {
  /**
   * O nome em texto (o lobby do Switch e a folha das fontes). M12 (fase 3): o título da web desenha o logo em blocos
   * (`screens/logo.ts`). Grafia do logo: caixa alta.
   */
  'title.logo': 'BOBOFORCES',
  'title.credit': 'EriLab™ / Erick Luiz',
  'title.version': 'v{version} · {codename}',
  /** M1 (integração): item do título na web para andar no Construto sem bots (decisão 7 da integração). */
  'title.vitrine': 'Cena-vitrine',

  'menu.play': 'Jogar',
  'menu.settings': 'Ajustes',
  'menu.quit': 'Sair',
  'menu.modes': 'Modos',
  // Refino R3b (#79): no título, na grade de 2 colunas.
  'menu.couchShort': 'Sofá',
  // M5 (fase 4c): o botão do título que abre o Online (o resto dos textos chega com o pedaço dele).
  'menu.online': 'Online',
  'couch.title': 'Sofá',
  'couch.pitch': 'Até 4 jogadores na mesma tela, cada um com o seu controle (o teclado conta como um).',
  'couch.player': 'P{n}',
  'couch.join': 'Aperte A para entrar',
  'couch.joinKeys': 'ou Enter no teclado',
  'couch.p1': 'Escolhe a partida',
  'couch.side.with': 'Com o P1',
  'couch.side.against': 'Contra o P1',
  'couch.hint.side': 'Esquerda e direita: lado',
  'couch.hint.leave': 'Voltar: sai',
  'couch.tune': 'Mira {sens}× · {y}',
  'couch.tune.normal': 'Y normal',
  'couch.tune.inverted': 'Y invertido',
  'couch.hint.tune': 'Ombros: mira · Cima: Y',
  'couch.disconnected': 'Controle desconectado',
  'couch.device.keyboard': 'Teclado e mouse',
  'couch.device.keyboardOnly': 'Teclado',
  'couch.device.pad': 'Controle {n}',
  'couch.device.touch': 'Toque',
  'couch.match': 'Partida',
  'couch.start': 'Começar',
  // M13 (Q2): o Joy-Con sozinho apertou A no sofá (ou na partida): avisa em vez de sentar (decisão #32).
  'couch.joyConSingle': 'Joy-Con sozinho não entra: junte o par',
  // M4 (fase 1): o lobby da LOCAL EDITION (a casa do Switch).
  'lobby.pitch': 'Aperte A para entrar: até 4 no sofá, cada um com o seu controle.',
  'lobby.quitArmed': 'Aperte Sair de novo para fechar o jogo.',
  'menu.news': 'Novidades',
  // M2 (fase 4g): Novidades (codinome e até 5 itens de 1 linha, arte-ux.md §6.12).
  'news.version': 'Versão {version} · {codename}',
  'news.migrated': '{n} itens do save foram atualizados para o formato novo.',
  'news.ok': 'OK',
  // M13 (Q4): o que veio do M3 ao M12 (estava parada no M2).
  'news.item.1': 'Sofá com até 4 e online com os amigos.',
  'news.item.2': 'Zombies, Royale, BoboStrike e os de festa.',
  'news.item.3': 'Bobo Sandbox, com as Ferramentas do Dono.',
  'news.item.4': 'Mapas e armas novos; bots que miram como gente.',
  'news.item.5': 'Câmera, mira, som e HUD com mais peso.',
  'title.surprise': 'Surpreenda-me',
  // Resumo de um preset (título, sorteio, Partida Rápida).
  'summary.separator': ' · ',
  /** M8 (fase 5): no resumo (e no lobby online, pergunta Z4), o Diretor de Partida ligado. */
  'summary.director': 'Diretor ligado',
  /** M11 (fase 4): no resumo (e no lobby online), as armas no mapa. */
  'summary.mapWeapons': 'Armas no mapa',
  'summary.teams': '{a} contra {b}',
  'summary.teamsShort': '{a}×{b}',
  'summary.ffa': '{n} bobos',
  'summary.timeOrScore': '{min} min ou {n} abates',
  'summary.time': '{min} min',
  'summary.score': 'até {n} abates',
  // M2 (fase 4d): Partida Rápida, Modos e presets de fábrica.
  'quick.title': 'Partida Rápida',
  'quick.mode': 'Modo',
  'quick.map': 'Mapa',
  'quick.level': 'Nível',
  'quick.size': 'Bots',
  'quick.minutes': 'Duração',
  'quick.bots': '{n} bots',
  'quick.noTime': 'Sem limite',
  'quick.start': 'Começar',
  'quick.shortcuts': 'Atalhos',
  'quick.recent': 'Últimas',
  'quick.favorites': 'Favoritos',
  'quick.factory': 'Prontos',
  'modes.title': 'Modos',
  'mode.name.warfare.tdm': 'Times',
  'mode.name.warfare.ffa': 'Todos contra todos',
  'mode.desc.warfare.tdm': 'Dois times; vence quem abater mais.',
  'mode.desc.warfare.ffa': 'Cada um por si, sem aliados.',
  // Refino R3b (#79): os dois cards novos dos Modos.
  'mode.desc.surprise': 'Modo, mapa e regras sorteados.',
  'mode.desc.custom': 'Todas as regras; salve como preset.',
  // M5 (fase 6a): o nome no card ("Partida personalizada" estourava o botão do card em 1280×720).
  'mode.name.custom': 'Personalizada',
  'preset.name.vibe': 'Vibe',
  'preset.name.tryhard': 'Tryhard',
  'preset.name.immortals': 'Imortais',
  // M3 (fase 6c): os presets de fábrica do Bobo Zombies.
  'preset.name.couchZombies': 'Sofá Zombies',
  'preset.name.zombiesBlitz': 'Zombies Relâmpago',
  // M2 (fase 4e): Partida personalizada.
  // M12 (fase 3, pergunta AM3): um nome por tela: "Personalizada" no card, no botão da Partida Rápida, no título da
  // tela e no resultado (eram "Mais regras", "Partida personalizada" e "Mudar regras").
  'menu.custom': 'Personalizada',
  'menu.back': 'Voltar',
  // M2 (fase 5a): a Oficina (biblioteca dos bots).
  'menu.lab': 'Laboratório',
  // M12 (fase 3, AM3): o botão do título e do lobby abre a Oficina (a biblioteca dos bots; o Laboratório é o editor).
  'menu.workshop': 'Oficina',
  // M12 (fase 3): a tela pedida está chegando (o pedaço dos editores ou do Online), na linha do resumo do JOGAR.
  'menu.opening': 'Abrindo…',
  'title.noConnection': 'Sem conexão: tente de novo.',
  /**
   * M2 (fase 6c): o Meu Bobo (GDD §4.7.2). Os nomes de rosto e cabelo são os do FutBobo (`player-appearance.ts`),
   * na ordem dos índices do `FigureLook`.
   */
  'menu.bobo': 'Meu Bobo',
  // M6 (fase 0): o card que abre a página dos modos novos (o Bobo Training foi para lá).
  'mode.name.more': 'Mais modos',
  'mode.desc.more': 'Training, Domination e os de festa.',

  /** Tela de loading (etapas cronometradas no bench: `loading_ms`). */
  'loading.title': 'Carregando',
  'loading.step.assets': 'Arquivos',
  'loading.step.textures': 'Texturas',
  'loading.step.mesh': 'Malha',
  'loading.step.light': 'Luz',
  'loading.step.nav': 'Navegação',
  'loading.step.skins': 'Skins',
  'loading.step.shaders': 'Shaders',
  'loading.waiting': 'Na fila',
  'loading.percent': '{value}%',
  'loading.ms': '{value} ms',

  /**
   * Os itens de teste do título (tecnico.md §24.2 itens 17–19), com os rótulos curtos da decisão #54: o Switch e a
   * prévia do título dele na web. As telas de teste em si estão na `strings-switch.pt-BR.ts` (M9, fase 0).
   */
  'title.tests': 'Testes',
  'test.item.bench': 'Bench',
  'test.item.benchDock': 'Bench 4P',
  'test.item.benchSolo': 'Bench 1P',
  'test.item.benchZombies': 'Bench zumbis',
  'test.item.benchStress': 'Bench 48 bots',
  'test.item.benchGpu': 'Bench GPU',
  'test.item.benchZombies20': 'Bench 20 min',
  'test.item.controllers': 'Controles',
  'test.item.keyboard': 'Teclado',
  'test.item.audio': 'Áudio',

  'level.vibe': 'Pela vibe',
  'level.chill': 'De boa',
  'level.normal': 'Normal',
  'level.sweaty': 'Suado',
  'level.tryhard': 'Tryhard',
  'mode.short.warfare.tdm': 'Times',
  'mode.short.warfare.ffa': 'Todos contra todos',
  'mode.short.warfare.domination': 'Domination',
  // M10: o nome de cada modo (a partida recebida por link, o placar do Tab) e o curto (o resumo do JOGAR, o atalho, o
  // nome do preset salvo) de TODOS os modos da lista travada (`CONTENT_IDS`) moram aqui, na tabela do menu: as chaves
  // são montadas com o id (`mode.${recipe.mode}`), o size-check não as vê, e o título as mostra antes da tabela extra.
  // M13 (Q3a): um nome só por modo (o card, a Personalizada e o resumo dizem BoboStrike).
  'mode.short.strike': 'BoboStrike',
  'mode.short.royale.mini': 'Royale',
  'mode.short.paintball': 'Paintball',
  'mode.short.juggernaut': 'Juggernaut',
  'mode.short.chaos': 'Chaos',
  'mode.short.training': 'Training',
  'mode.warfare.tdm': 'Bobo Warfare: Times',
  'mode.warfare.ffa': 'Bobo Warfare: Todos contra todos',
  'mode.warfare.domination': 'Bobo Warfare: Domination',
  'mode.strike': 'BoboStrike',
  'mode.royale.mini': 'Bobo Royale',
  'mode.paintball': 'Bobo Paintball',
  'mode.sandbox': 'Bobo Sandbox',
  'mode.juggernaut': 'Bobo Juggernaut',
  'mode.chaos': 'Bobo Chaos',
  'mode.training': 'Bobo Training',
  // M11 (fase 5): o Bobo Royale Grande (só PC).
  'mode.short.royale.grande': 'Royale Grande',
  'mode.royale.grande': 'Bobo Royale Grande',
  // M11 (fase 5, revisão): o aviso do título quando o aparelho recusa a partida (o Grande fora do PC).
  'title.pcOnly': 'Este modo só roda no PC.',
  'map.construto': 'Construto',
  'map.ringue': 'Ringue',
  // M3 (fase 3d): o mapa pequeno do Bobo Zombies (nome provisório).
  'map.posto': 'Posto Avançado',
  // M3 (fase 5a): o mapa do Bobo Zombies (nome provisório, pergunta I1).
  'map.base': 'Base Abandonada',
  'map.airbase': 'Base Bobo',
  'map.island': 'Ilha Tropical',
  // M10 (fase 2): o Canteiro de Obras (nome provisório, pergunta AK2).
  'map.construction': 'Canteiro',
  // M10 (fase 1): o Porto de Contêineres (nome provisório, pergunta AK2).
  'map.port': 'Porto',
  // M10 (fase 4): o mapa do Bobo Chaos (nome provisório, pergunta AK2).
  'map.moonbase': 'Estação Lunar',
  // M10 (fase 3): o Galpão de Paintball (nome provisório, pergunta AK2).
  'map.paint-hall': 'Galpão',
  // M10 (fase 5): o 2º mapa do Bobo Zombies (nome provisório, pergunta AK2).
  'map.farm': 'Fazenda',
  // M11 (fase 5): o mapa do Bobo Royale Grande (nome provisório).
  'map.archipelago': 'Arquipélago',
  'mode.short.zombies': 'Zombies',
  'mode.name.zombies': 'Bobo Zombies',
  'mode.desc.zombies': 'Ondas de zumbis. Caiu? O colega levanta.',
  'summary.zombieWaves': '{n} ondas',
  'summary.zombieEndless': 'Sem fim',

  'device.rotatePhone': 'Gire o celular',
  'device.rotateHint': 'O BoboForces se joga com o celular deitado.',
  // M9 (fase 0, revisão): citadas pelo JS do menu (o size-check confere), então moram aqui.
  'lab.keyboardTitle': 'Nome do bot',
  'custom.saved': 'Salvo como {name}',
  // M13 (Q3a): as partidas salvas aparecem na Oficina (antes, o aviso pedia apagar sem ter onde).
  'custom.full': 'A lista de partidas está cheia: apague uma na Oficina.',
  'workshop.full': 'A Oficina está cheia ({n} bots).',
  'lab.seconds': '{n} s',
  'lab.test': 'Testar',
  'labIntro.title': 'Conheça a Oficina',
  'labIntro.pitch': 'Monte bots nos 4 eixos: habilidade, inteligência, personalidade e regras.',
  'labIntro.later': 'Agora não',
  'lab.tested': 'Testado: o bot acertou {accuracy} · você {kills}/{deaths} · TTK médio {ttk}',
  'lab.saved': '{name} foi salvo na Oficina.',
  'lab.discardAsk': 'Mudanças sem salvar: aperte Voltar de novo para descartar.',
  'lab.typing': 'Digite o nome e aperte Enter (Esc desfaz).',
  'bot.card.skill': 'Habilidade: {level}',
  'bot.card.customSkill': 'ajustada',
  'bot.card.mind': 'Inteligência N{n} · {persona}',
  'bot.card.aim': 'Reação {reaction} ms · erro {error}° · cabeça {head}%',
  'bot.card.rulesLabel': 'Regras:',
  'bot.card.noRules': 'Sem regra especial',
  'rule.vision': 'visão {n}°',
  'rule.visionRange': 'alcance ×{n}',
  'rule.hearing': 'audição ×{n}',
  'rule.separator': ' · ',
  'rule.hp': '{n} de vida',
  'rule.damage': 'dano ×{n}',
  'rule.speed': 'velocidade ×{n}',
  'rule.only': 'só {list}',
  'rule.listSeparator': ', ',
  'rule.infiniteClip': 'pente infinito',
  'rule.infiniteReserve': 'munição infinita',
  'rule.headshotImmune': 'imune a tiro na cabeça',
  'rule.explodeOnDeath': 'explode ao morrer',
  'result.openLab': 'Abrir Oficina',
  'mode.zombies': 'Bobo Zombies',
  // M9 (fase 3, revisão): também citadas pelo JS do menu (o Cenário, o teclado do nome do time, o sofá).
  'custom.scenario': 'Cenário',
  'custom.savedScenario': 'Cenário salvo: {name}',
  'custom.typing': 'Digite o nome do time e aperte Enter (Esc desfaz).',
  'mode.short.sandbox': 'Sandbox',
  'feed.teamName.0': 'Laranja',
  'feed.teamName.1': 'Azul',
  'feed.teamName.2': 'Verde',
  'feed.teamName.3': 'Roxo',
  // M10 (fase 8): as 4 cores de time a mais do Sandbox (pergunta AK6).
  'feed.teamName.4': 'Vermelho',
  'feed.teamName.5': 'Amarelo',
  'feed.teamName.6': 'Rosa',
  'feed.teamName.7': 'Ciano',
  // M13 (D): a casa (o título) e o lobby. A vitrine ("Últimas partidas · 1/5"), o card MODOS, o "?" do sorteio, a frase
  // de cada destino (com o foco nele, a vitrine mostra o destino) e as categorias dos cards (o hub usa as mesmas).
  'title.recent': 'Últimas partidas · {i}/{n}',
  'title.debut': 'Primeira partida',
  'title.modesCount': '{n} modos',
  'title.modesRows': 'em {n} fileiras',
  'title.surpriseMark': '?',
  'title.pitch.couch': 'Até 4 na mesma tela, cada um com o seu controle.',
  'title.pitch.online': 'Jogue com amigos pelo código da sala.',
  'title.pitch.workshop': 'Monte bots e esquadrões para jogar contra.',
  'title.pitch.bobo': 'A cara, a roupa e as cores do seu bobo.',
  'category.classics': 'Clássicos',
  'category.party': 'Festa',
  'category.survival': 'Sobrevivência',
  'category.create': 'Criar e treinar',
  'couch.count': '{i}/{n}',
  'couch.customize': 'Personalizar',
  'couch.solo': '1 jogador',
  'loading.map': 'O mapa',
  // M13 (D): o tamanho na ficha do loading (o do `game` desenha antes de a tabela extra chegar).
  'map.size': '{w} × {d} m',
  'map.sizeNight': '{w} × {d} m, à noite',
} as const satisfies Readonly<Record<string, string>>;

/**
 * As chaves das quatro tabelas: a do menu (esta), a que chega com a cena e os editores (`strings-extra.pt-BR.ts`), a
 * do Online (`strings-online.pt-BR.ts`, M5) e a do Switch (`strings-switch.pt-BR.ts`, M9).
 */
export type StringKey = keyof typeof STRINGS_PT_BR | ExtraStringKey | OnlineStringKey | SwitchStringKey;
