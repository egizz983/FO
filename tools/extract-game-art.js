// Copies the land rank panel's art and bitmap fonts out of an installed copy of
// Legends of Idleon into gameart/landrank/. Run it again after a game update:
//
//   node tools/extract-game-art.js
//   node tools/extract-game-art.js "D:/SteamLibrary/steamapps/common/Legends of Idleon"
//
// The game keeps its assets gzipped, back to back, in lib/default.pak inside
// resources/app.asar. The index (name, offset, length) is a string in N.js.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const FONTS = [33, 109, 322, 323, 324, 352, 652];
const IMAGES = ['RankBG.png', 'RankNon.png', ...Array.from({ length: 20 }, (_, i) => `RankUpg${i}.png`)];
const OUT = path.join(__dirname, '..', 'gameart', 'landrank');

const candidates = process.argv[2] ? [process.argv[2]] : [
    'C:/Program Files (x86)/Steam/steamapps/common/Legends of Idleon',
    'D:/SteamLibrary/steamapps/common/Legends of Idleon',
    'E:/SteamLibrary/steamapps/common/Legends of Idleon',
];
const asarPath = candidates.map(d => path.join(d, 'resources', 'app.asar')).find(p => fs.existsSync(p));
if (!asarPath) {
    console.error('Game not found. Pass its install folder:\n  node tools/extract-game-art.js "<folder>"');
    process.exit(1);
}

// ---- asar: 16 byte prefix, JSON header, then the files ----
const fd = fs.openSync(asarPath, 'r');
const prefix = Buffer.alloc(16);
fs.readSync(fd, prefix, 0, 16, 0);
const base = 8 + prefix.readUInt32LE(4);
const headerBuf = Buffer.alloc(prefix.readUInt32LE(12));
fs.readSync(fd, headerBuf, 0, headerBuf.length, 16);
const header = JSON.parse(headerBuf.toString('utf8'));

function readAsar(file) {
    const node = file.split('/').reduce((n, k) => n.files[k], header);
    const buf = Buffer.alloc(node.size);
    fs.readSync(fd, buf, 0, node.size, base + Number(node.offset));
    return buf;
}

// ---- the pak index: position, id, length per entry ----
const code = readAsar('distBuild/static/game/N.js').toString('utf8');
const pak = readAsar('distBuild/static/game/lib/default.pak');
const start = code.indexOf('"assets":"aoy8:positioni');
if (start < 0) throw new Error('Asset index not found in N.js - the game changed how it packs assets.');
const index = code.slice(start, code.indexOf('"', start + 11));
const entries = new Map();
const re = /(?:R0|y8:position)(?:i(\d+)|z)(?:(?!R0i).)*?y\d+:(assets(?:(?!R0i).)*?)(?:R6|y6:length)i(\d+)/g;
for (let m; (m = re.exec(index));) entries.set(decodeURIComponent(m[2]), [Number(m[1] || 0), Number(m[3])]);

function asset(id) {
    const e = entries.get(id);
    if (!e) throw new Error('Not in the game: ' + id);
    const raw = pak.subarray(e[0], e[0] + e[1]);
    return raw[0] === 0x1f && raw[1] === 0x8b ? zlib.gunzipSync(raw) : raw;
}

// Read everything before writing anything, so a failure leaves the old art alone.
const files = IMAGES.map(name => [name, asset('assets/data/' + name)]);
const fonts = {};
for (const id of FONTS) {
    files.push([`font-${id}.png`, asset(`assets/graphics/1x/font-${id}.png`)]);
    const glyphs = {};
    for (const [tag] of asset(`assets/graphics/1x/font-${id}.fnt`).toString('utf8').matchAll(/<char [^>]*>/g)) {
        const a = Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map(x => [x[1], x[2]]));
        glyphs[a.id] = [a.x, a.y, a.width, a.height, a.xoffset, a.yoffset, a.xadvance].map(Number);
    }
    fonts[id] = glyphs;
}
files.push(['fonts.json', Buffer.from(JSON.stringify(fonts))]);

fs.mkdirSync(OUT, { recursive: true });
for (const [name, buf] of files) fs.writeFileSync(path.join(OUT, name), buf);
console.log(`${files.length} files written to ${OUT}`);
