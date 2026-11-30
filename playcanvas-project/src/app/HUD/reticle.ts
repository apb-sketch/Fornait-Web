import type { AppBase } from 'playcanvas';

export function createReticle(app: AppBase, canvas: HTMLCanvasElement): void {
    const reticle = document.createElement('span');
    reticle.setAttribute('aria-hidden', 'true');
    reticle.style.cssText =
        'position:fixed;left:50%;top:50%;width:6px;height:6px;transform:translate(-50%,-50%);border-radius:50%;background:#fff;pointer-events:none;z-index:9;';
    document.body.appendChild(reticle);
    const update = () => {
        reticle.hidden = document.pointerLockElement !== canvas || document.body.classList.contains('settings-open');
    };
    update();
    app.on('update', update);
    app.once('destroy', () => {
        app.off('update', update);
        reticle.remove();
    });
}
