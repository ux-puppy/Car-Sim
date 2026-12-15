export interface VehicleInput {
  throttle: number;
  /** Opposite-of-gear drive (keyboard S), same authority as throttle. */
  reverse: number;
  /** Service brake (pointer / automation only; not bound to S). */
  brake: number;
  steer: number;
  handbrake: number;
  reset: boolean;
  toggleReverse: boolean;
  /** Edge: shift to a higher forward gear. */
  shiftUp: boolean;
  /** Edge: shift to a lower forward gear. */
  shiftDown: boolean;
}

export class InputController {
  keys = new Set<string>();
  pointerThrottle = 0;
  pointerSteer = 0;
  pointerBrake = 0;
  private reverseWasDown = false;
  private shiftUpWasDown = false;
  private shiftDownWasDown = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (this.shouldIgnoreKeyboardTarget(e.target)) return;
      this.keys.add(e.code);
      if (
        [
          'Space',
          'KeyW',
          'KeyS',
          'KeyA',
          'KeyD',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'KeyQ',
          'KeyE',
        ].includes(e.code)
      ) {
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (this.shouldIgnoreKeyboardTarget(e.target)) return;
      this.keys.delete(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
      }
    });
    window.addEventListener('blur', () => this.keys.clear());
  }

  poll(): VehicleInput {
    const forwardKey =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const reverseKey =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    let steer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;

    // S wins over W; keyboard pedals are exclusive. Pointer throttle only when idle.
    let throttle = 0;
    let reverse = 0;
    if (reverseKey > 0) {
      reverse = 1;
    } else if (forwardKey > 0) {
      throttle = 1;
    } else if (this.pointerThrottle > 0) {
      throttle = this.pointerThrottle;
    }

    const brake = Math.max(0, Math.min(1, this.pointerBrake));
    steer = Math.abs(steer) > Math.abs(this.pointerSteer) ? steer : this.pointerSteer;

    const reverseDown = this.keys.has('KeyR');
    const toggleReverse = reverseDown && !this.reverseWasDown;
    this.reverseWasDown = reverseDown;

    const shiftUpDown = this.keys.has('KeyE');
    const shiftDownDown = this.keys.has('KeyQ');
    const shiftUp = shiftUpDown && !this.shiftUpWasDown;
    const shiftDown = shiftDownDown && !this.shiftDownWasDown;
    this.shiftUpWasDown = shiftUpDown;
    this.shiftDownWasDown = shiftDownDown;

    return {
      throttle,
      reverse,
      brake,
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake: this.keys.has('Space') ? 1 : 0,
      reset: this.keys.has('Backspace'),
      toggleReverse,
      shiftUp,
      shiftDown,
    };
  }

  setPointerInput(throttle: number, steer: number, brake: number): void {
    this.pointerThrottle = throttle;
    this.pointerSteer = steer;
    this.pointerBrake = brake;
  }

  private shouldIgnoreKeyboardTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    return false;
  }
}