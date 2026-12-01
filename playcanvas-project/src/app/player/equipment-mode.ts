import type { AppBase } from 'playcanvas';

import type { EditInput } from '../builds/edit-mode/edit-input';
import { bindings } from '../mechanics/keys/defaults';

export type EquipableItem = 'pickaxe' | 'pulse' | 'striker' | 'wall' | 'floor' | 'ramp' | 'cone';

const buildItems = ['wall', 'floor', 'ramp', 'cone'] as const;

export function enableEquipmentMode(
    app: AppBase,
    isPlayerMode: () => boolean,
    input: EditInput,
    pretests = false,
    setPlayerCameraProfile: (profile: 'creative' | 'melee') => void
) {
    let selected: 'none' | 'build' | EquipableItem = 'none';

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
        const buildItem = !pretests
            ? buildItems.find((item) => bindings[item] === code)
            : undefined;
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

    window.addEventListener('keydown', onKey);
    app.once('destroy', () => window.removeEventListener('keydown', onKey));

    return {
        equip,
        current: () => (input.busy() ? ('edit' as const) : selected),
        enterBuildMode() {
            if (!buildItems.includes(selected as (typeof buildItems)[number])) selected = 'build';
            setPlayerCameraProfile('creative');
        }
    };
}

export type EquipmentMode = ReturnType<typeof enableEquipmentMode>;
