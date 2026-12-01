import type { AppBase } from 'playcanvas';

import type { CameraMode } from '../camera/camera';
import { bindingLabel, bindings } from '../mechanics/keys/defaults';

import { addBindingSettings } from './binding-settings';
import {
    defaultPreset,
    loadSettingsPresets,
    maximumSensitivity,
    minimumSensitivity,
    saveSettingsPresets
} from './settings-presets';

const sensitivityAxes = [
    { id: 'x', label: 'Sensibilidad horizontal (X)' },
    { id: 'y', label: 'Sensibilidad vertical (Y)' }
] as const;

export function createSettings(
    app: AppBase,
    canvas: HTMLCanvasElement,
    controls: {
        isPlayerMode: () => boolean;
        setMode: (mode: CameraMode) => void;
        capturePointer: () => void;
        setMouseSensitivity: (horizontal: number, vertical: number) => void;
    },
    playDance: () => void,
    restartPretest?: () => void
) {
    const dialog = document.createElement('dialog');
    dialog.className = 'settings-panel';
    dialog.setAttribute('aria-labelledby', 'settings-title');
    dialog.innerHTML = `
            <h1 id="settings-title">Settings</h1>
            <div class="settings-preset" lang="es">
                <label for="settings-preset">Perfil de ajustes</label>
                <select id="settings-preset" class="settings-option" aria-describedby="settings-preset-hint">
                    <option value="default">Por defecto</option>
                    <option value="samuelita">Ajustes de Samuelita</option>
                </select>
                <small id="settings-preset-hint"></small>
            </div>
            <div class="settings-options" aria-label="Camera mode">
                <button class="settings-option" type="button" data-camera-mode="free" aria-pressed="${!controls.isPlayerMode()}">
                    <span>Free camera</span><small>Free movement</small>
                </button>
                <button class="settings-option" type="button" data-camera-mode="player" aria-pressed="${controls.isPlayerMode()}">
                    <span>Player POV</span><small>Move and build as the character</small>
                </button>
            </div>
            <div class="settings-options" lang="es" role="group" aria-label="Sensibilidad del ratón">
                ${sensitivityAxes
                    .map(
                        ({ id, label }) => `
                    <div class="settings-option">
                        <label for="settings-sensitivity-${id}">${label}</label>
                        <output for="settings-sensitivity-${id}"></output>
                        <input id="settings-sensitivity-${id}" type="range" min="${minimumSensitivity}" max="${maximumSensitivity}" step="1">
                    </div>
                `
                    )
                    .join('')}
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
            ${
                restartPretest
                    ? '<button class="settings-option settings-restart-pretest" type="button" lang="es">Reiniciar preprueba</button>'
                    : ''
            }
            <button class="settings-resume" type="button">Continue</button>
    `;
    document.body.appendChild(dialog);

    const presets = loadSettingsPresets();
    const presetPicker = dialog.querySelector<HTMLSelectElement>('#settings-preset')!;
    const presetHint = dialog.querySelector<HTMLElement>('#settings-preset-hint')!;
    const options = [...dialog.querySelectorAll<HTMLButtonElement>('[data-camera-mode]')];
    const danceButton = dialog.querySelector<HTMLButtonElement>('.settings-dance')!;
    const bindingSettings = addBindingSettings(
        dialog,
        () => {
            danceButton.querySelector('kbd')!.textContent = bindingLabel(bindings.dance);
        },
        () => {
            presets.samuelita.bindings = { ...bindings };
            saveSettingsPresets(presets);
        }
    );
    const fields = sensitivityAxes.map(({ id }) => {
        const input = dialog.querySelector<HTMLInputElement>(`#settings-sensitivity-${id}`)!;
        const output = dialog.querySelector<HTMLOutputElement>(`output[for="${input.id}"]`)!;
        return { id, input, output };
    });
    const [horizontal, vertical] = fields;
    function applySensitivity() {
        controls.setMouseSensitivity(horizontal.input.valueAsNumber, vertical.input.valueAsNumber);
        for (const { input, output } of fields) output.value = `${input.value}%`;
    }
    function applyPreset() {
        const editable = presets.selected === 'samuelita';
        const preset = editable ? presets.samuelita : defaultPreset;
        presetPicker.value = presets.selected;
        presetHint.textContent = editable
            ? 'Los cambios se guardan en este navegador.'
            : 'Personaliza el ratón y los atajos en Samuelita.';
        for (const { id, input } of fields) {
            input.value = String(preset[id]);
            input.disabled = !editable;
        }
        applySensitivity();
        Object.assign(bindings, preset.bindings);
        bindingSettings.setEditable(editable);
    }

    presetPicker.addEventListener('focus', bindingSettings.cancel);
    presetPicker.addEventListener('change', () => {
        presets.selected = presetPicker.value === 'samuelita' ? 'samuelita' : 'default';
        applyPreset();
        saveSettingsPresets(presets);
    });
    applyPreset();
    for (const { id, input } of fields) {
        input.addEventListener('input', () => {
            if (input.disabled) return;
            applySensitivity();
            presets.samuelita[id] = input.valueAsNumber;
            saveSettingsPresets(presets);
        });
    }
    const isPointerLocked = () => document.pointerLockElement === canvas || document.pointerLockElement === document.body;
    let wasLocked = isPointerLocked();
    const open = () => {
        if (dialog.open) return;
        document.body.classList.add('settings-open');
        if (isPointerLocked()) {
            wasLocked = false;
            document.exitPointerLock();
        }
        dialog.showModal();
        presetPicker.focus();
    };

    const close = () => {
        bindingSettings.cancel();
        dialog.close();
        document.body.classList.remove('settings-open');
    };
    const cancelDialog = (event: Event) => {
        event.preventDefault();
        close();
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
        const locked = isPointerLocked();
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
    if (restartPretest) dialog.querySelector('.settings-restart-pretest')?.addEventListener('click', restartPretest);
    dialog.addEventListener('cancel', cancelDialog);
    window.addEventListener('keydown', keydown);
    document.addEventListener('pointerlockchange', pointerLockChanged);
    app.once('destroy', () => {
        dialog.removeEventListener('cancel', cancelDialog);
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
