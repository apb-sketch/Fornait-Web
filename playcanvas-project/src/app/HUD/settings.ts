import type { AppBase } from 'playcanvas';

import type { CameraMode } from '../camera/camera';
import { bindingLabel, bindings } from '../mechanics/keys/defaults';

import { addBindingSettings } from './binding-settings';

const sensitivityKey = 'playcanvas.mouseSensitivity';
const defaultSensitivity = 50;
const minimumSensitivity = 5;
const maximumSensitivity = 150;

export function createSettings(
    app: AppBase,
    canvas: HTMLCanvasElement,
    controls: {
        setMode: (mode: CameraMode) => void;
        capturePointer: () => Promise<void>;
        setMouseSensitivity: (percent: number) => void;
    },
    playDance: () => void
) {
    const dialog = document.createElement('dialog');
    dialog.className = 'settings-panel';
    dialog.setAttribute('aria-labelledby', 'settings-title');
    dialog.innerHTML = `
            <h1 id="settings-title">Settings</h1>
            <div class="settings-options" aria-label="Camera mode">
                <button class="settings-option" type="button" data-camera-mode="free" aria-pressed="true">
                    <span>Free camera</span><small>Free movement</small>
                </button>
                <button class="settings-option" type="button" data-camera-mode="player" aria-pressed="false">
                    <span>Player POV</span><small>Move and build as the character</small>
                </button>
            </div>
            <div class="settings-option" lang="es">
                <label for="settings-sensitivity">Sensibilidad del ratón</label>
                <output for="settings-sensitivity"></output>
                <input id="settings-sensitivity" type="range" min="${minimumSensitivity}" max="${maximumSensitivity}" step="1">
            </div>
            <details class="settings-bindings" lang="es">
                <summary>Controles</summary>
                <p role="status" class="settings-binding-status"></p>
                <button type="button" class="settings-option settings-bindings-reset">Restaurar atajos predeterminados</button>
            </details>
            <h2 class="settings-section-title" lang="es">Baile</h2>
            <button class="settings-option settings-dance" type="button" lang="es" disabled>
                <span>Caderas fiesteras</span><kbd></kbd>
            </button>
            <button class="settings-resume" type="button">Continue</button>
    `;
    document.body.appendChild(dialog);

    const options = [...dialog.querySelectorAll<HTMLButtonElement>('[data-camera-mode]')];
    const danceButton = dialog.querySelector<HTMLButtonElement>('.settings-dance')!;
    const bindingSettings = addBindingSettings(dialog, () => {
        danceButton.querySelector('kbd')!.textContent = bindingLabel(bindings.dance);
    });
    const sensitivity = dialog.querySelector<HTMLInputElement>('#settings-sensitivity')!;
    const percentage = dialog.querySelector<HTMLOutputElement>('output')!;
    let savedSensitivity = defaultSensitivity;
    try {
        const stored = localStorage.getItem(sensitivityKey);
        const parsed = stored === null ? NaN : Number(stored);
        if (Number.isFinite(parsed))
            savedSensitivity = Math.min(maximumSensitivity, Math.max(minimumSensitivity, parsed));
    } catch {
        // The current session still supports adjustment if storage is disabled.
    }
    sensitivity.value = String(savedSensitivity);
    function applySensitivity() {
        controls.setMouseSensitivity(sensitivity.valueAsNumber);
        percentage.value = `${sensitivity.value}%`;
    }
    applySensitivity();
    sensitivity.addEventListener('input', () => {
        applySensitivity();
        try {
            localStorage.setItem(sensitivityKey, sensitivity.value);
        } catch {
            // In-memory sensitivity is already applied.
        }
    });
    let wasLocked = document.pointerLockElement === canvas;
    const open = () => {
        if (dialog.open) return;
        document.body.classList.add('settings-open');
        if (document.pointerLockElement === canvas) {
            wasLocked = false;
            document.exitPointerLock();
        }
        dialog.showModal();
        sensitivity.focus();
    };

    const close = () => {
        bindingSettings.cancel();
        dialog.close();
        document.body.classList.remove('settings-open');
    };
    const resume = () => {
        close();
        void controls.capturePointer();
    };
    const keydown = (event: KeyboardEvent) => {
        if (dialog.open && bindingSettings.capture(event)) return;
        if (event.code !== 'Escape') return;
        event.preventDefault();
        if (event.repeat) return;
        if (dialog.open) close();
        else open();
    };
    const pointerLockChanged = () => {
        const locked = document.pointerLockElement === canvas;
        const justUnlocked = wasLocked && !locked;
        wasLocked = locked;
        // Browsers can consume Escape themselves while the pointer is locked.
        if (justUnlocked) open();
    };

    for (const option of options) {
        option.addEventListener('click', () => {
            const mode = option.dataset.cameraMode;
            if (mode !== 'free' && mode !== 'player') return;
            controls.setMode(mode);
            for (const button of options) {
                button.setAttribute('aria-pressed', String(button === option));
            }
            resume();
        });
    }

    danceButton.addEventListener('click', () => {
        close();
        playDance();
    });
    dialog.querySelector('.settings-resume')?.addEventListener('click', resume);
    window.addEventListener('keydown', keydown);
    document.addEventListener('pointerlockchange', pointerLockChanged);
    app.once('destroy', () => {
        window.removeEventListener('keydown', keydown);
        document.removeEventListener('pointerlockchange', pointerLockChanged);
        dialog.remove();
        document.body.classList.remove('settings-open');
    });

    return {
        enableDance: () => {
            danceButton.disabled = false;
        }
    };
}
