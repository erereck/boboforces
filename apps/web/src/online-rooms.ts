import type { MatchRecipe } from '@boboforces/format';
import {
  ROOM_BUSY_RETRY_MS,
  ROOM_BUSY_WAIT_MS,
  type OnlineMatchStart,
  type OnlineRoom,
  type OnlineRoomChoice,
  type OnlineRoomEnd,
  type OnlineRoomHealth,
  type OnlineRooms,
  type OnlineRoomStatus,
  type OnlineRoomView,
} from '@boboforces/game';
import type { LobbyChoice, LobbyClient, LobbyRejoin, LobbyStart, LobbyState, NetEndpoint } from '@boboforces/net';
import type { NetModule } from './online.ts';
import { createOnlineSession } from './online-session.ts';

/**
 * A sala do Online na web (M5 fase 4c): o contrato `OnlineRooms` do `game` feito com o `net`. Cada sala é um
 * transporte (o Trystero pelos relays Nostr; nos testes, o loopback ou a sinalização local), repartido em lobby e
 * partida; o lobby decide quem entra e quando começa, e cada começo vira uma `OnlineSession` para a cena.
 */

/** O transporte de uma sala: o `NetRoom` do `net` (ou o de mentira dos testes). */
export interface RoomTransport {
  readonly endpoint: NetEndpoint;
  onPeerJoin: ((id: number) => void) | null;
  onPeerLeave: ((id: number) => void) | null;
  update(): void;
  leave(): Promise<void> | void;
}

export interface WebRoomsDeps {
  readonly net: NetModule;
  /** Abre o transporte da sala deste código. */
  connect(code: string): RoomTransport;
  /** Relógio em ms (o prazo de achar o host). */
  readonly now: () => number;
  /** Em [0, 1) (o código da sala novo). */
  readonly random: () => number;
  /** M5 (fase 5b): 16 dígitos hexadecimais do sorteio forte (o id do aparelho). */
  readonly randomHex16: () => string;
  /** O link da sala (`https://…/#sala=XXXXX`). */
  linkFor(code: string): string;
  /** Copia para a área de transferência; `false` se recusou. */
  copy(text: string): Promise<boolean>;
  /**
   * M13 (Q2): a folha de compartilhar do sistema (`navigator.share`, no celular); ausente = sem ela (a sala mostra o
   * Copiar link).
   */
  share?(text: string, url: string): Promise<'shared' | 'cancelled' | 'failed'>;
  /** M13 (Q2): os relays abertos agora (a linha da conexão na sala); ausente = sem a linha. */
  health?(): OnlineRoomHealth;
  log(line: string): void;
  /** Prazo para o host responder (padrão `JOIN_TIMEOUT_MS`). */
  readonly joinTimeoutMs?: number;
}

/**
 * M13 (Q2): conta as conexões de sala abertas. A 1ª acorda os relays (`wake`); quando a última termina de sair, eles
 * dormem (`sleep`): o core do Trystero guarda os relays para sempre, e cada um caído seguia discando depois de o
 * jogador sair da sala. Troca o `leave` da própria conexão (os ganchos que a sala põe nela continuam valendo). O sono
 * espera `RELAY_SLEEP_GRACE_MS`: a volta depois da queda e a nova tentativa na sala jogando saem e entram em seguida.
 */
export const RELAY_SLEEP_GRACE_MS = 2000;

export function trackTransports(
  connect: (code: string) => RoomTransport,
  wake: () => void,
  sleep: () => void,
): (code: string) => RoomTransport {
  let open = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let asleep = true;
  return (code) => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (asleep) {
      asleep = false;
      wake();
    }
    open++;
    const transport = connect(code);
    const leave = transport.leave.bind(transport);
    let left: Promise<void> | null = null;
    transport.leave = (): Promise<void> => {
      left ??= Promise.resolve(leave()).finally(() => {
        open--;
        if (open > 0 || timer !== null) return;
        timer = setTimeout(() => {
          timer = null;
          if (open > 0) return;
          asleep = true;
          sleep();
        }, RELAY_SLEEP_GRACE_MS);
      });
      return left;
    };
    return transport;
  };
}

/** Sem resposta do host neste prazo: "ninguém respondeu nesse código". Os relays às vezes levam uns segundos. */
export const JOIN_TIMEOUT_MS = 20_000;
/** M5 (fase 5b): quem perdeu o host sem o "fechei a sala" tenta voltar por este tempo. */
export const RECONNECT_TIMEOUT_MS = 20_000;
/** M5 (fase 5b): voltando, o host ainda com o lugar antigo ("trancada"/"cheia"): a próxima tentativa sai depois disto. */
export const RECONNECT_RETRY_MS = 1500;
/** M5 (fase 5b): o host fecha a sala e espera isto antes de soltar a conexão (o aviso tem que sair). */
export const CLOSE_GRACE_MS = 300;
/** O ritmo da partida online (o welcome leva; tecnico.md §13.3). Os snapshots: o host escolhe (20 Hz no celular). */
export const ONLINE_HZ = 60;

const NONE: readonly number[] = [];
const NONE_REJOINED: readonly LobbyRejoin[] = [];

const toLobby = (c: OnlineRoomChoice): LobbyChoice => ({
  name: c.name,
  team: c.team,
  bobo: null,
  ready: c.ready,
  ...(c.mobile === true ? { mobile: true } : {}),
});

function toView(s: LobbyState): OnlineRoomView {
  return {
    code: s.code,
    locked: s.locked,
    summary: s.summary,
    teams: s.teams,
    ...(s.teamCount !== undefined ? { teamCount: s.teamCount } : {}),
    ...(s.teamColors !== undefined ? { teamColors: s.teamColors } : {}),
    playing: s.playing,
    members: s.members.map((m) => ({
      slot: m.slot,
      name: m.name,
      team: m.team,
      ready: m.ready,
      ...(m.mobile === true ? { mobile: true } : {}),
    })),
  };
}

export function createWebRooms(deps: WebRoomsDeps): OnlineRooms {
  const { net } = deps;
  /** M13 (Q2): o que as duas pontas da sala têm igual: compartilhar o link e a linha da conexão. */
  const extras = (code: string): Pick<OnlineRoom, 'canShare' | 'shareLink' | 'health'> => ({
    ...(deps.share
      ? {
          canShare: true,
          shareLink: () => deps.share!(code, deps.linkFor(code)),
        }
      : {}),
    ...(deps.health ? { health: deps.health } : {}),
  });

  /** O que sobra do lado "partida" sem partida ligada (o fim da anterior) vai fora: não chega à próxima. */
  const drain = (ep: NetEndpoint): void => ep.poll(() => undefined);

  function hostRoom(choice: OnlineRoomChoice, snapshotHz: number): OnlineRoom {
    const code = net.newRoomCode(deps.random);
    const transport = deps.connect(code);
    const [lobbyEp, matchEp] = net.createEndpointMux(transport.endpoint, net.isLobbyMessage);
    const lobby = net.createLobbyHost({
      endpoint: lobbyEp,
      code,
      host: toLobby(choice),
      hz: ONLINE_HZ,
      snapshotHz,
    });
    let status: OnlineRoomStatus = 'lobby';
    let view = toView(lobby.state);
    let match: OnlineMatchStart | null = null;
    let attached = false;
    let closed = false;
    /** Os lugares que saíram durante a partida (um bot assume cada um). */
    const left: number[] = [];
    /** Os lugares na partida em andamento (quem some do lobby enquanto ela roda vai para `left`). */
    const inMatch = new Set<number>();
    /** M5 (fase 5b): quem caiu na partida e voltou (a sessão devolve o controlador). */
    const rejoined: LobbyRejoin[] = [];
    /** M5 (fase 5c): o último aviso de versão para a tela do host. */
    let versionNotice: 'friend' | 'host' | null = null;
    lobby.onVersionReject = (verdict) => {
      deps.log(`[online] sala ${code}: recusado pela versão (${verdict})`);
      versionNotice = verdict === 'update-self' ? 'host' : 'friend';
    };
    lobby.onRejoin = (r) => {
      if (status !== 'playing') return;
      deps.log(`[online] sala ${code}: o lugar ${r.oldSlot} voltou (agora ${r.slot})`);
      // Caiu e voltou na mesma leitura do lobby (a aba do host estava parada): a diferença do estado não viu a saída,
      // então ela entra aqui, antes da volta (a sessão lê as saídas antes das voltas).
      if (inMatch.delete(r.oldSlot)) left.push(r.oldSlot);
      inMatch.add(r.slot);
      rejoined.push(r);
    };
    lobby.onChange = () => {
      view = toView(lobby.state);
      // Pela diferença do estado, e não pelo aviso do transporte: o "saí" do amigo (ou o Tirar) pode chegar antes dele,
      // e aí o peer já não tem lugar para achar.
      if (status !== 'playing') return;
      for (const slot of inMatch) {
        if (!view.members.some((m) => m.slot === slot)) {
          inMatch.delete(slot);
          left.push(slot);
        }
      }
    };
    transport.onPeerLeave = (peer) => lobby.removePeer(peer);
    return {
      role: 'host',
      code,
      get status() {
        return status;
      },
      end: null,
      get view() {
        return view;
      },
      mySlot: 0,
      get match() {
        return match;
      },
      update(): void {
        if (closed) return;
        transport.update();
        lobby.update();
        if (!attached && status !== 'playing') drain(matchEp);
      },
      setChoice: (c) => lobby.setHostChoice(toLobby(c)),
      setSummary: (text, teams, teamCount, teamColors) => lobby.setSummary(text, teams, teamCount, teamColors),
      setLocked: (on) => lobby.setLocked(on),
      kick: (slot) => lobby.kick(slot),
      start(
        recipe: MatchRecipe,
        seed: number,
        controllers: readonly number[],
        zombies: number,
        ownerReserve?: number,
      ): OnlineMatchStart {
        // Os jogadores na ordem do estado que a tela mostrou (é nessa ordem que vieram os controladores).
        const start: LobbyStart = {
          recipe,
          seed,
          members: view.members.map((m, i) => ({ ...toLobby(m), slot: m.slot, controller: controllers[i] ?? i })),
          zombies,
          // M9 (fase 5): a reserva do dono (o Sandbox): o amigo cria a sim com a mesma.
          ...(ownerReserve !== undefined ? { owner: { reserve: ownerReserve } } : {}),
        };
        lobby.start(start);
        status = 'playing';
        left.length = 0;
        inMatch.clear();
        // Quem saiu entre a tela e o começo já entra como bot.
        for (const m of view.members) {
          if (m.slot === 0) continue;
          if (lobby.peerOfSlot(m.slot) < 0) left.push(m.slot);
          else inMatch.add(m.slot);
        }
        // O que sobrou da partida anterior no lado "partida" vai fora: uma entrada velha (seq alta) faria o host
        // recusar as novas do amigo.
        drain(matchEp);
        const session = createOnlineSession({
          net,
          role: 'host',
          endpoint: matchEp,
          start,
          mySlot: 0,
          peerOfSlot: (slot) => lobby.peerOfSlot(slot),
          hostPeer: -1,
          welcome: null,
          snapshotHz,
          isClosed: () => closed,
          // Quase sempre vazias: a mesma lista vazia, sem alocar a cada quadro.
          takeLeftSlots: () => (left.length === 0 ? NONE : left.splice(0)),
          takeRejoined: () => (rejoined.length === 0 ? NONE_REJOINED : rejoined.splice(0)),
          onAttached: (on) => {
            attached = on;
          },
        });
        rejoined.length = 0;
        match = { recipe, seed, session };
        deps.log(`[online] sala ${code}: começou (${start.members.length} jogador(es))`);
        return match;
      },
      reopen(): void {
        if (status !== 'playing') return;
        lobby.reopen();
        status = 'lobby';
      },
      copyLink: () => deps.copy(deps.linkFor(code)),
      ...extras(code),
      takeVersionNotice() {
        const n = versionNotice;
        versionNotice = null;
        return n;
      },
      leave(): void {
        if (closed) return;
        closed = true;
        status = 'ended';
        // De propósito: os amigos não tentam voltar (5b). O aviso sai antes de a conexão fechar.
        lobby.close();
        setTimeout(() => void transport.leave(), CLOSE_GRACE_MS);
      },
    };
  }

  function clientRoom(code: string, choice: OnlineRoomChoice, deviceId: string): OnlineRoom {
    const timeout = deps.joinTimeoutMs ?? JOIN_TIMEOUT_MS;
    let current = choice;
    let status: OnlineRoomStatus = 'connecting';
    let end: OnlineRoomEnd | null = null;
    let view: OnlineRoomView | null = null;
    let lastState: LobbyState | null = null;
    let match: OnlineMatchStart | null = null;
    let lastStart: LobbyStart | null = null;
    let attached = false;
    let closed = false;
    /** Desde quando procura o host (a 1ª vez ou voltando depois de cair). */
    let since = deps.now();
    /** Voltando: a próxima tentativa (depois de ouvir "trancada" ou "cheia" do host que ainda não viu a queda). */
    let retryAt = -1;
    /** M13 (Q2): desde quando a sala responde "jogando" (-1 = não está esperando a partida acabar). */
    let busySince = -1;
    // A conexão de agora (cada volta abre outra, com o mesmo código e o mesmo aparelho).
    let transport!: RoomTransport;
    let matchEp!: NetEndpoint;
    let lc!: LobbyClient;
    const finish = (why: OnlineRoomEnd): void => {
      if (status === 'ended') return;
      status = 'ended';
      end = why;
      closed = true;
      void transport.leave();
    };
    /** M5 (fase 5b): o host sumiu sem fechar a sala: a conexão caiu (a minha ou a dele). Tenta voltar por 20 s. */
    const reconnect = (again = false): void => {
      if (!again) {
        deps.log(`[online] sala ${code}: a conexão com o host caiu, voltando`);
        since = deps.now();
      }
      status = 'reconnecting';
      retryAt = -1;
      const old = transport;
      // O Trystero só entra de novo na mesma sala depois de sair da anterior.
      void Promise.resolve(old.leave()).then(() => {
        if (!closed && status === 'reconnecting') open();
      });
    };
    /**
     * M13 (Q2): a sala estava jogando: pede para entrar de novo. Revisão: pela MESMA conexão (só o oi outra vez): sair e
     * entrar abria um par WebRTC novo com cada um da sala e publicava eventos nos relays a cada 3 s (relay que bane o IP
     * com ~7 eventos). Sem resposta no prazo, ninguém está lá (`not-found`).
     */
    const retryBusy = (): void => {
      retryAt = -1;
      since = deps.now();
      lc.retry();
    };
    const onChange = (mine: LobbyClient): void => {
      if (mine !== lc) return;
      if (lc.state !== null && lc.state !== lastState) {
        lastState = lc.state;
        view = toView(lc.state);
      }
      const st = lc.status;
      if (st === 'in') {
        status = 'lobby';
        busySince = -1;
      } else if (st === 'started' && lc.start !== null && lc.welcome !== null) {
        status = 'playing';
        if (lc.start !== lastStart) {
          const start = lc.start;
          const welcome = lc.welcome;
          lastStart = start;
          // O que sobrou da partida anterior (um evento velho de tick alto travaria a fila dos novos) vai fora.
          drain(matchEp);
          let session: OnlineMatchStart['session'];
          try {
            session = createOnlineSession({
              net,
              role: 'client',
              endpoint: matchEp,
              start,
              mySlot: welcome.slot,
              peerOfSlot: () => -1,
              hostPeer: lc.host,
              welcome,
              snapshotHz: welcome.snapshotHz,
              // A partida acaba para este aparelho quando a sala volta ao lobby, acaba, começa outra ou a conexão cai.
              isClosed: () => closed || mine !== lc || mine.status !== 'started' || mine.start !== start,
              takeLeftSlots: () => [],
              onAttached: (on) => {
                attached = on;
              },
            });
          } catch (error) {
            // O começo não tem o meu lugar (ou veio torto): a sala acaba para mim, o jogo segue.
            deps.log(`[online] começo inválido: ${error instanceof Error ? error.message : String(error)}`);
            finish('mismatch');
            return;
          }
          match = { recipe: start.recipe, seed: start.seed, session };
        }
      } else if (st === 'rejected') {
        // Voltando, "trancada" e "cheia" são o lugar antigo ainda ocupado do lado do host: tenta de novo daqui a pouco.
        const why = lc.rejection;
        if (status === 'reconnecting' && (why === 'locked' || why === 'full' || why === 'playing')) {
          retryAt = deps.now() + RECONNECT_RETRY_MS;
          return;
        }
        // M13 (Q2): a sala está jogando: espera a partida acabar, pedindo de novo a cada 3 s (até 3 min).
        if (why === 'playing' && (status === 'connecting' || status === 'busy')) {
          if (busySince < 0) {
            busySince = deps.now();
            deps.log(`[online] sala ${code}: jogando, esperando a partida acabar`);
          }
          status = 'busy';
          retryAt = deps.now() + ROOM_BUSY_RETRY_MS;
          return;
        }
        finish(why === null || why === 'ok' ? 'mismatch' : why === 'playing' ? 'busy' : why);
      } else if (st === 'kicked') finish('kicked');
      else if (st === 'closed' && !closed) {
        if (lc.hostClosed || lc.welcome === null) finish('host-left');
        else reconnect();
      }
    };
    const open = (): void => {
      transport = deps.connect(code);
      const [lobbyEp, m] = net.createEndpointMux(transport.endpoint, net.isLobbyMessage);
      matchEp = m;
      const mine = net.createLobbyClient({ endpoint: lobbyEp, choice: toLobby(current), deviceId });
      lc = mine;
      transport.onPeerJoin = (peer) => mine.addPeer(peer);
      transport.onPeerLeave = (peer) => mine.removePeer(peer);
      mine.onChange = () => onChange(mine);
    };
    open();
    return {
      role: 'client',
      code,
      get status() {
        return status;
      },
      get end() {
        return end;
      },
      get view() {
        return view;
      },
      get mySlot() {
        return lc.welcome?.slot ?? -1;
      },
      get match() {
        return match;
      },
      update(): void {
        if (closed) return;
        transport.update();
        lc.update();
        const waited = deps.now() - since;
        if (status === 'connecting' && waited > timeout) finish('not-found');
        if (status === 'reconnecting' && waited > RECONNECT_TIMEOUT_MS) finish('host-left');
        else if (status === 'reconnecting' && retryAt >= 0 && deps.now() >= retryAt) reconnect(true);
        // M13 (Q2): esperando a partida da sala acabar: de novo a cada 3 s; 3 min no total; sem resposta, ninguém lá.
        if (status === 'busy') {
          if (deps.now() - busySince > ROOM_BUSY_WAIT_MS) finish('busy');
          else if (retryAt >= 0 && deps.now() >= retryAt) retryBusy();
          else if (retryAt < 0 && waited > timeout) finish('not-found');
        }
        if (!attached && status !== 'playing') drain(matchEp);
      },
      setChoice: (c) => {
        current = c;
        lc.setChoice(toLobby(c));
      },
      setSummary: () => undefined,
      setLocked: () => undefined,
      kick: () => undefined,
      start(): OnlineMatchStart {
        throw new Error('online: só o host começa a partida');
      },
      reopen: () => undefined,
      copyLink: () => deps.copy(deps.linkFor(code)),
      // Revisão: o amigo também compartilha pelo celular e vê a linha da rede.
      ...extras(code),
      takeVersionNotice: () => null,
      leave(): void {
        if (closed) return;
        lc.leave();
        closed = true;
        status = 'ended';
        void transport.leave();
      },
    };
  }

  return {
    create: hostRoom,
    join: clientRoom,
    codeAlphabet: net.ROOM_CODE_ALPHABET,
    codeLength: net.ROOM_CODE_LENGTH,
    codeFromLink: (text) => net.parseRoomHash(text),
    newDeviceId: () => deps.randomHex16(),
  };
}
