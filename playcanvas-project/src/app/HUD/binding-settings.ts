import { bindingLabel, bindings, restoreBindings, setBinding, supportsBinding } from '../mechanics/keys/defaults';
import type { BindableAction } from '../mechanics/keys/defaults';

const groups: Record<string, Partial<Record<BindableAction, string>>> = {
    Edición: { edit: 'Editar', select: 'Seleccionar casillas', reset: 'Reiniciar edición' },
    Construcción: {
        buildMode: 'Modo de construcción',
        wall: 'Colocar pared',
        ramp: 'Colocar rampa',
        cone: 'Colocar cono',
        floor: 'Colocar suelo'
    },
    Equipo: {
        pickaxe: 'Sacar pico',
        pulseTool: 'Equipar emisor de prepruebas',
        strikeTool: 'Equipar percutor de prepruebas',
        pulseReload: 'Recargar emisor de prepruebas'
    },
    Movimiento: {
        forward: 'Avanzar',
        left: 'Ir a la izquierda',
        backward: 'Retroceder',
        right: 'Ir a la derecha',
        jump: 'Saltar',
        sprint: 'Esprintar'
    },
    Visor: { hitboxes: 'Mostrar u ocultar hitboxes', dance: 'Caderas fiesteras' }
};

export function addBindingSettings(dialog: HTMLDialogElement, refreshHints: () => void, saveChanges: () => void) {
    const section = dialog.querySelector<HTMLDetailsElement>('.settings-bindings')!;
    const status = section.querySelector<HTMLElement>('[role="status"]')!;
    const reset = section.querySelector<HTMLButtonElement>('.settings-bindings-reset')!;
    const fields = new Map<BindableAction, { button: HTMLButtonElement; label: string }>();
    let pending: BindableAction | undefined;

    function render() {
        for (const [action, { button, label }] of fields) {
            const text = pending === action ? 'Introduce un control' : bindingLabel(bindings[action]);
            button.textContent = text;
            button.setAttribute('aria-label', label + ' · ' + text);
            button.setAttribute('aria-pressed', String(pending === action));
        }
        refreshHints();
    }

    function cancel() {
        if (!pending) return false;
        pending = undefined;
        status.textContent = '';
        render();
        return true;
    }

    function assign(code: string) {
        if (!pending) return;
        if (!supportsBinding(pending, code)) {
            status.textContent = 'Ese control no está disponible para esta acción.';
            return;
        }
        const label = fields.get(pending)!.label;
        const conflict = setBinding(pending, code);
        if (conflict) {
            status.textContent = 'Ese control ya está asignado a «' + fields.get(conflict)!.label + '».';
            return;
        }
        pending = undefined;
        status.textContent = label + ' · ' + bindingLabel(code);
        saveChanges();
        render();
    }

    for (const [title, actions] of Object.entries(groups)) {
        const group = document.createElement('fieldset');
        const legend = document.createElement('legend');
        legend.textContent = title;
        group.appendChild(legend);
        for (const [action, label] of Object.entries(actions) as [BindableAction, string][]) {
            const row = document.createElement('div');
            const name = document.createElement('span');
            name.textContent = label;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'settings-option binding-button';
            fields.set(action, { button, label });
            button.addEventListener('click', (event) => {
                if (pending === action && event.detail > 0 && (action === 'select' || action === 'reset')) {
                    assign('Mouse0');
                    return;
                }
                pending = action;
                status.textContent =
                    action === 'select'
                        ? 'Pulsa una tecla o usa un botón del ratón sobre este control. Vuelve a hacer clic para asignar el izquierdo.'
                        : action === 'reset'
                          ? 'Pulsa una tecla, un botón del ratón o gira la rueda.'
                          : 'Pulsa una tecla.';
                render();
            });
            button.addEventListener('mousedown', (event) => {
                if (
                    pending !== action ||
                    (action !== 'select' && action !== 'reset') ||
                    event.button === 0
                )
                    return;
                event.preventDefault();
                assign('Mouse' + event.button);
            });
            button.addEventListener('contextmenu', (event) => {
                if (action === 'select' || action === 'reset') event.preventDefault();
            });
            row.append(name, button);
            group.appendChild(row);
        }
        section.insertBefore(group, status);
    }

    section.addEventListener('toggle', () => {
        if (!section.open) cancel();
    });
    section.addEventListener(
        'wheel',
        (event) => {
            if (pending !== 'reset' || event.deltaY === 0) return;
            event.preventDefault();
            assign(event.deltaY > 0 ? 'WheelDown' : 'WheelUp');
        },
        { passive: false }
    );
    reset.addEventListener('click', () => {
        pending = undefined;
        restoreBindings();
        saveChanges();
        status.textContent = 'Atajos predeterminados restaurados.';
        render();
    });
    render();

    function capture(event: KeyboardEvent) {
        if (!pending || event.code === 'Tab') return false;
        event.preventDefault();
        if (event.repeat) return true;
        if (event.code === 'Escape') cancel();
        else if (
            !event.ctrlKey &&
            !event.altKey &&
            !event.metaKey &&
            (!event.shiftKey || (pending === 'sprint' && (event.code === 'ShiftLeft' || event.code === 'ShiftRight')))
        )
            assign(event.code);
        return true;
    }

    function setEditable(editable: boolean) {
        pending = undefined;
        status.textContent = '';
        for (const { button } of fields.values()) button.disabled = !editable;
        reset.disabled = !editable;
        render();
    }

    return { cancel, capture, setEditable };
}
