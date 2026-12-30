// ======================
// LAND RANK OPTIMIZER UI
// Depends on: models.js (farmingState.landRank), renderFarming.js, gameArt.js, CustomList.js (NinjaInfo)
// Exposes: renderLandrankGrid
// Called by: init.js (initAfterUI), models.js (renderAll)
// ======================

// Position fixed tooltips near their icon on mouseenter
document.addEventListener('mouseenter', function(e) {
    if (!(e.target instanceof Element)) return;
    const icon = e.target.closest('.landrank-tooltip-icon');
    if (!icon) return;
    const box = icon.parentElement?.querySelector('.landrank-tooltip-box');
    if (!box) return;
    // The box is position: fixed, so these are viewport coordinates - no scroll offset.
    const place = () => {
        const rect = icon.getBoundingClientRect();
        box.style.left = Math.max(4, rect.left - box.offsetWidth - 10) + 'px';
        box.style.top  = Math.max(4, rect.top - box.offsetHeight / 2 + rect.height / 2) + 'px';
    };
    place();
    requestAnimationFrame(place);   // again once it has painted and has its real size
}, true);

// ======================
// SLOT UNLOCKS
// Engine: a slot can only be selected (and so spent on) once the total land rank
// - the sum of FarmRank[0] over every plot - reaches NinjaInfo[37][slot].
// ======================
function getLandrankSlotUnlockReq(id) {
    const req = window.farmingState?.landRank?.upgrades?.[id]?.unlock ?? window.NinjaInfo?.[37]?.[id];
    return req == null ? 0 : Number(req);
}

function isLandrankSlotUnlocked(id) {
    const total = window.farmingState?.landRank?.stats?.totalSum ?? 0;
    return total >= getLandrankSlotUnlockReq(id);
}

// ======================
// DATABASE PANEL
// Drawn at the game's own coordinates (N.js, the 6 == _GenINFO[55] block), so a
// number here is the number there. ORIGIN is where the game attaches RankBG.png.
// The clickable parts are real <button>s laid over the drawing.
// ======================
const LR_ORIGIN = { x: 152, y: 3 };
const LR_SIDE   = { x: 416, y: 266, w: 139, h: 73 };   // the RANK PTS / UPGRADE box
// The three actions, evenly spaced and centred in the panel's dark box (160-415, 275-330).
const LR_ACTION = { y: 285, h: 34, optimize: { x: 166, w: 66 }, defaults: { x: 238, w: 78 }, reset: { x: 322, w: 88 } };
let _lrBoard = null;        // { ctx, sideCtx, slots, actions, side, upgradeBtn }
let _lrSelected = -1;

const isUtilitySlot = (i) => (i + 1) % 5 === 0;

function buildLandrankBoard(root) {
    const S = GameArt.SCALE;
    const main = GameArt.makeCanvas(271, 336);
    const side = GameArt.makeCanvas(LR_SIDE.w, LR_SIDE.h);
    const place = (el, x, y, w, h) => Object.assign(el.style, {
        left: (x - LR_ORIGIN.x) * S + 'px', top: (y - LR_ORIGIN.y) * S + 'px',
        width: w * S + 'px', height: h * S + 'px'
    });
    const button = (x, y, w, h, label) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lr-hit';
        b.setAttribute('aria-label', label);
        place(b, x, y, w, h);
        return b;
    };

    // A click on the panel itself, off every button, goes back to the three actions.
    main.addEventListener('click', () => { _lrSelected = -1; drawLandrankBoard(); });
    side.classList.add('lr-side');
    place(side, LR_SIDE.x, LR_SIDE.y, LR_SIDE.w, LR_SIDE.h);

    const slots = Array.from({ length: 20 }, (_, i) => {
        const b = button(162 + 51 * (i % 5), 48 + 56 * Math.floor(i / 5), 48, 56, 'Slot ' + (i + 1));
        b.addEventListener('click', () => selectLandrankSlot(i));
        return b;
    });

    const action = (key, label) => button(LR_ACTION[key].x, LR_ACTION.y, LR_ACTION[key].w, LR_ACTION.h, label);
    const optimize = action('optimize', 'Optimize');
    const defaults = action('defaults', 'Default to SaveData');
    const reset    = action('reset', 'Reset Upgrades');
    optimize.addEventListener('click', runLandrankOptimizer);
    defaults.addEventListener('click', defaultLandrankUpgrades);
    reset.addEventListener('click', resetLandrankUpgrades);

    const upgradeBtn = button(446, 295, 80, 32, 'Upgrade');
    wireUpgradeButton(upgradeBtn);

    root.replaceChildren(main, side, ...slots, optimize, defaults, reset, upgradeBtn);
    _lrBoard = {
        ctx: main.getContext('2d'), sideCtx: side.getContext('2d'),
        side, slots, actions: [optimize, defaults, reset], upgradeBtn
    };
}

// One point per press. Held down it repeats at the game's rate: 20 frames, then every 2.
function wireUpgradeButton(btn) {
    let timer = null;
    const stop = () => { clearTimeout(timer); timer = null; };
    const repeat = () => { timer = addLandrankPoint() ? setTimeout(repeat, 1000 / 30) : null; };
    btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        stop();
        if (addLandrankPoint()) timer = setTimeout(repeat, 1000 / 3);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) btn.addEventListener(ev, stop);
    // Keyboard presses arrive as a click with no pointer behind them.
    btn.addEventListener('click', (e) => { if (e.detail === 0) addLandrankPoint(); });
}

function landrankSlotMaxed(i) {
    const level = window.farmingState?.landRank?.upgrades?.[i]?.currentLevel ?? 0;
    return isUtilitySlot(i) && level >= getLandRank5thColumnMaxLV();
}

function addLandrankPoint() {
    const upgrade = window.farmingState?.landRank?.upgrades?.[_lrSelected];
    const stats   = window.farmingState?.landRank?.stats;
    if (!upgrade || !stats || stats.pointsAvailable < 1 || landrankSlotMaxed(_lrSelected)) return false;
    upgrade.currentLevel = (upgrade.currentLevel || 0) + 1;
    stats.pointsAllocated++;
    stats.pointsAvailable--;
    renderLandrankGrid();
    return true;
}

// Like the game: the same slot again, or a locked one, clears the selection.
function selectLandrankSlot(i) {
    _lrSelected = (i === _lrSelected || !isLandrankSlotUnlocked(i)) ? -1 : i;
    drawLandrankBoard();
}

function drawLandrankBoard() {
    if (!_lrBoard) return;
    const S = GameArt.SCALE;
    const { ctx, sideCtx, side, slots, actions, upgradeBtn } = _lrBoard;
    const upgrades = window.farmingState?.landRank?.upgrades;
    const levelOf  = (i) => upgrades?.[i]?.currentLevel ?? 0;
    const levelFont = (i) => (levelOf(i) > 99 || isUtilitySlot(i)) ? 324 : levelOf(i) > 24 ? 323 : 322;

    if (_lrSelected >= 0 && !isLandrankSlotUnlocked(_lrSelected)) _lrSelected = -1;

    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.translate(-LR_ORIGIN.x, -LR_ORIGIN.y);
    ctx.drawImage(GameArt.icon('RankBG'), LR_ORIGIN.x, LR_ORIGIN.y);

    for (let i = 0; i < 20; i++) {
        const col = i % 5, row = Math.floor(i / 5), level = levelOf(i);
        const unlocked = isLandrankSlotUnlocked(i);
        const tint = (level > 99 || isUtilitySlot(i) || level < 1) ? null : level > 24 ? 'silver' : 'bronze';
        ctx.drawImage(GameArt.icon(level >= 1 ? 'RankUpg' + i : 'RankNon', tint), 162 + 51 * col, 48 + 56 * row);

        let font = levelFont(i), text = (level > 99 ? '>' : 'LV@') + level;
        if (!unlocked) {
            GameArt.drawText(ctx, 652, '散', 170 + 51 * col, 56 + 56 * row);
            font = 33;
            text = String(getLandrankSlotUnlockReq(i));
        }
        GameArt.drawCentered(ctx, font, text, 186 + 51 * col, 92 + 56 * row);

        // Not in the game: how much of the upgrade's ceiling this level reaches.
        if (unlocked && upgrades?.[i]) {
            const pct = upgrades[i].getBonusPercentOfMax().toFixed(0) + '%';
            // In the page's font: the game's pixel fonts only stay sharp at whole sizes.
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);     // screen pixels
            ctx.font = '700 15px Arial, sans-serif';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#1a0810';
            ctx.fillStyle = '#fff';
            const px = (211 + 51 * col - LR_ORIGIN.x) * S, py = (48 + 56 * row - LR_ORIGIN.y) * S;
            ctx.strokeText(pct, px, py);
            ctx.fillText(pct, px, py);
            ctx.restore();
        }

        const name = upgrades?.[i]?.name ?? 'Slot ' + (i + 1);
        const label = unlocked ? `${name}, level ${level}` : `${name}, locked: needs ${getLandrankSlotUnlockReq(i)} total land rank`;
        slots[i].setAttribute('aria-label', label);
        slots[i].setAttribute('aria-pressed', String(i === _lrSelected));
        slots[i].title = unlocked ? name : `Locked - needs ${getLandrankSlotUnlockReq(i)} total land rank`;
    }

    const picked = _lrSelected >= 0;
    actions.forEach(b => { b.hidden = picked; });
    side.hidden = upgradeBtn.hidden = !picked;

    if (!picked) {
        const { y, optimize, defaults, reset } = LR_ACTION;
        GameArt.drawBlankButton(ctx, optimize.x, y, optimize.w);
        GameArt.drawCentered(ctx, 109, 'Optimize', optimize.x + optimize.w / 2, y + 10);
        GameArt.drawBlankButton(ctx, defaults.x, y, defaults.w);
        GameArt.drawCentered(ctx, 109, 'Default to', defaults.x + defaults.w / 2, y + 3);
        GameArt.drawCentered(ctx, 109, 'SaveData', defaults.x + defaults.w / 2, y + 17);
        GameArt.drawResetButton(ctx, reset.x, y);
        return;
    }

    const upgrade = upgrades[_lrSelected];
    const name = window.NinjaInfo[34][_lrSelected];
    const bonus = Math.round(100 * upgrade.getBonus()) / 100;
    const lines = GameArt.wrap(109, window.NinjaInfo[35][_lrSelected].replace('{', String(bonus)), 240);
    GameArt.drawCentered(ctx, levelFont(_lrSelected), name, 287, 278);
    lines.forEach((l, n) => GameArt.drawCentered(ctx, 109, l, 290, 294 + 18 * n));

    const maxed = landrankSlotMaxed(_lrSelected);
    const points = Math.max(0, window.farmingState.landRank.stats.pointsAvailable);
    sideCtx.setTransform(S, 0, 0, S, 0, 0);
    sideCtx.clearRect(0, 0, LR_SIDE.w, LR_SIDE.h);
    sideCtx.translate(-LR_SIDE.x, -LR_SIDE.y);
    GameArt.drawText(sideCtx, 652, '杂', LR_SIDE.x, LR_SIDE.y);
    if (points < 1 || maxed) GameArt.drawText(sideCtx, 652, '期', 446, 295);
    GameArt.drawCentered(sideCtx, 324, maxed ? 'MAX_LEVEL' : 'RANK_PTS;' + Math.round(points), 486, 282);
    upgradeBtn.setAttribute('aria-disabled', String(points < 1 || maxed));
}

// ======================
// OG CAP TOOLTIP
// Average time to the next OG = seconds per roll / chance of it. The game rolls once
// every GrowthReq of growth, so a roll takes GrowthReq / GrowthRate seconds.
// ======================
function formatDuration(seconds) {
    if (!isFinite(seconds)) return '-';
    const units = [[31536000, 'y'], [86400, 'd'], [3600, 'h'], [60, 'm']];
    const [size, unit] = units.find(([s]) => seconds >= s) ?? [1, 's'];
    const n = seconds / size;
    return (n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString('en-US')) + unit;
}

function ogTimeTooltip() {
    const rate = calculateGrowthRate();
    const cap = getMaxOGCount();
    const rollTime = (cropType) => getGrowthReq(cropType) / rate;
    const rows = [];
    for (let og = Math.max(0, cap - 1); og <= Math.min(29, cap + 2); og++) {
        const chance = Math.min(1, calculateNextOGChance(og));
        rows.push(`<tr><td>${og} → ${og + 1}</td><td>1 in ${Math.round(1 / chance).toLocaleString('en-US')}</td>` +
            `<td>${formatDuration(rollTime(0) / chance)}</td><td>${formatDuration(rollTime(5) / chance)}</td></tr>`);
    }
    return `Average time to gain the next OG:
        <table><thead><tr><th>OG</th><th>Chance</th><th>Basic</th><th>Glassy</th></tr></thead><tbody>${rows.join('')}</tbody></table>
        Only while the game is open.`;
}

// ======================
// RESULTS: the save's own upgrade levels against the levels on the board
// ======================
function renderLandrankResults() {
    const body = document.getElementById('landrank-results');
    const landRank = window.farmingState?.landRank;
    if (!body || !landRank) return;

    let farmRank = window.farmingState.playerData?.FarmRank;
    if (typeof farmRank === 'string') { try { farmRank = JSON.parse(farmRank); } catch (e) { farmRank = null; } }
    if (!Array.isArray(farmRank?.[2])) {
        body.innerHTML = '<div class="lr-result-box">Load data first</div>';
        return;
    }

    const measure = () => ({ og: getMaxOGCount(), crops: getCropsPerCollect(), exp: getLandRankExpPerCollect(),
        evo: calculateNextCropChance(999) });
    const optimized = measure();
    const board = landRank.upgrades.map(u => u.currentLevel);
    landRank.upgrades.forEach((u, i) => { u.currentLevel = farmRank[2][i] || 0; });
    const current = measure();
    landRank.upgrades.forEach((u, i) => { u.currentLevel = board[i]; });

    const percentGain = (now, before) => {
        const pct = (now / before - 1) * 100;
        if (!isFinite(pct)) return ['-', 0];
        if (Math.abs(pct) < 0.05) return ['same', 0];
        return [`${pct > 0 ? '+' : ''}${Math.abs(pct) < 1000 ? pct.toFixed(1) : formatBig(pct)}%`, pct];
    };
    const ogDiff = optimized.og - current.og;
    const ogGain = ogDiff === 0 ? ['same', 0] : [`${ogDiff > 0 ? '+' : ''}${ogDiff}`, ogDiff];

    const rows = (before, after, [text, sign]) => [['Current', before, ''], ['Optimized', after, ''],
        ['Gain', text, sign > 0 ? ' lr-up' : sign < 0 ? ' lr-down' : '']]
        .map(([name, value, cls]) => `<div class="landrank-stat-row"><span class="landrank-stat-name">${name}</span>` +
            `<span class="landrank-stat-val${cls}">${value}</span></div>`).join('');
    const box = (cls, title, content) => `<section class="lr-result-box ${cls}"><h4>${title}</h4>${content}</section>`;

    // Medal is left out: at 7 hours a roll it never gets near the OG the others do.
    const expGain = percentGain(optimized.exp, current.exp);
    const types = ['Basic', 'Earthy', 'Bulbo', 'Sushi', 'Mushie', 'Glassy'].map((name, t) => `<div class="lr-result-type">
        <img src="${window.cropTypes?.[t]?.image || ''}" alt="${name}" title="${name}" referrerpolicy="no-referrer">
        ${rows(formatBig(current.exp * (t + 1)), formatBig(optimized.exp * (t + 1)), expGain)}</div>`).join('');

    body.innerHTML =
        box('', 'OG', rows(current.og, optimized.og, ogGain)) +
        box('', 'Crops', rows(formatBig(current.crops), formatBig(optimized.crops), percentGain(optimized.crops, current.crops))) +
        box('', 'Evolution Chance', rows(current.evo.toExponential(3), optimized.evo.toExponential(3), percentGain(optimized.evo, current.evo))) +
        box('lr-result-exp', 'Land Rank EXP', `<div class="lr-result-types">${types}</div>`);

    if (GameArt.ready) body.querySelector('.lr-result-exp').append(ogBadge(current.og, optimized.og));
}

// The OG count as the game draws it on a plot: font 352, where "`" is the OG symbol.
function ogBadge(before, after) {
    const FONT = 352, GAP = 4;
    const text = before === after ? String(after) : `${before} to ${after}`;
    const symbol = GameArt.textWidth(FONT, '`');
    const cv = GameArt.makeCanvas(symbol + GAP + GameArt.textWidth(FONT, text), 14);
    const ctx = cv.getContext('2d');
    ctx.scale(GameArt.SCALE, GameArt.SCALE);
    GameArt.drawText(ctx, FONT, '`', 0, 0);

    // In the game a glow hangs off the letters, over the crop. There is no room for it here:
    // the letters are 10 rows plus a dark outline row that the glow already shares.
    const S = GameArt.SCALE, LETTERS = 10;
    ctx.clearRect(0, LETTERS + 1, symbol, 14);
    const outline = ctx.getImageData(0, LETTERS * S, symbol * S, S);
    for (let i = 0; i < outline.data.length; i += 4) if (outline.data[i] > 128) outline.data[i + 3] = 0;
    ctx.putImageData(outline, 0, LETTERS * S);

    GameArt.drawText(ctx, FONT, text, symbol + GAP, 0);
    cv.classList.add('lr-og-badge');
    cv.title = `Land Rank EXP is calculated at OG ${text}`;
    return cv;
}

// 1,234 / 12.3M / 4.56T, then 1.23e+18
function formatBig(v) {
    if (v < 1e4) return v.toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 1 : 0 });
    const units = ['K', 'M', 'B', 'T', 'Q'];
    let i = -1;
    while (v >= 1000 && i < units.length - 1) { v /= 1000; i++; }
    return v >= 1000 ? (v * 1e15).toExponential(2) : v.toPrecision(3) + units[i];
}

let _lrArtLoading = null;

function renderLandrankGrid() {
    const root = document.getElementById('landrank-board');
    if (!root) return;

    if (!GameArt.ready) {
        _lrArtLoading ??= GameArt.load().then(renderLandrankGrid).catch(err => {
            console.error(err);
            root.textContent = 'Could not load the game art. Reload the page to try again.';
        });
        return;
    }
    if (!_lrBoard) buildLandrankBoard(root);
    drawLandrankBoard();

    renderLandrankResults();

    // Update stats panel
    const stats = window.farmingState?.landRank?.stats;
    const statsList = document.getElementById('landrank-stats-list');
    if (statsList && stats) {
        const rows = [
            { name: 'Plot Count',       val: stats.PlotCount       },
            { name: 'LandRank LV', val: stats.first, tip: 'Game uses the very first land rank level for all bonuses that are per rank.' },
            { name: 'Total Ranks',      val: stats.totalSum        },
            { name: 'Points Allocated', val: stats.pointsAllocated },
            { name: 'Points Available', val: stats.pointsAvailable },
            { name: 'OG Cap',           val: '30/' + (typeof getMaxOGCount === 'function' ? getMaxOGCount() : 0), tip: ogTimeTooltip(), wide: true },
            { name: 'Crop Value Cap',       val: (typeof getCropValueCap === 'function' ? getCropValueCap().toFixed(0) : '—') },
            { name: 'Crop Value (uncapped)', val: (() => {
                if (typeof calculateCropsBonusValue !== 'function') return '—';
                const basket05 = window.farmingState?.market?.day?.find(u => u.index === 7)?.getBonus() || 0;
                const exotic28 = window.farmingState?.market?.exotic?.find(u => u.index === 48)?.getBonus() || 0;
                const exotic29 = window.farmingState?.market?.exotic?.find(u => u.index === 49)?.getBonus() || 0;
                const baseRoll = 1 + (basket05 + exotic28 + exotic29) / 100;
                return (calculateCropsBonusValue(0, 69420) * baseRoll).toFixed(0);
            })() },
            { name: 'CROPCount10k',   input: true, inputId: 'landrank-cropcnt10k',   val: window.farmingState?.gmoCropCounts?.['10000']  ?? 0, tip: 'Used to calculate crop value when having low crop count for value GMO' },
            { name: 'CROPCount100k',  input: true, inputId: 'landrank-cropcnt100k',  val: window.farmingState?.gmoCropCounts?.['100000'] ?? 0, tip: 'Used to calculate Super GMO bonus multiplier applied to all other GMOs' },
        ];
        statsList.innerHTML = rows.map(r =>
            `<div class="landrank-stat-row">
                <span class="landrank-stat-name">${r.name}${(r.tip)
                    ? `<span class="landrank-tooltip-wrap" style="margin-left:4px;">
                           <span class="landrank-tooltip-icon">?</span>
                           <span class="landrank-tooltip-box${r.wide ? ' landrank-tooltip-wide' : ''}">${r.tip}</span>
                       </span>`
                    : ''}</span>
                ${r.input
                    ? `<input id="${r.inputId}" class="landrank-manual-input" type="number" min="0" value="${r.val}" style="width:60px;" aria-label="${r.name}">`
                    : `<span class="landrank-stat-val">${r.val ?? 0}</span>`}
            </div>`
        ).join('');
        updateEvolutionCapStat();

        // Wire up CROPCount10k input
        const cnt10kInput = document.getElementById('landrank-cropcnt10k');
        if (cnt10kInput) {
            cnt10kInput.addEventListener('change', () => {
                const v = Math.max(0, parseInt(cnt10kInput.value, 10) || 0);
                cnt10kInput.value = v;
                window.farmingState.gmoCropCounts['10000'] = v;
                if (typeof renderLandrankGrid === 'function') renderLandrankGrid();
            });
        }

        // Wire up CROPCount100k input
        const cnt100kInput = document.getElementById('landrank-cropcnt100k');
        if (cnt100kInput) {
            cnt100kInput.addEventListener('change', () => {
                const v = Math.max(0, parseInt(cnt100kInput.value, 10) || 0);
                cnt100kInput.value = v;
                window.farmingState.gmoCropCounts['100000'] = v;
                if (typeof renderLandrankGrid === 'function') renderLandrankGrid();
            });
        }
    }
}

// ======================
// THRESHOLD RULE
// ======================

function renderManualAllocationInputs() {
    const container = document.getElementById('manual-alloc-inputs');
    if (!container) return;
    const upgrades = window.farmingState?.landRank?.upgrades;
    if (!upgrades) {
        container.innerHTML = '<span class="landrank-rule-sub" style="padding:4px 0;">Load data first</span>';
        return;
    }
    const groups = [...new Set(upgrades.map(u => u.group))];
    container.innerHTML = groups.map(g =>
        `<div class="landrank-manual-row">
            <span class="landrank-manual-label">${g}</span>
            <input type="number" class="landrank-manual-input" id="manual-cap-${g}" min="0" placeholder="—" title="Max points for ${g}">
        </div>`
    ).join('');
}

// Helper to read manual caps; returns null per group if unchecked or empty
function getManualCaps() {
    const mode = document.querySelector('input[name="alloc-mode"]:checked')?.value;
    if (mode !== 'manual') return null;
    const upgrades = window.farmingState?.landRank?.upgrades ?? [];
    const groups = [...new Set(upgrades.map(u => u.group))];
    const caps = {};
    groups.forEach(g => {
        const val = document.getElementById(`manual-cap-${g}`)?.value;
        caps[g] = (val !== '' && val != null) ? (parseInt(val, 10) || 0) : 0;
    });
    return caps;
}

// ======================
// ALLOCATION MODE (radio group: none / manual / threshold)
// ======================
function toggleAllocMode() {
    const mode = document.querySelector('input[name="alloc-mode"]:checked')?.value ?? 'none';
    const manualSection = document.getElementById('manual-alloc-section');
    if (manualSection) manualSection.style.display = mode === 'manual' ? 'block' : 'none';
    if (mode === 'manual') renderManualAllocationInputs();

    // Disable standalone inputs superseded by manual group caps
    const isManual = mode === 'manual';
    const farmExpInput = document.getElementById('rule-farmexp-points');
    const utilityRow   = document.getElementById('rule-utility-upgrades')?.closest('label');
    if (farmExpInput) { farmExpInput.disabled = isManual; farmExpInput.style.opacity = isManual ? '0.4' : '1'; }
    if (utilityRow)   { utilityRow.style.opacity = isManual ? '0.4' : '1';
                        utilityRow.querySelector('input').disabled = isManual; }
}

// Legacy alias so any existing calls still work
function toggleManualAllocation() { toggleAllocMode(); }

// ======================
// RESET / DEFAULT BUTTONS
// ======================
function resetLandrankUpgrades() {
    const upgrades = window.farmingState?.landRank?.upgrades;
    const stats    = window.farmingState?.landRank?.stats;
    if (!upgrades || !stats) { alert('Load player data first.'); return; }

    upgrades.forEach(u => { u.currentLevel = 0; });
    stats.pointsAllocated = 0;
    stats.pointsAvailable = stats.totalSum;

    renderLandrankGrid();
}

function defaultLandrankUpgrades() {
    const playerData = window.farmingState?.playerData;
    if (!playerData) { alert('Load player data first.'); return; }

    // Re-runs parser on existing class instances — safe, only updates currentLevel
    const fn = window.parseLandRankData ?? parseLandRankData;
    if (typeof fn === 'function') fn(playerData);

    renderLandrankGrid();
}

// ======================
// EVOLUTION CAP
// ======================

// Selected evo state
const _evoCap = { cropType: null, cropId: null };

function toggleEvolutionCap() {
    const enabled = document.getElementById('rule-evolution-cap')?.checked;
    const section = document.getElementById('evolution-cap-section');
    if (section) section.style.display = enabled ? 'block' : 'none';
    if (!enabled) {
        closeCropPickerPanel();
        removeEvolutionCapStat();
    } else {
        updateEvolutionCapStat();
    }
}

function closeCropPickerPanel() {
    const panel = document.getElementById('crop-picker-panel');
    if (panel) panel.style.display = 'none';
}

// Opens the side panel and populates it with crop type images
function openCropTypePicker() {
    if (!window.cropTypes) return;
    const panel = document.getElementById('crop-picker-panel');
    const title = document.getElementById('crop-picker-title');
    const grid  = document.getElementById('crop-picker-grid');
    if (!panel || !grid) return;

    title.textContent = 'Select Crop Type';
    grid.innerHTML = '';

    const typeNames = ['Basic', 'Earthy', 'Bulbo', 'Sushi', 'Mushie', 'Glassy', 'Medal'];
    window.cropTypes.forEach((ct, i) => {
        const item = document.createElement('div');
        item.className = 'crop-picker-item';
        if (ct.image) {
            const img = document.createElement('img');
            img.src = ct.image;
            img.referrerPolicy = 'no-referrer';
            item.appendChild(img);
        }
        const lbl = document.createElement('span');
        lbl.textContent = typeNames[i] ?? `Type ${i}`;
        item.appendChild(lbl);
        item.addEventListener('click', () => selectCropType(i, typeNames[i] ?? `Type ${i}`, ct.image));
        grid.appendChild(item);
    });

    panel.style.display = 'flex';
}

function selectCropType(typeIndex, typeName, imgSrc) {
    _evoCap.cropType = typeIndex;
    _evoCap.cropId   = null;

    // Update type button
    const btn = document.getElementById('evo-type-btn');
    btn.innerHTML = '';
    if (imgSrc) {
        const img = document.createElement('img');
        img.src = imgSrc;
        img.referrerPolicy = 'no-referrer';
        btn.appendChild(img);
    }
    btn.appendChild(document.createTextNode(typeName));

    // Reset and enable crop button
    const cropBtn = document.getElementById('evo-crop-btn');
    cropBtn.textContent = '— select —';
    cropBtn.disabled = false;

    closeCropPickerPanel();
    updateEvolutionCapStat();
}

// Opens the side panel and populates it with crops for the selected type
function openCropPicker() {
    if (_evoCap.cropType === null || !window.cropArray) return;
    const crops = window.cropArray[_evoCap.cropType];
    if (!crops) return;

    const panel = document.getElementById('crop-picker-panel');
    const title = document.getElementById('crop-picker-title');
    const grid  = document.getElementById('crop-picker-grid');
    if (!panel || !grid) return;

    title.textContent = 'Select Crop';
    grid.innerHTML = '';

    crops.forEach((crop, id) => {
        const item = document.createElement('div');
        item.className = 'crop-picker-item';
        if (crop.image) {
            const img = document.createElement('img');
            img.src = crop.image;
            img.referrerPolicy = 'no-referrer';
            item.appendChild(img);
        }
        const lbl = document.createElement('span');
        lbl.textContent = crop.name ?? `Crop ${id}`;
        item.appendChild(lbl);
        item.addEventListener('click', () => selectCrop(id, crop.name ?? `Crop ${id}`, crop.image));
        grid.appendChild(item);
    });

    panel.style.display = 'flex';
}

function selectCrop(cropId, cropName, imgSrc) {
    _evoCap.cropId = cropId;

    const btn = document.getElementById('evo-crop-btn');
    btn.innerHTML = '';
    if (imgSrc) {
        const img = document.createElement('img');
        img.src = imgSrc;
        img.referrerPolicy = 'no-referrer';
        btn.appendChild(img);
    }
    btn.appendChild(document.createTextNode(cropName));

    closeCropPickerPanel();
    updateEvolutionCapStat();
}

// Returns { cropType, cropId, chance, multiplierNeeded } or null if rule is disabled
function getEvolutionCap() {
    if (!document.getElementById('rule-evolution-cap')?.checked) return null;
    const { cropType, cropId } = _evoCap;
    const chance = parseFloat(document.getElementById('evolution-cap-chance')?.value);
    if (cropType === null || cropId === null || isNaN(chance) || chance <= 0) return null;
    const multiplierNeeded = getMultiplierNeededForChance(chance, cropType, cropId);
    return { cropType, cropId, chance, multiplierNeeded };
}

function updateEvolutionCapStat() {
    const statsList = document.getElementById('landrank-stats-list');
    if (!statsList) return;

    // Remove existing cap row if present
    removeEvolutionCapStat();

    const cap = getEvolutionCap();
    if (!cap) return;

    const row = document.createElement('div');
    row.className = 'landrank-stat-row';
    row.id = 'evo-cap-stat-row';
    row.innerHTML =
        `<span class="landrank-stat-name">Evolution Cap</span>` +
        `<span class="landrank-stat-val" style="font-size:0.7rem;">${cap.multiplierNeeded.toExponential(3)}</span>`;
    statsList.appendChild(row);
}

function removeEvolutionCapStat() {
    document.getElementById('evo-cap-stat-row')?.remove();
}

// ======================
// POINT SPLIT (auto mode)
// 1. Equal thirds: Evolution, Land Rank EXP, and OG + Crop Value. Inside a pool each point
//    goes where that pool's own result grows most; what a pool cannot use (evo cap reached,
//    slots still locked) is shared by the pools that can.
// 2. A point then moves if it gains at least REBALANCE_RATIO times more elsewhere than it
//    loses where it is. 1 would rebalance fully and make the thirds irrelevant.
//
// The scores are logarithms, so a difference is a % gain and pools can be compared.
//   crops per collect     = vine x 2^OG x crop value (capped)
//   rank exp per collect  = (seed + 1) x 2^OG x soil exp bonuses
// Each OG takes 2.5x longer than the last (chance x0.4), so for the same time between
// collects 2^OG grows as (OG bonus) ^ (ln 2 / ln 2.5).
// ======================
const REBALANCE_RATIO = 2;
const OG_YIELD_EXPONENT = Math.log(2) / Math.log(2.5);

// Runs fn as if only one crop per plot is stacked past the 10k / 100k GMO thresholds.
function withPlotCropCounts(fn) {
    const counts = window.farmingState.gmoCropCounts;
    const saved = [counts['10000'], counts['100000']];
    counts['10000'] = counts['100000'] = window.farmingState.landRank.stats.PlotCount || 0;
    try { return fn(); }
    finally { [counts['10000'], counts['100000']] = saved; }
}

// Average crop value multiplier with the product doubler, before the cap.
function getAverageCropValue() {
    const { day, exotic } = window.farmingState.market;
    const bonus = (list, index) => list?.find(u => u.index === index)?.getBonus() || 0;
    const roll = 1 + (bonus(day, 7) + bonus(exotic, 48) + bonus(exotic, 49)) / 100;
    return calculateCropsBonusValue(0, 69420, true) * roll;
}

// The one-point step with the biggest gain in score().
function bestLandrankAdd(ids, score) {
    const upgrades = window.farmingState.landRank.upgrades, base = score();
    let id = -1, gain = 1e-12;
    for (const i of ids) {
        upgrades[i].currentLevel++;
        const d = score() - base;
        upgrades[i].currentLevel--;
        if (d > gain) { gain = d; id = i; }
    }
    return { id, gain };
}

// The one-point removal that costs score() the least.
function cheapestLandrankRemoval(ids, score) {
    const upgrades = window.farmingState.landRank.upgrades, base = score();
    let id = -1, loss = Infinity;
    for (const i of ids) {
        if (upgrades[i].currentLevel < 1) continue;
        upgrades[i].currentLevel--;
        const d = Math.max(0, base - score());
        upgrades[i].currentLevel++;
        if (d < loss) { loss = d; id = i; }
    }
    return { id, loss };
}

// Spends pool one point at a time on the best step. Returns what it could not spend:
// the group is capped, or no unlocked upgrade still gains.
function _greedy(ids, score, pool, capped = () => false) {
    while (pool > 0 && !capped()) {
        const { id } = bestLandrankAdd(ids, score);
        if (id === -1) break;
        window.farmingState.landRank.upgrades[id].currentLevel++;
        pool--;
    }
    return pool;
}

function splitLandrankPoints(points) {
    const { upgrades, stats } = window.farmingState.landRank;
    const ids = (...groups) => upgrades.filter(u => groups.includes(u.group) && isLandrankSlotUnlocked(u.id)).map(u => u.id);

    // Only the part of the crop chance that land rank changes; the rest is a constant.
    const evoFactor = () => getLandRankUpgBonusTOTAL(0) *
        (1 + (upgrades[0].getBonus() * (stats.first || 0) + (window.farmingState.miscBonuses.votingBonus29 || 0)) / 100);
    const evoRest = calculateNextCropChance(999) / evoFactor();
    const evoCap  = getEvolutionCap();
    const evoMax  = evoCap && evoRest > 0 ? evoCap.multiplierNeeded / evoRest : Infinity;
    const cropCap = getCropValueCap();

    const evo  = () => Math.log(Math.min(evoFactor(), evoMax));
    const crop = () => Math.log(Math.min(getAverageCropValue(), cropCap));
    const og   = () => OG_YIELD_EXPONENT * Math.log(Math.min(calculateNextOGChance(OG_GAME_MAX - 1), OG_CHANCE_CUTOFF));
    const soil = () => Math.log(calculateSoilExpTotal());

    return withPlotCropCounts(() => {
        // Stage 1: equal thirds
        let open = [
            { ids: ids('Evolution'),                score: evo },
            { ids: ids('Overgrowth', 'Production'), score: () => og() + crop() },
            { ids: ids('SoilExp'),                  score: soil }
        ];
        let left = points;
        while (left > 0 && open.length) {
            const share = Math.floor(left / open.length), extra = left % open.length;
            left = 0;
            open = open.filter((p, i) => {
                const unspent = _greedy(p.ids, p.score, share + (i < extra ? 1 : 0));
                left += unspent;
                return unspent === 0;
            });
        }

        // Stage 2: rebalance. OG counts twice because it multiplies crops and rank exp.
        const all = ids('Evolution', 'Overgrowth', 'Production', 'SoilExp');
        const total = () => evo() + crop() + 2 * og() + soil();
        for (let moves = 0; moves < points; moves++) {
            const add = bestLandrankAdd(all, total), remove = cheapestLandrankRemoval(all, total);
            if (add.id === -1 || remove.id === -1 || add.id === remove.id) break;
            if (add.gain <= remove.loss * REBALANCE_RATIO + 1e-10) break;
            upgrades[remove.id].currentLevel--;
            upgrades[add.id].currentLevel++;
        }
        return left;
    });
}

// ======================
// OPTIMIZER
// ======================
function runLandrankOptimizer() {
    const upgrades = window.farmingState?.landRank?.upgrades;
    const stats    = window.farmingState?.landRank?.stats;
    if (!upgrades || !stats) {
        alert('Load player data before optimizing.');
        return;
    }

    const allocMode    = document.querySelector('input[name="alloc-mode"]:checked')?.value ?? 'none';
    const utilityMaxed = document.getElementById('rule-utility-upgrades')?.checked ?? false;

    // Only slots the total land rank has unlocked can take points.
    const groupIds = (g) => upgrades.filter(u => u.group === g && isLandrankSlotUnlocked(u.id)).map(u => u.id);

    // ── Step 1: Reset all upgrade levels to 0 ──
    upgrades.forEach(u => { u.currentLevel = 0; });
    let pointsLeft = stats.totalSum;

    // ── Pool variables — assigned differently by mode ──
    let farmExpPool, evoPool, ogPool, soilPool;

    // Manual mode: spend the Production pool one point at a time.
    const _runProductionGreedy = (pool) => withPlotCropCounts(() => {
        const productionIds = groupIds('Production');
        const _cv = () => calculateCropsBonusValue(0, 69420, true);
        let rem = pool;
        if (rem > 0 && isLandrankSlotUnlocked(1) && upgrades[1].currentLevel === 0) { upgrades[1].currentLevel = 1; rem--; }
        _greedy(productionIds, _cv, rem);
    });

    if (allocMode === 'manual') {
        // ── Manual mode: pools come directly from per-group user inputs ──
        const caps  = getManualCaps() ?? {};
        const clamp = (v) => { const n = Math.min(v || 0, pointsLeft); pointsLeft -= n; return n; };

        // Utility: spend capped pool across utility upgrades (still respect maxLV per upgrade)
        const utilityPool = clamp(caps['Utility'] ?? 0);
        if (utilityPool > 0) {
            const maxLV = typeof getLandRank5thColumnMaxLV === 'function' ? getLandRank5thColumnMaxLV() : 1;
            let rem = utilityPool;
            for (const u of upgrades.filter(u => u.group === 'Utility' && isLandrankSlotUnlocked(u.id))) {
                if (rem <= 0) break;
                const alloc = Math.min(maxLV, rem);
                u.currentLevel = alloc; rem -= alloc;
            }
        }

        // Production: greedy, no cap target (user controls the pool size)
        const productionPool = clamp(caps['Production'] ?? 0);
        if (productionPool > 0) _runProductionGreedy(productionPool);

        // Remaining pools directly from caps
        farmExpPool = clamp(caps['FarmExp']    ?? 0);
        evoPool     = clamp(caps['Evolution']  ?? 0);
        ogPool      = clamp(caps['Overgrowth'] ?? 0);
        soilPool    = clamp(caps['SoilExp']    ?? 0);
        pointsLeft  = 0;

    } else {
        // ── Auto mode ──

        // Step 2: Utility upgrades — max if checkbox checked
        if (utilityMaxed) {
            const maxLV = typeof getLandRank5thColumnMaxLV === 'function' ? getLandRank5thColumnMaxLV() : 1;
            for (const u of upgrades.filter(u => u.group === 'Utility' && isLandrankSlotUnlocked(u.id))) {
                const alloc = Math.min(maxLV, pointsLeft);
                u.currentLevel = alloc; pointsLeft -= alloc;
            }
        }

        // Step 3: Farm Exp carve-off (standalone input)
        const farmExpInput = parseInt(document.getElementById('rule-farmexp-points')?.value, 10) || 0;
        farmExpPool = Math.min(farmExpInput, pointsLeft);

        // Steps 4-5: equal thirds, then move points out of overfilled pools.
        // Only unspendable points come back; they join the Farm Exp pool.
        farmExpPool += splitLandrankPoints(pointsLeft - farmExpPool);
        evoPool = ogPool = soilPool = 0;
        pointsLeft = 0;
    }

    // ── Step 5: Evolution (IDs 0, 3, 10, 15) ──
    // Score = calculateNextCropChance(999) — multiplicative interactions handled automatically.
    const evoUpgIds  = groupIds('Evolution');
    const evoCap     = typeof getEvolutionCap === 'function' ? getEvolutionCap() : null;
    const evoCapVal  = evoCap ? evoCap.multiplierNeeded : Infinity;
    const _evoScore  = () => calculateNextCropChance(999);
    const runEvo     = (pool) => typeof calculateNextCropChance === 'function'
        ? _greedy(evoUpgIds, _evoScore, pool, () => _evoScore() >= evoCapVal)
        : pool;

    // ── Step 6: OG (IDs 7, 11, 18) ──
    // Score = calculateNextOGChance(0) — feeds getLandRankUpgBonusTOTAL(3) internally.
    const ogUpgIds  = groupIds('Overgrowth');
    const OG_MAX    = 30;
    const runOG     = (pool) => typeof calculateNextOGChance === 'function'
        ? _greedy(ogUpgIds, () => calculateNextOGChance(0), pool,
              () => typeof getMaxOGCount === 'function' && getMaxOGCount() >= OG_MAX)
        : pool;

    // ── Step 7: Soil Exp (IDs 2, 6, 13) ──
    // Score = chainBonus × landRankBonus, matching processSoilRank factors.
    const soilUpgIds  = groupIds('SoilExp');
    const _soilScore  = () =>
        (1 + (upgrades[2].getBonus() * (stats.first || 0)) / 100) *
        getLandRankUpgBonusTOTAL(2).toMulti();
    const runSoil     = (pool) => typeof getLandRankUpgBonusTOTAL === 'function'
        ? _greedy(soilUpgIds, _soilScore, pool)
        : pool;

    // ── Step 8: Farm Exp (IDs 5, 12, 16) — all treated as additive ──
    const farmExpUpgIds = groupIds('FarmExp');
    const _farmExpScore = () => farmExpUpgIds.reduce((sum, id) => sum + upgrades[id].getBonus(), 0);
    const runFarmExp    = (pool) => _greedy(farmExpUpgIds, _farmExpScore, pool);

    // Manual mode: evo leftover (cap reached early) is split evenly into the OG and Soil pools.
    const evoLeft = runEvo(evoPool);
    const evoHalf = Math.floor(evoLeft / 2);
    ogPool   += evoHalf;
    soilPool += evoLeft - evoHalf;

    runOG(ogPool);
    runSoil(soilPool);
    runFarmExp(farmExpPool);

    // ── Update stats ──
    stats.pointsAllocated = upgrades.reduce((sum, u) => sum + (u.currentLevel || 0), 0);
    stats.pointsAvailable = stats.totalSum - stats.pointsAllocated;

    renderLandrankGrid();
    console.log(`[LandRank Optimizer] Mode: ${allocMode} | Utility maxed: ${utilityMaxed} | Points left: ${pointsLeft}`);
}
