import { BUTTON } from '@boboforces/input';
import type { WeaponDef } from '@boboforces/sim';

/**
 * M14 (C): o gatilho da arma de carga (a Kettle: segura e ferve, solta e atira) quando quem mexe no botão é o JOGO. Puro:
 * recebe e devolve os botões do quadro.
 */

/**
 * O jogo tirou o gatilho da mão de quem joga (a pausa, o menu do online, a ferramenta do dono): para a sim, soltar é
 * atirar; soltar com o Recarregar apertado apaga o fogo (`cancelsCharge`). `charge` = a carga na tela. `lateHold` = no
 * online, o último quadro mandado ainda segurava o gatilho (a carga que o snapshot mostra é a de um tempinho atrás).
 */
export function dropCharge(buttons: number, def: WeaponDef | null, charge: number, lateHold: boolean): number {
  if (def === null || def.chargeS <= 0 || (charge <= 0 && !lateHold)) return buttons;
  return (buttons & ~BUTTON.fire) | BUTTON.reload;
}

/**
 * O "Atirar sozinho" do toque: aperta com um inimigo embaixo da mira. Na de carga, isso soltaria (atiraria) quando ele sai
 * dela: aqui ela ferve com ele na mira, espera quando ele sai, e só solta cheia e com ele de volta.
 */
export function autoTrigger(buttons: number, def: WeaponDef | null, charge: number, onEnemy: boolean): number {
  if (def === null || def.chargeS <= 0) return onEnemy ? buttons | BUTTON.fire : buttons;
  if (charge <= 0) return onEnemy ? buttons | BUTTON.fire : buttons;
  return charge >= 1 && onEnemy ? buttons : buttons | BUTTON.fire;
}
