import type { AppBase } from 'playcanvas';

import type { EditInput } from '../builds/edit-mode/edit-input';
import { bindings } from '../mechanics/keys/defaults';

export function enableEquipmentMode(app: AppBase, isPlayerMode: () => boolean, input: EditInput) {
    let selected: 'none' | 'build' | 'pickaxe' = 'none';

    function onKey(event: KeyboardEvent) {
        const { code } = event;
        if (!code || (code !== bindings.buildMode && code !== bindings.pickaxe)) return;
        if (
            event.defaultPrevented ||
            event.repeat ||
            event.ctrlKey ||
            event.altKey ||
            event.metaKey ||
            !isPlayerMode() ||
            !input.captured()
        )
            return;

        event.preventDefault();
        input.cancel();
        if (code === bindings.pickaxe) selected = 'pickaxe';
        else selected = selected === 'build' ? 'none' : 'build';
    }

    window.addEventListener('keydown', onKey);
    app.once('destroy', () => window.removeEventListener('keydown', onKey));

    return {
        current: () => (input.busy() ? ('edit' as const) : selected),
        enterBuildMode() {
            selected = 'build';
        }
    };
}

export type EquipmentMode = ReturnType<typeof enableEquipmentMode>;
