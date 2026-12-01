export const defaultBindings = {
    edit: 'KeyG',
    select: 'Mouse0',
    reset: 'Mouse2',
    pickaxe: 'KeyF',
    inventory: 'Tab',
    pulseTool: 'Digit1',
    strikeTool: 'Digit2',
    pulseReload: 'KeyR',
    buildMode: 'KeyQ',
    wall: 'KeyZ',
    floor: 'KeyX',
    ramp: 'KeyC',
    cone: 'KeyV',
    forward: 'KeyW',
    left: 'KeyA',
    backward: 'KeyS',
    right: 'KeyD',
    jump: 'Space',
    sprint: 'ShiftLeft',
    hitboxes: 'KeyH',
    dance: 'KeyP'
};

export type BindableAction = keyof typeof defaultBindings;
export type Bindings = Record<BindableAction, string>;
const actions = Object.keys(defaultBindings) as BindableAction[];

export function supportsBinding(action: BindableAction, code: unknown): code is string {
    if (typeof code !== 'string') return false;
    if (action === 'inventory' && code === 'Tab') return true;
    if (/^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(Up|Down|Left|Right)|Space)$/.test(code)) return true;
    if (action === 'sprint' && (code === 'ShiftLeft' || code === 'ShiftRight')) return true;
    if (action === 'reset' && (code === 'WheelDown' || code === 'WheelUp')) return true;
    return (action === 'select' || action === 'reset') && /^Mouse[0-4]$/.test(code);
}

export function resolveBindings(value: unknown): Bindings {
    const result = { ...defaultBindings };
    if (!value || typeof value !== 'object') return result;
    const saved = value as Partial<Record<BindableAction, unknown>>;
    const taken = new Set<string>();
    const unset = actions.filter((action) => {
        const code = saved[action];
        if (code === '') {
            result[action] = '';
            return false;
        }
        if (!supportsBinding(action, code) || taken.has(code)) return true;
        result[action] = code;
        taken.add(code);
        return false;
    });
    for (const action of unset) {
        const code = defaultBindings[action];
        result[action] = taken.has(code) ? '' : code;
        if (result[action]) taken.add(code);
    }
    return result;
}

export const bindings = { ...defaultBindings };

export function setBinding(action: BindableAction, code: string) {
    const conflict = actions.find((other) => other !== action && bindings[other] === code);
    if (conflict) {
        if (bindings[action] && !supportsBinding(conflict, bindings[action])) return conflict;
        bindings[conflict] = bindings[action];
    }
    bindings[action] = code;
}

export function restoreBindings() {
    Object.assign(bindings, defaultBindings);
}

const labels: Record<string, string> = {
    Mouse0: 'Clic izquierdo',
    Mouse1: 'Clic central',
    Mouse2: 'Clic derecho',
    Mouse3: 'Ratón 4',
    Mouse4: 'Ratón 5',
    Tab: 'Tabulador',
    WheelDown: 'Rueda ↓',
    WheelUp: 'Rueda ↑',
    Space: 'Espacio',
    ShiftLeft: 'Mayús izquierda',
    ShiftRight: 'Mayús derecha',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→'
};
export function bindingLabel(code: string) {
    if (!code) return 'Sin asignar';
    return labels[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}
