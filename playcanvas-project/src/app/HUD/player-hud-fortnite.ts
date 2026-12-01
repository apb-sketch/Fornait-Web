import './player-hud-fortnite.css';

const directory = './reference/local-fortnite-43.11/';
const assets = import.meta.glob<string>('./reference/local-fortnite-43.11/*.{png,ttf}', {
    query: '?url',
    import: 'default'
});

const buildItems = {
    wall: ['T_BuildMode_Prefab_Wall_128.png', 'T_BuildMode_Prefab_Wall_Inactive_128.png'],
    floor: ['T_BuildMode_Prefab_Floor_128.png', 'T_BuildMode_Prefab_Floor_Inactive_128.png'],
    ramp: ['T_BuildMode_Prefab_Stair_128.png', 'T_BuildMode_Prefab_Stair_Inactive_128.png'],
    cone: ['T_BuildMode_Prefab_Ceiling_128.png', 'T_BuildMode_Prefab_Ceiling_Inactive_128.png']
} as const;

export async function applyLocalFortniteHud(hud: HTMLElement) {
    const sources = [
        'health.png',
        'shield.png',
        'sprint.png',
        'T-Icon-Pickaxes-GolfClub-Pickaxe.png',
        'BurbankBigRegular-Black.ttf',
        'burbanksmall-black.ttf'
    ];
    const urls = await Promise.all([
        ...sources.map((name) => assets[directory + name]?.()),
        ...Object.values(buildItems).flatMap((names) => names.map((name) => assets[directory + name]?.()))
    ]);
    if (urls.some((url) => !url)) throw new Error('A required local Fortnite HUD asset is missing');
    const [health, shield, sprint, pickaxe, regular, small, ...buildIconUrls] = urls;
    const replacements = [
        ['.player-hud-health svg', health],
        ['.player-hud-shield svg', shield],
        ['.player-hud-energy svg', sprint],
        ['[data-item="pickaxe"] svg', pickaxe]
    ] as const;
    const images = replacements.map(([selector, url]) => {
        const element = hud.querySelector(selector);
        const image = new Image();
        image.className = 'player-hud-imported-icon';
        image.alt = '';
        image.src = url!;
        return { element, image };
    });
    const fonts = [
        new FontFace('Local HUD Burbank', `url("${regular}")`),
        new FontFace('Local HUD Burbank Small', `url("${small}")`)
    ];
    await Promise.all([
        ...images.map(({ image }) => image.decode()),
        ...buildIconUrls.map((url) => {
            const image = new Image();
            image.src = url!;
            return image.decode();
        }),
        ...fonts.map((font) => font.load())
    ]);
    if (!hud.isConnected) return;
    for (const font of fonts) document.fonts.add(font);
    for (const { element, image } of images) element?.replaceWith(image);
    const originalIcons = new Map<string, { active: string; inactive: string; image: HTMLImageElement }>();
    let iconIndex = 0;
    for (const item of Object.keys(buildItems) as (keyof typeof buildItems)[]) {
        const active = buildIconUrls[iconIndex++];
        const inactive = buildIconUrls[iconIndex++];
        const element = hud.querySelector<SVGElement>(`[data-item="${item}"] svg`);
        const image = new Image();
        image.className = 'player-hud-imported-icon';
        image.alt = '';
        image.src = inactive!;
        image.dataset.originalBuildItem = item;
        if (element) element.replaceWith(image);
        originalIcons.set(item, { active: active!, inactive: inactive!, image });
    }
    hud.classList.add('player-hud-fortnite');
    hud.classList.remove('player-hud-source-loading');
    return (selected: string) => {
        for (const [item, value] of originalIcons) {
            const source = selected === item ? value.active : value.inactive;
            if (value.image.src !== source) value.image.src = source;
        }
    };
}
