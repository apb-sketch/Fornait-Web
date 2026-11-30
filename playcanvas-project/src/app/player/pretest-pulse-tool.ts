import type { AppBase } from 'playcanvas';
import { Entity, StandardMaterial, Vec3 } from 'playcanvas';

import type { BuildCollisions } from '../builds/build-collisions';
import type { EditInput } from '../builds/edit-mode/edit-input';
import { bindingLabel, bindings } from '../mechanics/keys/defaults';

import type { EquipmentMode } from './equipment-mode';

const pulseReach = 18;
const pulseOriginHeight = 1.1;
const impactSeconds = 0.18;
const capacity = 4;
const reloadSeconds = 1;

export function attachPretestPulseTool(
    app: AppBase,
    body: Entity,
    character: Entity,
    camera: Entity,
    collisions: BuildCollisions,
    input: EditInput,
    equipment: EquipmentMode,
    isPlayerMode: () => boolean
) {
    const hand = body.findByName('hand_r');
    if (!hand) throw new Error('Pretests pulse tool requires the right hand joint');

    // The pulse tool is an original prop for the target lane in the test map.
    const shell = new StandardMaterial();
    shell.diffuse.fromString('#242b37');
    shell.update();
    const core = new StandardMaterial();
    core.diffuse.fromString('#51edd5');
    core.emissive.fromString('#186d68');
    core.update();

    const tool = new Entity('pretests-pulse-tool');
    tool.setLocalPosition(0.065, 0, 0);
    tool.setLocalScale(0.21, 0.13, 0.13);
    tool.addComponent('render', { type: 'box', material: shell });
    const lens = new Entity('pretests-pulse-lens');
    lens.setLocalPosition(0.51, 0, 0);
    lens.setLocalScale(0.12, 0.72, 0.72);
    lens.addComponent('render', { type: 'box', material: core });
    tool.addChild(lens);
    hand.addChild(tool);
    tool.enabled = false;

    const impact = new Entity('pretests-pulse-impact');
    impact.addComponent('render', { type: 'sphere', material: core, castShadows: false });
    impact.setLocalScale(0.18, 0.18, 0.18);
    impact.enabled = false;
    app.root.addChild(impact);

    const canvas = app.graphicsDevice.canvas;
    const target = app.root.findByName('pretests-target')!;
    const origin = new Vec3();
    const direction = new Vec3();
    const feedback = document.createElement('output');
    feedback.className = 'pretests-pulse-feedback';
    feedback.lang = 'es';
    feedback.hidden = true;
    document.body.appendChild(feedback);
    let remainingImpact = 0;
    let remainingReload = 0;
    let charge = capacity;
    let hits = 0;
    const equipped = () => isPlayerMode() && equipment.current() === 'pulse';

    function show(message: string) {
        feedback.textContent = `${message} · Impactos: ${hits} · Carga: ${charge}/${capacity}`;
    }
    show('Clic izquierdo para emitir un pulso');

    const emit = (event: MouseEvent) => {
        if (event.button !== 0 || event.defaultPrevented || !equipped() || !input.captured()) return;
        event.preventDefault();
        if (remainingReload > 0) return;
        if (charge === 0) {
            const key = bindingLabel(bindings.pulseReload);
            show(
                bindings.pulseReload
                    ? `Sin carga. Pulsa ${key} para recargar`
                    : 'Sin carga. Asigna Recargar en Controles'
            );
            return;
        }
        charge--;

        let hit = collisions.cast(camera.getPosition(), camera.forward, pulseReach);
        if (hit) {
            // A shoulder camera can see around a wall that still covers the player.
            origin.copy(character.getPosition());
            origin.y += pulseOriginHeight;
            direction.sub2(hit.position, origin);
            const distance = direction.length();
            if (distance > 0) {
                hit = collisions.cast(origin, direction.mulScalar(1 / distance), distance) ?? hit;
            }
        }
        impact.enabled = Boolean(hit);
        if (hit) {
            impact.setPosition(hit.position);
            remainingImpact = impactSeconds;
        }
        if (hit?.piece === target) {
            hits++;
            show('Acierto en la diana');
        } else show(hit ? 'Pulso bloqueado' : 'Pulso sin impacto');
    };

    const reload = (event: KeyboardEvent) => {
        if (
            event.code !== bindings.pulseReload ||
            event.defaultPrevented ||
            event.repeat ||
            event.ctrlKey ||
            event.altKey ||
            event.metaKey ||
            !equipped() ||
            !input.captured() ||
            remainingReload > 0 ||
            charge === capacity
        )
            return;
        event.preventDefault();
        remainingReload = reloadSeconds;
        show('Recargando…');
    };

    const update = (dt: number) => {
        const active = equipped();
        tool.enabled = active;
        feedback.hidden = !active;
        if (impact.enabled) {
            remainingImpact -= dt;
            if (remainingImpact <= 0 || !active) impact.enabled = false;
        }
        if (remainingReload > 0) {
            remainingReload = Math.max(0, remainingReload - dt);
            if (remainingReload === 0) {
                charge = capacity;
                show('Carga completa');
            }
        }
    };
    canvas.addEventListener('mousedown', emit);
    window.addEventListener('keydown', reload);
    app.on('update', update);
    app.once('destroy', () => {
        canvas.removeEventListener('mousedown', emit);
        window.removeEventListener('keydown', reload);
        app.off('update', update);
        feedback.remove();
        shell.destroy();
        core.destroy();
    });
}
