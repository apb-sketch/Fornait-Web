export const defaultBindings = {
    edit: 'KeyE',
    select: 'Mouse0',
    reset: 'WheelDown',
    pickaxe: 'KeyF',
    buildMode: 'KeyQ',
    wall: 'KeyZ',
    ramp: 'KeyX',
    cone: 'KeyC',
    floor: 'KeyV',
    forward: 'KeyW',
    left: 'KeyA',
    backward: 'KeyS',
    right: 'KeyD',
    jump: 'Space',
    hitboxes: 'KeyH',
    dance: 'KeyP'
};

export type BindableAction = keyof typeof defaultBindings;
const storageKey = 'playcanvas.bindings';
const actions = Object.keys(defaultBindings) as BindableAction[];

export function supportsBinding(action: BindableAction, code: unknown): code is string {
    if (typeof code !== 'string') return false;
    if (/^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(Up|Down|Left|Right)|Space)$/.test(code)) return true;
    if (action === 'reset' && (code === 'WheelDown' || code === 'WheelUp')) return true;
    return action === 'select' && /^Mouse[0-4]$/.test(code);
}

function loadBindings() {
    const result = { ...defaultBindings };
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Partial<
            Record<BindableAction, unknown>
        > | null;
        if (!saved) return result;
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
    } catch {
        // Storage can be disabled or contain an older format.
    }
    return result;
}

export const bindings = loadBindings();

export function setBinding(action: BindableAction, code: string) {
    const conflict = actions.find((other) => other !== action && bindings[other] === code);
    if (conflict) {
        if (bindings[action] && !supportsBinding(conflict, bindings[action])) return conflict;
        bindings[conflict] = bindings[action];
    }
    bindings[action] = code;
    save();
}

export function restoreBindings() {
    Object.assign(bindings, defaultBindings);
    save();
}

function save() {
    try {
        localStorage.setItem(storageKey, JSON.stringify(bindings));
    } catch {
        // Changes still apply during this session.
    }
}

const labels: Record<string, string> = {
    Mouse0: 'Clic izquierdo',
    Mouse1: 'Clic central',
    Mouse2: 'Clic derecho',
    Mouse3: 'Ratón 4',
    Mouse4: 'Ratón 5',
    WheelDown: 'Rueda ↓',
    WheelUp: 'Rueda ↑',
    Space: 'Espacio',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→'
};
export function bindingLabel(code: string) {
    if (!code) return 'Sin asignar';
    return labels[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}
