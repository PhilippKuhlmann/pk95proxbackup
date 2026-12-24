// PK95 ProxBackup web UI: single page app (vanilla JS). This file: helpers, API, sign-in, frame,
// routing. The pages are in overview.js, servers.js, storage.js, guests.js, jobs.js and settings.js.
"use strict";

const ICONS = {
"home": "M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.250c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25",
"apps": "M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z",
"server": "M21.75 17.25v-.228a4.5 4.5 0 00-.12-1.03l-2.268-9.64a3.375 3.375 0 00-3.285-2.602H7.923a3.375 3.375 0 00-3.285 2.602l-2.268 9.64a4.5 4.5 0 00-.12 1.03v.228m19.5 0a3 3 0 01-3 3H5.25a3 3 0 01-3-3m19.5 0a3 3 0 00-3-3H5.25a3 3 0 00-3 3m16.5 0h.008v.008h-.008v-.008zm-3 0h.008v.008h-.008v-.008z",
"rocket": "M15.59 14.37a6 6 0 01-5.84 7.38v-4.8m5.84-2.58a14.98 14.98 0 006.16-12.12A14.98 14.98 0 009.631 8.41m5.96 5.96a14.926 14.926 0 01-5.841 2.58m-.119-8.54a6 6 0 00-7.381 5.84h4.8m2.581-5.84a14.927 14.927 0 00-2.58 5.84m2.699 2.7c-.103.021-.207.041-.311.06a15.09 15.09 0 01-2.448-2.448 14.9 14.9 0 01.06-.312m-2.24 2.39a4.493 4.493 0 00-1.757 4.306 4.493 4.493 0 004.306-1.758M16.5 9a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z",
"cog": "M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z M15 12a3 3 0 11-6 0 3 3 0 016 0z",
"plus": "M12 4.5v15m7.5-7.5h-15",
"envelope": "M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75",
"expand": "M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15",
"pencil": "M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10",
"trash": "M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0",
"play": "M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z",
"stop": "M5.25 7.5A2.25 2.25 0 017.5 5.25h9a2.25 2.25 0 012.25 2.25v9a2.25 2.25 0 01-2.25 2.25h-9a2.25 2.25 0 01-2.25-2.25v-9z",
"power": "M5.636 5.636a9 9 0 1012.728 0M12 3v9",
"refresh": "M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99",
"external": "M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25",
"check": "M4.5 12.75l6 6 9-13.5",
"x": "M6 18L18 6M6 6l12 12",
"clock": "M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z",
"warn": "M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z",
"key": "M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z",
"globe": "M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418",
"copy": "M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H9.75",
"eye": "M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z M15 12a3 3 0 11-6 0 3 3 0 016 0z",
"eye-off": "M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88",
"cpu": "M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25zm.75-12h9v9h-9v-9z",
"box": "M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9",
"back": "M15 19l-7-7 7-7",
"lock": "M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z",
"logout": "M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75",
"user": "M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.5 20.25a7.5 7.5 0 0115 0",
"sparkles": "M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z",
"list": "M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM3.75 12h.007v.008H3.75V12zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm-.375 5.25h.007v.008H3.75v-.008zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z",
"link": "M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244",
"signal": "M9.348 14.651a3.75 3.75 0 010-5.303m5.304 0a3.75 3.75 0 010 5.303m-7.425 2.122a6.75 6.75 0 010-9.546m9.546 0a6.75 6.75 0 010 9.546M5.106 18.894c-3.808-3.808-3.808-9.98 0-13.789m13.788 0c3.808 3.808 3.808 9.981 0 13.79M12 12h.008v.007H12V12zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z",
"info": "M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z",
"shield": "M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z",
"chevron-down": "M19.5 8.25l-7.5 7.5-7.5-7.5",
"arrow-right": "M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3",
"terminal": "M6.75 7.5l3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0021 18V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v12a2.25 2.25 0 002.25 2.25z",
"chart": "M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z",
"database": "M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125",
"archive": "M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z",
"calendar": "M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5",
"folder": "M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z",
"sync": "M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5",
"bell": "M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0",
"download": "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3",
"upload": "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5",
"photo": "M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z",
"eject": "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5",
"restore": "M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3",
"menu": "M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5",
"search": "M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z",
"moon": "M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z",
"sun": "M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z",
"usb": "M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25zm.75-12h9v9h-9v-9z",
"heart": "M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z",
"disk": "M5.25 14.25h13.5m-13.5 0a3 3 0 01-3-3m3 3a3 3 0 100 6h13.5a3 3 0 100-6m-16.5-3a3 3 0 013-3h13.5a3 3 0 013 3m-19.5 0a4.5 4.5 0 01.9-2.7L5.737 5.1a3.375 3.375 0 012.7-1.35h7.126c1.062 0 2.062.5 2.7 1.35l2.587 3.45a4.5 4.5 0 01.9 2.7m0 0a3 3 0 01-3 3m0 3h.008v.008h-.008v-.008zm0-6h.008v.008h-.008v-.008zm-3 6h.008v.008h-.008v-.008zm0-6h.008v.008h-.008v-.008z",
"wrench": "M21.75 6.75a4.5 4.5 0 01-4.884 4.484c-1.076-.091-2.264.071-2.95.904l-7.152 8.684a2.548 2.548 0 11-3.586-3.586l8.684-7.152c.833-.686.995-1.874.904-2.95a4.5 4.5 0 016.336-4.486l-3.276 3.276a3.004 3.004 0 002.25 2.25l3.276-3.276c.256.565.398 1.192.398 1.852zM4.867 19.125h.008v.008h-.008v-.008z"
};

// ---------- helpers ----------
const app = document.getElementById("app");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// shq quotes a value for a POSIX shell (copy-paste commands).
const shq = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
const icon = (name, cls = "") => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name] || ICONS.box}"/></svg>`;
const qs = (sel, root = document) => root.querySelector(sel);
const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];

function fmtBytes(n) {
  if (!n) return "0 B";
  const u = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (n >= 100 || i === 0 ? n.toFixed(0) : n.toFixed(1)).replace(".", ",") + " " + u[i];
}
function fmtTime(ts, withYear) {
  if (!ts) return "—";
  const d = new Date(ts * 1000);
  const p = (x) => String(x).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${withYear ? d.getFullYear() + " " : ""}${p(d.getHours())}:${p(d.getMinutes())}`;
}
// hmOf: "08:30"; dayShortOf: "Sa., 05.12." – both take unix seconds or a Date.
const asDate = (t) => (t instanceof Date ? t : new Date(t * 1000));
const hmOf = (t) => { const d = asDate(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const dayShortOf = (t) => asDate(t).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
function fmtAgo(ts) {
  if (!ts) return "nie";
  const s = Math.round(Date.now() / 1000 - ts);
  if (s < 60) return "gerade eben";
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  const d = Math.round(s / 86400);
  return d === 1 ? "gestern" : `vor ${d} Tagen`;
}
function fmtDur(a, b) {
  if (!a || !b) return "";
  const s = b - a;
  if (s < 60) return s + " s";
  if (s < 3600) return Math.round(s / 60) + " Min.";
  return (s / 3600).toFixed(1).replace(".", ",") + " Std.";
}
const fmtSecs = (n) => fmtDur(1, 1 + n) || "0 s";
function pct(used, total) { return total ? Math.round((used * 100) / total) : 0; }
function usageBar(used, total) {
  if (!total) return `<div class="usage"><span class="track"></span><span class="pct">—</span></div>`;
  const p = pct(used, total);
  const cls = p >= 90 ? "bad" : p >= 75 ? "warn" : "";
  return `<div class="usage" title="${fmtBytes(used)} von ${fmtBytes(total)}"><span class="track"><span class="fill ${cls}" style="width:${p}%"></span></span><span class="pct">${p} %</span></div>`;
}
const pill = (text, tone = "", dot = false, pulse = false) => `<span class="pill ${tone} ${pulse ? "pulse" : ""}">${dot ? '<span class="d"></span>' : ""}${esc(text)}</span>`;
function taskPill(t) {
  if (!t.endtime) return pill("Läuft", "blue", true, true);
  if (t.status === "OK") return pill("OK", "green");
  if (t.harmless) return pill("Ohne Befund", "green");
  if ((t.status || "").startsWith("WARNINGS")) return pill("Warnung", "amber");
  return pill("Fehler", "rose");
}
const TASK_LABELS = {
  vzdump: "Sicherung", backup: "Sicherung", syncjob: "Kopierjob", verify: "Prüfung", verificationjob: "Prüfjob",
  verify_snapshot: "Prüfung", verify_group: "Prüfung", garbage_collection: "Speicher freigeben", prune: "Aufräumen",
  prunejob: "Aufräumjob", qmrestore: "Wiederherstellung VM", vzrestore: "Wiederherstellung CT", reader: "Lesezugriff",
  "mount-device": "Platte einhängen", "unmount-device": "Platte aushängen", "create-datastore": "Datastore anlegen",
  "delete-datastore": "Datastore löschen", dircreate: "Platte vorbereiten", wipedisk: "Platte löschen",
  aptupdate: "Paketlisten laden", srvreload: "Dienste neu laden",
};
const taskLabel = (t) => TASK_LABELS[t] || t;

// ---------- weekdays (1 = Monday … 7 = Sunday) ----------
const DAY_SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const DAY_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
// dayOptions: select options [[1, "Montag"], …, [7, "Sonntag"]].
const dayOptions = () => DAY_LONG.map((n, i) => [i + 1, n]);
// dayPick renders the weekday checkboxes (.daypick) with the given days ticked; pickedDays reads them back.
const dayPick = (selected, attrs = "") => `<div class="daypick"${attrs ? " " + attrs : ""}>${DAY_SHORT.map((l, i) => `<label><input type="checkbox" value="${i + 1}" ${(selected || []).includes(i + 1) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`;
const pickedDays = (root) => qsa(".daypick input:checked", root).map((c) => Number(c.value));

// guestKind: "CT", "VM" or "Host" for the type of a backup ("ct", "vm", "host") or a PVE guest ("lxc", "qemu").
const guestKind = (t) => (t === "ct" || t === "lxc" ? "CT" : t === "vm" || t === "qemu" ? "VM" : "Host");

// ---------- retention ----------
const KEEP_RULES = [["last", "letzte", "letzte"], ["daily", "tägl.", "tägliche"], ["weekly", "wöch.", "wöchentliche"], ["monthly", "monatl.", "monatliche"], ["yearly", "jährl.", "jährliche"]];
// keepParts lists the rules that keep something, e.g. ["7 tägl.", "4 wöch."]. pbs: the keys of a
// PBS job ("keep-daily") with short words; otherwise the keys of a rotation set ("keep_daily").
const keepParts = (x, pbs) => KEEP_RULES.map(([k, short, long]) => [x[(pbs ? "keep-" : "keep_") + k], pbs ? short : long])
  .filter(([n]) => n > 0).map(([n, l]) => `${n} ${l}`);
// keepText: the retention of a PBS prune job ("7 tägl. · 4 wöch.").
const keepText = (j) => (j ? keepParts(j, true).join(" · ") : "");
// diskKeepText: what the retention leaves on each disk ("7 tägliche, 4 wöchentliche").
const diskKeepText = (x) => keepParts(x, false).join(", ") || "alle Stände";
// onlyNewest: a set (or its form values) copies only the newest backup and keeps just that one.
const onlyNewest = (x) => Number(x.transfer_last) === 1 && Number(x.keep_last) === 1 && !Number(x.keep_daily) && !Number(x.keep_weekly) && !Number(x.keep_monthly);

// ---------- API ----------
async function api(method, path, body, headers = {}) {
  const opt = { method, headers: { "X-PK95": "1", ...(personActive() ? { "X-PK95-Active": "1" } : {}), ...headers }, credentials: "same-origin" };
  if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(path, opt); } catch (e) { throw Object.assign(new Error("Appliance nicht erreichbar."), { network: true }); }
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty */ }
  if (res.status === 401 && !path.startsWith("/api/login") && !path.startsWith("/api/setup")) {
    if (state.user) sessionEnded(); throw new Error(data.error || "Bitte anmelden.");
  }
  if (res.status === 403 && data.totp_required && !state.totpRequired) { state.totpRequired = true; go("/einstellungen/konto"); }
  if (!res.ok) throw apiError(res, data);
  return data;
}
// apiError is the error for a failed answer. In the public demo a locked request answers 403:
// that is said once, here, as a toast, so showErrors and toastErr leave it out (toasted).
function apiError(res, data, text) {
  const err = Object.assign(new Error(data.error || text || `Fehler ${res.status}`), { fields: data.fields || null, status: res.status, data });
  if (state.demo && res.status === 403) { demoToast(); err.toasted = true; }
  return err;
}
function demoToast() {
  qsa(".toast", toastBox).forEach((e) => e.remove()); // one is enough, however often somebody clicks
  const el = toast("In der Demo nicht möglich.", "error");
  setTimeout(() => el.remove(), 5000);
}
const GET = (p) => api("GET", p);

// ---------- end of a sign-in ----------
// A sign-in ends after a time without use (and at the latest after a maximum duration).
// The page polls in the background; only requests shortly after a click, key or scroll of
// the person carry X-PK95-Active and count as use.
let lastInput = Date.now();
for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
function personActive() { return Date.now() - lastInput < 60000; }
let sessionDlg = null;
function sessionEnded() {
  state.user = null; state.expired = true;
  qsa("dialog[open]").forEach((d) => d.close());
  render();
}
async function checkSession() {
  if (!state.user) return;
  let s;
  try { s = await GET("/api/session"); } catch (e) { return; } // appliance away: the next round asks again
  if (!state.user) return;
  if (!s.user) return sessionEnded();
  const ss = s.session;
  if (ss && ss.left <= 120 && !(ss.max && state.maxWarned)) sessionWarning(ss);
  else if (sessionDlg && ss && ss.left > 120) sessionDlg.close();
}
setInterval(checkSession, 30000);
function sessionWarning(ss) {
  const end = Date.now() + ss.left * 1000;
  if (sessionDlg) { sessionDlg.dataset.end = end; return; }
  if (ss.max) state.maxWarned = true;
  const d = sessionDlg = openDialog(`${dlgHead({ ic: "clock", title: ss.max ? "Anmeldung endet bald" : "Abmeldung wegen Inaktivität",
      text: (ss.max ? "Eine Anmeldung gilt nur begrenzt lange." : `Nach ${ss.idle_minutes === 60 ? "einer Stunde" : ss.idle_minutes > 60 ? ss.idle_minutes / 60 + " Stunden" : ss.idle_minutes + " Minuten"} ohne Benutzung endet die Anmeldung.`)
        + ` Abmeldung in <b class="mono" data-left></b>.` })}
    <div class="dlg-foot" style="margin-top:20px"><button class="btn gray" type="button" data-out>Jetzt abmelden</button>${ss.max
      ? `<button class="btn" type="button" data-close>Verstanden</button>` : `<button class="btn" type="button" data-stay>Angemeldet bleiben</button>`}</div>`);
  d.dataset.end = end;
  const out = qs("[data-left]", d);
  const tick = () => {
    const left = Math.max(0, Math.round((Number(d.dataset.end) - Date.now()) / 1000));
    out.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (left === 0) { clearInterval(timer); checkSession(); }
  };
  const timer = setInterval(tick, 1000);
  tick();
  d.addEventListener("close", () => { clearInterval(timer); sessionDlg = null; });
  const stay = qs("[data-stay]", d);
  if (stay) stay.onclick = async () => { lastInput = Date.now(); stay.disabled = true; await GET("/api/session").catch(() => {}); d.close(); };
  qs("[data-out]", d).onclick = async () => { d.close(); await POST("/api/logout").catch(() => {}); state.user = null; render(); };
}
const POST = (p, b, h) => api("POST", p, b ?? {}, h);
const PUT = (p, b) => api("PUT", p, b ?? {});
const DEL = (p, h) => api("DELETE", p, undefined, h);
// confirmHeader is the header a delete route wants after askPassword.
const confirmHeader = (token) => ({ "X-PK95-Confirm": token });
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// upload posts a form with files (multipart) and returns the JSON answer like api().
async function upload(path, fd) {
  let res;
  try { res = await fetch(path, { method: "POST", headers: { "X-PK95": "1" }, credentials: "same-origin", body: fd }); }
  catch (e) { throw new Error("Appliance nicht erreichbar."); }
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty */ }
  if (!res.ok) throw apiError(res, data);
  return data;
}

// waitForRestart shows a blocking note while the appliance restarts and reloads the page once
// it answers again (with the expected version, if given).
// waitForRestart reloads the page once the appliance answers again (with wantVersion, or after
// it was down; mustGoDown gives a slow shutdown up to a minute to begin).
async function waitForRestart(title, wantVersion, mustGoDown) {
  const d = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("refresh")}</span><div class="grow"><div class="dlg-title">${esc(title)}</div>
    <p class="dlg-text">Die Seite lädt neu, sobald die Appliance wieder antwortet. Das dauert meist unter einer Minute.</p></div><span class="spinner"></span></div>`);
  d.dataset.busy = "1";
  const t0 = Date.now();
  let down = false;
  while (Date.now() - t0 < 240000) {
    await sleep(2000);
    try {
      const r = await fetch("/api/session", { credentials: "same-origin", cache: "no-store" });
      const s = await r.json();
      if (wantVersion ? s.version === wantVersion : down || Date.now() - t0 > (mustGoDown ? 60000 : 10000)) break;
    } catch (e) { down = true; }
  }
  location.reload();
}

// ---------- toasts ----------
const toastBox = document.getElementById("toasts");
function toast(text, kind = "ok") {
  // A dialog covers the page and makes it inert: the toasts go with the open dialog then.
  const dlg = qsa("dialog[open]").pop();
  if (dlg) {
    if (toastBox.parentNode !== dlg) dlg.appendChild(toastBox);
    dlg.addEventListener("close", () => document.body.appendChild(toastBox), { once: true });
    toastBox.popover = "manual";
    toastBox.showPopover?.(); // above the dialog, not cut off by its edge
  }
  const box = toastBox;
  const el = document.createElement("div");
  el.className = "toast " + (kind === "error" ? "error" : "");
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  el.innerHTML = `<span class="tic">${icon(kind === "error" ? "warn" : "check")}</span><span class="tt">${esc(text)}</span><button type="button" aria-label="Schließen">${icon("x")}</button>`;
  el.querySelector("button").onclick = () => el.remove();
  box.appendChild(el);
  if (kind !== "error") setTimeout(() => el.remove(), 4000);
  return el;
}
const toastErr = (e) => { if (!e?.toasted) toast(e.message || String(e), "error"); };

// ---------- dialogs ----------
// dlgHead renders the head of a dialog: icon, title and an optional text (both HTML).
const dlgHead = ({ ic, title, text = "", tone = "" }) => `<div class="dlg-head"><span class="dlg-ic${tone ? " " + tone : ""}">${icon(ic)}</span><div class="grow"><div class="dlg-title">${title}</div>${text ? `<p class="dlg-text">${text}</p>` : ""}</div></div>`;

// openDialog shows a modal dialog; buttons with data-close close it.
// openDialog shows a modal dialog. It closes only through its own buttons (Abbrechen,
// Schließen …) or the X in the corner – not by a click beside it, Escape or Enter in a field,
// so nothing typed gets lost by accident. While it is busy (saving) the X is hidden.
function openDialog(html, cls = "") {
  const d = document.createElement("dialog");
  d.className = cls;
  d.tabIndex = -1;
  d.innerHTML = html;
  qsa("[data-close]", d).forEach((b) => b.addEventListener("click", () => d.close()));
  const x = document.createElement("button");
  x.type = "button";
  x.className = "dlg-x";
  x.title = "Schließen";
  x.setAttribute("aria-label", "Schließen");
  x.innerHTML = icon("x");
  x.onclick = () => { if (!d.dataset.busy) d.close(); };
  d.appendChild(x); // last: the first field, not the X, gets the focus
  document.body.appendChild(d);
  d.addEventListener("close", () => setTimeout(() => d.remove(), 0));
  d.addEventListener("cancel", (e) => e.preventDefault());
  d.addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.preventDefault();
    if (e.key === "Enter" && e.target.matches("input, select")) e.preventDefault(); // no submit from a field
  });
  d.showModal();
  // a button the browser picked for the focus would answer to Enter: the dialog takes it instead
  if (document.activeElement?.matches?.("button")) d.focus();
  return d;
}

// ---------- tooltips ----------
// Own tooltips instead of the browser's title tooltips, which show only after about a second.
// A title attribute becomes data-tip on first hover (and the accessible name, where there is
// none). The tip lives in the top layer (popover), so it shows above open dialogs too.
const tip = (() => {
  const el = document.createElement("div");
  el.className = "tip";
  el.setAttribute("role", "tooltip");
  const popover = typeof el.showPopover === "function";
  if (popover) el.popover = "manual";
  document.body.appendChild(el);
  let target = null, timer = 0, watch = 0;
  const take = (t) => {
    const text = t.getAttribute("title");
    t.removeAttribute("title");
    if (!text) return;
    t.dataset.tip = text;
    if (!t.hasAttribute("aria-label") && !t.textContent.trim()) t.setAttribute("aria-label", text);
  };
  const hide = () => {
    clearTimeout(timer); clearInterval(watch);
    target = null;
    if (!el.classList.contains("on")) return;
    el.classList.remove("on");
    if (popover) { try { el.hidePopover(); } catch (e) { /* closed already */ } }
  };
  const place = () => {
    const r = target.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight, gap = 6, pad = 8;
    let top = r.top - h - gap;
    if (top < pad) top = r.bottom + gap;
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(pad, Math.min(left, window.innerWidth - w - pad));
    el.style.top = `${Math.round(top)}px`;
    el.style.left = `${Math.round(left)}px`;
  };
  const show = (t) => {
    if (!t.isConnected || !t.dataset.tip) return;
    target = t;
    el.textContent = t.dataset.tip;
    if (popover) { try { el.showPopover(); } catch (e) { /* open already */ } }
    el.classList.add("on");
    place();
    // the page re-renders while polling: drop a tip whose element is gone
    clearInterval(watch);
    watch = setInterval(() => { if (!target || !target.isConnected) hide(); }, 300);
  };
  const find = (n) => (n && n.closest ? n.closest("[title], [data-tip]") : null);
  document.addEventListener("mouseover", (e) => {
    const t = find(e.target);
    if (t === target) return;
    hide();
    if (!t) return;
    if (t.hasAttribute("title")) take(t);
    timer = setTimeout(() => show(t), 80);
  });
  document.addEventListener("mouseout", (e) => {
    if (target && !(e.relatedTarget && target.contains(e.relatedTarget))) hide();
    else if (!target) clearTimeout(timer);
  });
  document.addEventListener("focusin", (e) => {
    const t = find(e.target);
    if (!t || !t.matches(":focus-visible")) return;
    if (t.hasAttribute("title")) take(t);
    hide(); show(t);
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  window.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
  return { hide };
})();

// askPassword asks for the own password once more before deleting backups and returns a token
// for one delete request (null when cancelled). A wrong password keeps the dialog open.
function askPassword({ title, text = "", button = "Löschen" }) {
  return new Promise((resolve) => {
    const d = openDialog(`<form method="dialog" novalidate>
      ${dlgHead({ ic: "trash", tone: "red", title: esc(title), text })}
      <div class="dlg-body"><div class="field"><label class="fl" for="ask-pw">Zur Bestätigung dein Passwort</label>
        <input type="password" id="ask-pw" data-pw autocomplete="current-password" required><span class="err" data-err hidden></span></div></div>
      <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-cancel>Abbrechen</button><button class="btn red" type="submit" data-ok>${esc(button)}</button></div></form>`);
    let token = null;
    d.addEventListener("close", () => resolve(token));
    qs("[data-cancel]", d).onclick = () => d.close();
    const pw = qs("[data-pw]", d), err = qs("[data-err]", d), ok = qs("[data-ok]", d);
    pw.focus();
    qs("form", d).onsubmit = async (e) => {
      e.preventDefault();
      if (!pw.value) { pw.focus(); return; }
      ok.disabled = true;
      try {
        token = (await POST("/api/account/confirm", { password: pw.value })).token;
        d.close();
      } catch (e2) {
        ok.disabled = false;
        err.hidden = false;
        err.textContent = e2.message;
        pw.select();
      }
    };
  });
}

function confirmDialog({ title, text = "", button = "Löschen", tone = "red", ic }) {
  return new Promise((resolve) => {
    const d = openDialog(`
      ${dlgHead({ ic: ic || (tone === "red" ? "trash" : "refresh"), tone: tone === "red" ? "red" : "", title: esc(title), text })}
      <div class="dlg-foot" style="margin-top:20px"><button class="btn gray" data-r="0" type="button">Abbrechen</button><button class="btn ${tone === "red" ? "red" : ""}" data-r="1" type="button">${esc(button)}</button></div>`);
    let result = false;
    qsa("[data-r]", d).forEach((b) => b.onclick = () => { result = b.dataset.r === "1"; d.close(); });
    d.addEventListener("close", () => resolve(result));
  });
}

// field(spec) renders one form field. spec: {name, label, type, value, hint, options, required, placeholder, wide, mono}
// Ids are unique per field drawn (a dialog can open over a form with the same names): look
// fields up by name, not by id.
let fieldSeq = 0;
function field(f) {
  const id = `f-${f.name}-${++fieldSeq}`;
  const req = f.required ? '<span class="req" aria-hidden="true">*</span>' : "";
  const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : "";
  const cls = f.mono ? ' class="mono"' : "";
  let input = "";
  switch (f.type) {
    case "select":
      input = `<select id="${id}" name="${f.name}">${(f.options || []).map((o) => {
        const [v, l, dis] = Array.isArray(o) ? o : [o, o];
        return `<option value="${esc(v)}" ${String(v) === String(f.value ?? "") ? "selected" : ""} ${dis ? "disabled" : ""}>${esc(l)}</option>`;
      }).join("")}</select>`;
      break;
    case "checkbox":
      return `<div class="field ${f.wide ? "wide" : ""}" data-field="${f.name}"><label class="check"><input type="checkbox" id="${id}" name="${f.name}" ${f.value ? "checked" : ""}><span class="ct"><span>${esc(f.label)}</span>${f.hint ? `<small>${esc(f.hint)}</small>` : ""}</span></label><span class="err" hidden></span></div>`;
    case "radio":
      return `<div class="field wide" data-field="${f.name}">${f.label ? `<span class="fl">${esc(f.label)}${req}</span>` : ""}<div class="radio-cards">${(f.options || []).map(([v, l, h]) =>
        `<label class="radio-card"><input type="radio" name="${f.name}" value="${esc(v)}" ${String(v) === String(f.value) ? "checked" : ""}><span><b>${esc(l)}</b>${h ? `<small>${esc(h)}</small>` : ""}</span></label>`).join("")}</div><span class="err" hidden></span>${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ""}</div>`;
    case "textarea":
      input = `<textarea id="${id}" name="${f.name}"${ph}${cls} rows="${f.rows || 3}">${esc(f.value)}</textarea>`;
      break;
    case "html":
      return `<div class="field ${f.wide ? "wide" : ""}" data-field="${f.name || ""}">${f.html}</div>`;
    default:
      input = `<input type="${f.type || "text"}" id="${id}" name="${f.name}" value="${esc(f.value)}"${ph}${cls} ${f.autocomplete ? `autocomplete="${f.autocomplete}"` : 'autocomplete="off"'} ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.step ? `step="${f.step}"` : ""} spellcheck="false">`;
  }
  if (f.button) input = `<div class="inline">${input}<button type="button" class="btn gray" data-fbtn="${f.name}">${esc(f.button)}</button></div>`;
  return `<div class="field ${f.wide ? "wide" : ""}" data-field="${f.name}"><label class="fl" for="${id}">${esc(f.label)}${req}</label>${input}${f.hint ? `<span class="hint">${f.hintHTML ? f.hint : esc(f.hint)}</span>` : ""}<span class="err" hidden></span></div>`;
}

function formValues(root) {
  const v = {};
  qsa("input, select, textarea", root).forEach((el) => {
    if (!el.name) return;
    if (el.type === "checkbox") v[el.name] = el.checked;
    else if (el.type === "radio") { if (el.checked) v[el.name] = el.value; }
    else if (el.type === "number") v[el.name] = el.value === "" ? 0 : Number(el.value);
    else v[el.name] = el.value;
  });
  return v;
}

function showErrors(root, err) {
  qsa(".err", root).forEach((e) => { e.hidden = true; e.textContent = ""; });
  qsa("[aria-invalid]", root).forEach((e) => e.removeAttribute("aria-invalid"));
  const box = qs(".form-error", root);
  if (box) { box.hidden = true; box.textContent = ""; }
  if (!err || err.toasted) return;
  let shown = false;
  if (err.fields) {
    for (const [k, msg] of Object.entries(err.fields)) {
      const f = qs(`[data-field="${k}"]`, root);
      if (!f) continue;
      const e = qs(".err", f);
      e.textContent = msg; e.hidden = false; shown = true;
      const inp = qs("input, select, textarea", f);
      if (inp) inp.setAttribute("aria-invalid", "true");
    }
  }
  if (!shown || !err.fields) { if (box) { box.textContent = err.message; box.hidden = false; } else toastErr(err); }
  else if (box && Object.keys(err.fields).some((k) => !qs(`[data-field="${k}"]`, root))) { box.textContent = Object.values(err.fields).join(" "); box.hidden = false; }
}

// formDialog opens a dialog with fields; submit(values, dialog) may throw (field errors are shown).
function formDialog({ title, text, ic = "pencil", tone = "", fields, submit, button = "Speichern", cls = "wide", extra = "", onMount, extraButtons = "", grid = "" }) {
  const d = openDialog(`
    <form method="dialog" novalidate>
      ${dlgHead({ ic, tone, title: esc(title), text })}
      <div class="dlg-body"><div class="form-error" hidden></div><div class="form-grid ${grid}">${fields.map(field).join("")}</div>${extra}</div>
      <div class="dlg-foot">${extraButtons}<span class="spacer"></span><button class="btn gray" type="button" data-cancel>Abbrechen</button><button class="btn ${tone === "red" ? "red" : ""}" type="submit">${esc(button)}</button></div>
    </form>`, cls);
  const form = qs("form", d);
  qs("[data-cancel]", d).onclick = () => d.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', d);
    btn.disabled = true; d.dataset.busy = "1";
    const old = btn.innerHTML;
    btn.innerHTML = `<span class="spinner"></span> ${esc(button)}`;
    try {
      showErrors(d, null);
      const r = await submit(formValues(form), d);
      if (r !== false) d.close();
    } catch (err) { showErrors(d, err); }
    finally { btn.disabled = false; btn.innerHTML = old; delete d.dataset.busy; }
  };
  const first = qs("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea", d);
  if (first) first.focus();
  if (onMount) onMount(d);
  return d;
}

// Task log viewer: polls until the task has stopped.
function showTask(source, upid, title) {
  kickRunning();
  const d = openDialog(`
    <div class="dlg-head"><span class="dlg-ic">${icon("terminal")}</span><div class="grow"><div class="dlg-title">${esc(title || "Aufgabe")}</div><p class="dlg-text mono small">${esc(upid)}</p></div><span data-st></span></div>
    <div class="dlg-body"><pre class="log" data-log>Lade …</pre></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-close>Schließen</button></div>`, "xwide");
  let open = true, fails = 0;
  d.addEventListener("close", () => { open = false; });
  const poll = async () => {
    if (!open) return;
    try {
      const r = await GET(`/api/tasks/log?source=${enc(source)}&upid=${enc(upid)}`);
      const pre = qs("[data-log]", d);
      const atBottom = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 20;
      pre.innerHTML = (r.lines || []).map((l) => {
        const t = esc(l.t);
        return /error|fail|TASK ERROR/i.test(l.t) ? `<span class="bad">${t}</span>` : /TASK OK/.test(l.t) ? `<span class="ok">${t}</span>` : t;
      }).join("\n") || "(noch keine Ausgabe)";
      if (atBottom) pre.scrollTop = pre.scrollHeight;
      const st = r.status || {};
      qs("[data-st]", d).innerHTML = st.status === "stopped" ? taskPill({ endtime: 1, status: st.exitstatus }) : pill("Läuft", "blue", true, true);
      fails = 0;
      if (st.status !== "stopped") setTimeout(poll, 1500);
    } catch (e) {
      // a single failed read (network, restart) does not end the view: try again a few times
      if (++fails < 6) { setTimeout(poll, 1500 * fails); return; }
      qs("[data-log]", d).textContent = e.message;
    }
  };
  poll();
}

// fillStores fills a datastore <select> with the stores of a server and selects value.
// fixedOnly leaves out removable datastores; emptyText is shown when there is none; loading
// shows "Lade …" first. Returns false when loading failed (shown as a toast).
async function fillStores(sel, serverId, { value, fixedOnly = false, emptyText = "", loading = true } = {}) {
  if (loading) sel.innerHTML = `<option value="">Lade …</option>`;
  try {
    const list = (await storesOf(serverId)).filter((s) => !fixedOnly || !s.removable);
    sel.innerHTML = list.map((s) => `<option ${s.name === value ? "selected" : ""}>${esc(s.name)}</option>`).join("") || (emptyText ? `<option value="">${esc(emptyText)}</option>` : "");
    return true;
  } catch (e) { sel.innerHTML = ""; toastErr(e); return false; }
}

async function run(btn, fn, okText) {
  if (btn) {
    // keep the width: the spinner must not make the button (and the row around it) jump
    btn.style.minWidth = btn.offsetWidth + "px";
    btn.disabled = true; btn.dataset.html = btn.innerHTML; btn.innerHTML = `<span class="spinner"></span>` + (btn.classList.contains("ib") ? "" : " " + btn.textContent.trim());
  }
  try { const r = await fn(); if (okText) toast(okText); kickRunning(); return r; }
  catch (e) { toastErr(e); }
  finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = btn.dataset.html; btn.style.minWidth = ""; } }
}

// ---------- animations ----------
// Pages and the bar of running tasks redraw parts of the page every few seconds. A redrawn
// spinner, pulsing dot or moving bar would start over each time – it jumps and flickers. So all
// endless animations run on the clock of the document: a redrawn one carries on exactly where
// the one before it was. (getAnimations brings the styles up to date, so this happens before
// the new element is painted.)
const SYNC_ANIM = new Set(["spin", "pulse", "indet"]);
let animSyncQueued = false;
function syncAnimations() {
  animSyncQueued = false;
  for (const a of document.getAnimations()) {
    if (SYNC_ANIM.has(a.animationName) && a.startTime !== 0) a.startTime = 0;
  }
}
if (document.getAnimations) {
  new MutationObserver(() => {
    if (!animSyncQueued) { animSyncQueued = true; requestAnimationFrame(syncAnimations); }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
}

// ---------- state, router ----------
const state = { user: null, role: "admin", totpRequired: false, setup: false, version: "", ov: null, servers: [], clusters: [] };
const ROLE_NAMES = { admin: "Administrator", operator: "Bediener", files: "Dateien wiederherstellen", viewer: "Nur lesen" };
const ROLE_RANK = { viewer: 1, files: 2, operator: 3, admin: 4 };
const can = (role) => (ROLE_RANK[state.role] || 1) >= ROLE_RANK[role];
// The role for customers sees only what it needs.
const FILES_NAV = ["/", "/wiederherstellen", "/einstellungen"];
let pageTimer = null;
let pageToken = 0;

const NAV = [
  { path: "/", label: "Übersicht", icon: "home" },
  { head: "Sichern und Wiederherstellen" },
  { path: "/jobs", label: "Sicherungsjobs", icon: "calendar" },
  { path: "/restoretests", label: "Restore-Tests", icon: "shield" },
  { path: "/wiederherstellen", label: "Wiederherstellen", icon: "restore" },
  { path: "/notfall", label: "Notfall-Wiederherstellung", icon: "power" },
  { path: "/sicherungen", label: "VMs & Container", icon: "archive" },
  { path: "/zeitplan", label: "Zeitplan", icon: "chart" },
  { path: "/hosts", label: "Proxmox-VE-Hosts", icon: "server" },
  { path: "/linux-server", label: "Linux-Server", icon: "terminal" },
  { head: "Speicher" },
  { path: "/datastores", label: "Datastores", icon: "database" },
  { path: "/wechselplatten", label: "Wechselplatten", icon: "disk" },
  { path: "/freigaben", label: "NFS & SMB", icon: "folder" },
  { path: "/kopierjobs", label: "Kopierjobs", icon: "sync" },
  { head: "Schutz", admin: true },
  { path: "/verschluesselung", label: "Verschlüsselung", icon: "key", admin: true },
  { path: "/loeschschutz", label: "Löschschutz", icon: "lock", admin: true },
  { head: "Verbindungen" },
  { path: "/proxmox-ve", label: "Proxmox VE", icon: "cpu" },
  { path: "/backup-server", label: "Backup-Server", icon: "box" },
  { path: "/netzwerk", label: "Netzwerk & Ports", icon: "globe", admin: true },
  { head: "Überwachung" },
  { path: "/festplatten", label: "Festplatten", icon: "heart" },
  { path: "/aufgaben", label: "Aufgaben", icon: "list" },
  { head: "Verwaltung" },
  { path: "/benachrichtigungen", label: "Benachrichtigungen", icon: "bell", admin: true },
  { path: "/ereignisse", label: "Ereignisse", icon: "clock" },
  { path: "/notfallhandbuch", label: "Notfallhandbuch", icon: "info", admin: true },
  { path: "/einstellungen", label: "Einstellungen", icon: "cog" },
];

function go(path) {
  // Compare with the query too: /wiederherstellen?src=… → /wiederherstellen is a different page.
  if (location.pathname + location.search !== path) history.pushState({}, "", path);
  document.body.classList.remove("menu-open");
  render();
  window.scrollTo(0, 0);
}
window.addEventListener("popstate", render);
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-go]");
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
    e.preventDefault();
    const dlg = a.closest("dialog"); // a link inside a dialog leaves it
    if (dlg) dlg.close();
    go(a.getAttribute("href"));
  }
});

function setTheme() {
  const root = document.documentElement;
  const dark = root.getAttribute("data-theme") ? root.getAttribute("data-theme") === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  root.setAttribute("data-theme", next);
  try { localStorage.setItem("pk95pb-theme", next); } catch (e) { /* ignore */ }
  qsa("[data-theme-icon]").forEach((el) => el.innerHTML = themeIcon());
}
function themeIcon() {
  const root = document.documentElement;
  const dark = root.getAttribute("data-theme") ? root.getAttribute("data-theme") === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  return icon(dark ? "sun" : "moon");
}

// The menu groups can be folded; the folded ones are remembered in the browser. The group
// of the page shown is always open.
function navClosed() {
  try { return JSON.parse(localStorage.getItem("pk95pb-nav-zu") || "[]"); } catch (e) { return []; }
}
function navGroups(cur) {
  const items = NAV.filter((n) => state.role === "files" ? (n.path && FILES_NAV.includes(n.path)) : !n.admin || state.role === "admin");
  const link = (n) => `<li><a class="nav-link" href="${n.path}" data-go ${cur === n.path || (n.path !== "/" && cur.startsWith(n.path)) ? 'aria-current="page"' : ""}>${icon(n.icon)}<span>${esc(n.label)}</span></a></li>`;
  const closed = navClosed();
  let html = "", group = null;
  const flush = () => {
    if (!group || !group.links.length) return;
    const shut = closed.includes(group.head) && !group.links.some((n) => cur === n.path || (n.path !== "/" && cur.startsWith(n.path)));
    html += `<li class="nav-group${shut ? " closed" : ""}"><button class="nav-head" type="button" data-nav-head="${esc(group.head)}" aria-expanded="${!shut}">${esc(group.head)}${icon("chevron-down")}</button>
      <div class="nav-sub"><ul class="nav-list">${group.links.map(link).join("")}</ul></div></li>`;
  };
  for (const n of items) {
    if (n.head) { flush(); group = { head: n.head, links: [] }; }
    else if (group) group.links.push(n);
    else html += link(n);
  }
  flush();
  return html;
}

// demoBanner stands on every page of the public demo.
const demoBanner = () => (state.demo ? `<div class="demo-banner" role="note" data-demo-banner>${icon("info")}<p><b>Demo</b>: Alle Daten sind Beispieldaten, nichts davon ist echt. Du kannst alles ansehen, Speichern und Ändern ist gesperrt.</p></div>` : "");
// Downloads are plain links: in the demo the browser would show or save the refusal instead.
const DEMO_LOCKED_LINKS = /^\/api\/(restore\/download|selfbackup\/download|enckeys\/)/;
document.addEventListener("click", (e) => {
  const a = state.demo && e.target.closest && e.target.closest("a[href]");
  if (!a || !DEMO_LOCKED_LINKS.test(a.getAttribute("href"))) return;
  e.preventDefault();
  demoToast();
}, true);

function shell() {
  const cur = location.pathname;
  let collapsed = false;
  try { collapsed = localStorage.getItem("pk95pb-menu") === "zu"; } catch (e) { /* ignore */ }
  document.body.classList.toggle("collapsed", collapsed);
  app.innerHTML = `
    <nav class="topbar">
      <div class="left">
        <button class="bar-btn mobile-only" type="button" data-menu aria-label="Seitenleiste öffnen">${icon("menu")}</button>
        <button class="bar-btn desk-only" type="button" data-collapse aria-label="Menü ein- oder ausklappen" title="Menü ein- oder ausklappen">${icon("menu")}</button>
        <a href="/" data-go class="brand" aria-label="PK95 ProxBackup – Übersicht"><img src="/logo.svg" alt=""><span><span class="brand-co">PK95 </span>ProxBackup</span></a>
      </div>
      <div class="right">
        <button class="bar-btn maint-btn" type="button" data-maint title="Wartungsmodus" aria-label="Wartungsmodus" ${state.role === "admin" ? "" : "hidden"}>${icon("wrench")}<span class="maint-text" hidden></span></button>
        <div class="run-wrap"><button class="bar-btn run-btn" type="button" data-run-toggle aria-expanded="false" aria-haspopup="true" title="Laufende Aufgaben">${icon("refresh")}<span class="run-text" hidden></span><span class="run-count" hidden></span></button>
          <div class="run-panel" data-run-panel hidden></div></div>
        <button class="bar-btn" type="button" data-theme-icon title="Zwischen hellem und dunklem Erscheinungsbild wechseln" aria-label="Erscheinungsbild wechseln">${themeIcon()}</button>
        <span class="user-chip" title="${esc(state.user)} · ${esc(ROLE_NAMES[state.role] || "")}"><span class="avatar">${esc((state.user || "?").slice(0, 2))}</span><span class="uname">${esc(state.user)}${state.role !== "admin" ? `<small class="urole">${esc(ROLE_NAMES[state.role] || "")}</small>` : ""}</span></span>
        <button class="bar-btn" type="button" data-logout title="Abmelden" aria-label="Abmelden">${icon("logout")}</button>
      </div>
    </nav>
    <div class="scrim" data-scrim></div>
    <aside class="sidebar" aria-label="Seitenleiste">
      <ul class="nav-list">${navGroups(cur)}</ul>
      <a href="/einstellungen" data-go class="side-foot" style="text-decoration:none">PK95 ProxBackup v${esc(state.version)}</a>
    </aside>
    <main>${demoBanner()}<div class="wrap" id="page"></div></main>`;
  qsa("[data-nav-head]").forEach((b) => b.onclick = () => {
    const g = b.closest(".nav-group"), open = g.classList.contains("closed");
    g.classList.toggle("closed", !open);
    b.setAttribute("aria-expanded", open);
    const closed = navClosed().filter((h) => h !== b.dataset.navHead);
    if (!open) closed.push(b.dataset.navHead);
    try { localStorage.setItem("pk95pb-nav-zu", JSON.stringify(closed)); } catch (e) { /* ignore */ }
  });
  qs("[data-menu]").onclick = () => document.body.classList.toggle("menu-open");
  qs("[data-scrim]").onclick = () => document.body.classList.remove("menu-open");
  qs("[data-collapse]").onclick = () => {
    const c = !document.body.classList.contains("collapsed");
    document.body.classList.toggle("collapsed", c);
    try { localStorage.setItem("pk95pb-menu", c ? "zu" : "auf"); } catch (e) { /* ignore */ }
  };
  qs("[data-theme-icon]").onclick = setTheme;
  qs("[data-maint]").onclick = maintDialog;
  drawMaint();
  bindRunning();
  qs("[data-logout]").onclick = async () => { await POST("/api/logout").catch(() => {}); state.user = null; render(); };
}

// ---------- maintenance mode (top bar) ----------
// "bis 14:30", "bis morgen 08:00", "bis Mo., 01.12. 08:00"
function untilText(ts) {
  const d = new Date(ts * 1000), now = new Date();
  const hm = hmOf(d);
  if (d.toDateString() === now.toDateString()) return hm;
  const tom = new Date(now); tom.setDate(now.getDate() + 1);
  if (d.toDateString() === tom.toDateString()) return "morgen " + hm;
  return dayShortOf(d) + " " + hm;
}

function drawMaint() {
  const b = qs("[data-maint]");
  if (!b) return;
  const m = state.maint, on = !!m?.active;
  b.classList.toggle("on", on);
  b.hidden = !on && state.role !== "admin";
  const t = qs(".maint-text", b);
  t.hidden = !on;
  t.textContent = on ? "Wartung bis " + untilText(m.until) : "";
  b.title = on ? `Wartungsmodus bis ${untilText(m.until)}${m.reason ? " – " + m.reason : ""}` : "Wartungsmodus starten";
}

// maintOptions: ends to choose from (unix seconds).
function maintOptions() {
  const now = new Date(), at = (d, h) => { const x = new Date(d); x.setHours(h, 0, 0, 0); return x; };
  const opts = [[1, "1 Stunde"], [2, "2 Stunden"], [4, "4 Stunden"]].map(([h, l]) => [Math.round(Date.now() / 1000) + h * 3600, l]);
  if (now.getHours() < 17) opts.push([at(now, 18) / 1000, "bis heute 18:00"]);
  const tom = new Date(now); tom.setDate(now.getDate() + 1);
  opts.push([at(tom, 8) / 1000, "bis morgen 08:00"]);
  const mon = new Date(now); mon.setDate(now.getDate() + ((8 - now.getDay()) % 7 || 7));
  opts.push([at(mon, 8) / 1000, `bis Montag, ${mon.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })} 08:00`]);
  opts.push(["custom", "Eigenes Ende …"]);
  return opts;
}

function maintDialog() {
  const m = state.maint;
  if (m?.active) return maintActiveDialog(m);
  if (!can("admin")) return;
  formDialog({
    title: "Wartungsmodus starten", ic: "wrench", button: "Wartung starten",
    extraButtons: `<button class="btn gray" type="button" data-plans>${icon("calendar")} Geplante Wartungen</button>`,
    text: "Für einen Umbau am Host, einen Betriebsurlaub oder Arbeiten an den Backup-Servern: Die Appliance hält still und meldet sich danach mit einer Zusammenfassung. Laufende Sicherungen laufen zu Ende.",
    fields: [
      { name: "until", label: "Dauer", type: "select", value: maintOptions()[1][0], options: maintOptions() },
      { name: "custom", label: "Ende", type: "datetime-local" },
      { name: "reason", label: "Grund", placeholder: "z. B. Umbau pve1, neue Platten", wide: true },
      { name: "pause_jobs", label: "Sicherungen und Jobs aussetzen", type: "checkbox", value: true, wide: true,
        hint: "Schaltet die Sicherungsjobs in Proxmox VE und die Kopier-, Prüf- und Aufräumjobs der Backup-Server ab – nur die, die gerade an sind. USB-Kopien, Restore-Tests und Updates starten nicht. Am Ende wird genau das wieder eingeschaltet." },
      { name: "mute", label: "Keine Benachrichtigungen", type: "checkbox", value: true, wide: true,
        hint: "Mails, Telegram und Push bleiben aus, die Ereignisse werden trotzdem notiert. Am Ende kommt eine Zusammenfassung mit allen Warnungen und Fehlern aus der Zeit." },
    ],
    onMount: (d) => {
      qs("[data-plans]", d).onclick = () => { d.close(); maintPlansDialog(); };
      const sel = qs('[name="until"]', d), custom = qs('[data-field="custom"]', d);
      const show = () => { custom.hidden = sel.value !== "custom"; };
      sel.onchange = show; show();
    },
    submit: async (v) => {
      let until = Number(v.until);
      if (v.until === "custom") {
        until = Math.round(new Date(v.custom).getTime() / 1000);
        if (!v.custom || !until) throw Object.assign(new Error("Ende angeben."), { fields: { custom: "Ende angeben." } });
      }
      state.maint = await POST("/api/maintenance", { until, reason: v.reason, pause_jobs: v.pause_jobs, mute: v.mute });
      drawMaint();
      toast("Wartung läuft bis " + untilText(state.maint.until) + ".");
      if (location.pathname === "/") render();
    },
  });
}

function maintActiveDialog(m) {
  const admin = can("admin");
  const paused = m.paused || [];
  const d = openDialog(`
    ${dlgHead({ ic: "wrench", tone: "yellow", title: `Wartung bis ${esc(untilText(m.until))}`, text: `${m.reason ? esc(m.reason) + " · " : ""}seit ${esc(fmtTime(m.start))} · von ${esc(m.by)}` })}
    <div class="dlg-body">
      <ul class="plain-list small">
        <li>${m.pause_jobs ? `${paused.length} Jobs ausgesetzt; USB-Kopien, Restore-Tests und Updates starten nicht.` : "Jobs laufen normal weiter."}</li>
        <li>${m.mute ? `Benachrichtigungen sind aus${m.muted ? ` – ${m.muted} zurückgehalten` : ""}.` : "Benachrichtigungen gehen normal raus."}</li>
      </ul>
      ${paused.length ? `<details class="mt"><summary class="small">Ausgesetzte Jobs</summary><ul class="plain-list small muted">${paused.map((p) => `<li>${esc(p.name)}</li>`).join("")}</ul></details>` : ""}
      ${(m.problems || []).length ? callout("yellow", "Nicht ausgesetzt", m.problems.map(esc).join("<br>")) : ""}
      ${admin ? `<div class="field mt" data-field="until"><label class="fl" for="f-ext">Ende ändern</label><div class="inline"><select id="f-ext">${maintOptions().filter(([v]) => v !== "custom").map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select><button class="btn gray" type="button" data-extend>Übernehmen</button></div></div>` : ""}
    </div>
    <div class="dlg-foot">${admin ? `<button class="btn gray" type="button" data-plans>${icon("calendar")} Geplante Wartungen</button>` : ""}<span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button>${admin ? `<button class="btn" type="button" data-end>${icon("play")} Wartung beenden</button>` : ""}</div>`, "wide");
  if (!admin) return;
  qs("[data-plans]", d).onclick = () => { d.close(); maintPlansDialog(); };
  qs("[data-extend]", d).onclick = (e) => run(e.currentTarget, async () => {
    state.maint = await POST("/api/maintenance", { until: Number(qs("#f-ext", d).value), reason: "", pause_jobs: m.pause_jobs, mute: m.mute });
    drawMaint(); d.close();
  }, "Ende geändert.");
  qs("[data-end]", d).onclick = (e) => run(e.currentTarget, async () => {
    state.maint = await DEL("/api/maintenance");
    drawMaint(); d.close();
    if (location.pathname === "/") render();
  }, "Wartung beendet – die Jobs sind wieder eingeschaltet.");
}

// fmtWindow: "Sa, 05.12. 08:00–12:00" (end with its day when it is another day)
function fmtWindow(w) {
  const a = new Date(w[0] * 1000), b = new Date(w[1] * 1000);
  return `${dayShortOf(a)} ${hmOf(a)}–${a.toDateString() === b.toDateString() ? hmOf(b) : dayShortOf(b) + " " + hmOf(b)}`;
}

async function maintPlansDialog() {
  const d = openDialog(`${dlgHead({ ic: "calendar", title: "Geplante Wartungen", text: "Zum Beginn schaltet die Appliance den Wartungsmodus selbst ein und zum Ende wieder aus – auf Wunsch mit Ankündigung vorher." })}
    <div class="dlg-body" data-list><p class="muted">Lade …</p></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-close>Schließen</button><span class="spacer"></span><button class="btn" type="button" data-new>${icon("plus")} Wartung planen</button></div>`, "wide");
  const load = async () => {
    const { plans } = await GET("/api/maintenance/plans");
    const box = qs("[data-list]", d);
    box.innerHTML = plans.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Grund</th><th>Wann</th><th>Nächstes Mal</th><th></th></tr></thead><tbody>${plans.map((p) => `<tr>
        <td data-l="Grund"><div class="t-main">${esc(p.reason)}</div><div class="t-sub">${p.pause_jobs ? "Jobs ausgesetzt" : "Jobs laufen weiter"}${p.mute ? " · Meldungen stumm" : ""}${p.announce_hours ? ` · Ankündigung ${p.announce_hours} Std. vorher` : ""}</div></td>
        <td data-l="Wann" class="small">${esc(p.text)}</td>
        <td data-l="Nächstes Mal" class="nowrap">${!p.enabled ? pill("Aus") : p.next.length ? esc(fmtWindow(p.next[0])) : '<span class="muted">vorbei</span>'}</td>
        <td class="act"><div class="row-actions"><button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${p.id}">${icon("pencil")}</button><button class="ib red" type="button" title="Löschen" aria-label="Löschen" data-del="${p.id}">${icon("trash")}</button></div></td></tr>`).join("")}</tbody></table></div>`
      : empty("Keine Wartung geplant", "Zum Beispiel jeden ersten Samstag im Monat 08:00–12:00 für Updates, oder einmalig für einen Umbau.", "", "calendar");
    qsa("[data-edit]", box).forEach((b) => b.onclick = () => maintPlanForm(plans.find((p) => p.id === b.dataset.edit), load));
    qsa("[data-del]", box).forEach((b) => b.onclick = async () => {
      const p = plans.find((x) => x.id === b.dataset.del);
      if (await confirmDialog({ title: `„${p.reason}“ löschen?`, text: "Eine gerade laufende Wartung aus diesem Plan läuft bis zu ihrem Ende weiter.", button: "Löschen" })) run(b, async () => { await DEL(`/api/maintenance/plans/${p.id}`); await load(); }, "Gelöscht.");
    });
  };
  qs("[data-new]", d).onclick = () => maintPlanForm(null, load);
  await load();
}

function maintPlanForm(p, done) {
  const edit = !!p;
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  p = p || { enabled: true, repeat: "monthly", date: tomorrow, time: "08:00", minutes: 240, weekdays: [6], month_week: "1", month_weekday: 6, every_months: 1, pause_jobs: true, mute: true, announce_hours: 24 };
  const dur = [[30, "30 Minuten"], [60, "1 Stunde"], [120, "2 Stunden"], [180, "3 Stunden"], [240, "4 Stunden"], [360, "6 Stunden"], [480, "8 Stunden"], [720, "12 Stunden"], [1440, "1 Tag"], [2880, "2 Tage"], [4320, "3 Tage"]];
  if (!dur.some(([m]) => m === p.minutes)) dur.push([p.minutes, `${p.minutes} Minuten`]);
  formDialog({
    title: edit ? "Geplante Wartung bearbeiten" : "Wartung planen", ic: "calendar",
    fields: [
      { name: "reason", label: "Grund", value: p.reason, required: true, placeholder: "z. B. Updates, Umbau pve1", wide: true },
      { name: "repeat", type: "radio", label: "Wie oft", value: p.repeat, options: [["once", "Einmalig", "An einem bestimmten Tag"], ["weekly", "Wöchentlich", "An bestimmten Wochentagen"], ["monthly", "Monatlich", "Z. B. jeden ersten Samstag"]] },
      { name: "date", label: "Datum", type: "date", value: p.date || tomorrow },
      { type: "html", name: "weekdays", wide: true, html: `<span class="fl">Wochentage</span>${dayPick(p.weekdays)}<span class="err" hidden></span>` },
      { name: "month_week", label: "Welcher", type: "select", value: p.month_week || "1", options: [["1", "Erster"], ["2", "Zweiter"], ["3", "Dritter"], ["4", "Vierter"], ["last", "Letzter"]] },
      { name: "month_weekday", label: "Wochentag", type: "select", value: p.month_weekday || 6, options: dayOptions() },
      { name: "time", label: "Beginn", type: "time", value: p.time },
      { name: "minutes", label: "Dauer", type: "select", value: p.minutes, options: dur },
      { name: "pause_jobs", label: "Sicherungen und Jobs aussetzen", type: "checkbox", value: p.pause_jobs, wide: true },
      { name: "mute", label: "Keine Benachrichtigungen (am Ende eine Zusammenfassung)", type: "checkbox", value: p.mute, wide: true },
      { name: "announce_hours", label: "Ankündigen", type: "select", value: p.announce_hours, options: [[0, "Nicht ankündigen"], [1, "1 Stunde vorher"], [4, "4 Stunden vorher"], [24, "1 Tag vorher"], [48, "2 Tage vorher"], [168, "1 Woche vorher"]],
        hint: "Per Mail, Telegram oder Push wie andere Meldungen." },
      { name: "enabled", label: "Aktiv", type: "checkbox", value: p.enabled, wide: true },
    ],
    onMount: (d) => {
      const show = () => {
        const r = formValues(qs("form", d)).repeat;
        qs('[data-field="date"]', d).hidden = r !== "once";
        qs('[data-field="weekdays"]', d).hidden = r !== "weekly";
        ["month_week", "month_weekday"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = r !== "monthly"; });
      };
      qsa('[name="repeat"]', d).forEach((x) => x.onchange = show);
      show();
    },
    submit: async (v, d) => {
      const body = { id: edit ? p.id : "", reason: v.reason, enabled: v.enabled, repeat: v.repeat, date: v.date, time: v.time, minutes: Number(v.minutes),
        weekdays: pickedDays(d), month_mode: "weekday", month_week: v.month_week,
        month_weekday: Number(v.month_weekday), every_weeks: 1, every_months: 1, pause_jobs: v.pause_jobs, mute: v.mute, announce_hours: Number(v.announce_hours) };
      await POST("/api/maintenance/plans", body);
      toast("Gespeichert."); done();
    },
  });
}

// ---------- running tasks (top bar) ----------
const running = { tasks: [], timer: null, open: false, known: new Map(), first: true };

function fmtElapsed(start) {
  if (!start) return "";
  const s = Math.max(0, Math.round(Date.now() / 1000 - start));
  if (s < 60) return s + " s";
  if (s < 3600) return Math.floor(s / 60) + " Min. " + String(s % 60).padStart(2, "0") + " s";
  return Math.floor(s / 3600) + " Std. " + Math.floor((s % 3600) / 60) + " Min.";
}
const pctText = (p) => (p.percent >= 0 ? Math.floor(p.percent) + " %" : "");

function drawRunning() {
  const btn = qs("[data-run-toggle]");
  if (!btn) return;
  const t = running.tasks;
  btn.classList.toggle("active", t.length > 0);
  const cnt = qs(".run-count", btn), txt = qs(".run-text", btn);
  cnt.hidden = t.length < 2; cnt.textContent = t.length;
  if (t.length) {
    const a = t[0], p = a.progress;
    txt.hidden = false;
    // changed in place: the bar glides to the new value, the button keeps its elements
    if (!qs(".run-title", txt)) txt.innerHTML = `<span class="run-title"></span><span class="run-mini"><span></span></span>`;
    const title = a.label + (p.percent >= 0 ? " · " + pctText(p) : "");
    const tEl = qs(".run-title", txt), bar = qs(".run-mini span", txt);
    if (tEl.textContent !== title) tEl.textContent = title;
    bar.hidden = !(p.percent >= 0);
    if (p.percent >= 0) bar.style.width = p.percent + "%";
    btn.title = t.length === 1 ? "1 Aufgabe läuft" : `${t.length} Aufgaben laufen`;
  } else { txt.hidden = true; btn.title = "Keine laufenden Aufgaben"; }
  // Live progress inside the disk cards of the rotation page.
  qsa("[data-live]").forEach((box) => {
    const a = t.find((x) => x.label === "Wechselplatte " + box.dataset.live || x.label === "Kopie auf Wechselplatte " + box.dataset.live);
    box.hidden = !a;
    if (!a) return;
    const p = a.progress;
    qs("[data-live-text]", box).textContent = a.source === "app" ? (p.step || "") : ["kopiert", p.step, p.detail].filter(Boolean).join(" · ");
    qs("[data-live-pct]", box).textContent = pctText(p);
    const bar = qs(".pbar", box);
    bar.classList.toggle("indet", !(p.percent >= 0));
    qs("span", bar).style.width = p.percent >= 0 ? p.percent + "%" : "";
  });
  const panel = qs("[data-run-panel]");
  if (!running.open) { panel.hidden = true; running.panelHTML = ""; return; }
  panel.hidden = false;
  const html = `<div class="run-panel-head"><span>Laufende Aufgaben</span><a class="btn gray sm" href="/aufgaben" data-go>Alle Aufgaben</a></div>` + (t.length ? t.map((a, i) => {
    const p = a.progress;
    const sub = [a.server + (a.node ? " · " + a.node : ""), p.step, p.detail].filter(Boolean).map(esc).join(" · ");
    return `<button type="button" class="run-item" data-ri="${i}" ${a.upid ? "" : "disabled"}><div class="ri-top"><span class="ri-label">${esc(a.label)}${a.id && a.source !== "app" && !a.label.includes("Wechselplatte") ? ` <span class="muted small mono">${esc(a.id)}</span>` : ""}</span><span class="ri-pct">${pctText(p) || fmtElapsed(a.starttime)}</span></div>
      <div class="ri-sub">${sub}${p.percent >= 0 && a.starttime ? " · läuft seit " + fmtElapsed(a.starttime) : ""}</div>
      <div class="pbar ${p.percent >= 0 ? "" : "indet"}"><span style="${p.percent >= 0 ? `width:${p.percent}%` : ""}"></span></div></button>`;
  }).join("") : `<div class="run-empty">Gerade läuft nichts.</div>`);
  if (html === running.panelHTML) return; // nothing changed: leave it (and the mouse hover) alone
  running.panelHTML = html;
  panel.innerHTML = html;
  qsa("[data-ri]", panel).forEach((b) => b.onclick = () => { const a = running.tasks[+b.dataset.ri]; if (a?.upid) { running.open = false; drawRunning(); showTask(a.source, a.upid, a.label); } });
}

async function pollRunning() {
  clearTimeout(running.timer);
  if (!state.user || !qs("[data-run-toggle]")) return;
  try {
    const r = await GET("/api/running");
    const now = new Map(r.tasks.map((t) => [t.upid || t.label, t]));
    if (!running.first) {
      for (const [k, t] of running.known) if (!now.has(k)) toast(`Fertig: ${t.label}`);
    }
    running.first = false;
    running.known = now;
    running.tasks = r.tasks;
    if (JSON.stringify(r.maintenance || null) !== JSON.stringify(state.maint || null)) { state.maint = r.maintenance; drawMaint(); }
    drawRunning();
  } catch (e) { /* keep last state */ }
  running.timer = setTimeout(pollRunning, running.tasks.length || running.open ? 3000 : 12000);
}
// Pages call this after starting something, so the bar shows it right away.
function kickRunning() { setTimeout(pollRunning, 800); }

function closeRunning() {
  if (!running.open) return;
  running.open = false;
  const btn = qs("[data-run-toggle]");
  if (btn) btn.setAttribute("aria-expanded", "false");
  drawRunning();
}

function bindRunning() {
  const btn = qs("[data-run-toggle]");
  btn.onclick = (e) => { e.stopPropagation(); running.open = !running.open; btn.setAttribute("aria-expanded", running.open); drawRunning(); if (running.open) pollRunning(); };
  qs("[data-run-panel]").onclick = (e) => e.stopPropagation();
  // the document listeners only once: bindRunning runs again after every sign-in
  if (!running.bound) {
    running.bound = true;
    document.addEventListener("click", closeRunning);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeRunning(); });
  }
  running.first = true;
  pollRunning();
}

// drawTitle names the browser tab: the app first, because a tab cuts off the end, then the page.
// Rule of PK95 Design: every app writes its title this way.
function drawTitle(page) {
  document.title = ["PK95 ProxBackup", page].filter(Boolean).join(" - ");
}

function pageHead(title, sub = "", actions = "", back = null) {
  return `<div class="page-head"><div style="min-width:0">${back ? `<a class="back" href="${back[0]}" data-go>${icon("back")}${esc(back[1])}</a>` : ""}<h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div>${actions ? `<div class="actions">${actions}</div>` : ""}</div>`;
}
const empty = (title, text = "", action = "", ic = "archive") => `<div class="empty">${icon(ic)}${title ? `<b>${esc(title)}</b>` : ""}${text ? `<p>${text}</p>` : ""}${action}</div>`;
// callout: cls adds classes, e.g. "flat" (no margin), "mb12" or "mb16" (only a bottom margin).
const callout = (tone, title, text, actions = "", cls = "") => `<div class="callout ${tone}${cls ? " " + cls : ""}"><div class="ct"><div class="ch">${esc(title)}</div><div class="cb">${text}</div></div>${actions ? `<div class="flex">${actions}</div>` : ""}</div>`;

const PAGES = {};

async function render() {
  clearTimeout(pageTimer);
  pageToken++;
  if (!state.user) {
    try {
      const s = await GET("/api/session");
      state.setup = s.setup; state.version = s.version; state.passkeys = !!s.passkeys; state.demo = s.demo || null; state.user = s.user || null; state.role = s.role || "admin"; state.totpRequired = !!s.totp_required;
    } catch (e) {
      app.innerHTML = `<div class="sheet-page"><div class="sheet"><div class="sheet-body">${esc(e.message)}</div></div></div>`;
      return;
    }
  }
  // The link of an invitation also opens while somebody else is signed in here.
  if (location.pathname === "/einladung" && !state.setup) { document.body.classList.remove("collapsed"); return invitePage(); }
  if (!state.user) { document.body.classList.remove("collapsed"); return state.setup ? setupPage() : loginPage(); }
  // An account that must set up two-factor sign-in first only sees its account page.
  if (state.totpRequired && location.pathname !== "/einstellungen/konto") history.replaceState({}, "", "/einstellungen/konto");
  if (!qs(".topbar")) shell();
  else {
    qsa(".nav-link").forEach((a) => {
      const p = a.getAttribute("href");
      const on = location.pathname === p || (p !== "/" && location.pathname.startsWith(p));
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      const g = on && a.closest(".nav-group.closed");
      if (g) { g.classList.remove("closed"); qs("[data-nav-head]", g).setAttribute("aria-expanded", "true"); }
    });
  }
  // Encryption and delete protection used to be tabs of the settings (links in older mails).
  const moved = { "/einstellungen/verschluesselung": "/verschluesselung", "/einstellungen/loeschschutz": "/loeschschutz" }[location.pathname];
  if (moved) history.replaceState({}, "", moved + location.search);
  const here = NAV.find((n) => n.path && (n.path === location.pathname || (n.path !== "/" && location.pathname.startsWith(n.path + "/"))));
  drawTitle(here ? here.label : "Übersicht");
  const sub = Object.keys(PAGES).find((k) => k !== "/" && location.pathname.startsWith(k + "/"));
  const page = PAGES[location.pathname] || PAGES[sub] || PAGES["/"];
  // A fresh container per page: a page that is still loading when the next one is opened
  // then writes into the old, detached one and cannot overwrite the new page.
  const old = qs("#page");
  const el = old.cloneNode(false);
  old.replaceWith(el);
  const token = pageToken;
  try { await page(el, token); }
  catch (e) { if (token === pageToken) el.innerHTML = pageHead("Fehler") + callout("red", "Die Seite konnte nicht geladen werden", esc(e.message)); }
}

// refreshLoop re-renders a page part every ms while the page is shown.
function every(ms, token, fn) {
  const tick = async () => {
    if (token !== pageToken) return;
    try { await fn(); } catch (e) { /* keep last view */ }
    if (token === pageToken) pageTimer = setTimeout(tick, ms);
  };
  pageTimer = setTimeout(tick, ms);
}

// A run started by hand shows up as running a moment later: the pages keep asking for a
// while after the start, not only while something is seen running.
const runStarted = {};
const startedLately = (key) => Date.now() < (runStarted[key] || 0);
const noteStarted = (key) => { runStarted[key] = Date.now() + 30000; };

async function loadConn() {
  const [p, c] = await Promise.all([GET("/api/pbs"), GET("/api/pve")]);
  state.servers = p.servers; state.sshKey = p.ssh_key; state.localPBS = p.local_pbs;
  state.hasLocal = p.local_pbs || p.servers.some((s) => s.local);
  state.clusters = c.clusters;
}
const serverName = (id) => (state.servers.find((s) => s.id === id) || {}).name || id;

// ---------- login & setup (x-anmeldeblatt) ----------
// Both pictures stand in the page, the style sheet shows the one of the theme. Lazy: the hidden one
// (and on small screens both) is not loaded.
const PLAN = ["light", "dark"].map((t) => `<img class="sheet-plan ${t}" src="/plans/proxbackup${t === "dark" ? "-dark" : ""}.svg" alt="" loading="lazy" width="760" height="596">`).join("");
function sheet(kopf, body, foot) {
  drawTitle(kopf);
  return `<div class="sheet-page"><div class="sheet-grid"></div>
    <button class="bar-btn sheet-theme" type="button" data-theme-icon aria-label="Erscheinungsbild wechseln">${themeIcon()}</button>
    <div class="sheet"><div class="sheet-strip"><span>${esc(kopf)}</span><span>v${esc(state.version)}</span></div>
    <div class="sheet-body"><h1 class="sheet-brand"><img src="/logo.svg" alt=""><span>PK95 ProxBackup</span></h1>${body}</div>
    ${foot ? `<div class="sheet-foot">${foot}</div>` : ""}</div>${PLAN}</div>`;
}

// ---------- passkeys (WebAuthn) ----------
// Browsers offer passkeys only on a host name with a valid certificate (or localhost).
const byIP = () => /^[\d.]+$|^\[/.test(location.hostname);
const passkeysWork = () => !!(window.isSecureContext && window.PublicKeyCredential && navigator.credentials) && !byIP();
const fromB64url = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const toB64 = (buf) => btoa(Array.from(new Uint8Array(buf || []), (c) => String.fromCharCode(c)).join(""));
// passkeyError words what the browser reports; errors of the appliance pass unchanged.
function passkeyError(err) {
  if (!(err instanceof DOMException)) return err;
  if (/certificate/i.test(err.message)) return new Error("Der Browser lässt Passkeys hier nicht zu, weil er dem Zertifikat der Appliance nicht vertraut.");
  return new Error({
    NotAllowedError: "Abgebrochen oder Zeit abgelaufen.",
    AbortError: "Abgebrochen oder Zeit abgelaufen.",
    InvalidStateError: "Auf diesem Gerät oder in diesem Passwort-Manager gibt es schon einen Passkey für dieses Konto.",
    SecurityError: "Unter dieser Adresse lässt der Browser keine Passkeys zu.",
    NotSupportedError: "Dieses Gerät unterstützt keinen passenden Passkey.",
    ConstraintError: "Dieses Gerät kann den Passkey nicht mit Fingerabdruck, Gesicht oder PIN schützen.",
  }[err.name] || `Passkey nicht möglich: ${err.message}`);
}
async function passkeyLogin() {
  const o = await POST("/api/login/passkey/start");
  let c;
  try { c = await navigator.credentials.get({ publicKey: { challenge: fromB64url(o.challenge), rpId: o.rp_id, userVerification: "required", timeout: 120000 } }); }
  catch (err) { throw passkeyError(err); }
  return POST("/api/login/passkey", { id: c.id, client_data: toB64(c.response.clientDataJSON), auth_data: toB64(c.response.authenticatorData),
    signature: toB64(c.response.signature), user_handle: toB64(c.response.userHandle) });
}
async function passkeyCreate(v) {
  const o = await POST("/api/account/passkeys/start", v);
  let c;
  try {
    c = await navigator.credentials.create({ publicKey: {
      challenge: fromB64url(o.challenge), rp: { id: o.rp_id, name: o.rp_name },
      user: { id: fromB64url(o.user_id), name: o.username, displayName: o.username },
      pubKeyCredParams: o.algs.map((alg) => ({ type: "public-key", alg })),
      excludeCredentials: o.exclude.map((id) => ({ type: "public-key", id: fromB64url(id) })),
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
      attestation: "none", timeout: 120000 } });
  } catch (err) { throw passkeyError(err); }
  const key = c.response.getPublicKey && c.response.getPublicKey();
  if (!key) throw new Error("Dieser Browser ist für Passkeys zu alt. Bitte aktualisieren.");
  await POST("/api/account/passkeys", { name: v.name, client_data: toB64(c.response.clientDataJSON), auth_data: toB64(c.response.getAuthenticatorData()), public_key: toB64(key) });
}

function loginPage() {
  app.innerHTML = sheet("Anmeldung", `<form novalidate>
      ${state.expired ? callout("yellow", "Abgemeldet", "Die Anmeldung ist abgelaufen. Nach dem Anmelden geht es auf dieser Seite weiter.", "", "flat mb16") : ""}
      ${state.demo ? `<div class="callout flat mb16" role="note" data-demo-banner><div class="ct"><div class="cb">Demo-Modus: Benutzer <b class="mono">${esc(state.demo.username)}</b>, Passwort <b class="mono">${esc(state.demo.password)}</b>. Alle Daten sind Beispieldaten.</div></div></div>` : ""}
      <div class="form-error" hidden></div>
      ${field({ name: "username", label: "Benutzername", autocomplete: "username" })}
      ${field({ name: "password", label: "Passwort", type: "password", autocomplete: "current-password" })}
      <button class="btn block" type="submit">Anmelden</button>
      ${state.passkeys && passkeysWork() ? `<button class="btn gray block" type="button" data-passkey>${icon("key")} Mit Passkey anmelden</button>` : ""}</form>`, "Backup-Appliance für Proxmox VE und Proxmox Backup Server.");
  qs("[data-theme-icon]").onclick = setTheme;
  const form = qs("form");
  qs("input", form).focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await POST("/api/login", formValues(form));
      if (r.totp) return totpStep(r.ticket);
      loggedIn(r);
    } catch (err) { showErrors(form, err); }
  };
  const pk = qs("[data-passkey]", form);
  if (pk) pk.onclick = async () => {
    pk.disabled = true;
    try { showErrors(form, null); loggedIn(await passkeyLogin()); }
    catch (err) { showErrors(form, err); }
    finally { pk.disabled = false; }
  };
}
function loggedIn(r) {
  state.expired = false; state.maxWarned = false;
  state.user = r.user; state.role = r.role || "admin"; state.totpRequired = !!r.totp_required; app.innerHTML = ""; render();
  if (r.recovery_left !== undefined) toast(`Mit Wiederherstellungscode angemeldet. Noch ${r.recovery_left} Codes übrig${r.recovery_left < 4 ? " – bitte unter Einstellungen → Konto neue erzeugen" : ""}.`);
}
// totpStep asks for the code of the authenticator app after the password was accepted.
function totpStep(ticket) {
  app.innerHTML = sheet("Anmeldung", `<form novalidate>
      <p class="muted" style="font-size:14px">Bitte den <b>6-stelligen Code</b> aus deiner Authenticator-App eingeben.</p>
      <div class="form-error" hidden></div>
      <div class="field" data-field="code"><label class="fl" for="f-code">Code</label>
        <input type="text" id="f-code" name="code" class="mono otp-input" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" maxlength="20" placeholder="123456">
        <span class="hint">Telefon verloren? Stattdessen einen Wiederherstellungscode eingeben (z.&nbsp;B. ABCD-EFGH-JKLM).</span><span class="err" hidden></span></div>
      <button class="btn block" type="submit">Bestätigen</button>
      <p class="small muted" style="margin-top:14px;text-align:center"><button class="link-btn" type="button" data-back>Zurück zur Anmeldung</button></p></form>`, "Zwei-Faktor-Anmeldung ist für dieses Konto eingeschaltet.");
  qs("[data-theme-icon]").onclick = setTheme;
  qs("[data-back]").onclick = loginPage;
  const form = qs("form"), inp = qs("#f-code", form);
  inp.focus();
  let busy = false;
  const send = async () => {
    if (busy) return;
    busy = true;
    try { showErrors(form, null); loggedIn(await POST("/api/login/totp", { ticket, code: inp.value })); }
    catch (err) {
      if (err.status === 401 || err.status === 429) { loginPage(); showErrors(qs("form"), err); return; }
      showErrors(form, err); inp.select();
    } finally { busy = false; }
  };
  form.onsubmit = (e) => { e.preventDefault(); send(); };
  inp.oninput = () => { if (/^\d{6}$/.test(inp.value.replace(/\s/g, ""))) send(); };
}
// invitePage: the new user chooses the password. The token stands behind the # of the link.
async function invitePage() {
  const token = location.hash.slice(1);
  const toLogin = () => { history.replaceState({}, "", "/"); app.innerHTML = ""; render(); };
  let inv;
  try { inv = await POST("/api/invite/check", { token }); }
  catch (err) {
    app.innerHTML = sheet("Einladung", `<div class="form-error">${esc(err.message)}</div><button class="btn block mt" type="button" data-login>${state.user ? "Zur Übersicht" : "Zur Anmeldung"}</button>`);
    qs("[data-theme-icon]").onclick = setTheme;
    qs("[data-login]").onclick = toLogin;
    return;
  }
  app.innerHTML = sheet("Einladung", `<form novalidate>
      <p class="muted" style="font-size:14px">Willkommen! Für dich ist ein Konto mit der Rolle <b>${esc(inv.role)}</b> angelegt. Bitte vergib dein Passwort.</p>
      ${state.user ? `<p class="muted small">In diesem Browser ist gerade <b>${esc(state.user)}</b> angemeldet und wird dabei abgemeldet.</p>` : ""}
      <div class="form-error" hidden></div>
      <div class="field"><label class="fl" for="f-username">Benutzername</label><input type="text" id="f-username" value="${esc(inv.user)}" autocomplete="username" readonly></div>
      ${field({ name: "password", label: "Passwort", type: "password", hint: "Mindestens 10 Zeichen.", autocomplete: "new-password" })}
      ${field({ name: "repeat", label: "Passwort wiederholen", type: "password", autocomplete: "new-password" })}
      <button class="btn block" type="submit">Passwort speichern und anmelden</button></form>`,
    inv.totp_required ? "Danach richtest du die Zwei-Faktor-Anmeldung ein. Halte dafür eine Authenticator-App auf dem Telefon bereit." : "Backup-Appliance für Proxmox VE und Proxmox Backup Server.");
  qs("[data-theme-icon]").onclick = setTheme;
  const form = qs("form"), btn = qs('button[type="submit"]', form);
  qs('[name="password"]', form).focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(form);
    btn.disabled = true;
    try {
      showErrors(form, null);
      if (v.password !== v.repeat) throw Object.assign(new Error("Die Passwörter sind verschieden."), { fields: { repeat: "Stimmt nicht mit dem Passwort überein." } });
      const r = await POST("/api/invite/accept", { token, password: v.password });
      history.replaceState({}, "", "/");
      loggedIn(r);
    } catch (err) { showErrors(form, err); btn.disabled = false; }
  };
}
function setupPage() {
  app.innerHTML = sheet("Ersteinrichtung", `<form novalidate>
      <p class="muted" style="font-size:14px">Willkommen! Den <b>Einrichtungscode</b> zeigt die Konsole der VM (Proxmox → VM → Konsole) und das Installationsskript an.</p>
      <div class="form-error" hidden></div>
      ${field({ name: "code", label: "Einrichtungscode", placeholder: "ABCD-EFGH", mono: true })}
      ${field({ name: "username", label: "Benutzername für dich", value: "admin", autocomplete: "username" })}
      ${field({ name: "password", label: "Passwort", type: "password", hint: "Mindestens 10 Zeichen.", autocomplete: "new-password" })}
      <button class="btn block" type="submit">Konto anlegen und starten</button>
      <p class="small muted" style="margin-top:14px;text-align:center">Ersatz für eine ausgefallene Appliance? <button class="link-btn" type="button" data-restore>Aus einer Sicherung wiederherstellen</button></p></form>`, "Danach verbindest du Proxmox VE und den Backup-Server.");
  qs("[data-theme-icon]").onclick = setTheme;
  qs("[data-restore]").onclick = setupRestorePage;
  const form = qs("form");
  qs("input", form).focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    try { const r = await POST("/api/setup", formValues(form)); state.user = r.user; state.role = "admin"; state.setup = false; app.innerHTML = ""; history.replaceState({}, "", "/proxmox-ve"); render(); }
    catch (err) { showErrors(form, err); }
  };
}

function setupRestorePage() {
  app.innerHTML = sheet("Wiederherstellen", `<form novalidate>
      <p class="muted" style="font-size:14px">Die Sicherungsdatei (<b>.pk95cfg</b>) stammt aus Einstellungen → Sicherung der Appliance → „Als Datei laden“. Liegt sie nur auf einer Wechselplatte: zuerst ein Konto anlegen, die Platte unter Wechselplatten einlesen und dann unter Einstellungen wiederherstellen.</p>
      <div class="form-error" hidden></div>
      ${field({ name: "code", label: "Einrichtungscode", placeholder: "ABCD-EFGH", mono: true, hint: "Steht auf der Konsole der VM." })}
      <div class="field" data-field="file"><label class="fl" for="f-cfgfile">Sicherungsdatei</label><input type="file" id="f-cfgfile" accept=".pk95cfg,application/octet-stream"><span class="err" hidden></span></div>
      ${field({ name: "password", label: "Wiederherstellungs-Passwort", type: "password", autocomplete: "off" })}
      <button class="btn block" type="submit">Wiederherstellen</button>
      <p class="small muted" style="margin-top:14px;text-align:center"><button class="link-btn" type="button" data-back>Doch neu einrichten</button></p></form>`, "Verbindungen, Pläne, Konten und die Konfiguration des Backup-Servers kommen zurück.");
  qs("[data-theme-icon]").onclick = setTheme;
  qs("[data-back]").onclick = setupPage;
  const form = qs("form");
  qs("input", form).focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form);
    try {
      showErrors(form, null);
      const f = qs("#f-cfgfile", form).files[0];
      if (!f) throw Object.assign(new Error("Bitte die Sicherungsdatei wählen."), { fields: { file: "Bitte die Sicherungsdatei (.pk95cfg) wählen." } });
      const v = formValues(form);
      const fd = new FormData();
      fd.append("code", v.code); fd.append("password", v.password); fd.append("file", f);
      btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Wird geprüft …`;
      const r = await upload("/api/setup/restore", fd);
      waitForRestart(`Konfiguration von ${r.host} (${fmtTime(r.created)}) wird eingespielt …`);
    } catch (err) { showErrors(form, err); btn.disabled = false; btn.textContent = "Wiederherstellen"; }
  };
}


document.addEventListener("DOMContentLoaded", () => render()); // when all files have added their pages
