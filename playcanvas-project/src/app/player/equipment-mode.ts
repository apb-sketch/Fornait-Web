import type { AppBase } from 'playcanvas';

import type { EditInput } from '../builds/edit-mode/edit-input';
import { bindings } from '../mechanics/keys/defaults';

export type EquipableItem = 'pickaxe' | 'pulse' | 'striker' | 'wall' | 'floor' | 'ramp' | 'cone';

const buildItems = ['wall', 'floor', 'ramp', 'cone'] as const;
const creativeQuickbarBuildKeys = ['Digit1', 'Digit2', 'Digit3', 'Digit4'] as const;

export function enableEquipmentMode(
    app: AppBase,
    isPlayerMode: () => boolean,
    input: EditInput,
    pretests = false,
    setPlayerCameraProfile: (profile: 'creative' | 'melee') => void
) {
    let selected: 'none' | 'build' | EquipableItem = 'none';
    let primaryFireQueued = false;

    function equip(item: EquipableItem) {
        if (
            !isPlayerMode() ||
            ((item === 'pulse' || item === 'striker') && !pretests) ||
            (buildItems.includes(item as (typeof buildItems)[number]) && pretests)
        )
            return;
        input.cancel();
        selected = item;
        setPlayerCameraProfile(item === 'pickaxe' ? 'melee' : 'creative');
    }

    function onKey(event: KeyboardEvent) {
        const { code } = event;
        const configuredBuildItem = !pretests ? buildItems.find((item) => bindings[item] === code) : undefined;
        const quickbarSlot = creativeQuickbarBuildKeys.indexOf(code as (typeof creativeQuickbarBuildKeys)[number]);
        const quickbarBuildItem = !pretests && quickbarSlot >= 0 ? buildItems[quickbarSlot] : undefined;
        const buildItem = configuredBuildItem ?? quickbarBuildItem;
        if (buildItem) {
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
            selected = buildItem;
            setPlayerCameraProfile('creative');
            event.preventDefault();
            return;
        }
        if (
            !code ||
            (code !== bindings.buildMode &&
                code !== bindings.pickaxe &&
                !(pretests && (code === bindings.pulseTool || code === bindings.strikeTool)))
        )
            return;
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
        if (code === bindings.pickaxe) equip('pickaxe');
        else if (pretests && code === bindings.pulseTool) equip('pulse');
        else if (pretests && code === bindings.strikeTool) equip('striker');
        else {
            input.cancel();
            selected = selected === 'build' ? 'none' : 'build';
            setPlayerCameraProfile('creative');
        }
    }

    function onMouseDown(event: MouseEvent) {
        if (
            event.button === 0 &&
            isPlayerMode() &&
            input.captured() &&
            selected === 'pickaxe' &&
            !document.body.classList.contains('settings-open')
        )
            primaryFireQueued = true;
    }

    function onBlur() {
        primaryFireQueued = false;
    }

    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('blur', onBlur);
    app.once('destroy', () => {
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('blur', onBlur);
    });

    return {
        equip,
        current: () => (input.busy() ? ('edit' as const) : selected),
        consumePrimaryFire() {
            const queued = primaryFireQueued;
            primaryFireQueued = false;
            return queued;
        },
        enterBuildMode() {
            if (!buildItems.includes(selected as (typeof buildItems)[number])) selected = 'build';
            setPlayerCameraProfile('creative');
        }
    };
}

export type EquipmentMode = ReturnType<typeof enableEquipmentMode>;
