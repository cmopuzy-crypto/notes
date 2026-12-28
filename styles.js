// Scoped to the shadow root so SillyTavern themes cannot restyle the editor.
export const styles = `
:host {
    all: initial;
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
    position:fixed; z-index: 3000; right: 18px; bottom: calc(105px + env(safe-area-inset-bottom));
    width: 46px; height: 46px; border-radius: 15px; color: #ededf0;
    background: #151516; border: 1px solid #555558; box-shadow:0 3px 14px #0006;
    touch-action: none; user-select:none; -webkit-user-select:none;
}
#float svg { width:25px; height:25px; }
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
    button:not(:disabled):hover, #move:hover, #float:hover { background-color:#303033; color:white; }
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
