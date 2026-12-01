import type { AppBase, ContainerResource, Material, Texture } from 'playcanvas';
import {
    Asset,
    BLEND_NORMAL,
    BoundingBox,
    Color,
    Entity,
    SEMANTIC_POSITION,
    SEMANTIC_TEXCOORD0,
    SHADERLANGUAGE_GLSL,
    ShaderChunks,
    ShaderMaterial,
    StandardMaterial
} from 'playcanvas';

import type { BuildCollisions } from '../builds/build-collisions';
import { baseBuildMesh, enableBuildPlacement } from '../builds/build-placement';
import type { BuildKind } from '../builds/build-placement';
import { androidBuild, createAndroidGridStudy } from '../builds/edit-mode/android-grid-study';
import blueTileTextureUrl from '../builds/edit-mode/BlueprintTest1.png?url';
import selectedTileTextureUrl from '../builds/edit-mode/BlueprintTestX.png?url';
import { collisionStudyNames, createCollisionWire } from '../builds/edit-mode/collision-study';
import type { EditInput } from '../builds/edit-mode/edit-input';
import arrowTextureUrl from '../builds/edit-mode/GroundArrowHighlight.png?url';
import plainSideTextureUrl from '../builds/edit-mode/GroundArrowPatternGrid.png?url';
import { createHorizontalEditor } from '../builds/edit-mode/horizontal-edit';
import editSources from '../builds/edit-mode/provenance.json';
import rampArrowUrl from '../builds/edit-mode/fortnite-43.11/S_Blueprint_Stairs_Center_New.glb?url';
import rampTileUrl from '../builds/edit-mode/fortnite-43.11/S_Blueprint_Stairs_Corner.glb?url';
import floorTileUrl from '../builds/edit-mode/fortnite-43.11/S_BlueprintSlab_Floor.glb?url';
import { createEditableRamp } from '../builds/edit-mode/structure-edit-study';
import structureMaterials from '../builds/edit-mode/structure-material-evidence.json';
import { manualWallEditAudit, projectGallery } from '../builds/provenance.json';
import tileModelUrl from '../builds/edit-mode/fortnite-43.11/S_BlueprintSlab_Wall.glb?url';
import shaderSources from '../builds/reference/shader-evidence/provenance.json';
import { addDoorLeaf } from '../builds/wood/door-leaf';
import { manualEditWoodPreview } from '../builds/wood/provenance.json';
import woodDiffuseUrl from '../builds/wood/T_PBW_W1_D.png?url';
import doorDiffuseUrl from '../builds/wood/T_PBW_W1_Door_D.png?url';
import woodNormalUrl from '../builds/wood/T_PBW_W1_N.png?url';
import woodMasksUrl from '../builds/wood/T_PBW_W1_S.png?url';
import { bindingLabel, bindings } from '../mechanics/keys/defaults';
import { createEditableWall } from '../mechanics/wall-edit/wall-edit';
import type { EquipmentMode } from '../player/equipment-mode';

import './build-gallery.css';

const woodModels = import.meta.glob<string>('../builds/wood/PBW_W1_*.glb', {
    eager: true,
    import: 'default',
    query: '?url'
});
const fortnite4311WoodModels = import.meta.glob<string>('../builds/wood/fortnite-43.11/PBW_W1_*.glb', {
    eager: true,
    import: 'default',
    query: '?url'
});
const woodModelUrls = new Map<string, string>(
    Object.entries(woodModels).map(([path, url]) => [
        path.slice('../builds/wood/PBW_W1_'.length, -'.glb'.length),
        url
    ])
);
for (const [path, url] of Object.entries(fortnite4311WoodModels)) {
    const name = path.slice('../builds/wood/fortnite-43.11/PBW_W1_'.length, -'.glb'.length);
    woodModelUrls.set(name, url);
}
const { featuredPieces, columns, rowSpacing, columnSpacing, firstRowZ, firstColumnX, detailsMinCameraX } =
    projectGallery;

type LoadContainer = (app: AppBase, name: string, url: string) => Promise<ContainerResource>;

function loadTexture(app: AppBase, name: string, url: string, srgb: boolean): Promise<Texture> {
    const asset = new Asset(name, 'texture', { url }, { srgb, flipY: false });
    app.assets.add(asset);
    return new Promise((resolve, reject) => {
        asset.once('load', () => resolve(asset.resource as Texture));
        asset.once('error', (error: unknown) => reject(new Error(`Could not load ${name}`, { cause: error })));
        app.assets.load(asset);
    });
}

function createTileMaterial(texture: Texture, isSelected = false, opacity = 1, arrowTint?: number[]): ShaderMaterial {
    const defaults = editSources.entries.find((entry) => entry.file === 'MGreen.uasset')?.versionEvidence
        ?.compiledSm6Defaults;
    const colorStage = shaderSources.entries.find((entry) => entry.versionEvidence.index === 16450)?.versionEvidence
        .derivedShaderEvidence;
    if (!defaults?.BlueColor || !defaults.SelectionColor || !colorStage?.luminanceWeights) {
        throw new Error('Missing MGreen SM6 color evidence');
    }
    const { R, G, B } = defaults.BlueColor;
    const tint = defaults.SelectionColor;
    const material = new ShaderMaterial({
        uniqueName: 'BuildGalleryMGreenColor',
        attributes: { vertex_position: SEMANTIC_POSITION, vertex_texCoord0: SEMANTIC_TEXCOORD0 },
        vertexGLSL: /* glsl */ `
            attribute vec3 vertex_position;
            attribute vec2 vertex_texCoord0;
            uniform mat4 matrix_model;
            uniform mat4 matrix_viewProjection;
            varying vec2 tileUv;

            void main(void) {
                tileUv = vertex_texCoord0;
                gl_Position = matrix_viewProjection * matrix_model * vec4(vertex_position, 1.0);
            }
        `,
        fragmentGLSL: /* glsl */ `
            #include "gammaPS"
            varying vec2 tileUv;
            uniform sampler2D texture_tile;
            uniform vec3 blueColor;
            uniform vec3 luminanceWeights;
            uniform float desaturationFactor;
            uniform vec4 selectionColor;
            uniform vec4 arrowTint;
            uniform float tileOpacity;

            void main(void) {
                vec4 tile = texture2D(texture_tile, tileUv);
                float r = tile.r;
                vec3 color = mix(blueColor, vec3(0.5), r * r);
                vec3 desaturated = mix(color, vec3(dot(color, luminanceWeights)), desaturationFactor);
                vec3 tinted = mix(2.0 * desaturated, selectionColor.rgb, selectionColor.a);
                float arrowLight = dot(arrowTint.rgb, luminanceWeights) * arrowTint.a * tile.g;
                vec3 result = tinted + (vec3(1.0) - clamp(tinted, 0.0, 1.0)) * arrowLight;
                gl_FragColor = vec4(gammaCorrectOutput(result), tileOpacity);
            }
        `
    });
    material.name = `MGreen · ${texture.name}`;
    material.setParameter('texture_tile', texture);
    material.setParameter('blueColor', [R, G, B]);
    material.setParameter('luminanceWeights', colorStage.luminanceWeights);
    material.setParameter('desaturationFactor', Math.min(1, Math.max(0, Number(isSelected) + defaults.isblinkingSign)));
    material.setParameter('selectionColor', [tint.R, tint.G, tint.B, tint.A]);
    material.setParameter('tileOpacity', opacity);
    material.setParameter('arrowTint', arrowTint ?? [0, 0, 0, 0]);
    if (opacity < 1) {
        material.blendType = BLEND_NORMAL;
        material.depthTest = false;
        material.depthWrite = false;
    }
    return material;
}

function placePiece(
    parent: Entity,
    name: string,
    resource: ContainerResource,
    x: number,
    z: number,
    material: Material
): Entity {
    const model = resource.instantiateRenderEntity();
    const bounds = new BoundingBox();
    let first = true;
    for (const render of model.findComponents('render')) {
        render.castShadows = false;
        for (const mesh of render.meshInstances) {
            mesh.material = material;
            if (first) bounds.copy(mesh.aabb);
            else bounds.add(mesh.aabb);
            first = false;
        }
    }
    if (first) throw new Error(`No renderable meshes in ${name}`);

    // Center the display footprint and align its lowest vertex with the viewer floor.
    const stand = new Entity(name);
    stand.setPosition(x - bounds.center.x, -bounds.getMin().y, z - bounds.center.z);
    stand.addChild(model);
    parent.addChild(stand);
    return stand;
}

function createGuide(app: AppBase, camera: Entity, isPlayerMode: () => boolean, equipment: EquipmentMode) {
    const guide = document.createElement('aside');
    guide.className = 'build-gallery-guide';
    guide.setAttribute('aria-label', 'Muestra de construcción');
    guide.innerHTML = `
        <div class="build-gallery-direction"><span>← Pared editable</span><span>Galería →</span></div>
        <p><kbd data-bind="edit"></kbd> para editar · mantén <kbd data-bind="select"></kbd> para seleccionar · <kbd data-bind="reset"></kbd> para reiniciar</p>
        <p class="build-gallery-controls" hidden>POV · <kbd data-bind="wall"></kbd> pared · <kbd data-bind="ramp"></kbd> rampa · <kbd data-bind="cone"></kbd> cono · <kbd data-bind="floor"></kbd> suelo</p>
        <p class="build-gallery-equipment" hidden><kbd data-bind="buildMode"></kbd> modo de construcción · <kbd data-bind="pickaxe"></kbd> seleccionar pico</p>
        <p class="build-gallery-mode" role="status" hidden></p>
        <p><kbd data-bind="hitboxes"></kbd> muestra u oculta las hitboxes de la galería</p>
        <p>A la izquierda · suelo, cono y rampa</p>
        <div class="build-gallery-details" hidden>
            <strong class="build-gallery-count"></strong>
            <p>Madera · difuso, normal, metalicidad y rugosidad</p>
            <p class="build-gallery-android"></p>
            <p>Clic o <kbd>1</kbd>–<kbd>9</kbd> selecciona · <kbd>R</kbd> reinicia · <kbd>P</kbd> oculta o muestra la cuadrícula</p>
            <div class="build-gallery-pulse">
                <span class="build-gallery-alpha" aria-hidden="true"></span>
                <span>Madera translúcida · 2 s</span>
            </div>
            <p class="build-gallery-gap"></p>
        </div>
    `;
    document.body.appendChild(guide);
    const direction = guide.querySelector<HTMLDivElement>('.build-gallery-direction')!;
    const details = guide.querySelector<HTMLDivElement>('.build-gallery-details')!;
    const hints = [...guide.querySelectorAll<HTMLElement>('[data-bind]')].map((hint) => ({
        hint,
        action: hint.dataset.bind as keyof typeof bindings
    }));
    const controls = guide.querySelector<HTMLElement>('.build-gallery-controls')!;
    const equipmentHint = guide.querySelector<HTMLElement>('.build-gallery-equipment')!;
    const modeHint = guide.querySelector<HTMLElement>('.build-gallery-mode')!;
    const count = guide.querySelector<HTMLElement>('.build-gallery-count')!;
    const alpha = guide.querySelector<HTMLSpanElement>('.build-gallery-alpha')!;
    const gap = guide.querySelector<HTMLParagraphElement>('.build-gallery-gap')!;
    const android = guide.querySelector<HTMLParagraphElement>('.build-gallery-android')!;
    const [, version, , changelist, platform] = androidBuild.split('-');
    android.textContent = `Muestra técnica 3×3 · ${platform} ${version} · CL ${changelist} · recursos de PC`;
    const modeLabels = {
        none: '',
        build: 'Modo de construcción',
        edit: 'Editando estructura',
        pickaxe: 'Pico seleccionado',
        pulse: 'Emisor seleccionado',
        striker: 'Percutor seleccionado'
    };
    const visualGaps = manualWallEditAudit.missingWindowsEvidence
        .filter(({ priority }) => priority === 'visual')
        .map(({ label }) => label);
    gap.hidden = visualGaps.length === 0;
    gap.textContent = `Pendiente en Windows 43.10 · ${visualGaps.join(' · ')}`;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const { alphaMean, alphaAmplitude, angularFrequencyRadiansPerSecond, periodSeconds } =
        manualEditWoodPreview.ordinaryMaterialShaderOutput;
    let time = 0;
    const update = (dt: number) => {
        guide.hidden = isPlayerMode();
        const nearGallery = camera.getPosition().x >= detailsMinCameraX;
        controls.hidden = equipmentHint.hidden = !isPlayerMode();
        const mode = equipment.current();
        const status =
            modeLabels[mode as keyof typeof modeLabels] ??
            (['wall', 'floor', 'ramp', 'cone'].includes(mode) ? 'Modo de construcción' : '');
        modeHint.hidden = !isPlayerMode() || mode === 'none' || !status;
        if (modeHint.textContent !== status) modeHint.textContent = status;
        for (const { hint, action } of hints) {
            const label = bindingLabel(bindings[action]);
            if (hint.textContent !== label) hint.textContent = label;
        }
        direction.hidden = nearGallery;
        details.hidden = !nearGallery;
        if (nearGallery && !reduceMotion.matches) {
            time = (time + dt) % periodSeconds;
            const opacity = alphaMean + alphaAmplitude * Math.sin(angularFrequencyRadiansPerSecond * time);
            alpha.style.setProperty('--pulse-alpha', String(opacity));
        } else {
            alpha.style.removeProperty('--pulse-alpha');
        }
    };
    app.once('destroy', () => {
        app.off('update', update);
        guide.remove();
    });
    return {
        ready(pieceCount: number) {
            count.textContent = `${pieceCount} piezas de madera`;
            app.on('update', update);
            update(0);
        },
        failed() {
            direction.textContent = 'La muestra de construcción no se pudo cargar.';
        }
    };
}

export async function createBuildGallery(
    app: AppBase,
    camera: Entity,
    player: Entity,
    isPlayerMode: () => boolean,
    collisions: BuildCollisions,
    input: EditInput,
    equipment: EquipmentMode,
    loadContainer: LoadContainer
): Promise<void> {
    const guide = createGuide(app, camera, isPlayerMode, equipment);
    const gallery = new Entity('build-gallery');
    gallery.setPosition(0, app.root.findByName('ground')?.getPosition().y ?? 0, 0);
    try {
        const order = new Map(featuredPieces.map((name, index) => [name, index]));
        const models = Array.from(woodModelUrls, ([name, url]) => ({ name, url }))
            .sort((a, b) => {
                const aIndex = order.get(a.name) ?? featuredPieces.length;
                const bIndex = order.get(b.name) ?? featuredPieces.length;
                return aIndex - bIndex || a.name.localeCompare(b.name);
            });
        const [
            tile,
            blueTileTexture,
            selectedTileTexture,
            woodDiffuse,
            woodNormal,
            woodMasks,
            wood,
            floorTile,
            rampTile,
            rampArrow,
            arrowTexture,
            plainSideTexture,
            doorDiffuse
        ] = await Promise.all([
            loadContainer(app, 'S_BlueprintSlab_Wall', tileModelUrl),
            loadTexture(app, 'BlueprintTest1', blueTileTextureUrl, true),
            loadTexture(app, 'BlueprintTestX', selectedTileTextureUrl, true),
            loadTexture(app, 'T_PBW_W1_D', woodDiffuseUrl, true),
            loadTexture(app, 'T_PBW_W1_N', woodNormalUrl, false),
            loadTexture(app, 'T_PBW_W1_S', woodMasksUrl, false),
            Promise.all(models.map(({ name, url }) => loadContainer(app, `PBW_W1_${name}`, url))),
            loadContainer(app, 'S_BlueprintSlab_Floor', floorTileUrl),
            loadContainer(app, 'S_Blueprint_Stairs_Corner', rampTileUrl),
            loadContainer(app, 'S_Blueprint_Stairs_Center_New', rampArrowUrl),
            loadTexture(app, 'GroundArrowHighlight', arrowTextureUrl, true),
            loadTexture(app, 'GroundArrowPatternGrid', plainSideTextureUrl, true),
            loadTexture(app, 'T_PBW_W1_Door_D', doorDiffuseUrl, true)
        ]);

        const exportedWoodMaterial = wood[0]?.materials?.[0]?.resource;
        if (!(exportedWoodMaterial instanceof StandardMaterial)) throw new Error('Missing exported wood material');
        const woodMaterial = exportedWoodMaterial.clone();
        // The glTF importer tints with COLOR_0. Keep the viewer on the verified texture stages.
        woodMaterial.diffuseVertexColor = false;
        woodMaterial.specularVertexColor = false;
        woodMaterial.diffuseMap = woodDiffuse;
        woodMaterial.normalMap = woodNormal;
        const woodStage = shaderSources.entries.find((entry) => entry.versionEvidence.index === 6908)?.versionEvidence
            .derivedShaderEvidence;
        if (!woodStage?.roughness || !woodStage.metalness) throw new Error('Missing Wood_lvl1_Static shader evidence');
        woodMaterial.useMetalness = true;
        woodMaterial.metalness = 1;
        woodMaterial.metalnessMap = woodMasks;
        woodMaterial.metalnessMapChannel = woodStage.metalness.channel;
        woodMaterial.glossMap = woodMasks;
        woodMaterial.glossMapChannel = woodStage.roughness.channel;
        woodMaterial.setParameter('woodRoughnessRange', [woodStage.roughness.minimum, woodStage.roughness.maximum]);
        woodMaterial.shaderChunks.glsl.set(
            'glossPS',
            /* glsl */ `
            uniform vec2 woodRoughnessRange;

            void getGlossiness() {
                float mask = texture2DBias({STD_GLOSS_TEXTURE_NAME}, {STD_GLOSS_TEXTURE_UV}, {STD_TEXTURE_BIAS}).{STD_GLOSS_TEXTURE_CHANNEL};
                dGlossiness = 1.0 - mix(woodRoughnessRange.x, woodRoughnessRange.y, mask);
            }
        `
        );
        const chunks = woodMaterial.getShaderChunks(SHADERLANGUAGE_GLSL);
        woodMaterial.shaderChunksVersion = '2.24';
        const combine = ShaderChunks.get(app.graphicsDevice, SHADERLANGUAGE_GLSL).get('combinePS');
        if (!combine) throw new Error('Missing PlayCanvas color-combine shader');
        // The gallery has no reflection environment. Use its existing ambient light for the metallic response.
        chunks.set(
            'combinePS',
            combine.replace(
                'ret += dSpecularLight;',
                `
            ret += dSpecularLight;
            #if defined(LIT_METALNESS) && !defined(LIT_REFLECTIONS)
                ret += light_globalAmbient * litArgs_specularity * litArgs_metalness;
            #endif
        `
            )
        );
        woodMaterial.update();
        const door = wood[models.findIndex(({ name }) => name === 'Door')];
        if (!door) throw new Error('Missing wood door leaf');
        const doorMaterial = woodMaterial.clone();
        doorMaterial.name = 'Wood_lvl1_Door_Static viewer';
        doorMaterial.diffuseMap = doorDiffuse;
        const doorScalars = new Map(
            structureMaterials.door.serializedProperties.ScalarParameterValues.map(
                ({ ParameterInfo, ParameterValue }) => [ParameterInfo.Name, ParameterValue]
            )
        );
        doorMaterial.setParameter('woodRoughnessRange', [
            doorScalars.get('SpecRoughnessMin')!,
            doorScalars.get('SpecRoughnessMax')!
        ]);
        doorMaterial.update();
        const blueTileMaterial = createTileMaterial(blueTileTexture);
        const selectedTileMaterial = createTileMaterial(selectedTileTexture, true);
        app.once('destroy', () => {
            selectedTileMaterial.destroy();
            blueTileMaterial.destroy();
            woodMaterial.destroy();
            doorMaterial.destroy();
        });

        const wireMaterial = new StandardMaterial();
        wireMaterial.useLighting = false;
        wireMaterial.emissive = new Color(0.15, 0.9, 1);
        wireMaterial.blendType = BLEND_NORMAL;
        wireMaterial.depthTest = false;
        wireMaterial.depthWrite = false;
        wireMaterial.update();
        const galleryHitboxes: Entity[] = [];
        for (const [index, { name }] of models.entries()) {
            const x = firstColumnX + (index % columns) * columnSpacing;
            const z = firstRowZ - Math.floor(index / columns) * rowSpacing;
            const stand = placePiece(
                gallery,
                `PBW_W1_${name}`,
                wood[index],
                x,
                z,
                name === 'Door' ? doorMaterial : woodMaterial
            );
            const leaf = addDoorLeaf(stand, name, door, doorMaterial);
            const leafWire = leaf && createCollisionWire(app, 'Door', wireMaterial);
            if (leaf && leafWire) {
                leafWire.enabled = false;
                leaf.addChild(leafWire);
                galleryHitboxes.push(leafWire);
            }
            const wire = createCollisionWire(app, name, wireMaterial);
            if (wire) {
                wire.enabled = false;
                stand.addChild(wire);
                galleryHitboxes.push(wire);
            }
        }
        const woodByName = new Map(models.map(({ name }, index) => [name, wood[index]]));
        const selectionSamples = new Entity('selection-state-samples');
        selectionSamples.setLocalPosition(projectGallery.blueTileX, 0.9, firstRowZ + 2);
        gallery.addChild(selectionSamples);
        placePiece(selectionSamples, 'Casilla azul', tile, -0.95, 0, blueTileMaterial);
        placePiece(selectionSamples, 'Casilla gris', tile, 0.95, 0, selectedTileMaterial);
        const cone = wood[models.findIndex(({ name }) => name === 'RoofC')];
        const ramp = wood[models.findIndex(({ name }) => name === 'StairW')];
        const floor = wood[models.findIndex(({ name }) => name === 'Floor')];
        if (!floor || !cone || !ramp) throw new Error('Missing base building models');
        const z = firstRowZ - projectGallery.rowSpacing / 2;
        const floorStudy = placePiece(gallery, 'Suelo · estudio de edición', floor, -11.5, z, woodMaterial);
        const coneStudy = placePiece(gallery, 'Cono · estudio de edición', cone, -18, z, woodMaterial);
        const rampStudy = placePiece(gallery, 'Rampa editable', ramp, -24.5, z, woodMaterial);
        const studyBlue = createTileMaterial(blueTileTexture, false, 0.66);
        const studyGray = createTileMaterial(selectedTileTexture, true, 0.66);
        const rampGray = createTileMaterial(blueTileTexture, true, 0.66);
        const arrowDefaults = structureMaterials.rampArrow.serializedProperties;
        const arrowOpacity = arrowDefaults.ScalarParameterValues.find(
            ({ ParameterInfo }) => ParameterInfo.Name === 'Opacity'
        )!.ParameterValue;
        const arrowColor = arrowDefaults.VectorParameterValues.find(
            ({ ParameterInfo }) => ParameterInfo.Name === 'DirectionalArrowColor'
        )!.ParameterValue;
        const arrowTint = [arrowColor.R, arrowColor.G, arrowColor.B, 1];
        const arrowBlue = createTileMaterial(arrowTexture, false, arrowOpacity, arrowTint);
        const arrowGray = createTileMaterial(arrowTexture, true, arrowOpacity, arrowTint);
        const sideBlue = createTileMaterial(plainSideTexture, false, arrowOpacity);
        const sideGray = createTileMaterial(plainSideTexture, true, arrowOpacity);
        const horizontalAssets = {
            models: woodByName,
            tile: floorTile,
            wood: woodMaterial,
            blue: studyBlue,
            selected: studyGray
        };
        createHorizontalEditor(camera, floorStudy, 'floor', input, horizontalAssets);
        createHorizontalEditor(camera, coneStudy, 'cone', input, horizontalAssets);
        const rampAssets = {
            models: woodByName,
            wood: woodMaterial,
            corner: rampTile,
            arrow: rampArrow,
            blue: studyBlue,
            gray: rampGray,
            arrowBlue,
            arrowGray,
            sideBlue,
            sideGray
        };
        createEditableRamp(camera, rampStudy, input, rampAssets);
        const wallAssets = {
            tile,
            walls: woodByName,
            door,
            doorMaterial,
            blue: blueTileMaterial,
            selected: selectedTileMaterial,
            wood: woodMaterial
        };
        app.once('destroy', () => {
            studyBlue.destroy();
            studyGray.destroy();
            rampGray.destroy();
            arrowBlue.destroy();
            arrowGray.destroy();
            sideBlue.destroy();
            sideGray.destroy();
        });
        function createEditor(kind: BuildKind, root: Entity) {
            if (kind === 'wall') {
                createEditableWall(root, input, wallAssets);
                return;
            }
            const base = woodByName.get(baseBuildMesh[kind])!.instantiateRenderEntity({ castShadows: false });
            root.addChild(base);
            if (kind === 'ramp') createEditableRamp(camera, root, input, rampAssets);
            else createHorizontalEditor(camera, root, kind, input, horizontalAssets);
        }
        const collisionSamples = new Entity('variant-collision-samples');
        const galleryModelNames = new Set(models.map(({ name }) => name));
        const missingModels = collisionStudyNames.filter((name) => !galleryModelNames.has(name));
        for (const [index, name] of missingModels.entries()) {
            const wire = createCollisionWire(app, name, wireMaterial);
            const bounds = wire?.render?.meshInstances[0]?.aabb;
            if (!wire || !bounds) continue;
            const x = firstColumnX + (index % columns) * columnSpacing;
            const z = firstRowZ + (Math.floor(index / columns) + 1) * rowSpacing;
            wire.setLocalPosition(x - bounds.center.x, -bounds.getMin().y, z - bounds.center.z);
            collisionSamples.addChild(wire);
        }
        collisionSamples.enabled = false;
        gallery.addChild(collisionSamples);
        galleryHitboxes.push(collisionSamples);
        const toggleHitboxes = (event: KeyboardEvent) => {
            if (
                event.code !== bindings.hitboxes ||
                event.defaultPrevented ||
                event.repeat ||
                event.ctrlKey ||
                event.metaKey ||
                event.altKey ||
                document.body.classList.contains('settings-open')
            )
                return;
            for (const wire of galleryHitboxes) wire.enabled = !wire.enabled;
        };
        window.addEventListener('keydown', toggleHitboxes);
        app.once('destroy', () => {
            window.removeEventListener('keydown', toggleHitboxes);
            wireMaterial.destroy();
        });
        app.root.addChild(gallery);
        const solidWall = wood[models.findIndex(({ name }) => name === 'Solid')];
        if (!solidWall) throw new Error('Missing PBW_W1_Solid gallery export');
        createAndroidGridStudy(app, camera, gallery, {
            tile,
            wall: solidWall,
            blue: blueTileMaterial,
            selected: selectedTileMaterial,
            wood: woodMaterial
        });
        const wall = new Entity('editable-wood-wall');
        wall.setLocalPosition(-projectGallery.blueTileX * 1.5, 0, firstRowZ - projectGallery.rowSpacing / 2);
        gallery.addChild(wall);
        createEditor('wall', wall);
        // Windows 43.11 player-placement dimensions are unavailable; keep the runtime gate closed.
        enableBuildPlacement(
            app,
            camera,
            player,
            isPlayerMode,
            collisions,
            input,
            createEditor,
            equipment.enterBuildMode,
            undefined
        );
        guide.ready(models.length);
    } catch (error) {
        gallery.destroy();
        guide.failed();
        throw error;
    }
}
