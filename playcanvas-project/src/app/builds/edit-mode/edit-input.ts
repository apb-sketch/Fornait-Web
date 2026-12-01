import type { AppBase, Entity } from 'playcanvas';

import { bindings } from '../../mechanics/keys/defaults';
import type { BuildCollisions, BuildVolume } from '../build-collisions';

type Editor = {
    begin(): void;
    cancel(): void;
    reset(): void;
    down(): void;
    up(): void;
    update(dt: number): void;
};

export function createEditInput(app: AppBase, camera: Entity, collisions: BuildCollisions) {
    const canvas = app.graphicsDevice.canvas;
    const editors = new Map<Entity, Editor>();
    let active: Editor | undefined;

    const captured = () =>
        (document.pointerLockElement === canvas || document.pointerLockElement === document.body) &&
        !document.body.classList.contains('settings-open');

    function begin() {
        const target = collisions.cast(camera.getPosition(), camera.forward, camera.camera!.farClip)?.piece;
        if (!target) return false;
        active = editors.get(target);
        active?.begin();
        return active !== undefined;
    }

    let selecting = false;

    function reset() {
        if (!active) return false;
        active.reset();
        return true;
    }

    function startSelection(event: Event) {
        if (!active || !captured() || event.defaultPrevented || selecting) return;
        event.preventDefault();
        selecting = true;
        active.down();
    }

    function endSelection() {
        if (!selecting || !active) return;
        selecting = false;
        if (captured()) active.up();
        else active.cancel();
    }

    function onKey(event: KeyboardEvent) {
        if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || !captured())
            return;
        if (event.code === bindings.select) {
            startSelection(event);
            return;
        }
        if (event.code === bindings.reset) {
            if (reset()) event.preventDefault();
            return;
        }
        if (event.code !== bindings.edit) return;
        if (active) cancel();
        else if (!begin()) return;
        event.preventDefault();
    }

    function onWheel(event: WheelEvent) {
        if (!captured() || event.deltaY === 0) return;
        if (bindings.reset === (event.deltaY > 0 ? 'WheelDown' : 'WheelUp') && reset()) event.preventDefault();
    }

    function onDown(event: MouseEvent) {
        if (bindings.reset === 'Mouse' + event.button) {
            if (active && captured() && !event.defaultPrevented) {
                event.preventDefault();
                reset();
            }
            return;
        }
        if (bindings.select === 'Mouse' + event.button) startSelection(event);
    }

    function onUp(event: MouseEvent) {
        if (bindings.select === 'Mouse' + event.button) endSelection();
    }

    function onKeyUp(event: KeyboardEvent) {
        if (event.code === bindings.select) endSelection();
    }

    function onContextMenu(event: MouseEvent) {
        if (
            captured() &&
            ((bindings.select === 'Mouse2' && selecting) || (bindings.reset === 'Mouse2' && active))
        )
            event.preventDefault();
    }

    function cancel() {
        selecting = false;
        active?.cancel();
    }

    function update(dt: number) {
        if (captured()) active?.update(dt);
        else cancel();
    }

    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', cancel);
    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    app.on('update', update);
    app.once('destroy', () => {
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKeyUp);
        canvas.removeEventListener('contextmenu', onContextMenu);
        window.removeEventListener('mouseup', onUp);
        window.removeEventListener('blur', cancel);
        canvas.removeEventListener('mousedown', onDown);
        canvas.removeEventListener('wheel', onWheel);
        app.off('update', update);
    });

    return {
        captured,
        cancel,
        busy: () => active !== undefined,
        register(piece: Entity, editor: Editor, volumes: readonly BuildVolume[]) {
            collisions.replace(piece, volumes);
            editors.set(piece, editor);
        },
        commit: (piece: Entity, volumes: readonly BuildVolume[]) => collisions.replace(piece, volumes, true),
        close() {
            selecting = false;
            active = undefined;
        }
    };
}

export type EditInput = ReturnType<typeof createEditInput>;
