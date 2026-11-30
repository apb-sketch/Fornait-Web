import type { AppBase, Asset, ContainerResource } from 'playcanvas';
import { Color, Entity } from 'playcanvas';

import { attachAnimationLayers, loadAnimationPack } from '../animations/animation-pack';
import { createCharacterAnimationController } from '../animations/character-animation';
import danceUrl from '../animations/emotes/caderas-fiesteras/dance.glb?url';
import { createBuildCollisions } from '../builds/build-collisions';
import { createEditInput } from '../builds/edit-mode/edit-input';
import { enableCameraMovement } from '../camera/camera';
import { configureEnvironment } from '../entorno/entorno';
import { createMap } from '../entorno/map/map';
import { createFpsCounter } from '../HUD/fps';
import { createReticle } from '../HUD/reticle';
import { createSettings } from '../HUD/settings';
import { enableEquipmentMode } from '../player/equipment-mode';
import { followCharacterRig } from '../skins/character-rig';
import accessoryUrl from '../skins/F_MED_ShoneStays/accessory.glb?url';
import bodyUrl from '../skins/F_MED_ShoneStays/body.glb?url';
import headUrl from '../skins/F_MED_ShoneStays/head.glb?url';

import { createBuildGallery } from './build-gallery';

function loadContainer(app: AppBase, name: string, url: string): Promise<ContainerResource> {
    return new Promise((resolve, reject) => {
        app.assets.loadFromUrl(url, 'container', (error: string | null, asset?: Asset) => {
            if (error || !asset?.resource) {
                reject(new Error(`Could not load ${name}: ${error ?? 'missing resource'}`));
                return;
            }
            resolve(asset.resource as ContainerResource);
        });
    });
}

async function loadPart(app: AppBase, name: string, url: string): Promise<Entity> {
    const resource = await loadContainer(app, name, url);
    const entity = resource.instantiateRenderEntity() as Entity;
    entity.name = name;
    return entity;
}

function enableShadowCasting(entity: Entity): void {
    if (entity.render) entity.render.castShadows = true;
    for (const child of entity.children) enableShadowCasting(child as Entity);
}

export async function createScene(app: AppBase, canvas: HTMLCanvasElement): Promise<void> {
    createFpsCounter(app);
    createReticle(app, canvas);
    const camera = new Entity('camera');
    camera.addComponent('camera', { clearColor: new Color(0.54, 0.69, 0.82), farClip: 1000 });
    camera.setPosition(0, 1.5, 3.6);
    camera.setEulerAngles(-7, 0, 0);
    app.root.addChild(camera);
    createMap(app);

    const character = new Entity('character');
    app.root.addChild(character);
    configureEnvironment(app, character);
    let animation: ReturnType<typeof createCharacterAnimationController> | undefined = undefined;
    const groundHeight = app.root.findByName('ground')!.getPosition().y;
    const collisions = await createBuildCollisions(app, character, groundHeight);
    const input = createEditInput(app, camera, collisions);
    const controls = enableCameraMovement(app, camera, character, canvas, collisions, (x, z, air) => {
        animation?.setLocomotion(x, z, air);
    });
    const equipment = enableEquipmentMode(app, controls.isPlayerMode, input);
    const settings = createSettings(app, canvas, controls, () => animation?.playDance());

    const galleryReady = createBuildGallery(
        app,
        camera,
        character,
        controls.isPlayerMode,
        collisions,
        input,
        equipment,
        loadContainer
    ).catch((error: unknown) => {
        console.error('Could not create the build gallery', error);
    });
    const [bodyResource, danceResource, head, accessory, pack] = await Promise.all([
        loadContainer(app, 'body', bodyUrl),
        loadContainer(app, 'dance', danceUrl),
        loadPart(app, 'head', headUrl),
        loadPart(app, 'accessory', accessoryUrl),
        loadAnimationPack((name, url) => loadContainer(app, name, url)).catch((error: unknown) => {
            console.error('Could not load the animation pack', error);
        })
    ]);
    const body = bodyResource.instantiateRenderEntity() as Entity;
    const authoredRootName = body.name;
    body.name = 'body';
    const parts = [body, head, accessory];
    for (const part of parts) {
        enableShadowCasting(part);
        character.addChild(part);
    }
    followCharacterRig(app, body, [head, accessory]);
    let layers: ReturnType<typeof attachAnimationLayers> | undefined;
    if (pack) {
        try {
            layers = attachAnimationLayers(app, body, authoredRootName, pack);
        } catch (error) {
            console.error('Could not bind the animation pack', error);
        }
    }
    animation = createCharacterAnimationController(
        app,
        body,
        bodyResource,
        danceResource,
        equipment.current,
        controls.isPlayerMode,
        layers
    );
    settings.enableDance();
    await galleryReady;
}
