import type { AppBase } from 'playcanvas';

import { bindingLabel, bindings } from '../mechanics/keys/defaults';
import type { EquipmentMode } from '../player/equipment-mode';
import vitals from '../player/vitals-reference.json';

import './player-hud.css';

const creativeQuickbarSlotCount = 9;
const pretestSlotCount = 6;
const iconPaths = {
    energy: '<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>',
    shield: '<path d="M12 3 20 6v5c0 4.2-3 7.6-8 10-5-2.4-8-5.8-8-10V6l8-3Z"/>',
    health: '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5Z"/>',
    pickaxe: '<path d="m12 10-8 8a1.4 1.4 0 0 0 2 2l8-8M6 4c6-1 12 3 14 9-3-2-5-3-8-4C10 6 8 5 6 4Z"/>',
    pulse: '<path d="M3 9h12v8H3ZM15 11h5v4h-5M7 17v3h4l1-3M5 6h7M8 11l-2 2h3l-1 2"/>',
    striker: '<path d="M3 7h12v10H3ZM15 10h6v4h-6M6 10v4m3-4v4"/>'
};
const pickaxeTool = { item: 'pickaxe', label: 'Pico', action: 'pickaxe' } as const;
const pretestTools = [
    { item: 'pulse', label: 'Emisor', action: 'pulseTool' },
    { item: 'striker', label: 'Percutor', action: 'strikeTool' }
] as const;
const buildingTools = [
    { item: 'wall', label: 'Pared', action: 'wall', preferredQuickbarSlot: 0 },
    { item: 'floor', label: 'Suelo', action: 'floor', preferredQuickbarSlot: 1 },
    { item: 'ramp', label: 'Rampa', action: 'ramp', preferredQuickbarSlot: 2 },
    { item: 'cone', label: 'Cono', action: 'cone', preferredQuickbarSlot: 3 }
] as const;

function icon(name: keyof typeof iconPaths | (typeof buildingTools)[number]['item']) {
    const path = name in iconPaths ? iconPaths[name as keyof typeof iconPaths] : '';
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export function createPlayerHud(
    app: AppBase,
    controls: { isPlayerMode: () => boolean; sprintEnergy: () => number },
    equipment: EquipmentMode,
    pretests: boolean
) {
    const hud = document.createElement('aside');
    hud.className = 'player-hud';
    hud.dataset.mode = pretests ? 'pretests' : 'creative';
    hud.lang = 'es';
    hud.setAttribute('aria-label', 'Estado del jugador');
    const { health, maxHealth, shield, maxShield } = vitals.spawn;
    const { maxEnergy } = vitals.sprint;
    const rows = [
        { name: 'Sprint', className: 'energy', value: maxEnergy, max: maxEnergy },
        { name: 'Escudo', className: 'shield', value: shield, max: maxShield },
        { name: 'Vida', className: 'health', value: health, max: maxHealth }
    ] as const;
    const availableTools = pretests
        ? [pickaxeTool, ...pretestTools, ...buildingTools]
        : [pickaxeTool, ...buildingTools];
    const quickbarTools = pretests ? [pickaxeTool, ...pretestTools] : buildingTools;
    const quickbarItems: ((typeof availableTools)[number] | undefined)[] = Array.from(
        { length: pretests ? pretestSlotCount : creativeQuickbarSlotCount },
        () => undefined
    );
    if (pretests) {
        quickbarTools.forEach((tool, index) => {
            quickbarItems[index] = tool;
        });
    } else {
        buildingTools.forEach((tool) => {
            quickbarItems[tool.preferredQuickbarSlot] = tool;
        });
    }
    hud.innerHTML = `
        <div class="player-hud-vitals">
            ${rows
                .map(
                    ({ name, className, value, max }) => `
                <div class="player-hud-meter player-hud-${className}">
                    ${icon(className)}
                    <span class="player-hud-number" aria-hidden="true"><span>${value}</span><small>/${max}</small></span>
                    <progress aria-label="${name}" max="${max}" value="${value}"></progress>
                </div>`
                )
                .join('')}
        </div>
        <div class="player-hud-gear" role="group" aria-label="Equipo rápido">
            <span class="player-hud-equipped" aria-hidden="true" hidden></span>
            <div class="player-hud-slots">
                ${quickbarItems
                    .map((tool, index) => {
                        if (!tool)
                            return `<span class="player-hud-slot player-hud-empty" role="img" aria-label="Ranura ${index + 1} vacía"></span>`;
                        const { item, label } = tool;
                        return `
                    <button class="player-hud-slot" type="button" data-item="${item}" aria-label="${label}"
                        title="${label}" aria-pressed="false">
                        ${icon(item)}<kbd aria-hidden="true"></kbd>
                    </button>`;
                    })
                    .join('')}
            </div>
        </div>
    `;
    const energyRow = hud.querySelector<HTMLElement>('.player-hud-energy')!;
    const energyDisplay = energyRow.querySelector('.player-hud-number span')!;
    const energyProgress = energyRow.querySelector<HTMLProgressElement>('progress')!;
    const equipped = hud.querySelector<HTMLElement>('.player-hud-equipped')!;
    const slots = quickbarTools.map(({ item, label, action }) => {
        const button = hud.querySelector<HTMLButtonElement>(`[data-item="${item}"]`)!;
        const key = button.querySelector('kbd')!;
        button.addEventListener('click', () => equipment.equip(item));
        const preferredQuickbarSlot = buildingTools.find((tool) => tool.item === item)?.preferredQuickbarSlot;
        return { item, label, action, button, key, preferredQuickbarSlot };
    });
    const gear = hud.querySelector<HTMLElement>('.player-hud-gear')!;
    const selectorTrigger = document.createElement('button');
    selectorTrigger.className = 'player-hud-selector-trigger';
    selectorTrigger.type = 'button';
    selectorTrigger.textContent = `Equipo · ${bindingLabel(bindings.inventory)}`;
    selectorTrigger.setAttribute('aria-haspopup', 'listbox');
    selectorTrigger.setAttribute('aria-expanded', 'false');
    const selector = document.createElement('div');
    selector.id = 'player-hud-equipment-selector';
    selector.className = 'player-hud-selector';
    selector.setAttribute('role', 'listbox');
    selector.setAttribute('aria-label', 'Selector de equipo');
    selector.hidden = true;
    const selectorButtons = availableTools.map(({ item, label }) => {
        const button = document.createElement('button');
        button.className = 'player-hud-selector-option';
        button.type = 'button';
        button.textContent = label;
        button.dataset.selectorItem = item;
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', 'false');
        button.addEventListener('click', () => {
            equipment.equip(item);
            setSelectorOpen(false);
        });
        selector.appendChild(button);
        return { item, button };
    });
    gear.append(selectorTrigger, selector);
    gear.setAttribute('aria-controls', selector.id);
    let selectorOpen = false;

    function setSelectorOpen(open: boolean, returnFocus = true) {
        if (open && (!controls.isPlayerMode() || document.body.classList.contains('settings-open'))) return;
        selectorOpen = open;
        selector.hidden = !open;
        selectorTrigger.setAttribute('aria-expanded', String(open));
        if (open) {
            const selected = equipment.current();
            (selectorButtons.find(({ item }) => item === selected) ?? selectorButtons[0])?.button.focus();
        } else if (returnFocus) {
            const selected = equipment.current();
            (slots.find(({ item }) => item === selected)?.button ?? selectorTrigger).focus();
        }
    }

    function toggleSelector() {
        setSelectorOpen(!selectorOpen);
    }

    selectorTrigger.addEventListener('click', toggleSelector);
    selector.addEventListener('keydown', (event) => {
        if (event.code === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setSelectorOpen(false);
            return;
        }
        if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(event.code)) return;
        event.preventDefault();
        const current = selectorButtons.findIndex(({ button }) => button === document.activeElement);
        let next = current;
        if (event.code === 'Home') next = 0;
        else if (event.code === 'End') next = selectorButtons.length - 1;
        else if (event.code === 'ArrowDown' || event.code === 'ArrowRight')
            next = (current + 1 + selectorButtons.length) % selectorButtons.length;
        else next = (current - 1 + selectorButtons.length) % selectorButtons.length;
        selectorButtons[next]?.button.focus();
    });

    const onInventoryKeydown = (event: KeyboardEvent) => {
        if (
            event.code !== bindings.inventory ||
            event.defaultPrevented ||
            event.repeat ||
            event.ctrlKey ||
            event.altKey ||
            event.metaKey ||
            !controls.isPlayerMode() ||
            document.body.classList.contains('settings-open')
        )
            return;
        event.preventDefault();
        event.stopPropagation();
        toggleSelector();
    };
    const onOutsidePointerDown = (event: PointerEvent) => {
        if (!selectorOpen || !(event.target instanceof Node)) return;
        if (selector.contains(event.target) || selectorTrigger.contains(event.target)) return;
        setSelectorOpen(false, false);
    };
    document.addEventListener('keydown', onInventoryKeydown);
    document.addEventListener('pointerdown', onOutsidePointerDown);
    let updateOriginalBuildIcons: ((selected: string) => void) | undefined;

    function update() {
        const hidden = !controls.isPlayerMode() || document.body.classList.contains('settings-open');
        if (hidden && selectorOpen) setSelectorOpen(false, false);
        if (hud.hidden !== hidden) hud.hidden = hidden;
        if (hidden) return;
        const energy = controls.sprintEnergy();
        const rowHidden = energy >= maxEnergy;
        if (energyRow.hidden !== rowHidden) energyRow.hidden = rowHidden;
        const rounded = String(Math.ceil(energy));
        if (energyDisplay.textContent !== rounded) energyDisplay.textContent = rounded;
        if (energyProgress.value !== energy) energyProgress.value = energy;
        const selected = equipment.current();
        selectorTrigger.textContent = `Equipo · ${bindingLabel(bindings.inventory)}`;
        selectorButtons.forEach(({ item, button }) => button.setAttribute('aria-selected', String(selected === item)));
        updateOriginalBuildIcons?.(selected);
        const selectedLabel = availableTools.find(({ item }) => selected === item)?.label ?? '';
        if (equipped.textContent !== selectedLabel) {
            equipped.textContent = selectedLabel;
            equipped.hidden = !selectedLabel;
        }
        for (const { item, label, action, button, key, preferredQuickbarSlot } of slots) {
            const pressed = String(selected === item);
            if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
            const binding = bindings[action] ? bindingLabel(bindings[action]) : '';
            const quickbarKey =
                !pretests && preferredQuickbarSlot !== undefined ? String(preferredQuickbarSlot + 1) : '';
            const keyLabel = [quickbarKey, binding].filter(Boolean).join(' · ');
            const accessibleLabel = [label, quickbarKey ? `ranura ${quickbarKey}` : '', binding]
                .filter(Boolean)
                .join(' · ');
            if (key.textContent !== keyLabel) {
                key.textContent = keyLabel;
                button.setAttribute('aria-label', accessibleLabel);
            }
        }
    }

    update();
    document.body.appendChild(hud);
    if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
        hud.classList.add('player-hud-source-loading');
        void import('./player-hud-fortnite')
            .then(async ({ applyLocalFortniteHud }) => {
                const applyBuildIconSelection = await applyLocalFortniteHud(hud);
                if (!applyBuildIconSelection) return;
                updateOriginalBuildIcons = applyBuildIconSelection;
                update();
            })
            .catch((error: unknown) => console.warn('Could not load the local Fortnite HUD assets', error));
    }
    app.on('update', update);
    app.once('destroy', () => {
        app.off('update', update);
        document.removeEventListener('keydown', onInventoryKeydown);
        document.removeEventListener('pointerdown', onOutsidePointerDown);
        hud.remove();
    });
}
