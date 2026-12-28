import { openBook, Conflict, checkPhoto, uid, exportBook, importBook } from './storage.js';
import { markup, settingsMarkup, icon } from './view.js';
import { styles } from './styles.js';

const context = () => SillyTavern.getContext();
const prefs = () => context().extensionSettings.monoNotes ??= {};
const savePrefs = () => context().saveSettingsDebounced();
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
let drag, moved = false;
function position(x, y) {
    const width = Math.max(1, innerWidth - 46);
    const height = Math.max(1, innerHeight - 46);
    const clamp = n => Math.min(1, Math.max(0, n));
    floating.style.left = clamp(x) * width + 'px';
    floating.style.top = clamp(y) * height + 'px';
    floating.style.right = floating.style.bottom = 'auto';
    return [clamp(x), clamp(y)];
}
floating.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    moved = false;
    drag = { x:e.clientX, y:e.clientY, left:floating.offsetLeft, top:floating.offsetTop };
    floating.setPointerCapture(e.pointerId);
};
floating.onpointermove = e => {
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx,dy) < 6) return;
    moved = true;
    drag.pos = position((drag.left + dx) / Math.max(1, innerWidth - 46), (drag.top + dy) / Math.max(1, innerHeight - 46));
};
floating.onlostpointercapture = () => {
    if (drag?.pos) { prefs().position = drag.pos; savePrefs(); }
    drag = null;
};
floating.onclick = e => { if (!moved || !e.detail) openNotes(); };
function resize() {
    if (prefs().position) position(...prefs().position);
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
window.visualViewport?.addEventListener('resize', fitPanel);
window.visualViewport?.addEventListener('scroll', fitPanel);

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
    floating.hidden = prefs().floating === false;
    setting('visible').checked = !floating.hidden;
    setting('visible').onchange = e => {
        prefs().floating = e.target.checked;
        floating.hidden = !prefs().floating;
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
