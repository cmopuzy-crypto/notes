// Mono Notes 1.0.1 · SillyTavern UI extension

// The index is lightweight. Full image blobs are read only when needed.
const uid = () => Array.from(crypto.getRandomValues(new Uint32Array(4)),
    n => n.toString(16).padStart(8, '0')).join('');

function openBook(scope) {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('st-mono-notes/' + scope, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('book');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => db.close();
            resolve(new Book(db));
        };
    });
}

class Conflict extends Error {}

class Book {
    constructor(db) {
        this.db = db;
    }

    async read(key = 'index') {
        return new Promise((resolve, reject) => {
            const request = this.db.transaction('book').objectStore('book').get(key);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result ??
                (key === 'index' ? { revision: 0, notes: [], folders: [] } : null));
        });
    }

    // Commit attachment edits and their references together. Never silently
    // overwrite a more recent edit from another SillyTavern tab.
    commit(data, added = [], removed = []) {
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction('book', 'readwrite');
            const store = tx.objectStore('book');
            const check = store.get('revision');
            let failure;
            tx.onabort = () => reject(failure || tx.error || new Error('Storage unavailable'));
            tx.oncomplete = () => resolve();
            check.onsuccess = () => {
                if ((check.result ?? 0) !== data.revision) {
                    failure = new Conflict();
                    tx.abort();
                    return;
                }
                try {
                    const revision = data.revision + 1;
                    store.put({ ...data, revision }, 'index');
                    store.put(revision, 'revision');
                    for (const [id, file] of added) store.add(file, id);
                    for (const id of removed) store.delete(id);
                } catch (error) {
                    failure = error;
                    tx.abort();
                }
            };
        });
    }
}

const formats = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
async function checkPhoto(file) {
    if (!file || !formats.has(file.type)) throw new Error('Выберите JPG, PNG, GIF, WebP или AVIF.');
    const img = new Image();
    const url = URL.createObjectURL(file);
    try {
        img.src = url;
        await img.decode();
    } catch {
        throw new Error('Браузер не смог открыть изображение.');
    } finally {
        URL.revokeObjectURL(url);
    }
}

function toDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

async function exportBook(db, data) {
    const notes = [];
    for (const note of data.notes) {
        const photos = [];
        for (const id of note.photos) {
            const file = await db.read(id);
            if (!file) throw new Error('Не удалось прочитать вложение.');
            photos.push(await toDataURL(file));
        }
        notes.push({ ...note, photos });
    }
    const json = JSON.stringify({ format: 'mono-notes-1', folders: data.folders, notes });
    return new Blob([json], { type: 'application/json' });
}

// Import appends independent copies. Never use keys, markup or URLs from a file directly.
async function importBook(json, data) {
    const { format, notes, folders } = JSON.parse(json);
    const invalid = () => { throw new Error('Неверный формат копии.'); };
    if (format !== 'mono-notes-1' || !Array.isArray(notes) || !Array.isArray(folders)) invalid();
    const mapping = new Map([['', '']]);
    const added = [];
    for (const { id, name } of folders) {
        if (typeof id !== 'string' || mapping.has(id) || typeof name !== 'string' ||
            !name.trim() || name.length > 80) invalid();
        let folder = data.folders.find(f => f.name.toLowerCase() === name.trim().toLowerCase());
        if (!folder) {
            folder = { id: uid(), name: name.trim() };
            data.folders.push(folder);
        }
        mapping.set(id, folder.id);
    }
    for (const { title, body, folder, time, photos } of notes) {
        if (typeof title !== 'string' || typeof body !== 'string' || !mapping.has(folder) ||
            !Number.isSafeInteger(time) || time < 0 || time > 8640000000000000 || !Array.isArray(photos)) invalid();
        const note = { id: uid(), folder: mapping.get(folder), title, body, time, photos: [] };
        for (const src of photos) {
            if (typeof src !== 'string') invalid();
            const match = /^data:(image\/(?:png|jpeg|gif|webp|avif));base64,/.exec(src);
            if (!match) invalid();
            const bytes = Uint8Array.from(atob(src.slice(match[0].length)), x => x.charCodeAt(0));
            const file = new Blob([bytes], { type: match[1] });
            await checkPhoto(file);
            const id = uid();
            note.photos.push(id);
            added.push([id, file]);
        }
        data.notes.push(note);
    }
    return added;
}

// Scoped to the shadow root so SillyTavern themes cannot restyle the editor.
const styles = `
:host {
    all: initial;
    display: block !important;
    visibility: visible !important;
    position: fixed !important;
    inset: 0 !important;
    z-index: 2147483000 !important;
    pointer-events: none !important;
    box-sizing: border-box;
    padding: env(safe-area-inset-top,0px) env(safe-area-inset-right,0px)
             env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);
    color-scheme: dark;
    font: 15px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
    color: #f5f5f7;
    --line: #29292b;
    --dim: #aaaab0;
    --surface: #1c1c1e;
    --active: #37373a;
}
* { box-sizing: border-box; scrollbar-width: thin; scrollbar-color: #49494b transparent; }
[hidden], .mobile { display:none !important; }
svg { flex: none; width: 21px; height: 21px; }
input, textarea, select, button { margin: 0; border: 0; color: inherit; background: none; font: inherit; padding: 0; min-width: 0; }
button, select { cursor: pointer; touch-action: manipulation; }
button { display:flex; align-items:center; justify-content:center; gap: 7px; color:#dedee1; border-radius: 9px; }
button:focus-visible, #move:focus-within, #searchBox:focus-within, #name:focus { outline: 2px solid #98989f; outline-offset: -2px; }
input,textarea { outline:0; caret-color: white; }
::selection { background: #55555a; color: white; }
::placeholder { color: #89898f; opacity:1; }
button:disabled { opacity:.4; cursor: default; }
.icon { width: 38px; height:38px; flex:none; }
#float {
    position:fixed; left:calc(100vw - 54px); top:58%;
    width:44px; height:44px; padding:5px; background:transparent;
    border-radius:14px; color:white; pointer-events:auto; cursor:grab;
    touch-action:none; user-select:none; -webkit-user-select:none;
    -webkit-touch-callout:none; -webkit-tap-highlight-color:transparent;
}
#float::before {
    content:""; position:absolute; inset:5px; border-radius:11px;
    background:#151516; border:1px solid #939398;
    box-shadow:0 2px 8px #0007; pointer-events:none;
}
#float:active { cursor:grabbing; }
#float:active::before { background:#404044; }
#float svg { position:relative; width:20px; height:20px; pointer-events:none; }
#float:not(:disabled):hover { background:transparent; }
dialog, dialog::backdrop { pointer-events:auto; }
dialog {
    position: fixed; inset:0; margin:auto; padding:0; overflow:hidden; color:inherit; font:inherit;
    background:#050505; border:1px solid #343437; border-radius:21px; box-shadow:0 20px 76px #0009;
    max-width:calc(100vw - 24px); max-height:calc(100dvh - 24px);
}
dialog::backdrop { background:rgba(0,0,0,.49); }
#panel { width:900px; height:635px; }
#panel[open], aside, section, #editor { display:flex; flex-direction:column; min-height:0; min-width:0; }
#layout { display:grid; grid-template-columns: min(34%,300px) 1fr; min-height:0; flex:1; }
aside { background:#111112; border-right: 1px solid var(--line); }
section { background:#030303; }
.bar { display:flex; align-items:center; padding:9px 13px 5px; gap:3px; flex:none; }
.space { flex:1; }
#folders { padding:7px 5px 7px 0; gap:1px; }
#folders svg, #back svg { stroke-width:2; }
h1,h2,p { margin:0; }
h1 { margin: 5px 20px 13px; font-size:29px; font-weight:700; line-height:1.2; letter-spacing:-.7px; }
h1,.cut,#folderLabel { white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
#searchBox, #name { display:flex; align-items:center; color:var(--dim); background:#262628; padding:0 10px; height:36px; border-radius:10px; gap:7px; }
#searchBox { margin:0 16px 8px; flex:none; }
#searchBox svg { width:18px; height:18px; stroke-width:2; }
#search { width:100%; height:100%; color:white; }
#rows { overflow:auto; flex:1; padding:0 10px 12px; overscroll-behavior:contain; }
.group { font-size:14px; font-weight:600; color:#b6b6bb; margin:15px 10px 7px; }
.row, .folderline { display:flex; align-items:center; width:100%; text-align:left; border-radius:11px; }
.row { justify-content:flex-start; padding:12px; gap:12px; color:#fafafa; }
.row[aria-current="true"] { background:var(--active); }
.summary { min-width:0; flex:1; display:grid; gap:3px; }
.summary strong { font-weight:600; font-size:16px; }
.summary span, .summary time { font-size:13px; color:var(--dim); }
.summary time { color:#d5d5d9; margin-right:8px; }
.row img { flex:none; width:43px; height:43px; border-radius:7px; object-fit:cover; }
.folderline .row { padding:12px 10px; flex:1; }
.folderline .cut { flex:1; }
.folderline .icon { color:var(--dim); }
.folderline small { color:#bcbcc2; }
#count, #date { font-size:12px; color:var(--dim); text-align:center; }
#count { padding:11px; border-top:1px solid var(--line); }
#move { position:relative; display:flex; align-items:center; min-width:0; gap:7px; color:#cacace; padding:8px; border-radius:8px; font-size:14px; }
#target { position:absolute; inset:0; width:100%; height:100%; opacity:0; }
#target option { background:#222; color:white; }
#editor { padding:0 clamp(20px,4vw,40px) 20px; flex:1; }
#date { padding: 6px 0 23px; }
textarea { width:100%; resize:none; display:block; overflow-wrap:anywhere; }
#title { font-size:28px; font-weight:700; letter-spacing:-.6px; line-height:1.2; max-height:30%; flex:none; }
#body { margin-top:12px; font-size:17px; line-height:1.55; flex:1; min-height:40px; }
#photos { display:flex; gap:10px; overflow-x:auto; flex:none; }
#photos:not(:empty) { padding:14px 0 4px; }
#photos button { overflow:hidden; flex:none; }
#photos img { width:clamp(58px,12dvh,100px); aspect-ratio:1; object-fit:cover; }
#empty, .noresults { display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; gap:17px; color:var(--dim); }
#empty { flex:1; padding:0 15px 50px; }
#empty > svg { width:56px; height:56px; stroke-width:1.1; color:#808086; }
.noresults { font-size:14px; padding:38px 0 10px; }
h2 { font-size:19px; font-weight:600; color:#ededee; letter-spacing:-.2px; }
.primary { background:#e4e4e7; color:#111; font-weight:600; font-size:14px; padding:10px 16px; border-radius:20px; }
.primary svg { width:18px; height:18px; stroke-width:1.9; }
#sheet { width:330px; padding:21px; background:var(--surface); text-align:center; overflow:auto; }
#detail { color:#c0c0c6; font-size:14px; margin-top:6px; overflow-wrap:anywhere; }
#detail:empty { display:none; }
#name { margin-top:14px; width:100%; background:#333336; color:white; font-size:16px; height:40px; }
#choices { display:flex; flex-wrap:wrap; gap:8px; margin-top:20px; }
#choices button { flex:1; padding:11px; background:#39393c; }
#choices button:last-child { background:#e5e5e8; color:#101011; font-weight:600; }
#choices button:first-child:nth-last-child(3) { flex-basis:100%; }
#viewer { background:#050505; }
#viewer img { display:block; max-width:calc(100vw - 32px); max-height:calc(100dvh - 98px); }
#viewer .bar { justify-content:space-between; padding:5px; }
#warning { display:flex; align-items:center; gap:12px; justify-content:center; padding:12px; color:#fff; font-size:14px; background:#343437; }
#warning button { text-decoration:underline; flex:none; }
@media (hover:hover) {
    button:not(:disabled):hover, #move:hover { background-color:#303033; color:white; }
    .primary:not(:disabled):hover { background:#fff; color:#111; }
}
@media (max-width:680px) {
    .mobile { display:flex !important; }
    #panel { border:0; width:100vw; height:100dvh; max-width:none; max-height:none; border-radius:0;
        padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom); }
    #layout { grid-template-columns:1fr; }
    #panel[data-view="edit"] aside, #panel[data-view="list"] section { display:none; }
    aside { border:0; background:#050505; }
    #search { font-size:16px; }
    #rows { padding:0 16px 10px; }
    .row[aria-current="true"], .row { background:var(--surface); }
    .row { border-radius:0; padding:14px; }
    .group + .row, #rows > .row:first-child { border-radius:13px 13px 0 0; }
    .row:last-child, .row:has(+ .group) { border-bottom-left-radius:13px; border-bottom-right-radius:13px; }
    .row + .row { border-top:1px solid #333335; }
    .folderline { border-bottom:1px solid var(--line); border-radius:0; }
    .folderline .row { background:none; }
    .icon { width:40px; height:40px; }
    .bar { padding:8px; }
}
@media (max-height:420px) {
    #date, #count, #empty > svg { display:none; }
    .bar { padding-block:2px; }
    #title { font-size:22px; }
    #body { margin-top:5px; }
    #editor { padding-bottom:6px; }
    #photos:not(:empty) { padding-top:4px; }
    #photos img { width:42px; }
    h1 { font-size:21px; margin-block:0 6px; }
}
`;

// All markup is static. Note text and folder names are assigned through DOM properties.
const paths = {
    note: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 9h18M7.5 13h9M7.5 17h5"/>',
    compose: '<path d="M12 4H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-6M9 15l.8-3.6L18.6 2.6a2 2 0 0 1 2.8 2.8l-8.8 8.8L9 15ZM17 4.4l2.7 2.7"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    back: '<path d="m15 5-7 7 7 7"/>',
    folder: '<path d="M2 7a3 3 0 0 1 3-3h4l2.5 2.5H19c2 0 3 1 3 3V17a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3ZM2 10h20"/>',
    newFolder: '<path d="M11 20H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h4l2.5 2.5H19c2 0 3 1 3 3V12M2 10h20M18 14v8m-4-4h8"/>',
    photo: '<rect x="2.5" y="4" width="19" height="16" rx="3"/><circle cx="8" cy="9.5" r="1.7"/><path d="m3 17 4-4 3.5 3.5L16 11l5 5"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3m-10 0 1 13q.2 2 2 2h8q1.8 0 2-2l1-13M10 10v7m4-7v7"/>',
    search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
    more: '<path stroke-width="3" d="M5 12h.01M12 12h.01M19 12h.01"/>',
    all: '<rect x="6.5" y="6.5" width="14.5" height="15" rx="3"/><path d="M3 17V6a3 3 0 0 1 3-3h11m-6 9h6m-6 4h4"/>',
};
function icon(name) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}
const button = (id, name, label, cls = '') => `<button id="${id}" class="icon ${cls}" aria-label="${label}"
    title="${label}">${icon(name)}</button>`;

const markup = `
${button('float','note','Открыть заметки')}
<dialog id="panel" aria-label="Заметки" lang="ru" data-view="list">
    <div id="layout">
        <aside>
            <div class="bar">
                <button id="folders">${icon('back')}Папки</button>
                <span class="space"></span>
                ${button('newFolder','newFolder','Новая папка')}
                ${button('compose','compose','Новая заметка')}
                ${button('closeList','close','Закрыть заметки','mobile')}
            </div>
            <h1 id="heading">Заметки</h1>
            <label id="searchBox">${icon('search')}<input type="search" id="search" placeholder="Поиск" aria-label="Поиск заметок"></label>
            <div id="rows"></div>
            <footer id="count"></footer>
        </aside>
        <section>
            <div class="bar">
                ${button('back','back','К списку','mobile')}
                <label id="move" title="Переместить в папку">
                    ${icon('folder')}<span id="folderLabel"></span>
                    <select id="target" aria-label="Переместить в папку"></select>
                </label>
                <span class="space"></span>
                ${button('photo','photo','Добавить фото')}
                <input type="file" id="files" hidden multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif">
                ${button('remove','trash','Удалить заметку')}
                ${button('close','close','Закрыть заметки')}
            </div>
            <div id="empty">
                ${icon('note')}
                <h2 id="emptyHeading">Здесь пока пусто</h2>
                <button class="primary" id="start">${icon('compose')}Создать заметку</button>
            </div>
            <div id="editor" hidden>
                <div id="date"></div>
                <textarea id="title" rows="1" placeholder="Заголовок" aria-label="Заголовок"></textarea>
                <textarea id="body" placeholder="Текст заметки" aria-label="Текст заметки"></textarea>
                <div id="photos"></div>
            </div>
        </section>
    </div>
    <div id="warning" role="alert" hidden><span></span><button id="retry">Повторить</button></div>
    <dialog id="sheet" aria-labelledby="question">
        <h2 id="question"></h2>
        <p id="detail"></p>
        <input id="name" maxlength="80" placeholder="Название" aria-label="Название папки">
        <div id="choices"></div>
    </dialog>
    <dialog id="viewer" aria-label="Просмотр фото">
        <img id="full" alt="Фото из заметки">
        <div class="bar">${button('detach','trash','Удалить фото')}${button('done','close','Закрыть фото')}</div>
    </dialog>
</dialog>`;

const settingsMarkup = `
<div class="inline-drawer">
    <div class="inline-drawer-toggle inline-drawer-header">
        <b>Заметки · Mono Notes</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
    </div>
    <div class="inline-drawer-content">
        <div class="flex-container" style="align-items:center">
            <label class="checkbox_label"><input type="checkbox" class="mn-visible">Плавающая иконка</label>
            <button type="button" class="menu_button mn-reset" style="width:auto">Вернуть иконку</button>
        </div>
        <button type="button" class="menu_button menu_button_icon mn-open" style="width:100%">
            <i class="fa-solid fa-note-sticky"></i> Открыть заметки
        </button>
        <small>Заметки и фото хранятся в этом браузере. Перед очисткой данных сайта сохраните копию.</small>
        <div class="flex-container">
            <button type="button" class="menu_button mn-save" style="width:auto">Скачать копию</button>
            <button type="button" class="menu_button mn-load" style="width:auto">Импорт</button>
            <input type="file" accept=".json,application/json" hidden class="mn-json">
        </div>
        <small class="mn-result" role="status"></small>
    </div>
</div>`;

const context = () => SillyTavern.getContext();
const localPrefs = {};
function prefs() {
    const all = context().extensionSettings;
    if (!all) return localPrefs;
    return all.monoNotes ??= {};
}
const savePrefs = () => context().saveSettingsDebounced?.();
const host = document.createElement('div');
host.id = 'st-mono-notes';
const root = host.attachShadow({ mode: 'open' });
root.innerHTML = `<style>${styles}</style>${markup}`;
const $ = id => root.getElementById(id);
const panel = $('panel');
const settings = document.createElement('div');
settings.id = 'mono-notes-settings';
settings.innerHTML = settingsMarkup;
const setting = key => settings.querySelector('.mn-' + key);
const small = matchMedia('(max-width:680px)');
const element = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
};

let db, data, selected = null, filter = null, folderView = false, draft = null;
let busy = false, saving = false, dirty = false, failed = false;
const current = () => data.notes.find(n => n.id === selected);
const folderName = id => data.folders.find(f => f.id === id)?.name || 'Без папки';
const blank = n => !n.title.trim() && !n.body.trim() && !n.photos.length;
// An untouched compose screen should not produce an empty note on the next save.
function discardDraft() {
    if (!draft) return;
    data.notes = data.notes.filter(n => n.id !== draft || !blank(n));
    draft = null;
}
const describe = n => n.title.trim() || n.body.trim().split('\n', 1)[0] || (n.photos.length ? 'Фотография' : 'Без названия');
const plural = (n, variants) => n + ' ' + variants[new Intl.PluralRules('ru').select(n)];

async function database() {
    if (db) return db;
    // Some releases expose the account only through user.js.
    let handle = context().currentUser?.handle;
    if (!handle) {
        try { handle = (await import('/scripts/user.js')).currentUser?.handle; }
        catch { /* Older hosts can still provide per-account extension settings. */ }
    }
    const p = prefs();
    if (!p.book && !handle) {
        p.book = uid();
        savePrefs();
    }
    db = await openBook(p.book || 'user/' + handle);
    return db;
}

function report(message) {
    if (panel.open) {
        $('warning').hidden = !message;
        $('warning').firstElementChild.textContent = message;
        $('retry').hidden = !failed;
    } else {
        setting('result').textContent = message;
        if (message) globalThis.toastr?.error(message, 'Заметки');
    }
}

function issue(error) {
    if (error instanceof Conflict) return 'Заметки изменены в другой вкладке. Скопируйте свои правки и заново откройте заметки.';
    if (error?.name === 'QuotaExceededError') return 'Недостаточно места в браузере. Освободите место и повторите.';
    return 'Не удалось сохранить изменения. Проверьте доступ к хранилищу браузера.';
}

// Coalesce keystrokes while a transaction is running. "dirty" stays set on error.
let pending = Promise.resolve();
function saveText() {
    dirty = true;
    if (saving) return;
    saving = true;
    pending = (async () => {
        try {
            while (dirty) {
                dirty = false;
                await db.commit(structuredClone(data));
                data.revision++;
            }
            failed = false;
            report('');
        } catch (error) {
            failed = dirty = true;
            report(issue(error));
        } finally { saving = false; }
    })();
}
$('retry').onclick = saveText;
window.addEventListener('beforeunload', e => {
    if (saving || dirty || busy) { e.preventDefault(); e.returnValue = ''; }
});

// Apply structural changes to a copy. Failed writes leave the previous state intact.
async function change(edit, added = [], removed = []) {
    if (busy) return false;
    busy = true;
    $('layout').inert = true;
    try {
        await pending;
        if (failed) return false;
        const copy = structuredClone(data);
        edit(copy);
        const saved = draft && !added.length
            ? { ...copy, notes: copy.notes.filter(n => n.id !== draft) } : copy;
        await db.commit(saved, added, removed);
        copy.revision++;
        data = copy;
        report('');
        return true;
    } catch (error) {
        report(issue(error));
        return false;
    } finally {
        busy = false;
        $('layout').inert = false;
    }
}

function ask(title, details, choices, value = null) {
    const dlg = $('sheet');
    $('question').textContent = title;
    $('detail').textContent = details;
    const field = $('name');
    field.hidden = value === null;
    field.value = value || '';
    $('choices').replaceChildren();
    dlg.returnValue = '';
    for (const [action, label] of [['', 'Отмена'], ...choices]) {
        const button = element('button', '', label);
        button.onclick = () => {
            if (action && !field.hidden) {
                const name = field.value.trim();
                if (!name || (name !== value && data.folders.some(f => f.name.toLowerCase() === name.toLowerCase()))) {
                    $('detail').textContent = !name ? 'Введите название.' : 'Такая папка уже есть.';
                    field.focus();
                    return;
                }
            }
            dlg.close(action);
        };
        $('choices').append(button);
    }
    field.onkeydown = e => {
        if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            $('choices').lastElementChild.click();
        }
    };
    return new Promise(resolve => {
        dlg.onclose = () => resolve(dlg.returnValue);
        dlg.showModal();
        if (!field.hidden) { field.focus(); field.select(); }
    });
}

const urls = new Map();
const thumbnails = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !target.isConnected) continue;
        thumbnails.unobserve(target);
        loadPhoto(target.dataset.key, target);
    }
}, { root: $('rows'), rootMargin: '100px' }) : null;
function releaseImages(container) {
    for (const img of container.querySelectorAll('img')) {
        thumbnails?.unobserve(img);
        URL.revokeObjectURL(urls.get(img) || '');
        urls.delete(img);
    }
}
async function loadPhoto(id, img) {
    try {
        const blob = await db.read(id);
        if (!img.isConnected || img.dataset.key !== id) return;
        if (!blob) throw new Error();
        const url = URL.createObjectURL(blob);
        urls.set(img, url);
        img.src = url;
    } catch { img.alt = 'Фото недоступно'; }
}
function picture(id, parent, alt = '') {
    const img = element('img');
    img.alt = alt;
    img.dataset.key = id;
    parent.append(img);
    if (thumbnails && !alt) thumbnails.observe(img);
    else loadPhoto(id, img);
    return img;
}

function visibleNotes() {
    const query = $('search').value.toLowerCase().trim();
    return data.notes.filter(n => (filter === null || filter === n.folder) &&
        (!query || (n.title + '\n' + n.body).toLowerCase().includes(query)))
        .sort((a, b) => b.time - a.time);
}

function showFolder(id) {
    discardDraft();
    filter = id;
    folderView = false;
    $('search').value = '';
    selected = visibleNotes()[0]?.id ?? null;
    panel.dataset.view = 'list';
    draw();
    $('rows').scrollTop = 0;
}

async function editFolder(folder) {
    if (folder) {
        const action = await ask('Папка', folder.name, [['delete','Удалить'],['rename','Переименовать']]);
        if (!action) return;
        if (action === 'delete') {
            if (!await ask('Удалить папку?', 'Все заметки из неё останутся в разделе «Без папки».', [['yes','Удалить']])) return;
            if (await change(copy => {
                copy.folders = copy.folders.filter(f => f.id !== folder.id);
                for (const n of copy.notes) if (n.folder === folder.id) n.folder = '';
            })) {
                if (filter === folder.id) filter = null;
                draw();
            }
            return;
        }
    }
    if (!await ask(folder ? 'Переименовать папку' : 'Новая папка', '',
        [['save', folder ? 'Готово' : 'Создать']], folder?.name ?? '')) return;
    const name = $('name').value.trim();
    const id = folder?.id || uid();
    if (await change(copy => {
        if (folder) copy.folders.find(f => f.id === id).name = name;
        else copy.folders.push({ id, name });
    })) {
        if (folder) draw();
        else showFolder(id);
    }
}

function renderFolders(rows) {
    const entries = [{ id:null, name:'Все заметки' }, { id:'', name:'Без папки' }, ...data.folders];
    for (const folder of entries) {
        const line = element('div', 'folderline');
        const button = element('button', 'row');
        button.innerHTML = icon(folder.id === null ? 'all' : 'folder');
        const count = folder.id === null ? data.notes.length : data.notes.filter(n => n.folder === folder.id).length;
        button.append(element('span', 'cut', folder.name), element('small', '', String(count)));
        button.title = folder.name;
        button.onclick = () => showFolder(folder.id);
        line.append(button);
        if (folder.id) {
            const more = element('button', 'icon');
            more.innerHTML = icon('more');
            more.title = 'Изменить папку «' + folder.name + '»';
            more.setAttribute('aria-label', more.title);
            more.onclick = () => editFolder(folder);
            line.append(more);
        }
        rows.append(line);
    }
    $('count').textContent = plural(data.folders.length, { one:'папка', few:'папки', many:'папок' });
}

function renderList() {
    const rows = $('rows');
    const scroll = rows.scrollTop;
    releaseImages(rows);
    rows.replaceChildren();
    $('heading').textContent = folderView ? 'Папки' : filter === null ? 'Заметки' : folderName(filter);
    $('heading').title = $('heading').textContent;
    $('folders').hidden = $('searchBox').hidden = $('compose').hidden = folderView;
    if (folderView) return renderFolders(rows);
    const notes = visibleNotes();
    const today = new Date();
    today.setHours(0,0,0,0);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate()-1);
    let last = '';
    for (const n of notes) {
        const date = new Date(n.time);
        const group = date >= today ? 'Сегодня' : date >= yesterday ? 'Вчера' : 'Ранее';
        if (group !== last) rows.append(element('div', 'group', group));
        last = group;
        const button = element('button', 'row');
        button.setAttribute('aria-current', String(n.id === selected));
        const summary = element('div', 'summary');
        const preview = element('span', 'cut');
        const stamp = group === 'Ранее' ? date.toLocaleDateString('ru-RU')
            : date.toLocaleTimeString('ru-RU', { hour:'2-digit', minute:'2-digit' });
        const excerpt = n.title.trim() ? n.body : n.body.trim().split('\n').slice(1).join(' ');
        preview.append(element('time', '', stamp), excerpt.trim() || (n.photos.length ? 'Фото' : folderName(n.folder)));
        summary.append(element('strong', 'cut', describe(n)), preview);
        button.append(summary);
        if (n.photos.length) picture(n.photos[0], button);
        button.onclick = () => {
            if (n.id !== draft) discardDraft();
            selected = n.id;
            panel.dataset.view = 'edit';
            draw();
        };
        rows.append(button);
    }
    if (!notes.length) {
        const empty = element('div', 'noresults', $('search').value ? 'Ничего не найдено' : 'Пока нет заметок');
        if (!$('search').value) {
            const create = element('button', 'primary mobile', 'Создать заметку');
            create.onclick = newNote;
            empty.append(create);
        }
        rows.append(empty);
    }
    $('count').textContent = plural(notes.length, { one:'заметка', few:'заметки', many:'заметок' });
    rows.scrollTop = scroll;
}

function titleHeight() {
    const t = $('title');
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
}
function updated(n) {
    $('date').textContent = new Date(n.time).toLocaleString('ru-RU', {
        day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit',
    });
}
function renderEditor() {
    const n = current();
    $('editor').hidden = $('move').hidden = $('photo').hidden = $('remove').hidden = !n;
    $('empty').hidden = !!n;
    $('emptyHeading').textContent = $('search').value ? 'Ничего не найдено' : 'Здесь пока пусто';
    releaseImages($('photos'));
    $('photos').replaceChildren();
    if (!n) return;
    $('target').replaceChildren();
    for (const f of [{ id:'', name:'Без папки' }, ...data.folders]) {
        $('target').append(new Option(f.name, f.id));
    }
    $('target').value = n.folder;
    $('folderLabel').textContent = folderName(n.folder);
    updated(n);
    $('title').value = n.title;
    $('body').value = n.body;
    $('body').scrollTop = 0;
    titleHeight();
    n.photos.forEach((id, i) => {
        const button = element('button');
        const img = picture(id, button, 'Фото ' + (i + 1));
        button.onclick = () => {
            if (!img.src) return;
            $('full').src = img.src;
            $('viewer').showModal();
            $('detach').onclick = async () => {
                $('viewer').close();
                if (!await ask('Удалить фото?', '', [['ok','Удалить']])) return;
                if (await change(copy => {
                    const note = copy.notes.find(item => item.id === n.id);
                    note.photos = note.photos.filter(x => x !== id);
                    note.time = Date.now();
                }, [], [id])) draw();
            };
        };
        $('photos').append(button);
    });
}
let redraw;
function draw() {
    clearTimeout(redraw);
    renderList();
    renderEditor();
}

function newNote() {
    if (busy || failed) return;
    folderView = false;
    $('search').value = '';
    if (!current() || !blank(current()) || current().folder !== (filter || '')) {
        discardDraft();
        selected = uid();
        draft = selected;
        data.notes.unshift({ id:selected, folder:filter || '', title:'', body:'', time:Date.now(), photos:[] });
    }
    panel.dataset.view = 'edit';
    draw();
    $('rows').scrollTop = 0;
    $('title').focus();
}

function typing() {
    const n = current();
    if (!n) return;
    n.title = $('title').value;
    n.body = $('body').value;
    draft = null;
    n.time = Date.now();
    updated(n);
    saveText();
    clearTimeout(redraw);
    redraw = setTimeout(renderList, 250);
}
$('title').oninput = () => { titleHeight(); typing(); };
$('body').oninput = typing;
$('title').onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        $('body').focus();
    }
};
$('body').onpaste = e => {
    const images = Array.from(e.clipboardData.files).filter(file => file.type.startsWith('image/'));
    if (images.length) { e.preventDefault(); attach(images); }
};
$('photo').onclick = () => $('files').click();
$('files').onchange = e => {
    const files = Array.from(e.target.files);
    e.target.value = '';
    if (files.length) attach(files);
};
async function attach(files) {
    const id = selected;
    if (!id || busy || failed) return;
    try {
        for (const file of files) await checkPhoto(file);
        if (!panel.open || id !== selected) return;
        const added = files.map(file => [uid(), file]);
        if (await change(copy => {
            const n = copy.notes.find(item => item.id === id);
            n.photos.push(...added.map(pair => pair[0]));
            n.time = Date.now();
        }, added)) {
            draft = null;
            draw();
            $('photos').scrollLeft = $('photos').scrollWidth;
        }
    } catch (error) { report(error.message); }
}

$('done').onclick = () => $('viewer').close();
$('viewer').onclose = () => $('full').removeAttribute('src');
$('remove').onclick = async () => {
    const n = current();
    if (!blank(n) && !await ask('Удалить заметку?', 'Заметка и её фотографии будут удалены.', [['ok','Удалить']])) return;
    if (await change(copy => { copy.notes = copy.notes.filter(item => item.id !== n.id); }, [], n.photos)) {
        selected = visibleNotes()[0]?.id ?? null;
        panel.dataset.view = 'list';
        draw();
    }
};
$('target').onchange = async e => {
    const folder = e.target.value;
    if (draft && draft === selected) current().folder = folder;
    if (draft === selected || await change(copy => { copy.notes.find(n => n.id === selected).folder = folder; })) {
        if (filter !== null) filter = folder;
        folderView = false;
        $('search').value = '';
        draw();
    } else $('target').value = current().folder;
};
$('folders').onclick = () => {
    discardDraft();
    folderView = true;
    draw();
};
$('newFolder').onclick = () => editFolder();
$('start').onclick = $('compose').onclick = newNote;
$('back').onclick = () => {
    discardDraft();
    panel.dataset.view = 'list';
    if (!current()) selected = visibleNotes()[0]?.id ?? null;
    draw();
};
$('search').oninput = () => {
    discardDraft();
    const notes = visibleNotes();
    if (!notes.some(n => n.id === selected)) selected = notes[0]?.id ?? null;
    draw();
};

async function openNotes() {
    if (panel.open || busy) return;
    busy = true;
    try {
        const store = await database();
        data = await store.read();
        if (filter && !data.folders.some(f => f.id === filter)) filter = null;
        $('search').value = '';
        folderView = false;
        if (!visibleNotes().some(n => n.id === selected)) selected = visibleNotes()[0]?.id ?? null;
        panel.dataset.view = 'list';
        panel.showModal();
        fitPanel();
        report('');
        draw();
        if (small.matches) $('folders').focus();
    } catch (error) {
        console.error('Mono Notes', error);
        report('Не удалось открыть заметки. Проверьте, разрешено ли браузеру хранить данные сайта.');
    } finally { busy = false; }
}

async function closeNotes() {
    if (busy || !panel.open) return;
    await pending;
    if (failed) {
        if (!await ask('Закрыть без сохранения?', 'Последние правки не записаны. Их можно скопировать вручную.', [['close','Закрыть']])) return;
        dirty = failed = false;
    }
    clearTimeout(redraw);
    panel.close();
    releaseImages(panel);
    $('rows').replaceChildren();
    $('photos').replaceChildren();
    $('title').value = $('body').value = '';
    draft = null;
    data = null;
}
$('close').onclick = $('closeList').onclick = closeNotes;
panel.oncancel = e => {
    if (e.target !== panel) return;
    e.preventDefault();
    if (small.matches && panel.dataset.view === 'edit') $('back').click();
    else if (folderView) showFolder(filter);
    else closeNotes();
};
panel.onclick = e => {
    if (e.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) closeNotes();
};
// Avoid chat shortcuts, pasting into chat, and drops underneath the dialog.
for (const type of ['keydown', 'keyup', 'keypress', 'input', 'paste', 'dragover', 'drop']) {
    panel.addEventListener(type, e => {
        e.stopPropagation();
        if (type === 'dragover' || type === 'drop') e.preventDefault();
        if (type === 'drop' && current() && e.dataTransfer.files.length) attach([...e.dataTransfer.files]);
    });
}

const floating = $('float');
let drag = null;
let suppressTap = false;
const clamp = n => Math.min(1, Math.max(0, n));
const defaultPosition = [1, 0.62];

// Use the visual viewport, including the offset introduced by mobile keyboards.
// A transparent margin around the glyph keeps the touch target finger-sized.
function limits() {
    const vv = window.visualViewport;
    const css = getComputedStyle(host);
    const pad = side => (parseFloat(css['padding' + side]) || 0) + 7;
    const left = pad('Left'), top = pad('Top');
    return {
        x: (vv?.offsetLeft || 0) + left,
        y: (vv?.offsetTop || 0) + top,
        width: Math.max(0, (vv?.width || innerWidth) - left - pad('Right') - floating.offsetWidth),
        height: Math.max(0, (vv?.height || innerHeight) - top - pad('Bottom') - floating.offsetHeight),
    };
}
function place(pos, bounds = limits()) {
    if (!Array.isArray(pos) || pos.length !== 2 || !pos.every(Number.isFinite)) pos = defaultPosition;
    const x = clamp(pos[0]), y = clamp(pos[1]);
    floating.style.left = Math.round(bounds.x + x * bounds.width) + 'px';
    floating.style.top = Math.round(bounds.y + y * bounds.height) + 'px';
    return [x, y];
}
function positionButton() {
    if (!floating.hidden && host.isConnected) place(drag?.pos || prefs().position);
}
function showButton(visible) {
    drag = null;
    suppressTap = false;
    floating.hidden = !visible;
    setting('visible').checked = visible;
    positionButton();
}
floating.onpointerdown = e => {
    if (e.isPrimary === false || e.button !== 0 || drag) return;
    e.stopPropagation();
    suppressTap = false;
    const rect = floating.getBoundingClientRect();
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY, left:rect.left, top:rect.top };
    try { floating.setPointerCapture(e.pointerId); }
    catch { /* Window listeners also handle uncaptured pointers. */ }
};
function trackPointer(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.pos && Math.hypot(dx, dy) < 6) return;
    suppressTap = true;
    const b = limits();
    drag.pos = place([
        (drag.left + dx - b.x) / Math.max(1, b.width),
        (drag.top + dy - b.y) / Math.max(1, b.height),
    ], b);
}
function finishPointer(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (e.type === 'pointerup') trackPointer(e);
    const pos = drag.pos;
    drag = null;
    if (pos) {
        prefs().position = pos;
        savePrefs();
    }
}
window.addEventListener('pointermove', trackPointer, true);
window.addEventListener('pointerup', finishPointer, true);
window.addEventListener('pointercancel', finishPointer, true);
floating.onlostpointercapture = finishPointer;
floating.oncontextmenu = e => e.preventDefault();
floating.onclick = e => {
    e.stopPropagation();
    if (!suppressTap || (!e.detail && !e.pointerType)) openNotes();
    suppressTap = false;
};
function resize() {
    positionButton();
    if (panel.open) {
        titleHeight();
        fitPanel();
    }
}
function fitPanel() {
    const vv = window.visualViewport;
    if (!vv || !small.matches || vv.scale !== 1) {
        panel.style.height = panel.style.top = panel.style.bottom = '';
        return;
    }
    panel.style.height = vv.height + 'px';
    panel.style.top = vv.offsetTop + 'px';
    panel.style.bottom = 'auto';
}
window.addEventListener('resize', resize);
window.addEventListener('pageshow', resize);
window.visualViewport?.addEventListener('resize', resize);
window.visualViewport?.addEventListener('scroll', resize);

async function backup(file) {
    if (busy || panel.open) return;
    if (file && !confirm('Добавить заметки из копии? Текущие записи сохранятся. Повторный импорт создаст дубликаты.')) return;
    busy = true;
    setting('result').textContent = file ? 'Импорт…' : 'Подготовка копии…';
    try {
        const store = await database();
        const copy = await store.read();
        if (file) {
            const added = await importBook(await file.text(), copy);
            await store.commit(copy, added);
            setting('result').textContent = 'Заметки добавлены.';
        } else {
            const blob = await exportBook(store, copy);
            const link = element('a');
            link.download = 'MonoNotes-' + new Date().toISOString().slice(0,10) + '.json';
            link.href = URL.createObjectURL(blob);
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 60000);
            setting('result').textContent = 'Копия подготовлена.';
        }
    } catch (error) {
        console.error('Mono Notes', error);
        report(error instanceof Conflict || error.name === 'QuotaExceededError' ? issue(error)
            : file ? 'Не удалось импортировать копию. Проверьте файл.' : 'Не удалось создать копию.');
    } finally { busy = false; }
}

function init() {
    if (document.getElementById(host.id)) return;
    showButton(prefs().floating !== false);
    setting('visible').onchange = e => {
        prefs().floating = e.target.checked;
        showButton(prefs().floating);
        savePrefs();
    };
    setting('reset').onclick = () => {
        prefs().position = [...defaultPosition];
        prefs().floating = true;
        showButton(true);
        savePrefs();
    };
    setting('open').onclick = openNotes;
    setting('save').onclick = () => backup();
    setting('load').onclick = () => setting('json').click();
    setting('json').onchange = e => {
        const file = e.target.files[0];
        e.target.value = '';
        if (file) backup(file);
    };
    document.body.append(host);
    (document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings'))?.append(settings);
    resize();
    const { actions } = context();
    if (actions?.register) {
        actions.register('mono-notes:open', { place:'wand', label:'Заметки', icon:'fa-note-sticky', run:openNotes });
    } else {
        const item = element('div', 'list-group-item flex-container flexGap5');
        item.id = 'mono-notes-open';
        item.innerHTML = '<div class="fa-solid fa-note-sticky extensionsMenuExtensionButton"></div><span>Заметки</span>';
        item.setAttribute('role','button');
        item.tabIndex = 0;
        item.onclick = openNotes;
        item.onkeydown = e => { if (['Enter',' '].includes(e.key)) item.click(); };
        document.querySelector('#extensionsMenu')?.append(item);
    }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once:true });
else init();

// Explicitly mark the single-file build as an ES module.
export {};
