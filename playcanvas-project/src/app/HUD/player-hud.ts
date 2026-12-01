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
const pickaxeTool =
    { item: 'pickaxe', label: 'Pico', action: 'pickaxe' } as const;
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
    const availableTools = pretests ? [pickaxeTool, ...pretestTools] : [pickaxeTool, ...buildingTools];
    const quickbarTools = pretests ? availableTools : buildingTools;
    const quickbarItems: ((typeof availableTools)[number] | undefined)[] = Array.from(
        { length: pretests ? pretestSlotCount : creativeQuickbarSlotCount },
        () => undefined
    );
    if (pretests) {
        availableTools.forEach((tool, index) => {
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
                        if (!tool) return `<span class="player-hud-slot player-hud-empty" role="img" aria-label="Ranura ${index + 1} vacía"></span>`;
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
        return { item, label, action, button, key };
    });
    let updateOriginalBuildIcons: ((selected: string) => void) | undefined;

    function update() {
        const hidden = !controls.isPlayerMode() || document.body.classList.contains('settings-open');
        if (hud.hidden !== hidden) hud.hidden = hidden;
        if (hidden) return;
        const energy = controls.sprintEnergy();
        const rowHidden = energy >= maxEnergy;
        if (energyRow.hidden !== rowHidden) energyRow.hidden = rowHidden;
        const rounded = String(Math.ceil(energy));
        if (energyDisplay.textContent !== rounded) energyDisplay.textContent = rounded;
        if (energyProgress.value !== energy) energyProgress.value = energy;
        const selected = equipment.current();
        updateOriginalBuildIcons?.(selected);
        const selectedLabel =
            slots.find(({ item }) => selected === item)?.label ?? (selected === 'pickaxe' ? pickaxeTool.label : '');
        if (equipped.textContent !== selectedLabel) {
            equipped.textContent = selectedLabel;
            equipped.hidden = !selectedLabel;
        }
        for (const { item, label, action, button, key } of slots) {
            const pressed = String(selected === item);
            if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
            const binding = bindings[action] ? bindingLabel(bindings[action]) : '';
            if (key.textContent !== binding) {
                key.textContent = binding;
                button.setAttribute('aria-label', binding ? `${label} · ${binding}` : label);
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
        hud.remove();
    });
}
