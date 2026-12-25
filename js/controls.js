// Unified dual-stick touch (mobile S24 Ultra) + keyboard controls (v2 with 3 artifacts & consumable hotkeys)

export class InputController {
  constructor(handlers) {
    this.handlers = handlers;
    this.joyVec = { x: 0, y: 0 };
    this.keys = new Set();
    this.joyPointerId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.maxRadius = 48;
    this.attackHeld = false;
    this.bowHeld = false;

    this._bindKeyboard();
    this._bindTouchControls();
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea, select')) return;
      const k = e.code;
      this.keys.add(k);

      if (k === 'Space' || k === 'KeyJ') {
        e.preventDefault();
        this.attackHeld = true;
        this.handlers.onAttack?.();
      } else if (k === 'KeyK') {
        e.preventDefault();
        this.bowHeld = true;
        this.handlers.onBow?.();
      } else if (k === 'ShiftLeft' || k === 'ShiftRight' || k === 'KeyL') {
        e.preventDefault();
        this.handlers.onRoll?.();
      } else if (k === 'KeyE' || k === 'KeyH') {
        this.handlers.onPotion?.();
      } else if (k === 'Digit1' || k === 'KeyQ') {
        this.handlers.onArtifact?.(0);
      } else if (k === 'Digit2' || k === 'KeyR') {
        this.handlers.onArtifact?.(1);
      } else if (k === 'Digit3' || k === 'KeyT') {
        this.handlers.onArtifact?.(2);
      } else if (k === 'KeyF') {
        this.handlers.onUseItem?.();
      } else if (k === 'KeyC') {
        this.handlers.onCycleItem?.();
      } else if (k === 'KeyI' || k === 'Tab') {
        e.preventDefault();
        this.handlers.onToggleBag?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' || e.code === 'KeyJ') this.attackHeld = false;
      if (e.code === 'KeyK') this.bowHeld = false;
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.attackHeld = false;
      this.bowHeld = false;
      this._resetJoystick();
    });
  }

  _bindTouchControls() {
    const zone = document.getElementById('joystick-zone');
    const base = document.getElementById('joystick-base');
    const knob = document.getElementById('joystick-knob');

    if (zone && base && knob) {
      const updateKnob = (clientX, clientY) => {
        const dx = clientX - this.joyOrigin.x;
        const dy = clientY - this.joyOrigin.y;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(this.maxRadius, dist);
        const angle = Math.atan2(dy, dx);
        const kx = Math.cos(angle) * clamped;
        const ky = Math.sin(angle) * clamped;
        knob.style.transform = `translate(${kx}px, ${ky}px)`;
        if (dist > 6) {
          this.joyVec.x = kx / this.maxRadius;
          this.joyVec.y = ky / this.maxRadius;
        } else {
          this.joyVec.x = 0;
          this.joyVec.y = 0;
        }
      };

      zone.addEventListener('pointerdown', (e) => {
        if (this.joyPointerId !== null) return;
        this.joyPointerId = e.pointerId;
        zone.setPointerCapture(e.pointerId);
        const rect = zone.getBoundingClientRect();
        this.joyOrigin.x = e.clientX;
        this.joyOrigin.y = e.clientY;
        base.style.left = `${e.clientX - rect.left}px`;
        base.style.top = `${e.clientY - rect.top}px`;
        base.classList.add('active');
        updateKnob(e.clientX, e.clientY);
      });

      zone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.joyPointerId) return;
        updateKnob(e.clientX, e.clientY);
      });

      const endJoy = (e) => {
        if (e.pointerId !== this.joyPointerId) return;
        this._resetJoystick();
      };
      zone.addEventListener('pointerup', endJoy);
      zone.addEventListener('pointercancel', endJoy);
    }

    const bindActionBtn = (id, onDown, onUp = null) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.classList.add('pressed');
        onDown();
      });
      const release = () => {
        el.classList.remove('pressed');
        onUp?.();
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('pointerleave', release);
    };

    bindActionBtn('btn-attack', () => { this.attackHeld = true; this.handlers.onAttack?.(); }, () => { this.attackHeld = false; });
    bindActionBtn('btn-bow', () => { this.bowHeld = true; this.handlers.onBow?.(); }, () => { this.bowHeld = false; });
    bindActionBtn('btn-roll', () => this.handlers.onRoll?.());
    bindActionBtn('btn-potion', () => this.handlers.onPotion?.());
    bindActionBtn('btn-art-0', () => this.handlers.onArtifact?.(0));
    bindActionBtn('btn-art-1', () => this.handlers.onArtifact?.(1));
    bindActionBtn('btn-art-2', () => this.handlers.onArtifact?.(2));
    bindActionBtn('btn-item', () => this.handlers.onUseItem?.());
    bindActionBtn('btn-item-cycle', () => this.handlers.onCycleItem?.());
  }

  _resetJoystick() {
    this.joyPointerId = null;
    this.joyVec.x = 0;
    this.joyVec.y = 0;
    const base = document.getElementById('joystick-base');
    const knob = document.getElementById('joystick-knob');
    if (base) base.classList.remove('active');
    if (knob) knob.style.transform = 'translate(0px, 0px)';
  }

  getWorldMoveVector() {
    let sx = this.joyVec.x;
    let sy = this.joyVec.y;

    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      sx = kx / len;
      sy = ky / len;
    }

    const mag = Math.hypot(sx, sy);
    if (mag < 0.08) return { x: 0, z: 0, mag: 0 };

    const inv = Math.SQRT1_2;
    return { x: (sx + sy) * inv, z: (-sx + sy) * inv, mag: Math.min(1, mag) };
  }
}
