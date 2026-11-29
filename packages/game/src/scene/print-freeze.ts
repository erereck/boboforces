// M13 (frente B, as miniaturas da UI): o "congela no tick N" do gancho dos prints (`GameDebugApi.freezeAtTick`). A sim
// e a IA são determinísticas por tick (os goldens): a mesma receita, com a mesma semente, parada no MESMO tick, desenha
// o mesmo quadro em qualquer máquina, por mais lento que o Edge headless ande. Aqui fica a conta do passo: quanto tempo
// de sim o frame entrega para chegar no tick pedido sem passar dele (a `FixedStep` devolve exatamente `n` ticks para
// `n · dt` somados ao resto do acumulador). Fora dos prints, nada disso roda.

/** Teto da aceleração pedida (o Aquário vai a 4×; o print pode ir mais rápido, a `FixedStep` corta os passos). */
export const PRINT_FREEZE_MAX_SPEED = 16;

export interface PrintFreeze {
  /** Há um pedido andando (a cena usa `frameSeconds` no lugar do passo de sempre). */
  readonly active: boolean;
  /**
   * Pede o congelamento no tick `tick`, andando a sim a `speed`× o relógio (1..16) até lá. Resolve com o tick em que
   * parou (o próprio, ou o atual se ele já passou). Um pedido novo substitui o anterior (que resolve com −1).
   */
  request(tick: number, speed: number, currentTick: number): Promise<number>;
  /** Segundos de sim deste frame: `dt · speed`, sem passar do tick pedido. */
  frameSeconds(currentTick: number, dt: number, hz: number): number;
  /** Depois do passo: `true` quando chegou (a cena congela e o pedido resolve). */
  settle(currentTick: number): boolean;
  /** Esquece o pedido (a cena acabou ou alguém descongelou à mão); resolve com −1. */
  cancel(): void;
}

export function createPrintFreeze(): PrintFreeze {
  let target = -1;
  let speed = 1;
  let resolve: ((tick: number) => void) | null = null;
  const finish = (tick: number): void => {
    const done = resolve;
    target = -1;
    resolve = null;
    done?.(tick);
  };
  return {
    get active(): boolean {
      return target >= 0;
    },
    request(tick, s, currentTick) {
      if (resolve !== null) finish(-1);
      const promise = new Promise<number>((r) => (resolve = r));
      target = Math.max(0, Math.floor(tick));
      speed = Number.isFinite(s) ? Math.min(PRINT_FREEZE_MAX_SPEED, Math.max(1, s)) : 1;
      // Já passou (ou é agora): congela onde está.
      if (currentTick >= target) target = currentTick;
      return promise;
    },
    frameSeconds(currentTick, dt, hz) {
      if (target < 0) return dt;
      const left = target - currentTick;
      if (left <= 0) return 0;
      const step = dt * speed;
      const toTarget = left / hz;
      return step < toTarget ? step : toTarget;
    },
    settle(currentTick) {
      if (target < 0 || currentTick < target) return false;
      finish(currentTick);
      return true;
    },
    cancel() {
      if (resolve !== null || target >= 0) finish(-1);
    },
  };
}
