// The index is lightweight. Full image blobs are read only when needed.
export const uid = () => Array.from(crypto.getRandomValues(new Uint32Array(4)),
    n => n.toString(16).padStart(8, '0')).join('');

export function openBook(scope) {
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

export class Conflict extends Error {}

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
export async function checkPhoto(file) {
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

export async function exportBook(db, data) {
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
export async function importBook(json, data) {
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
