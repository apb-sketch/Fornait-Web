import type { AppBase } from 'playcanvas';
import { Entity, StandardMaterial, Vec3 } from 'playcanvas';

import type { BuildCollisions } from '../builds/build-collisions';
import type { EditInput } from '../builds/edit-mode/edit-input';

import type { EquipmentMode } from './equipment-mode';

const strokeSeconds = 0.32;
const contactSeconds = 0.11;
const reach = 2;

export function attachPretestStriker(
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
    const target = app.root.findByName('pretests-pickaxe-object');
    if (!hand || !(target instanceof Entity) || !target.render) {
        throw new Error('Pretests striker requires the hand joint and impact block');
    }
    const targetRender = target.render;
    const targetMaterial = targetRender.material;

    const shell = new StandardMaterial();
    shell.diffuse.fromString('#343d4e');
    shell.update();
    const cap = new StandardMaterial();
    cap.diffuse.fromString('#f0a148');
    cap.emissive.fromString('#7a4314');
    cap.update();

    const tool = new Entity('pretests-striker');
    tool.setLocalPosition(0.07, 0, 0);
    tool.setLocalScale(0.29, 0.13, 0.13);
    tool.addComponent('render', { type: 'box', material: shell });
    const piston = new Entity('pretests-striker-piston');
    piston.setLocalPosition(0.52, 0, 0);
    piston.setLocalScale(0.18, 1.18, 1.18);
    piston.addComponent('render', { type: 'box', material: cap });
    tool.addChild(piston);
    tool.enabled = false;
    hand.addChild(tool);

    const feedback = document.createElement('output');
    feedback.className = 'pretests-strike-feedback';
    feedback.lang = 'es';
    feedback.hidden = true;
    feedback.textContent = 'Clic izquierdo cerca del bloque para probar el golpe';
    document.body.appendChild(feedback);

    const canvas = app.graphicsDevice.canvas;
    const origin = new Vec3();
    const direction = new Vec3();
    const equipped = () => isPlayerMode() && equipment.current() === 'striker';
    let stroke = 0;
    let flash = 0;
    let hits = 0;

    function contact() {
        const sight = collisions.cast(camera.getPosition(), camera.forward, 6);
        let message = 'Golpe al aire';
        if (sight) {
            origin.copy(character.getPosition());
            origin.y += 1;
            direction.sub2(sight.position, origin);
            const distance = direction.length();
            if (distance > reach) message = 'Fuera de alcance';
            else if (distance > 0) {
                const hit = collisions.cast(origin, direction.mulScalar(1 / distance), reach);
                if (hit?.piece === target) {
                    hits++;
                    flash = 0.45;
                    targetRender.material = cap;
                    message = 'Impacto en el bloque';
                } else if (hit) message = 'Golpe bloqueado';
            }
        }
        feedback.textContent = `${message} · Impactos: ${hits}`;
    }

    function strike(event: MouseEvent) {
        if (event.button !== 0 || event.defaultPrevented || !equipped() || !input.captured() || stroke > 0) return;
        event.preventDefault();
        stroke = strokeSeconds;
    }

    function update(dt: number) {
        const active = equipped();
        tool.enabled = active;
        feedback.hidden = !active;
        if (!active || !input.captured()) stroke = 0;
        if (stroke > 0) {
            const elapsed = strokeSeconds - stroke;
            stroke = Math.max(0, stroke - dt);
            if (elapsed < contactSeconds && strokeSeconds - stroke >= contactSeconds) contact();
        }
        const elapsed = strokeSeconds - stroke;
        const extension = Math.max(0, Math.min(elapsed / contactSeconds, stroke / (strokeSeconds - contactSeconds)));
        piston.setLocalPosition(0.52 + 0.38 * extension, 0, 0);
        if (flash > 0) {
            flash = Math.max(0, flash - dt);
            if (flash === 0) targetRender.material = targetMaterial;
        }
    }

    canvas.addEventListener('mousedown', strike);
    app.on('update', update);
    app.once('destroy', () => {
        canvas.removeEventListener('mousedown', strike);
        app.off('update', update);
        feedback.remove();
        shell.destroy();
        cap.destroy();
    });
}
