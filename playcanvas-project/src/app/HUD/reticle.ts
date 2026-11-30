import type { AppBase } from 'playcanvas';

export function createReticle(
    app: AppBase,
    canvas: HTMLCanvasElement,
    isPlayerMode: () => boolean
): void {
    const reticle = document.createElement('img');
    reticle.setAttribute('aria-hidden', 'true');
    reticle.alt = '';
    reticle.width = 8;
    reticle.height = 8;
    reticle.style.cssText =
        'position:fixed;left:50%;top:50%;width:8px;height:8px;transform:translate(-50%,-50%);pointer-events:none;z-index:9;';
    document.body.appendChild(reticle);
    let assetLoaded = false;
    const update = () => {
        reticle.hidden =
            !assetLoaded ||
            !isPlayerMode() ||
            document.pointerLockElement !== canvas ||
            document.body.classList.contains('settings-open');
    };
    update();
    if (import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
        void import('./player-hud-fortnite')
            .then(({ loadLocalFortniteReticle }) => loadLocalFortniteReticle())
            .then(async (url) => {
                if (!url || !reticle.isConnected) return;
                reticle.src = url;
                await reticle.decode();
                assetLoaded = true;
                update();
            })
            .catch((error: unknown) => console.warn('Could not load the local Fortnite reticle asset', error));
    }
    app.on('update', update);
    app.once('destroy', () => {
        app.off('update', update);
        reticle.remove();
    });
}
