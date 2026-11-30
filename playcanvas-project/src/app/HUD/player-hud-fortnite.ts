import './player-hud-fortnite.css';

const directory = './reference/local-fortnite-43.11/';
const assets = import.meta.glob<string>('./reference/local-fortnite-43.11/*.{png,ttf}', {
    query: '?url',
    import: 'default'
});

export async function loadLocalFortniteReticle(): Promise<string | undefined> {
    return assets[directory + 'reticle_dot.png']?.();
}

export async function applyLocalFortniteHud(hud: HTMLElement) {
    const sources = [
        'health.png',
        'shield.png',
        'sprint.png',
        'T-Icon-Pickaxes-GolfClub-Pickaxe.png',
        'BurbankBigRegular-Black.ttf',
        'burbanksmall-black.ttf'
    ];
    const urls = await Promise.all(sources.map((name) => assets[directory + name]?.()));
    if (urls.some((url) => !url)) return;
    const [health, shield, sprint, pickaxe, regular, small] = urls;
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
    await Promise.all([...images.map(({ image }) => image.decode()), ...fonts.map((font) => font.load())]);
    if (!hud.isConnected) return;
    for (const font of fonts) document.fonts.add(font);
    for (const { element, image } of images) element?.replaceWith(image);
    hud.classList.add('player-hud-fortnite');
}
