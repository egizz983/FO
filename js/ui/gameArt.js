// ======================
// GAME ART
// Draws with the game's own sprites and bitmap fonts (gameart/landrank/,
// written by tools/extract-game-art.js).
// Exposes: window.GameArt
// ======================

window.GameArt = (function () {
    const DIR = 'gameart/landrank/';
    const SCALE = 2;                       // screen pixels per game pixel
    const images = {};
    let fonts = null;

    function loadImage(name) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => { images[name] = img; resolve(); };
            img.onerror = () => reject(new Error('Missing game art: ' + name));
            img.src = DIR + name + '.png';
        });
    }

    async function load() {
        const res = await fetch(DIR + 'fonts.json', { cache: 'no-cache' });
        if (!res.ok) throw new Error('Missing game art: fonts.json');
        const data = await res.json();
        const names = ['RankBG', 'RankNon'];
        for (let i = 0; i < 20; i++) names.push('RankUpg' + i);
        for (const id of Object.keys(data)) names.push('font-' + id);
        await Promise.all(names.map(loadImage));
        fonts = data;
        document.documentElement.style.setProperty('--game-frame', `url(${buildFrame()})`);
    }

    function makeCanvas(w, h) {
        const cv = document.createElement('canvas');
        cv.width = w * SCALE;       // one canvas pixel per screen pixel, so small text can
        cv.height = h * SCALE;      // be drawn at half size and stay sharp
        cv.getContext('2d').imageSmoothingEnabled = false;
        cv.className = 'game-canvas';
        cv.style.width = w * SCALE + 'px';
        cv.style.height = h * SCALE + 'px';
        return cv;
    }

    // ---- bitmap text ----
    // The game writes a space as "_" and its fonts have no plain space glyph.
    const glyph = (font, ch) => fonts[font][(ch === ' ' ? '_' : ch).codePointAt(0)];

    function textWidth(font, str) {
        let w = 0;
        for (const ch of str) w += glyph(font, ch)?.[6] ?? 0;
        return w;
    }

    function drawText(ctx, font, str, x, y) {
        for (const ch of str) {
            const g = glyph(font, ch);
            if (!g) continue;
            const [sx, sy, w, h, ox, oy, advance] = g;
            if (w && h) ctx.drawImage(images['font-' + font], sx, sy, w, h, x + ox, y + oy, w, h);
            x += advance;
        }
    }

    function drawCentered(ctx, font, str, cx, y) {
        drawText(ctx, font, str, Math.round(cx - textWidth(font, str) / 2), y);
    }

    function wrap(font, str, maxWidth) {
        const lines = [];
        let line = '';
        for (const word of str.split(/[ _]+/)) {
            const next = line ? line + ' ' + word : word;
            if (line && textWidth(font, next) > maxWidth) { lines.push(line); line = word; }
            else line = next;
        }
        if (line) lines.push(line);
        return lines;
    }

    // ---- icon tints: the game's ColorMatrix (adjustHue / adjustSaturation) ----
    const LR = 0.212671, LG = 0.71516, LB = 0.072169;

    function hueMatrix(deg) {
        const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        return [
            LR + c * (1 - LR) - s * LR,  LG - c * LG - s * LG,             LB - c * LB + s * (1 - LB),
            LR - c * LR + 0.143 * s,     LG + c * (1 - LG) + 0.14 * s,     LB - c * LB - 0.283 * s,
            LR - c * LR - s * (1 - LR),  LG - c * LG + s * LG,             LB + c * (1 - LB) + s * LB
        ];
    }

    function saturationMatrix(v) {
        const t = 1 - v, a = t * LR, b = t * LG, d = t * LB;
        return [a + v, b, d,  a, b + v, d,  a, b, d + v];
    }

    const MATRICES = { bronze: hueMatrix(330), silver: saturationMatrix(0.1) };
    const tinted = {};

    function icon(name, tint) {
        if (!tint) return images[name];
        const key = name + tint;
        if (tinted[key]) return tinted[key];
        const img = images[name], m = MATRICES[tint];
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const px = ctx.getImageData(0, 0, cv.width, cv.height), d = px.data;
        for (let i = 0; i < d.length; i += 4) {
            const r = d[i], g = d[i + 1], b = d[i + 2];
            for (let k = 0; k < 3; k++) d[i + k] = m[k * 3] * r + m[k * 3 + 1] * g + m[k * 3 + 2] * b;
        }
        ctx.putImageData(px, 0, 0);
        return (tinted[key] = cv);
    }

    // ---- frame and button built from the game's own pixels ----
    // The panel's top-left corner, mirrored to all four, as a CSS border-image.
    function buildFrame() {
        const C = 10, N = C * 2 + 2;
        const cv = document.createElement('canvas');
        cv.width = cv.height = N;
        const ctx = cv.getContext('2d');
        for (const [fx, fy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
            ctx.setTransform(fx, 0, 0, fy, fx < 0 ? N : 0, fy < 0 ? N : 0);
            ctx.drawImage(images.RankBG, 0, 0, C + 1, C + 1, 0, 0, C + 1, C + 1);
        }
        return cv.toDataURL();
    }

    // The game's tan button without its label: the ends of HIDE RANK, middle stretched.
    function drawBlankButton(ctx, x, y, w) {
        const [sx, sy, , h] = glyph(652, '杜');
        const sheet = images['font-652'], END = 3, BTN = 68;
        ctx.drawImage(sheet, sx, sy, END, h, x, y, END, h);
        ctx.drawImage(sheet, sx + END, sy, 1, h, x + END, y, w - END * 2, h);
        ctx.drawImage(sheet, sx + BTN - END, sy, END, h, x + w - END, y, END, h);
    }

    // The game bakes its three panel buttons into one glyph; RESET UPGRADES is the last.
    function drawResetButton(ctx, x, y) {
        const [sx, sy, w, h] = glyph(652, '杜'), LEFT = 161;
        ctx.drawImage(images['font-652'], sx + LEFT, sy, w - LEFT, h, x, y, w - LEFT, h);
    }

    return {
        SCALE, load, makeCanvas, textWidth, drawText, drawCentered, wrap,
        icon, drawBlankButton, drawResetButton,
        get ready() { return fonts !== null; }
    };
})();
