import type { AppBase } from 'playcanvas';

/** Adds opt-in render-loop diagnostics without changing the normal game HUD. */
export function createRenderDiagnostics(app: AppBase, canvas: HTMLCanvasElement): void {
    if (new URLSearchParams(window.location.search).get('renderDiagnostics') !== '1') return;

    const panel = document.createElement('pre');
    panel.dataset.renderDiagnostics = 'true';
    panel.setAttribute('role', 'status');
    panel.setAttribute('aria-label', 'Render diagnostics');
    Object.assign(panel.style, {
        position: 'fixed',
        right: '8px',
        bottom: '8px',
        zIndex: '2147483647',
        margin: '0',
        padding: '8px 10px',
        color: '#eaf2ff',
        background: 'rgba(7, 12, 24, 0.88)',
        border: '1px solid rgba(151, 185, 225, 0.55)',
        borderRadius: '4px',
        font: '12px/1.45 monospace',
        whiteSpace: 'pre',
        pointerEvents: 'none'
    });
    document.body.appendChild(panel);

    let rafCallbacks = 0;
    let frameUpdates = 0;
    let frameRenders = 0;
    let postRenders = 0;
    let maxRafGapInInterval = 0;
    let lastRafTime: number | undefined;
    let contextLost = false;
    let contextRestored = false;
    let rafHandle = 0;

    const onFrameUpdate = () => frameUpdates++;
    const onFrameRender = () => frameRenders++;
    const onPostRender = () => postRenders++;
    const onPointerLockChange = () => updatePanel();
    const onContextLost = () => {
        contextLost = true;
        updatePanel();
    };
    const onContextRestored = () => {
        contextRestored = true;
        updatePanel();
    };
    const onVisibilityChange = () => updatePanel();

    const watchRaf = (time: number) => {
        rafCallbacks++;
        if (lastRafTime !== undefined) maxRafGapInInterval = Math.max(maxRafGapInInterval, time - lastRafTime);
        lastRafTime = time;
        rafHandle = requestAnimationFrame(watchRaf);
    };

    const renderPanel = (resetRafGap: boolean) => {
        const locked = document.pointerLockElement;
        const lockTarget = locked ? locked.id || locked.tagName.toLowerCase() : 'none';
        panel.textContent = [
            `RAF ${rafCallbacks} | update ${frameUpdates} | framerender ${frameRenders} | postrender ${postRenders}`,
            `lock ${lockTarget} | page ${document.visibilityState} | WebGL lost ${contextLost} restored ${contextRestored}`,
            `canvas ${canvas.width}x${canvas.height} | DPR ${window.devicePixelRatio} | max RAF gap ${maxRafGapInInterval.toFixed(1)} ms`
        ].join('\n');
        if (resetRafGap) maxRafGapInInterval = 0;
    };
    const updatePanel = () => renderPanel(false);

    app.on('frameupdate', onFrameUpdate);
    app.on('framerender', onFrameRender);
    app.on('postrender', onPostRender);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);
    rafHandle = requestAnimationFrame(watchRaf);
    const interval = window.setInterval(() => renderPanel(true), 500);
    updatePanel();

    app.once('destroy', () => {
        app.off('frameupdate', onFrameUpdate);
        app.off('framerender', onFrameRender);
        app.off('postrender', onPostRender);
        document.removeEventListener('pointerlockchange', onPointerLockChange);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        cancelAnimationFrame(rafHandle);
        window.clearInterval(interval);
        panel.remove();
    });
}
