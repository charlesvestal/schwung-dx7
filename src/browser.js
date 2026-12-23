/*
 * Dexed Presets screen: Bank and Preset on one page. See SCREEN.md.
 *
 * A Schwung canvas page (declared in the DSP's chain_params). Schwung draws
 * the header and footer and passes the jog and click here once the page is
 * entered. Three views: the Bank/Preset rows, a bank browser, a preset list.
 */

import * as os from 'os';
import { compareNames } from '/data/UserData/schwung/shared/name_sort.mjs';

const ROW_H = 9;
const TEXT_X = 2;
const BANK_BYTES = 4104;    /* 32-voice DX7 bulk dump */
const GAP_MS = 400;         /* not drawn for this long: the page was left */
const LOAD_WAIT_MS = 400;

/* ---------------------------------------------------------------- util */

function jogDelta(v) {
    v = v | 0;
    return v < 64 ? v : v - 128;
}

function stripSyx(name) {
    return String(name || '').replace(/\.syx$/i, '');
}

function baseName(rel) {
    const s = String(rel || '');
    return s.slice(s.lastIndexOf('/') + 1);
}

function dirName(rel) {
    const s = String(rel || '');
    const i = s.lastIndexOf('/');
    return i >= 0 ? s.slice(0, i) : '';
}

function fit(ctx, text, maxW) {
    let s = String(text == null ? '' : text);
    if (maxW <= 0) return '';
    if (ctx.textWidth(s) <= maxW) return s;
    while (s.length > 1 && ctx.textWidth(s + '..') > maxW) s = s.slice(0, -1);
    return s + '..';
}

/* Schwung doesn't know what a canvas page shows, so speak it from here. */
function say(text) {
    if (text && typeof host_send_screenreader === 'function') host_send_screenreader(text);
}

function sayRow(ctx, st) {
    say(st.row === 0
        ? `Bank, ${stripSyx(baseName(loadedBankRel(ctx))) || 'none'}`
        : `Preset, ${String(ctx.getParam('preset_name') || '').trim() || 'none'}`);
}

function itemLabel(st) {
    if (st.mode === 'presets') return st.names.length ? `${st.cursor + 1}, ${st.names[st.cursor]}` : st.message;
    const it = st.items[st.cursor];
    if (!it) return st.message;
    return it.kind === 'up' ? 'Up one folder' : it.kind === 'dir' ? `Folder, ${it.name}` : it.name;
}

/* ----------------------------------------------------------- DSP reads */

function loadedBankRel(ctx) {
    return ctx.getParam('bank_path') || '';
}

function currentPreset(ctx) {
    const n = parseInt(ctx.getParam('current_preset'), 10);
    return n >= 0 ? n : 0;
}

function presetNames(ctx) {
    try {
        const arr = JSON.parse(ctx.getParam('preset_names') || '[]');
        return Array.isArray(arr) ? arr.map((s) => String(s).trim() || '(no name)') : [];
    } catch (e) {
        return [];
    }
}

/* Banks load on the DSP's worker thread; wait briefly for the swap. */
function waitForBank(ctx) {
    const until = ctx.now() + LOAD_WAIT_MS;
    while (ctx.getParam('bank_busy') === '1' && ctx.now() < until) {
        if (typeof os.sleep === 'function') os.sleep(10);
    }
}

/* -------------------------------------------------------- folder list */

function statOf(path) {
    const r = os.stat(path);
    const st = Array.isArray(r) ? r[0] : r;
    return (Array.isArray(r) && r[1]) || !st ? null : st;
}

/* banks/<rel>: '..', folders, then banks (4104-byte .syx only). */
function listFolder(ctx, rel) {
    const st = ctx.state;
    if (!st.banksDir) st.banksDir = ctx.getParam('banks_dir') || '';
    const dir = rel ? `${st.banksDir}/${rel}` : st.banksDir;
    const r = os.readdir(dir);
    const names = Array.isArray(r) && Array.isArray(r[0]) ? r[0] : [];
    const dirs = [], banks = [];
    for (const name of names) {
        if (!name || name[0] === '.') continue;
        const info = statOf(`${dir}/${name}`);
        if (!info) continue;
        const childRel = rel ? `${rel}/${name}` : name;
        if ((info.mode & 0o170000) === 0o040000) {
            dirs.push({ kind: 'dir', name, rel: childRel });
        } else if (/\.syx$/i.test(name) && info.size === BANK_BYTES) {
            banks.push({ kind: 'bank', name: stripSyx(name), rel: childRel });
        }
    }
    dirs.sort((a, b) => compareNames(a.name, b.name));
    banks.sort((a, b) => compareNames(a.name, b.name));
    const up = rel ? [{ kind: 'up', name: '..', rel: dirName(rel) }] : [];
    return up.concat(dirs, banks);
}

/* --------------------------------------------------------------- views */

function toRows(st, row) {
    st.mode = 'rows';
    st.row = row;
    st.message = '';
}

function enterFolder(ctx, st, rel, focusRel) {
    st.mode = 'banks';
    st.folder = rel;
    st.items = listFolder(ctx, rel);
    const at = st.items.findIndex((it) => it.rel === focusRel);
    st.cursor = at >= 0 ? at : 0;
    st.message = st.items.length ? '' : 'Empty folder';
    say(`${rel ? baseName(rel) : 'Banks'}, ${itemLabel(st)}`);
}

function openBanks(ctx, st) {
    st.loadedRel = loadedBankRel(ctx);
    enterFolder(ctx, st, dirName(st.loadedRel), st.loadedRel);
}

/*
 * The DSP snapshots the sound (edits included) before browsing; Back restores
 * it. `orig` is where that sound came from, for the * marker. `fromBanks` is
 * where Back returns to when the list was opened from the bank browser.
 */
function openPresets(ctx, st, orig, fromBanks) {
    if (!orig) {
        ctx.setParam('snapshot', 'take');
        orig = { bank: loadedBankRel(ctx), preset: currentPreset(ctx) };
    }
    waitForBank(ctx);
    st.mode = 'presets';
    st.names = presetNames(ctx);
    st.orig = orig;
    st.changed = !!fromBanks;
    st.fromBanks = fromBanks || null;
    st.cursor = Math.min(currentPreset(ctx), Math.max(0, st.names.length - 1));
    st.message = st.names.length ? '' : 'No presets';
    say(`Presets, ${itemLabel(st)}`);
}

/* ------------------------------------------------------------ gestures */

function onJog(ctx, st, d) {
    if (st.mode === 'rows') {
        st.row = d > 0 ? 1 : 0;
        sayRow(ctx, st);
    } else if (st.mode === 'banks') {
        if (!st.items.length) return;
        st.cursor = Math.max(0, Math.min(st.items.length - 1, st.cursor + d));
        st.message = '';
        say(itemLabel(st));
    } else if (st.mode === 'presets') {
        const n = st.names.length;
        if (!n) return;
        st.cursor = ((st.cursor + d) % n + n) % n;
        ctx.setParam('preset', String(st.cursor));
        st.changed = true;
        say(itemLabel(st));
    }
}

function onClick(ctx, st) {
    if (st.mode === 'rows') {
        if (st.row === 0) openBanks(ctx, st);
        else openPresets(ctx, st);
    } else if (st.mode === 'banks') {
        const it = st.items[st.cursor];
        if (!it) return;
        if (it.kind === 'up') return enterFolder(ctx, st, it.rel, st.folder);
        if (it.kind === 'dir') return enterFolder(ctx, st, it.rel, null);
        /* A bank: preview it. Nothing is kept until a preset is clicked. */
        const before = { bank: loadedBankRel(ctx), preset: currentPreset(ctx) };
        if (it.rel === before.bank) return openPresets(ctx, st);
        ctx.setParam('snapshot', 'take');
        ctx.setParam('bank_path', it.rel);
        waitForBank(ctx);
        const err = ctx.getParam('bank_error');
        if (err) { st.message = err; say(err); return; }   /* nothing loaded, nothing to restore */
        openPresets(ctx, st, before, { folder: st.folder, rel: it.rel });
    } else if (st.mode === 'presets') {
        if (currentPreset(ctx) !== st.cursor) ctx.setParam('preset', String(st.cursor));
        toRows(st, 1);
        say(`Loaded ${st.names[st.cursor] || ''}`);
    }
}

/* Back: one level up. False at the top, and Schwung leaves the page. */
function onBack(ctx, st) {
    if (st.mode === 'banks') {
        if (st.folder) enterFolder(ctx, st, dirName(st.folder), st.folder);
        else { toRows(st, 0); sayRow(ctx, st); }
        return true;
    }
    if (st.mode === 'presets') {
        if (st.changed) {
            ctx.setParam('snapshot', 'restore');
            waitForBank(ctx);
        }
        if (st.fromBanks) {
            st.loadedRel = loadedBankRel(ctx);
            enterFolder(ctx, st, st.fromBanks.folder, st.fromBanks.rel);
        } else {
            toRows(st, 1);
            sayRow(ctx, st);
        }
        return true;
    }
    toRows(st, 0);
    return false;
}

function ensureState(st) {
    if (!st.mode) toRows(st, 0);
}

/* ---------------------------------------------------------------- draw */

function drawList(ctx, rows, cursor, marked, w, h) {
    const visible = Math.max(1, Math.floor(h / ROW_H));
    const scroll = rows.length > visible;
    const top = scroll
        ? Math.max(0, Math.min(rows.length - visible, cursor - Math.floor(visible / 2)))
        : 0;
    const right = w - (scroll ? 5 : 2);
    const markW = ctx.textWidth('*');
    for (let i = 0; i < visible && top + i < rows.length; i++) {
        const idx = top + i;
        const y = i * ROW_H + 1;
        const color = idx === cursor ? 0 : 1;
        if (idx === cursor) ctx.fillRect(0, y - 1, right + 1, ROW_H, 1);
        const mark = marked(idx);
        ctx.print(TEXT_X, y, fit(ctx, rows[idx], right - TEXT_X - (mark ? markW + 5 : 1)), color);
        if (mark) ctx.print(right - markW, y, '*', color);
    }
    if (scroll) {
        const trackH = visible * ROW_H;
        const thumbH = Math.max(3, Math.floor(trackH * visible / rows.length));
        const thumbY = Math.floor((trackH - thumbH) * top / (rows.length - visible));
        ctx.fillRect(w - 2, thumbY, 1, thumbH, 1);
    }
}

/* The row cursor is always shown: a canvas page is not told whether it has
 * been entered. The footer says which (JOG PAGE vs JOG SEL). */
function drawRows(ctx, st, values, w) {
    const busy = values.bank_busy === '1';
    const rows = [
        ['Bank', busy ? 'Loading...' : stripSyx(baseName(values.bank_path)) || '--'],
        ['Preset', busy ? '' : String(values.preset_name || '').trim() || '--'],
    ];
    const valueW = w - 4 - TEXT_X - ctx.textWidth('Preset') - 8;
    rows.forEach(([label, value], i) => {
        const y = i * ROW_H + 1;
        const color = st.row === i ? 0 : 1;
        if (st.row === i) ctx.fillRect(0, y - 1, w - 1, ROW_H, 1);
        ctx.print(TEXT_X, y, label, color);
        const v = fit(ctx, value, valueW);
        ctx.print(w - 3 - ctx.textWidth(v), y, v, color);
    });
    if (st.message) ctx.print(TEXT_X, 3 * ROW_H + 1, fit(ctx, st.message, w - 4), 1);
}

function drawPage(ctx, o) {
    const st = o.state;
    ensureState(st);
    /* Left some other way (Shift+jog, another screen): start again from the
     * rows. Whatever was being previewed stays loaded. */
    if (st.lastDrawMs && o.nowMs - st.lastDrawMs > GAP_MS) toRows(st, 0);
    st.lastDrawMs = o.nowMs;

    const w = o.width, h = o.height;
    if (st.mode === 'banks') {
        const loaded = st.loadedRel || '';
        const listH = st.message ? h - ROW_H : h;
        const labels = st.items.map((it) => (it.kind === 'dir' ? `[${it.name}]` : it.name));
        drawList(ctx, labels, st.cursor, (i) => {
            const it = st.items[i];
            return it.kind === 'bank' ? it.rel === loaded
                 : it.kind === 'dir' && loaded.startsWith(`${it.rel}/`);
        }, w, listH);
        if (st.message) ctx.print(TEXT_X, listH + 1, fit(ctx, st.message, w - 4), 1);
    } else if (st.mode === 'presets') {
        /* * marks the preset Back restores, when it is in this list. */
        const orig = st.fromBanks ? -1 : st.orig.preset;
        const labels = st.names.map((n, i) => `${String(i + 1).padStart(2, ' ')} ${n}`);
        drawList(ctx, labels, st.cursor, (i) => i === orig, w, h);
    } else {
        drawRows(ctx, st, o.values || {}, w);
    }
}

/* -------------------------------------------------------------- export */

globalThis.canvas_overlay = {
    drawPage,

    onMidi(ctx, msg) {
        const st = ctx.state;
        ensureState(st);
        const d = msg && msg.data;
        if (!d || (d[0] & 0xF0) !== 0xB0) return true;
        if (d[1] === 14) onJog(ctx, st, jogDelta(d[2]));
        else if (d[1] === 3 && d[2] > 0) onClick(ctx, st);
        return true;
    },

    handleBack(ctx) {
        ensureState(ctx.state);
        return onBack(ctx, ctx.state);
    },
};
