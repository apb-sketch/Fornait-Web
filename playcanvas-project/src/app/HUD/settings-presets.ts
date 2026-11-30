import { defaultBindings, resolveBindings } from '../mechanics/keys/defaults';
import type { Bindings } from '../mechanics/keys/defaults';

const storageKey = 'playcanvas.settingsPresets';
const legacySensitivityKey = 'playcanvas.mouseSensitivity';
const defaultSensitivity = 50;
export const minimumSensitivity = 5;
export const maximumSensitivity = 150;

type Preset = { x: number; y: number; bindings: Bindings };
type SettingsPresets = { selected: 'default' | 'samuelita'; samuelita: Preset };

export const defaultPreset: Preset = { x: defaultSensitivity, y: defaultSensitivity, bindings: defaultBindings };

function read(key: string) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function readJson(key: string): unknown {
    try {
        return JSON.parse(read(key) ?? 'null');
    } catch {
        return null;
    }
}

function sensitivity(value: unknown, fallback: number) {
    const parsed = typeof value === 'string' && value.trim() ? Number(value) : value;
    return typeof parsed === 'number' && Number.isFinite(parsed)
        ? Math.min(maximumSensitivity, Math.max(minimumSensitivity, parsed))
        : fallback;
}

export function loadSettingsPresets(): SettingsPresets {
    const saved = readJson(storageKey) as Partial<SettingsPresets> | null;
    if (saved?.samuelita && typeof saved.samuelita === 'object') {
        return {
            selected: saved.selected === 'samuelita' ? 'samuelita' : 'default',
            samuelita: {
                x: sensitivity(saved.samuelita.x, defaultSensitivity),
                y: sensitivity(saved.samuelita.y, defaultSensitivity),
                bindings: resolveBindings(saved.samuelita.bindings)
            }
        };
    }
    const legacySensitivity = sensitivity(read(legacySensitivityKey), defaultSensitivity);
    const presets: SettingsPresets = {
        selected: 'default',
        samuelita: {
            x: sensitivity(read(`${legacySensitivityKey}.x`), legacySensitivity),
            y: sensitivity(read(`${legacySensitivityKey}.y`), legacySensitivity),
            bindings: resolveBindings(readJson('playcanvas.bindings'))
        }
    };
    saveSettingsPresets(presets);
    return presets;
}

export function saveSettingsPresets(presets: SettingsPresets) {
    try {
        localStorage.setItem(storageKey, JSON.stringify(presets));
    } catch {
        // The profiles still work for this session.
    }
}
