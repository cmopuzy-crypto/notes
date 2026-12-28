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
export function icon(name) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}
const button = (id, name, label, cls = '') => `<button id="${id}" class="icon ${cls}" aria-label="${label}"
    title="${label}">${icon(name)}</button>`;

export const markup = `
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

export const settingsMarkup = `
<div class="inline-drawer">
    <div class="inline-drawer-toggle inline-drawer-header">
        <b>Заметки · Mono Notes</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
    </div>
    <div class="inline-drawer-content">
        <label class="checkbox_label"><input type="checkbox" class="mn-visible">Плавающая иконка</label>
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
