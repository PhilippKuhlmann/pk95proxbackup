// PK95 ProxBackup web UI: single page app (vanilla JS), design of PK95 Core.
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

// ---------- Übersicht ----------
// jobRows shows every backup job, copy job and rotation set with its last runs: the name
// leads to where it is set up, the squares tell how each run went.
function jobRows(cards) {
  if (!cards.length) return "";
  const kindIc = { pve: "calendar", sync: "sync", usb: "disk" };
  const word = { ok: "erfolgreich", warning: "teilweise", error: "fehlgeschlagen" };
  const runText = (x) => {
    const parts = [fmtTime(x.start, true), word[x.status] || x.status];
    if (x.label) parts.push(x.label);
    const ok = x.ok || 0, failed = x.failed || 0;
    if (ok + failed) parts.push(failed ? `${ok} von ${ok + failed} gesichert` : `${ok} gesichert`);
    if (x.end > x.start) parts.push(fmtDur(x.start, x.end));
    if (x.bytes) parts.push(fmtBytes(x.bytes));
    return parts.join(" · ");
  };
  const strip = (runs) => {
    const last = runs.slice(-14);
    return Array(14 - last.length).fill('<span class="run-sq"></span>').join("") +
      last.map((x) => `<span class="run-sq ${esc(x.status)}" title="${esc(runText(x))}"></span>`).join("");
  };
  return `<div class="panel flush job-panel"><div class="panel-head"><div class="panel-title">Sicherungen</div><span class="muted small">letzte Läufe</span></div>
    <div class="rows">${cards.map((c) => `<div class="row job-row${c.status === "off" ? " off" : ""}">
      <span class="job-ic" title="${esc(c.sub)}">${icon(kindIc[c.kind] || "archive")}</span>
      <a class="grow job-name" href="${esc(c.link)}" data-go title="${esc(c.sub)}">${esc(c.title)}</a>
      ${c.status === "running" ? pill("läuft", "blue", true, true) : c.status === "off" ? pill("aus") : ""}
      <span class="run-strip" aria-label="Letzte Läufe von ${esc(c.title)}">${strip(c.runs)}</span></div>`).join("")}</div></div>`;
}

// nextWhen: "22:00" with "heute", "morgen" or "Mo., 07.12." beneath, and "in 3 Std." for the title.
function nextWhen(ts) {
  const d = new Date(ts * 1000), now = new Date();
  const tom = new Date(now); tom.setDate(now.getDate() + 1);
  const day = d.toDateString() === now.toDateString() ? "heute" : d.toDateString() === tom.toDateString() ? "morgen" : dayShortOf(d);
  const s = Math.max(0, ts - Date.now() / 1000);
  const rel = s < 60 ? "gleich" : s < 3600 ? `in ${Math.round(s / 60)} Min.` : s < 86400 ? `in ${Math.round(s / 3600)} Std.` : `in ${Math.round(s / 86400)} ${Math.round(s / 86400) === 1 ? "Tag" : "Tagen"}`;
  return { hm: hmOf(d), day, rel };
}

// nextPanel lists the next scheduled backups, copies and tests ("Als Nächstes").
const NEXT_KIND = { backup: ["Sicherung", "save"], copy: ["Kopie", "copy"], usb: ["USB-Kopie", "copy"], restoretest: ["Restore-Test", "verify"], host: ["Host-Sicherung", "save"], update: ["Updates", "update"] };
function nextPanel(list) {
  const head = `<div class="panel-head"><div class="panel-title">Als Nächstes</div><a class="btn gray sm" href="/zeitplan" data-go>${icon("calendar")} Zeitplan</a></div>`;
  if (!list.length) return `<div class="panel flush">${head}<div class="flush-pad small muted">In den nächsten Tagen ist nichts geplant.</div></div>`;
  return `<div class="panel flush">${head}<div class="next-list">${list.map((n) => {
    const [kind, tone] = NEXT_KIND[n.group] || ["", "save"];
    const w = nextWhen(n.start);
    return `<a class="next-row" href="${esc(n.link || "/zeitplan")}" data-go title="${esc(n.sub)}">
      <span class="next-when"><b>${w.hm}</b><span>${esc(w.day)}</span></span>
      <span class="tl-dot ${tone}" aria-hidden="true"></span>
      <span class="next-what"><span class="next-title">${esc(n.title)}</span><span class="next-sub">${esc(kind)} · ${esc(w.rel)}${n.duration ? ` · ca. ${esc(fmtSecs(n.duration))}` : ""}</span></span></a>`;
  }).join("")}</div></div>`;
}

PAGES["/"] = async (el, token) => {
  // The overview is rebuilt once a minute; the USB disks are read directly every few seconds
  // (as on the Wechselplatten page), so plugging one in or out shows at once.
  let last = null, live = null, shown = "";
  const rotSig = (rots) => JSON.stringify((rots || []).map((x) => [x.id, x.overdue, x.plan_state, x.plan_late,
    x.disks.map((d) => [d.key, d.present, d.mounted, d.state, d.phase, d.damaged, d.orphan])]));
  const draw = async (fresh, cached) => {
    // cached: draw the last answers again; "ov": fetch only the overview again (its hints follow
    // the USB disks, which the server reads directly).
    const [r, jr, mt, nx] = cached === true && last ? last : cached === "ov" && last ? [await GET("/api/overview"), ...last.slice(1)] : await Promise.all([GET("/api/overview" + (fresh ? "?fresh=1" : "")), GET("/api/overview/jobs").catch(() => ({ jobs: [] })), GET("/api/maintenance").catch(() => null), GET("/api/overview/next").catch(() => null)]);
    if (token !== pageToken) return;
    last = [r, jr, mt, nx];
    if (live) r.overview.rotations = live;
    shown = rotSig(r.overview.rotations);
    if (mt) { state.maint = mt; drawMaint(); }
    const ov = r.overview;
    state.ov = r;
    const servers = ov.servers || [], clusters = ov.clusters || [], shares = ov.shares || [], rots = ov.rotations || [], tasks = ov.tasks || [];
    const stores = servers.flatMap((s) => (s.datastores || []).map((d) => ({ ...d, server: s.name, serverId: s.id })));
    const guests = clusters.reduce((a, c) => a + (c.guests || 0), 0);
    const notBacked = clusters.reduce((a, c) => a + (c.not_backed_up || 0), 0);
    const skipped = clusters.reduce((a, c) => a + (c.no_backup || 0), 0); // not backed up on purpose
    const day = Date.now() / 1000 - 86400;
    const failed = tasks.filter((t) => t.endtime && t.endtime > day && t.status && t.status !== "OK" && !t.status.startsWith("WARNINGS") && !t.harmless);
    const backups24 = tasks.filter((t) => t.type === "vzdump" && t.endtime > day);
    const disksIn = rots.flatMap((x) => x.disks).filter((d) => d.present).length;

    let callouts = "";
    if (!mt?.active && mt?.next && mt.next.start - Date.now() / 1000 < 7 * 86400) {
      callouts += callout("", `Wartung geplant: ${fmtWindow([mt.next.start, mt.next.end])}`, `${esc(mt.next.reason)} – die Appliance schaltet den Wartungsmodus zu Beginn selbst ein und zum Ende wieder aus.`,
        can("admin") ? `<button class="btn gray sm" type="button" data-plans-open>${icon("calendar")} Ansehen</button>` : "");
    }
    if (mt?.active) {
      callouts += callout("yellow", `Wartungsmodus bis ${untilText(mt.until)}`, `${mt.reason ? esc(mt.reason) + " – " : ""}${mt.pause_jobs ? `${(mt.paused || []).length} Jobs ausgesetzt, die Appliance startet nichts von sich aus` : "Jobs laufen weiter"}${mt.mute ? `; Benachrichtigungen aus${mt.muted ? ` (${mt.muted} zurückgehalten)` : ""}` : ""}. Am Ende kommt eine Zusammenfassung.`,
        `<button class="btn sm" type="button" data-maint-open>${icon("wrench")} Ansehen</button>`);
    }
    if (!servers.length || !clusters.length) {
      if (state.hasLocal === undefined) await loadConn().catch(() => {});
      callouts += `<div class="panel"><div class="panel-head"><div class="panel-title">Erste Schritte</div></div><ol class="steps">
        <li><span><b>Proxmox VE verbinden</b> – API-Token anlegen und unter <a href="/proxmox-ve" data-go>Proxmox VE</a> eintragen. ${clusters.length ? pill("erledigt", "green") : ""}</span></li>
        <li><span><b>Backup-Server</b> – ${state.hasLocal ? "der PBS dieser Appliance wird automatisch eingetragen; einen vorhandenen PBS fügst du" : "diese Appliance hat keinen eigenen PBS: vorhandene Backup-Server trägst du"} unter <a href="/backup-server" data-go>Backup-Server</a> ${state.hasLocal ? "hinzu" : "ein"}. ${servers.length ? pill("erledigt", "green") : ""}</span></li>
        <li><span><b>Datastore anlegen</b> – ${state.hasLocal ? "auf einer zweiten virtuellen Platte, einer NFS/SMB-Freigabe oder einer USB-Platte" : "auf dem Backup-Server, falls er noch keinen hat (NFS/SMB, freie Platte oder USB)"}.</span></li>
        <li><span><b>In Proxmox VE eintragen</b> und einen <a href="/jobs" data-go>Sicherungsjob</a> anlegen.</span></li>
        <li><span><b>Wechselplatten</b> einrichten, damit eine Kopie außer Haus liegt.</span></li></ol></div>`;
    }
    // Only good news that asks for an action stays a callout; problems go into the status line.
    for (const x of rots) {
      const ready = x.disks.filter((d) => d.state === "ready");
      if (ready.length) callouts += callout("green", `${x.name}: Platte kann gewechselt werden`, esc(x.hint), `<a class="btn gray sm" href="/wechselplatten" data-go>Ansehen</a>`);
    }
    if (r.update && r.update.available) callouts += callout("", `Version ${r.update.latest} ist verfügbar`, `Installiert ist ${esc(r.update.current)}. Das Update dauert etwa eine Minute; laufende Sicherungen in Proxmox laufen weiter.`, `<a class="btn sm" href="/einstellungen/aktualisierung" data-go>Ansehen</a>`);
    const rt = r.restore_test;
    // The hints come from the server (internal/api/overview.go), so /api/status reports the same.
    const issues = r.issues || [];
    const errors = issues.filter((i) => i.tone === "error").length;
    const tone = errors ? "error" : issues.length ? "warning" : "ok";
    const headline = tone === "ok" ? "Alles in Ordnung" : errors ? `${errors} ${errors === 1 ? "Problem" : "Probleme"}${issues.length > errors ? ` und ${issues.length - errors} ${issues.length - errors === 1 ? "Hinweis" : "Hinweise"}` : ""}` : `${issues.length} ${issues.length === 1 ? "Hinweis" : "Hinweise"}`;
    const okTasks = tasks.filter((t) => (t.type === "vzdump" || t.type === "backup") && t.endtime && t.status === "OK");
    const lastBackup = okTasks.reduce((a, t) => Math.max(a, t.endtime), 0);
    const lastCopy = rots.reduce((a, x) => Math.max(a, x.last_copy || 0), 0);
    const fact = (label, value, sub) => `<div class="hero-fact"><dt>${esc(label)}</dt><dd>${value}</dd>${sub ? `<div class="hero-fact-sub">${sub}</div>` : ""}</div>`;
    const hero = `<section class="hero ${tone}" aria-live="polite">
        <div class="hero-main">
          <span class="hero-ic">${icon(tone === "ok" ? "check" : tone === "error" ? "x" : "warn")}</span>
          <div class="hero-text"><h2>${esc(headline)}</h2>
            ${tone === "ok" ? `<p>Server erreichbar, Sicherungen ohne Fehler, Kopien aktuell. Sie müssen nichts tun.</p>` :
              `<ul class="hero-list">${issues.map((i) => `<li><a href="${i.href}" data-go><span class="sdot ${i.tone}"></span><span>${esc(i.text)}</span>${icon("arrow-right")}</a></li>`).join("")}</ul>`}</div>
        </div>
        <dl class="hero-facts">
          ${fact("Letzte Sicherung", lastBackup ? esc(fmtAgo(lastBackup)) : "—", lastBackup ? esc(fmtTime(lastBackup, true)) : "")}
          ${fact("Letzte USB-Kopie", rots.length ? esc(fmtAgo(lastCopy)) : "—", rots.length ? (lastCopy ? esc(fmtTime(lastCopy, true)) : "noch keine") : "kein Satz eingerichtet")}
          ${fact("Letzter Restore-Test", rt ? esc(fmtAgo(rt.end)) : "—", rt ? `${rt.ok} von ${rt.total} in Ordnung` : `<a href="/restoretests" data-go>einrichten</a>`)}
        </dl>
      </section>`;
    // Every tile has three lines (value, label, note), so the values line up; its colour is its state.
    const tile = (cls, href, ic, value, label, sub) => `<a class="tile ${cls}" href="${href}" data-go><span class="ti">${icon(ic)}</span><span class="tx"><span class="tv">${value}</span><span class="tl">${esc(label)}</span><span class="ts">${sub ? esc(sub) : "&nbsp;"}</span></span></a>`;
    // Datastores: the fullest fixed one (USB disks that are not plugged in do not count), and the forecast.
    const fill = stores.filter((d) => d.total && d["mount-status"] !== "notmounted").reduce((a, d) => Math.max(a, d.used / d.total), 0);
    const spaceWorst = (r.space || []).reduce((a, x) => x.state === "critical" ? "red" : a === "red" ? a : "amber", "");
    const storeTone = fill >= 0.9 || spaceWorst === "red" ? "red" : fill >= 0.8 || spaceWorst ? "amber" : stores.length ? "green" : "amber";
    // USB: each set should have one of its disks plugged in.
    const rotTone = !rots.length ? "" : rots.some((x) => x.disks.some((d) => d.state === "error" || d.damaged)) ? "red"
      : rots.some((x) => !x.disks.some((d) => d.present) || x.disks.some((d) => d.partial)) ? "amber" : "green";
    const diskState = { ready: ["kann abgezogen werden", "green"], running: ["kopiert …", "blue"], error: ["Fehler", "error"], idle: ["angesteckt", "green"] };
    // rotLine: only the disk that is plugged in (a set may have many), or that none is.
    const rotLine = (x) => {
      const inNow = x.disks.filter((d) => d.present);
      if (!x.disks.length) return `<div class="small muted">${esc(x.hint)}</div>`;
      if (!inNow.length) return `<div class="rot-now"><span class="sdot warning"></span><span>Keine Platte angesteckt <span class="muted">– nächste Platte anstecken</span></span></div>`;
      return inNow.map((d) => { const [l, t] = diskState[d.state] || diskState.idle; return `<div class="rot-now"><span class="sdot ${t}${d.state === "running" ? " pulse" : ""}"></span><span><b>${esc(d.label)}</b> <span class="muted">${esc(l)}</span></span></div>`; }).join("");
    };

    el.innerHTML = `<div class="dash">` + pageHead("Übersicht", `Stand ${fmtTime(ov.built)} · aktualisiert sich von selbst`, `<button class="btn gray" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) +
      callouts + hero +
      `<div class="tiles six">
        ${tile(!servers.length ? "amber" : servers.some((s) => !s.online) ? "red" : "green", "/backup-server", "server", `${servers.filter((s) => s.online).length}<small>/${servers.length}</small>`, "Backup-Server online", servers.some((s) => !s.online) ? "nicht alle erreichbar" : "alle erreichbar")}
        ${tile(storeTone, "/datastores", "database", stores.length, "Datastores", fill ? `höchstens ${Math.round(fill * 100)} % belegt` : "")}
        ${tile(notBacked ? "amber" : "green", notBacked ? "/sicherungen?ohnejob=1" : "/sicherungen", "archive", `${guests - notBacked - skipped}<small>/${guests - skipped}</small>`, "VMs & CTs im Job", notBacked ? `${notBacked} ohne Job` : skipped ? `${skipped} ausgenommen` : "alle erfasst")}
        ${tile(backups24.length ? "green" : "amber", "/aufgaben?art=sicherungen&tage=1", "check", backups24.length, "Sicherungsläufe", "letzte 24 Std.")}
        ${tile(failed.length ? "red" : "green", failed.length ? "/aufgaben?stand=fehler&tage=1" : "/aufgaben", "warn", failed.length, "Fehler", "letzte 24 Std.")}
        ${tile(rotTone, "/wechselplatten", "disk", disksIn, "USB-Platten", rots.length ? "angesteckt" : "kein Satz eingerichtet")}
      </div>
      <div class="dash-cols">
        <div class="dash-col">
          ${jobRows(jr.jobs || [])}
        </div>
        <div class="dash-col">
          <div class="panel flush"><div class="panel-head"><div class="panel-title">Wechselplatten</div><a class="btn gray sm" href="/wechselplatten" data-go>Verwalten</a></div>
            ${rots.length ? rots.map((x) => `<div class="rot-sum"><div class="rot-sum-head"><div><b>${esc(x.name)}</b> <span class="muted small">${x.rhythm === "weekly" ? "wöchentlich" : "täglich"}</span></div><div class="small muted">Letzte Kopie <b class="ink-2">${esc(fmtAgo(x.last_copy))}</b></div></div>
              ${rotLine(x)}</div>`).join("") :
              `<div class="flush-pad">${empty("Kein Wechselplatten-Satz", "Zwei oder mehr USB-Platten, die täglich oder wöchentlich getauscht werden: eine liegt immer außer Haus.", `<a class="btn sm" href="/wechselplatten" data-go>Einrichten</a>`, "disk")}</div>`}
          </div>
          ${nx ? nextPanel(nx.next || []) : ""}
        </div>
      </div></div>`;
    qsa("[data-maint-open]", el).forEach((b) => b.onclick = maintDialog);
    qsa("[data-plans-open]", el).forEach((b) => b.onclick = maintPlansDialog);
    qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => draw(true));
  };
  el.innerHTML = pageHead("Übersicht", "Lade …");
  await draw(false);
  every(30000, token, () => draw(false));
  every(4000, token, async () => {
    if (document.hidden || !(last?.[0].overview.rotations || []).length) return;
    live = (await GET("/api/rotations")).rotations || [];
    if (token === pageToken && rotSig(live) !== shown) await draw(false, "ov");
  });
};

const SEV = { info: ["Info", "blue"], warning: ["Warnung", "amber"], critical: ["Kritisch", "rose"] };

const STATUS = { ok: ["Erfolgreich", "green"], warning: ["Warnung", "amber"], error: ["Fehler", "rose"] };

const eventPill = (ev) => pill(...((ev.details && STATUS[ev.details.status]) || SEV[ev.severity] || SEV.info));

// eventTable lists events, one line each; the click on a row shows everything.
function eventTable(list) {
  return `<div class="table-wrap"><table class="lines ev-list"><thead><tr><th>Zeit</th><th>Stufe</th><th>Quelle</th><th>Ereignis</th><th>Einzelheiten</th></tr></thead><tbody>
    ${list.map((ev) => {
      const rows = ev.details?.rows || [], n = (k) => rows.filter((r) => (STATUS[r.status] ? r.status : "ok") === k).length;
      const counts = rows.length > 1 ? [["error", "fehlgeschlagen"], ["warning", "mit Warnung"], ["ok", "erfolgreich"]].filter(([k]) => n(k)).map(([k, l]) => `${n(k)} ${l}`).join(", ") : "";
      const text = [counts, ev.body].filter(Boolean).join(" · ");
      return `<tr data-ev="${ev.id}"><td class="l-time"><button class="link-btn" type="button" title="Einzelheiten zeigen">${fmtTime(ev.ts, true)}</button></td><td class="l-state">${eventPill(ev)}</td>
        <td class="ev-src" title="${esc(ev.source)}">${esc(ev.source)}</td><td class="l-main" title="${esc(ev.title)}">${esc(ev.title)}</td>
        <td class="ev-text" title="${esc(text)}">${esc(text) || '<span class="muted">—</span>'}</td></tr>`;
    }).join("")}</tbody></table></div>`;
}

// eventDialog shows one event with its details (guests, facts, log).
function eventDialog(ev) {
  const d = ev.details || {}, rows = d.rows || [];
  const body = [
    ev.body ? `<div class="ev-full">${esc(ev.body)}</div>` : "",
    (d.facts || []).length ? `<table class="kv">${d.facts.map((f) => `<tr><td>${esc(f.label)}</td><td>${esc(f.value)}</td></tr>`).join("")}</table>` : "",
    rows.length ? `<div class="ev-sub">${esc(d.rows_title || "Einträge")}</div><div class="table-wrap"><table class="resp ev-table"><thead><tr><th>Status</th><th>Gast</th><th>Dauer</th><th>Daten</th><th>Hinweis</th></tr></thead><tbody>
        ${rows.map((r) => { const [rl, rt] = STATUS[r.status] || STATUS.ok; return `<tr><td data-l="Status">${pill(rl, rt)}</td><td data-l="Gast"><span class="tag mono">${esc(r.kind || "")}</span> <b>${esc(r.id)}</b> ${esc(r.name || "")}</td>
          <td data-l="Dauer" class="nowrap">${esc(r.duration || (r.time ? fmtTime(r.time) : ""))}</td><td data-l="Daten" class="nowrap">${esc(r.size || "")}</td><td data-l="Hinweis" class="${r.status === "ok" ? "muted" : "bad"} small">${esc(r.info || "")}</td></tr>`; }).join("")}
        </tbody></table></div>` : "",
    (d.log || []).length ? `<div class="ev-sub">Auszug aus dem Protokoll</div><pre class="log">${d.log.map(esc).join("\n")}</pre>` : "",
  ].join("");
  const dlg = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("clock")}</span><div class="grow"><div class="dlg-title">${esc(ev.title)}</div><p class="dlg-text">${esc(ev.source)} · ${fmtTime(ev.ts, true)}</p></div>${eventPill(ev)}</div>
    <div class="dlg-body ev-body">${body || '<span class="muted">Keine weiteren Einzelheiten.</span>'}</div>
    <div class="dlg-foot">${d.link ? `<a class="btn" href="${esc(d.link)}" data-go data-evlink>Ansehen</a>` : ""}<span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button></div>`, rows.length || (d.log || []).length ? "xwide" : "wide");
  const link = qs("[data-evlink]", dlg);
  if (link) link.addEventListener("click", () => dlg.close());
}

// softwareCell shows the PBS version, a pending restart or reboot and the updates.
function softwareCell(h, id) {
  if (!h) return `<span class="small muted">noch nicht geprüft</span> <button class="link-btn small" type="button" data-swcheck="${id}">prüfen</button>`;
  if (h.error) return `<span class="small bad">${esc(h.error)}</span> <button class="link-btn small" type="button" data-swcheck="${id}">erneut</button>`;
  const state = h.restart_needed ? pill("Dienste neu laden", "amber", true) : h.reboot_needed ? pill("Neustart nötig", "amber", true) : pill("Aktuell gestartet", "green");
  const upd = h.updates ? `${h.updates} ${h.updates === 1 ? "Update" : "Updates"} verfügbar${h.available ? ` (PBS ${esc(h.available.replace(/-\d+$/, ""))})` : ""}` : "keine Updates";
  const why = h.restart_needed ? `installiert ${esc(h.installed)}, läuft ${esc(h.running)}` : h.reboot_needed ? `Kernel ${esc(h.newest_kernel)} installiert, läuft ${esc(h.kernel)}` : "";
  return `${state}<div class="t-sub">PBS ${esc(h.running || "?")} · ${upd}</div>${why ? `<div class="t-sub warnc">${why}</div>` : ""}
    <div class="flex" style="margin-top:4px;gap:6px">${h.restart_needed ? `<button class="btn sm" type="button" data-reload="${id}">${icon("refresh")} Dienste neu laden</button>` : ""}<button class="link-btn small" type="button" data-swcheck="${id}" title="Geprüft ${esc(fmtAgo(h.checked))}">prüfen</button>${h.updates || h.reboot_needed ? `<a class="link-btn small" href="/einstellungen/aktualisierung" data-go>${h.updates ? "einspielen" : "neu starten"}</a>` : ""}</div>`;
}

// ---------- Proxmox VE und Backup-Server ----------
// Two pages of connections: the Proxmox VE systems (clusters or single hosts) and the Backup
// Servers. "/verbindungen" (the page both were on before) leads to Proxmox VE.
const CONN_PAGES = {
  pve: { path: "/proxmox-ve", title: "Proxmox VE", sub: "Cluster und einzelne Hosts, auf denen die Appliance Sicherungsjobs anlegt, sichert und wiederherstellt. Zugang über einen API-Token." },
  pbs: { path: "/backup-server", title: "Backup-Server", sub: "Proxmox Backup Server mit den Datastores der Sicherungen – der dieser Appliance und vorhandene. Zugang über einen API-Token, für Freigaben zusätzlich SSH." },
};
const connPage = (kind) => async (el, token) => {
  const page = CONN_PAGES[kind];
  const draw = async () => {
    const [ovr] = await Promise.all([GET("/api/overview"), loadConn()]);
    if (token !== pageToken) return;
    const st = Object.fromEntries((ovr.overview.servers || []).map((s) => [s.id, s]));
    const cst = Object.fromEntries((ovr.overview.clusters || []).map((s) => [s.id, s]));
    const sh = Object.fromEntries((ovr.server_health || []).map((h) => [h.server_id, h]));
    const pbsPanel = `
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Verbundene Server</div><div class="actions"><button class="btn" type="button" data-add-pbs>${icon("plus")} Backup-Server hinzufügen</button></div></div>
        <p class="panel-intro">Der PBS dieser Appliance trägt sich selbst ein. Einen vorhandenen PBS bindest du mit einem API-Token ein; für Freigaben (NFS/SMB) auf ihm braucht die Appliance zusätzlich SSH.</p>
        ${state.servers.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Name</th><th>Adresse</th><th>Status</th><th>Software</th><th>Kommandozeile</th><th></th></tr></thead><tbody>
        ${state.servers.map((s) => { const x = st[s.id] || {}; return `<tr>
          <td data-l="Name"><div class="t-main">${esc(s.name)} ${s.local ? pill("Appliance", "blue") : ""}</div><div class="t-sub mono">${esc(s.auth_id)}</div></td>
          <td data-l="Adresse"><span class="mono small">${esc(s.local ? (s.public_host || "—") : s.host + ":" + (s.port || 8007))}</span><div class="t-sub">${esc(s.fingerprint.slice(0, 23))}…</div></td>
          <td data-l="Status">${x.online ? pill("Online", "green", true) + `<div class="t-sub">PBS ${esc(x.version)}</div>` : pill("Offline", "rose") + `<div class="t-sub">${esc(x.error || "")}</div>`}</td>
          <td data-l="Software">${softwareCell(sh[s.id], s.id)}</td>
          <td data-l="Kommandozeile">${s.local ? '<span class="small">lokal</span>' : s.ssh_enabled ? '<span class="small">SSH ' + esc(s.ssh_user || "root") + "@" + esc(s.ssh_host || s.host) + "</span>" : '<span class="small muted">nur API</span>'}</td>
          <td class="act"><div class="row-actions">${!s.local && s.ssh_enabled ? `<button class="btn gray sm" type="button" data-ssh="${s.id}">SSH testen</button>` : ""}<button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit-pbs="${s.id}">${icon("pencil")}</button>${s.local ? "" : `<button class="ib red" type="button" title="Entfernen" aria-label="Entfernen" data-del-pbs="${s.id}">${icon("trash")}</button>`}</div></td></tr>`; }).join("")}
        </tbody></table></div>` : `<div class="flush-pad">${empty("Noch kein Backup-Server", state.localPBS ? "Der lokale PBS wird gerade eingebunden …" : "Auf dieser Maschine ist kein Proxmox Backup Server installiert. Einen vorhandenen PBS hinzufügen.", "", "server")}</div>`}
      </div>`;
    const pvePanel = `
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Verbundene Systeme</div><div class="actions"><button class="btn" type="button" data-add-pve>${icon("plus")} Proxmox VE hinzufügen</button></div></div>
        <p class="panel-intro">Ein Knoten genügt, auch bei einem Cluster: Die anderen Knoten findet die Appliance selbst und arbeitet über sie weiter, wenn dieser nicht antwortet. Darüber legt sie Sicherungsjobs an, startet Sicherungen und stellt wieder her.</p>
        ${state.clusters.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Name</th><th>Adresse</th><th>Status</th><th>Gäste</th><th></th></tr></thead><tbody>
        ${state.clusters.map((c) => { const x = cst[c.id] || {}; return `<tr>
          <td data-l="Name"><div class="t-main">${esc(c.name)}</div><div class="t-sub mono">${esc(c.token_id)}</div></td>
          <td data-l="Adresse"><span class="mono small">${esc(c.host)}:${c.port || 8006}</span>${(c.peers || []).length ? `<div class="t-sub" title="${esc(c.peers.map((p) => `${p.node}: ${p.host}`).join(", "))}">Ausweichen auf ${esc(c.peers.map((p) => p.node).join(", "))}</div>` : ""}</td>
          <td data-l="Status">${x.online && x.via ? pill(`Über ${x.via}`, "amber", true) + `<div class="t-sub">${esc(c.host)} antwortet nicht${x.via_why ? ": " + esc(x.via_why) : ""}</div>` : x.online ? pill("Online", "green", true) + `<div class="t-sub">PVE ${esc(x.version)} · ${x.nodes} Knoten</div>` : pill("Offline", "rose") + `<div class="t-sub">${esc(x.error || "")}</div>`}</td>
          <td data-l="Gäste">${x.online ? ((x.missing || []).length ? '<span class="bad small">keine Rechte</span>' : `${x.guests} ${x.not_backed_up ? `<div class="t-sub bad">${x.not_backed_up} ohne Job</div>` : ""}`) : "—"}</td>
          <td class="act"><div class="row-actions"><button class="btn gray sm" type="button" data-storages="${c.id}">${icon("database")} Backup-Speicher</button><button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit-pve="${c.id}">${icon("pencil")}</button><button class="ib red" type="button" title="Entfernen" aria-label="Entfernen" data-del-pve="${c.id}">${icon("trash")}</button></div></td></tr>`; }).join("")}
        </tbody></table></div>` : `<div class="flush-pad">${empty("Noch kein Proxmox VE verbunden", "Unten steht, wie du den API-Token anlegst.", "", "server")}</div>`}
        ${state.clusters.filter((c) => (cst[c.id]?.missing || []).length).map((c) => `<div class="flush-pad">${permCallout(c, cst[c.id].missing)}</div>`).join("")}
      </div>`;
    el.innerHTML = pageHead(page.title, page.sub) + (kind === "pve"
      ? pvePanel + `<div class="panel">
<div class="panel-head"><div class="panel-title">Token für Proxmox VE</div></div>
          <p class="panel-intro">In der Shell eines Proxmox-VE-Knotens (Weboberfläche → Knoten → Shell):</p>
          ${codeBlock("pveum user token add root@pam pk95 --privsep 0")}
          <p class="muted small mt">Zeigt Token-ID (<code>root@pam!pk95</code>) und Secret. Das Secret erscheint nur einmal.</p></div>`
      : pbsPanel + `<div class="panel">
<div class="panel-head"><div class="panel-title">Token für einen vorhandenen PBS</div></div>
          <p class="panel-intro">In der Shell des Backup-Servers:</p>
          ${codeBlock("proxmox-backup-manager user generate-token root@pam pk95\nproxmox-backup-manager acl update / Admin --auth-id 'root@pam!pk95'")}
          <p class="muted small mt">Für Freigaben am externen PBS zusätzlich den SSH-Schlüssel der Appliance eintragen:</p>
          ${codeBlock(`mkdir -p /root/.ssh && echo '${state.sshKey}' >> /root/.ssh/authorized_keys`)}</div>`);
    bindCopy(el);
    const addPBS = qs("[data-add-pbs]", el), addPVE = qs("[data-add-pve]", el);
    if (addPBS) addPBS.onclick = () => pbsForm(null, draw);
    if (addPVE) addPVE.onclick = () => pveForm(null, draw);
    qsa("[data-edit-pbs]", el).forEach((b) => b.onclick = () => pbsForm(state.servers.find((s) => s.id === b.dataset.editPbs), draw));
    qsa("[data-edit-pve]", el).forEach((b) => b.onclick = () => pveForm(state.clusters.find((s) => s.id === b.dataset.editPve), draw));
    qsa("[data-swcheck]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/pbs/${b.dataset.swcheck}/health`); await draw(); }, "Geprüft."));
    qsa("[data-reload]", el).forEach((b) => b.onclick = async () => {
      const ok = await confirmDialog({ title: "Dienste neu laden?", tone: "", ic: "refresh", button: "Neu laden",
        text: "proxmox-backup und proxmox-backup-proxy werden sanft neu geladen: Die installierte Version läuft danach, laufende Sicherungen und Kopien arbeiten im alten Prozess zu Ende. Die PBS-Oberfläche ist dabei wenige Sekunden nicht erreichbar." });
      if (ok) run(b, async () => { await POST(`/api/pbs/${b.dataset.reload}/reload`); await draw(); }, "Dienste neu geladen.");
    });
    qsa("[data-ssh]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const r = await POST(`/api/pbs/${b.dataset.ssh}/test-ssh`);
      toast("SSH funktioniert: " + r.output.split("\n")[0] + (r.missing.length ? ` – es fehlt: ${r.missing.join(", ")} (apt install nfs-common cifs-utils)` : ""), r.missing.length ? "error" : "ok");
    }));
    qsa("[data-del-pbs]", el).forEach((b) => b.onclick = async () => {
      const s = state.servers.find((x) => x.id === b.dataset.delPbs);
      if (await confirmDialog({ title: `${s.name} entfernen?`, text: "Die Verbindung wird gelöscht. Sicherungen und Einstellungen auf dem Server bleiben unverändert. Kopierjobs dieses Servers von anderen Backup-Servern funktionieren danach nicht mehr: ihre Lesezugänge dort nimmt die Appliance zurück.", button: "Entfernen" }))
        run(null, async () => { await DEL(`/api/pbs/${s.id}`); await draw(); }, "Verbindung entfernt.");
    });
    qsa("[data-del-pve]", el).forEach((b) => b.onclick = async () => {
      const s = state.clusters.find((x) => x.id === b.dataset.delPve);
      if (await confirmDialog({ title: `${s.name} entfernen?`, text: "Nur die Verbindung wird gelöscht. Sicherungsjobs und Speicher in Proxmox VE bleiben unverändert.", button: "Entfernen" }))
        run(null, async () => { await DEL(`/api/pve/${s.id}`); await draw(); }, "Verbindung entfernt.");
    });
    qsa("[data-storages]", el).forEach((b) => b.onclick = () => pveStoragesDialog(state.clusters.find((c) => c.id === b.dataset.storages)));
  };
  el.innerHTML = pageHead(page.title, "Lade …");
  await draw();
};
PAGES["/proxmox-ve"] = connPage("pve");
PAGES["/backup-server"] = connPage("pbs");
PAGES["/verbindungen"] = () => { history.replaceState({}, "", "/proxmox-ve"); render(); }; // old address: draw anew, menu included

// permCallout explains a PVE token without the needed rights, with the command that fixes it.
function permCallout(c, missing) {
  const user = c.token_id.split("!")[0];
  const cmds = (user !== "root@pam" ? `pveum acl modify / --users ${shq(user)} --roles Administrator\n` : "") + `pveum acl modify / --tokens ${shq(c.token_id)} --roles Administrator`;
  return `<div class="callout red" style="margin:0"><div class="ct"><div class="ch">${esc(c.name)}: dem API-Token fehlen Rechte</div>
    <div class="cb">Ohne sie sieht die Appliance keine VMs, Container und Sicherungsjobs. Fehlend: ${missing.map(esc).join(", ")}.<br>
    Ein Token mit „Privilege Separation“ hat nie mehr Rechte als sein Benutzer${user !== "root@pam" ? ` – deshalb braucht auch <code>${esc(user)}</code> die Rolle` : ""}. Auf einem Knoten von ${esc(c.name)} in der Shell ausführen:</div>
    <div class="mt">${codeBlock(cmds)}</div>
    <div class="cb mt">Kontrolle: <code>pveum user permissions ${esc(shq(c.token_id))} --path /</code> – danach diese Seite neu laden.</div></div></div>`;
}

function codeBlock(text) {
  return `<div class="code"><pre>${esc(text)}</pre><button class="ib" type="button" title="Kopieren" aria-label="Kopieren" data-copy="${esc(text)}">${icon("copy")}</button></div>`;
}
function bindCopy(root) {
  qsa("[data-copy]", root).forEach((b) => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast("Kopiert."); }
    catch (e) { toast("Kopieren nicht möglich – bitte markieren und kopieren.", "error"); }
  });
}

function probeButton(d, hostName, portName, fpName, defPort) {
  const btn = qs(`[data-fbtn="${fpName}"]`, d);
  if (!btn) return;
  btn.onclick = () => run(btn, async () => {
    const v = formValues(qs("form", d));
    showErrors(d, null);
    try {
      const r = await POST("/api/probe", { host: v[hostName], port: Number(v[portName]) || defPort });
      qs(`[name="${fpName}"]`, d).value = r.fingerprint;
      toast("Fingerabdruck abgerufen – bitte mit dem auf dem Server vergleichen.");
    } catch (e) { showErrors(d, e); }
  });
}

function pbsForm(s, done) {
  const edit = !!s;
  s = s || { port: 8007, ssh_user: "root", ssh_port: 22 };
  if (s.local) {
    return formDialog({ title: "Backup-Server dieser Appliance", ic: "server", text: "Läuft in dieser VM und ist mit einem eigenen Token verbunden. Für Proxmox VE zählt die Adresse, unter der die Appliance im Netz erreichbar ist.",
      fields: [{ name: "name", label: "Name", value: s.name, required: true }, { name: "public_host", label: "Adresse für Proxmox VE", value: s.public_host, hint: "IP oder Hostname dieser VM, z. B. 192.168.1.20", mono: true }],
      submit: async (v) => { await PUT(`/api/pbs/${s.id}`, v); toast("Gespeichert."); done(); } });
  }
  formDialog({
    title: edit ? `${s.name} bearbeiten` : "Backup-Server hinzufügen", ic: "server",
    text: "Ein vorhandener Proxmox Backup Server. Token mit der Rolle Admin auf / (siehe unten auf der Seite).",
    fields: [
      { name: "name", label: "Name", value: s.name, required: true, placeholder: "PBS Büro" },
      { name: "host", label: "Adresse", value: s.host, required: true, placeholder: "192.168.1.30", mono: true },
      { name: "port", label: "Port", type: "number", value: s.port || 8007 },
      { name: "auth_id", label: "Token-ID", value: s.auth_id, required: true, placeholder: "root@pam!pk95", mono: true },
      { name: "secret", label: "Secret", type: "password", value: "", required: !edit, placeholder: edit ? "unverändert" : "xxxxxxxx-xxxx-…", mono: true },
      { name: "fingerprint", label: "Fingerabdruck des Zertifikats", value: s.fingerprint, required: true, wide: true, mono: true, button: "Abrufen", hint: "Steht im PBS unter Dashboard → „Show Fingerprint“." },
      { name: "public_host", label: "Adresse für Proxmox VE (optional)", value: s.public_host, placeholder: "wie Adresse", mono: true, hint: "Nur nötig, wenn PVE den Server unter einer anderen Adresse erreicht." },
      { type: "html", name: "sshsep", wide: true, html: `<div class="section-title" style="margin-top:6px">SSH-Zugang (für NFS/SMB-Freigaben auf diesem PBS)</div><div class="hint">Schlüssel der Appliance auf dem PBS eintragen:</div>${codeBlock(`mkdir -p /root/.ssh && echo '${state.sshKey}' >> /root/.ssh/authorized_keys`)}` },
      { name: "ssh_enabled", label: "SSH verwenden", type: "checkbox", value: s.ssh_enabled, hint: "Der Hostschlüssel wird beim ersten Kontakt gemerkt." },
      { name: "ssh_host", label: "SSH-Adresse", value: s.ssh_host, placeholder: "wie Adresse", mono: true },
      { name: "ssh_port", label: "SSH-Port", type: "number", value: s.ssh_port || 22 },
      { name: "ssh_user", label: "SSH-Benutzer", value: s.ssh_user || "root", mono: true },
    ],
    onMount: (d) => { probeButton(d, "host", "port", "fingerprint", 8007); bindCopy(d); },
    submit: async (v) => {
      if (edit) await PUT(`/api/pbs/${s.id}`, v); else await POST("/api/pbs", v);
      toast(edit ? "Gespeichert." : "Backup-Server verbunden.");
      done();
    },
  });
}

function pveForm(s, done) {
  const edit = !!s;
  s = s || { port: 8006 };
  formDialog({
    title: edit ? `${s.name} bearbeiten` : "Proxmox VE hinzufügen", ic: "server",
    text: "Adresse eines Knotens und ein API-Token ohne Privilege Separation (oder mit der Rolle Administrator).",
    fields: [
      { name: "name", label: "Name", value: s.name, required: true, placeholder: "Cluster Zuhause" },
      { name: "host", label: "Adresse eines Knotens", value: s.host, required: true, placeholder: "192.168.1.10", mono: true },
      { name: "port", label: "Port", type: "number", value: s.port || 8006 },
      { name: "token_id", label: "Token-ID", value: s.token_id, required: true, placeholder: "root@pam!pk95", mono: true },
      { name: "secret", label: "Secret", type: "password", required: !edit, placeholder: edit ? "unverändert" : "xxxxxxxx-xxxx-…", mono: true },
      { name: "fingerprint", label: "Fingerabdruck des Zertifikats", value: s.fingerprint, required: true, wide: true, mono: true, button: "Abrufen", hint: "Steht in PVE unter Knoten → System → Zertifikate (pve-ssl.pem)." },
    ],
    onMount: (d) => probeButton(d, "host", "port", "fingerprint", 8006),
    submit: async (v) => {
      if (edit) await PUT(`/api/pve/${s.id}`, v); else await POST("/api/pve", v);
      toast(edit ? "Gespeichert." : "Proxmox VE verbunden.");
      done();
    },
  });
}

async function pveStoragesDialog(cl) {
  const d = openDialog(`${dlgHead({ ic: "database", title: `Backup-Speicher in ${esc(cl.name)}`, text: "PBS-Datastores, die Proxmox VE als Ziel für Sicherungen kennt. Beim Eintragen legt die Appliance auf dem Backup-Server einen eigenen Token an, der nur diesen Datastore benutzen darf." })}
    <div class="dlg-body" data-body><div class="flex"><span class="spinner"></span> Lade …</div></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-close>Schließen</button></div>`, "xwide");
  const body = qs("[data-body]", d);
  const draw = async () => {
    const [r, kr] = await Promise.all([GET(`/api/pve/${cl.id}/storages`), GET("/api/enckeys?usage=0")]);
    const pbs = r.storages.filter((s) => s.type === "pbs");
    const keyOpts = keyOptions(kr.keys);
    body.innerHTML = `${pbs.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Speicher</th><th>Ziel</th><th>Verschlüsselung</th><th>Benutzer</th><th></th></tr></thead><tbody>
      ${pbs.map((s) => `<tr><td data-l="Speicher"><div class="t-main">${esc(s.storage)} ${s.disable ? pill("aus") : ""}</div></td><td data-l="Ziel">${esc(s.pbs_name || s.server)} / <b>${esc(s.datastore)}</b>${s.namespace ? ` <span class="tag">ns ${esc(s.namespace)}</span>` : ""}</td>
        <td data-l="Verschlüsselung">${storageKeyCell(s["encryption-key"], s.key_name)}</td><td data-l="Benutzer" class="mono small">${esc(s.username)}</td>
        <td class="act"><button class="ib" type="button" title="Verschlüsselung" aria-label="Verschlüsselung von ${esc(s.storage)}" data-key="${esc(s.storage)}">${icon("lock")}</button><button class="ib red" type="button" title="Austragen" aria-label="Austragen" data-del="${esc(s.storage)}">${icon("trash")}</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">${icon("database")}<b>Noch kein PBS-Speicher</b><p>Unten einen Datastore eintragen.</p></div>`}
      <div class="section"><div class="section-title">Datastore eintragen</div><div class="form-error" hidden></div><form class="form-grid" novalidate data-add>
        ${field({ name: "pbs", label: "Backup-Server", type: "select", options: [["", "– wählen –"], ...state.servers.map((s) => [s.id, s.name])] })}
        ${field({ name: "store", label: "Datastore", type: "select", options: [["", "– zuerst Server wählen –"]] })}
        ${field({ name: "name", label: "Name in Proxmox VE (optional)", placeholder: "automatisch: pk95-<datastore>", mono: true })}
        ${field({ name: "namespace", label: "Namespace (optional)", placeholder: "leer = Wurzel", mono: true })}
        ${field({ name: "key", label: "Verschlüsselung", type: "select", value: kr.keys[0]?.id || "new", options: keyOpts, hint: KEY_HINT })}
        <div class="field wide"><div><button class="btn" type="submit">${icon("plus")} Eintragen</button></div></div></form></div>`;
    const form = qs("[data-add]", body);
    const sel = qs('[name="pbs"]', form);
    sel.onchange = async () => {
      const st = qs('[name="store"]', form);
      st.innerHTML = `<option value="">Lade …</option>`;
      if (!sel.value || !(await fillStores(st, sel.value, { fixedOnly: true, emptyText: "(kein Datastore)", loading: false }))) return;

    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = qs("button[type=submit]", form);
      try {
        btn.disabled = true; showErrors(body, null);
        const res = await POST(`/api/pve/${cl.id}/storages`, formValues(form));
        toast("In Proxmox VE eingetragen."); await draw();
        if (res.new_key) keyDialog(res.new_key, draw, true);
      } catch (err) { showErrors(body, err); } finally { btn.disabled = false; }
    };
    qsa("[data-key]", body).forEach((b) => b.onclick = () => {
      const st = pbs.find((x) => x.storage === b.dataset.key);
      storageKeyDialog({ cluster: cl.id, cluster_name: cl.name, storage: st.storage, key_fp: st["encryption-key"], key_id: st.key_id, state: !st["encryption-key"] ? "plain" : st.key_id ? "ok" : "missing" }, kr.keys, draw);
    });
    qsa("[data-del]", body).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: `Speicher ${b.dataset.del} austragen?`, text: "Proxmox VE kennt den Speicher danach nicht mehr; Sicherungsjobs mit diesem Ziel schlagen fehl. Die Sicherungen auf dem Backup-Server bleiben erhalten.", button: "Austragen" }))
        run(b, async () => { await DEL(`/api/pve/${cl.id}/storages/${enc(b.dataset.del)}`); await draw(); }, "Ausgetragen.");
    });
  };
  try { await draw(); } catch (e) { body.innerHTML = `<div class="form-error">${esc(e.message)}</div>`; }
}

// ---------- server picker ----------
function noServer(el, title) {
  el.innerHTML = pageHead(title) + empty("Kein Backup-Server verbunden", state.hasLocal ? "Unter Backup-Server den PBS dieser Appliance prüfen oder einen vorhandenen PBS hinzufügen." : "Diese Appliance hat keinen eigenen PBS. Unter Backup-Server einen vorhandenen PBS mit API-Token eintragen.", `<a class="btn" href="/backup-server" data-go>Backup-Server</a>`, "server");
}

// ---------- Datastores ----------
PAGES["/datastores"] = async (el, token) => {
  await loadConn();
  if (!state.servers.length) return noServer(el, "Datastores");
  // Links to one server (?server=…) jump to its block.
  const focus = new URLSearchParams(location.search).get("server");
  let jumped = false;
  let links = {}; // "server|store" → the Proxmox VE storages that point to it
  const linksOf = (srv, d) => links[srv.id + "|" + d.name] || [];
  // pveCell says whether Proxmox VE can back up onto a datastore, or offers to connect it.
  const pveCell = (srv, d) => {
    if (d.removable || !state.clusters.length) return ""; // USB disks: see Wechselplatten
    const l = linksOf(srv, d);
    const missing = state.clusters.filter((c) => !l.some((x) => x.cluster === c.id));
    const btn = missing.length && can("admin") ? `<button type="button" class="linkbtn" data-connect="${esc(d.name)}">${icon("link", "sm")} ${l.length ? "Mit weiterem Proxmox VE verbinden" : "Mit Proxmox VE verbinden"}</button>` : "";
    if (l.length) return `<div class="t-sub">In Proxmox VE: ${l.map((x) => `<b>${esc(x.storage)}</b>${state.clusters.length > 1 ? " (" + esc(x.cluster_name) + ")" : ""}${esc(nodesText(x.nodes))}${x.disable ? " – abgeschaltet" : ""}`).join(", ")}${btn ? " · " + btn : ""}</div>`;
    return `<div class="t-sub"><span class="warnc">Noch nicht in Proxmox VE</span> – Sicherungsjobs können ihn nicht nutzen.${btn ? " " + btn : ""}</div>`;
  };
  const section = ({ srv, list, s3, err }) => {
    if (err) return `<div data-srv="${esc(srv.id)}"><div class="panel"><div class="panel-head"><div class="panel-title">${esc(srv.name)}</div></div>${callout("red", "Nicht erreichbar", esc(err))}</div></div>`;
    // Damaged backups belong to this server: inside its block, under the title.
    const dmg = damageCallouts(list) ? `<div style="padding:0 16px">${damageCallouts(list)}</div>` : "";
    return `<div data-srv="${esc(srv.id)}">` +
      (list.length ? `<div class="panel flush"><div class="panel-head"><div class="panel-title">${esc(srv.name)}</div><div class="actions">${s3 ? `<button class="btn gray sm" type="button" data-s3>${icon("globe")} Cloud (S3)</button>` : ""}<button class="btn sm" type="button" data-add>${icon("plus")} Datastore anlegen</button></div></div>${dmg}<div class="table-wrap"><table class="resp"><thead><tr><th>Datastore</th><th style="min-width:180px">Belegung</th><th>Aufbewahrung</th><th>Zeitpläne</th><th></th></tr></thead><tbody>
      ${list.map((d) => {
        const mounted = d["mount-status"] !== "notmounted";
        return `<tr class="${mounted ? "" : "off"}">
        <td data-l="Datastore"><div class="t-main">${esc(d.name)} ${d.removable ? pill(mounted ? "USB eingehängt" : "USB ausgehängt", mounted ? "blue" : "") : ""} ${d.share ? pill("Freigabe", "blue") : ""} ${s3Of(d) ? pill("Cloud (S3)", "blue") : ""} ${d["maintenance-mode"] ? pill("Wartung", "amber") : ""}</div>
          ${s3Of(d) ? `<div class="t-sub">Bucket <b>${esc(s3Of(d).bucket)}</b> · S3-Ziel ${esc(s3Of(d).client)} · Cache <span class="mono">${esc(d.path)}</span></div>` : `<div class="t-sub mono">${esc(d.path)}</div>`}${d.comment ? `<div class="t-sub">${esc(d.comment)}</div>` : ""}${d.rotation ? `<div class="t-sub">Wechselplatte: ${esc(d.rotation)}</div>` : ""}${d.share ? `<div class="t-sub">auf „${esc(d.share)}“</div>` : ""}${pveCell(srv, d)}</td>
        <td data-l="Belegung">${d.total ? usageBar(d.used, d.total) + `<div class="t-sub">${fmtBytes(d.used)} von ${fmtBytes(d.total)}</div>` : `<span class="small muted">${esc(d.error || (mounted ? "—" : "Platte nicht eingehängt"))}</span>`}
          ${fcLine(d.forecast, d.name)}</td>
        <td data-l="Aufbewahrung" class="small">${d.prune ? esc(keepText(d.prune)) + `<div class="t-sub">${esc(d.prune.schedule)}${d.prune["last-run-state"] && d.prune["last-run-state"] !== "OK" ? ' · <span class="bad">' + esc(d.prune["last-run-state"]) + "</span>" : ""}</div>` : d.rotation ? '<span class="muted">über Wechselplatten-Satz</span>' : '<span class="muted">alles behalten</span>'}</td>
        <td data-l="Zeitpläne" class="small"><div>Freigeben: ${esc(d.gc_schedule || "—")}</div><div>Prüfen: ${esc(d.verify?.schedule || "—")}</div>${checkLine(d)}</td>
        <td class="act"><div class="row-actions">
          ${d.removable ? `<button class="btn gray sm" type="button" data-mount="${esc(d.name)}" data-on="${mounted ? 0 : 1}">${icon(mounted ? "eject" : "download")} ${mounted ? "Aushängen" : "Einhängen"}</button>` : ""}
          <button class="btn gray sm" type="button" data-snaps="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("archive")} Sicherungen</button>
          <button class="ib" type="button" title="Speicher jetzt freigeben (Garbage Collection)" aria-label="Speicher freigeben" data-act="gc" data-store="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("sparkles")}</button>
          <button class="ib" type="button" title="Jetzt prüfen (Verify)" aria-label="Prüfen" data-act="verify" data-store="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("shield")}</button>
          ${!d.removable && !s3Of(d) ? `<button class="ib" type="button" title="Wer belegt den Platz? (Platz je Gast)" aria-label="Platz je Gast in ${esc(d.name)}" data-space="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("chart")}</button>` : ""}
          <button class="ib" type="button" title="Namespaces" aria-label="Namespaces in ${esc(d.name)}" data-ns="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("folder")}</button>
          ${!d.removable && !s3Of(d) && can("admin") ? `<button class="ib" type="button" title="Datastore vergrößern" aria-label="Vergrößern" data-grow="${esc(d.name)}">${icon("expand")}</button>` : ""}
          <button class="ib" type="button" title="Aufbewahrung und Zeitpläne" aria-label="Einstellungen" data-edit="${esc(d.name)}">${icon("cog")}</button>
          <button class="ib red" type="button" title="Entfernen" aria-label="Entfernen" data-del="${esc(d.name)}">${icon("trash")}</button></div></td></tr>`; }).join("")}
      </tbody></table></div></div>` : `<div class="panel"><div class="panel-head"><div class="panel-title">${esc(srv.name)}</div><div class="actions">${s3 ? `<button class="btn gray sm" type="button" data-s3>${icon("globe")} Cloud (S3)</button>` : ""}</div></div>${empty("Noch kein Datastore", "Ein Datastore kann auf einer freien Platte der VM, auf einer NFS/SMB-Freigabe oder in einem Verzeichnis liegen. USB-Wechselplatten richtest du unter „Wechselplatten“ ein.", `<button class="btn" type="button" data-add2>${icon("plus")} Datastore anlegen</button>`, "database")}</div>`) +
      (s3 && s3.endpoints.length ? `<div class="panel"><div class="panel-head"><div class="panel-title">Cloud-Ziele (S3)</div></div>
        <div class="table-wrap"><table class="resp"><thead><tr><th>Ziel</th><th>Anbieter</th><th>Datastores</th><th>Upload</th><th></th></tr></thead><tbody>
        ${s3.endpoints.map((e) => `<tr><td data-l="Ziel"><div class="t-main mono">${esc(e.id)}</div><div class="t-sub mono">${esc(e.endpoint)}${e.region ? " · " + esc(e.region) : ""}</div></td><td data-l="Anbieter">${esc(e.provider)}</td>
          <td data-l="Datastores">${e.stores.length ? e.stores.map(esc).join(", ") : '<span class="muted small">noch keiner</span>'}</td>
          <td data-l="Upload" class="small">${e["rate-out"] ? "höchstens " + esc(rateLabel(e["rate-out"])) : '<span class="muted">unbegrenzt</span>'}</td>
          <td class="act"><button class="ib" type="button" title="Upload begrenzen" aria-label="Upload zu ${esc(e.id)} begrenzen" data-s3lim="${esc(e.id)}">${icon("signal")}</button><button class="ib red" type="button" title="S3-Ziel austragen" aria-label="S3-Ziel ${esc(e.id)} austragen" data-s3del="${esc(e.id)}" ${e.stores.length ? "disabled" : ""}>${icon("trash")}</button></td></tr>`).join("")}</tbody></table></div></div>` : "") + `</div>`;
  };
  const bind = (box, { srv, list, s3 }) => {
    const sid = srv.id;
    const add = () => datastoreCreate(srv, draw);
    qsa("[data-add], [data-add2]", box).forEach((b) => b.onclick = add);
    const s3b = qs("[data-s3]", box);
    if (s3b) s3b.onclick = () => s3Wizard(srv, s3, list, draw);
    qsa("[data-s3lim]", box).forEach((b) => b.onclick = () => {
      const e = s3.endpoints.find((x) => x.id === b.dataset.s3lim);
      formDialog({ title: `Upload zu ${e.id} begrenzen`, ic: "signal", cls: "",
        text: "Gilt für alles, was der Backup-Server in diesen Cloud-Speicher hochlädt – zu jeder Uhrzeit. Für die Uhrzeit: im Kopierjob „Spätestens fertig um“ setzen.",
        fields: [{ name: "rate_out", label: "Höchstens (MB/s)", type: "number", min: 0, value: e["rate-out"] ? rateMB(e["rate-out"]) : "", placeholder: "unbegrenzt", wide: true, hint: "Leer oder 0 = unbegrenzt. 10 MB/s ≈ 80 Mbit/s." }],
        submit: async (v) => { await PUT(`/api/pbs/${sid}/s3/${enc(e.id)}/limit`, { rate_out: Number(v.rate_out) || 0 }); toast("Gespeichert."); draw(); } });
    });
    qsa("[data-s3del]", box).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: `S3-Ziel ${b.dataset.s3del} austragen?`, text: "Der Backup-Server vergisst Adresse und Schlüssel. Die Daten im Bucket bleiben unverändert.", button: "Austragen" }))
        run(b, async () => { await DEL(`/api/pbs/${sid}/s3/${enc(b.dataset.s3del)}`); await draw(); }, "Ausgetragen.");
    });
    qsa("[data-act]", box).forEach((b) => b.onclick = () => run(b, async () => {
      const r = await POST(`/api/pbs/${sid}/datastores/${enc(b.dataset.store)}/${b.dataset.act}`);
      showTask("pbs:" + sid, r.upid, (b.dataset.act === "gc" ? "Speicher freigeben: " : "Prüfung: ") + b.dataset.store);
    }));
    qsa("[data-mount]", box).forEach((b) => b.onclick = () => run(b, async () => {
      const r = await POST(`/api/pbs/${sid}/datastores/${enc(b.dataset.mount)}/${b.dataset.on === "1" ? "mount" : "unmount"}`);
      showTask("pbs:" + sid, r.upid, (b.dataset.on === "1" ? "Einhängen: " : "Aushängen: ") + b.dataset.mount);
      setTimeout(draw, 2500);
    }));
    qsa("[data-snaps]", box).forEach((b) => b.onclick = () => snapshotsDialog(srv, b.dataset.snaps));
    qsa("[data-fc]", box).forEach((b) => b.onclick = () => forecastDialog(srv, list.find((d) => d.name === b.dataset.fc)));
    qsa("[data-edit]", box).forEach((b) => b.onclick = () => datastoreSettings(srv, list.find((d) => d.name === b.dataset.edit), draw));
    qsa("[data-grow]", box).forEach((b) => b.onclick = () => growDialog(srv, b.dataset.grow, draw, b));
    qsa("[data-space]", box).forEach((b) => b.onclick = () => spaceDialog(srv, b.dataset.space));
    qsa("[data-ns]", box).forEach((b) => b.onclick = () => namespacesDialog(srv, b.dataset.ns));
    qsa("[data-del]", box).forEach((b) => b.onclick = () => datastoreDelete(srv, b.dataset.del, draw, linksOf(srv, { name: b.dataset.del })));
    qsa("[data-connect]", box).forEach((b) => b.onclick = () => connectStoreDialog(srv, b.dataset.connect, linksOf(srv, { name: b.dataset.connect }), draw));
  };
  const draw = async () => {
    const [all, stores] = await Promise.all([Promise.all(state.servers.map(async (srv) => {
      try {
        const [r, s3] = await Promise.all([GET(`/api/pbs/${srv.id}/datastores`), GET(`/api/pbs/${srv.id}/s3`).catch(() => null)]);
        return { srv, list: r.datastores, s3 };
      } catch (e) { return { srv, err: e.message }; }
    })), Promise.all(state.clusters.map((c) => GET(`/api/pve/${c.id}/storages`).then((r) => ({ c, list: r.storages })).catch(() => ({ c, list: [] }))))]);
    if (token !== pageToken) return;
    links = {};
    for (const { c, list } of stores) {
      for (const st of list) {
        if (st.type !== "pbs" || !st.pbs_server) continue;
        (links[st.pbs_server + "|" + st.datastore] ||= []).push({ cluster: c.id, cluster_name: c.name, storage: st.storage, disable: !!st.disable, nodes: st.nodes ? st.nodes.split(",") : [] });
      }
    }
    el.innerHTML = pageHead("Datastores", `Speicherorte der Sicherungen ${state.servers.length > 1 ? "auf allen Backup-Servern" : `auf <b>${esc(state.servers[0].name)}</b>`}. Aufbewahrung, Prüfung und Speicherfreigabe laufen nach Zeitplan auf dem jeweiligen Backup-Server.`) +
      all.map(section).join("") +
      `<div class="callout"><div class="ct"><div class="ch">So funktioniert das Aufräumen</div><div class="cb">„Aufbewahrung“ entfernt alte Sicherungen nach Regeln (z. B. 7 tägliche, 4 wöchentliche). Den Platz gibt erst „Speicher freigeben“ (Garbage Collection) frei – deshalb läuft beides nach Zeitplan. „Prüfen“ liest die Sicherungen und erkennt beschädigte Daten.</div></div></div>`;
    all.forEach((x) => { const box = qs(`[data-srv="${CSS.escape(x.srv.id)}"]`, el); if (box && !x.err) bind(box, x); });
    if (!jumped && focus && all.length > 1) {
      jumped = true;
      const t = qs(`[data-srv="${CSS.escape(focus)}"]`, el);
      if (t) t.scrollIntoView({ block: "start" });
    }
  };
  el.innerHTML = pageHead("Datastores", "Lade …");
  await draw();
  every(30000, token, draw);
};

// ---------- Platzprognose ----------
function fcWhen(f) {
  if (!f.full_at) return "";
  const days = f.days_left;
  const ahead = days <= 0 ? "jetzt" : days < 60 ? `in ${days} ${days === 1 ? "Tag" : "Tagen"}` : `in ${Math.round(days / 30.4)} Monaten`;
  return `voll ca. ${new Date(f.full_at * 1000).toLocaleDateString("de-DE", days < 60 ? { day: "2-digit", month: "2-digit", year: "numeric" } : { month: "long", year: "numeric" })} (${ahead})`;
}
function fcLine(f, store) {
  if (!f || f.state === "unknown") return f && f.removable ? "" : `<div class="t-sub muted">Prognose ab zwei Wochen Verlauf</div>`;
  const tone = { critical: "rose", urgent: "amber", soon: "amber" }[f.state];
  const text = f.state === "stable" ? "wächst nicht" : fcWhen(f);
  return `<div class="t-sub fc-line">${tone ? pill(f.state === "soon" ? "bald voll" : "wird voll", tone) + " " : ""}<button type="button" class="linkbtn" data-fc="${esc(store)}">${icon("chart", "sm")} ${esc(text)}</button></div>`;
}
function perMonth(bytes) { return (bytes >= 0 ? "+" : "−") + fmtBytes(Math.abs(bytes) * 30.4) + " pro Monat"; }

// fcChart draws the usage history, the capacity and the projection until full (one series).
function fcChart(f) {
  const pts = f.points || [];
  if (pts.length < 2) return `<div class="empty">${icon("chart")}<b>Noch zu wenig Verlauf</b><p>Die Appliance merkt sich die Belegung täglich${f.removable ? ", wenn die Platte angesteckt ist" : ""}.</p></div>`;
  const W = 640, H = 220, L = 52, R = 12, T = 14, B = 26;
  const now = Date.now() / 1000;
  const t0 = pts[0][0];
  let t1 = Math.max(now, pts[pts.length - 1][0]) + 14 * 86400;
  if (f.full_at) t1 = Math.min(Math.max(t1, f.full_at + 7 * 86400), now + 400 * 86400);
  // an empty or unknown size must not divide by zero (NaN in every coordinate)
  const yMax = Math.max(f.total || 0, ...pts.map((p) => p[1] || 0)) * 1.06 || 1;
  const x = (t) => L + (t - t0) / (t1 - t0) * (W - L - R);
  const y = (v) => T + (1 - v / yMax) * (H - T - B);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join("");
  const last = pts[pts.length - 1];
  let proj = "";
  if (f.growth_day > 0 && f.state !== "stable") {
    const tEnd = f.full_at ? Math.min(f.full_at, t1) : t1;
    const vEnd = Math.min(f.total, last[1] + f.growth_day * (tEnd - last[0]) / 86400);
    proj = `<path class="fc-proj" d="M${x(last[0]).toFixed(1)} ${y(last[1]).toFixed(1)}L${x(tEnd).toFixed(1)} ${y(vEnd).toFixed(1)}"/>` +
      (f.full_at && f.full_at <= t1 ? `<circle class="fc-end" cx="${x(f.full_at).toFixed(1)}" cy="${y(f.total).toFixed(1)}" r="4"/>` : "");
  }
  const grid = [0, 0.5, 1].map((k) => { const v = f.total * k; return `<line class="fc-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="fc-ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(fmtBytes(v))}</text>`; }).join("");
  const fmtD = (t) => new Date(t * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
  const xl = [[t0, "start"], [now, "middle"], [t1, "end"]].map(([t, a]) => `<text class="fc-ax" x="${x(t).toFixed(1)}" y="${H - 6}" text-anchor="${a}">${a === "middle" ? "heute" : fmtD(t)}</text>`).join("");
  return `<div class="fc-chart" data-chart><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Belegung über die Zeit mit Prognose">
    ${grid}<line class="fc-cap" x1="${L}" x2="${W - R}" y1="${y(f.total).toFixed(1)}" y2="${y(f.total).toFixed(1)}"/>
    <text class="fc-ax" x="${L + 6}" y="${(y(f.total) - 5).toFixed(1)}">Kapazität ${esc(fmtBytes(f.total))}</text>
    <line class="fc-today" x1="${x(now).toFixed(1)}" x2="${x(now).toFixed(1)}" y1="${T}" y2="${H - B}"/>
    <path class="fc-used" d="${line}"/>${proj}${xl}
    <line class="fc-cross" data-cross x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="fc-dot" data-dot r="4" visibility="hidden"/>
  </svg><div class="fc-hover" data-hover hidden></div></div>`;
}
function bindFcChart(box, f) {
  const c = qs("[data-chart]", box);
  if (!c) return;
  const svg = qs("svg", c), cross = qs("[data-cross]", c), dot = qs("[data-dot]", c), hv = qs("[data-hover]", c);
  const pts = f.points;
  const W = 640, L = 52, R = 12;
  const xs = [...qs(".fc-used", c).getAttribute("d").matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  const hide = () => { cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); hv.hidden = true; };
  svg.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const vx = (e.clientX - r.left) / r.width * W;
    if (vx < L || vx > W - R) return hide();
    let i = 0;
    for (let k = 1; k < xs.length; k++) if (Math.abs(xs[k][0] - vx) < Math.abs(xs[i][0] - vx)) i = k;
    const [px, py] = xs[i];
    cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
    dot.setAttribute("cx", px); dot.setAttribute("cy", py); dot.setAttribute("visibility", "visible");
    hv.innerHTML = `<b>${new Date(pts[i][0] * 1000).toLocaleDateString("de-DE")}</b><br>${fmtBytes(pts[i][1])} von ${fmtBytes(pts[i][2])} (${pct(pts[i][1], pts[i][2])} %)`;
    hv.hidden = false;
    const left = px / W * r.width;
    hv.style.left = `${Math.min(Math.max(left - hv.offsetWidth / 2, 0), r.width - hv.offsetWidth)}px`;
  });
  svg.addEventListener("pointerleave", hide);
}

// spaceDialog shows which guests take the space of a datastore (after deduplication).
function spaceDialog(srv, store) {
  let timer = null;
  const dlg = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("chart")}</span><div class="grow"><div class="dlg-title">Wer belegt den Platz? ${esc(store)}</div><p class="dlg-text" data-sub>${esc(srv.name)}</p></div></div>
    <div class="dlg-body" data-body><div class="row flex"><span class="spinner"></span> Lade …</div></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-measure hidden>${icon("refresh")} Jetzt messen</button><button class="btn" type="button" data-close>Schließen</button></div>`, "xwide");
  dlg.addEventListener("close", () => clearTimeout(timer));
  const url = `/api/pbs/${enc(srv.id)}/datastores/${enc(store)}/space`;
  const kind = { vm: "VM", ct: "CT", host: "Host" };
  const growth = (g) => {
    if (!g.basis) return '<span class="muted">noch kein Verlauf</span>';
    if (Math.abs(g.growth30) < 64 * 1024 * 1024) return '<span class="muted">gleichbleibend</span>';
    const strong = g.share && g.growth30 > g.share * 0.1;
    return `<span class="${strong ? "bad" : ""}">${g.growth30 > 0 ? "+" : "−"}${fmtBytes(Math.abs(g.growth30))}</span>${g.basis < 30 ? `<div class="t-sub">aus ${g.basis} Tagen hochgerechnet</div>` : ""}`;
  };
  const draw = (s) => {
    const btn = qs("[data-measure]", dlg);
    btn.hidden = !s.shell || !can("operator");
    btn.disabled = s.running;
    qs("[data-sub]", dlg).innerHTML = `${esc(srv.name)}${s.measured ? ` · gemessen ${esc(fmtAgo(s.measured))}${s.duration ? ` in ${s.duration < 90 ? s.duration + " s" : Math.round(s.duration / 60) + " min"}` : ""}` : ""}`;
    const body = qs("[data-body]", dlg);
    const running = s.running ? `<div class="row flex"><span class="spinner"></span> Zählt die Daten aller Sicherungen – bei großen Datastores einige Minuten.</div>` : "";
    if (!s.shell) { body.innerHTML = callout("yellow", "Braucht den SSH-Zugang", `Die Appliance zählt dafür auf dem Backup-Server nach, welche Daten zu welchem Gast gehören. Unter <a href="/backup-server" data-go>Backup-Server</a> SSH für ${esc(srv.name)} einrichten.`); return; }
    if (!s.guests.length) {
      body.innerHTML = running || (s.error ? callout("red", "Messung fehlgeschlagen", esc(s.error)) : empty("Noch nicht gemessen", "Die Appliance misst einmal am Tag. „Jetzt messen“ zählt sofort nach.", "", "chart"));
      return;
    }
    const top = s.guests[0].share || 1;
    body.innerHTML = running + (s.error ? callout("yellow", "Letzte Messung fehlgeschlagen – angezeigt wird die davor", esc(s.error)) : "") +
      `<div class="table-wrap"><table class="resp"><thead><tr><th>Gast</th><th style="min-width:200px">Anteil am Datastore</th><th class="num">Frei beim Löschen</th><th class="num">Neueste Sicherung</th><th class="num">Stände</th><th>Wachstum 30 Tage</th></tr></thead><tbody>
      ${s.guests.map((g) => `<tr><td data-l="Gast"><div class="t-main">${pill(kind[g.type] || g.type)} <b>${esc(g.id)}</b> ${esc(g.type === "host" ? "" : g.name || "")}</div>${g.gone ? `<div class="t-sub">nicht mehr in Proxmox VE – alte Stände</div>` : ""}${g.ns ? `<div class="t-sub">Namespace ${esc(g.ns)}</div>` : ""}</td>
        <td data-l="Anteil"><div class="usage"><span class="track"><span class="fill" style="width:${Math.max(1, Math.round((g.share * 100) / top))}%"></span></span></div><div class="t-sub">${fmtBytes(g.share)} · ${pct(g.share, s.total)} %</div></td>
        <td data-l="Frei beim Löschen" class="num">${fmtBytes(g.exclusive)}</td>
        <td data-l="Neueste Sicherung" class="num">${g.logical ? fmtBytes(g.logical) : "—"}</td>
        <td data-l="Stände" class="num">${g.snapshots || "—"}</td>
        <td data-l="Wachstum">${growth(g)}</td></tr>`).join("")}
      <tr><td><b>Zusammen</b></td><td><b>${fmtBytes(s.total)}</b><div class="t-sub">${s.chunks.toLocaleString("de-DE")} Datenblöcke</div></td><td></td><td></td><td></td><td></td></tr></tbody></table></div>
      <p class="hint mt"><b>Anteil:</b> Daten, die mehrere Gäste gemeinsam haben (z. B. dasselbe Betriebssystem), zählen anteilig – alle Anteile zusammen ergeben den belegten Platz. <b>Frei beim Löschen:</b> Daten, die nur dieser Gast nutzt; frei werden sie, wenn alle seine Stände gelöscht sind und die Speicherfreigabe gelaufen ist. <b>Neueste Sicherung:</b> Größe vor Deduplizierung und Kompression.</p>`;
  };
  const load = async () => {
    try {
      const s = await GET(url);
      if (!dlg.open) return;
      draw(s);
      if (s.running) timer = setTimeout(load, 3000);
    } catch (e) { qs("[data-body]", dlg).innerHTML = callout("red", "Nicht geladen", esc(e.message)); }
  };
  qs("[data-measure]", dlg).onclick = (e) => run(e.currentTarget, async () => { draw(await POST(url)); clearTimeout(timer); timer = setTimeout(load, 1500); });
  load();
}

// namespacesDialog lists the namespaces of a datastore with their backups and who uses them;
// admins create new ones and delete those that are empty and unused (never backups).
function namespacesDialog(srv, store) {
  const admin = can("admin");
  const dlg = openDialog(`${dlgHead({ ic: "folder", title: `Namespaces: ${esc(store)}`, text: esc(srv.name) })}
    <div class="dlg-body" data-body><div class="row flex"><span class="spinner"></span> Lade …</div></div>
    <div class="dlg-foot">${admin ? `<button class="btn gray" type="button" data-new hidden>${icon("plus")} Namespace anlegen</button>` : ""}<span class="spacer"></span><button class="btn" type="button" data-close>Schließen</button></div>`, "xwide");
  const url = `/api/pbs/${enc(srv.id)}/datastores/${enc(store)}/namespaces`;
  let list = [];
  const depth = (ns) => (ns ? ns.split("/").length : 0);
  const draw = (r) => {
    const body = qs("[data-body]", dlg);
    const add = qs("[data-new]", dlg);
    if (add) add.hidden = !r.mounted;
    if (!r.mounted) { body.innerHTML = callout("yellow", "Platte nicht eingehängt", "Die Namespaces stehen auf der Platte. Zum Ansehen und Anlegen den Datastore zuerst einhängen."); return; }
    list = r.namespaces;
    body.innerHTML = (r.unknown?.length ? callout("yellow", "Nicht alles erreichbar – Löschen gesperrt", `Was diese Quellen benutzen, fehlt in der Liste: ${r.unknown.map(esc).join("; ")}.`) : "") +
      `<div class="table-wrap"><table class="resp"><thead><tr><th>Namespace</th><th class="num">Sicherungen</th><th class="num">Größe</th><th>Benutzt von</th>${admin ? "<th></th>" : ""}</tr></thead><tbody>
      ${list.map((n) => {
        const dp = depth(n.ns);
        const name = n.ns ? n.ns.split("/").pop() : "Wurzel";
        const quiet = n.ns && !n.deletable && !n.snapshots && !n.uses.length; // the reason is not visible otherwise
        return `<tr><td data-l="Namespace"><div style="padding-left:${Math.max(0, dp - 1) * 18}px"><div class="t-main">${n.ns ? `<span class="mono">${esc(name)}</span>` : "<b>Wurzel</b>"}</div>${dp > 1 ? `<div class="t-sub mono">${esc(n.ns)}</div>` : ""}</div></td>
          <td data-l="Sicherungen" class="num">${n.snapshots ? `${n.snapshots}<div class="t-sub">${n.groups} ${n.groups === 1 ? "Gast/Server" : "Gäste/Server"}</div>` : '<span class="muted">—</span>'}</td>
          <td data-l="Größe" class="num">${n.size ? fmtBytes(n.size) : '<span class="muted">—</span>'}</td>
          <td data-l="Benutzt von" class="small">${n.uses.length ? n.uses.map((u) => `<div>${esc(u.label)}</div>`).join("") : '<span class="muted">nichts</span>'}${quiet ? `<div class="t-sub">${esc(n.reason)}</div>` : ""}</td>
          ${admin ? `<td class="act">${n.ns ? `<button class="ib red" type="button" title="${esc(n.deletable ? "Löschen" : n.reason)}" aria-label="Namespace ${esc(n.ns)} löschen" data-del="${esc(n.ns)}" ${n.deletable ? "" : "disabled"}>${icon("trash")}</button>` : ""}</td>` : ""}</tr>`;
      }).join("")}</tbody></table></div>
      <p class="hint mt"><b>Sicherungen</b> und <b>Größe</b> zählen nur, was direkt in diesem Namespace liegt; die Größe ist die Summe der Sicherungen vor Deduplizierung. Löschen lässt sich nur ein Namespace, der leer ist (auch darunter) und den nichts benutzt – Sicherungen werden hier nie gelöscht.</p>`;
    qsa("[data-del]", body).forEach((b) => b.onclick = async () => {
      const ns = b.dataset.del;
      const kids = list.filter((n) => n.ns.startsWith(ns + "/")).length;
      if (!await confirmDialog({ title: `Namespace ${ns} löschen?`, text: `Er ist leer und wird von nichts benutzt${kids === 1 ? "; der leere Namespace darunter geht mit" : kids ? `; die ${kids} leeren Namespaces darunter gehen mit` : ""}. Sicherungen werden dabei nie gelöscht – liegt inzwischen doch eine darin, lehnt der Backup-Server ab.` })) return;
      run(b, async () => { await DEL(`${url}?ns=${enc(ns)}`); await load(); }, "Namespace gelöscht.");
    });
  };
  const load = async () => {
    try {
      const r = await GET(url);
      if (dlg.open) draw(r);
    } catch (e) { qs("[data-body]", dlg).innerHTML = callout("red", "Nicht geladen", esc(e.message)); }
  };
  const add = qs("[data-new]", dlg);
  if (add) add.onclick = () => formDialog({
    title: `Namespace in ${store} anlegen`, ic: "folder", button: "Anlegen", cls: "",
    text: "Proxmox VE, Linux-Server und Kopierjobs können danach in diesen Namespace sichern – getrennt von allem anderen im Datastore.",
    fields: [
      { name: "name", label: "Name", required: true, mono: true, wide: true, placeholder: "z. B. kunde-mueller", hint: "Buchstaben (ohne Umlaute), Ziffern und - . _ – höchstens 31 Zeichen, bis zu 7 Ebenen." },
      { name: "parent", label: "Liegt in", type: "select", wide: true, value: "", options: [["", "Wurzel"], ...list.filter((n) => n.ns && depth(n.ns) < 7 && n.ns !== "pk95-appliance" && !n.ns.startsWith("pk95-appliance/")).map((n) => [n.ns, n.ns])] },
    ],
    submit: async (v) => { const r = await POST(url, v); toast(`Namespace ${r.ns} angelegt.`); await load(); },
  });
  load();
}

function forecastDialog(srv, d) {
  const f = d.forecast;
  const state = { critical: ["Wird sehr bald voll", "rose"], urgent: ["Wird in wenigen Wochen voll", "amber"], soon: ["Wird in den nächsten Monaten voll", "amber"], ok: ["Reicht noch lange", "green"], stable: ["Wächst nicht", "green"], unknown: ["Noch keine Prognose", ""] }[f.state] || ["", ""];
  const rows = [["Belegt", `${fmtBytes(f.used)} von ${fmtBytes(f.total)} (${pct(f.used, f.total)} %)`]];
  if (f.basis_days) rows.push(["Wachstum", `${perMonth(f.growth_day)} <span class="muted small">(gemessen über ${f.basis_days} Tage)</span>`]);
  if (f.pct90_at && f.pct90_at * 1000 > Date.now()) rows.push(["90 % erreicht", new Date(f.pct90_at * 1000).toLocaleDateString("de-DE")]);
  if (f.full_at) rows.push(["Voll", esc(fcWhen(f).replace(/^voll ca\. /, "etwa "))]);
  if (f.removable) rows.push(["Messwerte", "nur an Tagen, an denen die Platte angesteckt war"]);
  const advice = d.advice || [];
  const dlg = openDialog(`${dlgHead({ ic: "chart", title: `Platzprognose: ${esc(d.name)}`, text: `${esc(srv.name)} · ${pill(state[0], state[1], true)}` })}
    <div class="dlg-body">${fcChart(f)}
      <table class="kv mt">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("")}</table>
      ${advice.length ? `<div class="section-title mt">Was hilft</div><ul class="fc-advice">${advice.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
      <p class="hint mt">Die Prognose verlängert das Wachstum der letzten ${f.removable ? "sechs Monate" : "zwei Monate"} gerade weiter. Neue Server, eine geänderte Aufbewahrung oder eine Speicherfreigabe ändern sie; sie wird täglich neu berechnet.</p></div>
    <div class="dlg-foot">${!f.removable && !s3Of(d) ? `<button class="btn gray" type="button" data-who>${icon("chart")} Wer belegt den Platz?</button>` : ""}<span class="spacer"></span><button class="btn" type="button" data-close>Schließen</button></div>`, "wide");
  const who = qs("[data-who]", dlg);
  if (who) who.onclick = () => { dlg.close(); spaceDialog(srv, d.name); };
  bindFcChart(dlg, f);
}

const retentionFields = (v = {}) => [
  { type: "html", wide: true, html: `<div class="section-title">Aufbewahrung</div><div class="hint">Leer oder 0 = diese Regel nicht verwenden. Ganz leer = nichts wird automatisch gelöscht.</div>` },
  { name: "keep_last", label: "Letzte", type: "number", min: 0, value: v["keep-last"] || "" },
  { name: "keep_daily", label: "Täglich", type: "number", min: 0, value: v["keep-daily"] || "" },
  { name: "keep_weekly", label: "Wöchentlich", type: "number", min: 0, value: v["keep-weekly"] || "" },
  { name: "keep_monthly", label: "Monatlich", type: "number", min: 0, value: v["keep-monthly"] || "" },
  { name: "keep_yearly", label: "Jährlich", type: "number", min: 0, value: v["keep-yearly"] || "" },
  { name: "prune_schedule", label: "Aufräumen um", value: v.schedule || "daily", mono: true, hint: "PBS-Zeitplan: daily, 03:00, sat 02:00 …" },
];

// ---------- Cloud (S3) ----------
function s3Of(d) {
  const b = d.backend || "";
  if (!b.includes("type=s3")) return null;
  const kv = Object.fromEntries(b.split(",").map((x) => x.split("=")));
  return { client: kv.client || "", bucket: kv.bucket || "" };
}

// s3Wizard: provider and keys → bucket → datastore with cache, retention and nightly copy.
function s3Wizard(srv, s3, stores, done) {
  const P = s3.providers;
  let prov = P[0], ep = null;
  const d = openDialog(`${dlgHead({ ic: "globe", title: "Cloud-Speicher (S3) anbinden", text: "Ein Datastore im Bucket eines S3-Anbieters, als Kopie außer Haus. Der Backup-Server legt die Daten dort ab und hält einen lokalen Cache. Anbieter berechnen Speicher, Abrufe und teils Übertragung – die Kosten im Blick behalten." })}
    <div class="dlg-body" data-step></div>`, "wide");
  d.dataset.busy = "1";
  const box = qs("[data-step]", d);
  const cancel = async () => { if (ep) { try { await DEL(`/api/pbs/${srv.id}/s3/${enc(ep.id)}`); } catch (e) { /* stays listed */ } } d.close(); };

  const step1 = () => {
    box.innerHTML = `<form novalidate class="wiz-form" data-f1><div class="form-error" hidden></div>
      ${field({ name: "provider", type: "radio", label: "Anbieter", value: prov.id, options: P.map((p) => [p.id, p.name, ""]) })}
      <div class="callout wiz-help" data-help></div>
      <div class="form-grid cols-2" data-pf></div>
      <div class="wiz-actions"><button class="btn gray" type="button" data-x>Abbrechen</button><button class="btn" type="submit">Weiter</button></div></form>`;
    const f = qs("[data-f1]", box);
    const fields = () => {
      qs("[data-help]", box).innerHTML = `<div class="ct"><div class="cb">${esc(prov.help)}</div></div>`;
      const fs = [];
      if (prov.custom) {
        fs.push({ name: "endpoint", label: "Adresse des S3-Servers", placeholder: "s3.example.org oder 192.168.1.20", mono: true, wide: true },
          { name: "port", label: "Port", type: "number", placeholder: "443" }, { name: "region", label: "Region (optional)", placeholder: "us-east-1", mono: true },
          { name: "path_style", type: "checkbox", label: "Bucket im Pfad (path style)", value: true, wide: true, hint: "Für MinIO, Ceph und die meisten eigenen Server richtig." },
          { name: "fingerprint", label: "Fingerabdruck (bei selbst signiertem Zertifikat)", mono: true, wide: true });
      } else if (prov.account) {
        fs.push({ name: "account", label: "Konto-ID", mono: true, wide: true, placeholder: "32 Zeichen" });
      } else {
        fs.push({ name: "region", label: "Region", type: "select", value: prov.region, options: prov.regions.map((r) => [r, r]), wide: true });
      }
      fs.push({ name: "access_key", label: "Access Key", mono: true, autocomplete: "off" }, { name: "secret_key", label: "Secret Key", type: "password", mono: true, autocomplete: "new-password" });
      qs("[data-pf]", box).innerHTML = fs.map(field).join("");
    };
    fields();
    qsa('[name="provider"]', f).forEach((x) => x.onchange = () => { prov = P.find((p) => p.id === x.value); fields(); });
    qs("[data-x]", f).onclick = cancel;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = qs('button[type="submit"]', f);
      const v = formValues(f);
      try {
        btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Prüfe Zugang …`; showErrors(f, null);
        ep = await POST(`/api/pbs/${srv.id}/s3`, { ...v, port: Number(v.port) || 0 });
        step2();
      } catch (err) { showErrors(f, err); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = "Weiter"; } }
    };
  };

  const step2 = () => {
    const fixed = stores.filter((x) => !x.removable && !s3Of(x));
    const free = s3.root_free;
    const freeHint = free >= 0 ? ` Auf der Systemplatte des Backup-Servers sind ${fmtBytes(free)} frei${free < 64 * 2 ** 30 ? " – das ist knapp; besser ein Verzeichnis auf einer eigenen Platte nehmen" : ""}.` : "";
    box.innerHTML = `<form novalidate class="wiz-form" data-f2><div class="form-error" hidden></div>
      <div class="callout green wiz-help"><div class="ct"><div class="ch">Zugang ${esc(ep.id)} funktioniert</div><div class="cb">${ep.buckets.length ? `${ep.buckets.length} ${ep.buckets.length === 1 ? "Bucket" : "Buckets"} gefunden.` : esc(ep.list_error || "Keine Buckets gefunden – den Namen eintippen oder zuerst beim Anbieter einen anlegen.")}</div></div></div>
      <div class="form-grid cols-2">
        ${ep.buckets.length ? field({ name: "bucket", label: "Bucket", type: "select", options: ep.buckets.map((b) => [b, b]) }) : field({ name: "bucket", label: "Bucket", mono: true, placeholder: "pbs-backup" })}
        ${field({ name: "name", label: "Name des Datastores", value: "cloud", mono: true, hint: "Steht im Bucket als Ordner – ein Bucket kann mehrere Datastores tragen." })}
        ${field({ name: "path", label: "Lokaler Cache", value: "/mnt/datastore/cloud-cache", mono: true, wide: true, hint: "Verzeichnis auf dem Backup-Server; empfohlen sind 64–128 GiB." + freeHint })}
        ${field({ name: "reuse", type: "checkbox", label: "Vorhandenen Cloud-Datastore übernehmen", wide: true, hint: "Nach einer Neuinstallation: gleicher Bucket und gleicher Name wie vorher, die Sicherungen darin bleiben." })}
      </div>
      <div class="section-title">Aufbewahrung in der Cloud</div>
      <div class="form-grid cols-3">
        ${field({ name: "keep_daily", label: "Täglich", type: "number", min: 0, value: 7 })}
        ${field({ name: "keep_weekly", label: "Wöchentlich", type: "number", min: 0, value: 4 })}
        ${field({ name: "keep_monthly", label: "Monatlich", type: "number", min: 0, value: 6 })}
      </div>
      ${fixed.length ? `<div class="section-title">Jede Nacht hineinkopieren</div>
      ${field({ name: "copy", type: "checkbox", label: "Kopierjob anlegen", value: true })}
      <div class="form-grid cols-3">
        ${field({ name: "source", label: "Aus Datastore", type: "select", options: fixed.map((x) => [x.name, x.name]) })}
        ${field({ name: "time", label: "Uhrzeit", value: "03:30", mono: true })}
        ${field({ name: "transfer_last", label: "Nur die neuesten (je Server)", type: "number", min: 0, value: 3 })}
      </div>
      <p class="hint" style="margin:0">„Nur die neuesten“: beim ersten Lauf nicht die ganze Geschichte hochladen; danach kommt jede neue Sicherung dazu. 0 = alle.</p>` : ""}
      <div class="wiz-actions"><button class="btn gray" type="button" data-back>${icon("back")} Zurück</button><span class="spacer"></span><button class="btn gray" type="button" data-x>Abbrechen</button><button class="btn" type="submit">Anlegen</button></div></form>`;
    const f = qs("[data-f2]", box);
    const nm = qs('[name="name"]', f), pa = qs('[name="path"]', f);
    let pathEdited = false;
    pa.oninput = () => { pathEdited = true; };
    nm.oninput = () => { if (!pathEdited) pa.value = `/mnt/datastore/${nm.value}-cache`; };
    qs("[data-x]", f).onclick = cancel;
    qs("[data-back]", f).onclick = async () => { const old = ep; ep = null; try { await DEL(`/api/pbs/${srv.id}/s3/${enc(old.id)}`); } catch (e) { /* ignore */ } step1(); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = qs('button[type="submit"]', f);
      const v = formValues(f);
      try {
        btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Lege an …`; showErrors(f, null);
        await POST(`/api/pbs/${srv.id}/datastores`, { name: v.name, kind: "s3", s3: ep.id, bucket: v.bucket, path: v.path, reuse: v.reuse,
          keep_daily: v.keep_daily, keep_weekly: v.keep_weekly, keep_monthly: v.keep_monthly, prune_schedule: "daily", gc_schedule: "daily" });
        let copied = false;
        if (v.copy && v.source) {
          try {
            await POST(`/api/pbs/${srv.id}/sync`, { store: v.name, source_server: srv.id, source_store: v.source, schedule: v.time, transfer_last: v.transfer_last, comment: "In die Cloud" });
            copied = true;
          } catch (err) { toastErr(err); }
        }
        ep = null;
        d.close();
        toast(copied ? `Datastore ${v.name} in der Cloud angelegt – jede Nacht um ${v.time} kommen die Sicherungen hinein.` : `Datastore ${v.name} in der Cloud angelegt.`);
        done();
      } catch (err) { showErrors(f, err); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = "Anlegen"; } }
    };
  };
  step1();
}

// keyOptions: the stored keys, a new one, or none (for a Proxmox VE storage).
const keyOptions = (keys) => [...keys.map((k) => [k.id, `${k.name} (${k.short.slice(0, 11)})`]), ["new", "Neuer Schlüssel"], ["", "Nicht verschlüsseln"]];
const KEY_HINT = "Proxmox VE verschlüsselt die Sicherungen, bevor sie den Knoten verlassen. Die Appliance verwahrt den Schlüssel.";

// pveTargets: one choice per Proxmox VE – the whole cluster, one of its nodes (a single host),
// or not at all. fillPVETargets adds the nodes, pickedPVE reads the choices back.
const pveTargets = (clusters) => clusters.map((c) => ({ name: "pve_" + c.id, label: c.name, type: "select", value: "all", wide: true, options: [["all", "Eintragen"], ["", "Nicht eintragen"]] }));
async function fillPVETargets(d, clusters) {
  await Promise.all(clusters.map(async (c) => {
    const sel = qs(`[name="pve_${CSS.escape(c.id)}"]`, d);
    let nodes = [];
    try { nodes = ((await GET(`/api/pve/${c.id}/storages`)).nodes || []).map((n) => n.node).sort(); } catch (e) { return; }
    if (!sel || nodes.length < 2) return;
    const cur = sel.value;
    sel.innerHTML = [["all", `Ganzer Cluster (${nodes.length} Knoten)`], ...nodes.map((n) => ["node:" + n, `Nur Knoten ${n}`]), ["", "Nicht eintragen"]]
      .map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`).join("");
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }));
}
const pickedPVE = (v) => state.clusters.filter((c) => v["pve_" + c.id]).map((c) => {
  const x = v["pve_" + c.id];
  return x.startsWith("node:") ? { cluster: c.id, nodes: [x.slice(5)] } : { cluster: c.id };
});
const withoutPVE = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith("pve_")));
const nodesText = (nodes) => nodes && nodes.length ? ` (nur ${nodes.join(", ")})` : "";
const storedText = (list) => list.map((x) => (state.clusters.length > 1 ? `${x.name} in ${x.cluster_name}` : x.name) + nodesText(x.nodes)).join(", ");

// clusterNS is the namespace of a Proxmox VE on a datastore several of them use (the same as
// clusterNamespace in internal/api/pve.go).
const clusterNS = (id) => ("pve-" + id.replace(/[^A-Za-z0-9._-]/g, "-").replace(/^[-.]+|[-.]+$/g, "")).slice(0, 31).replace(/[-.]+$/, "");
const SHARED_NS_HINT = "Nutzen mehrere Proxmox VE einen Datastore, bekommt jeder einen eigenen Namespace (pve-…): So kann keiner die Sicherungen der anderen lesen.";

// connectStoreDialog enters a datastore in one or more Proxmox VE as backup storage: name, token
// and rights come from the appliance, only the Proxmox VE and the encryption are asked.
async function connectStoreDialog(srv, store, links, done) {
  let keys = [];
  try { keys = (await GET("/api/enckeys?usage=0")).keys; } catch (e) { /* none stored */ }
  const free = state.clusters.filter((c) => !links.some((l) => l.cluster === c.id));
  if (!free.length) return;
  formDialog({
    title: `${store} mit Proxmox VE verbinden`, ic: "link", button: "Verbinden",
    text: `Danach kann Proxmox VE auf <b>${esc(srv.name)} / ${esc(store)}</b> sichern: Der Datastore steht bei den Sicherungsjobs als Ziel zur Auswahl. Die Appliance legt dafür auf dem Backup-Server einen eigenen Zugang an, der nur diesen Datastore benutzen darf.`,
    fields: [
      { type: "html", wide: true, html: `<span class="fl">Eintragen in</span><div class="hint">Je Proxmox VE: ganzer Cluster, nur ein Knoten (ein einzelner Host) oder gar nicht.</div>` },
      ...pveTargets(free),
      { name: "key", label: "Verschlüsselung", type: "select", value: keys[0]?.id || "new", options: keyOptions(keys), wide: true, hint: KEY_HINT + (free.length > 1 ? " Ein Schlüssel für alle gewählten Proxmox VE." : "") },
      { name: "own", label: "Name und Namespace selbst festlegen", type: "checkbox", wide: true, hint: `Sonst heißt der Speicher in Proxmox VE „pk95-${store}“. ${SHARED_NS_HINT}` },
      { name: "name", label: "Name in Proxmox VE", placeholder: `pk95-${store}`, mono: true },
      { name: "namespace", label: "Namespace (optional)", placeholder: "leer = Wurzel", mono: true, hint: "Ein eigener Namespace je Proxmox VE hält die Sicherungen getrennt; in der Wurzel liest ein Speicher alles, was dort liegt." },
    ],
    onMount: (d) => {
      const own = qs('[name="own"]', d);
      const show = () => ["name", "namespace"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = !own.checked; });
      own.onchange = show; show();
      fillPVETargets(d, free);
    },
    submit: async (v) => {
      const targets = pickedPVE(v);
      if (!targets.length) throw new Error("Mindestens ein Proxmox VE wählen.");
      // shared with another Proxmox VE: each one in a namespace of its own
      const shared = links.length > 0 || targets.length > 1;
      // one after the other: a new key is made with the first and used for the others
      let key = v.key, newKey = "";
      const okList = [], problems = [];
      for (const t of targets) {
        const cl = state.clusters.find((c) => c.id === t.cluster) || { name: t.cluster };
        try {
          const ns = v.own ? v.namespace : shared ? clusterNS(t.cluster) : "";
          const r = await POST(`/api/pve/${t.cluster}/storages`, { pbs: srv.id, store, key, nodes: t.nodes || [], name: v.own ? v.name : "", namespace: ns });
          okList.push({ name: r.name, cluster_name: cl.name, nodes: t.nodes });
          if (r.new_key) key = newKey = r.new_key;
        } catch (e) { problems.push(`${cl.name}: ${e.message}`); }
      }
      if (!okList.length) throw new Error(problems.join("; "));
      toast(`Verbunden: ${storedText(okList)}.`);
      if (problems.length) toastErr(new Error(`Nicht eingetragen – ${problems.join("; ")}`));
      done();
      if (newKey) setTimeout(() => keyDialog(newKey, done, true), 0);
    },
  });
}

function datastoreCreate(srv, done) {
  formDialog({
    title: "Datastore anlegen", ic: "database",
    text: `Auf <b>${esc(srv.name)}</b>.`,
    fields: [
      { name: "kind", type: "radio", label: "Wo sollen die Sicherungen liegen?", value: "disk", options: [
        ["disk", "Freie Platte", "Eine leere (virtuelle) Platte wird formatiert."],
        ["share", "NFS/SMB-Freigabe", "Auf einer unter „NFS & SMB“ eingerichteten Freigabe."],
        ["path", "Verzeichnis", "Ein Pfad auf einem vorhandenen Dateisystem."]] },
      { name: "name", label: "Name", required: true, placeholder: "backup", mono: true, hint: "Buchstaben, Ziffern, - und _" },
      { name: "disk", label: "Platte", type: "select", options: [["", "Lade …"]] },
      { name: "fs", label: "Dateisystem", type: "select", value: "ext4", options: [["ext4", "ext4"], ["xfs", "XFS"]] },
      { name: "share_id", label: "Freigabe", type: "select", options: [["", "Lade …"]] },
      { name: "path", label: "Pfad", placeholder: "/srv/backup", mono: true },
      { name: "gc_schedule", label: "Speicher freigeben um", value: "daily", mono: true, hint: "Garbage Collection, z. B. daily oder sun 06:00" },
      { name: "verify_schedule", label: "Prüfen um", value: "sat 04:00", mono: true, hint: "Leer = nicht automatisch prüfen" },
      ...retentionFields({ "keep-last": 3, "keep-daily": 14, "keep-weekly": 8, "keep-monthly": 12 }),
      ...(state.clusters.length && can("admin") ? [
        { type: "html", wide: true, html: `<div class="section-title">Gleich in Proxmox VE eintragen</div><div class="hint">Danach steht der Datastore dort bei den Sicherungsjobs als Ziel zur Auswahl.${state.clusters.length > 1 ? " " + SHARED_NS_HINT : ""}</div>` },
        ...pveTargets(state.clusters),
        { name: "key", label: "Verschlüsselung", type: "select", options: [["new", "Neuer Schlüssel"], ["", "Nicht verschlüsseln"]], hint: KEY_HINT + (state.clusters.length > 1 ? " Ein Schlüssel für alle gewählten Proxmox VE." : ""), wide: true },
      ] : []),
    ],
    button: "Anlegen",
    onMount: async (d) => {
      const show = () => {
        const k = formValues(qs("form", d)).kind;
        qs('[data-field="disk"]', d).hidden = k !== "disk";
        qs('[data-field="fs"]', d).hidden = k !== "disk";
        qs('[data-field="share_id"]', d).hidden = k !== "share";
        qs('[data-field="path"]', d).hidden = k !== "path";
      };
      qsa('[name="kind"]', d).forEach((r) => r.onchange = show);
      show();
      const cons = qsa('select[name^="pve_"]', d);
      if (cons.length) {
        const showCon = () => { qs('[data-field="key"]', d).hidden = !cons.some((c) => c.value); };
        cons.forEach((c) => c.addEventListener("change", showCon)); showCon();
        fillPVETargets(d, state.clusters);
        GET("/api/enckeys?usage=0").then((r) => {
          const sel = qs('[name="key"]', d);
          sel.innerHTML = keyOptions(r.keys).map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
        }).catch(() => {});
      }
      try {
        const [disks, sh] = await Promise.all([GET(`/api/pbs/${srv.id}/disks`), GET("/api/shares")]);
        const free = disks.disks.filter((x) => x.used === "unused");
        qs('[name="disk"]', d).innerHTML = free.length ? free.map((x) => `<option value="${esc(x.name)}">${esc(x.name)} – ${fmtBytes(x.size)} ${esc(x.vendor || "")} ${esc(x.model || "")} (${esc(x["disk-type"])})</option>`).join("") : `<option value="">Keine freie Platte – der VM in Proxmox eine Platte hinzufügen</option>`;
        const mine = sh.shares.filter((x) => x.server_id === srv.id && !x.store);
        qs('[name="share_id"]', d).innerHTML = mine.length ? mine.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.source)})${x.mounted ? "" : " – nicht eingehängt"}</option>`).join("") : `<option value="">Keine freie Freigabe – unter „NFS & SMB“ anlegen</option>`;
      } catch (e) { toastErr(e); }
    },
    submit: async (v) => {
      if (v.kind === "disk" && v.disk && !(await confirmDialog({ title: `Platte ${v.disk} formatieren?`, text: "Alle Daten auf der Platte gehen verloren.", button: "Formatieren" }))) return false;
      const r = await POST(`/api/pbs/${srv.id}/datastores`, { ...withoutPVE(v), connect: pickedPVE(v) });
      toast(r.storages ? `Datastore ${v.name} angelegt und eingetragen: ${storedText(r.storages)}.` : `Datastore ${v.name} angelegt.`);
      if (r.connect_errors) toastErr(new Error(`Nicht eingetragen – ${r.connect_errors.join("; ")}`));
      done();
      if (r.new_key) setTimeout(() => keyDialog(r.new_key, done, true), 0);
    },
  });
}

// growDialog enlarges a datastore on the virtual disk of a Backup Server VM.
async function growDialog(srv, store, done, btn) {
  const p = await run(btn, () => GET(`/api/pbs/${srv.id}/datastores/${enc(store)}/grow`));
  if (!p) return;
  if (p.problem) {
    const dlg = openDialog(`${dlgHead({ ic: "expand", title: `${esc(store)} vergrößern`, text: esc(p.problem) })}
      <div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" data-close>Schließen</button></div>`);
    return;
  }
  const GiB = 2 ** 30;
  const cur = Math.round(p.size / GiB), max = cur + Math.floor(p.free / GiB);
  const step = (f) => Math.min(max, Math.ceil(cur * f / 64) * 64);
  // Quick choices: +25 %, +50 %, double – capped by the free space, each size once.
  const quick = [];
  for (const [l, f] of [["+25 %", 1.25], ["+50 %", 1.5], ["doppelt", 2]]) {
    const n = step(f);
    if (n > cur && !quick.some((q) => q[1] === n)) quick.push([n === max && Math.ceil(cur * f / 64) * 64 > max ? "alles Freie" : l, n]);
  }
  const kv = [["Virtuelle Platte", `${esc(p.drive)} der VM ${p.vmid} „${esc(p.vm_name)}“ · ${esc(p.cluster_name)} / ${esc(p.node)}`],
    ["Größe jetzt", `${cur} GiB${p.fs_size ? ` · Datastore ${fmtBytes(p.fs_size)} (${esc(p.fs)} auf ${esc(p.device)})` : ""}`],
    ["Frei auf " + esc(p.storage), fmtBytes(p.free)]];
  formDialog({ title: `${store} vergrößern`, ic: "expand", button: p.pending ? "Nachziehen" : "Vergrößern",
    text: `Die Appliance vergrößert die virtuelle Platte in Proxmox VE und danach Partition und Dateisystem auf ${esc(srv.name)} – im laufenden Betrieb, Sicherungen laufen weiter. Verkleinern geht nicht.`,
    fields: [
      { type: "html", wide: true, html: `<table class="kv">${kv.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("")}</table>` +
        (p.pending ? `<div class="mt">${callout("yellow", "Die Platte ist schon größer als der Datastore", `Die Platte hat ${cur} GiB, der Datastore erst ${fmtBytes(p.fs_size)} – mit ${cur} GiB holt die Appliance Partition und Dateisystem nach.`)}</div>` : "") },
      { name: "size_gib", label: "Neue Größe der Platte (GiB)", type: "number", min: p.pending ? cur : cur + 1, max, value: p.pending ? cur : step(1.25), required: true,
        hint: `Bisher ${cur} GiB, höchstens ${max} GiB.` },
      { type: "html", name: "quick", wide: true, html: `<span class="fl">Schnellwahl</span><div class="flex" style="flex-wrap:wrap">${quick.map(([l, n]) => `<button class="btn gray sm" type="button" data-q="${n}">${l} · ${n} GiB</button>`).join("")}</div>` },
    ],
    onMount: (d) => qsa("[data-q]", d).forEach((b) => b.onclick = () => { qs('[name="size_gib"]', d).value = b.dataset.q; }),
    submit: async (v) => {
      const r = await POST(`/api/pbs/${srv.id}/datastores/${enc(store)}/grow`, { size_gib: Number(v.size_gib) });
      toast(`${store} hat jetzt ${fmtBytes(r.fs_size)}.`);
      done();
    } });
}

// damageCallouts lists the backups the last verification could not read back.
function damageCallouts(list) {
  return list.filter((d) => d.last_check?.state === "damaged").map((d) => {
    const x = d.last_check;
    const rows = x.damaged.map((b) => `<li><b>${b.type.toUpperCase()} ${esc(b.id)}${b.name ? " " + esc(b.name) : ""}</b> – ${b.time ? "Stand vom " + fmtTime(b.time, true) : "alle Stände"}${b.error ? `<div class="t-sub mono">${esc(b.error)}</div>` : ""}</li>`).join("");
    return `<div style="margin-bottom:16px">${callout("red", `Prüfung von ${d.name}: ${x.damaged.length} ${x.damaged.length === 1 ? "Sicherung ist" : "Sicherungen sind"} beschädigt`,
      `Aus diesen Ständen lässt sich nicht verlässlich wiederherstellen. Bei der nächsten Sicherung schickt Proxmox VE die fehlenden Daten neu – am besten die betroffenen Server jetzt sichern. Treten immer wieder neue Schäden auf, die Festplatten des Backup-Servers prüfen.<ul class="fc-advice">${rows}</ul>`,
      `<a class="btn gray sm" href="/sicherungen" data-go>${icon("download")} Server sichern</a>`)}</div>`;
  }).join("");
}

// checkLine says how the last verification of a datastore went.
function checkLine(d) {
  const x = d.last_check;
  if (x && x.state === "damaged") {
    const list = x.damaged.map((b) => `${b.type.toUpperCase()} ${b.id}${b.name ? " " + b.name : ""}${b.time ? " vom " + fmtTime(b.time, true) : " (alle Stände)"}`).join("\n");
    return `<div class="t-sub bad" title="${esc(list)}">${icon("warn", "sm")} ${x.damaged.length} beschädigt (${fmtAgo(x.end)})</div>`;
  }
  if (x) return `<div class="t-sub" title="${esc(x.vanished.join("\n"))}">zuletzt ohne Befund · ${x.vanished.length} ${x.vanished.length === 1 ? "Stand" : "Stände"} währenddessen aufgeräumt</div>`;
  const j = d.verify;
  if (j && j["last-run-endtime"]) return `<div class="t-sub">zuletzt ${j["last-run-state"] === "OK" ? "OK" : `<span class="bad">${esc(j["last-run-state"] || "")}</span>`} · ${fmtAgo(j["last-run-endtime"])}</div>`;
  return "";
}

function datastoreSettings(srv, d, done) {
  formDialog({
    title: `${d.name}: Aufbewahrung & Zeitpläne`, ic: "cog",
    fields: [
      { name: "comment", label: "Beschreibung", value: d.comment, wide: true },
      { name: "gc_schedule", label: "Speicher freigeben um", value: d.gc_schedule, mono: true, hint: "Leer = nie automatisch" },
      { name: "verify_schedule", label: "Prüfen um", value: d.verify?.schedule || "", mono: true, hint: "Leer = nie automatisch" },
      ...retentionFields(d.prune || { schedule: "daily" }),
    ],
    extra: `<div class="prune-prev" data-pp><div class="flex" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
      <div><div class="section-title">Vorschau</div><div class="hint">Was das Aufräumen mit diesen Werten behalten würde – der Backup-Server rechnet es durch, gelöscht wird nichts.</div></div>
      <button class="btn gray sm" type="button" data-pp-run>${icon("eye")} Vorschau berechnen</button></div><div data-pp-out></div></div>`,
    onMount: (dlg) => prunePreview(dlg, srv, d.name),
    submit: async (v) => { await PUT(`/api/pbs/${srv.id}/datastores/${enc(d.name)}`, v); toast("Gespeichert."); done(); },
  });
}

// prunePreview fills the preview of a datastore dialog: per guest which backups the cleanup
// with the entered retention would keep (green), delete (red) or leave protected (blue).
// Once shown, it follows changes of the numbers.
function prunePreview(dlg, srv, store) {
  const out = qs("[data-pp-out]", dlg), btn = qs("[data-pp-run]", dlg), form = qs("form", dlg);
  let shown = false, seq = 0, timer = null;
  const run = async () => {
    const v = formValues(form);
    const body = Object.fromEntries(["keep_last", "keep_daily", "keep_weekly", "keep_monthly", "keep_yearly"].map((k) => [k, +v[k] || 0]));
    const my = ++seq;
    btn.disabled = true;
    out.innerHTML = `<div class="flex small muted" style="margin-top:10px"><span class="spinner"></span> Der Backup-Server rechnet …</div>`;
    let r;
    try { r = await POST(`/api/pbs/${srv.id}/datastores/${enc(store)}/prune-preview`, body); }
    catch (e) { if (my === seq) { out.innerHTML = `<div class="form-error" style="margin-top:10px">${esc(e.message)}</div>`; btn.disabled = false; } return; }
    if (my !== seq) return;
    btn.disabled = false;
    shown = true;
    const none = !Object.values(body).some((x) => x > 0);
    const head = r.remove
      ? `<div class="pp-sum"><b>${r.keep + r.protected}</b> bleiben · <b class="bad">${r.remove}</b> ${r.remove === 1 ? "würde" : "würden"} gelöscht${r.protected ? ` · ${r.protected} geschützt` : ""}</div>
        <div class="hint">In den gelöschten Ständen stecken ${fmtBytes(r.remove_bytes)}. Frei wird davon nur, was keine andere Sicherung mehr nutzt – beim nächsten „Speicher freigeben“.</div>`
      : callout("green", none ? "Ohne Regel wird nichts gelöscht" : "Mit diesen Werten wird nichts gelöscht", none ? "Alle Stände bleiben, der Datastore wächst weiter." : `Alle ${r.keep + r.protected} Stände bleiben.`);
    const list = r.groups.slice(0, 40);
    out.innerHTML = `<div style="margin-top:10px">${head}</div>
      ${r.errors.length ? callout("yellow", "Nicht alles ließ sich durchrechnen", esc(r.errors.join(" · "))) : ""}
      ${r.remove ? `<div class="pp-list">${list.map((g) => `<div class="pp-row"><div class="pp-name"><b>${g.type === "ct" ? "CT" : g.type.toUpperCase()} ${esc(g.bid)}</b> ${esc(g.name || "")}
          <div class="t-sub">${g.ns ? `Namespace ${esc(g.ns)} · ` : ""}${g.keep + g.protected} bleiben${g.remove ? ` · <span class="bad">${g.remove} weg</span>` : ""}</div></div>
        <div class="run-strip pp-strip" aria-label="${g.keep + g.protected} bleiben, ${g.remove} weg">${g.items.map((it) => `<span class="run-sq ${it.protected ? "prot" : it.keep ? "ok" : "error"}" title="${fmtTime(it.time, true)} – ${it.protected ? "geschützt" : it.keep ? "bleibt" : "wird gelöscht"}"></span>`).join("")}</div></div>`).join("")}
        ${r.groups.length > list.length ? `<div class="small muted">… und ${r.groups.length - list.length} weitere</div>` : ""}</div>
        <div class="small muted pp-legend"><span class="run-sq ok"></span> bleibt <span class="run-sq error"></span> wird gelöscht <span class="run-sq prot"></span> geschützt · neueste links</div>` : ""}`;
  };
  btn.onclick = run;
  // after the first preview: follow the numbers
  form.addEventListener("input", (e) => {
    if (!shown || !/^keep_/.test(e.target.name || "")) return;
    clearTimeout(timer);
    timer = setTimeout(run, 600);
  });
}

async function datastoreDelete(srv, name, done, links = []) {
  const pveText = links.length
    ? ` Proxmox VE verliert den Zugang: ${links.length > 1 ? "die Speicher" : "der Speicher"} ${links.map((x) => x.storage + (state.clusters.length > 1 ? ` (${x.cluster_name})` : "")).join(", ")} ${links.length > 1 ? "werden" : "wird"} dort ausgetragen.`
    : " Zugänge von Proxmox VE auf diesen Datastore nimmt die Appliance zurück.";
  const d = openDialog(`<form method="dialog">${dlgHead({ ic: "trash", tone: "red", title: `Datastore ${esc(name)} entfernen?`, text: esc("Standard: Der Backup-Server vergisst den Datastore, die Dateien bleiben liegen und lassen sich später wieder einbinden." + pveText) })}
    <div class="dlg-body"><label class="check"><input type="checkbox" name="destroy"><span class="ct"><span><b>Auch alle Sicherungen darin löschen</b></span><small>Kann nicht rückgängig gemacht werden.</small></span></label>
    <div class="field" data-field="confirm" hidden><label class="fl" for="ds-confirm">Zur Bestätigung den Namen eintippen</label><input type="text" id="ds-confirm" name="confirm" class="mono" autocomplete="off"></div>
    <div class="field" data-field="pw" hidden><label class="fl" for="ds-pw">Und dein Passwort</label><input type="password" id="ds-pw" name="pw" autocomplete="current-password"><span class="err" data-err hidden></span></div></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-cancel>Abbrechen</button><button class="btn red" type="submit" data-ok>Entfernen</button></div></form>`);
  const cb = qs('[name="destroy"]', d);
  cb.onchange = () => { qs('[data-field="confirm"]', d).hidden = !cb.checked; qs('[data-field="pw"]', d).hidden = !cb.checked; };
  qs("[data-cancel]", d).onclick = () => d.close();
  qs("form", d).onsubmit = async (e) => {
    e.preventDefault();
    let hdr;
    if (cb.checked) {
      if (qs('[name="confirm"]', d).value !== name) { toast("Name stimmt nicht.", "error"); return; }
      // the backups go too: only with the password (a wrong one keeps the dialog open)
      const ok = qs("[data-ok]", d), err = qs("[data-err]", d);
      ok.disabled = true;
      try { hdr = confirmHeader((await POST("/api/account/confirm", { password: qs('[name="pw"]', d).value })).token); }
      catch (e2) { ok.disabled = false; err.hidden = false; err.textContent = e2.message; qs('[name="pw"]', d).select(); return; }
    }
    d.close();
    await run(null, async () => {
      const r = await DEL(`/api/pbs/${srv.id}/datastores/${enc(name)}${cb.checked ? "?destroy=1" : ""}`, hdr);
      if (r && r.problems && r.problems.length) toastErr(new Error(`Datastore entfernt, aber nicht alles erledigt: ${r.problems.join("; ")}`));
      done();
    }, "Datastore entfernt.");
  };
}

async function snapshotsDialog(srv, store) {
  const d = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("archive")}</span><div class="grow"><div class="dlg-title">Sicherungen in ${esc(store)}</div><p class="dlg-text">${esc(srv.name)}</p></div>
    <input type="search" placeholder="Filtern: ID, Typ …" data-filter style="max-width:220px"></div>
    <div class="dlg-body" data-body><div class="flex"><span class="spinner"></span> Lade …</div></div>
    <div class="dlg-foot"><span class="muted small" data-count></span><span class="spacer"></span><span data-delgroup></span><button class="btn gray" type="button" data-close>Schließen</button></div>`, "xwide");
  let snaps = [];
  const body = qs("[data-body]", d);
  const draw = () => {
    const f = qs("[data-filter]", d).value.trim().toLowerCase();
    const list = snaps.filter((s) => !f || `${s["backup-type"]}/${s["backup-id"]} ${s.ns || ""} ${s.comment || ""}`.toLowerCase().includes(f));
    qs("[data-count]", d).textContent = `${list.length} von ${snaps.length} Sicherungen`;
    // filtered down to one guest: offer to delete all of its backups
    const groups = [...new Set(list.map((s) => s["backup-type"] + "/" + s["backup-id"]))];
    const one = f && groups.length === 1 && can("admin") && groups[0].match(/^(vm|ct)\/(\d+)$/);
    qs("[data-delgroup]", d).innerHTML = one ? `<button class="btn red" type="button">${icon("trash")} Alle Sicherungen von ${one[1].toUpperCase()} ${esc(one[2])} …</button>` : "";
    if (one) qs("[data-delgroup] button", d).onclick = () => deleteGuestDialog(one[1], one[2], (list[0] || {}).comment || "", async () => {
      snaps = (await GET(`/api/pbs/${srv.id}/datastores/${enc(store)}/snapshots`)).snapshots; draw();
    });
    body.innerHTML = list.length ? `<div class="table-wrap" style="max-height:60dvh;overflow:auto"><table class="resp"><thead><tr><th>Gast</th><th>Zeitpunkt</th><th class="num">Größe</th><th>Geprüft</th><th></th></tr></thead><tbody>
      ${list.slice(0, 500).map((s) => `<tr><td data-l="Gast"><span class="tag mono">${esc(s["backup-type"])}</span> <b>${esc(s["backup-id"])}</b>${s.comment ? `<div class="t-sub">${esc(s.comment)}</div>` : ""}${s.ns ? `<div class="t-sub">Namespace ${esc(s.ns)}</div>` : ""}</td>
        <td data-l="Zeitpunkt" class="nowrap">${fmtTime(s["backup-time"], true)}</td><td class="num" data-l="Größe">${fmtBytes(s.size)}</td>
        <td data-l="Geprüft">${s.verification ? (s.verification.state === "ok" ? pill("OK", "green") : pill("Fehler", "rose")) : '<span class="muted small">nein</span>'} ${s.protected ? `<span class="pill blue" title="${s.auto_protected ? "Von der Appliance geschützt (Monats- oder Jahresstand)" : "Geschützt: wird weder aufgeräumt noch gelöscht"}">${icon("shield")}${s.auto_protected ? "auto-geschützt" : "geschützt"}</span>` : ""} ${keyPill(s.fingerprint)}</td>
        <td class="act"><button class="ib" type="button" title="${s.protected ? "Schutz aufheben" : "Schützen"}" aria-label="${s.protected ? "Schutz aufheben" : "Schützen"}" aria-pressed="${s.protected ? "true" : "false"}" data-prot="${esc(s["backup-type"])}|${esc(s["backup-id"])}|${s["backup-time"]}|${esc(s.ns || "")}">${icon("shield")}</button><button class="ib red" type="button" title="Löschen" aria-label="Löschen" data-del="${esc(s["backup-type"])}|${esc(s["backup-id"])}|${s["backup-time"]}|${esc(s.ns || "")}" ${s.protected ? "disabled" : ""}>${icon("trash")}</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">${icon("archive")}<b>Keine Sicherungen</b></div>`;
    qsa("[data-prot]", body).forEach((b) => b.onclick = async () => {
      const [t, id, time, ns] = b.dataset.prot.split("|");
      const sn = snaps.find((s) => s["backup-type"] === t && s["backup-id"] === id && s["backup-time"] === +time && (s.ns || "") === ns);
      const on = !sn.protected;
      if (!on && !(await confirmDialog({ title: `Schutz von ${t}/${id} vom ${fmtTime(+time, true)} aufheben?`, tone: "", ic: "shield", button: "Aufheben",
        text: (sn.auto_protected ? "Die Appliance hat diesen Stand als Monats- oder Jahresstand geschützt und schützt ihn danach nicht wieder. " : "") + "Ohne Schutz räumt die Aufbewahrung ihn irgendwann weg, und er lässt sich löschen." }))) return;
      await run(b, async () => {
        await PUT(`/api/pbs/${srv.id}/datastores/${enc(store)}/protected`, { ns, type: t, bid: id, time: +time, protected: on });
        sn.protected = on; sn.auto_protected = false; draw();
      }, on ? "Geschützt." : "Schutz aufgehoben.");
    });
    qsa("[data-del]", body).forEach((b) => b.onclick = async () => {
      const [t, id, time, ns] = b.dataset.del.split("|");
      const token = await askPassword({ title: `Sicherung ${t}/${id} vom ${fmtTime(+time, true)} löschen?`, text: "Das lässt sich nicht rückgängig machen. Der Platz wird beim nächsten „Speicher freigeben“ frei.", button: "Löschen" });
      if (!token) return;
      await run(b, async () => { await DEL(`/api/pbs/${srv.id}/datastores/${enc(store)}/snapshots?type=${enc(t)}&bid=${enc(id)}&time=${time}${ns ? "&ns=" + enc(ns) : ""}`, confirmHeader(token)); snaps = snaps.filter((s) => !((s.ns || "") === ns && s["backup-type"] === t && s["backup-id"] === id && s["backup-time"] === +time)); draw(); }, "Gelöscht.");
    });
  };
  qs("[data-filter]", d).oninput = draw;
  try { snaps = (await GET(`/api/pbs/${srv.id}/datastores/${enc(store)}/snapshots`)).snapshots; draw(); }
  catch (e) { body.innerHTML = `<div class="form-error">${esc(e.message)}</div>`; }
}

// ---------- Kopierjobs ----------
PAGES["/kopierjobs"] = async (el, token) => {
  await loadConn();
  if (!state.servers.length) return noServer(el, "Kopierjobs");
  // Links to one server (?server=…) jump to its block.
  const focus = new URLSearchParams(location.search).get("server");
  let jumped = false;
  const section = ({ srv, r, err }) => {
    if (err) return `<div data-srv="${esc(srv.id)}"><div class="panel"><div class="panel-head"><div class="panel-title">${esc(srv.name)}</div></div>${callout("red", "Nicht erreichbar", esc(err))}</div></div>`;
    const remotes = Object.fromEntries((r.remotes || []).map((x) => [x.name, x]));
    const jobs = r.jobs || [];
    return `<div data-srv="${esc(srv.id)}">` +
      (jobs.length ? `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">${esc(srv.name)}</div><div class="muted small">holt die Kopien zu sich</div></div><div class="actions"><button class="btn sm" type="button" data-add>${icon("plus")} Kopierjob anlegen</button></div></div><div class="table-wrap"><table class="resp"><thead><tr><th>Job</th><th>Von</th><th>Nach</th><th>Zeitplan</th><th>Letzter Lauf</th><th></th></tr></thead><tbody>
      ${jobs.map((j) => { const rot = j.id.startsWith("pk95r-"); const rem = j.remote ? remotes[j.remote] : null; return `<tr>
        <td data-l="Job"><div class="t-main">${esc(j.comment || j.id)}</div><div class="t-sub mono">${esc(j.id)}</div>${rot ? pill("Wechselplatte", "blue") : ""}</td>
        <td data-l="Von">${j.remote ? `<span class="small">${esc(rem ? (rem.comment || "").replace("PK95 ProxBackup: ", "") || rem.host : j.remote)}</span> / ` : ""}<b>${esc(j["remote-store"])}</b></td>
        <td data-l="Nach"><b>${esc(j.store)}</b>${j["transfer-last"] ? `<div class="t-sub">${esc(transferText(j["transfer-last"]))}</div>` : ""}</td>
        <td data-l="Zeitplan" class="small">${esc(j.schedule || (j["run-on-mount"] ? "beim Anstecken" : "von Hand"))}${j["next-run"] ? `<div class="t-sub">nächster: ${fmtTime(j["next-run"])}</div>` : ""}
          ${(r.windows || {})[j.id] ? `<div class="t-sub">spätestens fertig um ${esc(r.windows[j.id])}</div>` : ""}${j["rate-in"] ? `<div class="t-sub">höchstens ${esc(rateLabel(j["rate-in"]))}</div>` : ""}</td>
        <td data-l="Letzter Lauf">${j["last-run-upid"] && !j["last-run-endtime"] ? pill("Läuft", "blue", true, true) : j["last-run-endtime"] ? `${taskPill({ endtime: 1, status: j["last-run-state"] })}<div class="t-sub">${fmtTime(j["last-run-endtime"])}</div>` : '<span class="muted small">nie</span>'}</td>
        <td class="act"><div class="row-actions">${j["last-run-upid"] ? `<button class="ib gray" type="button" title="Protokoll" aria-label="Protokoll" data-log="${esc(j["last-run-upid"])}">${icon("terminal")}</button>` : ""}
          <button class="ib" type="button" title="Jetzt ausführen" aria-label="Jetzt ausführen" data-run="${esc(j.id)}">${icon("play")}</button>
          ${rot ? "" : `<button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${esc(j.id)}">${icon("pencil")}</button><button class="ib red" type="button" title="Löschen" aria-label="Löschen" data-del="${esc(j.id)}">${icon("trash")}</button>`}</div></td></tr>`; }).join("")}
      </tbody></table></div></div>` : `<div class="panel"><div class="panel-head"><div><div class="panel-title">${esc(srv.name)}</div><div class="muted small">holt die Kopien zu sich</div></div></div>${empty("Noch kein Kopierjob", "Zum Beispiel: Diese Appliance holt jede Nacht eine Kopie vom PBS im Büro – oder umgekehrt.", `<button class="btn" type="button" data-add2>${icon("plus")} Kopierjob anlegen</button>`, "sync")}</div>`) +
      `<div class="panel" data-traffic></div></div>`;
  };
  const bind = (box, { srv, r }) => {
    const sid = srv.id;
    const remotes = Object.fromEntries((r.remotes || []).map((x) => [x.name, x]));
    const jobs = r.jobs || [];
    qsa("[data-add], [data-add2]", box).forEach((b) => b.onclick = () => syncForm(srv, null, draw, remotes));
    qsa("[data-edit]", box).forEach((b) => b.onclick = () => syncForm(srv, jobs.find((j) => j.id === b.dataset.edit), draw, remotes, r.windows || {}));
    trafficPanel(qs("[data-traffic]", box), srv);
    qsa("[data-run]", box).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/pbs/${sid}/sync/${enc(b.dataset.run)}/run`); setTimeout(draw, 1500); }, "Kopierjob gestartet."));
    qsa("[data-log]", box).forEach((b) => b.onclick = () => showTask("pbs:" + sid, b.dataset.log, "Kopierjob"));
    qsa("[data-del]", box).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: `Kopierjob ${b.dataset.del} löschen?`, text: "Bereits kopierte Sicherungen bleiben erhalten.", button: "Löschen" }))
        run(b, async () => { await DEL(`/api/pbs/${sid}/sync/${enc(b.dataset.del)}`); await draw(); }, "Gelöscht.");
    });
  };
  const draw = async () => {
    const all = await Promise.all(state.servers.map(async (srv) => {
      try { return { srv, r: await GET(`/api/pbs/${srv.id}/sync`) }; } catch (e) { return { srv, err: e.message }; }
    }));
    if (token !== pageToken) return;
    el.innerHTML = pageHead("Kopierjobs", "Kopien zwischen Datastores, auch von einem anderen Backup-Server (z. B. Außer-Haus-Kopie). Ein Kopierjob läuft immer auf dem Ziel: Er holt die Sicherungen zu sich.") +
      all.map(section).join("");
    all.forEach((x) => { const box = qs(`[data-srv="${CSS.escape(x.srv.id)}"]`, el); if (box && !x.err) bind(box, x); });
    if (!jumped && focus && all.length > 1) {
      jumped = true;
      const t = qs(`[data-srv="${CSS.escape(focus)}"]`, el);
      if (t) t.scrollIntoView({ block: "start" });
    }
  };
  el.innerHTML = pageHead("Kopierjobs", "Lade …");
  await draw();
  every(15000, token, draw);
};

async function storesOf(serverId) {
  const r = await GET(`/api/pbs/${serverId}/datastores`);
  return r.datastores;
}

// sourceAddress is the default address under which other servers reach a Backup Server.
function sourceAddress(s) {
  if (!s) return "";
  if (s.local) return s.public_host || "";
  const h = s.public_host || s.host;
  return s.port && s.port !== 8007 ? `${h}:${s.port}` : h;
}

// ---------- Bandbreite ----------
// rateMB reads a Proxmox byte size ("20MB", "10 MiB", 10485760) as MB.
function rateMB(v) {
  const m = /^\s*([\d.]+)\s*([KMGT]?)(i?)B?\s*$/i.exec(String(v));
  if (!m) return "";
  const pow = { "": 0, K: 1, M: 2, G: 3, T: 4 }[m[2].toUpperCase()];
  const bytes = Number(m[1]) * (m[3] ? 1024 : 1000) ** pow;
  return Math.round(bytes / 1e6 * 10) / 10;
}
const rateLabel = (v) => `${String(rateMB(v)).replace(".", ",")} MB/s`;
const TC_DAYS = [["mon..fri", "Montag bis Freitag"], ["mon..sun", "Jeden Tag"], ["sat,sun", "Samstag und Sonntag"], ["always", "Immer"]];
const DAY_NAMES = { "mon..fri": "Mo–Fr", "mon..sun": "täglich", "sat,sun": "Sa–So" };

function tcWhen(r) {
  const tf = (r.timeframe || [])[0];
  if (!tf) return "immer";
  const [days, span] = tf.split(" ");
  return `${DAY_NAMES[days] || days} ${(span || "").replace("-", "–")} Uhr`;
}

async function trafficPanel(box, srv) {
  if (!box) return;
  let r;
  try { r = await GET(`/api/pbs/${srv.id}/traffic`); } catch (e) { box.remove(); return; }
  const all = (n) => (n || []).every((x) => x === "0.0.0.0/0" || x === "::/0");
  box.innerHTML = `<div class="panel-head"><div class="panel-title">Bandbreite <span class="muted" style="font-weight:500">· ${esc(srv.name)}</span></div><button class="btn gray sm" type="button" data-tcadd>${icon("plus")} Begrenzen</button></div>
    <p class="panel-intro">Damit tagsüber Leitung und Platten frei bleiben: Grenzen für alles, was dieser Backup-Server empfängt (Sicherungen von Proxmox VE, Kopien, die er holt) oder sendet (Kopien, die andere bei ihm abholen, Wiederherstellungen) – zu festen Zeiten oder immer, für alle oder bestimmte Adressen.</p>
    ${r.rules.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Wann</th><th>Für</th><th>Empfangen</th><th>Senden</th><th></th></tr></thead><tbody>
      ${r.rules.map((x) => `<tr><td data-l="Wann"><div class="t-main">${esc(tcWhen(x))}</div>${x.comment ? `<div class="t-sub">${esc(x.comment)}</div>` : ""}</td>
        <td data-l="Für" class="small">${all(x.network) ? "alle Adressen" : `<span class="mono">${(x.network || []).map(esc).join(", ")}</span>`}</td>
        <td data-l="Empfangen" class="small">${x["rate-in"] ? "höchstens " + esc(rateLabel(x["rate-in"])) : '<span class="muted">unbegrenzt</span>'}</td>
        <td data-l="Senden" class="small">${x["rate-out"] ? "höchstens " + esc(rateLabel(x["rate-out"])) : '<span class="muted">unbegrenzt</span>'}</td>
        <td class="act"><button class="ib" type="button" title="Bearbeiten" aria-label="Regel ${esc(x.name)} bearbeiten" data-tcedit="${esc(x.name)}">${icon("pencil")}</button><button class="ib red" type="button" title="Entfernen" aria-label="Regel ${esc(x.name)} entfernen" data-tcdel="${esc(x.name)}">${icon("trash")}</button></td></tr>`).join("")}</tbody></table></div>`
      : `<p class="muted small" style="margin:0">Keine Grenze – alles läuft so schnell wie möglich.</p>`}`;
  const reload = () => trafficPanel(box, srv);
  qs("[data-tcadd]", box).onclick = () => trafficForm(srv, null, reload);
  qsa("[data-tcedit]", box).forEach((b) => b.onclick = () => trafficForm(srv, r.rules.find((x) => x.name === b.dataset.tcedit), reload));
  qsa("[data-tcdel]", box).forEach((b) => b.onclick = async () => {
    if (await confirmDialog({ title: "Grenze entfernen?", text: "Danach läuft dieser Verkehr wieder ohne Begrenzung.", button: "Entfernen" }))
      run(b, async () => { await DEL(`/api/pbs/${srv.id}/traffic/${enc(b.dataset.tcdel)}`); reload(); }, "Entfernt.");
  });
}

function trafficForm(srv, rule, done) {
  const tf = (rule?.timeframe || [])[0] || "";
  const [days, span] = tf ? tf.split(" ") : [rule ? "always" : "mon..fri", "07:00-19:00"];
  const [from, to] = (span || "07:00-19:00").split("-");
  const all = !rule || (rule.network || []).every((x) => x === "0.0.0.0/0" || x === "::/0");
  formDialog({
    title: rule ? "Bandbreite ändern" : "Bandbreite begrenzen", ic: "signal", grid: "cols-2",
    text: `Gilt auf <b>${esc(srv.name)}</b>. 10 MB/s ≈ 80 Mbit/s – bei einem Anschluss mit 100 Mbit/s Upload lässt das tagsüber Platz für alles andere.`,
    fields: [
      { name: "days", label: "Wann", type: "select", value: TC_DAYS.some(([k]) => k === days) ? days : "mon..fri", options: TC_DAYS, wide: true },
      { name: "from", label: "von", value: from || "07:00", mono: true },
      { name: "to", label: "bis", value: to || "19:00", mono: true },
      { name: "rate_in", label: "Empfangen höchstens (MB/s)", type: "number", min: 0, value: rule?.["rate-in"] ? rateMB(rule["rate-in"]) : "", placeholder: "unbegrenzt", hint: "Sicherungen von Proxmox VE, Kopien, die dieser Server holt." },
      { name: "rate_out", label: "Senden höchstens (MB/s)", type: "number", min: 0, value: rule?.["rate-out"] ? rateMB(rule["rate-out"]) : "", placeholder: "unbegrenzt", hint: "Kopien, die andere hier abholen, Wiederherstellungen." },
      { name: "networks", label: "Nur für diese Adressen (optional)", value: all ? "" : (rule.network || []).join(", "), mono: true, wide: true, placeholder: "leer = alle, z. B. 10.20.0.5 oder 192.168.10.0/24" },
      { name: "comment", label: "Beschreibung", value: rule?.comment || "", wide: true, placeholder: "z. B. Tagsüber Leitung freihalten" },
    ],
    onMount: (d) => {
      const sel = qs('[name="days"]', d);
      const show = () => ["from", "to"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = sel.value === "always"; });
      sel.onchange = show; show();
    },
    submit: async (v) => {
      const body = { ...v, rate_in: Number(v.rate_in) || 0, rate_out: Number(v.rate_out) || 0 };
      if (rule) await PUT(`/api/pbs/${srv.id}/traffic/${enc(rule.name)}`, body); else await POST(`/api/pbs/${srv.id}/traffic`, body);
      toast("Gespeichert."); done();
    },
  });
}

function syncForm(srv, job, done, remotes = {}, windows = {}) {
  const edit = !!job;
  let srcServer = srv.id;
  if (job?.remote) {
    const m = state.servers.find((s) => "pk95-" + s.id === job.remote);
    if (m) srcServer = m.id;
  }
  // Address the target uses now (editing) or the default of the source.
  const remoteAddr = (sid) => {
    const r = remotes["pk95-" + sid];
    if (r && r.host) return r.port && r.port !== 8007 ? `${r.host}:${r.port}` : r.host;
    return sourceAddress(state.servers.find((s) => s.id === sid));
  };
  formDialog({
    title: edit ? "Kopierjob bearbeiten" : "Kopierjob anlegen", ic: "sync",
    text: `Ziel-Server: <b>${esc(srv.name)}</b> – die Kopie wird dorthin geholt.`,
    fields: [
      { name: "source_server", label: "Quelle: Backup-Server", type: "select", value: srcServer, options: state.servers.map((s) => [s.id, s.name]) },
      { name: "source_store", label: "Quelle: Datastore", type: "select", options: [["", "Lade …"]] },
      { type: "html", name: "conn_head", wide: true, html: `<div data-conn-head hidden><div class="section-title">Verbindung zwischen den Servern</div>
        <div class="hint">${esc(srv.name)} holt die Sicherungen bei <b data-src-name></b> ab. Dafür muss ${esc(srv.name)} die Quelle über das Netzwerk erreichen: <b>TCP-Port 8007 vom Ziel zur Quelle</b> – auch durch Firewall, Router oder VPN. Die Appliance legt auf der Quelle einen eigenen Zugang an, der nur lesen darf.</div></div>` },
      { name: "source_host", label: "Adresse der Quelle aus Sicht des Ziels", mono: true, wide: true, button: "Verbindung prüfen",
        hint: "IP oder Name, optional mit :Port – so, wie der Ziel-Server die Quelle erreicht (z. B. die öffentliche IP oder die VPN-Adresse)." },
      { type: "html", name: "conn_res", wide: true, html: `<div data-conn-res></div>` },
      { name: "store", label: "Ziel-Datastore", type: "select", options: [["", "Lade …"]] },
      { name: "schedule", label: "Zeitplan", value: job?.schedule ?? "daily", mono: true, hint: "z. B. daily, 03:00, mon..fri 23:00 – leer = nur von Hand" },
      { name: "transfer_last", label: "Was kopieren?", type: "select", value: job?.["transfer-last"] || 0, options: TRANSFER_OPTIONS, hint: "Pro VM bzw. Container." },
      { name: "window_end", label: "Spätestens fertig um", value: job ? windows[job.id] || "" : "", mono: true, placeholder: "06:30",
        hint: "Läuft die Kopie dann noch, hält die Appliance sie an; der nächste Lauf setzt fort. Leer = ohne Grenze." },
      { name: "rate_in", label: "Bandbreite höchstens (MB/s)", type: "number", min: 0, value: job?.["rate-in"] ? rateMB(job["rate-in"]) : "", placeholder: "unbegrenzt",
        hint: "Schont die Leitung, z. B. 10 MB/s ≈ 80 Mbit/s." },
      { name: "comment", label: "Beschreibung", value: job?.comment || "", placeholder: "z. B. Kopie ins Büro" },
      { name: "remove_vanished", label: "Am Ziel löschen, was an der Quelle gelöscht wurde", type: "checkbox", value: job?.["remove-vanished"], wide: true, hint: "Aus: Das Ziel behält auch ältere Sicherungen (eigene Aufbewahrung am Ziel einstellen)." },
    ],
    extraButtons: `<button class="btn gray" type="button" data-add-src>${icon("plus")} Backup-Server verbinden</button>`,
    onMount: async (d) => {
      const fill = (sel, sid, value) => fillStores(sel, sid, { value });
      const ss = qs('[name="source_server"]', d), host = qs('[name="source_host"]', d), res = qs("[data-conn-res]", d);
      const showConn = () => {
        const other = ss.value !== srv.id;
        qs("[data-conn-head]", d).hidden = !other;
        qs('[data-field="source_host"]', d).hidden = !other;
        qs("[data-src-name]", d).textContent = state.servers.find((s) => s.id === ss.value)?.name || "";
        res.innerHTML = "";
      };
      ss.onchange = () => { host.value = remoteAddr(ss.value); showConn(); fill(qs('[name="source_store"]', d), ss.value, ""); };
      host.value = remoteAddr(srcServer);
      showConn();
      const btn = qs('[data-fbtn="source_host"]', d);
      btn.onclick = () => run(btn, async () => {
        res.innerHTML = "";
        const r = await POST(`/api/pbs/${srv.id}/sync/check`, { source_server: ss.value, source_store: qs('[name="source_store"]', d).value, source_host: host.value });
        const src = state.servers.find((s) => s.id === ss.value)?.name || "die Quelle";
        res.innerHTML = r.ok
          ? callout("green", `${srv.name} erreicht ${src}`, `Unter ${esc(r.host)} angemeldet; sichtbar: ${r.stores.map(esc).join(", ") || "–"}.`)
          : callout("red", `${srv.name} erreicht ${src} nicht`, `${esc(r.hint || "")}<div class="t-sub mono" style="margin-top:6px">${esc(r.error || "")}</div>`);
      });
      qs("[data-add-src]", d).onclick = () => pbsForm(null, async () => {
        await loadConn();
        const cur = ss.value;
        ss.innerHTML = state.servers.map((s) => `<option value="${esc(s.id)}" ${s.id === cur ? "selected" : ""}>${esc(s.name)}</option>`).join("");
        toast("Backup-Server verbunden – jetzt als Quelle wählbar.");
      });
      await Promise.all([fill(qs('[name="source_store"]', d), srcServer, job?.["remote-store"]), fill(qs('[name="store"]', d), srv.id, job?.store)]);
    },
    submit: async (v) => {
      v.transfer_last = Number(v.transfer_last);
      v.rate_in = Number(v.rate_in) || 0;
      if (v.source_server === srv.id) v.source_host = "";
      if (edit) await PUT(`/api/pbs/${srv.id}/sync/${enc(job.id)}`, v); else await POST(`/api/pbs/${srv.id}/sync`, v);
      toast("Gespeichert."); done();
    },
  });
}

// ---------- NFS & SMB ----------
PAGES["/freigaben"] = async (el, token) => {
  await loadConn();
  const draw = async () => {
    const r = await GET("/api/shares");
    if (token !== pageToken) return;
    const list = r.shares;
    el.innerHTML = pageHead("NFS & SMB", "Netzwerkfreigaben (z. B. ein NAS), die auf einem Backup-Server eingehängt werden. Darauf legst du einen Datastore an – die Sicherungen landen dann auf dem NAS.",
      `<button class="btn" type="button" data-add>${icon("plus")} Freigabe hinzufügen</button>`) +
      (list.length ? `<div class="panel flush"><div class="table-wrap"><table class="resp"><thead><tr><th>Freigabe</th><th>Eingehängt auf</th><th>Status</th><th style="min-width:160px">Belegung</th><th>Datastore</th><th></th></tr></thead><tbody>
      ${list.map((s) => `<tr><td data-l="Freigabe"><div class="t-main">${esc(s.name)} <span class="tag">${s.type === "cifs" ? "SMB" : "NFS"}</span></div><div class="t-sub mono">${esc(s.source)}</div></td>
        <td data-l="Eingehängt auf"><div class="small">${esc(s.server_name || s.server_id)}</div><div class="t-sub mono">/mnt/pk95/${esc(s.id)}</div></td>
        <td data-l="Status">${s.mounted ? pill("Eingehängt", "green", true) : pill("Nicht eingehängt", "rose")}${s.error ? `<div class="t-sub bad">${esc(s.error)}</div>` : ""}</td>
        <td data-l="Belegung">${s.mounted ? usageBar(s.used, s.total) + `<div class="t-sub">${fmtBytes(s.avail)} frei</div>` : "—"}</td>
        <td data-l="Datastore">${s.store ? `<a href="/datastores?server=${esc(s.server_id)}" data-go><b>${esc(s.store)}</b></a>` : `<button class="btn gray sm" type="button" data-store="${esc(s.server_id)}">${icon("plus")} Datastore anlegen</button>`}</td>
        <td class="act"><div class="row-actions">
          <button class="btn gray sm" type="button" data-mount="${esc(s.id)}" data-on="${s.mounted ? 0 : 1}">${s.mounted ? "Aushängen" : "Einhängen"}</button>
          <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${esc(s.id)}">${icon("pencil")}</button>
          <button class="ib red" type="button" title="Entfernen" aria-label="Entfernen" data-del="${esc(s.id)}">${icon("trash")}</button></div></td></tr>`).join("")}
      </tbody></table></div></div>` : empty("Noch keine Freigabe", "Zum Beispiel ein Ordner auf einer Synology oder QNAP. Für den PBS in dieser Appliance klappt es sofort; für einen externen PBS braucht die Appliance dort SSH-Zugang.", `<button class="btn" type="button" data-add2>${icon("plus")} Freigabe hinzufügen</button>`, "folder")) +
      `<div class="grid"><div class="panel"><div class="panel-head"><div class="panel-title">NFS auf dem NAS</div></div><p class="muted" style="font-size:14px">Freigabe für die IP des Backup-Servers mit Lese-/Schreibrecht. PBS schreibt als Benutzer <code>backup</code> (UID 34): bei Synology „Keine Zuordnung“ bzw. <code>no_root_squash</code> wählen, sonst kann der Datastore nicht angelegt werden.</p></div>
       <div class="panel"><div class="panel-head"><div class="panel-title">SMB auf dem NAS</div></div><p class="muted" style="font-size:14px">Ein eigener Benutzer mit Schreibrecht auf den Ordner. Eingehängt wird mit SMB 3.0 und UID 34 (<code>backup</code>). NFS ist für PBS meist schneller und robuster als SMB.</p></div></div>`;
    qsa("[data-add], [data-add2]", el).forEach((b) => b.onclick = () => shareForm(null, draw));
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => shareForm(list.find((s) => s.id === b.dataset.edit), draw));
    qsa("[data-store]", el).forEach((b) => b.onclick = () => datastoreCreate(state.servers.find((s) => s.id === b.dataset.store), () => go("/datastores?server=" + b.dataset.store)));
    qsa("[data-mount]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/shares/${b.dataset.mount}/${b.dataset.on === "1" ? "mount" : "unmount"}`); await draw(); }, b.dataset.on === "1" ? "Eingehängt." : "Ausgehängt."));
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const s = list.find((x) => x.id === b.dataset.del);
      if (await confirmDialog({ title: `Freigabe ${s.name} entfernen?`, text: "Die Freigabe wird ausgehängt und nicht mehr beim Start eingebunden. Die Daten auf dem NAS bleiben erhalten.", button: "Entfernen" }))
        run(b, async () => { await DEL(`/api/shares/${s.id}`); await draw(); }, "Entfernt.");
    });
  };
  el.innerHTML = pageHead("NFS & SMB", "Lade …");
  await draw();
  every(30000, token, draw);
};

function shareForm(s, done) {
  const edit = !!s;
  s = s || { type: "nfs", server_id: state.servers.find((x) => x.local)?.id || state.servers[0]?.id };
  formDialog({
    title: edit ? `${s.name} bearbeiten` : "Freigabe hinzufügen", ic: "folder",
    fields: [
      { name: "type", type: "radio", label: "Art", value: s.type, options: [["nfs", "NFS", "Linux/NAS-Standard, empfohlen"], ["cifs", "SMB / CIFS", "Windows-Freigabe, NAS"]] },
      { name: "name", label: "Name", value: s.name, required: true, placeholder: "Synology NAS" },
      { name: "id", label: "Kennung", value: s.id, required: true, mono: true, placeholder: "nas", hint: "Kleinbuchstaben, Ziffern, _ – wird zu /mnt/pk95/<kennung>" },
      { name: "server_id", label: "Einhängen auf", type: "select", value: s.server_id, options: state.servers.map((x) => [x.id, x.name + (x.local || x.ssh_enabled ? "" : " (kein SSH)"), !(x.local || x.ssh_enabled)]) },
      { name: "source", label: "Quelle", value: s.source, required: true, mono: true, wide: true, placeholder: "192.168.1.5:/volume1/pbs" },
      { name: "username", label: "Benutzer", value: s.username, autocomplete: "off" },
      { name: "password", label: "Passwort", type: "password", placeholder: edit ? "unverändert" : "" },
      { name: "domain", label: "Domäne (optional)", value: s.domain },
      { name: "options", label: "Zusätzliche Optionen", value: s.options, mono: true, placeholder: "z. B. vers=4.1 oder vers=3.1.1", hint: "Werden an die Mount-Optionen angehängt." },
    ],
    extraButtons: `<button class="btn gray" type="button" data-test>${icon("check")} Verbindung testen</button>`,
    onMount: (d) => {
      const form = qs("form", d);
      if (edit) { qs('[name="id"]', d).readOnly = true; qs('[name="server_id"]', d).disabled = true; }
      const show = () => {
        const t = formValues(form).type;
        ["username", "password", "domain"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = t !== "cifs"; });
        qs('[name="source"]', d).placeholder = t === "cifs" ? "//nas.local/backup" : "192.168.1.5:/volume1/pbs";
      };
      qsa('[name="type"]', d).forEach((r) => r.onchange = show);
      show();
      const nm = qs('[name="name"]', d), idf = qs('[name="id"]', d);
      if (!edit) nm.oninput = () => { idf.value = nm.value.toLowerCase().replace(/[äöü]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue" })[c]).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 32); };
      const tb = qs("[data-test]", d);
      tb.onclick = () => run(tb, async () => {
        showErrors(d, null);
        const v = formValues(form);
        if (edit) { v.id = "t" + Date.now().toString(36); v.password = v.password || ""; v.server_id = s.server_id; }
        try { await POST("/api/shares/test" + (edit ? "?of=" + enc(s.id) : ""), v); toast("Verbindung klappt: eingehängt und beschreibbar."); }
        catch (e) { showErrors(d, e); }
      });
    },
    submit: async (v) => {
      if (edit) { v.server_id = s.server_id; await PUT(`/api/shares/${s.id}`, v); } else await POST("/api/shares", v);
      toast(edit ? "Gespeichert und neu eingehängt." : "Freigabe eingehängt.");
      done();
    },
  });
}

// ---------- Wechselplatten ----------
const DISK_STATE = {
  absent: ["Nicht angesteckt", ""], idle: ["Angesteckt", "blue"], running: ["Kopiert …", "blue"],
  ready: ["Fertig – abziehen", "green"], error: ["Fehler", "rose"],
};
const PHASE = { pruning: "räumt auf", gc: "gibt Speicher frei", unmounting: "hängt aus", mounting: "hängt ein", rebuilding: "wird neu aufgesetzt", verifying: "wird zurückgelesen" };

PAGES["/wechselplatten"] = async (el, token) => {
  await loadConn();
  // Polled every few seconds so plugging, pulling and ejecting show up at once; the page
  // is only drawn again when something changed (and once a minute for the times).
  let lastSig = "", lastDraw = 0;
  const draw = async (force = true) => {
    const [r, ar] = await Promise.all([GET("/api/rotations"), GET("/api/archives")]);
    if (token !== pageToken) return;
    const sig = JSON.stringify([r, ar]);
    if (!force && sig === lastSig && Date.now() - lastDraw < 60000) return;
    lastSig = sig; lastDraw = Date.now();
    const rots = r.rotations, archives = ar.archives;
    el.innerHTML = pageHead("Wechselplatten", "USB-Platten, die sich abwechseln: Eine steckt am Backup-Server und bekommt die Kopie, die andere liegt sicher außer Haus. Getauscht wird täglich oder wöchentlich.",
      `${state.hasLocal ? `<button class="btn gray" type="button" data-usb>${icon("usb")} USB an diese VM durchreichen</button>` : ""}<button class="btn gray" type="button" data-archive>${icon("archive")} Archiv-Sicherung</button><button class="btn" type="button" data-add>${icon("plus")} Satz anlegen</button>`) +
      (rots.length ? rots.map((x) => `
      <div class="panel">
        <div class="panel-head"><div><div class="panel-title">${esc(x.name)}</div>
          <div class="muted small">${x.mode === "direct" ? `<span class="pill blue">Direkt auf USB</span> ` : ""}${x.rhythm === "weekly" ? `Wechsel wöchentlich am ${["", ...DAY_LONG][x.swap_day]}` : "Wechsel täglich"}
          ${x.mode === "direct" ? `· <b>${esc(x.source_name || x.cluster)}</b> sichert ${x.guests ? "die Server " + esc(x.guests.split(",").join(", ")) : "alle VMs und Container"} täglich um ${esc(x.time)} direkt auf die angesteckte Platte · Platten an <b>${esc(x.server_name)}</b>
          · auf jeder Platte bleiben ${esc(diskKeepText(x))}` : `· Quelle <b>${esc(x.source_name)}</b> / ${esc(x.source_store)} · Platten an <b>${esc(x.server_name)}</b>
          · ${x.time ? "Kopie täglich um " + esc(x.time) : ""}${x.time && x.run_on_mount ? " und " : ""}${x.run_on_mount ? "beim Anstecken" : ""}
          · kopiert ${transferText(x.transfer_last)} je VM/CT${x.keep_last === 1 && !x.keep_daily && !x.keep_weekly && !x.keep_monthly ? ", auf der Platte bleibt nur die neueste" : ""}`}</div></div>
          <div class="actions"><button class="btn gray sm" type="button" data-plan="${x.id}">${icon("calendar")} Wechselplan</button><button class="btn gray sm" type="button" data-adddisk="${x.id}">${icon("plus")} Platte hinzufügen</button>
            <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${x.id}">${icon("pencil")}</button>
            <button class="ib red" type="button" title="Satz entfernen" aria-label="Satz entfernen" data-del="${x.id}">${icon("trash")}</button></div></div>
        ${x.error ? callout("red", "Backup-Server nicht erreichbar", esc(x.error)) : ""}
        ${x.overdue ? callout("yellow", `${x.mode === "direct" ? "Sicherung" : "Kopie"} überfällig`, `Letzte erfolgreiche ${x.mode === "direct" ? "Sicherung" : "Kopie"}: ${esc(fmtTime(x.last_copy, true))}.`) : ""}
        ${x.mode === "direct" && x.disks.length === 1 ? callout("yellow", "Nur eine Platte im Satz", "Jede Sicherung liegt nur auf dieser Platte. Geht sie kaputt oder verloren, sind alle Stände weg. Empfehlung: eine zweite Platte hinzufügen und im Wechsel außer Haus lagern.", `<button class="btn sm" type="button" data-adddisk="${x.id}">${icon("plus")} Platte hinzufügen</button>`) : ""}
        ${x.disks.filter((d) => d.damaged && !d.phase).map((d) => damageCallout(x, d)).join("")}
        ${!x.unmount_on_done && x.disks.length ? callout("yellow", "Platten bleiben nach der Kopie eingehängt",
          `Wer eine eingehängte Platte abzieht, riskiert Datenverlust auf der Platte. Empfehlung: „Nach der Kopie aushängen“ einschalten – dann kann jede fertige Platte gefahrlos gezogen werden.${x.disks.some((d) => d.unplugged_at) ? ` Zuletzt wurde eine Platte am ${esc(fmtTime(Math.max(...x.disks.map((d) => d.unplugged_at || 0))))} eingehängt abgezogen.` : ""}`,
          `<button class="btn sm" type="button" data-autounmount="${x.id}">Einschalten</button>`) : ""}
        ${planCallout(x)}
        ${foreignCallouts(x)}
        <div data-space="${x.id}">${x.disks.length ? spaceBlock(x, spaceCache[x.id]?.e) : ""}</div>
        ${(x.plan_today || x.plan_next) && !x.disks.some((d) => d.state === "ready") ? "" : callout(x.disks.some((d) => d.state === "ready") ? "green" : "", x.hint,
          `Nächster Wechsel: ${esc(x.next_swap || "—")} · Letzte ${x.mode === "direct" ? "Sicherung" : "Kopie"}: ${esc(fmtAgo(x.last_copy))}${x.unmount_on_done ? ` · Platten werden nach der ${x.mode === "direct" ? "Sicherung" : "Kopie"} ausgehängt` : ""}`, "", "mb16")}
        ${x.disks.length ? `<div class="table-wrap"><table class="resp disk-table"><thead><tr><th>Platte</th><th>Status</th><th>Letzte ${x.mode === "direct" ? "Sicherung" : "Kopie"}</th><th>Belegung</th><th>Zustand</th><th></th></tr></thead><tbody>${x.disks.map((d) => {
          const [l0, t] = DISK_STATE[d.state] || DISK_STATE.absent;
          const l = x.mode === "direct" && d.state === "running" ? "Sichert …" : l0;
          const cls = d.state === "ready" ? "ready" : d.state === "error" ? "error" : d.present ? "present" : "";
          const busy = d.running || !!d.phase;
          const problem = d.damaged || busy ? "" : d.last_fail > d.last_ok ? `${fmtTime(d.last_fail)} ${d.last_error || ""}` : d.partial ? `unvollständig, nicht gesichert: ${d.partial}` : d.error || "";
          return `<tr class="disk-row ${cls}">
            <td data-l="Platte"><div class="disk-cell"><span class="disk-ic">${icon("disk")}</span><div><div class="t-main">${esc(d.label)}${d.today ? ` <span class="today-tag">heute dran</span>` : ""}</div><div class="t-sub"><span class="mono">${esc(d.store)}</span>${d.plan ? ` · ${esc(d.plan)}` : ""}</div></div></div></td>
            <td data-l="Status">${d.orphan ? pill("Abgezogen ohne Aushängen", "amber", true) : d.damaged && !d.phase ? pill("Beschädigt", "rose", true) : pill(d.phase ? PHASE[d.phase] || d.phase : l, t, true, d.state === "running" || !!d.phase)}${d.verify_next && !d.phase && !d.damaged ? `<div class="t-sub">wird nach der nächsten Kopie zurückgelesen</div>` : ""}${d.stale ? `<div class="t-sub warnc"${d.stale_hint ? ` title="${esc("Lange nicht angesteckt: " + d.stale_hint)}"` : ""}>lange nicht angesteckt${d.stale_hint ? " " + icon("info", "sm") : ""}</div>` : ""}</td>
            <td data-l="${x.mode === "direct" ? "Letzte Sicherung" : "Letzte Kopie"}" class="nowrap">${d.last_ok ? `${esc(fmtAgo(d.last_ok))}<div class="t-sub">${esc(fmtTime(d.last_ok, true))}</div>` : '<span class="muted">noch keine</span>'}${problem ? `<div class="t-sub bad">${esc(problem)}</div>` : ""}</td>
            <td data-l="Belegung" class="bar-cell">${d.total ? usageBar(d.used, d.total) : '<span class="muted small">—</span>'}
              <div data-live="${esc(d.label)}" hidden><div class="flex small"><span class="grow" data-live-text></span><b class="mono" data-live-pct></b></div><div class="pbar"><span></span></div></div></td>
            <td data-l="Zustand">${healthCell(d.health)}</td>
            <td class="act"><div class="row-actions">
              ${d.present && !d.running && !d.phase ? `<button class="btn sm" type="button" title="${x.mode === "direct" ? "Jetzt auf diese Platte sichern" : "Jetzt kopieren"}" data-run="${x.id}|${d.key}">${icon("play")}<span class="lbl">${x.mode === "direct" ? "Sichern" : "Kopieren"}</span></button>` : ""}
              ${d.mounted && !d.running ? `<button class="btn gray sm" type="button" title="Aushängen – danach kann die Platte abgezogen werden" data-eject="${x.id}|${d.key}">${icon("eject")}<span class="lbl">Aushängen</span></button>` : ""}
              <button class="ib red" type="button" title="Aus dem Satz nehmen" aria-label="Aus dem Satz nehmen" data-rmdisk="${x.id}|${d.key}|${esc(d.label)}">${icon("x")}</button></div></td></tr>`; }).join("")}</tbody></table></div>` :
          empty("Noch keine Platte im Satz", "Platte anstecken und „Platte hinzufügen“ wählen. Für einen sinnvollen Wechsel mindestens zwei Platten.", `<button class="btn sm" type="button" data-adddisk="${x.id}">${icon("plus")} Platte hinzufügen</button>`, "disk")}
      </div>`).join("") :
      empty("Noch kein Wechselplatten-Satz", "Ein Satz sind zwei oder mehr USB-Platten (z. B. „Montag“ bis „Freitag“ oder „Woche A“ und „Woche B“). Jede Platte wird ein eigener Wechsel-Datastore; die Appliance kopiert die Sicherungen darauf, räumt auf, hängt die Platte aus und meldet, wann gewechselt werden kann.", `<button class="btn" type="button" data-add2>${icon("plus")} Satz anlegen</button>`, "disk")) +
      archivePanel(archives) +
      `<div class="${state.hasLocal ? "grid" : ""}"><div class="panel"><div class="panel-head"><div class="panel-title">So läuft ein Wechsel</div></div><ol class="steps">
        <li><span>${state.hasLocal ? "Platte anstecken – am Backup-Server oder (über USB-Durchreichung) an dieser VM." : "Platte am Backup-Server anstecken."}</span></li>
        <li><span>Der Backup-Server hängt sie ein, die Appliance startet die Kopie (sofort oder zur eingestellten Uhrzeit).</span></li>
        <li><span>Danach wird auf der Platte nach den Aufbewahrungsregeln aufgeräumt und sie wird ausgehängt.</span></li>
        <li><span>„Fertig – abziehen“ erscheint, optional kommt eine Benachrichtigung. Platte abziehen und außer Haus bringen.</span></li></ol></div>
       ${state.hasLocal ? `<div class="panel"><div class="panel-head"><div class="panel-title">Platte an dieser VM</div></div><p class="muted" style="font-size:14px">Steckt die Platte am Proxmox-Host, reicht die Appliance den <b>USB-Anschluss</b> an diese VM durch (nicht das Gerät). So erscheint jede Platte, die später in diesem Anschluss steckt, automatisch – ideal zum Wechseln. Voraussetzung: Proxmox VE ist unter „Proxmox VE“ eingetragen.</p>
        <div class="mt"><button class="btn gray" type="button" data-usb2>${icon("usb")} USB-Anschluss durchreichen</button></div></div>` : ""}</div>`;
    drawRunning();
    // Space per disk: estimated by the appliance, fetched once in a few minutes per set.
    for (const x of rots.filter((y) => y.disks.length)) {
      const c = spaceCache[x.id];
      if (c && Date.now() - c.at < 300000) continue;
      spaceCache[x.id] = { at: Date.now(), e: c?.e };
      GET(`/api/rotations/${x.id}/space`).then((e) => {
        spaceCache[x.id] = { at: Date.now(), e };
        const box = qs(`[data-space="${x.id}"]`, el);
        if (box && token === pageToken) { box.innerHTML = spaceBlock(x, e); bindSpace(box, rots, draw); }
      }).catch(() => {});
    }
    qsa("[data-space]", el).forEach((box) => bindSpace(box, rots, draw));
    qsa("[data-add], [data-add2]", el).forEach((b) => b.onclick = () => rotationForm(null, draw));
    qsa("[data-usb], [data-usb2]", el).forEach((b) => b.onclick = passthroughDialog);
    bindArchives(el, archives, draw);
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => rotationForm(rots.find((x) => x.id === b.dataset.edit), draw));
    qsa("[data-plan]", el).forEach((b) => b.onclick = () => planForm(rots.find((x) => x.id === b.dataset.plan), draw));
    qsa("[data-autounmount]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const x = rots.find((r1) => r1.id === b.dataset.autounmount);
      await PUT(`/api/rotations/${x.id}`, { ...x, unmount_on_done: true });
      await draw();
    }, "Platten werden jetzt nach jeder Kopie ausgehängt."));
    qsa("[data-rebuild]", el).forEach((b) => b.onclick = async () => {
      const [rid, k] = b.dataset.rebuild.split("|");
      const x = rots.find((r1) => r1.id === rid), d = x.disks.find((d1) => d1.key === k);
      const keeps = onlyNewest(x);
      const ok = await confirmDialog({ title: `„${d.label}“ neu aufsetzen?`, button: x.mode === "direct" ? "Formatieren und neu sichern" : "Formatieren und neu kopieren", ic: "refresh",
        text: x.mode === "direct" ? `Alles auf der Platte wird gelöscht und sie wird neu formatiert. Danach sichert ${esc(x.source_name)} sofort neu auf die Platte und die Appliance liest alles zurück, um zu prüfen, ob sie zuverlässig speichert. <b>Alle älteren Stände auf dieser Platte gehen dabei verloren</b> – es gibt sie nirgends sonst.`
          : `Alles auf der Platte wird gelöscht, sie wird neu formatiert und mit den Sicherungen von ${esc(x.source_name)} / ${esc(x.source_store)} neu befüllt. Danach liest die Appliance alles von der Platte zurück, um zu prüfen, ob sie zuverlässig speichert.${keeps ? "" : " <b>Ältere Stände, die nur auf dieser Platte liegen, gehen dabei verloren.</b>"}` });
      if (!ok) return;
      await run(b, async () => { await POST(`/api/rotations/${rid}/disks/${k}/rebuild`); setTimeout(draw, 1500); }, "Die Platte wird neu aufgesetzt – das dauert je nach Größe einige Minuten.");
    });
    qsa("[data-adddisk]", el).forEach((b) => b.onclick = () => addDiskForm(rots.find((x) => x.id === b.dataset.adddisk), draw));
    qsa("[data-adopt]", el).forEach((b) => b.onclick = async () => {
      const [rid, k, dev] = b.dataset.adopt.split("|");
      const x = rots.find((r1) => r1.id === rid), d = x.disks.find((d1) => d1.key === k), f = x.foreign.find((f1) => f1.name === dev);
      const ok = await confirmDialog({ title: `Als „${d.label}“ neu aufsetzen?`, button: "Formatieren und neu befüllen", ic: "refresh",
        text: `Alles auf <b>${esc(foreignName(f))}</b> (/dev/${esc(f.name)}, ${esc(fmtBytes(f.size))}${f.uuid ? `, Kennung ${esc(f.uuid.slice(0, 8))}…` : ""}) wird gelöscht. Die Platte wird als „${esc(d.label)}“ formatiert, ${x.mode === "direct" ? `${esc(x.source_name)} sichert sofort darauf` : `mit den Sicherungen von ${esc(x.source_name)} / ${esc(x.source_store)} neu befüllt`} und danach vollständig zurückgelesen.` });
      if (!ok) return;
      await run(b, async () => { await POST(`/api/rotations/${rid}/disks/${k}/adopt`, { disk: dev, serial: f.serial || "" }); setTimeout(draw, 1500); }, `„${d.label}“ wird neu aufgesetzt – das dauert je nach Größe einige Minuten.`);
    });
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const x = rots.find((y) => y.id === b.dataset.del);
      if (await confirmDialog({ title: `Satz „${x.name}“ entfernen?`, text: x.mode === "direct" ? "Der Sicherungsjob in Proxmox VE wird gelöscht – danach sichert niemand mehr auf diese Platten. Die Platten mit ihren Sicherungen und ihre Speicher in Proxmox VE (zum Wiederherstellen) bleiben erhalten." : "Die Kopierjobs werden gelöscht. Die Wechsel-Datastores und die Sicherungen auf den Platten bleiben erhalten.", button: "Entfernen" }))
        run(b, async () => { await DEL(`/api/rotations/${x.id}`); await draw(); }, "Entfernt.");
    });
    qsa("[data-run]", el).forEach((b) => b.onclick = () => { const [r1, k] = b.dataset.run.split("|"); run(b, async () => { await POST(`/api/rotations/${r1}/disks/${k}/run`); setTimeout(draw, 1500); }, rots.find((y) => y.id === r1)?.mode === "direct" ? "Sicherung gestartet." : "Kopie gestartet."); });
    qsa("[data-eject]", el).forEach((b) => b.onclick = () => run(b, async () => { const [r1, k] = b.dataset.eject.split("|"); await POST(`/api/rotations/${r1}/disks/${k}/eject`); await draw(); }, "Ausgehängt – die Platte kann abgezogen werden."));
    qsa("[data-rmdisk]", el).forEach((b) => b.onclick = async () => {
      const [r1, k, label] = b.dataset.rmdisk.split("|");
      const direct = rots.find((y) => y.id === r1)?.mode === "direct";
      if (await confirmDialog({ title: `${label} aus dem Satz nehmen?`, text: direct ? "Auf diese Platte wird nicht mehr gesichert. Datastore und Sicherungen auf der Platte bleiben erhalten." : "Der Kopierjob für diese Platte wird gelöscht. Datastore und Daten auf der Platte bleiben erhalten.", button: "Herausnehmen" }))
        run(b, async () => { await DEL(`/api/rotations/${r1}/disks/${k}`); await draw(); }, "Herausgenommen.");
    });
  };
  el.innerHTML = pageHead("Wechselplatten", "Lade …");
  await draw();
  every(3000, token, () => (document.hidden ? null : draw(false)));
};

const spaceCache = {};

// spaceText: one line on what one disk of a set needs.
function spaceText(e) {
  const parts = [`${e.guests} Server`, `je ${e.keep} ${e.keep === 1 ? "Stand" : "Stände"}${e.span_days ? ` über ${e.span_days} Tage` : ""}`,
    `Grundbestand ${fmtBytes(e.base)}`];
  if (e.per_day) parts.push(`Änderungen ca. ${fmtBytes(e.per_day)} am Tag`);
  return parts.join(" · ");
}

// spaceBlock: does one disk of the set hold what it is meant to hold?
function spaceBlock(x, e) {
  if (!e || !e.guests) return "";
  const rough = e.rough?.length ? `<div class="t-sub">Noch ohne Sicherungsprotokoll, mit der Größe ihrer Platten gerechnet (eher zu hoch): ${esc(e.rough.join(", "))}</div>` : "";
  const edit = can("admin") ? `<button class="btn sm" type="button" data-spaceedit="${x.id}">${icon("pencil")} Aufbewahrung ändern</button>` : "";
  if (e.fits === "no") {
    const fix = [e.suggest ? `Aufbewahrung auf <b>${esc(e.suggest)}</b> verringern` : "", e.min_disk ? `Platten mit mindestens <b>${esc(fmtDisk(e.min_disk))}</b> verwenden` : ""].filter(Boolean).join(" oder ");
    const head = e.keep_all ? `Nichts wird gelöscht – „${esc(e.label)}“ ist in etwa ${esc(fmtDays(e.lasts_days))} voll` : "Platten zu klein für die Aufbewahrung";
    return callout("yellow", head, `Auf jede Platte kommen voraussichtlich <b>${esc(fmtBytes(e.need))}</b> (mit 20 % Reserve), die kleinste („${esc(e.label)}“) hat ${esc(fmtBytes(e.smallest))}. ${fix ? "Abhilfe: " + fix + "." : ""}<div class="t-sub">${esc(spaceText(e))}</div>${rough}`, edit);
  }
  const verdict = e.fits === "yes" ? ` – kleinste Platte ${esc(fmtBytes(e.smallest))}, <span class="okc">passt</span>` : "";
  return `<div class="space-line"><span class="space-ic">${icon("disk", "sm")}</span><div>Platzbedarf je Platte: ca. <b>${esc(fmtBytes(e.need))}</b>${verdict}<div class="t-sub">${esc(spaceText(e))}${e.keep_all && e.lasts_days ? ` · nichts wird gelöscht: voll in etwa ${esc(fmtDays(e.lasts_days))}` : ""}</div>${rough}</div></div>`;
}

function bindSpace(box, rots, draw) {
  qsa("[data-spaceedit]", box).forEach((b) => b.onclick = () => rotationForm(rots.find((r1) => r1.id === b.dataset.spaceedit), draw));
}

// fmtDisk: a disk size as sold ("2 TB").
const fmtDisk = (n) => (n >= 1e12 ? `${String(+(n / 1e12).toFixed(1)).replace(".", ",")} TB` : `${Math.round(n / 1e9)} GB`);
const fmtDays = (d) => (d >= 60 ? `${Math.round(d / 30)} Monaten` : d >= 14 ? `${Math.round(d / 7)} Wochen` : `${d} Tagen`);

const foreignName = (f) => [f.vendor, f.model].filter(Boolean).join(" ").replace(/_/g, " ") || "Unbekannte Platte";

// foreignCallouts: disks plugged into the server of a set that belong to no datastore – a new
// disk to add, or a disk of the set whose datastore no longer matches it (take it over).
function foreignCallouts(x) {
  const away = x.disks.filter((d) => !d.present && !d.phase && !d.running);
  return (x.foreign || []).map((f) => {
    const what = `${esc(foreignName(f))} · ${esc(fmtBytes(f.size))} · /dev/${esc(f.name)}`;
    const adopt = can("admin") ? away.map((d) => `<button class="btn ${f.blank ? "gray " : ""}sm" type="button" data-adopt="${x.id}|${d.key}|${esc(f.name)}">${icon("refresh")} Als „${esc(d.label)}“ einrichten</button>`).join("") : "";
    if (f.blank) return callout("", `Neue Platte angesteckt an ${x.server_name}`, `${what} – noch leer. Als weitere Platte in den Satz aufnehmen oder als Ersatz für eine fehlende.`,
      `<button class="btn sm" type="button" data-adddisk="${x.id}">${icon("plus")} Platte hinzufügen</button>${adopt}`);
    return callout("yellow", `Platte angesteckt, die zu keinem Datastore gehört`,
      `${what}${f.uuid ? ` · Kennung <span class="mono">${esc(f.uuid.slice(0, 8))}…</span>` : ""}. ${esc(x.server_name)} hängt sie deshalb nicht ein. ` +
      (away.length ? `Ist es eine Platte dieses Satzes, passt ihr Datastore nicht mehr zu ihr (etwa nach Formatieren an einem anderen Rechner) – dann als die fehlende Platte neu einrichten. Alles auf ihr wird dabei gelöscht.` : `Alle Platten dieses Satzes sind da; gehört sie nicht dazu, einfach abziehen.`) +
      ` Trägt sie Sicherungen von anderswo, unten bei den Archiv-Platten „Fremde Platte einlesen“ wählen.`, adopt);
  }).join("");
}

const TRANSFER_OPTIONS = [[1, "Nur die neueste Sicherung"], [2, "Die neuesten 2"], [3, "Die neuesten 3"], [7, "Die neuesten 7"], [14, "Die neuesten 14"], [0, "Alle Sicherungen"]];
const transferText = (n) => (!n ? "alle Sicherungen" : n === 1 ? "nur die neueste Sicherung" : `die neuesten ${n} Sicherungen`);

// damageCallout recommends formatting a disk whose files cannot be read any more.
function damageCallout(x, d) {
  const src = `${x.source_name} / ${x.source_store}`;
  const plug = d.present ? "" : " <b>Dazu die Platte anstecken.</b>";
  const detail = `<div class="t-sub mono" style="margin-top:6px">${esc(d.damaged)}</div>`;
  const button = (label) => `<button class="btn red sm" type="button" data-rebuild="${x.id}|${d.key}" ${d.present ? "" : "disabled"}>${icon("refresh")} ${label}</button>`;
  if (x.mode === "direct" && !d.repair_failed) return callout("red", `„${d.label}“ ist beschädigt – Empfehlung: neu aufsetzen`,
    `Dateien auf der Platte lassen sich nicht mehr richtig lesen, deshalb schlägt die Sicherung fehl. Neu aufsetzen formatiert die Platte, sichert sofort neu und liest danach zur Kontrolle alles zurück. <b>Die älteren Stände auf dieser Platte gehen dabei verloren.</b>${plug}${detail}`,
    button("Neu aufsetzen"));
  if (d.repair_failed) return callout("red", `„${d.label}“ speichert nicht zuverlässig`,
    `Die Platte wurde neu aufgesetzt, beim Zurücklesen waren die Daten aber wieder fehlerhaft. Meist liegt das am USB-Gehäuse oder Kabel, seltener an der Platte. <b>Empfehlung:</b> Gehäuse bzw. Platte tauschen und danach erneut neu aufsetzen.${detail}`,
    button("Erneut neu aufsetzen"));
  return callout("red", `„${d.label}“ ist beschädigt – Empfehlung: neu aufsetzen`,
    `Dateien auf der Platte lassen sich nicht mehr richtig lesen, deshalb schlägt die Kopie fehl. Neu aufsetzen formatiert die Platte, kopiert alles neu von ${esc(src)} und liest es danach zur Kontrolle von der Platte zurück. Die Sicherungen auf dem Backup-Server bleiben unberührt.${plug}${detail}`,
    button("Neu aufsetzen"));
}

// planCallout says which disk is due today according to the swap plan.
function planCallout(x) {
  if (!x.plan_today && !x.plan_next) return "";
  const last = ` · Letzte Kopie: ${esc(fmtAgo(x.last_copy))}`;
  if (!x.plan_today) return callout("", "Heute ist laut Wechselplan keine Platte dran", `Als Nächstes: ${esc(x.plan_next)}${last}`, "", "mb16");
  const tone = x.plan_state === "ok" ? "green" : x.plan_late || x.check_plan ? "yellow" : "";
  const what = x.plan_state === "ok" ? "steckt" : x.plan_state === "swap" ? `angesteckt ist „${x.disks.filter((d) => d.present).map((d) => d.label).join("“, „")}“ – bitte tauschen` : "noch nicht angesteckt";
  return callout(tone, `Heute dran: „${x.plan_today}“ – ${what}`,
    `${x.plan_next ? "Danach: " + esc(x.plan_next) : ""}${last}${x.check_plan ? " · Eine falsche Platte wird gemeldet." : ""}`, "", "mb16");
}

const WEEK_OPTS = [["", "jede Woche"], ["1", "1. im Monat"], ["2", "2. im Monat"], ["3", "3. im Monat"], ["4", "4. im Monat"], ["5", "5. im Monat"], ["odd", "ungerade KW"], ["even", "gerade KW"], ["a", "abwechselnd A"], ["b", "abwechselnd B"]];

// planForm assigns the disks of a set to weekdays.
function planForm(x, done) {
  const row = (d) => `<tr data-key="${esc(d.key)}">
      <td><input type="text" class="plan-label" value="${esc(d.label)}" aria-label="Name der Platte" maxlength="40"></td>
      <td>${dayPick(d.days)}</td>
      <td><select class="plan-week" aria-label="Welche Woche">${WEEK_OPTS.map(([v, l]) => `<option value="${v}" ${(d.week || "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></td></tr>`;
  const n = x.disks.length;
  formDialog({
    title: `Wechselplan für ${x.name}`, ic: "calendar", button: "Speichern", cls: "xwide",
    text: "Welche Platte an welchem Tag dran ist. Maßgeblich ist der Tag, an dem kopiert wird. Für mehrere Platten am selben Wochentag (z. B. Freitag 1–5) die Woche wählen: „1. im Monat“ ist der erste Freitag des Monats. Zwei Platten, die sich jeden Tag abwechseln, bekommen dieselben Tage und „abwechselnd A“ bzw. „B“.",
    fields: [
      { type: "html", name: "plan", wide: true, html: `<div class="flex" style="margin-bottom:10px"><span class="small muted">Vorlage:</span>
          <button class="btn gray sm" type="button" data-tpl="row">Der Reihe nach Mo–Fr</button>
          ${n >= 2 ? `<button class="btn gray sm" type="button" data-tpl="alt">2 Platten abwechselnd</button>` : ""}
          ${n >= 5 ? `<button class="btn gray sm" type="button" data-tpl="fri">Mo–Do + ${n - 4} ${n - 4 === 1 ? "Freitag" : "Freitage"}</button>` : ""}
          <button class="btn gray sm" type="button" data-tpl="none">Leeren</button></div>
        <div class="table-wrap"><table class="plan-table"><thead><tr><th>Platte</th><th>Wochentage</th><th>Woche</th></tr></thead><tbody>${x.disks.map(row).join("")}</tbody></table></div>
        <div class="err" hidden></div>` },
      { name: "check_plan", label: "Melden, wenn die falsche Platte steckt", type: "checkbox", value: x.check_plan, wide: true,
        hint: "Beim Anstecken einer Platte, die heute nicht dran ist, und zur Kopierzeit, wenn die geplante Platte fehlt – je einmal am Tag per Mail, Telegram oder Push." },
    ],
    onMount: (d) => {
      const rows = qsa("tbody tr", d);
      const setRow = (tr, days, week, label) => {
        qsa('input[type="checkbox"]', tr).forEach((c) => { c.checked = days.includes(+c.value); });
        qs(".plan-week", tr).value = week;
        if (label) qs(".plan-label", tr).value = label;
      };
      qsa("[data-tpl]", d).forEach((b) => b.onclick = () => {
        const t = b.dataset.tpl;
        rows.forEach((tr, i) => {
          if (t === "none") return setRow(tr, [], "");
          if (t === "row") return setRow(tr, i < 5 ? [i + 1] : [], "", i < 5 ? DAY_LONG[i] : "");
          if (t === "alt") return setRow(tr, i < 2 ? [1, 2, 3, 4, 5] : [], i < 2 ? "ab"[i] : "");
          if (i < 4) return setRow(tr, [i + 1], "", DAY_LONG[i]);
          const k = i - 3;
          setRow(tr, k <= 5 ? [5] : [], k <= 5 ? String(k) : "", k <= 5 ? "Freitag " + k : "");
        });
      });
    },
    submit: async (v, d) => {
      const disks = qsa("tbody tr", d).map((tr) => ({ key: tr.dataset.key, label: qs(".plan-label", tr).value.trim(),
        days: pickedDays(tr), week: qs(".plan-week", tr).value }));
      await PUT(`/api/rotations/${x.id}/plan`, { check_plan: v.check_plan, disks });
      toast("Wechselplan gespeichert.");
      done();
    },
  });
}

function rotationForm(x, done) {
  const edit = !!x;
  const local = state.servers.find((s) => s.local)?.id || state.servers[0]?.id;
  x = x || { mode: "", rhythm: "daily", swap_day: 5, time: "22:30", run_on_mount: true, unmount_on_done: true, transfer_last: 1, keep_last: 1, keep_weekly: 0, keep_monthly: 0, keep_daily: 0, server_id: local, source_server: local, cluster: state.clusters[0]?.id || "" };
  const hasDisks = edit && x.disks.length > 0;
  formDialog({
    title: edit ? `${x.name} bearbeiten` : "Wechselplatten-Satz anlegen", ic: "disk",
    fields: [
      { name: "name", label: "Name", value: x.name, required: true, placeholder: "USB täglich", wide: true },
      { name: "mode", type: "radio", label: "Was kommt auf die Platten?", value: x.mode || "", options: [["", "Kopie der Sicherungen"], ["direct", "Direkt auf die Platte"]],
        hint: hasDisks ? "Umstellen geht jederzeit: Die Sicherungen auf den Platten bleiben erhalten und gehören danach dem neuen Schreiber." : "" },
      { type: "html", name: "direct_note", wide: true, html: callout("yellow", "Jede Sicherung liegt nur auf ihrer Platte", "Es gibt keine zweite Kopie auf dem Backup-Server. Geht eine Platte kaputt oder verloren, fehlen ihre Stände – mit zwei oder mehr Platten im Wechsel bleibt immer die andere. Steckt zur Sicherungszeit keine Platte, fällt die Sicherung aus; die Appliance warnt drei Stunden vorher.", "", "flat") },
      { name: "cluster", label: "Wer sichert", type: "select", value: x.cluster, options: state.clusters.map((c) => [c.id, c.name]), hint: "Proxmox VE, das direkt auf die Platten sichert." },
      { name: "guests", label: "Welche Server", value: x.guests || "", mono: true, placeholder: "alle", hint: "Leer = alle VMs und Container. Sonst die IDs mit Komma, z. B. 100,101." },
      { name: "server_id", label: "Platten stecken an", type: "select", value: x.server_id, options: state.servers.map((s) => [s.id, s.name]), hint: "Backup-Server, an dem die USB-Platten angesteckt werden." },
      { name: "source_server", label: "Sicherungen kommen von", type: "select", value: x.source_server, options: state.servers.map((s) => [s.id, s.name]) },
      { name: "source_store", label: "Datastore mit den Sicherungen", type: "select", options: [["", "Lade …"]] },
      { name: "rhythm", type: "radio", label: "Wechsel", value: x.rhythm, options: [["daily", "Täglich"], ["weekly", "Wöchentlich"]] },
      { name: "swap_day", label: "Wechseltag", type: "select", value: x.swap_day || 5, options: dayOptions() },
      { name: "time", label: "Täglich kopieren um", type: "time", value: x.time, hint: "Kopiert auf die Platte, die zu dieser Zeit steckt. Wird später angesteckt, wartet sie auf den nächsten Termin. Leer = nur beim Anstecken kopieren." },
      { name: "run_on_mount", label: "Beim Anstecken sofort kopieren", type: "checkbox", value: x.run_on_mount, wide: true },
      { name: "unmount_on_done", label: "Nach der Kopie aushängen", type: "checkbox", value: x.unmount_on_done, wide: true, hint: "Dann kann die Platte gefahrlos abgezogen werden." },
      { name: "transfer_last", label: "Was auf die Platte kopieren?", type: "select", wide: true, value: x.transfer_last ?? 0, options: TRANSFER_OPTIONS,
        hint: "Pro VM bzw. Container. „Nur die neueste“ spart Zeit und Platz: ältere Stände bleiben nur auf dem Backup-Server." },
      { type: "html", name: "keep_head", wide: true, html: `<div class="section-title">Aufbewahrung auf jeder Platte</div><div class="hint" data-keephint></div>` },
      { name: "keep_last", label: "Letzte", type: "number", min: 0, value: x.keep_last },
      { name: "keep_daily", label: "Täglich", type: "number", min: 0, value: x.keep_daily },
      { name: "keep_weekly", label: "Wöchentlich", type: "number", min: 0, value: x.keep_weekly },
      { name: "keep_monthly", label: "Monatlich", type: "number", min: 0, value: x.keep_monthly },
      { type: "html", name: "space_preview", wide: true, html: `<div data-spacepreview class="space-preview muted small">Platzbedarf wird berechnet …</div>` },
      { name: "auto_repair", label: "Beschädigte Platte automatisch neu aufsetzen und die Kopie wiederholen", type: "checkbox", value: x.auto_repair, wide: true,
        hint: "Lässt sich eine Platte nicht mehr lesen (Dateisystem beschädigt), formatiert die Appliance sie neu, kopiert erneut und liest danach alles zurück. Nur möglich, wenn auf der Platte nur die neueste Sicherung liegt. Vorher prüft sie die Sicherungen auf dem Backup-Server und ob auf der Platte etwas liegt, was es dort nicht mehr gibt – sonst bleibt die Platte unverändert und sie meldet sich." },
    ],
    onMount: async (d) => {
      const form = qs("form", d);
      const set = (n, v) => { qs(`[name="${n}"]`, d).value = v; };
      const show = () => {
        const v = formValues(form);
        const direct = v.mode === "direct";
        qs('[data-field="swap_day"]', d).hidden = v.rhythm !== "weekly";
        ["source_server", "source_store", "run_on_mount", "transfer_last", "auto_repair"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = direct; });
        ["direct_note", "cluster", "guests"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = !direct; });
        qs('[data-field="time"] .fl', d).firstChild.textContent = direct ? "Täglich sichern um" : "Täglich kopieren um";
        qs('[data-field="time"] .hint', d).textContent = direct ? "Proxmox VE sichert zu dieser Zeit auf die Platte, die gerade steckt. Steckt keine, warnt die Appliance drei Stunden vorher."
          : "Kopiert auf die Platte, die zu dieser Zeit steckt. Wird später angesteckt, wartet sie auf den nächsten Termin. Leer = nur beim Anstecken kopieren.";
        qs('[data-field="unmount_on_done"] small', d).textContent = direct ? "Nach jeder Sicherung – dann kann die Platte gefahrlos abgezogen werden. Vor der nächsten Sicherung hängt die Appliance eine noch steckende Platte wieder ein." : "Dann kann die Platte gefahrlos abgezogen werden.";
        qs("[data-keephint]", d).textContent = direct ? "Wie viele Stände nach jeder Sicherung auf der Platte bleiben – sie sind die einzigen. Beispiel: 7 tägliche, 4 wöchentliche, 3 monatliche. 0 = Regel nicht verwenden; alles 0 = nichts löschen."
          : "Was nach der Kopie auf der Platte bleibt. „Letzte = 1“: Die Platte enthält nur die neueste Sicherung, ältere werden nach der Kopie entfernt. 0 = Regel nicht verwenden; alles 0 = nichts löschen.";
        // Automatic repair only when the disk holds just the newest backup.
        const single = onlyNewest(v);
        const ar = qs('[name="auto_repair"]', d);
        ar.disabled = !single;
        if (!single) ar.checked = false;
        qs('[data-field="auto_repair"]', d).classList.toggle("dim-field", !single);
      };
      qsa('[name="transfer_last"], [name="keep_last"], [name="keep_daily"], [name="keep_weekly"], [name="keep_monthly"]', d).forEach((i) => i.addEventListener("input", show));
      // "only the newest": the disk should then hold just that one, too.
      qs('[name="transfer_last"]', d).addEventListener("change", (e) => {
        if (e.target.value !== "1") return;
        set("keep_last", 1); set("keep_daily", 0); set("keep_weekly", 0); set("keep_monthly", 0);
        show();
      });
      // Space per disk for what is entered right now.
      let spaceTimer = 0, spaceSeq = 0;
      const preview = () => {
        clearTimeout(spaceTimer);
        spaceTimer = setTimeout(async () => {
          const seq = ++spaceSeq, box = qs("[data-spacepreview]", d);
          const v = formValues(form);
          ["swap_day", "transfer_last", "keep_last", "keep_daily", "keep_weekly", "keep_monthly"].forEach((n) => { v[n] = Number(v[n]) || 0; });
          if (edit) v.id = x.id;
          try {
            const e = await POST("/api/rotations/space", v);
            if (seq !== spaceSeq) return;
            if (!e.guests) { box.textContent = "Platzbedarf: noch nichts zu rechnen."; return; }
            const verdict = e.fits === "yes" ? `, kleinste Platte ${fmtBytes(e.smallest)} – passt` : e.fits === "no" ? `, kleinste Platte nur ${fmtBytes(e.smallest)} – zu klein${e.suggest ? " (passen würde: " + e.suggest + ")" : ""}` : "";
            box.className = "space-preview small " + (e.fits === "no" ? "warnc" : "muted");
            box.textContent = `Platzbedarf je Platte: ca. ${fmtBytes(e.need)}${verdict}. ${spaceText(e)}.${e.note ? " " + e.note : ""}`;
          } catch { if (seq === spaceSeq) box.textContent = ""; }
        }, 400);
      };
      form.addEventListener("input", preview);
      form.addEventListener("change", preview);
      preview();
      qsa('[name="rhythm"]', d).forEach((r) => r.onchange = show);
      qsa('[name="mode"]', d).forEach((r) => r.onchange = () => {
        // A direct set keeps history on the disk itself: start from a useful retention.
        if (r.value === "direct" && !(x.mode === "direct")) {
          set("keep_last", 0); set("keep_daily", 7); set("keep_weekly", 4); set("keep_monthly", 3);
          if (!edit && qs('[name="time"]', d).value === "22:30") set("time", "21:00");
        }
        show();
      });
      show();
      if (edit && x.disks.length) qs('[name="server_id"]', d).disabled = true;

      const ss = qs('[name="source_server"]', d), st = qs('[name="source_store"]', d);
      const fill = (val) => fillStores(st, ss.value, { value: val, fixedOnly: true, emptyText: "(kein Datastore)" });
      ss.onchange = () => fill("");
      await fill(x.source_store);
    },
    submit: async (v) => {
      v.swap_day = Number(v.swap_day);
      v.transfer_last = Number(v.transfer_last);
      const switching = hasDisks && ((v.mode || "") !== (x.mode || "") || (v.mode === "direct" && v.cluster !== x.cluster));
      if (switching && !(await confirmDialog({ title: `„${x.name}“ umstellen?`, ic: "refresh", button: "Umstellen",
        text: v.mode === "direct"
          ? `Die Kopierjobs der Platten werden gelöscht. Danach sichert Proxmox VE täglich um ${esc(v.time)} direkt auf die Platte, die gerade steckt. Die Stände auf den Platten bleiben erhalten; sobald eine Platte eingehängt ist, übergibt die Appliance sie an Proxmox VE, damit dort weiter gesichert werden kann.`
          : "Der Sicherungsjob in Proxmox VE wird gelöscht. Danach bekommen die Platten wieder eine Kopie der Sicherungen vom gewählten Datastore. Die Stände auf den Platten bleiben erhalten und werden an den Kopierjob übergeben." }))) return false;
      if (edit) { if (x.disks.length) v.server_id = x.server_id; await PUT(`/api/rotations/${x.id}`, v); }
      else await POST("/api/rotations", v);
      toast("Gespeichert."); done();
    },
  });
}

// Disks that may be wiped: nothing mounted, not the system disk, no removable datastore on them.
function freeDisks(disks, stores) {
  const backing = new Set(stores.map((s) => (s["backing-device"] || "").toLowerCase()).filter(Boolean));
  const rank = (k) => (k["disk-type"] === "usb" ? 0 : 2) + (k.used === "unused" ? 0 : 1);
  return disks.filter((k) => k.name !== "sda" && !(k.partitions || []).some((p) => p.mounted || backing.has((p.uuid || "").toLowerCase())))
    .sort((a, b) => rank(a) - rank(b));
}
const diskOption = (k) => `<option value="${esc(k.name)}">${esc(k.name)} – ${fmtBytes(k.size)} ${esc(k.vendor || "")} ${esc(k.model || "")} (${k["disk-type"] === "usb" ? "USB" : esc(k["disk-type"])}${k.used !== "unused" ? ", enthält Daten" : ", leer"})</option>`;

function addDiskForm(x, done) {
  formDialog({
    title: `Platte zu „${x.name}“ hinzufügen`, ic: "disk",
    text: `Die Platte muss an <b>${esc(x.server_name)}</b> stecken. Eine neue Platte wird gelöscht und als Wechsel-Datastore eingerichtet; eine schon vorbereitete wählst du als vorhandenen Datastore.`,
    fields: [
      { name: "mode", type: "radio", value: "new", options: [["new", "Neue Platte vorbereiten", "Wird gelöscht und formatiert"], ["existing", "Vorhandener Wechsel-Datastore", "Schon in PBS eingerichtet"]] },
      { name: "label", label: "Bezeichnung", required: true, placeholder: "Montag / Woche A", hint: "Am besten auch außen auf die Platte schreiben." },
      { name: "store", label: "Datastore-Name", required: true, mono: true, placeholder: "usb-montag" },
      { name: "disk", label: "Platte", type: "select", options: [["", "Lade …"]], wide: true },
      { name: "fs", label: "Dateisystem", type: "select", value: "ext4", options: [["ext4", "ext4"], ["xfs", "XFS"]] },
      { name: "confirm", label: "Zur Bestätigung den Plattennamen eintippen", mono: true, placeholder: "z. B. sdc", hint: "Alle Daten auf der Platte gehen verloren." },
      { name: "existing", label: "Wechsel-Datastore", type: "select", options: [["", "Lade …"]], wide: true },
    ],
    button: "Hinzufügen",
    extraButtons: `<button class="btn gray" type="button" data-reload>${icon("refresh")} Platten neu einlesen</button>`,
    onMount: async (d) => {
      const form = qs("form", d);
      const show = () => {
        const m = formValues(form).mode;
        ["store", "disk", "fs", "confirm"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = m !== "new"; });
        qs('[data-field="existing"]', d).hidden = m !== "existing";
      };
      qsa('[name="mode"]', d).forEach((r) => r.onchange = show);
      show();
      const lb = qs('[name="label"]', d), stn = qs('[name="store"]', d);
      lb.oninput = () => { stn.value = ("usb-" + lb.value.toLowerCase().replace(/[äöü]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue" })[c]).replace(/[^a-z0-9]+/g, "-")).replace(/-+$/, "").slice(0, 32); };
      const load = async () => {
        try {
          const [disks, stores] = await Promise.all([GET(`/api/pbs/${x.server_id}/disks`), storesOf(x.server_id)]);
          const usedStores = new Set(x.disks.map((y) => y.store));
          const cand = freeDisks(disks.disks, stores);
          const need = spaceCache[x.id]?.e?.need || 0;
          qs('[name="disk"]', d).innerHTML = cand.length ? cand.map((k) => (need && k.size < need ? diskOption(k).replace("</option>", ` – zu klein, Bedarf ca. ${fmtBytes(need)}</option>`) : diskOption(k))).join("") : `<option value="">Keine freie Platte gefunden – anstecken und neu einlesen</option>`;
          const nh = qs("[data-needhint]", d);
          if (need && !nh) qs('[data-field="disk"]', d).insertAdjacentHTML("beforeend", `<span class="hint" data-needhint>Jede Platte braucht nach der Aufbewahrung des Satzes ca. ${esc(fmtBytes(need))}.</span>`);
          const rem = stores.filter((s) => s.removable && !usedStores.has(s.name));
          qs('[name="existing"]', d).innerHTML = rem.length ? rem.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}${s.rotation ? " (in " + esc(s.rotation) + ")" : ""}</option>`).join("") : `<option value="">Kein freier Wechsel-Datastore</option>`;
        } catch (e) { toastErr(e); }
      };
      const rb = qs("[data-reload]", d);
      rb.onclick = () => run(rb, load);
      await load();
    },
    submit: async (v) => {
      const body = { label: v.label };
      if (v.mode === "new") Object.assign(body, { store: v.store, disk: v.disk, fs: v.fs, confirm: v.confirm });
      else { body.store = v.existing; }
      await POST(`/api/rotations/${x.id}/disks`, body);
      toast("Platte hinzugefügt."); done();
    },
  });
}

// ---------- Archiv-Platten (einmalige Sicherung) ----------
const ARCH_STATUS = { running: ["Läuft", "blue"], ok: ["Fertig", "green"], warning: ["Mit Hinweisen", "amber"], error: ["Fehlgeschlagen", "rose"] };
const ARCH_PHASE = { preparing: "Platte wird vorbereitet", mounting: "wird eingehängt", copying: "Sicherungen werden kopiert", verifying: "Kopie wird geprüft", reading: "Inhalt wird gelesen", unmounting: "wird ausgehängt" };

function archivePanel(list) {
  const card = (a) => {
    const busy = a.busy || a.status === "running";
    const pull = !busy && a.status === "ok" && a.present && !a.mounted;
    const [l, t] = busy ? [ARCH_PHASE[a.phase] || "Läuft", "blue"] : pull ? [a.imported ? "Kann abgezogen werden" : "Fertig – kann abgezogen werden", "green"]
      : a.imported && a.status === "ok" ? ["Eingelesen", "green"] : ARCH_STATUS[a.status] || ARCH_STATUS.error;
    const cls = busy ? "present" : a.status === "error" ? "error" : pull ? "ready" : a.present ? "present" : "";
    const last = (a.checks || []).slice(-1)[0];
    const unseen = a.last_seen ? Math.floor((Date.now() / 1000 - a.last_seen) / 86400) : 0;
    const names = (a.contents || []).map((x) => `${guestKind(x.type)} ${x.id}${x.name ? " " + x.name : ""}`);
    return `<div class="disk ${cls}"><div class="disk-head"><span class="disk-ic">${icon("archive")}</span><div class="grow"><div class="disk-name">${esc(a.name)}</div>
        <div class="disk-meta mono">${esc(a.store)} · ${esc(a.server_name || a.server_id)}</div>
        <div style="margin-top:6px" class="flex">${pill(l, t, true, busy)}${!busy && !pull && a.present ? pill(a.mounted ? "Eingehängt" : "Angesteckt", "blue") : ""}${a.missing ? pill("Datastore fehlt", "rose") : ""}${a.orphan ? pill("Abgezogen ohne Aushängen", "amber") : ""}</div></div></div>
      ${a.total ? usageBar(a.used, a.total) : ""}
      <table class="kv">
        <tr><td>${a.imported ? "Eingelesen" : "Erstellt"}</td><td>${a.end ? fmtTime(a.end, true) : busy ? "läuft seit " + fmtTime(a.start) : "—"}</td></tr>
        <tr><td>Inhalt</td><td>${names.length ? `${names.length} Server${a.latest ? ", je die neueste Sicherung" : a.imported ? `, neueste vom ${fmtTime(Math.max(...a.contents.map((x) => x.time)), true)}` : ""}<div class="t-sub">${esc(names.join(", "))}</div>` : '<span class="muted">—</span>'}</td></tr>
        ${a.location ? `<tr><td>Aufbewahrt</td><td>${esc(a.location)}</td></tr>` : ""}
        ${a.copy_secs ? `<tr><td>Dauer</td><td>${a.end > a.start ? fmtSecs(a.end - a.start) + " – " : ""}Kopie ${fmtSecs(a.copy_secs)}${a.verify_secs ? `, Prüfung ${fmtSecs(a.verify_secs)}` : ""}${a.copied ? `<div class="t-sub">${esc(a.copied)}</div>` : ""}</td></tr>` : ""}
        <tr><td>Geprüft</td><td>${last ? `${fmtTime(last.at, true)} ${last.ok ? '<span class="ok">lesbar</span>' : '<span class="bad">' + esc(last.error || "Fehler") + "</span>"}` : a.verify && a.status === "ok" ? `beim Erstellen <span class="ok">lesbar</span>` : '<span class="muted">noch nie</span>'}</td></tr>
        ${a.note ? `<tr><td>Notiz</td><td>${esc(a.note)}</td></tr>` : ""}
        ${a.error ? `<tr><td>Fehler</td><td class="bad">${esc(a.error)}</td></tr>` : ""}
        ${(a.problems || []).length && a.status !== "error" ? `<tr><td>Hinweise</td><td class="bad">${esc(a.problems.join(" · "))}</td></tr>` : ""}
        ${healthLine(a.health)}
        ${!busy && a.status === "ok" && !a.present && unseen >= 365 ? `<tr><td>Tipp</td><td class="warnc">Seit ${unseen >= 730 ? Math.floor(unseen / 365) + " Jahren" : "über einem Jahr"} nicht angesteckt: Platte einmal anstecken und „Prüfen“ wählen – die Festplatte wird dabei auch auf Fehler untersucht.</td></tr>` : ""}</table>
      <div class="disk-foot">
        <button class="btn sm" type="button" data-acheck="${a.id}" ${a.present && !busy && !a.missing && a.status !== "error" ? "" : "disabled"} title="Einhängen, alle Sicherungen zurücklesen, aushängen">${icon("shield")} Prüfen</button>
        ${!busy && a.mounted ? `<button class="btn gray sm" type="button" data-aeject="${a.id}">${icon("eject")} Aushängen</button>` : ""}
        <span class="flex" style="margin-left:auto;gap:6px">
        <a class="ib" href="/wiederherstellen" data-go title="Wiederherstellen" aria-label="Wiederherstellen">${icon("restore")}</a>
        <button class="ib" type="button" title="Automatischen Restore-Test planen" aria-label="Automatischen Restore-Test planen" data-artest="${a.id}">${icon("calendar")}</button>
        <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-aedit="${a.id}" ${busy ? "disabled" : ""}>${icon("pencil")}</button>
        <button class="ib red" type="button" title="Aus der Liste entfernen" aria-label="Aus der Liste entfernen" data-adel="${a.id}" ${busy ? "disabled" : ""}>${icon("trash")}</button></span></div></div>`;
  };
  return `<div class="panel" id="archiv">
    <div class="panel-head"><div><div class="panel-title">Archiv-Platten</div>
      <div class="muted small">Einmalige Sicherung auf eine eigene USB-Platte – zum Mitnehmen oder zum Aufbewahren über Jahre. Die Platte wird danach nicht mehr beschrieben.</div></div>
      <div class="actions"><button class="btn gray sm" type="button" data-import>${icon("download")} Fremde Platte einlesen</button><button class="btn gray sm" type="button" data-archive>${icon("plus")} Archiv-Sicherung erstellen</button></div></div>
    ${list.length ? `<div class="rot-disks">${list.map(card).join("")}</div>` :
      empty("Noch keine Archiv-Platte", "Zum Beispiel ein Jahresabschluss für das Bankschließfach oder ein Stand vor einem großen Umbau. Die Appliance bereitet die Platte vor, kopiert die neueste Sicherung jedes Servers, prüft alles und hängt die Platte aus. Eine Platte von einem anderen Backup-Server lässt sich hier auch einlesen.", `<div class="flex"><button class="btn sm" type="button" data-archive>${icon("plus")} Archiv-Sicherung erstellen</button><button class="btn gray sm" type="button" data-import>${icon("download")} Fremde Platte einlesen</button></div>`, "archive")}
  </div>`;
}

function bindArchives(el, list, draw) {
  qsa("[data-archive]", el).forEach((b) => b.onclick = () => archiveForm(draw));
  qsa("[data-import]", el).forEach((b) => b.onclick = () => importForm(draw));
  qsa("[data-aeject]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/archives/${b.dataset.aeject}/eject`); await draw(); }, "Ausgehängt – die Platte kann abgezogen werden."));
  qsa("[data-artest]", el).forEach((b) => b.onclick = async () => {
    const a = list.find((x) => x.id === b.dataset.artest);
    await loadConn();
    if (!state.clusters.length) { toast("Für Restore-Tests zuerst unter „Proxmox VE“ eine Verbindung eintragen.", "error"); return; }
    rtPlanForm(null, () => go("/restoretests"), { name: "Test " + a.name, pbs: a.server_id, store: a.store, weekdays: [], enabled: false });
  });
  qsa("[data-acheck]", el).forEach((b) => b.onclick = async () => {
    const a = list.find((x) => x.id === b.dataset.acheck);
    if (await confirmDialog({ title: `Archiv „${a.name}“ prüfen?`, text: "Die Platte wird eingehängt, alle Sicherungen darauf werden vollständig gelesen und geprüft, danach wird sie wieder ausgehängt. Das kann je nach Größe Stunden dauern.", button: "Prüfen", tone: "", ic: "shield" }))
      run(b, async () => { await POST(`/api/archives/${a.id}/check`); setTimeout(draw, 1000); }, "Prüfung gestartet.");
  });
  qsa("[data-aedit]", el).forEach((b) => b.onclick = () => {
    const a = list.find((x) => x.id === b.dataset.aedit);
    formDialog({
      title: `Archiv „${a.name}“ bearbeiten`, ic: "archive",
      fields: [
        { name: "name", label: "Name", value: a.name, required: true, wide: true },
        { name: "location", label: "Aufbewahrungsort", value: a.location, placeholder: "Bankschließfach, Tresor Büro …", wide: true },
        { name: "note", label: "Notiz", type: "textarea", value: a.note, wide: true },
      ],
      submit: async (v) => { await PUT(`/api/archives/${a.id}`, v); toast("Gespeichert."); draw(); },
    });
  });
  qsa("[data-adel]", el).forEach((b) => b.onclick = () => {
    const a = list.find((x) => x.id === b.dataset.adel);
    formDialog({
      title: `Archiv „${a.name}“ aus der Liste entfernen?`, ic: "trash", tone: "red", button: "Entfernen", cls: "",
      text: "Die Sicherungen auf der Platte bleiben erhalten. Nur der Eintrag hier verschwindet.",
      fields: [{ name: "store", type: "checkbox", wide: true, label: `Auch den Wechsel-Datastore ${a.store} vom Backup-Server entfernen`,
        hint: "Dann erkennt der Backup-Server die Platte beim Anstecken nicht mehr von selbst, und Zugänge von Proxmox VE darauf werden mit entfernt. Nur wählen, wenn die Platte nicht mehr gebraucht wird." }],
      submit: async (v) => { await DEL(`/api/archives/${a.id}${v.store ? "?store=1" : ""}`); toast("Entfernt."); draw(); },
    });
  });
}

function importForm(done) {
  const local = state.servers.find((s) => s.local)?.id || state.servers[0]?.id;
  formDialog({
    title: "Fremde Platte einlesen", ic: "download",
    text: "Eine USB-Platte mit Sicherungen eines anderen Backup-Servers – z. B. die Wechselplatte eines Kunden oder ein altes Archiv. Sie wird nur eingebunden, nichts darauf wird gelöscht. Danach kann von ihr wiederhergestellt und automatisch getestet werden.",
    fields: [
      { name: "server_id", label: "Platte steckt an", type: "select", value: local, options: state.servers.map((s) => [s.id, s.name]), wide: true },
      { name: "uuid", label: "Platte", type: "select", options: [["", "Lade …"]], wide: true },
      { type: "html", name: "found", wide: true, html: `<div data-found></div>` },
      { name: "path", label: "Ordner des Datastores auf der Platte", mono: true, required: true, placeholder: "usb-montag", wide: true,
        hint: "Bei Platten, die ein Backup-Server eingerichtet hat, heißt der Ordner wie der Datastore dort (z. B. usb-montag)." },
      { name: "name", label: "Name", required: true, placeholder: "Platte von Müller GmbH", wide: true, hint: "Unter diesem Namen erscheint die Platte hier und beim Wiederherstellen." },
      { name: "store", label: "Datastore-Name hier", required: true, mono: true, placeholder: "import-mueller" },
      { name: "location", label: "Aufbewahrungsort", placeholder: "optional" },
      { name: "note", label: "Notiz", type: "textarea", wide: true },
    ],
    button: "Einlesen",
    extraButtons: `<button class="btn gray" type="button" data-reload>${icon("refresh")} Platten neu einlesen</button>`,
    onMount: async (d) => {
      const nm = qs('[name="name"]', d), stn = qs('[name="store"]', d), path = qs('[name="path"]', d), box = qs("[data-found]", d), sel = qs('[name="uuid"]', d);
      let touched = false, canScan = false;
      stn.oninput = () => { touched = true; };
      nm.oninput = () => { if (!touched) stn.value = ("import-" + nm.value.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c]).replace(/^platte (von )?/, "").replace(/[^a-z0-9]+/g, "-")).replace(/-+$/, "").slice(0, 32); };
      const scan = async () => {
        box.innerHTML = "";
        if (!sel.value) return;
        if (!canScan) { box.innerHTML = callout("", "Ordner von Hand angeben", "Für die automatische Suche braucht die Appliance SSH-Zugang zu diesem Backup-Server (unter „Backup-Server“). Ohne ihn bitte den Ordner unten eintragen."); return; }
        box.innerHTML = `<span class="muted small"><span class="spinner"></span> Platte wird durchsucht (nur lesend) …</span>`;
        try {
          const r = await GET(`/api/pbs/${qs('[name="server_id"]', d).value}/foreign/scan?uuid=${enc(sel.value)}`);
          if (!r.stores.length) { box.innerHTML = callout("yellow", "Kein Datastore gefunden", "Auf dieser Platte liegt kein Datastore eines Backup-Servers (kein Ordner mit .chunks)."); return; }
          box.innerHTML = `<div class="fl">Gefunden</div><div class="radio-cards">${r.stores.map((x, i) => `<label class="radio-card"><input type="radio" name="pick" value="${esc(x.path)}" ${i === 0 ? "checked" : ""}><span><b class="mono">${esc(x.path)}</b><small>${x.vms} VMs, ${x.cts} Container</small></span></label>`).join("")}</div>`;
          const pick = () => { path.value = (qs('[name="pick"]:checked', d) || {}).value || ""; if (!nm.value) { nm.value = "Platte " + path.value.split("/").pop(); nm.oninput(); } };
          qsa('[name="pick"]', d).forEach((r) => r.onchange = pick);
          pick();
        } catch (e) { box.innerHTML = callout("red", "Platte konnte nicht gelesen werden", esc(e.message)); }
      };
      const load = async () => {
        try {
          const r = await GET(`/api/pbs/${qs('[name="server_id"]', d).value}/foreign`);
          canScan = r.can_scan;
          sel.innerHTML = r.partitions.length ? r.partitions.map((p) => `<option value="${esc(p.uuid)}">${esc(p.partition)} – ${fmtBytes(p.size)} ${esc(p.vendor)} ${esc(p.model)} (${p.usb ? "USB, " : ""}${esc(p.fs)})</option>`).join("") : `<option value="">Keine fremde Platte gefunden – anstecken und neu einlesen</option>`;
        } catch (e) { sel.innerHTML = ""; toastErr(e); }
        await scan();
      };
      sel.onchange = scan;
      qs('[name="server_id"]', d).onchange = load;
      const rb = qs("[data-reload]", d);
      rb.onclick = () => run(rb, load);
      await load();
    },
    submit: async (v) => {
      const r = await POST("/api/archives/import", { server_id: v.server_id, uuid: v.uuid, path: v.path, store: v.store, name: v.name, location: v.location, note: v.note });
      toast(`Eingelesen: ${r.count} Server. Die Platte ist eingehängt – jetzt wiederherstellen oder testen.`);
      done();
    },
  });
}

function archiveForm(done) {
  const local = state.servers.find((s) => s.local)?.id || state.servers[0]?.id;
  const year = new Date().getFullYear();
  formDialog({
    title: "Archiv-Sicherung erstellen", ic: "archive",
    text: "Eine einmalige Kopie auf eine eigene USB-Platte. Sie wird nicht wie ein Wechselplatten-Satz wieder überschrieben, sondern mitgenommen oder eingelagert. Bleibt sie in PBS eingetragen, wird sie beim späteren Anstecken erkannt und kann zum Wiederherstellen gewählt werden.",
    fields: [
      { name: "name", label: "Name", required: true, placeholder: `Jahresarchiv ${year}`, wide: true, hint: "Steht in der Benachrichtigung und gehört außen auf die Platte." },
      { type: "html", wide: true, html: `<div class="section-title">Platte</div>` },
      { name: "server_id", label: "Platte steckt an", type: "select", value: local, options: state.servers.map((s) => [s.id, s.name]), wide: true },
      { name: "mode", type: "radio", value: "new", options: [["new", "Neue Platte vorbereiten", "Wird gelöscht und formatiert"], ["existing", "Vorhandener Wechsel-Datastore", "Schon in PBS eingerichtet"]] },
      { name: "disk", label: "Platte", type: "select", options: [["", "Lade …"]], wide: true },
      { name: "store", label: "Datastore-Name", required: true, mono: true, placeholder: `archiv-${year}` },
      { name: "fs", label: "Dateisystem", type: "select", value: "ext4", options: [["ext4", "ext4"], ["xfs", "XFS"]] },
      { name: "confirm", label: "Zur Bestätigung den Plattennamen eintippen", mono: true, placeholder: "z. B. sdd", hint: "Alle Daten auf der Platte gehen verloren.", wide: true },
      { name: "existing", label: "Wechsel-Datastore", type: "select", options: [["", "Lade …"]], wide: true },
      { type: "html", wide: true, html: `<div class="section-title">Was kommt drauf?</div>` },
      { name: "source_server", label: "Sicherungen kommen von", type: "select", value: local, options: state.servers.map((s) => [s.id, s.name]) },
      { name: "source_store", label: "Datastore mit den Sicherungen", type: "select", options: [["", "Lade …"]] },
      { name: "select", type: "radio", value: "all", options: [["all", "Alle Server", "Alles, was im Datastore gesichert ist"], ["some", "Nur ausgewählte", "Einzelne VMs und Container"]] },
      { type: "html", name: "groups", wide: true, html: `<div class="pick-list" data-groups><span class="muted small">Lade …</span></div><span class="err" hidden></span>` },
      { name: "latest", label: "Nur die neueste Sicherung je Server", type: "checkbox", value: true, wide: true, hint: "Sonst kommen alle vorhandenen Stände mit – das braucht deutlich mehr Platz und Zeit." },
      { name: "verify", label: "Nach dem Kopieren alles zurücklesen und prüfen (empfohlen)", type: "checkbox", value: true, wide: true, hint: "Dauert etwa so lange wie die Kopie, stellt aber sicher, dass die Platte lesbar ist, bevor sie weggelegt wird." },
      { type: "html", wide: true, html: `<div class="section-title">Aufbewahrung</div>` },
      { name: "location", label: "Aufbewahrungsort", placeholder: "Bankschließfach, Tresor Büro …", wide: true },
      { name: "note", label: "Notiz", type: "textarea", placeholder: "z. B. Stand vor der Umstellung auf das neue ERP", wide: true },
    ],
    button: "Sicherung starten",
    extraButtons: `<button class="btn gray" type="button" data-reload>${icon("refresh")} Platten neu einlesen</button>`,
    onMount: async (d) => {
      const form = qs("form", d);
      const show = () => {
        const v = formValues(form);
        ["disk", "store", "fs", "confirm"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = v.mode !== "new"; });
        qs('[data-field="existing"]', d).hidden = v.mode !== "existing";
        qs('[data-field="groups"]', d).hidden = v.select !== "some";
      };
      qsa('[name="mode"], [name="select"]', d).forEach((r) => r.onchange = show);
      show();
      const nm = qs('[name="name"]', d), stn = qs('[name="store"]', d);
      let touched = false;
      stn.oninput = () => { touched = true; };
      nm.oninput = () => { if (!touched) stn.value = ("archiv-" + nm.value.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c]).replace(/^jahresarchiv-?\s*/, "").replace(/[^a-z0-9]+/g, "-")).replace(/-+$/, "").slice(0, 32); };
      const loadDisks = async () => {
        const sid = qs('[name="server_id"]', d).value;
        try {
          const [disks, stores, rots, arch] = await Promise.all([GET(`/api/pbs/${sid}/disks`), storesOf(sid), GET("/api/rotations"), GET("/api/archives")]);
          const taken = new Set([...rots.rotations.filter((r) => r.server_id === sid).flatMap((r) => r.disks.map((x) => x.store)), ...arch.archives.filter((a) => a.server_id === sid).map((a) => a.store)]);
          const cand = freeDisks(disks.disks, stores);
          qs('[name="disk"]', d).innerHTML = cand.length ? cand.map(diskOption).join("") : `<option value="">Keine freie Platte gefunden – anstecken und neu einlesen</option>`;
          const rem = stores.filter((s) => s.removable && !taken.has(s.name));
          qs('[name="existing"]', d).innerHTML = rem.length ? rem.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join("") : `<option value="">Kein freier Wechsel-Datastore</option>`;
        } catch (e) { toastErr(e); }
      };
      const box = qs("[data-groups]", d);
      const loadGroups = async () => {
        const pbs = qs('[name="source_server"]', d).value, st = qs('[name="source_store"]', d).value;
        if (!st) { box.innerHTML = ""; return; }
        box.innerHTML = `<span class="muted small">Lade …</span>`;
        try {
          const seen = new Set();
          const g = (await GET(`/api/restore/source?pbs=${enc(pbs)}&store=${enc(st)}`)).guests.filter((x) => { const k = x.type + "/" + x.vmid; return !seen.has(k) && seen.add(k); });
          box.innerHTML = g.length ? g.map((x) => `<label class="check"><input type="checkbox" class="plain" value="${x.type === "lxc" ? "ct" : "vm"}/${x.vmid}"><span class="ct"><span><b>${x.vmid}</b> ${esc(x.name || "")}</span><small>${x.type === "lxc" ? "Container" : "VM"} · ${x.count} Sicherungen, neueste ${fmtTime(x.last_backup, true)}${x.exists ? "" : " · gibt es nicht mehr"}</small></span></label>`).join("") : `<span class="muted small">Keine Sicherungen in diesem Datastore.</span>`;
        } catch (e) { box.innerHTML = `<span class="bad small">${esc(e.message)}</span>`; }
      };
      const ss = qs('[name="source_server"]', d), sst = qs('[name="source_store"]', d);
      const loadStores = async () => {
        await fillStores(sst, ss.value, { fixedOnly: true, emptyText: "(kein Datastore)" });
        await loadGroups();
      };
      ss.onchange = loadStores;
      sst.onchange = loadGroups;
      qs('[name="server_id"]', d).onchange = loadDisks;
      const rb = qs("[data-reload]", d);
      rb.onclick = () => run(rb, loadDisks);
      await Promise.all([loadDisks(), loadStores()]);
    },
    submit: async (v, d) => {
      const body = { name: v.name, server_id: v.server_id, source_server: v.source_server, source_store: v.source_store, latest: v.latest, verify: v.verify, location: v.location, note: v.note, groups: [] };
      if (v.select === "some") {
        body.groups = qsa("[data-groups] input", d).filter((x) => x.checked).map((x) => x.value);
        if (!body.groups.length) throw Object.assign(new Error("Bitte mindestens einen Server auswählen."), { fields: { groups: "Bitte mindestens einen Server auswählen." } });
      }
      if (v.mode === "new") Object.assign(body, { disk: v.disk, store: v.store, fs: v.fs, confirm: v.confirm });
      else body.store = v.existing;
      await POST("/api/archives", body);
      toast("Archiv-Sicherung gestartet. Sie erhalten eine Nachricht, wenn die Platte abgezogen werden kann.");
      done();
    },
  });
}

async function passthroughDialog() {
  const d = openDialog(`${dlgHead({ ic: "usb", title: "USB-Anschluss an diese VM durchreichen", text: "Durchgereicht wird der Anschluss am Proxmox-Host. Jede Platte, die später dort steckt, erscheint in der Appliance. Nach dem Durchreichen die Platte einmal ab- und wieder anstecken." })}
    <div class="dlg-body" data-body><div class="flex"><span class="spinner"></span> Suche diese VM in Proxmox VE …</div></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-close>Schließen</button></div>`, "wide");
  const body = qs("[data-body]", d);
  let target = {}; // the VM shown: changes go only to it
  const draw = async () => {
    const r = await GET("/api/passthrough");
    if (r.error && !r.self) { body.innerHTML = `<div class="form-error">${esc(r.error)}</div>`; return; }
    const self = r.self;
    target = { cluster: self.cluster, vmid: self.vmid };
    const used = Object.fromEntries(self.usb.map((u) => { const [k, v] = u.split("="); return [(u.match(/host=([\d.-]+)/) || [])[1], k]; }));
    body.innerHTML = `<table class="kv"><tr><td>Diese VM</td><td><b>${self.vmid}</b> ${esc(self.name)} auf ${esc(self.node)} (${esc(self.cluster_name)})</td></tr>
      <tr><td>Durchgereicht</td><td>${self.usb.length ? self.usb.map((u) => `<span class="tag mono">${esc(u)}</span> <button class="btn ghost sm" type="button" data-rm="${esc(u.split("=")[0])}">entfernen</button>`).join("<br>") : '<span class="muted">nichts</span>'}</td></tr></table>
      ${r.error ? `<div class="form-error">${esc(r.error)}</div>` : `<div class="table-wrap"><table class="resp"><thead><tr><th>Gerät am Host</th><th>Anschluss</th><th>Tempo</th><th></th></tr></thead><tbody>
      ${(r.devices || []).filter((x) => x.class !== 9).map((x) => { const port = `${x.busnum}-${x.usbpath}`; return `<tr><td data-l="Gerät"><div class="t-main">${esc(x.manufacturer || "")} ${esc(x.product || "")}</div><div class="t-sub mono">${esc(x.vendid)}:${esc(x.prodid)}</div></td>
        <td data-l="Anschluss" class="mono">${esc(port)}</td><td data-l="Tempo" class="small">${x.speed >= 5000 ? "USB 3" : x.speed >= 480 ? "USB 2" : "langsam"}</td>
        <td class="act">${used[port] ? pill("durchgereicht", "green") : `<button class="btn sm" type="button" data-port="${esc(port)}">Anschluss durchreichen</button>`}</td></tr>`; }).join("")}</tbody></table></div>`}`;
    qsa("[data-port]", body).forEach((b) => b.onclick = () => change(b, { port: b.dataset.port }, "Durchgereicht."));
    qsa("[data-rm]", body).forEach((b) => b.onclick = () => change(b, { remove: b.dataset.rm }, "Entfernt."));
  };
  // change asks Proxmox VE; when it keeps USB ports to root@pam, it offers the command for the
  // host shell or a one-time login with the root password.
  const change = async (b, payload, okText) => {
    try {
      await run(b, async () => {
        try { await POST("/api/passthrough", { ...payload, ...target }); toast(okText); await draw(); }
        catch (e) { if (e.data?.need_root) rootBox(payload, e.data, okText); else throw e; }
      });
    } catch (e) { /* run reported it */ }
  };
  const rootBox = (payload, info, okText) => {
    qs("[data-root]", body)?.remove();
    const box = document.createElement("div");
    box.dataset.root = "1";
    box.className = "mt";
    box.innerHTML = `${callout("yellow", "Nur root@pam darf USB-Anschlüsse durchreichen", esc(info.error))}
      <div class="section-title mt">Entweder: in der Shell von ${esc(info.node)} als root</div>
      <p class="hint">Proxmox-Oberfläche → Knoten ${esc(info.node)} → Shell, dann:</p>${codeBlock(info.command)}
      <div class="flex mt"><button class="btn gray sm" type="button" data-reload>${icon("refresh")} Erledigt – neu laden</button></div>
      <div class="section-title mt">Oder: mit dem root-Passwort von Proxmox VE</div>
      <p class="hint">Die Appliance meldet sich damit einmal als root@pam an und trägt den Anschluss ein. Das Passwort wird nicht gespeichert.</p>
      <div class="flex"><input type="password" data-pw autocomplete="off" placeholder="root-Passwort" aria-label="root-Passwort von Proxmox VE" style="max-width:260px">
        <button class="btn sm" type="button" data-asroot>Als root eintragen</button></div>
      <div class="form-error mt" data-rerr hidden></div>`;
    body.appendChild(box);
    bindCopy(box);
    box.scrollIntoView({ block: "nearest" });
    qs("[data-reload]", box).onclick = (e) => run(e.currentTarget, draw);
    const go1 = qs("[data-asroot]", box), pw = qs("[data-pw]", box), err = qs("[data-rerr]", box);
    const submit = () => {
      if (!pw.value) { pw.focus(); return; }
      err.hidden = true;
      run(go1, async () => {
        try { await POST("/api/passthrough", { ...payload, ...target, password: pw.value }); pw.value = ""; toast(okText); await draw(); }
        catch (e) { pw.value = ""; err.textContent = e.message; err.hidden = false; }
      });
    };
    go1.onclick = submit;
    pw.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } };
    pw.focus();
  };
  try { await draw(); } catch (e) { body.innerHTML = `<div class="form-error">${esc(e.message)}</div>`; }
}

// ---------- VMs & Container ----------
// chainCell shows one link of the backup chain: traffic light, age, where.
const CHAIN_TONE = { ok: "green", warn: "amber", bad: "rose", none: "" };
// speedCell shows how fast the backups of a guest read (MB/s) with a small line of the last
// ones; amber when the last two were much slower than usual.
const mbs = (mib) => Math.round(mib * 1.048576);
function speedCell(sp) {
  if (!sp || !sp.points.length) return noneCell("Noch keine Sicherung, die genug Daten gelesen hat (ab 1 GiB)");
  const w = 64, h = 18, pts = sp.points, top = Math.max(...pts.map((p) => p[1])) || 1;
  const xy = pts.map((p, i) => [pts.length === 1 ? w - 2 : 2 + (i * (w - 4)) / (pts.length - 1), h - 2 - (p[1] / top) * (h - 4)]);
  const tip = pts.slice().reverse().map((p) => `${fmtTime(p[0])}: ${mbs(p[1])} MB/s`).join("\n");
  const last = xy[xy.length - 1];
  return `<div class="speed-cell${sp.slow ? " slow" : ""}" title="${esc(tip)}"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <polyline points="${xy.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.5" fill="currentColor"/></svg>
    <span><b>${mbs(sp.last)}</b> MB/s</span></div>
    ${sp.slow ? `<div class="t-sub warnc" title="Deutlich langsamer als sonst">sonst ${mbs(sp.usual)} MB/s</div>` : sp.usual ? `<div class="t-sub">üblich ${mbs(sp.usual)} MB/s</div>` : ""}`;
}

// Recovery time (see core/rto.go): "25 Min.", "2 Std. 15 Min." like the appliance writes it.
function minText(m) {
  if (m >= 1440 && m % 1440 === 0) return m === 1440 ? "1 Tag" : m / 1440 + " Tage";
  if (m < 60) return m + " Min.";
  return m % 60 ? `${Math.floor(m / 60)} Std. ${m % 60} Min.` : m / 60 + " Std.";
}
const rtoText = (s) => s < 60 ? "unter 1 Min." : s < 3600 ? Math.round(s / 60) + " Min." : minText(Math.round(s / 300) * 5);
const rtoTotal = (r) => r.secs + (r.boot || 0);
const RTO_TARGETS = [15, 30, 60, 120, 240, 480, 1440, 2880];
const RTO_BASIS = { measured: "gemessen", derived: "geschätzt", assumed: "angenommen" };
function rtoBasisText(r) {
  if (r.basis === "measured") return `Gemessen beim Restore-Test am ${fmtTime(r.tested, true).slice(0, 10)}${r.scaled ? ", hochgerechnet auf die inzwischen größeren Platten" : ""}`;
  const data = `${fmtBytes(r.data)} Daten${r.rough ? " (Größe der Platten – noch kein Sicherungsprotokoll)" : ""}`;
  return r.basis === "derived" ? `Geschätzt: ${data} mit ${r.rate} MB/s, so schnell waren die Restore-Tests` : `Angenommen: ${data} mit 100 MB/s – noch kein Restore-Test, der misst`;
}
function rtoCell(g) {
  const r = g.rto;
  if (!r) return noneCell("Noch keine Schätzung");
  const tip = [rtoBasisText(r), r.boot ? `Wiederherstellen ${rtoText(r.secs)}, Start bis er antwortete ${rtoText(r.boot)}` : r.basis !== "measured" ? "Ohne den Start des Gastes" : "",
    r.target ? `Ziel-Zeit ${minText(r.target)}${r.own_target ? " (eigene für diesen Gast)" : ""}` : "Keine Ziel-Zeit"].filter(Boolean).join("\n");
  const sub = r.over ? `<span class="warnc">über Ziel ${minText(r.target)}</span>` : RTO_BASIS[r.basis] + (r.target ? ` · Ziel ${minText(r.target)}` : "");
  const time = rtoText(rtoTotal(r));
  const inner = `<div class="chain-cell">${r.over ? '<span class="chain-dot amber" aria-hidden="true"></span>' : ""}<span class="${r.over ? "warnc" : ""}">${time.startsWith("unter") ? "" : "ca. "}${time}</span></div><div class="t-sub">${sub}</div>`;
  return can("admin") ? `<button class="cell-btn" type="button" data-rto="${esc(g.cluster)}|${g.vmid}" title="${esc(tip + "\n\nKlicken: Ziel-Zeit für diesen Gast")}">${inner}</button>` : `<div title="${esc(tip)}">${inner}</div>`;
}

// noneCell: nothing to show here; why is in the tooltip (and for screen readers).
const noneCell = (why) => `<span class="muted" title="${esc(why)}"><span aria-hidden="true">–</span><span class="sr-only">${esc(why)}</span></span>`;

function chainCell(l, label) {
  if (!l || l.state === "none") return noneCell(l && l.note && l.note !== "—" ? l.note : "nicht vorgesehen");
  const tone = CHAIN_TONE[l.state] || "";
  const when = l.last ? fmtAgo(l.last) : "";
  const main = `<span class="chain-dot ${tone}" aria-hidden="true"></span><span class="${l.state === "bad" ? "bad" : l.state === "warn" ? "warnc" : ""}">${esc(when || l.note || "")}</span>`;
  const sub = [l.where, when && l.note ? l.note : ""].filter(Boolean).map(esc).join(" · ");
  const tip = `${label}: ${{ ok: "in Ordnung", warn: "bald fällig", bad: "fehlt oder zu alt" }[l.state] || ""}${l.last ? " – " + fmtTime(l.last, true) : ""}`;
  return `<div class="chain-cell" title="${esc(tip)}">${main}</div>${sub ? `<div class="t-sub" title="${sub}">${sub.replace(/Diese Appliance \([^)]*\)/, "Appliance")}</div>` : ""}`;
}

// ackedText says who marked an unusual backup as checked, or that a check of an earlier one closed it.
const ackedText = (a) => a.ack_auto ? `nicht mehr auffällig, seit ein früherer Stand${a.ack_by ? " von " + esc(a.ack_by) : ""} als geprüft markiert wurde`
  : `geprüft ${fmtAgo(a.ack_at)}${a.ack_by ? " von " + esc(a.ack_by) : ""}`;

// ackAnomaly marks an unusual backup as checked. The protected backup is released with the last open
// report that needs it; list holds all reports.
async function ackAnomaly(btn, list, id, done) {
  const a = list.find((x) => x.id === id);
  const others = list.some((x) => x.id !== id && !x.ack_at && x.kept === a.kept && x.server_id === a.server_id && x.store === a.store && (x.ns || "") === (a.ns || "") && x.type === a.type && x.guest_id === a.guest_id);
  const later = list.filter((x) => x.id !== id && !x.ack_at && x.time > a.time && x.server_id === a.server_id && x.store === a.store && (x.ns || "") === (a.ns || "") && x.type === a.type && x.guest_id === a.guest_id).length;
  const ok = await confirmDialog({ title: "Als geprüft markieren?", tone: "", ic: "check", button: "Geprüft",
    text: `${guestKind(a.type)} ${esc(a.guest_id)} ${esc(a.name || "")}: ${esc(a.text)}.
      Ab dieser Sicherung gilt ${a.kind === "shrink" ? "die neue Größe" : "die neue Menge"} als normal: Folgen weitere wie diese, sind sie nicht mehr auffällig${later ? ` – auch die ${later === 1 ? "spätere Meldung" : later + " späteren Meldungen"} dazu nicht` : ""}. Ein neuer Sprung fällt weiter auf.${!a.kept_own ? "" : others ? ` Die Sicherung vom ${fmtTime(a.kept, true)} bleibt geschützt, bis auch die anderen Meldungen dazu geprüft sind.` : ` Der Schutz der Sicherung vom ${fmtTime(a.kept, true)} wird aufgehoben – danach räumt der Backup-Server sie nach den normalen Regeln auf.`}` });
  if (!ok) return;
  run(btn, async () => {
    const r = await POST(`/api/anomalies/${enc(a.id)}/ack`);
    toast(r && r.closed ? `Als geprüft markiert – ${r.closed === 1 ? "eine spätere Meldung ist" : r.closed + " spätere Meldungen sind"} damit auch erledigt.` : "Als geprüft markiert.");
    await done();
  });
}

// fitGuests shows the text of the buttons and the speed lines only where the table has room for them,
// and moves the columns closer together before it lets the table scroll.
function fitGuests(box) {
  const table = qs(".guest-table", box);
  if (!table) return;
  for (const cls of [["labels", "sparks"], ["labels"], ["labels", "tight"], [], ["tight"]]) {
    table.classList.remove("labels", "sparks", "tight");
    table.classList.add(...cls);
    if (table.parentElement.scrollWidth <= table.parentElement.clientWidth) return;
  }
}

PAGES["/sicherungen"] = async (el, token) => {
  await loadConn();
  const q0 = new URLSearchParams(location.search);
  let filter = "", view = q0.get("luecken") === "1" ? "issues" : q0.get("ohnejob") === "1" ? "nojob" : "all";
  const showChecked = q0.get("auffaellig") === "1";
  let data = null, anomalies = [], rtoSet = { default: 0, guests: {} };
  // restoreHref opens the guest on the restore page (or the datastore when no Proxmox VE knows it).
  const restoreHref = (a) => {
    const g = data.guests.find((x) => String(x.vmid) === a.guest_id && (x.type === "lxc") === (a.type === "ct"));
    return g ? `/wiederherstellen?cluster=${enc(g.cluster)}&vmid=${g.vmid}` : `/wiederherstellen?src=${enc(a.server_id + "|" + a.store)}&vmid=${enc(a.guest_id)}`;
  };
  const anomalyPanel = () => {
    const now = Date.now() / 1000;
    const list = anomalies.filter((a) => !a.ack_at || (showChecked && now - a.ack_at < 30 * 86400));
    if (!list.length) return "";
    return `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">Auffällige Sicherungen</div>
        <div class="muted small">Ungewöhnlich viele neue Daten – etwa ein Verschlüsselungstrojaner oder ein Dienst, der viel schreibt – oder eine viel kleinere Sicherung als sonst. Die letzte unauffällige Sicherung bleibt geschützt, bis die Meldung als geprüft markiert ist. <a href="/loeschschutz#auffaellig" data-go>Was als auffällig gilt</a></div></div></div>
      <div class="table-wrap"><table class="resp"><thead><tr><th>Gast</th><th>Sicherung</th><th>Befund</th><th>Geschützt</th><th></th></tr></thead><tbody>
      ${list.map((a) => `<tr class="${a.ack_at ? "dim" : ""}">
        <td data-l="Gast"><div class="t-main"><span class="tag mono">${guestKind(a.type)}</span> ${esc(a.guest_id)} ${esc(a.name || "")}</div><div class="t-sub">${esc(a.server_name)} / ${esc(a.store)}${a.ns ? " / " + esc(a.ns) : ""}</div></td>
        <td data-l="Sicherung">${fmtTime(a.time, true)}<div class="t-sub">${fmtAgo(a.time)}</div></td>
        <td data-l="Befund">${pill(a.kind === "shrink" ? "viel kleiner" : "viele neue Daten", "amber")}<div class="t-sub">${esc(a.text)}</div></td>
        <td data-l="Geschützt" class="small">${!a.kept ? '<span class="muted">—</span>' : a.ack_at && a.kept_own ? `<span class="muted">Schutz aufgehoben</span>` : `Stand vom ${fmtTime(a.kept, true)}`}${a.ack_at ? `<div class="t-sub">${ackedText(a)}</div>` : ""}</td>
        <td class="act"><div class="row-actions"><a class="btn gray sm" href="${restoreHref(a)}" data-go>${icon("restore")} Stände ansehen</a>
          ${!a.ack_at && can("operator") ? `<button class="btn sm" type="button" data-ack="${esc(a.id)}">${icon("check")} Geprüft</button>` : ""}</div></td></tr>`).join("")}
      </tbody></table></div></div>`;
  };
  // applyRto takes new target times without reading all guests again.
  const applyRto = (set) => {
    rtoSet = set;
    for (const g of data.guests) {
      if (!g.rto) continue;
      const own = set.guests[`${g.cluster}/${g.vmid}`];
      g.rto.own_target = own !== undefined;
      g.rto.target = own !== undefined ? Math.max(own, 0) : set.default;
      g.rto.over = g.rto.target > 0 && rtoTotal(g.rto) > g.rto.target * 60;
    }
    draw();
  };
  // targetOptions lists the usual targets plus one set otherwise (API), so the dialog shows it.
  const targetOptions = (cur) => [...new Set([...RTO_TARGETS, ...(cur > 0 ? [cur] : [])])].sort((a, b) => a - b).map((m) => [String(m), minText(m)]);
  const rtoDefaultDialog = () => formDialog({
    title: "Ziel-Zeit für die Wiederherstellung", ic: "clock",
    text: "Wie lange darf es dauern, bis ein Server nach einem Ausfall wieder läuft? Die Appliance schätzt die Zeit je Gast aus den Restore-Tests und meldet, wenn sie darüber liegt. Einzelne Gäste bekommen mit einem Klick auf ihre „Restore-Dauer“ eine eigene.",
    fields: [{ name: "default", label: "Ziel-Zeit für alle Gäste", type: "select", value: String(rtoSet.default || 0), options: [["0", "Keine"], ...targetOptions(rtoSet.default)], wide: true }],
    submit: async (v) => { applyRto(await PUT("/api/rto", { default: Number(v.default) })); toast("Ziel-Zeit gespeichert."); },
  });
  const rtoGuestDialog = (g) => {
    const r = g.rto;
    formDialog({
      title: `Ziel-Zeit für ${g.vmid} ${g.name}`, ic: "clock",
      text: `Geschätzt ca. ${esc(rtoText(rtoTotal(r)))}. ${esc(rtoBasisText(r))}.${r.over ? " Schneller geht es von einem lokalen Datastore statt von USB oder aus der Cloud, oder mit „Live-Restore“: Die VM startet, während die Daten noch kommen." : ""}`,
      fields: [{ name: "minutes", label: "Ziel-Zeit", type: "select", wide: true, value: r.own_target ? String(r.target || -1) : "",
        options: [["", `Wie alle Gäste (${rtoSet.default ? minText(rtoSet.default) : "keine"})`], ["-1", "Keine Ziel-Zeit"], ...targetOptions(r.own_target ? r.target : 0)] }],
      submit: async (v) => { applyRto(await PUT(`/api/rto/guests/${enc(g.cluster)}/${g.vmid}`, { minutes: v.minutes === "" ? null : Number(v.minutes) })); toast("Ziel-Zeit gespeichert."); },
    });
  };
  // A guest in no backup job can be marked as not backed up on purpose: it is then not reported.
  // Short where the guest still has old backups and the chain is shown next to it.
  const noBackupText = (g, short) => {
    const nb = g.no_backup, why = `${nb.note ? `„${esc(nb.note)}“ · ` : ""}${nb.by ? esc(nb.by) + ", " : ""}${fmtAgo(nb.at)}`;
    return `${short ? `<span title="${why}">Bewusst nicht mehr gesichert</span>` : `<b>Bewusst nicht gesichert</b> · ${why}`}${can("admin") ? ` · <button class="link-btn" type="button" data-nobackup-off="${esc(g.cluster)}|${esc(g.vmid)}">aufheben</button>` : ""}`;
  };
  const noBackupDialog = (g) => formDialog({
    title: `${g.vmid} ${g.name} nicht sichern?`, ic: "archive", button: "Nicht sichern",
    text: `Für Gäste, die keine Sicherung brauchen – etwa ein Testsystem. ${guestKind(g.type) === "CT" ? "Der Container" : "Die VM"} zählt dann nicht mehr als „in keinem Sicherungsjob“, und die Übersicht meldet ${guestKind(g.type) === "CT" ? "ihn" : "sie"} nicht. Kommt ${guestKind(g.type) === "CT" ? "er" : "sie"} in einen Sicherungsjob, wird gelöscht oder umbenannt, fällt die Markierung weg.`,
    fields: [{ name: "note", label: "Grund", placeholder: "z. B. Testsystem, wird bei Bedarf neu aufgesetzt", value: "", wide: true, hint: "Freiwillig. Steht in der Liste und im Notfallhandbuch." }],
    submit: async (v) => { await PUT(`/api/guests/nobackup/${enc(g.cluster)}/${g.vmid}`, { on: true, note: v.note }); toast(`${g.vmid} ${g.name} wird nicht mehr gemeldet.`); await load(); },
  });
  // The views count and filter at once: "issues" is every gap or overdue link, "nojob" as the
  // overview counts it, "skipped" the guests not backed up on purpose.
  const VIEWS = [["all", "Alle", () => true], ["ok", "Vollständig", (g) => !g.no_backup && g.chain.state === "ok"], ["issues", "Zu prüfen", (g) => !g.no_backup && g.chain.state !== "ok"],
    ["nojob", "Ohne Job", (g) => !g.in_job && !g.no_backup], ["skipped", "Bewusst ohne", (g) => !!g.no_backup]];
  // Columns of the chain; one that no guest uses is left out and named once above the table.
  const LINKS = [["copy", "Außer Haus", "Kopie außer Haus (zweiter Server oder Cloud)", "/kopierjobs"], ["usb", "USB-Platte", "USB-Platte im Wechsel", "/wechselplatten"], ["test", "Restore-Test", "Restore-Test", "/restoretests"]];
  const rank = (g) => g.no_backup ? 3 : { bad: 0, warn: 1 }[g.chain.state] ?? 2;
  const draw = () => {
    if (token !== pageToken || !data) return;
    const all = data.guests, backed = all.filter((g) => !g.no_backup);
    const count = (k) => all.filter(VIEWS.find((v) => v[0] === k)[2]).length;
    // a filter shows just its guests: the unusual backups stay out of the way then
    qs("[data-top]", el).innerHTML = (view === "all" ? anomalyPanel() : "") + (data.errors || []).map((e) => {
      const c = state.clusters.find((x) => e.startsWith(x.name + ": "));
      return c && e.includes("fehlen Rechte") ? `<div style="margin:12px">${permCallout(c, (e.match(/\(([^)]*)\)/) || ["", ""])[1].split(", ").filter(Boolean))}</div>` : callout("red", "Nicht alles erreichbar", esc(e));
    }).join("");
    qs("[data-views]", el).innerHTML = VIEWS.filter(([k]) => ["all", "ok", "issues"].includes(k) || k === view || count(k)).map(([k, l]) => {
      const n = count(k), tone = k === "ok" ? "green" : k === "issues" && n ? (backed.some((g) => g.chain.state === "bad") ? "rose" : "amber") : "";
      return `<button type="button" data-view="${k}" aria-pressed="${k === view}">${tone ? `<span class="chain-dot ${tone}" aria-hidden="true"></span>` : ""}${l} <b>${n}</b></button>`;
    }).join("");
    qsa("[data-view]", el).forEach((b) => b.onclick = () => { view = b.dataset.view; draw(); qs(`[data-view="${view}"]`, el).focus(); });

    const cols = LINKS.filter(([k]) => backed.some((g) => g.chain[k].state !== "none")), unused = LINKS.filter((x) => !cols.includes(x));
    const withRto = backed.filter((g) => g.rto), over = withRto.filter((g) => g.rto.over).length, assumed = withRto.filter((g) => g.rto.basis === "assumed").length;
    const speed = backed.some((g) => g.speed && g.speed.points.length);
    qs("[data-info]", el).innerHTML = [
      withRto.length ? `Alles nacheinander wiederherstellen: <b>ca. ${rtoText(withRto.reduce((a, g) => a + rtoTotal(g.rto), 0))}</b>${over ? ` · <span class="warnc">${over} über der Ziel-Zeit</span>` : withRto.some((g) => g.rto.target) ? " · alle in der Ziel-Zeit" : ""}${assumed ? ` · ${assumed} ohne Messwert, angenommen 100 MB/s` : ""}` : "",
      backed.length && unused.length ? `Noch nicht eingerichtet: ${unused.map(([, , l, href]) => `<a href="${href}" data-go>${l}</a>`).join(", ")}` : "",
    ].filter(Boolean).map((x) => `<span>${x}</span>`).join("");

    const list = all.filter(VIEWS.find((v) => v[0] === view)[2]).filter((g) => !filter || `${g.vmid} ${g.name} ${g.node} ${g.cluster_name}`.toLowerCase().includes(filter))
      .sort((a, b) => rank(a) - rank(b) || a.vmid - b.vmid);
    const span = 1 + cols.length + (withRto.length ? 1 : 0) + (speed ? 1 : 0);
    const row = (g) => {
      const where = [...g.backups, ...g.seen].map((b) => `${b.server_name} / ${b.store}: ${b.count} ${b.count === 1 ? "Stand" : "Stände"}${b.seen ? " (Platte zuletzt gelesen " + fmtAgo(b.seen) + ")" : ""}`).join("\n");
      const key = `${g.cluster}|${g.vmid}`, on = g.status === "running", place = [g.node, state.clusters.length > 1 && g.cluster_name !== g.node ? g.cluster_name : ""].filter(Boolean).map(esc).join(" · ");
      return `<tr><td class="g-name"><div class="t-main" title="${esc(g.name)}"><span class="dot ${on ? "green" : ""}" title="${on ? "läuft" : "ausgeschaltet"}"></span> ${esc(g.name || String(g.vmid))}</div><div class="t-sub">${guestKind(g.type)} ${g.vmid} · ${place}${on ? "" : g.status === "stopped" ? " · aus" : " · " + esc(g.status)}</div></td>
        ${g.no_backup && g.chain.backup.state === "none" ? `<td class="g-skip" colspan="${span}">${noBackupText(g)}</td>`
          : `<td data-l="Sicherung"${where ? ` title="${esc(where)}"` : ""}>${chainCell(g.chain.backup, "Sicherung")}${!g.no_backup && !g.in_job && can("admin") ? `<div class="t-sub"><button class="link-btn" type="button" data-nobackup="${key}">Nicht sichern …</button></div>` : ""}${g.no_backup ? `<div class="t-sub g-note">${noBackupText(g, true)}</div>` : ""}</td>
        ${cols.map(([k, l, tip]) => `<td data-l="${l}">${chainCell(g.chain[k], tip)}</td>`).join("")}
        ${withRto.length ? `<td data-l="Restore-Dauer">${rtoCell(g)}</td>` : ""}${speed ? `<td data-l="Tempo">${speedCell(g.speed)}</td>` : ""}`}
        <td class="act"><div class="g-act"><button class="btn gray sm" type="button" data-backup="${key}" title="Jetzt sichern" aria-label="${esc(g.name)} jetzt sichern">${icon("download")}<span>Sichern</span></button><button class="btn gray sm" type="button" data-restore="${key}" ${g.backups.length ? `title="Wiederherstellen"` : `disabled title="Noch keine Sicherung"`} aria-label="${esc(g.name)} wiederherstellen">${icon("restore")}<span>Wiederherstellen</span></button></div></td></tr>`;
    };
    qs("[data-rows]", el).innerHTML = list.length ? `<div class="table-wrap"><table class="resp guest-table"><thead><tr><th>Gast</th><th>Sicherung</th>${cols.map(([, l, tip]) => `<th title="${esc(tip)}">${l}</th>`).join("")}${withRto.length ? `<th title="So lange dauert es, den Gast zurückzuspielen">Restore-Dauer</th>` : ""}${speed ? `<th title="Lesetempo der letzten Sicherung">Tempo</th>` : ""}<th></th></tr></thead><tbody>${list.map(row).join("")}</tbody></table></div>`
      : `<div class="flush-pad">${empty(!all.length ? "Keine VMs oder Container" : view === "issues" && !filter ? "Alles in Ordnung" : "Nichts gefunden", !all.length ? "Zuerst unter „Proxmox VE“ eine Verbindung eintragen." : view === "issues" && !filter ? "Kein Gast hat eine Lücke oder ist bald fällig." : "", "", "archive")}</div>`;
    fitGuests(el);
    bindCopy(el);
    const find = (v) => { const [c, id] = v.split("|"); return data.guests.find((g) => g.cluster === c && String(g.vmid) === id); };
    qsa("[data-backup]", el).forEach((b) => b.onclick = () => backupNow(find(b.dataset.backup)));
    qsa("[data-restore]", el).forEach((b) => b.onclick = () => { const g = find(b.dataset.restore); go(`/wiederherstellen?cluster=${enc(g.cluster)}&vmid=${g.vmid}`); });
    qsa("[data-rto]", el).forEach((b) => b.onclick = () => rtoGuestDialog(find(b.dataset.rto)));
    qsa("[data-nobackup]", el).forEach((b) => b.onclick = () => noBackupDialog(find(b.dataset.nobackup)));
    qsa("[data-nobackup-off]", el).forEach((b) => b.onclick = () => {
      const g = find(b.dataset.nobackupOff);
      run(b, async () => { await PUT(`/api/guests/nobackup/${enc(g.cluster)}/${g.vmid}`, { on: false }); toast(`${g.vmid} ${g.name} wird wieder gemeldet.`); await load(); });
    });
    const def = qs("[data-rto-default]", el);
    if (def) { def.hidden = !withRto.length; qs("span", def).textContent = `Ziel-Zeit${rtoSet.default ? ": " + minText(rtoSet.default) : ""}`; def.onclick = rtoDefaultDialog; }
    qsa("[data-ack]", el).forEach((b) => b.onclick = () => ackAnomaly(b, anomalies, b.dataset.ack, load));
  };
  el.innerHTML = pageHead("VMs & Container", "Für jeden Gast: letzte Sicherung, Kopien, Restore-Test und wie lange das Zurückspielen dauert.",
    `${can("admin") ? `<button class="btn gray" type="button" data-rto-default hidden>${icon("clock")} <span>Ziel-Zeit</span></button>` : ""}<button class="btn gray" type="button" data-proof>${icon("shield")} Nachweis</button>`) +
    `<div data-top></div><div class="panel flush guest-panel"><div class="guest-head"><div class="views" role="group" aria-label="Ansicht" data-views></div><input type="search" data-q placeholder="Suchen: Name, ID, Knoten …" aria-label="Gäste suchen"></div>
      <div class="guest-info" data-info></div><div data-rows><div class="flush-pad flex"><span class="spinner"></span> Lade …</div></div></div>`;
  let width = 0;
  new ResizeObserver(([x]) => { if (x.contentRect.width !== width) { width = x.contentRect.width; fitGuests(el); } }).observe(qs(".guest-panel", el));
  qs("[data-proof]", el).onclick = () => proofDialog();
  qs("[data-q]", el).oninput = (e) => { filter = e.target.value.trim().toLowerCase(); draw(); };
  const load = async () => {
    const [g, an, rt] = await Promise.all([GET("/api/guests"), GET("/api/anomalies").catch(() => ({ anomalies: [] })), GET("/api/rto").catch(() => rtoSet)]);
    data = g;
    rtoSet = rt;
    anomalies = an.anomalies || [];
    draw();
  };
  await load();
  every(60000, token, load);
};

async function backupNow(g) {
  let storages = [];
  try { storages = (await GET(`/api/pve/${g.cluster}/nodes/${enc(g.node)}/storages?content=backup`)).storages; } catch (e) { return toastErr(e); }
  const pbsFirst = [...storages].sort((a, b) => (b.type === "pbs") - (a.type === "pbs"));
  formDialog({
    title: `${g.vmid} ${g.name} jetzt sichern`, ic: "download", button: "Sicherung starten",
    fields: [
      { name: "storage", label: "Ziel", type: "select", options: pbsFirst.length ? pbsFirst.map((s) => [s.storage, `${s.storage} (${s.type === "pbs" ? "Backup-Server" : s.type})`]) : [["", "Kein Backup-Speicher – unter Datastores mit Proxmox VE verbinden"]] },
      { name: "mode", label: "Modus", type: "select", value: "snapshot", options: [["snapshot", "Snapshot (läuft weiter)"], ["suspend", "Anhalten"], ["stop", "Herunterfahren"]] },
      { name: "notes", label: "Notiz", placeholder: "z. B. vor dem Update", wide: true },
    ],
    submit: async (v) => {
      const r = await POST("/api/guests/backup", { cluster: g.cluster, node: g.node, vmid: g.vmid, storage: v.storage, mode: v.mode, notes: v.notes });
      showTask(r.source, r.upid, `Sicherung ${g.vmid} ${g.name}`);
    },
  });
}

// ---------- Wiederherstellen ----------
const b64 = (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str)));
const unb64 = (str) => { try { return new TextDecoder().decode(Uint8Array.from(atob(str), (c) => c.charCodeAt(0))); } catch (e) { return str; } };

PAGES["/wiederherstellen"] = async (el, token) => {
  await loadConn();
  const q = new URLSearchParams(location.search);
  const srcKey = q.get("src");
  el.innerHTML = pageHead("Wiederherstellen", "Lade …");
  if (srcKey) {
    const [server, store] = srcKey.split("|");
    const srcs = await GET("/api/restore/sources");
    const src = (srcs.sources || []).find((x) => x.server === server && x.store === store);
    if (token !== pageToken) return;
    if (src && q.get("vmid") && src.mounted) {
      const list = (await GET(`/api/restore/source?pbs=${enc(server)}&store=${enc(store)}`)).guests;
      if (token !== pageToken) return;
      const sg = list.find((x) => String(x.vmid) === q.get("vmid") && (!q.get("type") || x.type === q.get("type")) && (x.ns || "") === (q.get("ns") || ""));
      if (sg) return restoreGuest(el, token, { ...sg, backups: [{ server, server_name: src.server_name, store, ns: sg.ns || "", count: sg.count, last: sg.last_backup }] }, src);
    }
    return restoreStart(el, token, srcs, src, src ? "" : store);
  }
  if (q.get("vmid")) {
    const g = (await GET("/api/guests")).guests.find((x) => x.backups.length && x.cluster === q.get("cluster") && String(x.vmid) === q.get("vmid"));
    if (token !== pageToken) return;
    if (g) return restoreGuest(el, token, g);
  }
  const srcs = await GET("/api/restore/sources");
  if (token === pageToken) restoreStart(el, token, srcs, null);
};

const SRC_ICON = { datastore: "database", share: "folder", usb: "disk" };
const SRC_KIND = { datastore: "Datastore", share: "NAS-Freigabe", usb: "USB-Platte" };
const srcHref = (x) => `/wiederherstellen?src=${enc(x.server + "|" + x.store)}`;
function srcState(x) {
  if (x.mounted) return pill("Bereit", "green", true);
  if (x.kind === "usb" && x.present) return pill("Angesteckt, nicht eingehängt", "amber");
  if (x.kind === "usb") return pill("Nicht angesteckt");
  return pill("Nicht verfügbar", "rose");
}

async function mountSource(btn, x, done) {
  const ok = await run(btn, async () => {
    const r = await POST(`/api/pbs/${x.server}/datastores/${enc(x.store)}/mount`);
    if (r.upid) {
      let stopped = false;
      for (let i = 0; i < 60 && !stopped; i++) {
        await new Promise((res) => setTimeout(res, 1000));
        const st = await GET(`/api/tasks/log?source=${enc("pbs:" + x.server)}&upid=${enc(r.upid)}`).catch(() => null);
        if (st && st.status && st.status.status === "stopped") {
          // "WARNINGS: n" is a finished mount with remarks, not a failure
          const es = st.status.exitstatus || "";
          if (es !== "OK" && !es.startsWith("WARNINGS")) throw new Error("Einhängen fehlgeschlagen: " + es);
          stopped = true;
        }
      }
      if (!stopped) throw new Error("Das Einhängen läuft noch – unter Aufgaben nachsehen.");
    }
    return true;
  }, `„${x.label}“ ist eingehängt.`);
  if (ok) done();
}

// Steps 1 and 2 on one page: a click on a source (all backups, one datastore / NAS share / USB
// disk) shows its servers below. sel is the source chosen at first, null for all backups.
function restoreStart(el, token, srcs, sel, lost = "") {
  const sources = srcs.sources || [];
  const card = (i, off, ic, name, sub, rest) => `<div class="src-card ${off ? "off" : ""}" data-src="${i}">
          <div class="flex" style="flex-wrap:nowrap">${icon(ic)}<div class="grow"><button class="src-pick" type="button" aria-pressed="false">${esc(name)}</button><div class="t-sub">${sub}</div></div><span class="src-on">${icon("check")}</span></div>${rest}</div>`;
  el.innerHTML = pageHead("Wiederherstellen", can("operator") ? "Einzelne Dateien und Ordner aus einer Sicherung holen oder eine ganze VM bzw. einen Container zurückspielen." : "Einzelne Dateien und Ordner aus einer Sicherung herunterladen: Quelle, Server und Stand wählen, dann die Dateien.",
    `<button class="btn gray" type="button" data-proof>${icon("shield")} Sicherungsnachweis</button>`) +
    (lost ? callout("red", "Quelle nicht gefunden", esc(lost)) : "") +
    (srcs.errors || []).map((e) => callout("red", "Nicht alles erreichbar", esc(e))).join("") + `<div data-errs></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">1. Quelle wählen</div></div>
      <div class="src-cards">
        ${card(-1, false, "archive", "Alle Sicherungen", "alle eingehängten Datastores", "")}
        ${sources.map((x, i) => card(i, x.kind === "usb" && !x.present, SRC_ICON[x.kind], x.label, `${SRC_KIND[x.kind]} · ${esc(x.server_name)}${x.label !== x.store ? " · " + esc(x.store) : ""}`,
          `<div class="flex">${srcState(x)}</div>
          ${x.total ? usageBar(x.used, x.total) : ""}
          ${!x.mounted && x.kind === "usb" && x.present ? `<div class="flex"><button class="btn sm" type="button" data-mount="${i}">${icon("download")} Einhängen</button></div>` : ""}`)).join("")}
      </div></div>
    <div class="panel flush src-list" data-list><div class="panel-head"><div><div class="panel-title">2. Server wählen</div><div class="muted small" data-from></div></div>
      <div class="flex"><span data-act></span><input type="search" data-q placeholder="Suchen: Name, ID …" aria-label="Server suchen" style="width:240px"></div></div><div data-rows></div></div>`;
  const list = qs("[data-list]", el), rowsBox = qs("[data-rows]", list), search = qs("[data-q]", list), act = qs("[data-act]", list);
  const mount = (b, x) => mountSource(b, x, () => go(srcHref(x)));
  qsa("[data-mount]", el).forEach((b) => b.onclick = () => mount(b, sources[+b.dataset.mount]));
  qs("[data-proof]", el).onclick = () => proofDialog();

  let guests = [];
  const serverCell = (x, sub) => `<td data-l="Server"><div class="t-main"><span class="tag mono">${guestKind(x.type)}</span> ${x.vmid} ${esc(x.name || "")}</div><div class="t-sub">${sub}</div></td>`;
  const state = (x) => x.status === "running" ? '<span class="dot green"></span> läuft' : esc(x.status || "");
  const draw = () => {
    const f = search.value.trim().toLowerCase(), x = sel;
    const rows = guests.filter((g) => !f || `${g.vmid} ${g.name} ${g.node} ${g.cluster_name} ${g.ns || ""}`.toLowerCase().includes(f));
    rowsBox.innerHTML = rows.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Server</th><th>System</th><th>Letzte Sicherung${x ? " hier" : ""}</th><th>${x ? "Stände" : "Gesichert auf"}</th><th></th></tr></thead><tbody>
      ${rows.map((g) => `<tr>${serverCell(g, (x && !g.exists ? "" : state(g)) + (g.ns ? `${x && !g.exists ? "" : " · "}Namespace ${esc(g.ns)}` : ""))}
        <td data-l="System" class="small">${x && !g.exists ? '<span class="muted">in keinem verbundenen Proxmox VE</span>' : `${esc(g.cluster_name)}<div class="t-sub">${esc(g.node)}</div>`}</td>
        <td data-l="Letzte Sicherung">${fmtTime(g.last_backup, true)}<div class="t-sub">${fmtAgo(g.last_backup)}</div></td>
        ${x ? `<td data-l="Stände" class="small">${g.count}</td>` : `<td data-l="Gesichert auf" class="small">${g.backups.map((b) => esc(b.store)).join(", ")}</td>`}
        <td class="act"><a class="btn sm" href="${x ? `${srcHref(x)}&vmid=${enc(g.vmid)}&type=${enc(g.type)}${g.ns ? "&ns=" + enc(g.ns) : ""}` : `/wiederherstellen?cluster=${enc(g.cluster)}&vmid=${g.vmid}`}" data-go>${icon("restore")} Auswählen</a></td></tr>`).join("")}
      </tbody></table></div>` : `<div class="flush-pad">${empty(guests.length ? "Nichts gefunden" : x ? "Auf dieser Quelle liegen keine Sicherungen" : "Keine Sicherungen gefunden", guests.length ? "Nichts passt zur Suche." : x ? "" : "Sobald eine VM oder ein Container gesichert wurde, erscheint er hier.", "", "archive")}</div>`;
  };
  search.oninput = draw;

  // select shows the servers of a source. Lists already read are kept until the page is left.
  const read = new Map();
  let turn = 0;
  const select = async (x) => {
    const n = ++turn;
    sel = x;
    guests = [];
    const i = x ? sources.indexOf(x) : -1;
    qsa("[data-src]", el).forEach((c) => { const on = +c.dataset.src === i; c.classList.toggle("on", on); qs(".src-pick", c).setAttribute("aria-pressed", on); });
    qs("[data-from]", list).textContent = x ? `Sicherungen auf „${x.label}“` : "Alle Sicherungen";
    history.replaceState({}, "", x ? srcHref(x) : "/wiederherstellen");
    act.innerHTML = x && x.kind === "usb" && x.mounted && can("operator") ? `<button class="btn gray" type="button" data-eject>${icon("eject")} Platte aushängen</button>` : "";
    const ej = qs("[data-eject]", act);
    if (ej) ej.onclick = () => run(ej, async () => { await POST(`/api/pbs/${x.server}/datastores/${enc(x.store)}/unmount`); await new Promise((r) => setTimeout(r, 2500)); go("/wiederherstellen"); }, `„${x.label}“ wird ausgehängt und kann danach abgezogen werden.`);
    const usable = !x || x.mounted;
    search.hidden = !usable;
    if (!usable) {
      const plugged = x.kind === "usb" && x.present;
      rowsBox.innerHTML = `<div class="src-note">${plugged
        ? callout("yellow", "Die Platte steckt, ist aber nicht eingehängt", "Zum Wiederherstellen muss sie eingehängt sein.", `<button class="btn sm" type="button" data-mount2>${icon("download")} Einhängen</button>`)
        : callout("yellow", x.kind === "usb" ? "Die Platte ist nicht angesteckt" : "Die Quelle ist nicht verfügbar", x.kind === "usb" ? "Bitte die USB-Platte anstecken und die Seite neu laden." : esc(x.error || ""), `<button class="btn gray sm" type="button" data-reload>${icon("refresh")} Neu laden</button>`)}</div>`;
      const m = qs("[data-mount2]", rowsBox), rl = qs("[data-reload]", rowsBox);
      if (m) m.onclick = () => mount(m, x);
      if (rl) rl.onclick = render;
      return;
    }
    if (!read.has(i)) {
      rowsBox.innerHTML = `<div class="flush-pad flex"><span class="spinner"></span> Lade …</div>`;
      try {
        if (x) read.set(i, (await GET(`/api/restore/source?pbs=${enc(x.server)}&store=${enc(x.store)}`)).guests);
        else {
          const data = await GET("/api/guests");
          if (token !== pageToken) return;
          read.set(i, data.guests.filter((g) => g.backups.length));
          qs("[data-errs]", el).innerHTML = (data.errors || []).map((e) => callout("red", "Nicht alles erreichbar", esc(e))).join("");
        }
      } catch (e) {
        if (token === pageToken && n === turn) rowsBox.innerHTML = `<div class="src-note">${callout("red", "Inhalt nicht lesbar", esc(e.message))}</div>`;
        return;
      }
    }
    if (token !== pageToken || n !== turn) return; // another source was clicked meanwhile
    guests = read.get(i);
    draw();
  };
  qsa("[data-src]", el).forEach((c) => qs(".src-pick", c).onclick = () => {
    select(sources[+c.dataset.src] || null);
    // Cards stacked on a phone: bring the list into view, the click would seem to do nothing.
    if (list.getBoundingClientRect().top > innerHeight * 0.75) list.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  select(sel);
  if (can("admin")) restoreOthers(el.appendChild(document.createElement("div")));
}

// restoreOthers lists the backups that are no guest: the Proxmox VE hosts (files and the
// commands for rebuilding a node), the Linux servers and the configuration of this appliance. Administrators
// only – host backups hold the passwords of Proxmox VE, the configuration replaces everything.
async function restoreOthers(box) {
  const token = pageToken;
  box.innerHTML = `<div class="panel flex"><span class="spinner"></span> Lade Host- und Appliance-Sicherungen …</div>`;
  const [hb, sb, lx] = await Promise.all([GET("/api/hostbackup").catch(() => null), GET("/api/selfbackup/found").catch(() => null), GET("/api/linuxservers").catch(() => null)]);
  if (token !== pageToken) return;
  const hosts = [];
  for (const v of hb?.clusters || []) {
    for (const n of v.nodes || []) {
      if (n.snapshots?.length) hosts.push({ v, n });
    }
  }
  const cfg = sb?.backups || [];
  const where = (list) => [...new Set(list.map((b) => b.store))].map(esc).join(", ");
  const rows = hosts.map(({ v, n }) => `<tr><td data-l="Sicherung"><div class="t-main"><span class="tag mono">Host</span> ${esc(n.node)}</div><div class="t-sub">${esc(v.cluster_name)} · /etc, /root, Systeminfo</div></td>
      <td data-l="Letzte Sicherung">${fmtTime(n.snapshots[0].time, true)}<div class="t-sub">${fmtAgo(n.snapshots[0].time)}</div></td>
      <td data-l="Stände" class="small">${n.snapshots.length}</td>
      <td data-l="Gesichert auf" class="small">${esc(v.target?.datastore || "")}</td>
      <td class="act"><a class="btn sm" href="/hosts?cluster=${enc(v.cluster)}&node=${enc(n.node)}" data-go>${icon("restore")} Auswählen</a></td></tr>`);
  for (const v of (lx?.servers || []).filter((x) => x.snapshots.length)) {
    rows.push(`<tr><td data-l="Sicherung"><div class="t-main"><span class="tag mono">${v.pbs ? "PBS" : "Linux"}</span> ${esc(v.name)}</div><div class="t-sub">${v.pbs ? "Konfiguration des Backup-Servers" : esc(v.paths.join(", "))} · Systeminfo</div></td>
      <td data-l="Letzte Sicherung">${fmtTime(v.snapshots[0].time, true)}<div class="t-sub">${fmtAgo(v.snapshots[0].time)}</div></td>
      <td data-l="Stände" class="small">${v.snapshots.length}</td>
      <td data-l="Gesichert auf" class="small">${esc(v.store)}${v.ns ? " / " + esc(v.ns) : ""}</td>
      <td class="act"><a class="btn sm" href="/linux-server?id=${enc(v.id)}" data-go>${icon("restore")} Auswählen</a></td></tr>`);
  }
  rows.push(`<tr><td data-l="Sicherung"><div class="t-main"><span class="tag mono">PK95</span> Diese Appliance</div><div class="t-sub">Einstellungen, Verbindungen, Pläne, Konten</div></td>
      <td data-l="Letzte Sicherung">${cfg.length ? `${fmtTime(cfg[0].time, true)}<div class="t-sub">${fmtAgo(cfg[0].time)}</div>` : '<span class="muted">keine im Datastore – aus Datei möglich</span>'}</td>
      <td data-l="Stände" class="small">${cfg.length || "—"}</td>
      <td data-l="Gesichert auf" class="small">${where(cfg)}</td>
      <td class="act"><button class="btn sm" type="button" data-cfgrestore>${icon("restore")} Wiederherstellen</button></td></tr>`);
  box.innerHTML = `<div class="panel flush"><div class="panel-head"><div class="panel-title">Hosts, Linux-Server und diese Appliance</div></div>
    <div class="table-wrap"><table class="resp"><thead><tr><th>Sicherung</th><th>Letzte Sicherung</th><th>Stände</th><th>Gesichert auf</th><th></th></tr></thead><tbody>${rows.join("")}</tbody></table></div>
    ${hosts.length ? "" : `<p class="hint" style="padding:0 16px 12px">Noch keine Host-Sicherung – einrichten unter <a href="/hosts" data-go>Hosts</a>.</p>`}</div>`;
  qs("[data-cfgrestore]", box).onclick = () => restoreConfigDialog();
}

// deleteGuestDialog deletes all backups of a guest: it shows where they lie (all Backup Servers
// and datastores), warns while a backup job still saves the guest, and wants the ID typed.
// Protected backups stay; disks that are not plugged in are listed but cannot be cleaned now.
// cluster is the guest's Proxmox VE (optional): only places that belong to it are ticked at first.
async function deleteGuestDialog(typ, id, name, done, cluster) {
  const kind = typ === "ct" ? "Container" : "VM";
  const d = openDialog(`${dlgHead({ ic: "trash", tone: "red", title: `Alle Sicherungen von ${kind} ${esc(id)}${name ? " " + esc(name) : ""} löschen`, text: "Gelöschte Sicherungen lassen sich nicht zurückholen. Der Platz wird beim nächsten „Speicher freigeben“ frei." })}
    <form class="dlg-body" data-form novalidate><div data-body><div class="flex"><span class="spinner"></span> Suche auf allen Backup-Servern …</div></div></form>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Abbrechen</button><button class="btn red" type="button" data-go-del disabled>Löschen</button></div>`, "wide");
  qs("[data-form]", d).addEventListener("submit", (e) => e.preventDefault());
  let r;
  try { r = await GET(`/api/guests/backups?type=${typ}&bid=${enc(id)}${cluster ? "&cluster=" + enc(cluster) : ""}`); }
  catch (e) { qs("[data-body]", d).innerHTML = `<div class="form-error">${esc(e.message)}</div>`; return; }
  const kindName = { fixed: "", cloud: "Cloud", usb: "Wechselplatte", archive: "Archiv-Platte" };
  const body = qs("[data-body]", d);
  body.innerHTML = (r.in_job.length ? callout("yellow", `Noch im Sicherungsjob (${esc(r.in_job.join(", "))})`,
      `Der nächste Lauf legt wieder eine Sicherung an. Erst unter <a href="/jobs" data-go>Sicherungsjobs</a> herausnehmen oder in Proxmox VE ausschließen.`) : "") +
    (r.errors.length ? callout("yellow", "Nicht alles erreichbar", esc(r.errors.join(" · "))) : "") +
    (r.places.some((p) => p.mounted && !p.match) ? callout("yellow", "Nicht alles angehakt", "Manche Orte können Sicherungen eines anderen Gastes mit derselben ID enthalten (anderer Cluster). Bitte Cluster und Namen prüfen.") : "") +
    (r.places.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th></th><th>Wo</th><th class="num">Stände</th><th>Neueste</th></tr></thead><tbody>
      ${r.places.map((p, i) => `<tr><td><input type="checkbox" data-place="${i}" ${p.mounted ? (p.match ? "checked" : "") : "disabled"} aria-label="${esc(p.server_name)} / ${esc(p.store)}${p.ns ? " / " + esc(p.ns) : ""}"></td>
        <td data-l="Wo"><b>${esc(p.server_name)} / ${esc(p.store)}${p.ns ? " / " + esc(p.ns) : ""}</b>${kindName[p.kind] ? ` ${pill(kindName[p.kind], "blue")}` : ""}${p.label ? `<div class="t-sub">${esc(p.label)}</div>` : ""}
          ${p.cluster || p.guest ? `<div class="t-sub">${[p.cluster ? "Cluster " + esc(p.cluster) : "", p.guest ? "Name " + esc(p.guest) : ""].filter(Boolean).join(" · ")}</div>` : ""}
          ${p.mounted ? "" : `<div class="t-sub">nicht angesteckt – beim nächsten Anstecken hier löschen</div>`}</td>
        <td data-l="Stände" class="num">${p.count}${p.protected ? `<div class="t-sub">${p.protected} geschützt, bleib${p.protected === 1 ? "t" : "en"}</div>` : ""}</td>
        <td data-l="Neueste">${fmtTime(p.last, true)}</td></tr>`).join("")}</tbody></table></div>
      <div class="field"><label class="fl" for="del-confirm">Zur Bestätigung die ID <b class="mono">${esc(id)}</b> eintippen</label><input type="text" id="del-confirm" class="mono" data-confirm autocomplete="off" inputmode="numeric"></div>
      <div class="field"><label class="fl" for="del-pw">Und dein Passwort</label><input type="password" id="del-pw" data-pw autocomplete="current-password"><span class="err" data-err hidden></span></div>`
    : empty("Keine Sicherungen gefunden", "Auf keinem verbundenen Backup-Server liegt eine Sicherung davon.", "", "archive"));
  qsa("a[data-go]", body).forEach((a) => a.addEventListener("click", () => d.close()));
  const btn = qs("[data-go-del]", d);
  const chosen = () => qsa("[data-place]", d).filter((c) => c.checked).map((c) => r.places[+c.dataset.place]);
  const update = () => {
    const list = chosen();
    const n = list.reduce((a, p) => a + p.count - p.protected, 0);
    btn.textContent = n === 1 ? "1 Sicherung löschen" : `${n} Sicherungen löschen`;
    btn.disabled = !n || (qs("[data-confirm]", d) || {}).value !== id || !(qs("[data-pw]", d) || {}).value;
  };
  body.addEventListener("input", update);
  body.addEventListener("change", update);
  update();
  btn.onclick = async () => {
    btn.disabled = true;
    d.dataset.busy = "1";
    btn.innerHTML = `<span class="spinner"></span> Löscht …`;
    const errBox = qs("[data-err]", d);
    errBox.hidden = true;
    let token;
    try { token = (await POST("/api/account/confirm", { password: qs("[data-pw]", d).value })).token; }
    catch (e) {
      delete d.dataset.busy;
      errBox.hidden = false;
      errBox.textContent = e.message;
      qs("[data-pw]", d).select();
      update();
      return;
    }
    try {
      const places = chosen().map((p) => `${p.server}/${p.store}${p.ns ? "/" + p.ns : ""}`).join(",");
      const res = await DEL(`/api/guests/backups?type=${typ}&bid=${enc(id)}&confirm=${enc(qs("[data-confirm]", d).value)}&places=${enc(places)}`, confirmHeader(token));
      delete d.dataset.busy;
      d.close();
      const extra = [res.kept.length ? `Geschützt geblieben: ${res.kept.join(", ")}` : "", res.failed.length ? `Nicht gelöscht: ${res.failed.join("; ")}` : ""].filter(Boolean).join(" · ");
      toast(`${res.deleted} ${res.deleted === 1 ? "Sicherung" : "Sicherungen"} von ${kind} ${id} gelöscht.${extra ? " " + extra : ""}`, res.failed.length ? "error" : "ok");
      done();
    } catch (e) { delete d.dataset.busy; toastErr(e); update(); }
  };
}

// Step 2 and 3: which backup, then files or the whole guest.
async function restoreGuest(el, token, g, source) {
  const typ = g.type === "lxc" ? "ct" : "vm";
  const kind = typ === "ct" ? "Container" : "VM";
  // browse is the open folder path of the file browser; it survives switching to another backup.
  let src = 0, snaps = [], sel = null, browse = null, odd = new Map(); // odd: time → finding of an unusual backup
  const where = g.node ? `${kind} auf ${esc(g.node)} (${esc(g.cluster_name)})` : `${kind}, in keinem verbundenen Proxmox VE – wird in ${esc(g.cluster_name)} wiederhergestellt`;
  if (token === pageToken) drawTitle(`${g.vmid} ${g.name || ""} wiederherstellen`);
  el.innerHTML = pageHead(`${g.vmid} ${esc(g.name || "")} wiederherstellen`, where + (source ? ` · Quelle: ${esc(source.label)}` : ""), "",
    source ? [srcHref(source), "Zurück zu „" + source.label + "“"] : ["/wiederherstellen", "Anderen Server wählen"]) +
    `<div class="grid grid-restore">
      <div class="panel flush"><div class="panel-head"><div class="panel-title">1. Stand wählen</div>${can("admin") ? `<button class="link-btn small" type="button" data-delall>Alle Sicherungen löschen …</button>` : ""}</div>
        ${g.backups.length > 1 ? `<div style="padding:0 16px 12px">${field({ name: "src", label: "Sicherungen auf", type: "select", options: g.backups.map((b, i) => [i, `${b.server_name} / ${b.store}${b.ns ? " / " + b.ns : ""} (${b.count})`]) })}</div>` : `<p class="panel-intro">${esc(g.backups[0].server_name)} / ${esc(g.backups[0].store)}${g.backups[0].ns ? " / " + esc(g.backups[0].ns) : ""}</p>`}
        <div data-snaps><div class="row flex"><span class="spinner"></span> Lade …</div></div></div>
      <div data-right></div></div>`;
  const srcSel = qs('[name="src"]', el);
  if (srcSel) srcSel.onchange = () => { src = +srcSel.value; loadSnaps(); };
  const delAll = qs("[data-delall]", el);
  if (delAll) delAll.onclick = () => deleteGuestDialog(typ, String(g.vmid), g.name, () => go("/wiederherstellen"), g.node ? g.cluster : "");
  const queryAt = (t) => { const b = g.backups[src]; return `cluster=${enc(g.cluster)}&pbs=${enc(b.server)}&store=${enc(b.store)}${b.ns ? "&ns=" + enc(b.ns) : ""}&type=${typ}&bid=${g.vmid}&time=${t}`; };
  const query = () => queryAt(sel);
  // ver lets the file browser look at the other backups: versions of a file, open one of them.
  const ver = {
    times: () => snaps.map((sn) => sn["backup-time"]), queryAt,
    pick: (t) => {
      const r = qs(`[name="snap"][value="${t}"]`, el);
      if (!r) return;
      r.checked = true;
      r.closest("label").scrollIntoView({ block: "nearest" });
      sel = t;
      drawRight();
    },
  };

  // oddNote says what was unusual about the chosen backup.
  const oddNote = () => {
    const a = odd.get(sel);
    if (!a) return "";
    const sn = snaps.find((x) => x["backup-time"] === sel) || {};
    const before = snaps.find((x) => x["backup-time"] < sel && !odd.has(x["backup-time"])); // newest first
    const kept = snaps.find((x) => x["backup-time"] === a.kept);
    const parts = [a.kind === "shrink" ? "Vielleicht wurden Daten gelöscht oder eine Platte fehlt in der Sicherung." : "Das kann ein Update, eine Datenbank oder ein Umzug von Daten sein – oder ein Trojaner, der Dateien verschlüsselt."];
    // The note of a backup is the name of the guest: another one before means the ID was probably reused.
    if (before && before.comment && g.name && sn.comment === g.name && before.comment !== g.name) parts.push(`Der Stand vom ${fmtTime(before["backup-time"], true)} heißt noch „${esc(before.comment)}“. Wurde die ID ${g.vmid} neu vergeben, vergleicht die Appliance zwei verschiedene Server – das würde die Meldung erklären.`);
    if (can("files")) parts.push("Unter „Dateien und Ordner“ steht bei jeder Datei, wann sie zuletzt geändert wurde.");
    if (a.ack_at) { const t = ackedText(a); parts.push(t[0].toUpperCase() + t.slice(1) + "."); }
    else if (kept && kept.protected) parts.push(`Bis die Meldung geprüft ist, bleibt der Stand vom ${fmtTime(a.kept, true)} geschützt.`);
    return callout(a.ack_at ? "" : "yellow", `Auffällig: ${a.text}`, parts.join(" "), !a.ack_at && can("operator") ? `<button class="btn gray sm" type="button" data-ack>${icon("check")} Geprüft</button>` : "");
  };

  const drawRight = () => {
    const right = qs("[data-right]", el);
    if (!sel) { right.innerHTML = `<div class="panel">${empty("Links einen Stand wählen", "", "", "calendar")}</div>`; return; }
    right.innerHTML = oddNote() + `<div class="panel"><div class="panel-head"><div><div class="panel-title">2. Was wiederherstellen?</div><div class="muted small">Stand vom ${fmtTime(sel, true)}</div></div></div>
        ${can("files") ? `<div class="radio-cards">
          <button type="button" class="radio-card" data-files>${icon("folder")}<span><b>Dateien und Ordner</b><small>Einzelne Dateien aus der Sicherung herunterladen${can("operator") && g.exists ? " oder direkt zurück in den Gast schreiben" : ""}. ${typ === "ct" ? "Der Container" : "Die VM"} läuft dabei normal weiter.</small></span></button>
          ${can("operator") ? `<button type="button" class="radio-card" data-whole>${icon("restore")}<span><b>Ganze${typ === "ct" ? "n Container" : " VM"}</b><small>Als neue${typ === "ct" ? "n Container" : " VM"} neben dem Original oder das Original ersetzen.</small></span></button>` : ""}
          ${can("operator") && typ === "vm" ? `<button type="button" class="radio-card" data-disk>${icon("disk")}<span><b>Einzelne Disk</b><small>Eine Platte aus der Sicherung zusätzlich an eine VM hängen – die VM bleibt, wie sie ist.</small></span></button>` : ""}
        </div>` : `<p class="muted small" style="margin:0">Mit der Rolle „${esc(ROLE_NAMES[state.role] || "")}“ lassen sich Sicherungen nur ansehen.</p>`}</div><div data-browser></div>`;
    const ack = qs("[data-ack]", right);
    if (ack) ack.onclick = () => ackAnomaly(ack, [...odd.values()], odd.get(sel).id, () => loadSnaps(sel));
    const fb = qs("[data-files]", right), wb = qs("[data-whole]", right);
    if (fb) fb.onclick = () => { browse = fileBrowser(qs("[data-browser]", right), query(), g, typ, null, sel, ver); };
    if (fb && browse) fileBrowser(qs("[data-browser]", right), query(), g, typ, browse, sel, ver);
    if (wb) wb.onclick = () => restoreWhole(g, typ, g.backups[src], sel);
    const db = qs("[data-disk]", right);
    if (db) db.onclick = () => restoreDisk(g, g.backups[src], sel, (snaps.find((sn) => sn["backup-time"] === sel) || {}).files || []);
  };

  const loadSnaps = async (keep) => {
    const b = g.backups[src];
    const box = qs("[data-snaps]", el);
    box.innerHTML = `<div class="row flex"><span class="spinner"></span> Lade …</div>`;
    try {
      snaps = (await GET(`/api/guests/snapshots?pbs=${enc(b.server)}&store=${enc(b.store)}${b.ns ? "&ns=" + enc(b.ns) : ""}&type=${typ}&bid=${g.vmid}`)).snapshots;
      // Unusual backups of this guest on this datastore (see VMs & Container).
      const an = (await GET("/api/anomalies").catch(() => ({ anomalies: [] }))).anomalies || [];
      odd = new Map(an.filter((a) => a.server_id === b.server && a.store === b.store && (a.ns || "") === (b.ns || "") && a.type === typ && a.guest_id === String(g.vmid)).map((a) => [a.time, a]));
    } catch (e) { box.innerHTML = `<div class="row"><div class="form-error grow">${esc(e.message)}</div></div>`; return; }
    if (token !== pageToken) return;
    sel = snaps.some((sn) => sn["backup-time"] === keep) ? keep : snaps[0]?.["backup-time"] || null;
    const oddPill = (a) => a ? `<span class="flex" title="${esc(a.text + (a.ack_at ? " – als geprüft markiert" : ""))}">${pill("auffällig", a.ack_at ? "" : "amber")}</span>` : "";
    box.innerHTML = `<div class="rows" style="max-height:62vh;overflow:auto">${snaps.map((sn, i) => `
      <label class="row snap-row"><input type="radio" name="snap" value="${sn["backup-time"]}" ${sn["backup-time"] === sel ? "checked" : ""} style="accent-color:var(--c600)">
        <div class="grow"><div class="title"><b>${fmtTime(sn["backup-time"], true)}</b>${i === 0 ? pill("neueste", "blue") : ""}
          ${oddPill(odd.get(sn["backup-time"]))}${sn.protected ? pill("geschützt", "blue") : ""}
          ${keyPill(sn.fingerprint)}${sn.verification ? (sn.verification.state === "ok" ? pill("geprüft", "green") : pill("defekt", "rose")) : ""}</div>
        <div class="t-sub">${fmtAgo(sn["backup-time"])} · ${fmtBytes(sn.size)}${sn.comment ? " · " + esc(sn.comment) : ""}</div></div>
        ${can("admin") ? `<button class="ib red" type="button" data-delsnap="${sn["backup-time"]}" ${sn.protected ? "disabled" : ""}
          title="${sn.protected ? "Geschützt – erst unter Datastores → Sicherungen den Schutz aufheben" : "Diesen Stand löschen"}" aria-label="Stand vom ${fmtTime(sn["backup-time"], true)} löschen">${icon("trash")}</button>` : ""}</label>`).join("") || `<div class="row muted">Keine Stände.</div>`}</div>`;
    qsa('[name="snap"]', box).forEach((r) => r.onchange = () => { sel = +r.value; drawRight(); });
    qsa("[data-delsnap]", box).forEach((btn) => btn.onclick = async (e) => {
      e.preventDefault(); // the button sits in the label of the radio
      e.stopPropagation();
      const t = +btn.dataset.delsnap;
      const token = await askPassword({ title: `Stand vom ${fmtTime(t, true)} löschen?`, button: "Löschen",
        text: `Nur dieser Stand von ${kind} ${g.vmid} auf ${esc(b.server_name)} / ${esc(b.store)} – die anderen bleiben. Das lässt sich nicht rückgängig machen; der Platz wird beim nächsten „Speicher freigeben“ frei.` });
      if (!token) return;
      await run(btn, async () => {
        await DEL(`/api/pbs/${enc(b.server)}/datastores/${enc(b.store)}/snapshots?type=${typ}&bid=${g.vmid}&time=${t}${b.ns ? "&ns=" + enc(b.ns) : ""}`, confirmHeader(token));
        await loadSnaps();
      }, "Stand gelöscht.");
    });
    drawRight();
  };
  await loadSnaps();
}

// File browser inside a backup: folders open on click, files download, folders download as zip.
// want holds the folder the user opened ({stack}); passing it back for another backup opens the
// same folder there. A folder that backup lacks shows its nearest existing parent, while want keeps
// the folder, so the next backup that has it shows it again. Returns want.
function fileBrowser(box, query, g, typ, want, time, ver, title = "3. Dateien auswählen") {
  const carried = !!want;
  if (!want) want = { stack: [{ name: typ === "ct" ? "Container" : typ === "host" ? "Host" : "VM", path: "" }] };
  // Archives of a host backup get readable names.
  const arch = (text) => { const a = text.replace(/\.pxar\.didx$/, ""); return typ === "host" ? ({ etc: "/etc", root: "/root", info: "Systeminfo" }[a] || a) : a; };
  const stack = want.stack.slice();
  const typeIcon = { d: "folder", v: "disk", f: "copy", l: "link", h: "link" };
  // Files go back only into the guest the backup is of, while it exists (operators and up). Guests
  // from a source list say so in exists; those from /api/guests exist when they have a node.
  const canWriteBack = (typ === "vm" || typ === "ct") && !!(g?.exists ?? g?.node) && can("operator");
  const crumbName = (e) => typ === "vm" && isRoot(e) ? named.get(e.filepath) || where(e) : e.type === "v" && e.text.startsWith("drive-") ? "Platte " + e.text.replace(/^drive-|\.img\.fidx$/g, "") : e.type === "v" ? arch(e.text) : e.text;
  let fresh = true, seek = false, typed = false;
  // go navigates on the user's behalf: the new folder becomes the wanted one.
  const go = () => { want.stack = stack.slice(); show(); };
  // A typed path starts at the root of a file system: the archive of a container or host
  // backup, or a partition (or LVM/ZFS volume) of a VM disk.
  const fsRootRe = /^\/?[^/]+\.m?pxar\.didx$|^\/?[^/]+\.img\.fidx\/(?:part\/[^/]+|lvm\/[^/]+\/[^/]+|zpool\/[^/]+)$/;
  const fsRoot = () => stack.findIndex((s2, i) => i > 0 && fsRootRe.test(unb64(s2.path)));
  // here is the open folder as a path in that file system ("" above it). Host archives hold
  // /etc and /root, so their path starts with that folder.
  const here = () => {
    const ri = fsRoot();
    if (ri < 0) return "";
    const base = unb64(stack[ri].path), rel = unb64(stack[stack.length - 1].path).slice(base.length);
    if (typ === "vm" && (named.get(stack[ri].path) || stack[ri].name) === "Windows (C:)") return "C:" + (rel || "/").replace(/\//g, "\\");
    if (typ !== "host") return rel || "/";
    const top = arch(base.slice(1));
    return top.startsWith("/") ? top + rel : "";
  };
  const ls = async (path) => (await GET(`/api/restore/files?${query}${path ? "&path=" + enc(path) : ""}`)).entries;
  const isDir = (e) => e.type === "d" || e.type === "v";
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const child = (path, name) => b64(unb64(path).replace(/\/$/, "") + "/" + name);
  // A file system of a VM disk (partition, LVM or ZFS volume). Proxmox only numbers partitions,
  // so each one is looked into once and named after what is on it.
  const isRoot = (e) => fsRootRe.test(unb64(e.filepath));
  const isBucket = (e) => /^\/?[^/]+\.img\.fidx\/part$/.test(unb64(e.filepath)); // the "part" level, skipped
  const where = (e) => {
    const p = unb64(e.filepath);
    let m;
    if ((m = /\/part\/([^/]+)$/.exec(p))) return "Partition " + m[1];
    if ((m = /\/lvm\/([^/]+)\/([^/]+)$/.exec(p))) return `LVM ${m[1]}/${m[2]}`;
    if ((m = /\/zpool\/([^/]+)$/.exec(p))) return "ZFS " + m[1];
    return e.text;
  };
  const diskOf = (e) => "Platte " + unb64(e.filepath).replace(/^\//, "").split("/")[0].replace(/^drive-|\.img\.fidx$/g, "");
  // classify names a file system by its top folders; sys marks the one with the system on it,
  // minor the small helpers next to it (start, recovery) nobody looks for files in.
  const classify = (kids) => {
    const has = (n) => kids.some((k) => same(k.text, n));
    if (has("Windows") && (has("Users") || has("Program Files"))) return { name: "Windows (C:)", sys: true, win: true };
    if (has("etc") && (has("usr") || has("bin") || has("var"))) return { name: "Linux-System (/)", sys: true };
    if (has("EFI") && kids.length <= 3) return { name: "EFI-Startpartition", minor: true };
    if (has("Recovery") && !has("Users")) return { name: "Windows-Wiederherstellung", minor: true };
    if (has("grub") || has("grub2") || kids.some((k) => /^vmlinuz/.test(k.text))) return { name: "Linux-Start (/boot)", minor: true };
    if (has("System Volume Information") || has("$RECYCLE.BIN")) return { name: "Windows-Laufwerk" };
    return { name: kids.length ? "Daten" : "Leer" };
  };
  const probes = new Map(), named = new Map(); // filepath → Promise of {ok, name, sys, minor, win, kids}; filepath → name
  const probe = (e) => {
    if (!probes.has(e.filepath)) {
      probes.set(e.filepath, ls(e.filepath).then((kids) => ({ ok: true, kids, ...classify(kids) }),
        () => ({ ok: false, name: "Nicht lesbar", kids: [] })) // no file system Proxmox can open (reserved, swap …)
        .then((p) => { named.set(e.filepath, p.ok ? p.name : where(e)); return p; }));
    }
    return probes.get(e.filepath);
  };
  const rank = (p) => !p.ok ? 3 : p.sys ? 0 : p.minor ? 2 : 1;
  // discover walks the disks of a VM down to their file systems and returns the chains of
  // entries leading to each (once per backup).
  let found = null;
  const discover = () => found || (found = (async () => {
    const roots = [];
    let level = (await ls("")).filter(isDir).map((e) => [e]);
    for (let depth = 0; depth < 4 && level.length; depth++) {
      const next = [];
      for (const chain of level) {
        const e = chain[chain.length - 1];
        if (isRoot(e)) { roots.push(chain); continue; }
        try { next.push(...(await ls(e.filepath)).filter(isDir).map((k) => [...chain, k])); } catch (err) { /* not readable */ }
      }
      level = next;
    }
    return roots;
  })().catch((err) => { found = null; throw err; }));
  // findPartition returns the crumbs to the first file system that holds the folder first – so
  // "/var/www" or "C:\Users" open without picking disk and partition by hand. Without a folder
  // (just "C:\") it looks for Windows, else takes the first file system that opens.
  const findPartition = async (first, windows) => {
    const roots = await discover();
    const infos = await Promise.all(roots.map((chain) => probe(chain[chain.length - 1])));
    const want1 = first || (windows ? "Windows" : "");
    const i = infos.findIndex((p) => p.ok && (!want1 || p.kids.some((k) => isDir(k) && same(k.text, want1))));
    return i < 0 ? null : roots[i];
  };
  // openChain shows a file system found by discover; the "part" level is left out.
  const openChain = (chain) => {
    stack.length = 1;
    chain.filter((e) => !isBucket(e)).forEach((e) => stack.push({ name: crumbName(e), path: e.filepath }));
  };
  let views = 0; // counts the views shown: an answer for an older one is dropped
  // drives lists the file systems of all disks on top of the first level of a VM, the system
  // first with a button to open it. A VM with just one file system worth looking into (next
  // to start and recovery partitions) opens it directly on the first view.
  const drives = async (view) => {
    const el = qs("[data-drives]", box);
    let roots, infos;
    try {
      roots = await discover();
      infos = await Promise.all(roots.map((chain) => probe(chain[chain.length - 1])));
    } catch (err) { el?.remove(); return; }
    if (!el.isConnected || view !== views) return;
    const all = roots.map((chain, i) => ({ chain, p: infos[i], e: chain[chain.length - 1] })).filter((d) => d.p.ok).sort((a, b) => rank(a.p) - rank(b.p));
    const major = all.filter((d) => !d.p.minor);
    if (!carried && view === 1 && major.length === 1) { openChain(major[0].chain); return go(); }
    if (!all.length) return el.remove();
    el.insertAdjacentHTML("beforebegin", `<div class="row row-label">Laufwerke</div>` + all.map((d, i) => `<div class="row${d.p.sys ? " hit" : ""}" style="align-items:center">${icon("disk")}
        <div class="grow"><a href="#" data-drive="${i}"><b>${esc(d.p.name)}</b></a><div class="t-sub">${esc([diskOf(d.e), where(d.e), d.e.size ? fmtBytes(d.e.size) : ""].filter(Boolean).join(" · "))}</div></div>
        ${d.p.sys ? `<button class="btn sm" type="button" data-drive="${i}">${icon("folder")} ${d.p.win ? "Laufwerk C: öffnen" : "System öffnen"}</button>` : ""}</div>`).join("") +
      `<div class="row row-label">Alle Platten</div>`);
    const rows = el.parentElement;
    el.remove();
    qsa("[data-drive]", rows).forEach((a) => a.onclick = (ev) => { ev.preventDefault(); openChain(all[+a.dataset.drive].chain); go(); });
  };
  // gotoPath opens a typed folder: "/…" or "C:\…" from the root of the file system, anything else
  // from the open folder. Windows paths and any letter case work: show corrects the case, and
  // folders that do not exist fall back to the nearest parent.
  const gotoPath = async (raw, progress) => {
    let text = raw.trim().replace(/\\/g, "/");
    const drive = /^[A-Za-z]:(?=\/|$)/.exec(text);
    if (drive) text = "/" + text.slice(2);
    const segs = text.split("/").filter((x) => x && x !== ".");
    if (text.startsWith("/")) {
      let ri = fsRoot();
      if (typ === "host" || ri < 0) {
        let chain;
        if (typ === "vm") {
          progress(segs[0] ? `Partition mit „${segs[0]}“ wird gesucht …` : "Partition wird gesucht …");
          chain = await findPartition(segs[0], !!drive);
          if (!chain) throw new Error(segs[0] ? `Keine Partition dieser Sicherung enthält „${segs[0]}“.` : "Keine Partition dieser Sicherung lässt sich öffnen.");
        } else {
          const top = await ls("");
          if (typ === "host") {
            const a = top.find((e) => same(arch(e.text), "/" + (segs[0] || "")));
            if (!a) throw new Error("Eine Host-Sicherung enthält nur /etc und /root.");
            segs.shift();
            chain = [a];
          } else {
            const archives = top.filter((e) => fsRootRe.test(unb64(e.filepath)));
            if (archives.length !== 1) throw new Error("Bitte zuerst das Archiv öffnen.");
            chain = archives;
          }
        }
        openChain(chain);
        ri = stack.length - 1;
      }
      stack.length = ri + 1;
    }
    for (const s2 of segs) {
      if (s2 === "..") { if (stack.length > 1) stack.pop(); continue; }
      stack.push({ name: s2, path: child(stack[stack.length - 1].path, s2) });
    }
    seek = typed = true;
    go();
  };
  const show = async () => {
    const cur = stack[stack.length - 1];
    const missing = want.stack.slice(stack.length).map((s2) => s2.name);
    const note = missing.length ? `<div style="padding:0 16px 12px" data-missing>${callout("yellow", `„${esc(missing.join("/"))}“ gibt es in diesem Stand nicht`, "Angezeigt wird der Ordner darüber. Ein anderer Stand links zeigt den Ordner wieder, wenn es ihn dort gibt.")}</div>` : "";
    box.innerHTML = `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">${esc(title)}</div>${time ? `<div class="muted small">Stand vom ${fmtTime(time, true)}</div>` : ""}</div></div>
      ${note}<div class="path-bar"><div class="flex small crumbs">${stack.map((s2, i) => i < stack.length - 1 ? `<a href="#" data-crumb="${i}">${esc(s2.name)}</a> /` : `<b>${esc(s2.name)}</b>`).join(" ")}</div>
        <form class="path-go" data-goto><input type="text" data-gopath value="${esc(here())}" placeholder="Pfad, z. B. /var/www oder C:\\Users" aria-label="Pfad öffnen" autocomplete="off" spellcheck="false"><button class="btn gray sm" type="submit">Öffnen</button></form></div>
      <div data-goerr></div>
      <div class="rows" data-entries><div class="row flex"><span class="spinner"></span> Sicherung wird geöffnet …${typ === "vm" && fresh ? " Bei VMs startet Proxmox dafür kurz eine Hilfs-VM, das dauert bis zu einer Minute." : ""}</div></div></div>`;
    qsa("[data-crumb]", box).forEach((a) => a.onclick = (e) => { e.preventDefault(); stack.length = +a.dataset.crumb + 1; go(); });
    qs("[data-goto]", box).onsubmit = async (e) => {
      e.preventDefault();
      const input = qs("[data-gopath]", box), err = qs("[data-goerr]", box), btn = qs("[data-goto] button", box);
      if (!input.value.trim()) return input.focus();
      btn.disabled = true;
      const progress = (msg) => { err.innerHTML = `<div style="padding:0 16px 12px" class="flex small muted"><span class="spinner"></span> ${esc(msg)}${typ === "vm" ? " Proxmox liest dafür die Platten über eine Hilfs-VM, das kann bis zu einer Minute dauern." : ""}</div>`; };
      try { await gotoPath(input.value, progress); }
      catch (e2) { btn.disabled = false; if (err.isConnected) err.innerHTML = `<div style="padding:0 16px 12px"><div class="form-error">${esc(e2.message)}</div></div>`; }
    };
    const view = ++views;
    let r;
    try {
      r = await GET(`/api/restore/files?${query}${cur.path ? "&path=" + enc(cur.path) : ""}`);
      // A disk that only holds partitions shows them right away, without the level "part".
      if (typ === "vm" && r.entries.length === 1 && isBucket(r.entries[0])) r = { entries: await ls(r.entries[0].filepath) };
    } catch (e) {
      if (!box.isConnected) return; // another backup was picked meanwhile
      // The carried-over or typed folder is not in this backup: try its parent.
      if (((carried && fresh) || seek) && stack.length > 1) { stack.pop(); return show(); }
      seek = false;
      qs("[data-entries]", box).innerHTML = `<div class="row"><div class="form-error grow">${esc(e.message)}</div></div>`; return;
    }
    if (!box.isConnected) return;
    fresh = false; seek = false;
    // A typed name with other letter case (Windows does not care: "c:\users"): take the real one.
    const typedRest = want.stack.slice(stack.length);
    const real = typed && typedRest.length ? r.entries.find((e) => e.text !== typedRest[0].name && same(e.text, typedRest[0].name)) : null;
    if (real && isDir(real)) {
      stack.push({ name: crumbName(real), path: real.filepath });
      typedRest.slice(1).forEach((s2) => stack.push({ name: s2.name, path: child(stack[stack.length - 1].path, s2.name) }));
      want.stack = stack.slice();
      seek = true;
      return show();
    }
    if (real && typedRest.length === 1) want.stack[want.stack.length - 1] = { ...typedRest[0], name: real.text };
    typed = false;
    // Partitions: look into each first, to name them and put the system on top.
    const roots = typ === "vm" ? r.entries.filter(isRoot) : [];
    const info = new Map();
    if (roots.length) {
      qs("[data-entries]", box).innerHTML = `<div class="row flex"><span class="spinner"></span> Partitionen werden erkannt …</div>`;
      const infos = await Promise.all(roots.map(probe));
      if (!box.isConnected || view !== views) return;
      roots.forEach((e, i) => info.set(e.filepath, infos[i]));
    }
    const rk = (e) => info.has(e.filepath) ? rank(info.get(e.filepath)) : 0;
    const list = r.entries.slice().sort((a, b) => (a.type === "f") - (b.type === "f") || rk(a) - rk(b) || a.text.localeCompare(b.text, "de", { numeric: true }));
    const dl = (e) => `/api/restore/download?${query}&path=${enc(e.filepath)}&name=${enc(e.text)}${e.type === "f" ? "" : "&dir=1"}`;
    const drivesSlot = typ === "vm" && stack.length === 1 ? `<div class="row flex muted" data-drives><span class="spinner"></span> Laufwerke werden erkannt …</div>` : "";
    qs("[data-entries]", box).innerHTML = (stack.length > 1 ? `<div class="row" style="cursor:pointer" data-up>${icon("back")} <span class="grow">Eine Ebene zurück</span></div>` : "") + drivesSlot +
      (list.map((e, i) => {
        const p = info.get(e.filepath);
        const folder = e.type !== "f" && e.type !== "l" && e.type !== "h" && (!p || p.ok);
        const label = p ? (p.ok ? p.name : "Nicht lesbar") : e.type === "v" ? (e.text.startsWith("drive-") ? "Platte " + e.text.replace(/^drive-|\.img\.fidx$/g, "") : arch(e.text)) : e.text;
        const sub = p ? [where(e), e.size ? fmtBytes(e.size) : "", p.ok ? "" : "kein Dateisystem, das Proxmox öffnen kann (z. B. reservierter Bereich)"].filter(Boolean).join(" · ")
          : `${e.type === "f" ? fmtBytes(e.size) + " · " : ""}${e.mtime ? fmtTime(e.mtime, true) : ""}`;
        return `<div class="row${p?.sys ? " hit" : ""}" style="align-items:center" data-row="${i}">${icon(p ? "disk" : typeIcon[e.type] || "copy")}
          <div class="grow"${e.type === "f" && canWriteBack ? ' style="min-width:10em"' : ""}>${folder ? `<a href="#" data-open="${i}"><b>${esc(label)}</b></a>` : `<span${p ? ' class="muted"' : ""}>${esc(label)}</span>`}
            <div class="t-sub">${esc(sub)}</div></div>
          ${e.type === "f" && ver ? `<button class="btn gray sm" type="button" data-ver="${i}" title="In welchen Ständen es diese Datei gibt und wann sie sich geändert hat">${icon("clock")} Versionen</button>` : ""}
          ${e.type === "f" && canWriteBack ? `<button class="btn gray sm" type="button" data-wb="${i}" ${e.size > WRITEBACK_MAX ? `disabled title="Größer als ${fmtBytes(WRITEBACK_MAX)} – bitte herunterladen"` : `title="In den Gast zurückschreiben: diese Datei direkt in den laufenden Gast legen"`} aria-label="${esc(e.text)} in den Gast zurückschreiben">${icon("upload")} In den Gast</button>` : ""}
          ${e.type === "v" || (p && !p.ok) ? "" : `<a class="btn gray sm" href="${dl(e)}" download>${icon("download")} ${folder ? "Ordner (ZIP)" : "Herunterladen"}</a>`}</div>`;
      }).join("") || `<div class="row muted">Dieser Ordner ist leer.</div>`);
    if (drivesSlot) drives(view);
    const up = qs("[data-up]", box);
    if (up) up.onclick = () => { stack.pop(); go(); };
    qsa("[data-ver]", box).forEach((b) => b.onclick = () => versionsDialog(list[+b.dataset.ver], cur.path, typ, ver, time));
    qsa("[data-wb]", box).forEach((b) => b.onclick = () => writebackDialog(b, list[+b.dataset.wb], query, g, typ, time));
    qsa("[data-open]", box).forEach((a) => a.onclick = (e2) => { e2.preventDefault(); const e = list[+a.dataset.open]; stack.push({ name: crumbName(e), path: e.filepath }); go(); });
    // A path that ends in a file: it is not a missing folder, mark the file instead.
    const missingNow = want.stack.slice(stack.length);
    const hit = missingNow.length === 1 ? list.findIndex((e) => e.text === missingNow[0].name && e.type !== "d" && e.type !== "v") : -1;
    if (hit >= 0) {
      qs("[data-missing]", box)?.remove();
      const row = qs(`[data-row="${hit}"]`, box);
      row.classList.add("hit");
      row.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };
  show();
  if (!carried) box.scrollIntoView({ behavior: "smooth", block: "start" });
  return want;
}

// Writing a file of a backup back into its guest (VM: guest agent, container: SSH to the node).
const WRITEBACK_MAX = 100 * 1024 * 1024;

// writebackDialog asks the server where the file was (and whether the guest can take it), then
// lets the user confirm or change the target.
async function writebackDialog(btn, file, query, g, typ, time) {
  const q = `${query}&path=${enc(file.filepath)}`;
  const info = await run(btn, () => GET(`/api/restore/writeback?${q}`));
  if (!info) return;
  const kind = typ === "ct" ? "Container" : "VM";
  const how = typ === "ct"
    ? "Die Appliance überträgt die Datei per SSH auf den Knoten " + esc(info.node) + " und legt sie mit <span class=\"mono\">pct push</span> in den Container."
    : "Die Appliance schreibt die Datei über den Gast-Agent in die VM.";
  formDialog({
    title: `„${file.text}“ in den Gast zurückschreiben`, ic: "upload", button: "Zurückschreiben",
    text: `Aus dem Stand vom <b>${fmtTime(time, true)}</b> direkt in ${kind} ${info.vmid} ${esc(info.name || "")} (${esc(info.node)}), ${fmtBytes(info.size)}. ${how} Erst wenn sie vollständig angekommen und geprüft ist (Größe und SHA-256), kommt sie an ihren Platz.`,
    fields: [
      { name: "target", label: "Ziel im Gast", value: info.target, mono: true, wide: true, required: true,
        hint: info.os === "windows" ? "Vollständiger Windows-Pfad. Die Sicherung kennt den Laufwerksbuchstaben nicht – bitte prüfen. Der Ordner muss im Gast vorhanden sein." : "Vollständiger Pfad, wie die Datei in der Sicherung lag. Der Ordner muss im Gast vorhanden sein." },
      { name: "overwrite", type: "checkbox", label: "Vorhandene Datei ersetzen", value: false, wide: true,
        hint: "Aus: Gibt es die Datei schon, bleibt sie unangetastet und die zurückgeholte kommt als „Name.wiederhergestellt-JJJJMMTT-HHMM.Endung“ daneben." },
    ],
    submit: async (v) => {
      const job = await POST(`/api/restore/writeback?${q}`, { target: v.target.trim(), overwrite: v.overwrite });
      writebackJobDialog(job);
    },
  });
}

function writebackJobDialog(job) {
  const kind = job.type === "ct" ? "Container" : "VM";
  const dlg = openDialog(`${dlgHead({ ic: "upload", title: `Datei wird in ${kind} ${job.vmid} zurückgeschrieben`, text: `${esc(job.source)} aus dem Stand vom ${fmtTime(job.time, true)} nach <span class="mono">${esc(job.target)}</span>.` })}
    <div class="dlg-body" data-body></div>
    <div class="dlg-foot"><span class="muted small" style="flex:1" data-bg>Läuft im Hintergrund weiter, wenn du das Fenster schließt.</span><button class="btn" type="button" data-close>Schließen</button></div>`, "wide");
  const order = ["read", "write", "verify", "done"];
  const draw = (j) => {
    const at = j.phase === "error" ? -1 : order.indexOf(j.phase);
    const step = (i, text, sub) => {
      const st = j.phase === "error" ? "" : at > i ? "done" : at === i ? "run" : "";
      return `<div class="row" style="align-items:center">${st === "done" ? `<span class="good">${icon("check")}</span>` : st === "run" ? '<span class="spinner"></span>' : `<span class="muted">${icon("clock")}</span>`}
        <div class="grow"><div class="title">${text}</div>${sub ? `<div class="t-sub">${sub}</div>` : ""}</div></div>`;
    };
    qs("[data-bg]", dlg).hidden = j.phase === "done" || j.phase === "error";
    const pct = j.phase === "write" && j.percent > 0 ? `${Math.round(j.percent)} % · ${fmtBytes(j.written)} von ${fmtBytes(j.size)}` : "";
    qs("[data-body]", dlg).innerHTML = `<div class="rows">
        ${step(0, "Aus der Sicherung lesen", j.size ? fmtBytes(j.size) : "")}
        ${step(1, job.type === "ct" ? "Auf den Knoten übertragen und in den Container legen" : "Über den Gast-Agent in die VM schreiben", pct)}
        ${step(2, "Prüfen und an ihren Platz legen", "Größe und SHA-256, dann umbenennen")}</div>
      ${j.phase === "done" ? `<div class="mt">${callout("green", j.replaced ? "Datei ersetzt" : "Datei zurückgeschrieben", `Jetzt unter <span class="mono">${esc(j.final)}</span>.${j.final !== j.target ? " Die vorhandene Datei am Ziel ist unverändert geblieben." : ""}`)}</div>` : ""}
      ${j.phase === "error" ? `<div class="mt">${callout("red", "Nicht geklappt", esc(j.error))}</div>` : ""}`;
  };
  // Polls on after the dialog is closed, for the message with the final path.
  let fails = 0;
  const poll = async () => {
    try {
      const j = await GET(`/api/restore/writeback/${enc(job.id)}`);
      fails = 0;
      if (dlg.open) draw(j);
      if (j.phase === "done") toast(`Zurückgeschrieben nach ${j.final}`);
      if (j.phase === "error" && !dlg.open) toast(`Nicht zurückgeschrieben: ${j.error}`, "error");
      if (j.phase === "done" || j.phase === "error") return;
    } catch (e) { if (++fails > 30) return; }
    setTimeout(poll, 1000);
  };
  draw(job);
  setTimeout(poll, 700);
}

// versionsDialog looks for a file in every backup of the guest (same folder, same name) and
// shows where it changed (size or modification time), appeared or went missing. Containers are
// read a few backups at a time, VMs one after another (each needs a helper VM); closing the
// dialog stops the search.
function versionsDialog(file, dir, typ, ver, current) {
  const res = ver.times().map((t) => ({ t, state: "wait" })); // wait | ok | missing | error
  const cur = res.find((r) => r.t === current);
  if (cur) Object.assign(cur, { state: "ok", size: file.size, mtime: file.mtime, filepath: file.filepath });
  let only = true, stopped = false;
  const dlg = openDialog(`${dlgHead({ ic: "clock", title: `Versionen von „${esc(file.text)}“`, text: `Sucht die Datei im selben Ordner aller ${res.length} Stände dieser Quelle.${typ === "vm" ? " Bei VMs startet Proxmox für jeden Stand eine Hilfs-VM – das dauert je Stand bis zu einer Minute." : ""}` })}
    <div class="dlg-body"><div class="flex" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px"><span class="small muted flex" data-sum></span>
      <label class="check"><input type="checkbox" data-only checked> Nur Stände mit Änderung</label></div>
      <div class="table-wrap"><table class="resp"><thead><tr><th>Stand</th><th>Datei geändert am</th><th class="num">Größe</th><th>Status</th><th></th></tr></thead><tbody data-rows></tbody></table></div></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" data-close>Schließen</button></div>`, "xwide");
  dlg.addEventListener("close", () => { stopped = true; });
  qs("[data-only]", dlg).onchange = (e) => { only = e.target.checked; draw(); };
  const same = (a, b) => a.size === b.size && a.mtime === b.mtime;
  // status compares a backup with the next older one (res is newest first).
  const status = (r, older) => {
    if (r.state === "wait") return ["wait"];
    if (r.state === "error") return ["error"];
    if (!older) return r.state === "ok" ? ["first", "älteste", "blue"] : ["gone"];
    if (older.state === "wait") return [r.state === "ok" ? "pending" : "gone"];
    if (r.state === "missing") return older.state === "ok" ? ["deleted", "fehlt ab hier", "amber"] : ["gone"];
    if (older.state !== "ok") return older.state === "missing" ? ["new", "neu", "blue"] : ["new", "vorhanden", ""];
    return same(r, older) ? ["same", "unverändert", ""] : ["changed", "geändert", "blue"];
  };
  const draw = () => {
    const done = res.filter((r) => r.state !== "wait").length;
    const oks = res.filter((r) => r.state === "ok");
    const kinds = oks.reduce((n, r, i) => n + (i === oks.length - 1 || !same(r, oks[i + 1]) ? 1 : 0), 0);
    qs("[data-sum]", dlg).innerHTML = (done < res.length ? `<span class="spinner"></span> Stand ${done} von ${res.length} geprüft · ` : "") +
      `In ${oks.length} von ${res.length} Ständen vorhanden${oks.length ? ` · ${kinds} ${kinds === 1 ? "Fassung" : "verschiedene Fassungen"}` : ""}`;
    const all = res.map((r, i) => [r, status(r, res[i + 1])]);
    // until names the newest backup that still holds the same version as row i.
    const until = (i) => { let j = i; while (j > 0 && all[j - 1][1][0] === "same") j--; return j < i ? res[j].t : 0; };
    const rows = all.map(([r, st], i) => [r, st, until(i)]).filter(([, st]) => !only || !["same", "gone"].includes(st[0]));
    qs("[data-rows]", dlg).innerHTML = rows.map(([r, st, upto]) => `<tr>
        <td data-l="Stand" style="white-space:nowrap"><b>${fmtTime(r.t, true)}</b>${r.t === current ? ` ${pill("geöffnet", "blue")}` : ""}<div class="t-sub">${fmtAgo(r.t)}</div></td>
        <td data-l="Geändert am">${r.state === "ok" && r.mtime ? fmtTime(r.mtime, true) : "–"}</td>
        <td data-l="Größe" class="num">${r.state === "ok" ? fmtBytes(r.size) : "–"}</td>
        <td data-l="Status" style="white-space:nowrap">${st[0] === "wait" || st[0] === "pending" ? `<span class="muted small">${st[0] === "wait" ? "wird gelesen …" : "vorhanden"}</span>` : st[0] === "error" ? `<span title="${esc(r.err)}">${pill("nicht lesbar", "rose")}</span>` : st[0] === "gone" ? `<span class="muted small">nicht vorhanden</span>` : pill(st[1], st[2])}${upto ? `<div class="t-sub">gleich bis ${new Date(upto * 1000).toLocaleDateString("de-DE")}${upto === current ? " (geöffnet)" : ""}</div>` : ""}</td>
        <td class="act" style="white-space:nowrap">${r.t !== current && r.state !== "error" ? `<button class="ib" type="button" data-pick="${r.t}" title="Diesen Stand links öffnen – der Ordner bleibt">${icon("folder")}</button>` : ""}
          ${r.state === "ok" ? `<a class="ib" href="/api/restore/download?${ver.queryAt(r.t)}&path=${enc(r.filepath)}&name=${enc(file.text)}" download title="Diese Fassung herunterladen">${icon("download")}</a>` : ""}</td></tr>`).join("") ||
      `<tr><td colspan="5" class="muted">${done < res.length ? "Noch keine Änderung gefunden …" : "Die Datei ist in allen Ständen gleich."}</td></tr>`;
    qsa("[data-pick]", dlg).forEach((b) => b.onclick = () => { dlg.close(); ver.pick(+b.dataset.pick); });
  };
  const load = async (r) => {
    try {
      const out = await GET(`/api/restore/files?${ver.queryAt(r.t)}${dir ? "&path=" + enc(dir) : ""}`);
      const e = out.entries.find((x) => x.text === file.text && x.type === "f");
      if (e) Object.assign(r, { state: "ok", size: e.size, mtime: e.mtime, filepath: e.filepath });
      else r.state = "missing";
    } catch (err) {
      // The folder itself is missing in that backup: so is the file.
      if (/no such file|not found|nicht gefunden/i.test(err.message)) r.state = "missing";
      else Object.assign(r, { state: "error", err: err.message });
    }
  };
  let next = 0;
  const worker = async () => {
    while (!stopped && next < res.length) {
      const r = res[next++];
      if (r.state !== "wait") continue;
      await load(r);
      if (!stopped) draw();
    }
  };
  draw();
  for (let i = 0; i < (typ === "vm" ? 1 : 3); i++) worker();
}

// restoreDisk brings one disk of a VM backup back and attaches it to a VM (see core/diskrestore.go).
async function restoreDisk(g, b, time, files) {
  const disks = files.map((f) => ({ drive: f.filename.replace(/^drive-|\.img\.fidx$/g, ""), size: f.size, file: f.filename }))
    .filter((d) => d.file.endsWith(".img.fidx") && /^(scsi|virtio|sata|ide)\d+$/.test(d.drive));
  if (!disks.length) { toast("In dieser Sicherung ist keine Disk zu finden.", "error"); return; }
  const all = disks.reduce((a, d) => a + d.size, 0);
  let vms = [];
  try {
    const gs = await GET("/api/guests");
    vms = gs.guests.filter((x) => x.cluster === g.cluster && x.type === "qemu" && !x.template && x.node).sort((a, b2) => a.vmid - b2.vmid);
  } catch (e) { toastErr(e); return; }
  if (!vms.length) { toast("In diesem Proxmox VE gibt es keine VM, an die die Disk kommen kann.", "error"); return; }
  const nodeOf = (id) => (vms.find((v) => String(v.vmid) === String(id)) || {}).node;
  formDialog({
    title: `Disk aus ${g.vmid} ${g.name} zurückholen`, ic: "disk", button: "Disk zurückholen", grid: "cols-2",
    text: `Stand vom <b>${fmtTime(time, true)}</b> aus ${esc(b.server_name)} / ${esc(b.store)}.`,
    fields: [
      { name: "drive", label: "Disk aus der Sicherung", type: "select", value: disks.length > 1 ? disks[1].drive : disks[0].drive, options: disks.map((d) => [d.drive, `${d.drive} – ${fmtBytes(d.size)}`]) },
      { name: "target", label: "An VM hängen", type: "select", value: vms.some((v) => v.vmid === g.vmid) ? g.vmid : vms[0].vmid,
        options: vms.map((v) => [v.vmid, `${v.vmid} ${v.name} (${v.node}${v.status === "running" ? ", läuft" : ""})`]) },
      { name: "storage", label: "Speicher für die Disk", type: "select", wide: true, options: [["", "Lade …"]] },
      { type: "html", name: "how", wide: true, html: `<div class="hint">Proxmox VE holt aus einer Sicherung nur ganze VMs. Die Appliance spielt die Sicherung darum kurz unter einer freien ID auf dem Knoten der Ziel-VM zurück (alle ${disks.length} ${disks.length === 1 ? "Disk" : "Disks"}, ${fmtBytes(all)}), hängt die gewählte Disk an die Ziel-VM und löscht den Rest wieder. Die Disk kommt <b>zusätzlich</b> an den nächsten freien Anschluss – an der VM wird nichts überschrieben, eine laufende VM sieht sie sofort.</div>` },
    ],
    onMount: async (d) => {
      const loadSt = async () => {
        const node = nodeOf(qs('[name="target"]', d).value);
        try {
          const r = await GET(`/api/pve/${g.cluster}/nodes/${enc(node)}/storages?content=images`);
          qs('[name="storage"]', d).innerHTML = r.storages.map((s2) => `<option value="${esc(s2.storage)}" ${s2.avail && s2.avail < all ? "disabled" : ""}>${esc(s2.storage)} auf ${esc(node)} (${fmtBytes(s2.avail)} frei${s2.avail && s2.avail < all ? " – zu wenig" : ""})</option>`).join("");
        } catch (e) { showErrors(d, e); }
      };
      qs('[name="target"]', d).onchange = loadSt;
      await loadSt();
    },
    submit: async (v) => {
      const job = await POST("/api/restore/disk", { cluster: g.cluster, pbs: b.server, store: b.store, ns: b.ns || "", bid: g.vmid, time, drive: v.drive, target: Number(v.target), storage: v.storage });
      diskJobDialog(job);
    },
  });
}

function diskJobDialog(job) {
  let timer = null;
  const dlg = openDialog(`${dlgHead({ ic: "disk", title: `Disk ${esc(job.drive)} wird zurückgeholt`, text: `Aus der Sicherung von ${job.source} vom ${fmtTime(job.time, true)} an VM ${job.target} ${esc(job.target_name)} (${esc(job.node)}).` })}
    <div class="dlg-body" data-body></div>
    <div class="dlg-foot"><span class="muted small" style="flex:1" data-bg>Läuft im Hintergrund weiter, wenn du das Fenster schließt.</span><button class="btn" type="button" data-close>Schließen</button></div>`, "wide");
  dlg.addEventListener("close", () => clearTimeout(timer));
  const order = ["restore", "attach", "cleanup", "done"];
  const draw = (j) => {
    const at = j.phase === "error" ? -1 : order.indexOf(j.phase);
    const step = (i, text, sub) => {
      const st = j.phase === "error" ? "" : at > i ? "done" : at === i ? "run" : "";
      return `<div class="row" style="align-items:center">${st === "done" ? `<span class="good">${icon("check")}</span>` : st === "run" ? '<span class="spinner"></span>' : `<span class="muted">${icon("clock")}</span>`}
        <div class="grow"><div class="title">${text}</div>${sub ? `<div class="t-sub">${sub}</div>` : ""}</div></div>`;
    };
    qs("[data-bg]", dlg).hidden = j.phase === "done" || j.phase === "error";
    const pct = j.phase === "restore" && j.percent >= 0 ? `${Math.round(j.percent)} %${j.detail ? " · " + esc(j.detail) : ""}` : "";
    qs("[data-body]", dlg).innerHTML = `<div class="rows">
        ${step(0, `Sicherung als Hilfs-VM ${j.temp_id} zurückspielen`, pct || `auf ${esc(j.storage)}`)}
        ${step(1, `Disk an VM ${j.target} hängen`, j.new_disk ? `als ${esc(j.new_disk)}` : "am nächsten freien Anschluss")}
        ${step(2, `Hilfs-VM ${j.temp_id} löschen`, "mit den übrigen Disks")}</div>
      ${j.phase === "done" ? `<div class="mt">${callout("green", `${j.drive} hängt jetzt als ${j.new_disk} an VM ${j.target} ${j.target_name}`, "In der VM einbinden: unter Linux mit <span class=\"mono\">lsblk</span> suchen und einhängen, unter Windows in der Datenträgerverwaltung „Online“ schalten. Nicht mehr gebraucht? In Proxmox die Disk trennen und löschen.")}</div>` : ""}
      ${j.note ? `<div class="mt">${callout("yellow", "Hinweis", esc(j.note))}</div>` : ""}
      ${j.phase === "error" ? `<div class="mt">${callout("red", "Nicht geklappt", esc(j.error))}</div>` : ""}`;
  };
  const poll = async () => {
    try {
      const j = await GET(`/api/restore/disk/${enc(job.id)}`);
      if (!dlg.open) return;
      draw(j);
      if (j.phase === "done" || j.phase === "error") return;
    } catch (e) { /* try again */ }
    timer = setTimeout(poll, 2000);
  };
  draw(job);
  timer = setTimeout(poll, 1000);
}

// proofDialog creates the proof of backup for a period and a choice of guests (opens the
// printable document in a new tab).
async function proofDialog() {
  let guests = [];
  try { guests = ((await GET("/api/guests")).guests || []).filter((g) => !g.template).sort((a, b) => a.vmid - b.vmid); } catch (e) { /* all */ }
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const now = new Date();
  const ranges = {
    month: [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 0)],
    quarter: [new Date(now.getFullYear(), now.getMonth() - 3, 1), new Date(now.getFullYear(), now.getMonth(), 0)],
    half: [new Date(now.getFullYear(), now.getMonth() - 6, 1), new Date(now.getFullYear(), now.getMonth(), 0)],
    year: [new Date(now.getFullYear(), 0, 1), now],
    days30: [new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30), now],
  };
  const list = `<div class="field wide" data-field="pick"><span class="fl">Server</span>
    <div class="section guest-list" style="max-height:220px;overflow:auto;gap:6px">${guests.map((g) => `<label class="check"><input type="checkbox" class="plain" data-g="${g.type === "lxc" ? "ct" : "vm"}/${g.vmid}"><span>${g.vmid} ${esc(g.name)} <span class="muted small">${guestKind(g.type)} · ${esc(g.cluster_name || "")}</span></span></label>`).join("") || '<span class="muted small">Keine Gäste gefunden.</span>'}</div><span class="err" hidden></span></div>`;
  formDialog({
    title: "Sicherungsnachweis", ic: "shield", button: "Nachweis öffnen", grid: "cols-2",
    text: "Für Versicherung, Prüfer oder Kunden: wann jeder Server gesichert wurde, wo die Sicherungen liegen und wann ein Restore-Test lief. Öffnet sich als druckbares Dokument (auch als PDF).",
    fields: [
      { name: "range", label: "Zeitraum", type: "select", value: "month", wide: true, options: [["month", "Letzter Monat"], ["quarter", "Letzte 3 Monate"], ["half", "Letzte 6 Monate"], ["days30", "Letzte 30 Tage"], ["year", "Dieses Jahr bis heute"], ["custom", "Eigener Zeitraum"]] },
      { name: "from", label: "Von", type: "date", value: iso(ranges.month[0]) },
      { name: "to", label: "Bis", type: "date", value: iso(ranges.month[1]) },
      { name: "for", label: "Für (optional)", value: "", wide: true, placeholder: "z. B. Muster GmbH" },
      { name: "which", type: "radio", label: "Welche Server?", value: "all", wide: true, options: [["all", "Alle", "Alle VMs und Container"], ["pick", "Auswahl", "Nur die angehakten"]] },
      { type: "html", name: "pick_box", wide: true, html: list },
    ],
    onMount: (d) => {
      const f = qs("form", d);
      const sync = () => {
        const v = formValues(f);
        if (v.range !== "custom") { qs('[name="from"]', d).value = iso(ranges[v.range][0]); qs('[name="to"]', d).value = iso(ranges[v.range][1]); }
        qs('[name="from"]', d).disabled = qs('[name="to"]', d).disabled = v.range !== "custom";
        qs('[data-field="pick"]', d).hidden = v.which !== "pick";
      };
      qs('[name="range"]', d).onchange = sync;
      qsa('[name="which"]', d).forEach((x) => x.onchange = sync);
      sync();
    },
    submit: async (v, d) => {
      const from = qs('[name="from"]', d).value, to = qs('[name="to"]', d).value;
      if (!from || !to || from > to) throw new Error("Zeitraum prüfen: „Von“ muss vor „Bis“ liegen.");
      const picked = v.which === "pick" ? qsa("[data-g]", d).filter((x) => x.checked).map((x) => x.dataset.g) : [];
      if (v.which === "pick" && !picked.length) throw new Error("Mindestens einen Server anhaken.");
      const q = new URLSearchParams({ from, to, for: v.for || "", guests: picked.join(",") });
      window.open("/api/proof?" + q.toString(), "_blank", "noopener");
    },
  });
}

async function restoreWhole(g, typ, b, time) {
  const kind = typ === "ct" ? "Container" : "VM";
  const ids = new Set();
  let nodes = [g.node];
  try {
    const [gs, st] = await Promise.all([GET("/api/guests"), GET(`/api/pve/${g.cluster}/storages`)]);
    gs.guests.filter((x) => x.cluster === g.cluster).forEach((x) => ids.add(x.vmid));
    nodes = (st.nodes || []).map((n) => n.node);
  } catch (e) { /* keep defaults */ }
  let next = 900 + (g.vmid % 100);
  while (ids.has(next)) next++;
  const homeNode = g.node || nodes[0];
  formDialog({
    title: `${g.vmid} ${g.name} wiederherstellen`, ic: "restore", button: "Wiederherstellen",
    text: `Stand vom <b>${fmtTime(time, true)}</b> aus ${esc(b.server_name)} / ${esc(b.store)}.`,
    fields: [
      { name: "mode", type: "radio", label: "Wie?", value: "new", options: [
        ["new", `Als neue${typ === "ct" ? "r Container" : " VM"}`, "Das Original bleibt unberührt – zum Prüfen oder Vergleichen."],
        ["replace", "Original ersetzen", `${g.vmid} ${g.name} wird mit dem Stand der Sicherung überschrieben.`]] },
      { name: "vmid", label: "Neue ID", type: "number", value: next },
      { name: "node", label: "Ziel-Knoten", type: "select", value: homeNode, options: nodes.map((n) => [n, n]) },
      { name: "storage", label: "Speicher für die Disks", type: "select", options: [["", "Lade …"]] },
      { name: "confirm", label: `Zur Bestätigung ${g.vmid} eintippen`, mono: true, hint: `Alles, was seit dem ${fmtTime(time, true)} in ${g.vmid} ${g.name} geändert wurde, geht verloren. ${kind} vorher in Proxmox herunterfahren.` },
      ...(typ === "vm" ? [{ name: "live", label: "Live-Restore: VM sofort starten, Daten im Hintergrund nachladen", type: "checkbox", wide: true, hint: "Die VM ist nach Sekunden da, ist aber langsam, bis alles zurückgeladen ist." }] : []),
      { name: "start", label: "Danach starten", type: "checkbox", value: false, wide: true, hint: "Bei einer Kopie neben dem Original: Vorsicht wegen gleicher IP und gleichem Namen." },
    ],
    onMount: async (d) => {
      const form = qs("form", d);
      const show = () => {
        const v = formValues(form);
        qs('[data-field="vmid"]', d).hidden = v.mode !== "new";
        qs('[data-field="confirm"]', d).hidden = v.mode !== "replace";
        if (v.mode === "replace") qs('[name="node"]', d).value = homeNode;
        qs('[name="node"]', d).disabled = v.mode === "replace";
      };
      qsa('[name="mode"]', d).forEach((r) => r.onchange = show);
      show();
      const loadSt = async () => {
        try {
          const r = await GET(`/api/pve/${g.cluster}/nodes/${enc(qs('[name="node"]', d).value)}/storages?content=${typ === "ct" ? "rootdir" : "images"}`);
          qs('[name="storage"]', d).innerHTML = r.storages.map((s2) => `<option value="${esc(s2.storage)}">${esc(s2.storage)} (${fmtBytes(s2.avail)} frei)</option>`).join("");
        } catch (e) { showErrors(d, e); }
      };
      qs('[name="node"]', d).onchange = loadSt;
      await loadSt();
    },
    submit: async (v) => {
      const replace = v.mode === "replace";
      if (replace && !(await confirmDialog({ title: `${g.vmid} ${g.name} wirklich ersetzen?`, text: `Der aktuelle Stand wird durch die Sicherung vom ${fmtTime(time, true)} ersetzt. Das lässt sich nicht rückgängig machen.`, button: "Ersetzen" }))) return false;
      const r = await POST("/api/restore", { cluster: g.cluster, node: replace ? homeNode : v.node, pbs: b.server, store: b.store, ns: b.ns || "", type: typ, bid: String(g.vmid), time,
        vmid: Number(v.vmid), storage: v.storage, start: v.start, live: !!v.live, replace, confirm: v.confirm });
      showTask(r.source, r.upid, replace ? `${g.vmid} wird ersetzt` : `Wiederherstellung als ${v.vmid}`);
    },
  });
}

// ---------- Restore-Tests ----------
const RT_STATUS = { ok: ["Erfolgreich", "green"], warning: ["Hinweis", "amber"], error: ["Fehler", "rose"], skipped: ["Übersprungen", "amber"],
  running: ["Läuft", "blue"], pending: ["Wartet", ""], cancelled: ["Abgebrochen", "amber"] };
const rtPill = (st) => { const [l, t] = RT_STATUS[st] || [st, ""]; return pill(l, t, st === "running", st === "running"); };

// rtHistory lists the finished runs, one line each; what went wrong is named with its server and
// cut off at the end of the line (the click on the row shows everything).
function rtHistory(runs) {
  if (!runs.length) return `<div class="flush-pad">${empty("Noch kein Testlauf", "", "", "list")}</div>`;
  return `<div class="table-wrap"><table class="lines rt-history"><thead><tr><th>Zeit</th><th>Plan</th><th>Ergebnis</th><th class="num">Erfolgreich</th><th>Auffällig</th><th class="num">Dauer</th><th>Gestartet von</th><th class="num">Bericht</th></tr></thead><tbody>
    ${runs.map((x) => {
      const res = x.results || [], ok = res.filter((y) => y.status === "ok").length;
      const odd = [["error", "Fehler"], ["warning", "Hinweis"], ["skipped", "Übersprungen"]].map(([st, l]) => [st, l, res.filter((y) => y.status === st).map((y) => `${y.vmid} ${y.name}`)]).filter((y) => y[2].length);
      const text = [x.error, ...odd.map(([st, l, g]) => (st === x.status ? "" : l + ": ") + g.join(", "))].filter(Boolean).join(" · ");
      return `<tr data-show="${esc(x.id)}"><td class="l-time"><button class="link-btn" type="button" title="Einzelheiten zeigen">${fmtTime(x.start, true)}</button></td>
        <td class="l-main" title="${esc(x.plan_name)}">${esc(x.plan_name)}</td><td class="l-state">${rtPill(x.status)}</td>
        <td class="num rt-ok">${res.length ? `${ok} von ${res.length}` : "—"}</td>
        <td class="rt-odd${x.error || odd.some((y) => y[0] === "error") ? " bad" : ""}" title="${esc(text)}">${esc(text) || '<span class="muted">—</span>'}</td>
        <td class="num rt-dur">${fmtDur(x.start, x.end) || "—"}</td><td class="rt-by" title="${esc(x.by)}">${esc(x.by)}</td>
        <td class="act"><a class="ib" href="/api/restoretests/report?run=${enc(x.id)}" target="_blank" rel="noopener" title="Bericht öffnen" aria-label="Bericht vom ${fmtTime(x.start, true)} öffnen" data-noshow>${icon("list")}</a></td></tr>`;
    }).join("")}</tbody></table></div>`;
}

PAGES["/restoretests"] = async (el, token) => {
  await loadConn();
  const draw = async () => {
    const r = await GET("/api/restoretests");
    if (token !== pageToken) return;
    const plans = r.plans || [], runs = r.runs || [], act = r.active, kept = r.kept || {};
    const cl = (id) => (state.clusters.find((c) => c.id === id) || {}).name || id;
    el.innerHTML = pageHead("Restore-Tests", "Spielt regelmäßig die neueste Sicherung jedes Servers testweise zurück, startet sie abgeschottet vom Netzwerk, prüft ob das System hochkommt und löscht sie wieder – oder lässt sie als Testsystem stehen. So weißt du, dass die Sicherungen im Ernstfall funktionieren.",
      `<button class="btn" type="button" data-add>${icon("plus")} Plan anlegen</button>`) +
      (act ? `<div class="panel"><div class="panel-head"><div><div class="panel-title">Läuft gerade: ${esc(act.plan_name)}</div><div class="muted small">gestartet ${fmtTime(act.start)} von ${esc(act.by)}</div></div>
        <button class="btn red sm" type="button" data-cancel>${icon("stop")} Abbrechen</button></div>${rtTable(act, true)}</div>` : "") +
      `<div class="panel flush"><div class="panel-head"><div class="panel-title">Pläne</div></div>
        ${plans.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Plan</th><th>Quelle</th><th>Getestet auf</th><th>Zeitplan</th><th>Auswahl</th><th></th></tr></thead><tbody>
        ${plans.map((p) => `<tr class="${p.enabled ? "" : "off"}"><td data-l="Plan"><div class="t-main">${esc(p.name)}</div>${p.enabled ? "" : '<div class="t-sub">Zeitplan aus</div>'}</td>
          <td data-l="Quelle" class="small">${esc(serverName(p.pbs))} / <b>${esc(p.store)}</b></td>
          <td data-l="Getestet auf" class="small">${esc(cl(p.cluster))} · ${esc(p.node)}<div class="t-sub">Disks auf ${esc(p.storage)} · ${p.network === "bridge" ? "Netzwerk " + esc(rtNetText(p)) : "Netzwerk getrennt"}${p.keep ? " · bleiben stehen" : ""}</div></td>
          <td data-l="Zeitplan" class="small">${esc(p.schedule_text || "—")}${!p.enabled ? `<div class="t-sub">Zeitplan aus – nur „Jetzt testen“</div>` : (p.next || []).length ? `<div class="next-runs"><span class="t-sub">Nächste Tests:</span>${p.next.slice(0, 3).map((t) => `<span class="next-run">${esc(new Date(t * 1000).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }))} ${esc(new Date(t * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }))}</span>`).join("")}</div>` : ""}</td>
          <td data-l="Auswahl" class="small">${p.select === "all" ? "alle Server" : (p.select === "include" ? "nur " : "alle außer ") + esc(p.vmids)}</td>
          <td class="act"><div class="row-actions"><button class="btn sm" type="button" data-run="${p.id}" ${act ? "disabled" : ""}>${icon("play")} Jetzt testen</button>
            <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${p.id}">${icon("pencil")}</button>
            <button class="ib red" type="button" title="Löschen" aria-label="Löschen" data-del="${p.id}">${icon("trash")}</button></div></td></tr>`).join("")}
        </tbody></table></div>` : `<div class="flush-pad">${empty("Noch kein Plan", "Zum Beispiel: jeden Samstag um 02:00 alle Server aus dem Hauptspeicher auf pve1 testen.", `<button class="btn sm" type="button" data-add2>${icon("plus")} Plan anlegen</button>`, "shield")}</div>`}</div>
      ${keptPanels(plans, kept, cl)}
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Verlauf</div></div>
        ${rtHistory(runs.filter((x) => x.status !== "running"))}</div>
      <div class="callout"><div class="ct"><div class="ch">So bleibt der Test vom Betrieb getrennt</div><div class="cb">Jeder Server wird unter einer freien Test-ID (ab 990000) mit neuen MAC-Adressen wiederhergestellt. Vor dem Start werden die Netzwerkkarten getrennt, durchgereichte PCI- und USB-Geräte, Bind-Mounts und eingelegte ISOs entfernt, CPU und RAM begrenzt und der Autostart abgeschaltet. Vorher prüft die Appliance, ob Platz und Arbeitsspeicher reichen – sonst wird der Server übersprungen. Nach dem Test wird alles gelöscht, auch ein Speicher, den die Appliance nur für den Test in Proxmox VE eingetragen hat; Reste eines abgebrochenen Laufs räumt der nächste Lauf weg. Ein Plan kann die Gäste stattdessen als Testsystem stehen lassen – wahlweise an einer eigenen Bridge oder einem eigenen VLAN; dann ersetzt jeder Lauf sie durch frische Kopien.</div></div></div>`;
    qsa("[data-add], [data-add2]", el).forEach((b) => b.onclick = () => rtPlanForm(null, draw));
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => rtPlanForm(plans.find((p) => p.id === b.dataset.edit), draw));
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const p = plans.find((x) => x.id === b.dataset.del);
      const n = (kept[p.id] || []).length;
      if (await confirmDialog({ title: `Plan „${p.name}“ löschen?`, text: `Der Verlauf bleibt erhalten.${n ? ` Die ${n === 1 ? "behaltene Test-VM wird" : n + " behaltenen Test-Gäste werden"} in Proxmox VE ebenfalls gelöscht.` : ""}`, button: "Löschen" }))
        run(b, async () => { await DEL(`/api/restoretests/${p.id}`); await draw(); }, "Gelöscht.");
    });
    qsa("[data-delkept]", el).forEach((b) => b.onclick = async () => {
      const p = plans.find((x) => x.id === b.dataset.delkept), list = kept[p.id] || [];
      if (await confirmDialog({ title: "Behaltene Test-Gäste löschen?", text: `${list.map((k) => `${k.vmid} ${esc(k.name)}`).join(", ")} ${list.length === 1 ? "wird" : "werden"} in Proxmox VE gestoppt und mit ihren Disks gelöscht. Der nächste Lauf von „${esc(p.name)}“ legt neue an.`, button: "Löschen" }))
        run(b, async () => {
          await POST(`/api/restoretests/${p.id}/kept/delete`);
          // deleting runs in the background: wait until the guests are gone (at most a minute)
          for (let i = 0; i < 20 && token === pageToken; i++) {
            await sleep(3000);
            if (!((await GET("/api/restoretests")).kept || {})[p.id]?.length) break;
          }
          await draw();
        }, "Test-Gäste gelöscht.");
    });
    qsa("[data-run]", el).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: "Restore-Test jetzt starten?", text: "Die Server werden nacheinander auf dem gewählten Knoten wiederhergestellt und gestartet. Das belastet Speicher und Netzwerk – am besten außerhalb der Arbeitszeit.", button: "Starten", tone: "blue", ic: "play" }))
        run(b, async () => { await POST(`/api/restoretests/${b.dataset.run}/run`); await draw(); }, "Restore-Test gestartet.");
    });
    const cb = qs("[data-cancel]", el);
    if (cb) cb.onclick = async () => { if (await confirmDialog({ title: "Test abbrechen?", text: "Der gerade getestete Server wird noch aufgeräumt.", button: "Abbrechen" })) run(cb, () => POST("/api/restoretests/cancel"), "Wird abgebrochen …"); };
    qsa("[data-noshow]", el).forEach((a) => a.onclick = (e) => e.stopPropagation());
    qsa("[data-show]", el).forEach((row) => row.onclick = () => {
      const x = runs.find((y) => y.id === row.dataset.show);
      const dlg = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("shield")}</span><div class="grow"><div class="dlg-title">${esc(x.plan_name)} · ${fmtTime(x.start, true)}</div><p class="dlg-text">${x.end ? "Dauer " + fmtDur(x.start, x.end) + " · " : ""}gestartet von ${esc(x.by)}</p></div>${rtPill(x.status)}</div>
        <div class="dlg-body">${x.error ? `<div class="form-error">${esc(x.error)}</div>` : ""}${rtTable(x, false)}</div>
        <div class="dlg-foot"><a class="btn gray" href="/api/restoretests/report?run=${enc(x.id)}&download=1">${icon("download")} Herunterladen</a><a class="btn" href="/api/restoretests/report?run=${enc(x.id)}" target="_blank" rel="noopener">${icon("list")} Bericht öffnen</a><span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button></div>`, "xwide");
    });
    if (act) kickRunning();
    return !!act;
  };
  el.innerHTML = pageHead("Restore-Tests", "Lade …");
  let active = await draw();
  const loop = async () => { active = await draw(); };
  every(5000, token, async () => { if (active || Math.random() < 0.2) await loop(); });
};

// rtNetText: "vmbr1" or "vmbr1, VLAN 20".
const rtNetText = (p) => p.bridge + (p.vlan ? ", VLAN " + p.vlan : "");

// keptPanels lists the test guests plans left standing (a test system), one panel per plan.
function keptPanels(plans, kept, cl) {
  return plans.filter((p) => (kept[p.id] || []).length).map((p) => `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">Testsystem: ${esc(p.name)}</div>
      <div class="muted small">Diese Test-Gäste bleiben auf ${esc(cl(p.cluster))} · ${esc(p.node)} stehen, bis der nächste Lauf sie durch frische Kopien ersetzt. Sie haben dieselben IP-Adressen wie die Originale. Sicherungsjobs mit „Alle“ sichern sie nicht mit – die Appliance trägt sie dort als Ausnahme ein.</div></div>
      ${can("admin") ? `<button class="btn gray sm" type="button" data-delkept="${esc(p.id)}">${icon("trash")} Alle löschen</button>` : ""}</div>
    <div class="table-wrap"><table class="resp"><thead><tr><th>Test-Gast</th><th>Kopie von</th><th>Sicherung vom</th><th>Netzwerk</th><th>Test</th></tr></thead><tbody>
    ${kept[p.id].map((k) => `<tr><td data-l="Test-Gast"><div class="t-main"><span class="tag mono">${k.type === "lxc" ? "CT" : "VM"}</span> ${k.vmid} ${esc(k.name)}</div><div class="t-sub">${k.running ? '<span class="dot green"></span> lief nach dem Test weiter' : '<span class="dot"></span> nach dem Test ausgeschaltet'}</div></td>
      <td data-l="Kopie von">${esc(k.orig.split("/")[1])} ${esc(k.orig_name || "")}</td>
      <td data-l="Sicherung vom" class="small nowrap">${fmtTime(k.backup, true)}<div class="t-sub">zurückgespielt ${fmtAgo(k.restored)}</div></td>
      <td data-l="Netzwerk" class="small">${esc(k.network)}</td>
      <td data-l="Test">${rtPill(k.status)}</td></tr>`).join("")}
    </tbody></table></div></div>`).join("");
}

function rtTable(x, live) {
  return `<div class="table-wrap"><table class="resp"><thead><tr><th>Server</th><th>Status</th><th>Sicherung vom</th><th>Dauer</th><th>Ergebnis</th>${live ? "" : "<th>Bild</th>"}</tr></thead><tbody>
    ${(x.results || []).map((r) => `<tr><td data-l="Server"><div class="t-main"><span class="tag mono">${guestKind(r.type)}</span> ${esc(r.vmid)} ${esc(r.name || "")}</div>${r.test_id ? `<div class="t-sub">Test-ID ${r.test_id}${r.disk_bytes ? " · " + fmtBytes(r.disk_bytes) : ""}</div>` : ""}</td>
      <td data-l="Status">${rtPill(r.status)}${r.phase ? `<div class="t-sub">${esc(r.phase)} …</div>` : ""}</td>
      <td data-l="Sicherung vom" class="small nowrap">${fmtTime(r.backup_time, true)}</td>
      <td data-l="Dauer" class="small nowrap">${r.restore_secs ? "Restore " + fmtSecs(r.restore_secs) : ""}${r.boot_secs ? "<br>Start " + fmtSecs(r.boot_secs) : ""}</td>
      <td data-l="Ergebnis" class="small"><div class="${r.status === "error" ? "bad" : ""}">${esc(r.info || "")}${can("admin") && /braucht die Prüfung den SSH-Zugang/.test(r.info || "") ? ` <a href="/hosts?ssh=${enc(x.cluster || "")}" data-go data-close>SSH-Zugang einrichten</a>` : ""}</div>${r.hostname ? `<div class="t-sub">Hostname ${esc(r.hostname)}</div>` : ""}
        ${(r.services || []).length ? `<div class="t-sub svc-pills">Dienste: ${r.services.map((s) => `<span title="Port ${s.port} ${s.ok ? "lauscht" : "lauscht nicht"}">${pill(String(s.port), s.ok ? "green" : "rose")}</span>`).join(" ")}</div>` : ""}${(r.open_ports || []).length ? `<div class="t-sub">Offen waren: ${r.open_ports.join(", ")}</div>` : ""}${r.notes ? `<div class="t-sub">Isoliert: ${esc(r.notes)}</div>` : ""}</td>
      ${live ? "" : `<td data-l="Bild">${r.screenshot ? `<a href="/api/restoretests/screenshot?run=${enc(x.id)}&file=${enc(r.screenshot)}" target="_blank" rel="noopener"><img src="/api/restoretests/screenshot?run=${enc(x.id)}&file=${enc(r.screenshot)}" alt="Screenshot ${esc(r.vmid)}" style="width:160px;border:1px solid var(--line);border-radius:var(--r)"></a>` : '<span class="muted small">—</span>'}</td>`}</tr>`).join("") || `<tr><td colspan="6" class="muted">Noch keine Server.</td></tr>`}
  </tbody></table></div>`;
}

function rtPlanForm(p, done, preset = {}) {
  const edit = !!p;
  p = p || { ...{ enabled: true, select: "all", weekdays: [6], time: "02:00", max_cores: 4, max_memory: 8192, boot_wait: 180, time_limit: 240, id_base: 990000, cluster: state.clusters[0]?.id, pbs: state.servers[0]?.id }, ...preset };
  let pick;
  // The ports to check, by guest ID, as typed ("100: 443, 3306" per line in the plan). Entries of
  // guests the plan does not test stay until the dialog closes, but are not saved.
  const ports = new Map();
  (p.services || "").split("\n").forEach((l) => {
    const m = l.match(/^\s*(\d+)\s*:\s*(.+?)\s*$/);
    if (m) ports.set(m[1], [ports.get(m[1]), m[2]].filter(Boolean).join(", "));
  });
  const tested = (sel, id) => sel === "all" || pick.has(id) === (sel === "include");
  formDialog({
    title: edit ? `Plan „${p.name}“ bearbeiten` : "Restore-Test-Plan anlegen", ic: "shield",
    fields: [
      { name: "name", label: "Name", value: p.name, required: true, placeholder: "Wöchentlicher Test", wide: true },
      { type: "html", wide: true, html: `<div class="section-title">Was wird getestet?</div>` },
      { name: "pbs", label: "Backup-Server", type: "select", value: p.pbs, options: state.servers.map((x) => [x.id, x.name]) },
      { name: "store", label: "Datastore", type: "select", options: [["", "Lade …"]], hint: "Auch USB-Platten: Sie werden für den Test eingehängt und danach wieder ausgehängt." },
      { name: "select", type: "radio", label: "Server", value: p.select, options: [["all", "Alle", "Jeweils die neueste Sicherung"], ["include", "Nur …", "Nur die Auswahl"], ["exclude", "Alle außer …", "Auswahl auslassen"]] },
      { type: "html", wide: true, html: guestPickHTML("Name oder ID"), name: "vmids" },
      { type: "html", wide: true, html: `<div class="section-title">Wo wird getestet?</div><div class="hint">Am besten ein Knoten und Speicher mit genug freiem Platz, nicht der Speicher der Produktiv-VMs, wenn er knapp ist.</div>` },
      { name: "cluster", label: "Proxmox VE", type: "select", value: p.cluster, options: state.clusters.map((x) => [x.id, x.name]) },
      { name: "node", label: "Knoten", type: "select", options: [["", "Lade …"]] },
      { name: "storage", label: "Speicher für die Test-Disks", type: "select", options: [["", "Lade …"]] },
      { type: "html", wide: true, html: `<div class="section-title">Wann?</div>` },
      { name: "repeat", type: "radio", label: "Rhythmus", value: p.repeat || "weekly", options: [["weekly", "Wöchentlich", "An bestimmten Wochentagen, auch alle 2–4 Wochen"], ["monthly", "Monatlich", "Z. B. erster oder letzter Sonntag, auch alle 2, 3 oder 6 Monate"]] },
      { type: "html", wide: true, name: "weekdays", html: `<span class="fl">Wochentage</span>${dayPick(p.weekdays, "data-wd")}<span class="err" hidden></span>` },
      { name: "every_weeks", label: "Wie oft", type: "select", value: p.every_weeks || 1, options: [[1, "jede Woche"], [2, "alle 2 Wochen"], [3, "alle 3 Wochen"], [4, "alle 4 Wochen"]] },
      { name: "start_date", label: "Gezählt ab", type: "date", value: p.start_date || new Date().toISOString().slice(0, 10), hint: "Die Woche dieses Datums ist eine Test-Woche." },
      { name: "month_mode", type: "radio", label: "An welchem Tag?", value: p.month_mode || "weekday", options: [["weekday", "Wochentag", "z. B. der erste oder letzte Sonntag"], ["day", "Datum", "z. B. der 15. oder der Monatsletzte"]] },
      { name: "month_week", label: "Der …", type: "select", value: p.month_week || "1", options: [["1", "erste"], ["2", "zweite"], ["3", "dritte"], ["4", "vierte"], ["last", "letzte"]] },
      { name: "month_weekday", label: "Wochentag", type: "select", value: p.month_weekday || 7, options: dayOptions() },
      { name: "month_day", label: "Tag im Monat", type: "select", value: p.month_day || 1, options: [...Array(30).keys()].map((i) => [i + 1, `${i + 1}.`]).concat([[31, "letzter Tag"]]) },
      { name: "every_months", label: "Wie oft", type: "select", value: p.every_months || 1, options: [[1, "jeden Monat"], [2, "alle 2 Monate"], [3, "alle 3 Monate (Quartal)"], [4, "alle 4 Monate"], [6, "alle 6 Monate"], [12, "einmal im Jahr"]] },
      { name: "start_month", label: "Beginnend im", type: "select", value: p.start_month || (new Date().getMonth() + 1), options: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"].map((m, i) => [i + 1, m]) },
      { name: "time", label: "Uhrzeit", type: "time", value: p.time },
      { type: "html", wide: true, name: "sched_preview", html: `<div class="sched-preview" data-sched></div>` },
      { name: "enabled", label: "Zeitplan aktiv", type: "checkbox", value: p.enabled },
      { type: "html", wide: true, html: `<div class="section-title">Dienste prüfen</div>` },
      { name: "ports", label: "Ports prüfen", type: "checkbox", value: !!p.services, wide: true, hint: "Schaut nach dem Start im Test-Gast nach, ob die Dienste laufen, z. B. 443 für einen Webserver. Ohne Haken wird nur der Start geprüft." },
      { type: "html", wide: true, name: "services", html: `<span class="fl">Ports je Server <span class="muted small" data-pcount></span></span>
        <div class="hint">Mehrere Ports mit Komma trennen. Server ohne Ports werden nur gestartet, nicht geprüft. VMs brauchen den Gast-Agenten, Container den SSH-Zugang zu den Knoten (unter Proxmox-VE-Hosts einzurichten, auch ohne Host-Sicherung).</div>
        <div class="section port-list" data-plist></div><span class="err" hidden></span>` },
      { name: "service_wait", label: "Höchstens auf Dienste warten (Min.)", type: "number", min: 1, max: 60, value: p.service_wait || 5, wide: true, hint: "Der Test geht weiter, sobald alle Ports lauschen (TCP). Domain-Controller mit mehreren Partnern brauchen ohne Netzwerk oft 20 Minuten, bis DNS startet." },
      { type: "html", wide: true, html: `<div class="section-title">Grenzen</div>` },
      { name: "max_cores", label: "Höchstens CPU-Kerne", type: "number", min: 0, value: p.max_cores, hint: "0 = wie das Original" },
      { name: "max_memory", label: "Höchstens RAM (MiB)", type: "number", min: 0, value: p.max_memory, hint: "0 = wie das Original" },
      { name: "boot_wait", label: "Wartezeit nach dem Start (s)", type: "number", min: 30, value: p.boot_wait, hint: "Bis zum Screenshot; mit Gast-Agent endet sie früher." },
      { name: "time_limit", label: "Zeitlimit je Restore (Min.)", type: "number", min: 1, value: p.time_limit },
      { name: "id_base", label: "Test-IDs ab", type: "number", min: 100, value: p.id_base, mono: true },
      { type: "html", wide: true, html: `<div class="section-title">Netzwerk der Test-Gäste</div>` },
      { name: "network", type: "radio", label: "Netzwerkkarten", value: p.network || "", wide: true, options: [["", "Getrennt", "Ohne Verbindung – der sichere Standard"], ["bridge", "Mit einem Netz verbinden", "Eine Bridge, z. B. ein eigenes Testnetz"]] },
      { name: "bridge", label: "Bridge", type: "select", options: [["", "Lade …"]] },
      { name: "vlan", label: "VLAN (optional)", type: "number", min: 1, max: 4094, value: p.vlan || "", placeholder: "ohne" },
      { type: "html", wide: true, name: "net_warn", html: callout("yellow", "Nur ein vom Betrieb getrenntes Netz", "Die Test-Gäste bekommen neue MAC-Adressen, haben aber dieselben IP-Adressen und Rechnernamen wie die Originale. Wähle eine eigene Bridge ohne Verbindung zum Produktivnetz oder ein eigenes VLAN. Dieselbe Bridge mit demselben VLAN wie beim Original lässt die Appliance getrennt.") },
      { type: "html", wide: true, html: `<div class="section-title">Nach dem Test</div>` },
      { name: "keep", label: "Test-Gäste stehen lassen (Testsystem)", type: "checkbox", value: p.keep, wide: true,
        hint: "Die zurückgespielten Gäste bleiben auf dem Knoten und lassen sich dort ausprobieren. Der nächste Lauf ersetzt sie durch frische Kopien der neuesten Sicherung; Gäste, die der Plan nicht mehr testet, werden gelöscht. Aus Sicherungsjobs mit „Alle“ nimmt die Appliance sie aus." },
      { name: "keep_running", label: "Eingeschaltet lassen", type: "checkbox", value: p.keep_running, wide: true, hint: "Sonst werden sie nach dem Test heruntergefahren." },
      { name: "keep_failed", label: "Fehlgeschlagene Test-VMs zur Untersuchung behalten (bis zum nächsten Lauf)", type: "checkbox", value: p.keep_failed, wide: true },
    ],
    onMount: async (d) => {
      const form = qs("form", d);
      const schedValues = () => {
        const v = formValues(form);
        const out = { repeat: v.repeat, time: v.time, weekdays: pickedDays(d),
          every_weeks: Number(v.every_weeks), start_date: v.start_date, month_mode: v.month_mode, month_week: v.month_week,
          month_weekday: Number(v.month_weekday), month_day: Number(v.month_day), every_months: Number(v.every_months), start_month: Number(v.start_month) };
        return out;
      };
      // The guests to choose from: those with backups on the datastore. A USB disk that is not
      // plugged in or not mounted cannot be read – then all guests of Proxmox VE.
      let listed = "", guests = null, guestNote = "Lade …", missing = "", drawn = "";
      // One line per tested guest with a field for its ports. Drawn again only when the guests
      // change: the fields must not be replaced while someone types.
      const portCount = () => {
        const n = qsa("[data-ports]", d).filter((i) => i.value.trim()).length, all = qsa("[data-ports]", d).length;
        qs("[data-pcount]", d).textContent = all ? `· ${n} von ${all} mit Ports` : "";
      };
      const drawPorts = () => {
        const v = formValues(form), box = qs("[data-plist]", d);
        if (!v.ports) return;
        let list = [];
        if (guests) {
          const seen = new Set(guests.map((g) => String(g.vmid)));
          const more = v.select === "include" ? pick.value().split(",").filter(Boolean) : [...ports.keys()];
          list = guests.concat(more.filter((id) => !seen.has(id)).map((id) => ({ vmid: id, name: "", sub: missing }))).filter((g) => tested(v.select, g.vmid));
        }
        const key = guests ? JSON.stringify(list) : guestNote;
        if (key === drawn) return;
        drawn = key;
        box.innerHTML = list.map((g) => `<div class="port-row" data-field="port-${esc(g.vmid)}"><label for="port-${esc(g.vmid)}">${esc(g.vmid)} ${esc(g.name)} <span class="muted small">${g.type ? guestKind(g.type) : esc(g.sub)}</span></label>
          <input type="text" class="mono" id="port-${esc(g.vmid)}" data-ports="${esc(g.vmid)}" value="${esc(ports.get(String(g.vmid)) || "")}" placeholder="keine Prüfung" autocomplete="off"><span class="err" hidden></span></div>`).join("") ||
          `<div class="muted small">${esc(!guests ? guestNote : v.select === "include" && !pick.value() ? "Oben unter „Server“ erst die VMs und Container wählen." : "Keine Server zum Testen.")}</div>`;
        qsa("[data-ports]", box).forEach((i) => i.addEventListener("input", () => { ports.set(i.dataset.ports, i.value); portCount(); }));
        portCount();
      };
      // The guests to choose from: those with backups on the datastore. A USB disk that is not
      // plugged in or not mounted cannot be read – then all guests of Proxmox VE.
      pick = guestPick(d, p.vmids, drawPorts);
      const noGuests = (text) => { guests = null; guestNote = text; pick.note(text); drawPorts(); };
      const loadGuests = async () => {
        const v = formValues(form), key = v.pbs + "/" + v.store;
        if ((v.select === "all" && !v.ports) || key === listed) return;
        if (!v.store) { listed = ""; noGuests("Zuerst den Datastore wählen."); return; }
        listed = key;
        noGuests("Lade …");
        const uniq = (list) => [...new Map(list.map((g) => [g.vmid, g])).values()].sort((a, b) => a.vmid - b.vmid);
        let rows, hint = "", miss = "keine Sicherung in diesem Datastore";
        try {
          const g = (await GET(`/api/restore/source?pbs=${enc(v.pbs)}&store=${enc(v.store)}`)).guests.sort((a, b) => a.last_backup - b.last_backup);
          rows = uniq(g).map((x) => ({ vmid: x.vmid, name: x.name || "", type: x.type, sub: `zuletzt ${fmtTime(x.last_backup, true)}${x.exists ? "" : " · gibt es nicht mehr"}` }));
          if (!rows.length) hint = "In diesem Datastore liegt noch keine Sicherung.";
        } catch (e) {
          try {
            rows = uniq((await GET("/api/guests")).guests).map((x) => ({ vmid: x.vmid, name: x.name || "", type: x.type, sub: x.node || "" }));
            miss = "in Proxmox VE nicht gefunden";
            hint = "Der Datastore ist gerade nicht lesbar. Zur Wahl stehen deshalb alle Gäste aus Proxmox VE; getestet wird nur, wovon dort eine Sicherung liegt.";
          } catch (e2) { if (listed === key) { listed = ""; noGuests(e2.message); } return; }
        }
        if (listed !== key) return;
        guests = rows; missing = miss;
        pick.set(rows, miss, hint);
        drawPorts();
      };
      let pv = 0;
      const preview = async () => {
        const n = ++pv;
        try {
          const r = await POST("/api/restoretests/schedule", schedValues());
          if (n !== pv) return;
          const next = (r.next || []).map((t) => new Date(t * 1000).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }));
          qs("[data-sched]", d).innerHTML = `<b>${esc(r.text)}</b>${next.length ? `<div class="t-sub">Nächste Termine: ${next.map(esc).join(" · ")}</div>` : `<div class="t-sub">Noch kein Termin – Wochentage und Uhrzeit wählen.</div>`}`;
        } catch (e) { /* keep */ }
      };
      const show = () => {
        const v = formValues(form);
        qs('[data-field="vmids"]', d).hidden = v.select === "all";
        const weekly = v.repeat !== "monthly", byDay = v.month_mode === "day";
        ["weekdays", "every_weeks"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = !weekly; });
        qs('[data-field="start_date"]', d).hidden = !weekly || Number(v.every_weeks) <= 1;
        ["month_mode", "every_months"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = weekly; });
        qs('[data-field="start_month"]', d).hidden = weekly || Number(v.every_months) <= 1;
        ["month_week", "month_weekday"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = weekly || byDay; });
        qs('[data-field="month_day"]', d).hidden = weekly || !byDay;
        ["bridge", "vlan", "net_warn"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = v.network !== "bridge"; });
        qs('[data-field="keep_running"]', d).hidden = !v.keep;
        qs('[data-field="keep_failed"]', d).hidden = !!v.keep;
        ["services", "service_wait"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = !v.ports; });
        loadGuests();
        drawPorts();
        preview();
      };
      form.addEventListener("change", show);
      show();
      const fillStore = async (val) => { await fillStores(qs('[name="store"]', d), qs('[name="pbs"]', d).value, { value: val }); await loadGuests(); };
      const fillStorage = async (val) => {
        const sel = qs('[name="storage"]', d);
        try {
          const r = await GET(`/api/pve/${qs('[name="cluster"]', d).value}/nodes/${enc(qs('[name="node"]', d).value)}/storages?content=images`);
          sel.innerHTML = r.storages.map((x) => `<option value="${esc(x.storage)}" ${x.storage === val ? "selected" : ""}>${esc(x.storage)} (${fmtBytes(x.avail)} frei)</option>`).join("");
        } catch (e) { sel.innerHTML = ""; }
      };
      const fillBridges = async (val) => {
        const sel = qs('[name="bridge"]', d);
        try {
          const r = await GET(`/api/pve/${qs('[name="cluster"]', d).value}/nodes/${enc(qs('[name="node"]', d).value)}/bridges`);
          sel.innerHTML = r.bridges.map((b) => `<option ${b === val ? "selected" : ""}>${esc(b)}</option>`).join("") || `<option value="">Keine Bridge auf diesem Knoten</option>`;
        } catch (e) { sel.innerHTML = `<option value="">${esc(e.message)}</option>`; }
      };
      const fillNodes = async (val, sval) => {
        const sel = qs('[name="node"]', d);
        try {
          const r = await GET(`/api/pve/${qs('[name="cluster"]', d).value}/storages`);
          sel.innerHTML = (r.nodes || []).map((n) => `<option ${n.node === val ? "selected" : ""}>${esc(n.node)}</option>`).join("");
        } catch (e) { sel.innerHTML = ""; }
        await Promise.all([fillStorage(sval), fillBridges(p.bridge)]);
      };
      qs('[name="pbs"]', d).onchange = () => fillStore("");
      qs('[name="cluster"]', d).onchange = () => fillNodes("", "");
      qs('[name="node"]', d).onchange = () => { fillStorage(""); fillBridges(""); };
      await Promise.all([fillStore(p.store), fillNodes(p.node, p.storage)]);
    },
    submit: async (v, d) => {
      v.weekdays = pickedDays(d);
      v.vmids = pick.value();
      const lines = [], bad = {};
      if (v.ports) {
        [...ports].sort((a, b) => a[0] - b[0]).forEach(([id, text]) => {
          const list = text.split(/[\s,;]+/).filter(Boolean);
          if (!list.length || !tested(v.select, id)) return;
          const wrong = list.find((x) => !/^\d{1,5}$/.test(x) || +x < 1 || +x > 65535);
          if (wrong) bad["port-" + id] = `„${wrong}“ ist kein Port (1 bis 65535).`;
          lines.push(`${id}: ${list.join(", ")}`);
        });
      }
      if (Object.keys(bad).length) throw Object.assign(new Error("Bitte die Ports prüfen."), { fields: bad });
      v.services = lines.join("\n");
      delete v.ports;
      ["max_cores", "max_memory", "boot_wait", "service_wait", "time_limit", "id_base", "every_weeks", "month_weekday", "month_day", "every_months", "start_month", "vlan"].forEach((k) => { v[k] = Number(v[k]) || 0; });
      if (edit) await PUT(`/api/restoretests/${p.id}`, v); else await POST("/api/restoretests", v);
      toast("Gespeichert."); done();
    },
  });
}

// ---------- Notfall-Wiederherstellung ----------
// After a total loss: many guests back at once, stage by stage (see core/disaster.go).
const DR_GUEST = { waiting: ["Wartet", ""], restoring: ["Stellt wieder her", "blue"], starting: ["Startet", "blue"], ok: ["Zurück", "green"],
  warning: ["Hinweis", "amber"], error: ["Fehler", "rose"], skipped: ["Übersprungen", "amber"] };
const drPill = (st) => { const [l, t] = DR_GUEST[st] || [st, ""]; const busy = st === "restoring" || st === "starting"; return pill(l, t, busy, busy); };
const DR_STAGES = [[1, "1 – zuerst"], [2, "2"], [3, "3"], [4, "4"], [5, "5 – zuletzt"]];
const drBasis = { measured: "gemessen", derived: "geschätzt", assumed: "angenommen" };

// drRunTable shows the guests of a recovery with their progress.
function drRunTable(x, live) {
  const now = Date.now() / 1000;
  return `<div class="table-wrap"><table class="resp"><thead><tr><th>Stufe</th><th>Server</th><th>Status</th><th>Dauer</th><th>Ergebnis</th><th></th></tr></thead><tbody>
    ${x.guests.map((g) => {
      const took = g.started ? (g.finished || now) - g.started : 0;
      return `<tr><td data-l="Stufe" class="small">${g.stage}</td>
      <td data-l="Server"><div class="t-main"><span class="tag mono">${guestKind(g.type)}</span> ${esc(g.id)} ${esc(g.name || "")}</div>${g.backup ? `<div class="t-sub">Sicherung vom ${fmtTime(g.backup, true)}</div>` : ""}</td>
      <td data-l="Status">${drPill(g.status)}${g.phase && g.phase.toLowerCase() !== (DR_GUEST[g.status] || [""])[0].toLowerCase() ? `<div class="t-sub">${esc(g.phase)} …</div>` : ""}</td>
      <td data-l="Dauer" class="small nowrap">${took ? rtoText(took) : "—"}${g.est ? `<div class="t-sub">geschätzt ca. ${rtoText(g.est)}</div>` : ""}</td>
      <td data-l="Ergebnis" class="small"><span class="${g.status === "error" ? "bad" : ""}">${esc(g.info || "")}</span></td>
      <td class="act">${g.upid ? `<button class="btn gray sm" type="button" data-log="${esc(g.upid)}" data-title="${esc(g.id + " " + (g.name || ""))}">${icon("list")} Protokoll</button>` : ""}</td></tr>`;
    }).join("")}
  </tbody></table></div>`;
}

PAGES["/notfall"] = async (el, token) => {
  await loadConn();
  const admin = can("admin");
  let sources = [], guests = [], picked = new Map(), loadErr = "", state0 = null;
  let opts = { src: "", cluster: state.clusters[0]?.id || "", node: "", storage: "", bridge: "", live: false, replace: false };
  el.innerHTML = pageHead("Notfall-Wiederherstellung", "Nach einem Totalausfall mehrere oder alle Server in einem Rutsch zurückholen – in der richtigen Reihenfolge: zuerst Domänencontroller, DNS und Firewall, dann Datenbanken, dann der Rest. Jeder Server kommt unter seiner ID mit seinen MAC-Adressen zurück, startet und muss laufen, bevor der nächste folgt.") + `<div data-body><div class="panel flex"><span class="spinner"></span> Lade …</div></div>`;
  const body = qs("[data-body]", el);
  const srcOf = (k) => sources.find((s) => s.server + "|" + s.store === k);
  const chosen = () => guests.filter((g) => picked.get(g.id)?.on);

  const history = (runs) => runs.filter((x) => x.status !== "running").length ? `<div class="panel flush"><div class="panel-head"><div class="panel-title">Verlauf</div></div><div class="rows">
    ${runs.filter((x) => x.status !== "running").map((x) => { const n = (st) => x.guests.filter((g) => g.status === st).length;
      return `<div class="row" style="cursor:pointer;align-items:center" data-show="${esc(x.id)}"><span class="when">${fmtTime(x.begin, true)}</span>${rtPill(x.status)}
        <div class="grow"><div class="title"><b>${x.guests.length} Server</b> <span class="muted small">aus ${esc(x.server_name)} / ${esc(x.store)} nach ${esc(x.cluster_name)} / ${esc(x.node)} · ${x.end ? "Dauer " + fmtDur(x.begin, x.end) : ""} · ${esc(x.by)}</span></div>
        <div class="flex" style="margin-top:4px">${n("ok") ? pill(n("ok") + " zurück", "green") : ""}${n("warning") ? pill(n("warning") + " Hinweis", "amber") : ""}${n("error") ? pill(n("error") + " Fehler", "rose") : ""}${n("skipped") ? pill(n("skipped") + " übersprungen", "amber") : ""}</div></div>${icon("chevron-down")}</div>`; }).join("")}
    </div></div>` : "";

  const bindLogs = (root, x) => qsa("[data-log]", root).forEach((b) => b.onclick = () => showTask("pve:" + x.cluster, b.dataset.log, "Wiederherstellung " + b.dataset.title));

  // progress of the running recovery
  const drawActive = (a) => {
    const left = a.guests.filter((g) => g.status === "waiting").reduce((s, g) => s + (g.est || 0), 0);
    const cur = a.guests.find((g) => g.status === "restoring" || g.status === "starting");
    const curLeft = cur && cur.est ? Math.max(0, cur.est - (Date.now() / 1000 - cur.started)) : 0;
    const done = a.guests.filter((g) => !["waiting", "restoring", "starting"].includes(g.status)).length;
    body.innerHTML = `<div class="panel"><div class="panel-head"><div><div class="panel-title">Läuft: ${done} von ${a.guests.length} Servern fertig</div>
        <div class="muted small">Aus ${esc(a.server_name)} / ${esc(a.store)} nach ${esc(a.cluster_name)} / ${esc(a.node)} · gestartet ${fmtTime(a.begin)} von ${esc(a.by)}${left + curLeft ? ` · noch ca. ${rtoText(left + curLeft)}` : ""}</div></div>
        ${admin ? (a.stopping ? `<span class="muted small">Hält nach dem aktuellen Server an …</span>` : `<button class="btn red sm" type="button" data-stop>${icon("stop")} Anhalten</button>`) : ""}</div>
      ${drRunTable(a, true)}</div>`;
    bindLogs(body, a);
    const st = qs("[data-stop]", body);
    if (st) st.onclick = async () => {
      if (await confirmDialog({ title: "Notfall-Wiederherstellung anhalten?", text: "Der Server, der gerade zurückkommt, wird noch fertig. Die übrigen werden übersprungen.", button: "Anhalten" }))
        run(st, async () => { await POST("/api/disaster/cancel"); await load(); }, "Hält nach dem aktuellen Server an.");
    };
  };

  const guestRows = () => guests.length ? guests.map((g) => { const p = picked.get(g.id); return `<tr class="${p.on ? "" : "dim"}">
      <td><input type="checkbox" data-on="${g.id}" ${p.on ? "checked" : ""} aria-label="${esc(g.id + " " + g.name)} wiederherstellen"></td>
      <td data-l="Server"><div class="t-main"><span class="tag mono">${guestKind(g.type)}</span> ${g.id} ${esc(g.name || "")}</div>${g.encrypted ? `<div class="t-sub">verschlüsselt</div>` : ""}</td>
      <td data-l="Sicherung vom" class="small nowrap">${fmtTime(g.backup, true)}<div class="t-sub">${fmtAgo(g.backup)} · ${fmtBytes(g.size)}</div></td>
      <td data-l="Dauer" class="small nowrap">${g.est ? "ca. " + rtoText(g.est) : "—"}${g.basis ? `<div class="t-sub">${drBasis[g.basis] || ""}</div>` : ""}</td>
      <td data-l="Im Ziel" class="small">${g.present ? `<span class="${g.present === "running" ? "warnc" : ""}">vorhanden, ${g.present === "running" ? "läuft" : "aus"}</span>${g.node ? `<div class="t-sub">${esc(g.node)}</div>` : ""}` : '<span class="muted">fehlt</span>'}</td>
      <td data-l="Stufe"><select data-stage="${g.id}" aria-label="Stufe ${g.id}" style="min-width:120px">${DR_STAGES.map(([v, l]) => `<option value="${v}" ${p.stage === v ? "selected" : ""}>${l}</option>`).join("")}</select></td>
      <td data-l="Starten"><label class="check"><input type="checkbox" data-start="${g.id}" ${p.start ? "checked" : ""}><span>starten</span></label></td></tr>`; }).join("")
    : `<tr><td colspan="7" class="muted">${esc(loadErr || "In dieser Quelle liegen keine Sicherungen von VMs oder Containern.")}</td></tr>`;

  const summary = () => {
    const list = chosen();
    if (!list.length) return `<span class="muted">Noch kein Server gewählt.</span>`;
    const total = list.reduce((s, g) => s + (g.est || 0), 0);
    const stages = DR_STAGES.map(([v]) => [v, list.filter((g) => picked.get(g.id).stage === v)]).filter(([, l]) => l.length);
    return `<b>${list.length} ${list.length === 1 ? "Server" : "Server"}</b>${total ? `, nacheinander ca. <b>${rtoText(total)}</b>` : ""}<div class="t-sub">${stages.map(([v, l]) => `Stufe ${v}: ${l.map((g) => esc(g.id + " " + (g.name || ""))).join(", ")}`).join(" → ")}</div>`;
  };

  const drawForm = (runs) => {
    const srcOptions = sources.map((s) => `<option value="${esc(s.server + "|" + s.store)}" ${s.server + "|" + s.store === opts.src ? "selected" : ""} ${s.present ? "" : "disabled"}>${esc(s.server_name)} / ${esc(s.label)}${s.kind === "usb" ? (s.present ? " (USB)" : " (USB, nicht angesteckt)") : s.kind === "share" ? " (NAS)" : ""}</option>`).join("");
    body.innerHTML = `<div class="panel"><div class="form-grid cols-3">
        <div class="field"><label class="fl" for="dr-src">Woher – Sicherungen aus</label><select id="dr-src" data-o="src">${srcOptions}</select><span class="hint">Am schnellsten ein Datastore am Backup-Server; auch USB-Platten und Cloud-Speicher.</span></div>
        <div class="field"><label class="fl" for="dr-cl">Wohin – Proxmox VE</label><select id="dr-cl" data-o="cluster">${state.clusters.map((c) => `<option value="${esc(c.id)}" ${c.id === opts.cluster ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div class="field"><label class="fl" for="dr-node">Knoten</label><select id="dr-node" data-o="node"><option>Lade …</option></select></div>
        <div class="field"><label class="fl" for="dr-st">Speicher für die Disks</label><select id="dr-st" data-o="storage"><option>Lade …</option></select></div>
        <div class="field"><label class="fl" for="dr-br">Fehlende Netzwerk-Bridges</label><select id="dr-br" data-o="bridge"><option>Lade …</option></select><span class="hint">Ein neuer Host heißt seine Bridges oft anders – Karten ohne passende Bridge kommen hierhin.</span></div>
        <div class="field"><span class="fl">Optionen</span>
          <label class="check"><input type="checkbox" data-o="live" ${opts.live ? "checked" : ""}><span class="ct"><span>Live-Restore für VMs</span><small>Die VM startet sofort, die Daten kommen im Hintergrund nach – schneller wieder da, anfangs langsamer.</small></span></label>
          <label class="check"><input type="checkbox" data-o="replace" ${opts.replace ? "checked" : ""}><span class="ct"><span>Vorhandene ersetzen</span><small>Ausgeschaltete Gäste mit derselben ID werden überschrieben (mit Passwort).</small></span></label></div>
      </div></div>
      <div class="panel flush"><div class="panel-head"><div><div class="panel-title">Server und Reihenfolge</div><div class="muted small">Stufe 1 kommt zuerst; die nächste Stufe beginnt erst, wenn die Server davor laufen. Den Vorschlag macht der Name (DC, DNS, Firewall → 1, Datenbanken → 2).</div></div>
        <div class="flex"><button class="btn gray sm" type="button" data-all>Alle fehlenden</button><button class="btn gray sm" type="button" data-none>Keine</button></div></div>
        <div class="table-wrap"><table class="resp"><thead><tr><th></th><th>Server</th><th>Sicherung vom</th><th>Dauer</th><th>Im Ziel</th><th>Stufe</th><th>Starten</th></tr></thead><tbody data-rows>${guestRows()}</tbody></table></div>
        <div class="panel-foot flex" style="padding:16px 24px;border-top:1px solid var(--line)"><div class="grow small" data-sum>${summary()}</div>
          ${admin ? `<button class="btn red" type="button" data-start-dr ${chosen().length ? "" : "disabled"}>${icon("restore")} Notfall-Wiederherstellung starten</button>` : `<span class="muted small">Starten dürfen nur Administratoren.</span>`}</div></div>
      ${history(runs)}`;
    wireForm(runs);
  };

  const refreshRows = () => {
    qs("[data-rows]", body).innerHTML = guestRows();
    qs("[data-sum]", body).innerHTML = summary();
    const b = qs("[data-start-dr]", body);
    if (b) b.disabled = !chosen().length;
    wireRows();
  };
  const wireRows = () => {
    qsa("[data-on]", body).forEach((c) => c.onchange = () => { picked.get(+c.dataset.on).on = c.checked; refreshRows(); });
    qsa("[data-stage]", body).forEach((s) => s.onchange = () => { picked.get(+s.dataset.stage).stage = +s.value; refreshRows(); });
    qsa("[data-start]", body).forEach((c) => c.onchange = () => { picked.get(+c.dataset.start).start = c.checked; });
  };

  const loadGuests = async () => {
    const s = srcOf(opts.src);
    guests = []; loadErr = "";
    if (s && opts.cluster) {
      try { guests = (await GET(`/api/disaster/guests?pbs=${enc(s.server)}&store=${enc(s.store)}&cluster=${enc(opts.cluster)}`)).guests; }
      catch (e) { loadErr = e.message; }
    }
    picked = new Map(guests.map((g) => [g.id, { on: !g.present, stage: g.stage, start: true }]));
    if (token === pageToken && qs("[data-rows]", body)) refreshRows();
  };

  const fillTarget = async () => {
    const nodeSel = qs('[data-o="node"]', body), stSel = qs('[data-o="storage"]', body), brSel = qs('[data-o="bridge"]', body);
    try {
      const r = await GET(`/api/pve/${enc(opts.cluster)}/storages`);
      const nodes = (r.nodes || []).map((n) => n.node);
      if (!nodes.includes(opts.node)) opts.node = nodes[0] || "";
      nodeSel.innerHTML = nodes.map((n) => `<option ${n === opts.node ? "selected" : ""}>${esc(n)}</option>`).join("") || `<option value="">Kein Knoten erreichbar</option>`;
    } catch (e) { nodeSel.innerHTML = `<option value="">${esc(e.message)}</option>`; return; }
    try {
      const st = (await GET(`/api/pve/${enc(opts.cluster)}/nodes/${enc(opts.node)}/storages?content=images`)).storages;
      if (!st.some((x) => x.storage === opts.storage)) opts.storage = st[0]?.storage || "";
      stSel.innerHTML = st.map((x) => `<option value="${esc(x.storage)}" ${x.storage === opts.storage ? "selected" : ""}>${esc(x.storage)} (${fmtBytes(x.avail)} frei)</option>`).join("") || `<option value="">Kein Speicher für Disks</option>`;
    } catch (e) { stSel.innerHTML = `<option value="">${esc(e.message)}</option>`; }
    try {
      const br = (await GET(`/api/pve/${enc(opts.cluster)}/nodes/${enc(opts.node)}/bridges`)).bridges;
      if (opts.bridge && !br.includes(opts.bridge)) opts.bridge = "";
      if (opts.bridge === "" && br.length && !opts.bridgeSet) opts.bridge = br[0];
      brSel.innerHTML = `<option value="" ${opts.bridge === "" ? "selected" : ""}>Nicht ändern</option>` + br.map((b) => `<option ${b === opts.bridge ? "selected" : ""}>${esc(b)}</option>`).join("");
    } catch (e) { brSel.innerHTML = `<option value="">Nicht ändern</option>`; }
  };

  const wireForm = (runs) => {
    qsa("[data-o]", body).forEach((f) => f.onchange = async () => {
      const k = f.dataset.o;
      opts[k] = f.type === "checkbox" ? f.checked : f.value;
      if (k === "bridge") opts.bridgeSet = true;
      if (k === "cluster" || k === "node") await fillTarget();
      if (k === "src" || k === "cluster") await loadGuests();
    });
    qs("[data-all]", body).onclick = () => { guests.forEach((g) => { picked.get(g.id).on = !g.present; }); refreshRows(); };
    qs("[data-none]", body).onclick = () => { guests.forEach((g) => { picked.get(g.id).on = false; }); refreshRows(); };
    wireRows();
    qsa("[data-show]", body).forEach((row) => row.onclick = () => {
      const x = runs.find((y) => y.id === row.dataset.show);
      const d = openDialog(`${dlgHead({ ic: "restore", title: `Notfall-Wiederherstellung · ${fmtTime(x.begin, true)}`, text: `Aus ${esc(x.server_name)} / ${esc(x.store)} nach ${esc(x.cluster_name)} / ${esc(x.node)}${x.end ? " · Dauer " + fmtDur(x.begin, x.end) : ""} · von ${esc(x.by)}` })}
        <div class="dlg-body">${drRunTable(x, false)}</div><div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button></div>`, "xwide");
      bindLogs(d, x);
    });
    const go1 = qs("[data-start-dr]", body);
    if (go1) go1.onclick = async () => {
      const list = chosen(), s = srcOf(opts.src);
      if (!list.length || !s) return;
      const taken = list.filter((g) => g.present);
      const total = list.reduce((a, g) => a + (g.est || 0), 0);
      const text = `${list.length} Server aus ${esc(s.server_name)} / ${esc(s.label)} nach ${esc(opts.node)} / ${esc(opts.storage)}.${total ? ` Dauer nacheinander ca. ${rtoText(total)}` : ""}${taken.length ? ` ${taken.map((g) => esc(g.id + " " + (g.name || ""))).join(", ")} ${taken.length === 1 ? "wird" : "werden"} dabei überschrieben.` : ""}`;
      let headers;
      if (opts.replace && taken.length) {
        const tok = await askPassword({ title: "Notfall-Wiederherstellung starten?", text, button: "Starten" });
        if (!tok) return;
        headers = confirmHeader(tok);
      } else if (!(await confirmDialog({ title: "Notfall-Wiederherstellung starten?", text, button: "Starten", ic: "restore" }))) return;
      run(go1, async () => {
        const guestsReq = list.map((g) => ({ type: g.type, id: String(g.id), name: g.name, stage: picked.get(g.id).stage, start: picked.get(g.id).start, est: g.est }));
        try {
          await POST("/api/disaster", { cluster: opts.cluster, node: opts.node, storage: opts.storage, server: s.server, store: s.store, bridge: opts.bridge, live: opts.live, replace: opts.replace, guests: guestsReq }, headers);
        } catch (e) {
          if (e.fields) throw new Error(Object.values(e.fields).join(" "));
          throw e;
        }
        await load();
      }, "Notfall-Wiederherstellung gestartet.");
    };
  };

  const load = async () => {
    const r = await GET("/api/disaster");
    if (token !== pageToken) return;
    state0 = r;
    if (r.active) return drawActive(r.active);
    if (!sources.length) {
      sources = (await GET("/api/restore/sources")).sources || [];
      const first = sources.find((x) => x.present && x.kind === "datastore") || sources.find((x) => x.present);
      opts.src = first ? first.server + "|" + first.store : "";
    }
    if (qs("[data-rows]", body) && !r.active) return; // the form is open: leave the choices alone
    drawForm(r.runs || []);
    await Promise.all([fillTarget(), loadGuests()]);
  };
  await load();
  every(3000, token, async () => {
    if (state0?.active || !qs("[data-rows]", body)) await load();
  });
};

// ---------- Sicherungsjobs ----------
// mailStrip says who mails about the backup jobs of a Proxmox VE and switches it.
function mailStrip(c, m) {
  const who = m.appliance
    ? `<b>von der Appliance</b> – im eigenen Design mit allen Servern, Dauer und Datenmenge${m.appliance_to ? `, an ${esc(m.appliance_to)}` : ""}`
    : `<b>von Proxmox VE</b> – die schlichte Proxmox-Mail`;
  const notes = [];
  if (m.appliance && m.pve_sends) notes.push(`${m.pve_sends} ${m.pve_sends === 1 ? "Job meldet" : "Jobs melden"} sich noch selbst und ${m.pve_sends === 1 ? "wird" : "werden"} in Kürze umgestellt.`);
  if (m.appliance && !m.success_mail) notes.push(`Erfolgreiche Läufe bekommt niemand per Mail – unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> steht „Sicherungen“ bei keinem E-Mail-Empfänger auf „Alles“.`);
  if (!m.appliance && !m.appliance_mail) notes.push(`Damit die Appliance übernehmen kann, zuerst unter <a href="/benachrichtigungen" data-go>Benachrichtigungen</a> E-Mail einrichten.`);
  return `<div class="mail-strip"><span class="ms-ic">${icon("bell")}</span><div class="grow"><div>Mails zu diesen Sicherungsjobs ${who}.</div>${notes.map((n) => `<div class="t-sub">${n}</div>`).join("")}</div>
    <div class="flex"><a class="btn gray sm" href="/api/settings/preview?status=ok" target="_blank" rel="noopener">${icon("eye")} So sieht unsere Mail aus</a>
    ${m.appliance ? `<button class="btn gray sm" type="button" data-pvemail="${c.id}|0">Wieder Proxmox VE</button>`
      : `<button class="btn sm" type="button" data-pvemail="${c.id}|1" ${m.appliance_mail ? "" : "disabled"}>Appliance übernimmt</button>`}</div></div>`;
}

// bindPveMail wires the buttons of mailStrip (mails of the backup jobs from the appliance or PVE).
function bindPveMail(root, redraw) {
  qsa("[data-pvemail]", root).forEach((b) => b.onclick = async () => {
    const [cid, on] = b.dataset.pvemail.split("|");
    if (on === "1") {
      const ok = await confirmDialog({ title: "Mails zu Sicherungsjobs von der Appliance?", tone: "", ic: "bell", button: "Umstellen",
        text: "Die Sicherungsjobs in Proxmox VE schicken dann keine eigene Mail mehr; stattdessen meldet die Appliance jeden Lauf in ihrem Design – mit allen Servern, Ergebnis, Dauer und Datenmenge. Alle anderen Meldungen von Proxmox VE bleiben wie sie sind. Zurückstellen geht jederzeit." });
      if (!ok) return;
    }
    run(b, async () => { await PUT(`/api/pve/${cid}/mail`, { appliance: on === "1" }); await redraw(); }, on === "1" ? "Umgestellt – die Mails kommen jetzt von der Appliance." : "Zurückgestellt auf Proxmox VE.");
  });
}

// ---------- time plan ----------
// What runs when: per job a 24-hour track with its runs on the chosen day, each as long as the
// last run took. Runs on the same datastore at the same time are marked; administrators move
// times of Proxmox VE and Backup Server jobs right here.
const TL_GROUPS = [
  ["maint", "Wartung", "maint"], ["backup", "Sicherungen", "save"], ["copy", "Kopien", "copy"], ["usb", "Wechselplatten", "copy"],
  ["verify", "Prüfungen", "verify"], ["prune", "Aufräumen", "clean"], ["gc", "Speicher freigeben", "clean"],
  ["restoretest", "Restore-Tests", "verify"], ["host", "Host-Sicherungen", "save"], ["update", "Updates", "update"],
];
const TL_TONES = [["save", "Sichern"], ["copy", "Kopieren"], ["verify", "Prüfen"], ["clean", "Aufräumen"], ["update", "Updates"], ["maint", "Wartung"]];

PAGES["/zeitplan"] = async (el, token) => {
  let data = null, day = 0; // 0 = today … 6
  // view: "one" = everything on a single timeline (overlaps stack), "rows" = one track per job
  let view = "one";
  // a proposal shown as preview: changes the user keeps ticked replace the current items
  let suggestion = null, picked = new Set();
  try { view = localStorage.getItem("pk95pb-tl-view") || "one"; } catch (e) { /* ignore */ }
  const dayStart = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime() / 1000; };
  const tone = Object.fromEntries(TL_GROUPS.map(([g, , t]) => [g, t]));
  // bars of one item on the chosen day: runs that start that day or reach into it
  const barsOf = (it, from, to) => (it.starts || []).map((s) => ({ s, e: s + Math.max(it.duration, 60) })).filter((b) => b.e > from && b.s < to);
  const draw = () => {
    const from = dayStart(day), to = dayStart(day + 1);
    const after = suggestion ? Object.fromEntries(suggestion.after.items.map((it) => [it.key, it])) : {};
    const items = data.items.map((it) => picked.has(it.key) && after[it.key] ? after[it.key] : it).filter((it) => !it.problem);
    // runs at the same time on the same datastore
    const bars = items.flatMap((it) => barsOf(it, from, to).map((b) => ({ ...b, it })));
    const clashes = [];
    const clashAt = new Set();
    for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
      const a = bars[i], b = bars[j];
      if (a.it.key === b.it.key || a.s >= b.e || b.s >= a.e || !a.it.enabled || !b.it.enabled) continue;
      const store = (a.it.stores || []).find((x) => (b.it.stores || []).includes(x));
      if (!store) continue;
      clashes.push({ a, b, store });
      clashAt.add(a.it.key + "@" + a.s).add(b.it.key + "@" + b.s);
    }
    const storeName = (key) => { const [srv, ...st] = key.split("/"); return `${serverName(srv)} / ${st.join("/")}`; };
    const pos = (t) => Math.max(0, Math.min(100, ((t - from) / 864)));
    const hours = [0, 3, 6, 9, 12, 15, 18, 21];
    const now = Date.now() / 1000;
    // today: what is over is dimmed, the line marks now (and the axis names the time)
    const isToday = now >= from && now < to;
    const nowLine = isToday ? `<span class="tl-past" style="width:${pos(now)}%"></span><span class="tl-now" style="left:${pos(now)}%" title="Jetzt ${hmOf(now)}"></span>` : "";
    // ticks next to the "jetzt" label are hidden (not removed, the phone layout counts them)
    const nearPct = 80 / Math.max(300, (el.clientWidth || 800) - 64) * 100; // about the width of the label
    const near = (x) => isToday && Math.abs(x - pos(now)) < nearPct;
    const axis = () => hours.map((hr) => `<span class="tl-tick${near(hr / 24 * 100) ? " near" : ""}" style="left:${hr / 24 * 100}%">${String(hr).padStart(2, "0")}:00</span>`).join("") +
      `<span class="tl-tick end${near(100) ? " near" : ""}">24:00</span>` +
      (isToday ? `<span class="tl-now-tick" style="left:${pos(now)}%">jetzt ${hmOf(now)}</span>` : "");
    // when a job does not run on the chosen day: its next start
    const nextText = (it) => {
      const s = (it.starts || []).find((x) => x >= to);
      if (!s) return "in den nächsten Tagen nicht geplant";
      const d = new Date(s * 1000);
      return `an diesem Tag nicht – nächster Lauf ${DAY_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}. ${hmOf(s)}`;
    };
    // working hours of the chosen day as bands behind the bars; a night shift that started the
    // day before reaches into it
    const work = data.work || {};
    const hm = (x) => { const [h, m] = String(x || "0:0").split(":").map(Number); return h * 60 + m; };
    const shifts = !work.enabled ? [] : [dayStart(day - 1), from].filter((d) => (work.weekdays || []).includes((new Date(d * 1000).getDay() + 6) % 7 + 1))
      .map((d) => ({ s: d + hm(work.from) * 60, e: d + (hm(work.to) + (hm(work.to) < hm(work.from) ? 1440 : 0)) * 60 })).filter((w) => w.e > from && w.s < to);
    const grid = hours.map((h) => `<span class="tl-hour" style="left:${h / 24 * 100}%"></span>`).join("") +
      shifts.map((w) => `<span class="tl-work" style="left:${pos(w.s)}%;width:${pos(w.e) - pos(w.s)}%" title="Arbeitszeit ${esc(work.from)}–${esc(work.to)}"></span>`).join("");
    const atWork = bars.filter((b) => b.it.enabled && shifts.some((w) => b.s < w.e && b.e > w.s));
    const row = (it) => {
      const own = barsOf(it, from, to);
      const dur = it.estimated ? `geschätzt ${fmtSecs(it.duration)}` : `zuletzt ${fmtSecs(it.duration)}${it.typical && it.runs.length >= 3 && Math.abs(it.typical - it.duration) > 60 ? ` · üblich ${fmtSecs(it.typical)}` : ""}`;
      return `<div class="tl-row${it.enabled ? "" : " off"}" data-key="${esc(it.key)}">
        <button class="tl-label" type="button" data-open="${esc(it.key)}"><span class="tl-dot ${tone[it.group]}"></span><span class="grow" style="min-width:0"><b>${esc(it.title)}</b>
          <small>${esc(it.text || it.schedule)}${it.enabled ? "" : " · ausgeschaltet"} · ${esc(dur)}</small></span></button>
        <div class="tl-track">${grid}${nowLine}${own.map((b) => {
          const clash = clashAt.has(it.key + "@" + b.s);
          const tip = `${it.title}: ${b.s < from ? "seit Vortag " : ""}${hmOf(b.s)}–${hmOf(b.e)} (${it.estimated ? "geschätzt" : "dauerte zuletzt"} ${fmtSecs(it.duration)})${clash ? " – gleichzeitig mit einem anderen Job auf demselben Datastore" : ""}`;
          const w = pos(b.e) - pos(b.s);
          return `<button type="button" class="tl-bar ${tone[it.group]}${it.estimated ? " est" : ""}${clash ? " clash" : ""}${b.e <= now ? " past" : ""}" data-open="${esc(it.key)}" style="left:${pos(b.s)}%;width:${w}%" title="${esc(tip)}" aria-label="${esc(tip)}">${w > 7 ? `<span>${hmOf(Math.max(b.s, from))}</span>` : ""}</button>`;
        }).join("")}${own.length || !it.enabled ? "" : `<span class="tl-none"><span>${esc(nextText(it))}</span></span>`}</div></div>`;
    };
    const groups = TL_GROUPS.map(([g, label]) => {
      const list = items.filter((it) => it.group === g);
      return list.length ? `<div class="tl-group">${esc(label)}</div>${list.map(row).join("")}` : "";
    }).join("");
    // One timeline: every run a bar with its name beside it; runs that overlap (or whose names
    // would) go to the next lane, so what runs at the same time stands on top of each other.
    const together = () => {
      const width = Math.max(300, (el.clientWidth || 800) - 64);
      const lane = 26;
      const placed = bars.filter((b) => b.it.enabled).map((b) => {
        const label = `${hmOf(Math.max(b.s, from))} ${b.it.title}`;
        const lw = (label.length * 6.4 + 18) / width * 100;
        const x0 = pos(b.s), x1 = Math.max(pos(b.e), x0 + 0.4);
        // name inside a long bar; else right of it; left of it when it fits only there; else
        // right and shortened
        if (x1 - x0 >= lw) return { ...b, label, x0, x1, inside: true, from: x0, to: x1 };
        const right = x1 + lw <= 100 || x0 - lw < 0;
        return { ...b, label, x0, x1, right, from: right ? x0 : x0 - lw, to: right ? Math.min(100, x1 + lw) : x1 };
      }).sort((a, b) => a.from - b.from);
      const ends = [];
      for (const p of placed) {
        let i = ends.findIndex((e) => e <= p.from - 0.3);
        if (i < 0) { i = ends.length; ends.push(0); }
        ends[i] = p.to;
        p.lane = i;
      }
      const h = Math.max(1, ends.length) * lane + 8;
      return `<div class="tl-one"><div class="tl-track tl-one-axis">${axis()}</div>
        <div class="tl-track tl-one-track" style="height:${h}px">${grid}${nowLine}${placed.map((p) => {
          const clash = clashAt.has(p.it.key + "@" + p.s);
          const tip = `${p.it.title}: ${p.s < from ? "seit Vortag " : ""}${hmOf(p.s)}–${hmOf(p.e)} (${p.it.estimated ? "geschätzt" : "dauerte zuletzt"} ${fmtSecs(p.it.duration)})${clash ? " – gleichzeitig mit einem anderen Job auf demselben Datastore" : ""}`;
          const top = p.lane * lane + 4;
          return `<button type="button" class="tl-bar ${tone[p.it.group]}${p.it.estimated ? " est" : ""}${clash ? " clash" : ""}${p.e <= now ? " past" : ""}" data-open="${esc(p.it.key)}" style="left:${p.x0}%;width:${p.x1 - p.x0}%;top:${top}px;bottom:auto;height:${lane - 8}px" title="${esc(tip)}" aria-label="${esc(tip)}">${p.inside ? `<span class="tl-in">${esc(p.label)}</span>` : ""}</button>
            ${p.inside ? "" : `<button type="button" class="tl-tag${clash ? " clash" : ""}${p.e <= now ? " past" : ""}" data-open="${esc(p.it.key)}" tabindex="-1" style="${p.right ? `left:calc(${p.x1}% + 7px);max-width:calc(${100 - p.x1}% - 7px)` : `right:calc(${100 - p.x0}% + 7px)`};top:${top}px">${esc(p.label)}</button>`}`;
        }).join("")}</div></div>`;
    };
    const tabs = Array.from({ length: 7 }, (_, n) => {
      const d = new Date(dayStart(n) * 1000);
      // phones show the weekday only, so all seven days fit
      const name = n === 0 ? "Heute" : n === 1 ? "Morgen" : `${DAY_SHORT[(d.getDay() + 6) % 7]}<span class="tl-date"> ${d.getDate()}.${d.getMonth() + 1}.</span>`;
      return `<button type="button" data-day="${n}" aria-pressed="${n === day}" aria-label="${n > 1 ? `${DAY_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}.` : name}">${name}</button>`;
    }).join("");
    const unplanned = data.items.filter((it) => it.problem);
    const proposal = suggestion ? `<div class="panel tl-proposal"><div class="panel-head"><div><div class="panel-title">Vorschlag – noch nicht gespeichert</div>
        <div class="muted small">Sicherungen, Kopien und Wechselplatten bleiben, wo sie sind. Aufräumen, Speicher freigeben und Prüfen rücken je Datastore dahinter – darunter siehst du den Plan, wie er dann aussieht.</div></div></div>
      <div class="rows">${suggestion.changes.map((c) => `<label class="row check tl-change"><input type="checkbox" data-pick="${esc(c.key)}" ${picked.has(c.key) ? "checked" : ""}>
        <span class="grow"><b>${esc(c.title)}</b>: ${esc(c.from)} → <b>${esc(c.to_text)}</b><small>${esc(c.reason)}</small></span></label>`).join("")}</div>
      ${suggestion.notes.length ? `<div class="mt">${callout("yellow", "Nicht alles passt", esc(suggestion.notes.join(" · ")))}</div>` : ""}
      <div class="flex mt" style="gap:8px;flex-wrap:wrap">${can("admin") ? `<button class="btn" type="button" data-apply ${picked.size ? "" : "disabled"}>${picked.size === 1 ? "1 Änderung übernehmen" : `${picked.size} Änderungen übernehmen`}</button>` : `<span class="small muted">Übernehmen kann ein Administrator.</span>`}
        <button class="btn gray" type="button" data-discard>Verwerfen</button></div></div>` : "";
    el.innerHTML = pageHead("Zeitplan", "Was wann läuft und wie lange es zuletzt gedauert hat. Ein Klick auf einen Eintrag zeigt die letzten Läufe" + (can("admin") ? " und ändert die Uhrzeit." : "."),
      (can("admin") ? `<button class="btn gray" type="button" data-work>${icon("clock")} Arbeitszeit</button>` : "") +
      `<button class="btn gray" type="button" data-suggest>${icon("sparkles")} Plan vorschlagen</button><button class="btn gray" type="button" data-reload>${icon("refresh")} Aktualisieren</button>`) +
      proposal +
      (data.errors.length ? `<div class="panel">${callout("yellow", "Nicht alles erreichbar", esc(data.errors.join(" · ")))}</div>` : "") +
      `<div class="panel flush"><div class="panel-head"><div class="flex" style="gap:8px;flex-wrap:wrap;min-width:0"><div class="seg tl-days" role="group" aria-label="Tag">${tabs}</div>
        <div class="seg" role="group" aria-label="Ansicht"><button type="button" data-view="one" aria-pressed="${view === "one"}">Eine Zeitleiste</button><button type="button" data-view="rows" aria-pressed="${view === "rows"}">Je Job</button></div></div>
        <div class="tl-legend">${TL_TONES.filter(([t]) => items.some((it) => tone[it.group] === t && (it.starts || []).length)).map(([t, l]) => `<span><span class="tl-dot ${t}"></span>${l}</span>`).join("")}${items.some((it) => it.estimated) ? `<span><span class="tl-dot est"></span>geschätzt</span>` : ""}${work.enabled ? `<span><span class="tl-dot work"></span>Arbeitszeit</span>` : ""}</div></div>
        ${clashes.length ? `<div style="padding:0 16px 12px">${callout("yellow", `${clashes.length} ${clashes.length === 1 ? "Überschneidung" : "Überschneidungen"} auf demselben Datastore`,
          `Das klappt, macht aber beides langsamer. Besser nacheinander legen.<ul class="tl-clashes">${clashes.slice(0, 8).map(({ a, b, store }) =>
            `<li><b>${esc(a.it.title)}</b> ${hmOf(a.s)}–${hmOf(a.e)} und <b>${esc(b.it.title)}</b> ${hmOf(b.s)}–${hmOf(b.e)} auf ${esc(storeName(store))}</li>`).join("")}</ul>`,
          suggestion ? "" : `<button class="btn sm" type="button" data-suggest>${icon("sparkles")} Plan vorschlagen</button>`)}</div>` : ""}
        ${atWork.length ? `<div style="padding:0 16px 12px">${callout("", `${atWork.length === 1 ? "1 Job läuft" : `${atWork.length} Jobs laufen`} in der Arbeitszeit (${esc(work.from)}–${esc(work.to)})`,
          `${atWork.slice(0, 8).map((b) => `<b>${esc(b.it.title)}</b> ${hmOf(b.s)}–${hmOf(b.e)}`).join(" · ")}. Sicherungen dürfen das, sie stören kaum; Aufräumen, Freigeben und Prüfen legt „Plan vorschlagen“ davor oder dahinter.`)}</div>` : ""}
        ${view === "one" ? (bars.length ? together() : `<div class="row muted" style="padding:0 16px 16px">An diesem Tag ist nichts geplant.</div>`) : `<div class="tl-scroll"><div class="tl">
          <div class="tl-row tl-axis"><span class="tl-label"></span><div class="tl-track">${axis()}</div></div>
          ${groups || `<div class="row muted">Nichts geplant.</div>`}
        </div></div>`}</div>` +
      (unplanned.length ? `<div class="panel"><div class="panel-head"><div class="panel-title">Nicht im Plan</div></div>${unplanned.map((it) => `<div class="small">${esc(it.title)}: ${esc(it.problem)}</div>`).join("")}</div>` : "");
    qsa("[data-day]", el).forEach((b) => b.onclick = () => { day = +b.dataset.day; draw(); });
    qsa("[data-view]", el).forEach((b) => b.onclick = () => {
      view = b.dataset.view;
      try { localStorage.setItem("pk95pb-tl-view", view); } catch (e) { /* ignore */ }
      draw();
    });
    qs("[data-reload]", el).onclick = async () => { await load(); draw(); };
    const wbtn = qs("[data-work]", el);
    if (wbtn) wbtn.onclick = () => workHoursDialog(work, async () => { await load(); if (token === pageToken) draw(); });
    // in the head and in the overlap note; the proposal appears at the top of the page
    qsa("[data-suggest]", el).forEach((sb) => sb.onclick = async (e) => {
      e.currentTarget.disabled = true;
      try {
        const r = await GET("/api/zeitplan/vorschlag");
        if (!r.changes.length) {
          suggestion = null;
          toast(r.notes.length ? r.notes.join(" · ") : "Der Plan passt: keine Überschneidungen auf einem Datastore, Aufräumen vor dem Freigeben.");
        } else {
          suggestion = r;
          picked = new Set(r.changes.map((c) => c.key));
        }
      } catch (err) { toastErr(err); }
      draw();
      qs(".tl-proposal", el)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
    qsa("[data-pick]", el).forEach((c) => c.onchange = () => { c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick); draw(); });
    const discard = qs("[data-discard]", el);
    if (discard) discard.onclick = () => { suggestion = null; picked = new Set(); draw(); };
    const apply = qs("[data-apply]", el);
    if (apply) apply.onclick = async () => {
      apply.disabled = true;
      const chosen = suggestion.changes.filter((c) => picked.has(c.key));
      const failed = [];
      for (const c of chosen) {
        try { await PUT("/api/zeitplan", { key: c.key, schedule: c.to }); }
        catch (err) { failed.push(`${c.title}: ${err.message}`); }
      }
      if (failed.length) toast(failed.join(" · "), "error");
      else toast(chosen.length === 1 ? `${chosen[0].title} läuft jetzt ${chosen[0].to_text}.` : `${chosen.length} Zeiten geändert.`);
      suggestion = null; picked = new Set();
      await load();
      if (token === pageToken) draw();
    };
    qsa("[data-open]", el).forEach((b) => b.onclick = () => timelineDialog(data.items.find((x) => x.key === b.dataset.open), async () => { await load(); if (token === pageToken) draw(); }));
  };
  const load = async () => { data = await GET("/api/zeitplan"); };
  el.innerHTML = pageHead("Zeitplan") + `<div class="panel flex"><span class="spinner"></span> Lade …</div>`;
  await loadConn();
  try { await load(); } catch (e) { if (token === pageToken) el.innerHTML = pageHead("Zeitplan") + `<div class="panel"><div class="form-error">${esc(e.message)}</div></div>`; return; }
  if (token === pageToken) draw();
};

// workHoursDialog sets the working hours the time plan keeps housekeeping out of.
function workHoursDialog(work, saved) {
  const days = work.weekdays || [1, 2, 3, 4, 5];
  const dlg = openDialog(`${dlgHead({ ic: "clock", title: "Arbeitszeit", text: "Wann bei euch gearbeitet wird. Der Zeitplan zeigt sie grau, und „Plan vorschlagen“ legt Aufräumen, Speicher freigeben und Prüfen außerhalb davon." })}
    <form class="dlg-body" data-form novalidate>
      <label class="check"><input type="checkbox" data-on ${work.enabled ? "checked" : ""}><span>Arbeitszeit bei der Planung berücksichtigen</span></label>
      <div class="flex" style="gap:12px;flex-wrap:wrap;align-items:center"><span class="small">von</span><input type="time" data-from value="${esc(work.from || "07:00")}" style="width:130px" aria-label="Beginn">
        <span class="small">bis</span><input type="time" data-to value="${esc(work.to || "18:00")}" style="width:130px" aria-label="Ende"></div>
      <div class="tl-wd" role="group" aria-label="Arbeitstage">${DAY_SHORT.map((d, i) => `<label class="check"><input type="checkbox" data-wd="${i + 1}" ${days.includes(i + 1) ? "checked" : ""}><span>${d}</span></label>`).join("")}</div>
      <div class="small muted" data-hint aria-live="polite"></div>
      <div class="small" data-err aria-live="polite"></div>
    </form>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Abbrechen</button><button class="btn" type="button" data-save>Speichern</button></div>`, "wide");
  qs("[data-form]", dlg).addEventListener("submit", (e) => e.preventDefault());
  // Over midnight is allowed (night shift), but easily the backup window entered by mistake:
  // say what it means and offer the other way round.
  const hint = () => {
    const from = qs("[data-from]", dlg), to = qs("[data-to]", dlg), a = from.value, b = to.value;
    const first = qsa("[data-wd]", dlg).findIndex((c) => c.checked);
    qs("[data-err]", dlg).textContent = "";
    qs("[data-hint]", dlg).innerHTML = !a || !b || b >= a ? "" : `Geht über Mitternacht${first < 0 ? "" : `, zum Beispiel ${DAY_SHORT[first]} ${esc(a)} bis ${DAY_SHORT[(first + 1) % 7]} ${esc(b)}`}. Aufräumen, Speicher freigeben und Prüfen kommen dann tagsüber dran, zwischen ${esc(b)} und ${esc(a)} Uhr. <button class="link-btn" type="button" data-swap>Andersherum gemeint? Zeiten tauschen</button>`;
    const swap = qs("[data-swap]", dlg);
    if (swap) swap.onclick = () => { from.value = b; to.value = a; hint(); from.focus(); };
  };
  qsa("input", dlg).forEach((i) => i.addEventListener("input", hint));
  hint();
  qs("[data-save]", dlg).onclick = async () => {
    const btn = qs("[data-save]", dlg);
    btn.disabled = true;
    try {
      await PUT("/api/zeitplan/arbeitszeit", { enabled: qs("[data-on]", dlg).checked, from: qs("[data-from]", dlg).value, to: qs("[data-to]", dlg).value,
        weekdays: qsa("[data-wd]", dlg).filter((c) => c.checked).map((c) => +c.dataset.wd) });
      toast("Arbeitszeit gespeichert.");
      dlg.close();
      saved();
    } catch (e) { btn.disabled = false; qs("[data-err]", dlg).innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
  };
}

// timelineDialog shows the last runs of a planned job; administrators change its time (weekdays
// and time, or a Proxmox calendar event), with the next runs as a preview.
function timelineDialog(it, saved) {
  if (!it) return;
  const runs = (it.runs || []).slice().reverse();
  const edit = it.editable && can("admin");
  const simple = it.simple || null;
  const dlg = openDialog(`${dlgHead({ ic: "clock", title: esc(it.title), text: `${esc(it.sub)} · ${esc(it.text || it.schedule)}` })}
    <form class="dlg-body" data-form novalidate>
      <div class="small">${it.estimated ? `Noch kein Lauf bekannt – im Plan mit geschätzten ${fmtSecs(it.duration)} eingezeichnet.`
        : `Der letzte Lauf dauerte <b>${fmtSecs(it.duration)}</b>${it.typical && runs.length >= 3 ? `, üblich sind ${fmtSecs(it.typical)} (Mittel der letzten ${runs.length} Läufe)` : ""}.`}</div>
      ${runs.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Start</th><th>Ende</th><th class="num">Dauer</th><th>Ergebnis</th></tr></thead><tbody>
        ${runs.map((r) => `<tr><td data-l="Start">${fmtTime(r.start)}</td><td data-l="Ende">${fmtTime(r.end)}</td><td data-l="Dauer" class="num">${fmtDur(r.start, r.end)}</td>
          <td data-l="Ergebnis">${pill(r.status === "ok" ? "OK" : r.status === "warning" ? "Hinweise" : "Fehler", r.status === "ok" ? "green" : r.status === "warning" ? "amber" : "rose")}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${edit ? `<fieldset class="tl-edit"><legend>Uhrzeit ändern</legend>
        <div data-simple ${simple ? "" : "hidden"}><div class="flex" style="gap:12px;flex-wrap:wrap;align-items:center">
          <input type="time" data-time value="${esc(simple ? simple.time : "02:00")}" style="width:130px" aria-label="Uhrzeit">
          <div class="tl-wd" role="group" aria-label="Wochentage">${DAY_SHORT.map((d, i) => `<label class="check"><input type="checkbox" data-wd="${i + 1}" ${!simple || simple.weekdays.includes(i + 1) ? "checked" : ""}><span>${d}</span></label>`).join("")}</div></div></div>
        <div data-cal ${simple ? "hidden" : ""}><input type="text" class="mono" data-spec value="${esc(it.schedule)}" aria-label="Zeitplan im Proxmox-Format" spellcheck="false">
          <div class="hint small muted" style="margin-top:6px">Proxmox-Format, z. B. <code>mon..fri 21:00</code>, <code>sat 04:00</code> oder <code>*-*-01 03:00</code>.</div></div>
        <button class="link-btn small" type="button" data-mode>${simple ? "Eigener Zeitplan im Proxmox-Format" : "Einfach: Uhrzeit und Wochentage"}</button>
        <div class="small" data-preview aria-live="polite"></div></fieldset>`
      : it.editable ? "" : `<div class="small muted">Diese Zeit wird auf ihrer eigenen Seite eingestellt.</div>`}
    </form>
    <div class="dlg-foot"><a class="btn gray" href="${esc(it.link)}" data-go data-close>Zur Seite</a><span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button>${edit ? `<button class="btn" type="button" data-save>Speichern</button>` : ""}</div>`, "wide");
  if (!edit) return;
  let mode = simple ? "simple" : "cal";
  const body = () => mode === "simple"
    ? { key: it.key, time: qs("[data-time]", dlg).value, weekdays: qsa("[data-wd]", dlg).filter((c) => c.checked).map((c) => +c.dataset.wd) }
    : { key: it.key, schedule: qs("[data-spec]", dlg).value };
  let seq = 0;
  const preview = async () => {
    const b = body(), my = ++seq, box = qs("[data-preview]", dlg);
    const q = b.schedule !== undefined ? `schedule=${enc(b.schedule)}` : `time=${enc(b.time)}&weekdays=${b.weekdays.join(",")}`;
    try {
      const r = await GET(`/api/zeitplan/preview?${q}`);
      if (my === seq) box.innerHTML = `<b>${esc(r.text)}</b> – nächste Läufe: ${r.next.map((t) => { const d = new Date(t * 1000); return `${DAY_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}. ${hmOf(t)}`; }).join(", ") || "keine"}`;
    } catch (e) { if (my === seq) box.innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
  };
  qs("[data-mode]", dlg).onclick = () => {
    mode = mode === "simple" ? "cal" : "simple";
    qs("[data-simple]", dlg).hidden = mode !== "simple";
    qs("[data-cal]", dlg).hidden = mode !== "cal";
    qs("[data-mode]", dlg).textContent = mode === "simple" ? "Eigener Zeitplan im Proxmox-Format" : "Einfach: Uhrzeit und Wochentage";
    preview();
  };
  qs("[data-form]", dlg).addEventListener("input", preview);
  qs("[data-form]", dlg).addEventListener("submit", (e) => e.preventDefault());
  preview();
  qs("[data-save]", dlg).onclick = async () => {
    const btn = qs("[data-save]", dlg);
    btn.disabled = true;
    try {
      const r = await PUT("/api/zeitplan", body());
      toast(`${it.title} läuft jetzt ${r.text}.`);
      dlg.close();
      saved();
    } catch (e) { btn.disabled = false; qs("[data-preview]", dlg).innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
  };
}

PAGES["/jobs"] = async (el, token) => {
  await loadConn();
  if (!state.clusters.length) {
    el.innerHTML = pageHead("Sicherungsjobs") + empty("Kein Proxmox VE verbunden", "Sicherungsjobs laufen in Proxmox VE. Zuerst eine Verbindung eintragen.", `<a class="btn" href="/proxmox-ve" data-go>Proxmox VE</a>`, "calendar");
    return;
  }
  const draw = async () => {
    const all = await Promise.all(state.clusters.map(async (c) => {
      try {
        const [r, mail] = await Promise.all([GET(`/api/pve/${c.id}/jobs`), GET(`/api/pve/${c.id}/mail`).catch(() => null)]);
        return { c, r, mail };
      } catch (e) { return { c, err: e.message }; }
    }));
    if (token !== pageToken) return;
    el.innerHTML = pageHead("Sicherungsjobs", "Zeitgesteuerte Sicherungen in Proxmox VE (Rechenzentrum → Backup). Ziel ist ein Backup-Speicher, z. B. ein Datastore dieser Appliance.") +
      all.map(({ c, r, err, mail }) => `<div class="panel flush"><div class="panel-head"><div class="panel-title">${esc(c.name)}</div><div class="actions"><button class="btn" type="button" data-add="${c.id}">${icon("plus")} Job anlegen</button></div></div>
        ${mail && r && r.jobs.length ? mailStrip(c, mail) : ""}
        ${err ? `<div class="flush-pad">${err.includes("fehlen Rechte") ? permCallout(c, (err.match(/\(([^)]*)\)/) || ["", ""])[1].split(", ").filter(Boolean)) : callout("red", "Nicht erreichbar", esc(err))}</div>` : r.jobs.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Job</th><th>Zeitplan</th><th>Was</th><th>Ziel</th><th>Aufbewahrung</th><th></th></tr></thead><tbody>
        ${r.jobs.map((j) => { const names = Object.fromEntries(r.guests.map((g) => [String(g.vmid), g.name])); const ids = (j.vmid || j.exclude || "").split(",").filter(Boolean);
          return `<tr class="${j.enabled === 0 ? "off" : ""}"><td data-l="Job"><div class="t-main">${esc(j.comment || j.id)} ${j.enabled === 0 ? pill("aus") : ""}</div><div class="t-sub mono">${esc(j.id)}</div></td>
          <td data-l="Zeitplan"><span class="mono">${esc(j.schedule)}</span>${j["next-run"] ? `<div class="t-sub">nächster: ${fmtTime(j["next-run"])}</div>` : ""}</td>
          <td data-l="Was" class="small">${j.all ? (j.exclude ? "alle außer " + ids.map((i) => `${i} ${esc(names[i] || "")}`).join(", ") : "alle VMs & Container") : ids.map((i) => `${i} ${esc(names[i] || "")}`).join(", ")}${j.node ? `<div class="t-sub">nur Knoten ${esc(j.node)}</div>` : ""}${(j.test_guests || []).length ? `<div class="t-sub" title="Stehen gelassene Kopien aus Restore-Tests – die Appliance nimmt sie aus und trägt sie wieder aus, wenn sie gelöscht werden.">ohne Test-Gäste ${j.test_guests.map(esc).join(", ")}</div>` : ""}</td>
          <td data-l="Ziel"><b>${esc(j.storage)}</b><div class="t-sub">${esc({ snapshot: "Snapshot", suspend: "Anhalten", stop: "Stopp" }[j.mode] || j.mode || "Snapshot")}</div></td>
          <td data-l="Aufbewahrung" class="small">${esc((j["prune-backups"] || "").replace(/keep-/g, "").replace(/,/g, ", ")) || '<span class="muted">vom Speicher</span>'}</td>
          <td class="act"><div class="row-actions"><button class="btn gray sm" type="button" data-run="${c.id}|${esc(j.id)}">${icon("play")} Jetzt</button>
            <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${c.id}|${esc(j.id)}">${icon("pencil")}</button>
            <button class="ib red" type="button" title="Löschen" aria-label="Löschen" data-del="${c.id}|${esc(j.id)}">${icon("trash")}</button></div></td></tr>`; }).join("")}</tbody></table></div>` :
          `<div class="flush-pad">${empty("Noch kein Sicherungsjob", "Zum Beispiel jede Nacht um 21:00 alle VMs auf den Backup-Server.", "", "calendar")}</div>`}</div>`).join("");
    bindPveMail(el, draw);
    bindCopy(el);
    const find = (v) => { const [cid, jid] = v.split("|"); const x = all.find((a) => a.c.id === cid); return { x, job: x.r?.jobs.find((j) => j.id === jid), jid }; };
    qsa("[data-add]", el).forEach((b) => b.onclick = () => jobForm(all.find((a) => a.c.id === b.dataset.add), null, draw));
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => { const f = find(b.dataset.edit); jobForm(f.x, f.job, draw); });
    qsa("[data-run]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const f = find(b.dataset.run);
      const r = await POST(`/api/pve/${f.x.c.id}/jobs/${enc(f.jid)}/run`);
      if (r.errors?.length) toast("Teilweise gestartet: " + r.errors.join("; "), "error");
      showTask("pve:" + f.x.c.id, r.upids[0], "Sicherungsjob " + f.jid);
    }));
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const f = find(b.dataset.del);
      if (await confirmDialog({ title: `Sicherungsjob ${f.job.comment || f.jid} löschen?`, text: "Vorhandene Sicherungen bleiben erhalten.", button: "Löschen" }))
        run(b, async () => { await DEL(`/api/pve/${f.x.c.id}/jobs/${enc(f.jid)}`); await draw(); }, "Gelöscht.");
    });
  };
  el.innerHTML = pageHead("Sicherungsjobs", "Lade …");
  await draw();
};

// guestPick: choose VMs and containers from a list with search and filter. guestPickHTML() goes into a
// dialog as the html field "vmids"; guestPick() runs it: set(rows, missing) shows { vmid, name, type, sub },
// note(text) shows a text instead, value() is "100,101". Chosen guests the rows do not contain stay
// chosen and are listed at the end with the text missing. onPick runs after each change by hand.
const guestPickHTML = (search = "Name, ID oder Knoten") => `<span class="fl">VMs & Container <span class="muted small" data-gcount></span></span>
    <div class="guest-tools"><input type="search" data-gsearch placeholder="Suchen: ${search}" aria-label="VMs und Container suchen" autocomplete="off">
      <div class="seg" role="group" aria-label="Art">${[["", "Alle"], ["qemu", "VMs"], ["lxc", "Container"], ["sel", "Ausgewählt"]].map(([k, l]) => `<button type="button" data-gtype="${k}" aria-pressed="${k === ""}">${l}</button>`).join("")}</div>
      <button class="btn gray sm" type="button" data-gall title="Alle angezeigten auswählen">Alle an</button><button class="btn gray sm" type="button" data-gnone title="Alle angezeigten abwählen">Alle aus</button></div>
    <div class="hint" data-ghint hidden></div>
    <div class="section guest-list" style="max-height:240px;overflow:auto;gap:6px" data-glist></div><span class="err" hidden></span>`;

function guestPick(d, ids, onPick = () => {}) {
  const chosen = new Set((ids || "").split(",").map((x) => x.trim()).filter(Boolean));
  const search = qs("[data-gsearch]", d), list = qs("[data-glist]", d), hint = qs("[data-ghint]", d);
  let gtype = "", rows = [];
  // Search and filter; checked guests stay checked when hidden.
  const filter = () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    rows.forEach((row) => {
      const ok = words.every((w) => row.dataset.g.includes(w)) && (!gtype || (gtype === "sel" ? qs("input", row).checked : row.dataset.gt === gtype));
      row.hidden = !ok;
      if (ok) shown++;
    });
    const empty = qs("[data-gempty]", list);
    if (empty) empty.hidden = shown > 0;
    qs("[data-gcount]", d).textContent = rows.length ? `· ${chosen.size} von ${rows.length} gewählt` : chosen.size ? `· ${chosen.size} gewählt` : "";
  };
  const mark = (row, on) => { qs("input", row).checked = on; on ? chosen.add(row.dataset.vm) : chosen.delete(row.dataset.vm); };
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
  qsa("[data-gtype]", d).forEach((b) => b.onclick = () => { gtype = b.dataset.gtype; qsa("[data-gtype]", d).forEach((x) => x.setAttribute("aria-pressed", x === b)); filter(); });
  const setShown = (on) => { rows.filter((row) => !row.hidden).forEach((row) => mark(row, on)); filter(); onPick(); };
  qs("[data-gall]", d).onclick = () => setShown(true);
  qs("[data-gnone]", d).onclick = () => setShown(false);
  return {
    value: () => [...chosen].sort((a, b) => a - b).join(","),
    has: (id) => chosen.has(String(id)),
    note: (text) => { rows = []; list.innerHTML = `<div class="muted small">${esc(text)}</div>`; hint.hidden = true; filter(); },
    set: (guests, missing, hintText = "") => {
      const seen = new Set(guests.map((g) => String(g.vmid)));
      const all = guests.concat([...chosen].filter((id) => !seen.has(id)).map((id) => ({ vmid: id, name: "", sub: missing })));
      list.innerHTML = all.map((g) => `<label class="check" data-vm="${esc(g.vmid)}" data-g="${esc((g.vmid + " " + g.name + " " + g.sub + " " + (g.type === "lxc" ? "ct container" : g.type ? "vm" : "")).toLowerCase())}" data-gt="${g.type === "lxc" ? "lxc" : g.type ? "qemu" : ""}"><input type="checkbox" class="plain" ${chosen.has(String(g.vmid)) ? "checked" : ""}><span>${esc(g.vmid)} ${esc(g.name)} <span class="muted small">${[g.type ? guestKind(g.type) : "", g.sub].filter(Boolean).map(esc).join(" · ")}</span></span></label>`).join("") + `<div class="muted small" data-gempty hidden>Nichts gefunden.</div>`;
      rows = qsa("[data-vm]", list);
      rows.forEach((row) => qs("input", row).addEventListener("change", (e) => { mark(row, e.target.checked); filter(); onPick(); }));
      hint.textContent = hintText; hint.hidden = !hintText;
      filter();
    },
  };
}

function jobForm(x, j, done) {
  const edit = !!j;
  const { c, r } = x;
  const targets = r.storages.filter((s) => (s.content || "").includes("backup"));
  const sel = j ? (j.all ? (j.exclude ? "exclude" : "all") : "include") : "all";
  const guests = r.guests.filter((g) => !g.template).sort((a, b) => a.vmid - b.vmid);
  let pick;
  formDialog({
    title: edit ? "Sicherungsjob bearbeiten" : `Sicherungsjob in ${c.name}`, ic: "calendar",
    fields: [
      { name: "comment", label: "Beschreibung", value: j?.comment || "", wide: true, placeholder: "Jede Nacht alles" },
      { name: "schedule", label: "Zeitplan", value: j?.schedule || "21:00", required: true, mono: true, hint: "z. B. 21:00 · mon..fri 22:30 · sat 02:00 · */4:00" },
      { name: "storage", label: "Ziel", type: "select", value: j?.storage, options: targets.map((s) => [s.storage, `${s.storage} (${s.type === "pbs" ? "Backup-Server" : s.type})`]) },
      { name: "mode", label: "Modus", type: "select", value: j?.mode || "snapshot", options: [["snapshot", "Snapshot (läuft weiter)"], ["suspend", "Anhalten"], ["stop", "Herunterfahren"]] },
      { name: "node", label: "Nur auf Knoten", type: "select", value: j?.node || "", options: [["", "alle Knoten"], ...(r.nodes || []).map((n) => [n.node, n.node])] },
      { name: "selection", type: "radio", label: "Was sichern?", value: sel, options: [["all", "Alles", "Auch künftige VMs"], ["exclude", "Alles außer …", "Auswahl ausnehmen"], ["include", "Nur …", "Nur die Auswahl"]] },
      { type: "html", wide: true, html: guestPickHTML(), name: "vmids" },
      { name: "prune_backups", label: "Aufbewahrung im Job (optional)", value: j?.["prune-backups"] || "", mono: true, wide: true, placeholder: "keep-last=3,keep-daily=7,keep-weekly=4", hint: "Leer = die Aufbewahrung des Datastores (empfohlen, unter Datastores einstellen)." },
      { name: "notes_template", label: "Notiz an der Sicherung", value: j?.["notes-template"] ?? "{{guestname}}", mono: true, hint: "{{guestname}}, {{node}}, {{vmid}}, {{cluster}}" },
      { name: "enabled", label: "Job aktiv", type: "checkbox", value: j ? j.enabled !== 0 : true },
    ],
    onMount: (d) => {
      const form = qs("form", d);
      const show = () => { qs('[data-field="vmids"]', d).hidden = formValues(form).selection === "all"; };
      qsa('[name="selection"]', d).forEach((x2) => x2.onchange = show);
      show();
      pick = guestPick(d, j?.vmid || j?.exclude);
      pick.set(guests.map((g) => ({ vmid: g.vmid, name: g.name, type: g.type, sub: g.node })), "gibt es nicht mehr");
    },
    submit: async (v, d) => {
      v.vmids = pick.value();
      if (edit) await PUT(`/api/pve/${c.id}/jobs/${enc(j.id)}`, v); else await POST(`/api/pve/${c.id}/jobs`, v);
      toast("Gespeichert."); done();
    },
  });
}

// ---------- Proxmox-VE-Hosts ----------
// Proxmox VE does not back up its own nodes: the appliance logs in over SSH and runs
// proxmox-backup-client there with the login of the PVE storage (see core/hostbackup.go).
const sshAddCmd = (key) => `mkdir -p /root/.ssh && grep -qxF '${key}' /root/.ssh/authorized_keys 2>/dev/null || echo '${key}' >> /root/.ssh/authorized_keys`;
const hostTarget = (t) => t ? `${esc(t.storage)} <span class="muted">→ ${t.server_name ? esc(t.server_name) : esc(t.server)} / ${esc(t.datastore)}${t.ns ? " / " + esc(t.ns) : ""}</span>` : '<span class="muted">kein Ziel</span>';

function hostState(n, enabled) {
  if (n.running) return pill("läuft …", "blue", true, true);
  if (!n.online) return pill("offline");
  if (n.state.last_error) return pill("Fehler", "rose", true);
  if (!n.state.last_ok) return enabled ? pill("noch nie", "amber") : pill("aus");
  if (Date.now() / 1000 - n.state.last_ok > 2 * 86400 && enabled) return pill("veraltet", "amber", true);
  return pill("OK", "green", true);
}

PAGES["/hosts"] = async (el, token) => {
  await loadConn();
  const p = new URLSearchParams(location.search);
  if (p.get("node")) return hostDetail(el, token, p.get("cluster"), p.get("node"));
  const head = pageHead("Proxmox-VE-Hosts", "Proxmox VE sichert seine Knoten nicht selbst. Die Appliance sichert jede Nacht /etc samt /etc/pve, /root und alles für den Neuaufbau (Netzwerk, Platten, Pools, Pakete) auf den Backup-Server – von dort wandert es mit auf die Wechselplatten.");
  if (!state.clusters.length) { el.innerHTML = head + empty("Kein Proxmox VE verbunden", "Zuerst eine Verbindung eintragen.", `<a class="btn" href="/proxmox-ve" data-go>Proxmox VE</a>`, "server"); return; }
  el.innerHTML = head + `<div class="panel"><div class="row flex"><span class="spinner"></span> Lade …</div></div>`;
  let data = null;
  const checked = new Map(); // "cluster|node" → result of the SSH check on this page
  const draw = async () => {
    const r = await GET("/api/hostbackup");
    if (token !== pageToken) return;
    data = r;
    el.innerHTML = head + r.clusters.map((v) => hostPanel(v, r.ssh_key, checked)).join("");
    bindCopy(el);
    const cl = (id) => data.clusters.find((v) => v.cluster === id);
    qsa("[data-hsetup]", el).forEach((b) => b.onclick = () => hostForm(cl(b.dataset.hsetup), data.ssh_key, draw));
    qsa("[data-hssh]", el).forEach((b) => b.onclick = () => hostSSHForm(cl(b.dataset.hssh), data.ssh_key, checked, draw));
    qsa("[data-hrun]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const [c, node] = b.dataset.hrun.split("|");
      await POST(`/api/hostbackup/${enc(c)}/run`, { node });
      noteStarted("hosts");
      await draw();
    }, "Gestartet."));
    qsa("[data-hcheck]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const [c, node] = b.dataset.hcheck.split("|");
      const r2 = await hostSSHCheck(c, node, checked);
      toast(`${node}: ${r2.text}`, r2.ok ? undefined : "error");
      await draw();
    }));
    qsa("[data-hopen]", el).forEach((row) => row.onclick = (e) => {
      if (e.target.closest("button, a")) return;
      go(`/hosts?cluster=${enc(row.dataset.hc)}&node=${enc(row.dataset.hopen)}`);
    });
  };
  try { await draw(); } catch (e) { if (token === pageToken) el.innerHTML = head + callout("red", "Nicht geladen", esc(e.message)); return; }
  if (token !== pageToken) return;
  // ?ssh=<name of the Proxmox VE>: a restore test leads here to set up the SSH access
  if (p.has("ssh") && can("admin")) {
    history.replaceState({}, "", "/hosts");
    const v = data.clusters.find((x) => x.cluster_name === p.get("ssh")) || (data.clusters.length === 1 ? data.clusters[0] : null);
    if (v && !v.error) hostSSHForm(v, data.ssh_key, checked, draw);
  }
  // While a backup runs, look again every few seconds.
  every(4000, token, async () => { if (data && (startedLately("hosts") || data.clusters.some((v) => v.nodes.some((n) => n.running)))) await draw(); });
};

// hostSSHCheck logs in to a node and remembers the result for the page.
async function hostSSHCheck(cluster, node, checked) {
  let res;
  try {
    const r = await POST(`/api/hostbackup/${enc(cluster)}/check`, { node });
    res = r.problems.length ? { ok: false, text: r.problems.join("; ") } : { ok: true, text: `SSH funktioniert – ${r.version.split(" ")[0]}` };
  } catch (e) { res = { ok: false, text: e.message }; }
  checked.set(cluster + "|" + node, res);
  return res;
}

// hostSSHPanel: only the SSH access is set up, no host backup.
function hostSSHPanel(v, checked) {
  const admin = can("admin");
  return `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">${esc(v.cluster_name)}</div><div class="muted small">Nur SSH-Zugang, für die Dienstprüfung in Containern bei Restore-Tests · keine Host-Sicherung</div></div>
      ${admin ? `<div class="actions"><button class="btn gray" type="button" data-hsetup="${esc(v.cluster)}">${icon("plus")} Host-Sicherung einrichten</button><button class="btn gray" type="button" data-hssh="${esc(v.cluster)}">${icon("cog")} SSH-Zugang</button></div>` : ""}</div>
    <div class="table-wrap"><table class="resp"><thead><tr><th>Knoten</th><th>SSH-Adresse</th><th>SSH-Zugang</th><th></th></tr></thead><tbody>
    ${v.nodes.map((n) => { const s = checked.get(v.cluster + "|" + n.node); return `<tr><td data-l="Knoten"><div class="t-main">${icon("server", "sm")} ${esc(n.node)}</div></td>
      <td data-l="SSH-Adresse" class="mono small">${esc(n.addr || "keine Adresse")}</td>
      <td data-l="SSH-Zugang">${!n.online ? pill("Knoten aus", "amber") : s ? `${pill(s.ok ? "Funktioniert" : "Fehler", s.ok ? "green" : "rose")}${s.ok ? "" : `<div class="t-sub bad">${esc(s.text)}</div>`}` : '<span class="muted small">noch nicht geprüft</span>'}</td>
      <td class="act">${admin ? `<button class="btn gray sm" type="button" data-hcheck="${esc(v.cluster)}|${esc(n.node)}">${icon("terminal")} SSH prüfen</button>` : ""}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
}

function hostPanel(v, key, checked) {
  if (v.ssh_only && !v.error) return hostSSHPanel(v, checked);
  const c = v.conf, t = v.target;
  const admin = can("admin"), op = can("operator");
  const head = `<div class="panel-head"><div><div class="panel-title">${esc(v.cluster_name)}</div>
      ${v.configured || c.enabled ? `<div class="muted small">${c.enabled ? `Täglich um ${esc(c.time)} · nächste ${fmtTime(v.next, true)}` : "Ausgeschaltet"} · ${hostTarget(t)} · ${c.keep} Stände je Knoten</div>` : ""}</div>
    <div class="actions">${op && c.enabled && v.nodes.length ? `<button class="btn gray" type="button" data-hrun="${esc(v.cluster)}|">${icon("play")} Alle jetzt sichern</button>` : ""}
      ${admin && (v.configured || c.enabled) ? `<button class="btn gray" type="button" data-hsetup="${esc(v.cluster)}">${icon("cog")} Einstellungen</button>` : ""}</div></div>`;
  if (v.error) return `<div class="panel">${head}${callout("red", "Nicht erreichbar", esc(v.error))}</div>`;
  if (!v.configured && !c.enabled) {
    return `<div class="panel">${head}${empty("Host-Sicherung noch nicht eingerichtet", `Die Appliance meldet sich dafür per SSH als root an den Knoten an und schreibt mit dem Zugang des Speichers ${t ? `„${esc(t.storage)}“` : ""} von Proxmox VE – ein vorhandener Schlüssel verschlüsselt auch diese Sicherung. Kein Kennwort verlässt den Knoten.`,
      admin ? `<div class="flex" style="justify-content:center"><button class="btn" type="button" data-hsetup="${esc(v.cluster)}">Host-Sicherung einrichten</button><button class="btn gray" type="button" data-hssh="${esc(v.cluster)}">Nur SSH-Zugang einrichten</button></div>
        <p>Der SSH-Zugang allein reicht, damit Restore-Tests auch die Dienste in Containern prüfen.</p>` : "", "server")}</div>`;
  }
  const notes = [];
  if (t && !t.server_id) notes.push(callout("yellow", "Ziel unbekannt", `Der Speicher „${esc(t.storage)}“ zeigt auf ${esc(t.server)}, den die Appliance nicht kennt. Die Sicherung läuft trotzdem; Stände und Aufräumen gibt es hier erst, wenn der Backup-Server unter „Backup-Server“ eingetragen ist.`));
  if (t && !t.encrypted && c.enabled) notes.push(callout("yellow", "Unverschlüsselt", `/etc/pve/priv enthält Kennwörter und Schlüssel von Proxmox VE. Sie liegen damit lesbar auf dem Backup-Server und den Wechselplatten. Für „${esc(t.storage)}“ unter <a href="/verschluesselung" data-go>Verschlüsselung</a> einen Schlüssel einschalten – die nächste Host-Sicherung nutzt ihn.`));
  const sshFail = v.nodes.filter((n) => /SSH|Hostschlüssel|authenticate/i.test(n.state.last_error || ""));
  if (sshFail.length) notes.push(callout("red", `SSH-Zugang zu ${sshFail.map((n) => n.node).join(", ")} fehlt`, `Auf ${sshFail.length === 1 ? "dem Knoten" : "jedem dieser Knoten"} in der Shell ausführen, danach „SSH prüfen“:${codeBlock(sshAddCmd(key))}`));
  const rows = v.nodes.map((n) => {
    const last = n.snapshots[0];
    return `<tr style="cursor:pointer" data-hopen="${esc(n.node)}" data-hc="${esc(v.cluster)}">
      <td data-l="Knoten"><div class="t-main">${icon("server", "sm")} ${esc(n.node)}</div><div class="t-sub mono">${esc(n.addr || "keine Adresse")}${n.addr && n.addr !== n.detected && n.detected ? ` <span class="muted">(Cluster: ${esc(n.detected)})</span>` : ""}</div></td>
      <td data-l="Letzte Sicherung">${n.state.last_ok ? `<div>${esc(fmtAgo(n.state.last_ok))}</div><div class="t-sub">${fmtTime(n.state.last_ok, true)}${n.state.duration ? " · " + n.state.duration + " s" : ""}</div>` : '<span class="muted">—</span>'}
        ${n.state.last_error ? `<div class="t-sub bad">${esc(n.state.last_error)}</div>` : ""}</td>
      <td data-l="Stände" class="small">${n.snapshots.length ? `${n.snapshots.length} ${n.snapshots.length === 1 ? "Stand" : "Stände"}<div class="t-sub">neuester ${fmtBytes(last.size)}${last.encrypted ? " · verschlüsselt" : ""}</div>` : '<span class="muted">keine</span>'}</td>
      <td data-l="Status">${hostState(n, c.enabled)}</td>
      <td class="act"><div class="row-actions">
        ${admin ? `<button class="btn gray sm" type="button" data-hcheck="${esc(v.cluster)}|${esc(n.node)}" title="Anmeldung per SSH und alles Nötige auf dem Knoten prüfen">${icon("terminal")} SSH prüfen</button>` : ""}
        ${op && n.online && !n.running ? `<button class="btn gray sm" type="button" data-hrun="${esc(v.cluster)}|${esc(n.node)}">${icon("play")} Jetzt</button>` : ""}
        <a class="ib" href="/hosts?cluster=${enc(v.cluster)}&node=${enc(n.node)}" data-go title="Stände und Dateien" aria-label="Stände und Dateien von ${esc(n.node)}">${icon("arrow-right")}</a></div></td></tr>`;
  }).join("");
  return `<div class="panel flush">${head}${notes.length ? `<div style="padding:0 16px 12px;display:grid;gap:10px">${notes.join("")}</div>` : ""}
    <div class="table-wrap"><table class="resp"><thead><tr><th>Knoten</th><th>Letzte Sicherung</th><th>Stände</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// The SSH part of both forms: the command for the nodes and their addresses.
const hostSSHFields = (v, key) => [
  { type: "html", name: "sshsep", wide: true, html: `<div class="section-title" style="margin-top:6px">SSH-Zugang zu den Knoten</div>
    <div class="hint">Auf jedem Knoten einmal in der Shell ausführen (Rechenzentrum → Knoten → Shell). Der Hostschlüssel wird beim ersten Kontakt gemerkt.</div>${codeBlock(sshAddCmd(key))}` },
  ...v.nodes.map((n) => ({ name: "addr_" + n.node, label: `SSH-Adresse von ${n.node}`, value: (v.conf.addrs || {})[n.node] || "", mono: true, wide: true, placeholder: n.detected || "Adresse oder Name", hint: n.detected ? `Leer = ${n.detected} (Adresse im Cluster)` : "" })),
];
const hostAddrValues = (v, vals) => Object.fromEntries(v.nodes.filter((n) => vals["addr_" + n.node]).map((n) => [n.node, vals["addr_" + n.node]]));

// hostSSHForm sets up only the SSH access; an existing host backup keeps its settings.
function hostSSHForm(v, key, checked, done) {
  const c = v.conf;
  formDialog({
    title: `SSH-Zugang zu ${v.cluster_name}`, ic: "terminal", button: "Speichern und prüfen",
    text: "Damit Restore-Tests nachsehen können, ob die Dienste in einem Container laufen. Die Appliance meldet sich dafür als root an den Knoten an. Eine Host-Sicherung wird nicht eingerichtet.",
    fields: [...hostSSHFields(v, key), { name: "port", label: "SSH-Port", type: "number", min: 1, value: c.port || 22 }],
    onMount: (d) => bindCopy(d),
    submit: async (vals) => {
      await PUT(`/api/hostbackup/${enc(v.cluster)}`, { enabled: c.enabled, storage: v.configured && !v.ssh_only ? c.storage : "", time: c.time, keep: c.keep, port: Number(vals.port) || 22, user: "root", addrs: hostAddrValues(v, vals) });
      const nodes = v.nodes.filter((n) => n.online);
      const res = await Promise.all(nodes.map((n) => hostSSHCheck(v.cluster, n.node, checked)));
      await done();
      const bad = nodes.map((n, i) => [n.node, res[i]]).filter(([, r]) => !r.ok);
      if (bad.length) throw new Error(`Gespeichert, aber die Prüfung schlägt fehl. ${bad.map(([n, r]) => `${n}: ${r.text}`).join(" · ")} – den Befehl unten dort ausführen und noch einmal prüfen.`);
      toast(nodes.length ? "SSH-Zugang funktioniert." : "Gespeichert.");
    },
  });
}

function hostForm(v, key, done) {
  const c = v.conf;
  const storages = v.storages.filter((s) => !s.disabled || s.storage === c.storage);
  formDialog({
    title: `Host-Sicherung für ${v.cluster_name}`, ic: "server", grid: "cols-3",
    text: "Jede Nacht meldet sich die Appliance per SSH als root an jedem Knoten an und ruft dort proxmox-backup-client auf – mit dem Zugang, den Proxmox VE für den gewählten Speicher hat.",
    fields: [
      { name: "enabled", label: "Host-Sicherung einschalten", type: "checkbox", value: v.configured && !v.ssh_only ? c.enabled : true, wide: true },
      { name: "storage", label: "Ziel (Speicher in Proxmox VE)", type: "select", value: c.storage, wide: true,
        options: storages.length ? storages.map((s) => [s.storage, `${s.storage} – ${s.server_name || s.server} / ${s.datastore}${s.ns ? " / " + s.ns : ""}${s.encrypted ? " · verschlüsselt" : ""}`]) : [["", "kein Backup-Server-Speicher in Proxmox VE"]],
        hint: "Am besten derselbe Speicher wie für die Gäste: dann gehen die Host-Sicherungen mit auf die Wechselplatten." },
      { name: "time", label: "Täglich um", value: c.time, mono: true, placeholder: "02:30" },
      { name: "keep", label: "Stände je Knoten", type: "number", min: 1, value: c.keep, hint: "Ältere löscht die Appliance." },
      { name: "port", label: "SSH-Port", type: "number", min: 1, value: c.port || 22, hint: "Als root – nur root liest /etc/pve/priv." },
      ...hostSSHFields(v, key),
    ],
    onMount: (d) => bindCopy(d),
    submit: async (vals) => {
      await PUT(`/api/hostbackup/${enc(v.cluster)}`, { enabled: !!vals.enabled, storage: vals.storage, time: vals.time, keep: Number(vals.keep) || 0, port: Number(vals.port) || 22, user: "root", addrs: hostAddrValues(v, vals) });
      toast(vals.enabled && !c.enabled ? "Eingeschaltet – die erste Sicherung läuft gleich." : "Gespeichert.");
      done();
    },
  });
}

async function hostDetail(el, token, clusterID, node) {
  if (token === pageToken) drawTitle(`Host ${node}`);
  el.innerHTML = pageHead(`Host ${esc(node)}`, "Lade …", "", ["/hosts", "Alle Hosts"]);
  const r = await GET("/api/hostbackup");
  if (token !== pageToken) return;
  const v = r.clusters.find((x) => x.cluster === clusterID);
  const n = v && v.nodes.find((x) => x.node === node);
  if (!n) { el.innerHTML = pageHead(`Host ${esc(node)}`, "", "", ["/hosts", "Alle Hosts"]) + empty("Knoten nicht gefunden", "", "", "server"); return; }
  const t = v.target;
  let sel = n.snapshots[0]?.time || null, browse = null;
  const queryAt = (tm) => `cluster=${enc(v.cluster)}&pbs=${enc(t.server_id)}&store=${enc(t.datastore)}&storage=${enc(t.storage)}&type=host&bid=${enc(node)}&time=${tm}`;
  const ver = {
    times: () => n.snapshots.map((s) => s.time), queryAt,
    pick: (tm) => { const x = qs(`[name="snap"][value="${tm}"]`, el); if (x) { x.checked = true; sel = tm; drawRight(); } },
  };
  el.innerHTML = pageHead(`Host ${esc(node)}`, `${esc(v.cluster_name)} · ${hostTarget(t)}`,
    can("operator") && n.online ? `<button class="btn gray" type="button" data-hrun>${icon("play")} Jetzt sichern</button>` : "", ["/hosts", "Alle Hosts"]) +
    (n.state.last_error ? callout("red", "Letzte Sicherung fehlgeschlagen", esc(n.state.last_error)) : "") +
    `<div class="grid grid-restore">
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Stände</div></div>
        ${!t || !t.server_id ? `<div class="flush-pad">${empty("Stände hier nicht sichtbar", "Der Backup-Server des Ziels ist nicht unter „Backup-Server“ eingetragen.", "", "database")}</div>` :
        `<div class="rows" style="max-height:62vh;overflow:auto">${n.snapshots.map((s, i) => `
          <label class="row snap-row"><input type="radio" name="snap" value="${s.time}" ${i === 0 ? "checked" : ""} style="accent-color:var(--c600)">
            <div class="grow"><div class="title"><b>${fmtTime(s.time, true)}</b>${i === 0 ? pill("neueste", "blue") : ""}${s.protected ? pill("geschützt", "blue") : ""}${s.encrypted ? pill("verschlüsselt", "green") : ""}</div>
              <div class="t-sub">${fmtAgo(s.time)} · ${fmtBytes(s.size)}</div></div></label>`).join("") || `<div class="row muted">Noch keine Sicherung.</div>`}</div>`}</div>
      <div data-right></div></div>`;
  const runBtn = qs("[data-hrun]", el);
  if (runBtn) runBtn.onclick = () => run(runBtn, async () => { await POST(`/api/hostbackup/${enc(v.cluster)}/run`, { node }); noteStarted("hosts"); go("/hosts"); }, "Gestartet.");
  qsa('[name="snap"]', el).forEach((x) => x.onchange = () => { sel = +x.value; drawRight(); });
  const drawRight = () => {
    const right = qs("[data-right]", el);
    const stamp = sel ? new Date(sel * 1000).toISOString().replace(/\.\d+Z$/, "Z") : "<zeit>";
    const repo = t ? `${t.user}@${t.server.includes(":") ? "[" + t.server + "]" : t.server}:${t.datastore}` : "";
    // every value from the Proxmox VE configuration is quoted for the shell it gets pasted into
    const opts = `${t && t.ns ? ` --ns ${shq(t.ns)}` : ""}${t && t.encrypted ? ` --keyfile ${shq(`/etc/pve/priv/storage/${t.storage}.enc`)}` : ""}`;
    const cmds = t ? [`export PBS_REPOSITORY=${shq(repo)}`, `export PBS_PASSWORD="$(cat ${shq(`/etc/pve/priv/storage/${t.storage}.pw`)})"`,
      ...["etc", "root", "info"].map((a) => `proxmox-backup-client restore ${shq(`host/${node}/${stamp}`)} ${a}.pxar ${shq(`/root/wiederherstellung/${a}`)}${opts}`)].join("\n") : "";
    right.innerHTML = `<div data-browser></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Knoten neu aufbauen</div></div>
        <ol class="small" style="margin:0 0 12px;padding-left:20px;line-height:1.6">
          <li>Proxmox VE in derselben Version (Systeminfo → pveversion.txt) mit gleichem Namen und gleicher IP installieren.</li>
          <li>/etc/network/interfaces und /etc/hosts übernehmen, ZFS-Pools mit <span class="mono">zpool import -f</span> einbinden.</li>
          <li>Einzelner Knoten: Gäste aus /etc/pve/qemu-server und /etc/pve/lxc zurückkopieren, storage.cfg übernehmen. Im Cluster: mit <span class="mono">pvecm add</span> wieder aufnehmen – /etc/pve kommt von den anderen Knoten.</li>
          <li>Ganzer Cluster verloren: config.db aus Systeminfo nach /var/lib/pve-cluster/ (bei gestopptem pve-cluster).</li></ol>
        ${t ? `<div class="hint" style="margin-bottom:6px">Alles auf einmal zurückholen – auf einem anderen Knoten des Clusters (er kennt Kennwort${t.encrypted ? " und Schlüssel" : ""}):</div>${codeBlock(cmds)}
        ${t.encrypted ? `<p class="muted small">Auf einem neu installierten Knoten fehlt der Schlüssel: Datei oder Papierschlüssel unter <a href="/verschluesselung" data-go>Verschlüsselung</a>.</p>` : ""}` : ""}</div>`;
    bindCopy(right);
    // A wanted folder keeps the page from scrolling down to the browser.
    if (sel && t && t.server_id && can("admin")) browse = fileBrowser(qs("[data-browser]", right), queryAt(sel), null, "host", browse || { stack: [{ name: "Host", path: "" }] }, sel, ver, "Dateien");
    else qs("[data-browser]", right).innerHTML = can("admin") ? "" : `<div class="panel">${callout("", "Nur für Administratoren", "Host-Sicherungen enthalten Kennwörter von Proxmox VE.")}</div>`;
  };
  drawRight();
}

// ---------- Linux-Server ----------
// Other Linux machines (and the configuration of connected Backup Servers) are backed up like
// the nodes of Proxmox VE: over SSH with proxmox-backup-client, but with a token of their own
// that may only back up (see core/linuxserver.go).
const linuxArchive = (p) => p.replace(/^\/+|\/+$/g, "").replace(/\//g, "-").replace(/[^A-Za-z0-9._-]/g, "_") || "rootfs";
const linuxTarget = (v) => `${esc(v.server_name || v.server)} / ${esc(v.store)}${v.ns ? " / " + esc(v.ns) : ""}`;

function linuxStatePill(v) {
  if (v.running) return pill("läuft …", "blue", true, true);
  if (v.state.last_error) return pill("Fehler", "rose", true);
  if (!v.enabled) return pill("aus");
  if (!v.state.last_ok) return pill("noch nie", "amber");
  if (Date.now() / 1000 - v.state.last_ok > 2 * 86400) return pill("veraltet", "amber", true);
  return pill("OK", "green", true);
}

PAGES["/linux-server"] = async (el, token) => {
  await loadConn();
  const p = new URLSearchParams(location.search);
  if (p.get("id")) return linuxDetail(el, token, p.get("id"));
  const admin = can("admin"), op = can("operator");
  const head = pageHead("Linux-Server", "Physische Server, Root-Server und NAS mit Debian oder Ubuntu – und die Konfiguration verbundener Backup-Server. Die Appliance meldet sich jede Nacht per SSH als root an und sichert die gewählten Ordner samt Systeminfo. Jeder Server bekommt einen eigenen Zugang zum Backup-Server, der nur sichern darf und nichts anderes lesen kann.",
    admin ? `<button class="btn gray" type="button" data-lxpreset>${icon("box")} Backup-Server sichern</button><button class="btn" type="button" data-lxadd>${icon("plus")} Linux-Server</button>` : "");
  el.innerHTML = head + `<div class="panel"><div class="row flex"><span class="spinner"></span> Lade …</div></div>`;
  let data = null;
  const draw = async () => {
    const r = await GET("/api/linuxservers");
    if (token !== pageToken) return;
    data = r;
    el.innerHTML = head + linuxPanel(r);
    bindCopy(el);
    const find = (id) => data.servers.find((v) => v.id === id);
    // the head and the empty list both have these buttons
    qsa("[data-lxadd]", el).forEach((b) => b.onclick = () => linuxForm(null, data, draw));
    qsa("[data-lxpreset]", el).forEach((b) => b.onclick = () => linuxPresetDialog(data, draw));
    qsa("[data-lxedit]", el).forEach((b) => b.onclick = () => linuxForm(find(b.dataset.lxedit), data, draw));
    qsa("[data-lxcheck]", el).forEach((b) => b.onclick = () => run(b, () => linuxCheckDialog(find(b.dataset.lxcheck), draw)));
    qsa("[data-lxrun]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/linuxservers/${enc(b.dataset.lxrun)}/run`, {}); noteStarted("linux"); await draw(); }, "Gestartet."));
    qsa("[data-lxdel]", el).forEach((b) => b.onclick = async () => {
      const v = find(b.dataset.lxdel);
      if (!await confirmDialog({ title: `${v.name} entfernen?`, text: `Die Appliance sichert den Server nicht mehr und widerruft seinen Zugang auf ${esc(v.server_name)}. Die vorhandenen Sicherungen bleiben im Datastore ${esc(v.store)}.`, button: "Entfernen" })) return;
      await run(b, async () => { await DEL(`/api/linuxservers/${enc(v.id)}`); await draw(); }, "Entfernt.");
    });
    qsa("[data-lxopen]", el).forEach((row) => row.onclick = (e) => {
      if (e.target.closest("button, a")) return;
      go(`/linux-server?id=${enc(row.dataset.lxopen)}`);
    });
  };
  try { await draw(); } catch (e) { if (token === pageToken) el.innerHTML = head + callout("red", "Nicht geladen", esc(e.message)); return; }
  every(4000, token, async () => { if (data && (startedLately("linux") || data.servers.some((v) => v.running))) await draw(); });
};

function linuxPanel(r) {
  const admin = can("admin"), op = can("operator");
  if (!r.servers.length) {
    return `<div class="panel">${empty("Noch kein Linux-Server", "Für jeden Server: den SSH-Schlüssel der Appliance bei root eintragen, Ziel wählen, fertig. Fehlt proxmox-backup-client, bietet „Verbindung prüfen“ die Installation an (Debian, Ubuntu).",
      admin ? `<div class="flex" style="justify-content:center"><button class="btn" type="button" data-lxadd>Linux-Server eintragen</button><button class="btn gray" type="button" data-lxpreset>Backup-Server sichern</button></div>` : "", "server")}</div>`;
  }
  const notes = [];
  const sshFail = r.servers.filter((v) => !v.pbs && /SSH|Hostschlüssel|authenticate/i.test(v.state.last_error || ""));
  if (sshFail.length) notes.push(callout("red", `SSH-Zugang zu ${sshFail.map((v) => v.name).join(", ")} fehlt`, `Auf ${sshFail.length === 1 ? "dem Server" : "jedem dieser Server"} als root ausführen, danach „Verbindung prüfen“:${codeBlock(sshAddCmd(r.ssh_key))}`));
  const noClient = r.servers.filter((v) => /nicht installiert/.test(v.state.last_error || ""));
  if (noClient.length) notes.push(callout("yellow", `proxmox-backup-client fehlt auf ${noClient.map((v) => v.name).join(", ")}`, "„Verbindung prüfen“ zeigt, ob die Appliance ihn installieren kann (Debian, Ubuntu)."));
  const self = r.servers.filter((v) => v.same_server);
  if (self.length) notes.push(callout("yellow", "Sicherung auf sich selbst", `${self.map((v) => esc(v.name)).join(", ")} ${self.length === 1 ? "sichert" : "sichern"} die Konfiguration auf denselben Backup-Server – fällt er aus, ist sie mit weg. Besser einen anderen Backup-Server als Ziel wählen.`));
  const rows = r.servers.map((v) => {
    const last = v.snapshots[0];
    return `<tr style="cursor:pointer" data-lxopen="${esc(v.id)}">
      <td data-l="Server"><div class="t-main">${icon(v.pbs ? "box" : "server", "sm")} ${esc(v.name)}</div><div class="t-sub mono">${v.pbs ? `SSH von ${esc(v.ssh_from)}` : esc(v.addr)}${v.port && v.port !== 22 ? ":" + v.port : ""} · host/${esc(v.id)}</div></td>
      <td data-l="Ziel" class="small">${linuxTarget(v)}<div class="t-sub">${v.enabled ? `täglich ${esc(v.time)}` : "ausgeschaltet"} · ${v.keep} Stände</div></td>
      <td data-l="Letzte Sicherung">${v.state.last_ok ? `<div>${esc(fmtAgo(v.state.last_ok))}</div><div class="t-sub">${fmtTime(v.state.last_ok, true)}${v.state.duration ? " · " + v.state.duration + " s" : ""}</div>` : '<span class="muted">—</span>'}
        ${v.state.last_error ? `<div class="t-sub bad">${esc(v.state.last_error)}</div>` : ""}${v.error ? `<div class="t-sub bad">${esc(v.error)}</div>` : ""}</td>
      <td data-l="Stände" class="small">${v.snapshots.length ? `${v.snapshots.length} ${v.snapshots.length === 1 ? "Stand" : "Stände"}<div class="t-sub">neuester ${fmtBytes(last.size)}</div>` : '<span class="muted">keine</span>'}</td>
      <td data-l="Status">${linuxStatePill(v)}</td>
      <td class="act"><div class="row-actions">
        ${admin ? `<button class="btn gray sm" type="button" data-lxcheck="${esc(v.id)}" title="Anmeldung per SSH und den Backup-Client prüfen">${icon("terminal")} Verbindung prüfen</button>` : ""}
        ${op && !v.running ? `<button class="btn gray sm" type="button" data-lxrun="${esc(v.id)}">${icon("play")} Jetzt</button>` : ""}
        ${admin ? `<button class="ib" type="button" title="Einstellungen" aria-label="Einstellungen von ${esc(v.name)}" data-lxedit="${esc(v.id)}">${icon("pencil")}</button><button class="ib red" type="button" title="Entfernen" aria-label="${esc(v.name)} entfernen" data-lxdel="${esc(v.id)}">${icon("trash")}</button>` : ""}
        <a class="ib" href="/linux-server?id=${enc(v.id)}" data-go title="Stände und Dateien" aria-label="Stände und Dateien von ${esc(v.name)}">${icon("arrow-right")}</a></div></td></tr>`;
  }).join("");
  return `<div class="panel flush"><div class="panel-head"><div class="panel-title">Gesicherte Server</div></div>${notes.length ? `<div style="padding:0 16px 12px;display:grid;gap:10px">${notes.join("")}</div>` : ""}
    <div class="table-wrap"><table class="resp"><thead><tr><th>Server</th><th>Ziel</th><th>Letzte Sicherung</th><th>Stände</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// linuxForm adds (v = null or a preset without id) or changes a Linux server.
function linuxForm(v, data, done, warn = "") {
  const edit = !!(v && v.id);
  const s = v || { name: "", host: "", port: 22, server: (state.servers.find((x) => x.local) || state.servers[0] || {}).id || "", store: "", ns: "", paths: data.default_paths, excludes: [], time: "01:30", keep: 30, enabled: true };
  const viaPBS = !!s.pbs;
  formDialog({
    title: edit ? `${s.name} bearbeiten` : viaPBS ? "Backup-Server sichern" : "Linux-Server eintragen", ic: viaPBS ? "box" : "server", grid: "cols-3",
    text: viaPBS ? `Die Appliance nutzt den SSH-Zugang von ${esc(serverName(s.pbs))} und sichert seine Konfiguration (Datastores, Benutzer, Jobs, Netzwerk, Einhängepunkte) samt Systeminfo.`
      : "Jede Nacht meldet sich die Appliance per SSH als root an und ruft proxmox-backup-client auf – mit einem eigenen Token, das nur in das gewählte Ziel sichern darf.",
    fields: [
      ...(warn ? [{ type: "html", name: "warn", wide: true, html: callout("yellow", "Ziel ist der Server selbst", esc(warn)) }] : []),
      { name: "name", label: "Name", value: s.name, wide: !edit, required: true, hint: edit ? `Sicherungsgruppe host/${s.id} – bleibt beim Umbenennen.` : "Daraus wird die Sicherungsgruppe host/<name>." },
      ...(viaPBS ? [{ type: "html", name: "pbs", wide: true, html: `<div class="hint">SSH-Zugang: ${esc(serverName(s.pbs))} (Backup-Server → Bearbeiten)</div>` }]
        : [{ name: "host", label: "Adresse", value: s.host, mono: true, required: true, placeholder: "192.168.10.30 oder server.example" },
          { name: "port", label: "SSH-Port", type: "number", min: 1, value: s.port || 22 }]),
      { name: "server", label: "Ziel: Backup-Server", type: "select", value: s.server, options: state.servers.map((x) => [x.id, x.name]) },
      { name: "store", label: "Datastore", type: "select", value: s.store, options: s.store ? [[s.store, s.store]] : [] },
      { name: "ns", label: "Namespace", value: s.ns || "", mono: true, placeholder: "leer = oberster", hint: "Wird angelegt, wenn es ihn nicht gibt." },
      { name: "paths", label: "Ordner", type: "textarea", rows: 6, mono: true, wide: true, value: (s.paths || []).join("\n"), hint: "Einer je Zeile. Ordner, die es auf dem Server nicht gibt, werden übersprungen. Eingehängte Laufwerke darunter gehören nicht dazu – bei Bedarf eigens eintragen." },
      { name: "excludes", label: "Ausnahmen", type: "textarea", rows: 3, mono: true, wide: true, value: (s.excludes || []).join("\n"), placeholder: "*.log\n/home/*/.cache", hint: "Muster je Zeile, wie --exclude von proxmox-backup-client." },
      { name: "time", label: "Täglich um", value: s.time, mono: true, placeholder: "01:30" },
      { name: "keep", label: "Stände", type: "number", min: 1, value: s.keep || 30, hint: "Ältere löscht die Appliance." },
      { name: "enabled", label: "Sicherung eingeschaltet", type: "checkbox", value: s.enabled },
      ...(viaPBS ? [] : [{ type: "html", name: "sshsep", wide: true, html: `<div class="section-title" style="margin-top:6px">SSH-Zugang</div>
        <div class="hint">Auf dem Server einmal als root ausführen. Der Hostschlüssel wird beim ersten Kontakt gemerkt.</div>${codeBlock(sshAddCmd(data.ssh_key))}` }]),
    ],
    onMount: (d) => {
      bindCopy(d);
      const srv = qs('[name="server"]', d), st = qs('[name="store"]', d);
      const fill = () => fillStores(st, srv.value, { value: st.value || s.store, fixedOnly: true, emptyText: "kein fester Datastore" });
      srv.onchange = () => { st.value = ""; fill(); };
      if (srv.value) fill();
    },
    submit: async (vals) => {
      const lines = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);
      const body = { name: vals.name, host: vals.host || "", port: Number(vals.port) || 22, pbs: s.pbs || "", server: vals.server, store: vals.store, ns: vals.ns,
        paths: lines(vals.paths), excludes: lines(vals.excludes), time: vals.time, keep: Number(vals.keep) || 0, enabled: !!vals.enabled };
      if (edit) await PUT(`/api/linuxservers/${enc(s.id)}`, body); else await POST("/api/linuxservers", body);
      toast(edit ? "Gespeichert." : "Eingetragen – jetzt „Verbindung prüfen“.");
      done();
    },
  });
}

// linuxPresetDialog picks a connected Backup Server whose configuration is to be backed up.
function linuxPresetDialog(data, done) {
  const others = state.servers.filter((x) => !x.local);
  if (!others.length) { toast("Außer dieser Appliance ist kein Backup-Server verbunden – sie sichert ihre Konfiguration selbst.", "error"); return; }
  formDialog({
    title: "Backup-Server sichern", ic: "box", button: "Weiter",
    text: "Die Konfiguration eines verbundenen Backup-Servers (/etc/proxmox-backup, Netzwerk, Einhängepunkte) über seinen SSH-Zugang sichern – am besten auf einen anderen Backup-Server.",
    fields: [{ name: "pbs", label: "Backup-Server", type: "select", value: (others.find((x) => x.ssh_enabled) || others[0]).id,
      options: others.map((x) => [x.id, x.name + (x.ssh_enabled ? "" : " (kein SSH-Zugang)"), !x.ssh_enabled]),
      hint: "Ohne SSH-Zugang: zuerst unter Backup-Server → Bearbeiten einrichten." }],
    submit: async (vals) => {
      const r = await GET(`/api/linuxservers/preset/${enc(vals.pbs)}`);
      setTimeout(() => linuxForm(r.server, data, done, r.warning), 0);
    },
  });
}

// linuxCheckDialog logs in to a server and shows what it found; a missing client can be
// installed from there (only on this explicit click).
async function linuxCheckDialog(v, done) {
  let r;
  try { r = await POST(`/api/linuxservers/${enc(v.id)}/check`, {}); }
  catch (e) { await done(); throw e; }
  await done();
  const d = openDialog(`${dlgHead({ ic: "terminal", title: `Verbindung zu ${esc(v.name)}`, text: esc(r.os || "Betriebssystem unbekannt") })}
    <div class="dlg-body">${r.problems.length ? callout(r.client ? "red" : "yellow", "Noch nicht bereit", r.problems.map(esc).join("<br>")) : callout("green", "Bereit", `SSH funktioniert, proxmox-backup-client ${esc(r.client)}.`)}
      ${!r.client ? (r.installable ? `<p class="small">Die Appliance kann proxmox-backup-client mit <span class="mono">apt-get install proxmox-backup-client</span> installieren. Fehlt das Paket in den Paketquellen (Debian 13), trägt sie vorher die Client-Paketquelle von Proxmox ein – mit geprüftem Schlüssel, nur für amd64.</p>` : `<p class="small">Bitte proxmox-backup-client von Hand installieren (Paketquelle von Proxmox für den Client).</p>`) : ""}
      <pre class="log" data-out hidden></pre></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button>${r.installable ? `<button class="btn" type="button" data-install>${icon("download")} Client installieren</button>` : ""}</div>`, "wide");
  const btn = qs("[data-install]", d);
  if (btn) btn.onclick = () => run(btn, async () => {
    const out = qs("[data-out]", d);
    out.hidden = false; out.textContent = "Installiere … (das kann einige Minuten dauern)";
    const res = await POST(`/api/linuxservers/${enc(v.id)}/install`, {});
    out.textContent = res.output || "(keine Ausgabe)";
    out.scrollTop = out.scrollHeight;
    await done();
    if (!res.ok) throw new Error(res.error);
    btn.remove();
    qs(".callout", d).outerHTML = callout("green", "Bereit", "proxmox-backup-client ist installiert. Die erste Sicherung läuft zur eingestellten Zeit – oder gleich mit „Jetzt“.");
    toast("proxmox-backup-client installiert.");
  });
}

async function linuxDetail(el, token, id) {
  const back = ["/linux-server", "Alle Linux-Server"];
  el.innerHTML = pageHead("Linux-Server", "Lade …", "", back);
  const load = async () => (await GET("/api/linuxservers")).servers.find((x) => x.id === id) || null;
  // What the page shows: a run started or finished, or a new state, draws it anew.
  const mark = (x) => [x.running, x.state.last_run, x.state.last_error, x.snapshots.length, x.snapshots[0]?.time].join("|");
  let shown = "";
  const show = (x) => { shown = mark(x); linuxDetailDraw(el, x, back, started); };
  const started = async () => {
    noteStarted("linux"); noteStarted("linux:" + id);
    const x = await load();
    if (token === pageToken && x) show(x);
  };
  const first = await load();
  if (token !== pageToken) return;
  if (!first) { el.innerHTML = pageHead("Linux-Server", "", "", back) + empty("Server nicht gefunden", "", "", "server"); return; }
  drawTitle(first.name);
  show(first);
  every(4000, token, async () => {
    if (!shown.startsWith("true") && !startedLately("linux:" + id)) return;
    const x = await load();
    if (token === pageToken && x && mark(x) !== shown) show(x);
  });
}

function linuxDetailDraw(el, v, back, started) {
  const cl = state.clusters[0];
  let sel = v.snapshots[0]?.time || null, browse = null;
  const queryAt = (tm) => `cluster=${enc(cl ? cl.id : "")}&pbs=${enc(v.server)}&store=${enc(v.store)}&ns=${enc(v.ns || "")}&type=host&bid=${enc(v.id)}&time=${tm}`;
  const ver = { times: () => v.snapshots.map((s) => s.time), queryAt,
    pick: (tm) => { const x = qs(`[name="snap"][value="${tm}"]`, el); if (x) { x.checked = true; sel = tm; drawRight(); } } };
  el.innerHTML = pageHead(esc(v.name), `${v.pbs ? "SSH von " + esc(v.ssh_from) : esc(v.addr)} · ${linuxTarget(v)} · host/${esc(v.id)}`,
    can("operator") && !v.running ? `<button class="btn gray" type="button" data-lxrun>${icon("play")} Jetzt sichern</button>` : "", back) +
    (v.running ? callout("", "Sicherung läuft …", "Die Seite zeigt den neuen Stand, sobald sie fertig ist.") : "") +
    (!v.running && v.state.last_error ? callout("red", "Letzte Sicherung fehlgeschlagen", esc(v.state.last_error)) : "") +
    (v.state.skipped?.length ? callout("", "Nicht vorhanden, übersprungen", v.state.skipped.map(esc).join(", ")) : "") +
    `<div class="grid grid-restore">
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Stände</div></div>
        <div class="rows" style="max-height:62vh;overflow:auto">${v.snapshots.map((s, i) => `
          <label class="row snap-row"><input type="radio" name="snap" value="${s.time}" ${i === 0 ? "checked" : ""} style="accent-color:var(--c600)">
            <div class="grow"><div class="title"><b>${fmtTime(s.time, true)}</b>${i === 0 ? pill("neueste", "blue") : ""}${s.protected ? pill("geschützt", "blue") : ""}</div>
              <div class="t-sub">${fmtAgo(s.time)} · ${fmtBytes(s.size)}</div></div></label>`).join("") || `<div class="row muted">Noch keine Sicherung.</div>`}</div></div>
      <div data-right></div></div>`;
  const runBtn = qs("[data-lxrun]", el);
  if (runBtn) runBtn.onclick = () => run(runBtn, async () => { await POST(`/api/linuxservers/${enc(v.id)}/run`, {}); await started(); }, "Gestartet.");
  qsa('[name="snap"]', el).forEach((x) => x.onchange = () => { sel = +x.value; drawRight(); });
  const drawRight = () => {
    const right = qs("[data-right]", el);
    const stamp = sel ? new Date(sel * 1000).toISOString().replace(/\.\d+Z$/, "Z") : "<zeit>";
    const srv = state.servers.find((x) => x.id === v.server);
    const addr = srv ? sourceAddress(srv) : "<server>";
    const opts = v.ns ? ` --ns ${shq(v.ns)}` : "";
    const cmds = [`export PBS_REPOSITORY=${shq(`root@pam@${addr}:${v.store}`)}`,
      ...[...v.paths.map(linuxArchive), "info"].map((a) => `proxmox-backup-client restore ${shq(`host/${v.id}/${stamp}`)} ${a}.pxar ${shq(`/root/wiederherstellung/${a}`)}${opts}`)].join("\n");
    right.innerHTML = `<div data-browser></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Auf der Kommandozeile zurückholen</div></div>
        <div class="hint" style="margin-bottom:6px">Auf dem Server (oder einem Ersatz) mit proxmox-backup-client, angemeldet als root@pam des Backup-Servers (fragt nach dem Kennwort). Der Zugang des Servers selbst darf nur sichern.</div>${codeBlock(cmds)}
        <p class="muted small">Neu aufbauen: dasselbe System installieren (Systeminfo → os-release.txt), Platten nach lsblk.txt und fstab.txt einrichten, Pakete aus packages.txt nachinstallieren, dann die Ordner zurückholen.</p></div>`;
    bindCopy(right);
    const box = qs("[data-browser]", right);
    if (!can("admin")) box.innerHTML = `<div class="panel">${callout("", "Nur für Administratoren", "Sicherungen von Servern enthalten Kennwörter und Schlüssel.")}</div>`;
    else if (!cl) box.innerHTML = `<div class="panel">${callout("", "Dateien ansehen braucht Proxmox VE", "Proxmox VE öffnet die Sicherung zum Durchsehen. Ohne Verbindung bleibt die Kommandozeile.")}</div>`;
    else if (sel) browse = fileBrowser(box, queryAt(sel), null, "host", browse || { stack: [{ name: v.name, path: "" }] }, sel, ver, "Dateien");
  };
  drawRight();
}

// ---------- Netzwerk & Ports ----------
// Who talks to whom: grouped by the side that opens the connection or by the side that must let
// it in, depending on which firewall is being set up.
const NET_KIND = { user: "user", appliance: "archive", pve: "cpu", pbs: "box", nas: "folder", internet: "globe" };
const NET_STATUS = { ok: ["Erreichbar", "green"], fail: ["Keine Verbindung", "red"], unknown: ["Nicht prüfbar", ""] };

function netCSV(flows) {
  // A leading = + - @ would be a formula for a spreadsheet.
  const cell = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const rows = [["Von", "Adressen (von)", "Nach", "Adressen (nach)", "Protokoll", "Port", "Wofür", "Nötig", "Prüfung", "Hinweis"],
    ...flows.map((f) => [f.from, f.from_addrs.join(", "), f.to, f.to_addrs.join(", "), f.proto, f.port, f.use, f.optional ? "nur bei Bedarf" : "ja", f.status ? NET_STATUS[f.status][0] : "", f.note || ""])];
  return "\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

PAGES["/netzwerk"] = async (el, token) => {
  const head = pageHead("Netzwerk & Ports", "Wer mit wem spricht, auf welchem Port und in welche Richtung – aus der aktuellen Einrichtung. Freizugeben ist nur der Aufbau der Verbindung; Antworten gehören dazu.",
    `<button class="btn gray" type="button" data-csv disabled>${icon("download")} Als CSV</button><button class="btn" type="button" data-check disabled>${icon("check")} Verbindungen prüfen</button>`);
  el.innerHTML = head + `<div data-net><div class="panel"><div class="row flex"><span class="spinner"></span> Lade …</div></div></div>`;
  const box = qs("[data-net]", el);
  let by = "from", data = await GET("/api/network");
  if (token !== pageToken) return;

  const draw = () => {
    const other = by === "from" ? "to" : "from", checked = data.flows.some((f) => f.status);
    const groups = new Map();
    for (const f of data.flows) {
      const k = f[by + "_kind"] + "|" + f[by];
      if (!groups.has(k)) groups.set(k, { name: f[by], kind: f[by + "_kind"], addrs: new Set(), flows: [] });
      const g = groups.get(k);
      f[by + "_addrs"].forEach((a) => g.addrs.add(a));
      g.flows.push(f);
    }
    const failed = data.flows.filter((f) => f.status === "fail"), need = failed.filter((f) => !f.optional);
    const open = data.flows.filter((f) => f.status === "ok").length, unknown = data.flows.filter((f) => f.status === "unknown").length;
    const rest = `${open} erreichbar, ${unknown} von hier nicht prüfbar.`;
    const result = !checked ? "" : need.length
      ? callout("red", need.length === 1 ? "Eine nötige Verbindung kommt nicht zustande" : `${need.length} nötige Verbindungen kommen nicht zustande`, need.map((f) => `<b>${esc(f.from)} → ${esc(f.to)}</b>, ${esc(f.proto)} ${esc(f.port)}: ${esc(f.note)}`).join("<br>") + `<br>${rest}`)
      : callout("green", "Alle prüfbaren nötigen Verbindungen stehen", rest + (failed.length ? ` ${failed.length} nur bei Bedarf nötige ${failed.length === 1 ? "ist" : "sind"} nicht erreichbar.` : ""));
    box.innerHTML = (data.problems.length ? callout("yellow", "Liste unvollständig", `Nicht erreichbar, deshalb fehlen deren weitere Verbindungen:<br>${data.problems.map(esc).join("<br>")}`) : "") + result +
      `<div class="seg net-by" role="group" aria-label="Gruppieren">${[["from", "Ausgehend: wer verbindet sich"], ["to", "Eingehend: wer wird erreicht"]].map(([k, l]) => `<button type="button" data-by="${k}" aria-pressed="${k === by}">${l}</button>`).join("")}</div>` +
      [...groups.values()].map((g) => `<section class="panel flush net-group"><div class="panel-head"><div class="panel-title">${icon(NET_KIND[g.kind])} ${esc(g.name)}</div><div class="t-sub mono net-addrs">${[...g.addrs].map(esc).join(", ")}</div></div>
        <div class="table-wrap"><table class="resp net${checked ? " checked" : ""}"><thead><tr><th>${by === "from" ? "Verbindet sich zu" : "Wird erreicht von"}</th><th>Port</th><th>Wofür</th>${checked ? "<th>Prüfung</th>" : ""}</tr></thead><tbody>
        ${g.flows.map((f) => `<tr>
          <td data-l="${by === "from" ? "Zu" : "Von"}"><div class="net-peer"><span class="net-dir" aria-hidden="true">${by === "from" ? "→" : "←"}</span><div><div class="t-main">${esc(f[other])}</div><div class="t-sub mono">${f[other + "_addrs"].map(esc).join("<br>")}</div></div></div></td>
          <td data-l="Port"><span class="mono net-port">${esc(f.proto)} ${esc(f.port)}</span></td>
          <td data-l="Wofür"><div>${esc(f.use)}${f.optional ? ` <span class="tag">nur bei Bedarf</span>` : ""}</div></td>
          ${checked ? `<td data-l="Prüfung"><div>${pill(NET_STATUS[f.status][0], f.status === "fail" && f.optional ? "yellow" : NET_STATUS[f.status][1])}${f.note ? `<div class="t-sub">${esc(f.note)}</div>` : ""}</div></td>` : ""}</tr>`).join("")}
        </tbody></table></div></section>`).join("");
    qsa("[data-by]", box).forEach((b) => b.onclick = () => { by = b.dataset.by; draw(); qs(`[data-by="${by}"]`, box).focus(); });
  };
  const csv = qs("[data-csv]", el), check = qs("[data-check]", el);
  csv.disabled = check.disabled = false;
  csv.onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([netCSV(data.flows)], { type: "text/csv;charset=utf-8" }));
    a.download = "pk95-proxbackup-ports.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  check.onclick = () => run(check, async () => {
    const r = await POST("/api/network/check");
    if (token !== pageToken) return;
    data = r;
    draw();
  });
  draw();
};

// ---------- Notfallhandbuch ----------
// One printable document for the day everything is gone. The appliance compares what was
// printed with the current set-up and asks for a new print when they differ.
function handbookCallout(st) {
  if (st.state === "never") return callout("yellow", "Noch nicht ausgedruckt", "Ansehen, ausdrucken (oder als PDF speichern) und außer Haus aufbewahren – danach „Als ausgedruckt vermerken“. Dann meldet sich die Appliance, sobald der Ausdruck nicht mehr stimmt.");
  if (st.state === "changed") return callout("yellow", `Seit dem Ausdruck vom ${fmtTime(st.printed_at, true).slice(0, 10)} geändert`, `Neu ist: ${esc(st.changed.join(", "))}. Bitte neu ausdrucken und den alten Ausdruck vernichten.`
    + ((st.details || []).length ? `<ul class="hb-diff">${st.details.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""));
  if (st.state === "old") return callout("yellow", "Ausdruck älter als ein halbes Jahr", `Zuletzt ausgedruckt am ${fmtTime(st.printed_at, true).slice(0, 10)}. Einmal durchsehen, Ansprechpartner prüfen und neu ausdrucken.`);
  return callout("green", `Ausdruck vom ${fmtTime(st.printed_at, true).slice(0, 10)} ist aktuell`, `Vermerkt von ${esc(st.printed_by || "–")}. Die Appliance prüft alle sechs Stunden, ob sich etwas geändert hat.`);
}

PAGES["/notfallhandbuch"] = async (el, token) => {
  const head = (r) => pageHead("Notfallhandbuch", "Alles für den Ernstfall auf Papier: wo welcher Server liegt, Adressen, Platten und Wechselplan, Schlüssel-Fingerabdrücke und was bei welchem Ausfall zu tun ist. Ohne Passwörter und ohne Schlüssel.",
    `<a class="btn gray" href="/api/handbook/document" target="_blank" rel="noopener">${icon("external")} Ansehen und drucken</a>
     <button class="btn" type="button" data-printed>${icon("check")} Als ausgedruckt vermerken</button>`);
  el.innerHTML = head() + `<div class="panel"><div class="row flex"><span class="spinner"></span> Lade …</div></div>`;
  const draw = (r) => {
    const n = r.counts;
    el.innerHTML = head(r) + handbookCallout(r.status) +
      (r.problems.length ? `<div class="mt">${callout("red", "Nicht alles erreichbar", "Diese Angaben fehlen im Handbuch: " + esc(r.problems.join("; ")))}</div>` : "") +
      `<div class="grid">
        <div class="panel"><div class="panel-head"><div class="panel-title">Eigene Angaben</div></div>
          <p class="panel-intro">Stehen ganz vorn im Handbuch. Was hier fehlt, sucht im Ernstfall niemand mehr in Ruhe heraus.</p>
          <form data-hb class="form-grid">
            ${field({ name: "contacts", label: "Ansprechpartner", type: "textarea", rows: 4, value: r.contacts, wide: true, placeholder: "IT-Dienstleister Muster GmbH, 0123 456789 (24 h)\nGeschäftsführung: …" })}
            ${field({ name: "order", label: "Reihenfolge beim Wiederherstellen", type: "textarea", rows: 4, value: r.order, wide: true, placeholder: "1. 100 dc01 (Anmeldung)\n2. 101 sql01 (Warenwirtschaft)\n3. Dateiserver" })}
            ${field({ name: "notes", label: "Wo liegt was", type: "textarea", rows: 4, value: r.notes, wide: true, placeholder: "Wechselplatten: Tresor Büro, Platte B bei Frau …\nUmschlag mit Wiederherstellungs-Passwort und Papierschlüssel: Bankschließfach" })}
            <div class="wide flex" style="justify-content:flex-end"><button class="btn" type="submit">Speichern</button></div>
          </form></div>
        <div class="panel"><div class="panel-head"><div class="panel-title">Inhalt</div></div>
          <div class="rows">
            ${[["1. Im Notfall", `Ansprechpartner, Reihenfolge, Aufbewahrung${n.nobackup ? `, ${n.nobackup} bewusst nicht gesichert mit Grund` : ""}`], ["2. Was tun, wenn …", "VM kaputt, Knoten weg, Appliance weg, alles weg"], ["3.–4. Appliance und Backup-Server", `${n.servers} Server mit Adresse, Fingerabdruck und Datastores`],
              ["5. Proxmox VE", `${n.clusters} ${n.clusters === 1 ? "Verbindung" : "Verbindungen"}: Knoten, Host-Sicherung, Speicher, Löschschutz`], ["6. Wo liegt welcher Server", `${n.guests} VMs und Container`],
              ["7. Platten", `${n.rotations} ${n.rotations === 1 ? "Wechselsatz" : "Wechselsätze"} mit Wechselplan, ${n.archives ? n.archives + " Archiv-" + (n.archives === 1 ? "Platte" : "Platten") : "keine Archiv-Platten"}`], ["8. Schlüssel", n.keys ? `${n.keys} Fingerabdrücke zum Vergleichen` : "keine – unverschlüsselt"], ["Konten", "Benutzer und Rollen, ohne Passwörter"]]
              .map(([t, d]) => `<div class="row"><div class="grow"><div class="title"><b>${esc(t)}</b></div><div class="t-sub">${esc(d)}</div></div></div>`).join("")}
          </div></div></div>`;
    const f = qs("[data-hb]", el);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = qs('[type="submit"]', f);
      run(btn, async () => draw(await PUT("/api/handbook", formValues(f))), "Gespeichert – bitte neu ausdrucken.");
    };
    const pb = qs("[data-printed]", el);
    pb.onclick = async () => {
      if (await confirmDialog({ title: "Als ausgedruckt vermerken?", text: "Erst bestätigen, wenn der aktuelle Stand ausgedruckt (oder als PDF abgelegt) und außer Haus ist. Ab jetzt meldet sich die Appliance, sobald sich etwas Wichtiges ändert.", button: "Vermerken", tone: "", ic: "check" }))
        run(pb, async () => { await POST("/api/handbook/printed"); draw(await GET("/api/handbook")); }, "Vermerkt.");
    };
  };
  const r = await GET("/api/handbook");
  if (token !== pageToken) return;
  draw(r);
};

// ---------- Aufgaben ----------
// The server filters, joins the tasks of a run to one line and cuts pages. All filters are part of
// the address, so links open the page filtered; ?filter= is the old spelling.
const TASK_KINDS = [["backup", "sicherungen", "Sicherungen", "archive"], ["copy", "kopien", "Kopien", "copy"], ["verify", "pruefungen", "Prüfungen", "shield"], ["cleanup", "aufraeumen", "Aufräumen", "trash"],
  ["restore", "wiederherstellungen", "Wiederherstellungen", "restore"], ["other", "sonstiges", "Sonstiges", "list"], ["changes", "aenderungen", "Änderungen", "pencil"]];
const TASK_STATES = [["", "", "Alle"], ["error", "fehler", "Fehler"], ["running", "laufend", "Laufend"]];
const TASK_DAYS = [[1, "24 Std."], [7, "7 Tage"], [30, "30 Tage"]];
const TASK_RESULT = { ok: ["OK", "green"], warning: ["Warnung", "amber"], error: ["Fehler", "rose"], running: ["Läuft", "blue"] };

PAGES["/aufgaben"] = async (el, token) => {
  const p0 = new URLSearchParams(location.search), old = p0.get("filter") || "";
  const f = {
    kind: (TASK_KINDS.find((k) => k[1] === (p0.get("art") || old)) || [""])[0],
    state: (TASK_STATES.find((k) => k[1] && k[1] === (p0.get("stand") || old)) || [""])[0],
    days: TASK_DAYS.some(([d]) => d === +p0.get("tage")) ? +p0.get("tage") : 7,
    source: p0.get("server") || "", q: p0.get("suche") || "", page: Math.max(1, +p0.get("seite") || 1),
  };
  if (f.kind === "changes" && !can("admin")) f.kind = "";
  const open = new Set(); // joined lines the user opened
  let seq = 0, r = null;
  const period = () => f.days === 1 ? "in den letzten 24 Stunden" : `in den letzten ${f.days} Tagen`;
  const address = () => {
    const q = new URLSearchParams();
    const set = (k, v) => { if (v) q.set(k, v); };
    set("art", (TASK_KINDS.find((k) => k[0] === f.kind) || [])[1]); set("stand", (TASK_STATES.find((k) => k[0] === f.state) || [])[1]);
    set("tage", f.days !== 7 && f.days); set("server", f.source); set("suche", f.q); set("seite", f.page > 1 && f.page);
    history.replaceState({}, "", "/aufgaben" + (q.toString() ? "?" + q : ""));
  };
  const load = async (fresh) => {
    const my = ++seq;
    const got = await GET(`/api/tasks?kind=${f.kind}&state=${f.state}&days=${f.days}&source=${enc(f.source)}&q=${enc(f.q)}&page=${f.page}${fresh ? "&fresh=1" : ""}`);
    if (token !== pageToken || my !== seq) return;
    r = got;
    f.page = r.page;
    draw();
  };
  const change = (x) => {
    if (token !== pageToken) return; // the search box timer fired after leaving the page
    Object.assign(f, { page: 1 }, x);
    address(); controls();
    qs("[data-list]", el).classList.add("loading");
    return load().catch((e) => { qs("[data-list]", el).classList.remove("loading"); toastErr(e); });
  };
  const controls = () => {
    qsa("[data-state]", el).forEach((b) => b.setAttribute("aria-pressed", b.dataset.state === f.state));
    qsa("[data-days]", el).forEach((b) => b.setAttribute("aria-pressed", +b.dataset.days === f.days));
    // who changed something knows no failed or running ones and no server
    qsa("[data-notchanges]", el).forEach((x) => { x.hidden = f.kind === "changes"; });
  };
  const tile = ([kind, , label, ic]) => {
    const ch = kind === "changes", k = ch ? r.changes : r.kinds.find((x) => x.kind === kind);
    if (!k || (kind === "other" && !k.count && f.kind !== kind)) return "";
    const last = k.last, when = !last ? "" : !ch && last.result === "running" ? "läuft gerade" : fmtAgo(ch ? last.ts : last.endtime || last.starttime);
    const tone = !last || ch ? "" : TASK_RESULT[last.result][1];
    const sub = !last ? `keine ${f.days === 1 ? "in 24 Std." : `in ${f.days} Tagen`}` : ch ? `${last.user} · ${k.count} insgesamt` : k.errors ? `${k.errors} Fehler in ${f.days === 1 ? "24 Std." : `${f.days} Tagen`}` : last.result === "warning" ? "mit Warnung" : last.result === "running" ? `${k.running} ${k.running === 1 ? "Aufgabe" : "Aufgaben"}` : "erfolgreich";
    return `<button type="button" class="tk-tile" data-kind="${kind}" aria-pressed="${f.kind === kind}"${last && ch ? ` title="${esc(last.action)}"` : ""}><span class="tk-name">${icon(ic)} ${label}</span>
      <span class="tk-when">${tone ? `<span class="chain-dot ${tone}" aria-hidden="true"></span>` : ""}${last ? esc(when) : "–"}</span><span class="tk-sub${k.errors ? " bad" : ""}">${esc(sub)}</span></button>`;
  };
  const subject = (t) => [t.guest, t.target].filter(Boolean).map(esc).join(" · ") || (t.type === "vzdump" ? "mehrere Gäste" : esc(t.id || ""));
  const clock = (a, b) => `${fmtTime(a, true)}${b && b - a >= 60 ? `<div class="t-sub">bis ${fmtTime(b, true).slice(0, 10) === fmtTime(a, true).slice(0, 10) ? hmOf(b) : fmtTime(b, true)}</div>` : ""}`;
  const taskRow = (t, sub) => `<tr class="tk-row${sub ? " tk-part" : ""}" data-task="${esc(t.source)}|${esc(t.upid)}|${esc(taskLabel(t.type) + " " + (t.guest || t.target || t.id || ""))}"><td data-l="Start" class="nowrap">${clock(t.starttime, t.endtime)}</td>
      <td data-l="Aufgabe"><button class="tk-open" type="button">${sub ? subject(t) : esc(taskLabel(t.type))}</button>${sub ? "" : `<div class="t-sub">${subject(t)}</div>`}</td>
      <td data-l="Server">${esc(t.server)}${t.node && t.node !== t.server && t.node !== "localhost" ? `<div class="t-sub">${esc(t.node)}</div>` : ""}</td>
      <td data-l="Dauer" class="nowrap">${t.endtime ? fmtDur(t.starttime, t.endtime) : "…"}</td>
      <td data-l="Status">${taskPill(t)}${t.endtime && t.status !== "OK" ? `<div class="t-sub">${esc((t.note || t.status).replace(/^ohne Befund: /, ""))}</div>` : ""}</td></tr>`;
  const lineRow = (l) => {
    if (l.count === 1) return taskRow(l.tasks[0]);
    const key = l.type + l.tasks[l.tasks.length - 1].upid, on = open.has(key), guests = new Set(l.tasks.map((t) => t.guest).filter(Boolean)).size, target = l.tasks[0].target;
    const nodes = l.tasks[0].source.startsWith("pve:") ? [...new Set(l.tasks.map((t) => t.node))].sort().join(", ") : "";
    const what = [guests ? `${guests} ${guests === 1 ? "Gast" : "Gäste"}` : "", target, nodes && `auf ${nodes}`].filter(Boolean).map(esc).join(" · ");
    const fine = l.count - l.errors - l.warns;
    return `<tr class="tk-row" data-line="${esc(key)}"><td data-l="Start" class="nowrap">${clock(l.start, l.end)}</td>
      <td data-l="Aufgabe"><button class="tk-open" type="button" aria-expanded="${on}">${esc(taskLabel(l.type))} <span class="tk-count">${l.count} ×</span> ${icon("chevron-down")}</button><div class="t-sub">${what}</div></td>
      <td data-l="Server">${esc(l.server)}</td><td data-l="Dauer" class="nowrap">${fmtDur(l.start, l.end)}</td>
      <td data-l="Status">${l.errors ? pill(`${l.errors} Fehler`, "rose") : l.warns ? pill(`${l.warns} ${l.warns === 1 ? "Warnung" : "Warnungen"}`, "amber") : pill("Alle OK", "green")}${l.errors || l.warns ? `<div class="t-sub">${fine} von ${l.count} OK</div>` : ""}</td></tr>` + (on ? l.tasks.map((t) => taskRow(t, true)).join("") : "");
  };
  const draw = () => {
    qs("[data-tiles]", el).innerHTML = TASK_KINDS.map(tile).join("");
    qsa("[data-kind]", el).forEach((b) => b.onclick = async () => {
      const kind = b.dataset.kind;
      await change({ kind: f.kind === kind ? "" : kind, ...(kind === "changes" ? { state: "", source: "" } : {}) });
      qs(`[data-kind="${kind}"]`, el)?.focus();
    });
    const src = qs("[data-source]", el);
    src.parentElement.hidden = r.sources.length < 2 || f.kind === "changes";
    src.innerHTML = `<option value="">Alle Server</option>` + r.sources.map((s) => `<option value="${esc(s.id)}" ${s.id === f.source ? "selected" : ""}>${esc(s.name)}</option>`).join("");
    const changes = f.kind === "changes", kindName = (TASK_KINDS.find((k) => k[0] === f.kind) || [])[2];
    const narrowed = f.kind || f.state || f.source || f.q;
    const rows = changes ? (r.entries || []).map((e) => `<tr><td data-l="Zeit" class="nowrap">${fmtTime(e.ts, true)}</td><td data-l="Was"><div class="t-main">${esc(e.action)}</div>${e.target ? `<div class="t-sub">${esc(e.target)}</div>` : ""}</td><td data-l="Konto">${esc(e.user)}</td></tr>`).join("") : r.lines.map(lineRow).join("");
    qs("[data-list]", el).innerHTML = (r.errors.length ? `<div class="flush-pad">${callout("yellow", "Nicht alles erreichbar", esc(r.errors.join(" · ")))}</div>` : "") +
      (narrowed ? `<div class="tk-shown">${[kindName || "Alle Aufgaben", f.state && TASK_STATES.find((s) => s[0] === f.state)[2].toLowerCase() === "fehler" ? "nur Fehler" : f.state ? "nur laufende" : "", f.q && `„${f.q}“`].filter(Boolean).map(esc).join(" · ")}: ${r.total} ${period()} <button class="link-btn" type="button" data-reset>Filter zurücksetzen</button>${changes ? ` · <a href="/einstellungen/protokoll" data-go>Ganzes Protokoll mit Anmeldungen</a>` : ""}</div>` : "") +
      (rows ? `<div class="table-wrap"><table class="resp tk-table"><thead><tr>${changes ? "<th>Zeit</th><th>Was</th><th>Konto</th>" : "<th>Start</th><th>Aufgabe</th><th>Server</th><th>Dauer</th><th>Status</th>"}</tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="flush-pad">${empty(f.state === "error" ? "Keine Fehler" : f.state === "running" ? "Gerade läuft nichts" : changes ? "Keine Änderungen" : "Keine Aufgaben", f.state === "running" ? "" : `Nichts ${period()}.`, "", f.state === "error" ? "check" : "list")}</div>`) +
      (r.pages > 1 ? `<nav class="tk-pager" aria-label="Seiten"><button class="btn gray sm" type="button" data-go-page="${r.page - 1}" ${r.page <= 1 ? "disabled" : ""}>Neuere</button><span>Seite ${r.page} von ${r.pages}</span><button class="btn gray sm" type="button" data-go-page="${r.page + 1}" ${r.page >= r.pages ? "disabled" : ""}>Ältere</button></nav>` : "");
    qs("[data-list]", el).classList.remove("loading");
    qsa("[data-task]", el).forEach((row) => row.onclick = () => { const [s, u, l] = row.dataset.task.split("|"); showTask(s, u, l); });
    qsa("[data-line]", el).forEach((row) => row.onclick = () => {
      const k = row.dataset.line;
      open.has(k) ? open.delete(k) : open.add(k);
      draw();
      qs(`[data-line="${CSS.escape(k)}"] button`, el)?.focus({ preventScroll: true });
    });
    const reset = qs("[data-reset]", el);
    if (reset) reset.onclick = () => { qs("[data-q]", el).value = ""; change({ kind: "", state: "", source: "", q: "" }); };
    qsa("[data-go-page]", el).forEach((b) => b.onclick = async () => {
      await change({ page: +b.dataset.goPage });
      qs(".tk-panel", el).scrollIntoView({ block: "start" });
    });
  };
  el.innerHTML = pageHead("Aufgaben", `Was auf den Backup-Servern und in Proxmox VE gelaufen ist${can("admin") ? " und wer hier etwas geändert hat" : ""}. Oben auswählen, was du sehen willst; ein Klick auf eine Zeile zeigt das Protokoll.`,
    `<button class="btn gray" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) +
    `<div class="tk-tiles" role="group" aria-label="Art" data-tiles></div><div class="panel flush tk-panel"><div class="tk-head">
      <div class="seg" role="group" aria-label="Zustand" data-notchanges>${TASK_STATES.map(([k, , l]) => `<button type="button" data-state="${k}">${l}</button>`).join("")}</div>
      <div class="seg" role="group" aria-label="Zeitraum">${TASK_DAYS.map(([d, l]) => `<button type="button" data-days="${d}">${l}</button>`).join("")}</div>
      <span class="spacer"></span><span><select data-source aria-label="Server"></select></span>
      <input type="search" data-q placeholder="Suchen: Gast, Nummer, Datastore …" aria-label="Aufgaben suchen" value="${esc(f.q)}"></div>
      <div data-list><div class="flush-pad flex"><span class="spinner"></span> Lade …</div></div></div>`;
  controls();
  qsa("[data-state]", el).forEach((b) => b.onclick = () => change({ state: b.dataset.state }));
  qsa("[data-days]", el).forEach((b) => b.onclick = () => change({ days: +b.dataset.days }));
  qs("[data-source]", el).onchange = (e) => change({ source: e.target.value });
  let typing;
  qs("[data-q]", el).oninput = (e) => { clearTimeout(typing); typing = setTimeout(() => change({ q: e.target.value.trim() }), 300); };
  qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => load(true));
  await load();
  every(20000, token, () => load());
};

// ---------- Ereignisse ----------
PAGES["/ereignisse"] = async (el, token) => {
  let sev = "", list = [], more = false;
  const draw = () => {
    qs("[data-list]", el).innerHTML = list.length ? `<div class="panel flush ev-panel">${eventTable(list)}</div>${more ? `<div style="text-align:center;margin:12px"><button class="btn gray" type="button" data-more>Ältere laden</button></div>` : ""}` : empty("Keine Ereignisse", "", "", "bell");
    qsa("[data-ev]", el).forEach((row) => row.onclick = () => eventDialog(list.find((e) => e.id === +row.dataset.ev)));
    const m = qs("[data-more]", el);
    if (m) m.onclick = () => run(m, () => load(list[list.length - 1].id));
  };
  // load reads the newest events, or those before an ID and appends them.
  const load = async (before = 0) => {
    const want = sev, r = await GET(`/api/events?severity=${want}&before=${before}`);
    if (token !== pageToken || want !== sev) return;
    list = before ? list.concat(r.events) : r.events;
    more = r.more;
    draw();
  };
  // refresh puts new events on top; older ones already loaded stay.
  const refresh = async () => {
    const want = sev, { events } = await GET(`/api/events?severity=${want}&before=0`);
    if (token !== pageToken || want !== sev || (events[0]?.id === list[0]?.id)) return;
    const at = events.findIndex((e) => e.id === list[0]?.id);
    if (at < 0) return load();
    list = events.slice(0, at).concat(list);
    draw();
  };
  el.innerHTML = pageHead("Ereignisse", 'Was die Appliance beobachtet hat: fehlgeschlagene Aufgaben, Wechselplatten, Freigaben, volle Datastores. Wie davon berichtet wird, stellst du unter <a href="/benachrichtigungen" data-go>Benachrichtigungen</a> ein.',
    `<select data-sev aria-label="Schweregrad" style="width:auto"><option value="">Alle Stufen</option><option value="warning">ab Warnung</option><option value="critical">nur Kritisch</option></select>`) + `<div data-list></div>`;
  qs("[data-sev]", el).onchange = (e) => { sev = e.target.value; load(); };
  await load();
  every(30000, token, refresh);
};

// ---------- Festplatten ----------
const HEALTH = { ok: ["In Ordnung", "green"], warning: ["Beobachten", "amber"], error: ["Bald tauschen", "rose"], unknown: ["Keine Werte", ""] };
const DISK_KIND = { hdd: "Festplatte", ssd: "SSD", nvme: "NVMe-SSD", usb: "USB-Platte" };

// ---------- ZFS pools ----------
const ZSTATE = { ONLINE: ["In Ordnung", "green"], DEGRADED: ["Eingeschränkt", "amber"], FAULTED: ["Ausgefallen", "rose"], UNAVAIL: ["Fehlt", "rose"],
  REMOVED: ["Entfernt", "rose"], OFFLINE: ["Offline", "amber"], SUSPENDED: ["Angehalten", "rose"], AVAIL: ["Ersatz bereit", "green"], INUSE: ["Ersatz im Einsatz", "amber"] };
const zstatePill = (s) => { const [l, t] = ZSTATE[s] || [s || "—", ""]; return pill(l, t, true); };
const zdevName = (n) => n.replace(/^\/dev\/disk\/by-id\//, "");
const zpoolKey = (z) => z.host + (z.source.startsWith("pve:") ? " (Proxmox VE)" : "");

// zscanLine: the running scrub/resilver with its progress, or when the last scrub ran.
function zscanLine(z) {
  const s = z.scan || {};
  if (s.running) {
    const what = s.kind === "resilver" ? "Resilver läuft – ZFS kopiert die Daten auf die neue Platte" : "Scrub läuft – ZFS prüft alle Daten";
    const known = s.percent > 0;
    const rest = known ? `${String(s.percent).replace(".", ",")} %${s.eta ? ` · noch ${esc(s.eta)}` : ""}` : "liest den Pool erst ein";
    return `<div class="zscan"><div class="flex small"><span class="grow">${esc(what)}${s.paused ? " (pausiert)" : ""}</span><b class="mono">${rest}</b></div>
      <div class="pbar ${known ? "" : "indet"}"><span style="${known ? `width:${s.percent}%` : ""}"></span></div></div>`;
  }
  const parts = [];
  if (z.last_scrub) parts.push(`Letzter Scrub: ${fmtTime(z.last_scrub, true)}`);
  else parts.push("Noch kein Scrub gesehen");
  if (s.kind === "resilver" && s.done_at) parts.push(`Resilver fertig: ${fmtTime(s.done_at, true)}${s.errors ? `, ${s.errors} Fehler` : ""}`);
  return `<div class="zscan small muted">${parts.map(esc).join(" · ")}</div>`;
}

function zpoolBlock(z, admin) {
  const rows = z.devices.map((d) => {
    const pad = `style="padding-left:${d.depth * 18}px"`;
    if (!d.leaf) {
      return `<tr class="zgroup"><td data-l="Gerät"><div ${pad}><span class="t-main">${esc(d.name)}</span></div></td><td data-l="Zustand">${zstatePill(d.state)}</td><td data-l="Fehler"></td><td class="act"></td></tr>`;
    }
    const guid = /^\d{6,}$/.test(d.name);
    const where = d.present ? esc(d.disk) : "nicht angeschlossen";
    const notes = [];
    if (d.msg) notes.push(esc(d.msg.replace(/^was /, "war ").replace("/dev/disk/by-id/", "")));
    if (d.in_replace) notes.push("wird gerade ersetzt");
    if (d.smart === "error" && d.state === "ONLINE") notes.push("SMART: bald tauschen");
    const errs = d.read + d.write + d.cksum;
    return `<tr class="${d.present ? "" : "dim"}"><td data-l="Gerät"><div ${pad}>
        <div class="t-main">${esc(d.label || (guid ? "Fehlende Platte" : zdevName(d.name)))}</div>
        <div class="t-sub mono">${where}${d.serial ? " · " + esc(d.serial) : ""}${d.size ? " · " + esc(fmtBytes(d.size)) : ""}</div>
        ${d.label || guid ? `<div class="t-sub mono zdev">${esc(guid ? "GUID " + d.name : zdevName(d.name))}</div>` : ""}</div></td>
      <td data-l="Zustand">${zstatePill(d.state)}${notes.map((n) => `<div class="t-sub">${n}</div>`).join("")}</td>
      <td data-l="Fehler" class="mono nowrap ${errs ? "bad" : "muted"}" title="Lesen / Schreiben / Prüfsumme">${d.read} / ${d.write} / ${d.cksum}</td>
      <td class="act">${admin && d.replace ? `<button class="btn gray sm" type="button" data-zreplace="${esc(d.name)}" data-pool="${esc(z.id)}">${icon("refresh")} Platte tauschen</button>` : ""}</td></tr>`;
  }).join("");
  const probs = z.problems.map((p) => `<div class="${z.status === "error" ? "bad" : "warnc"} small">${esc(p)}</div>`).join("");
  return `<div class="zpool"><div class="zpool-head"><div class="grow"><div class="t-main">ZFS-Pool ${esc(z.name)}</div>
      <div class="t-sub">${esc(fmtBytes(z.alloc))} von ${esc(fmtBytes(z.size))} belegt</div></div>${zstatePill(z.health)}</div>
    ${probs ? `<div class="zprobs">${probs}</div>` : ""}${zscanLine(z)}
    <div class="table-wrap"><table class="resp zpool-table"><thead><tr><th>Gerät</th><th>Zustand</th><th title="Lesen / Schreiben / Prüfsumme">Fehler L / S / P</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// zreplaceDialog guides through replacing a disk of a pool: identify the old disk by its serial
// number, pick the new one, clear it if needed and copy the command for the shell.
async function zreplaceDialog(poolID, dev, onDone) {
  let info;
  try { info = await GET(`/api/health/replace?pool=${enc(poolID)}&dev=${enc(dev)}`); }
  catch (e) { toast(e.message, "error"); return; }
  const d = openDialog(`<div data-body></div>`, "wide");
  let pick = "";
  const draw = () => {
    const o = info.old;
    const cands = info.candidates;
    if (!cands.some((c) => c.name === pick && !c.too_small)) pick = (cands.find((c) => !c.too_small) || {}).name || "";
    const c = cands.find((x) => x.name === pick);
    const host = info.local ? `${location.hostname}:8007` : info.address;
    const shell = info.kind === "pbs" ? "Proxmox Backup Server: Administration → Shell" : `Proxmox VE: Knoten ${esc(info.host)} → Shell`;
    const candList = cands.length ? `<div class="pick-list zcands">${cands.map((x) => `<label class="check"><input type="radio" name="zc" value="${esc(x.name)}" ${x.name === pick ? "checked" : ""} ${x.too_small ? "disabled" : ""}>
        <span class="ct"><span><b>${esc(x.label)}</b> · Seriennummer <b class="mono">${esc(x.serial || "—")}</b></span>
        <small class="mono">${esc(x.name)} · ${esc(fmtBytes(x.size))}</small>
        <small>${x.too_small ? `<span class="bad">zu klein – die alte Platte hat ${esc(fmtBytes(o.size))}</span>` : x.empty ? "leer" : `<span class="warnc">enthält noch ${esc(x.content)}</span>`}${x.stable ? "" : " · ohne WWN: der Befehl nennt sie /dev/" + esc(x.name) + " – dieser Name kann sich nach einem Neustart ändern"}</small></span></label>`).join("")}</div>`
      : `<p class="small muted">Keine freie Platte gefunden. Die neue Platte einbauen bzw. anschließen und dann „Neu suchen“.</p>`;
    const steps = [];
    steps.push(`<div><b>Alte Platte finden</b>
      <p class="small">${esc(o.label || "Unbekannte Platte")} mit der Seriennummer <b class="mono">${esc(o.serial || "unbekannt")}</b>${o.present ? ` – steckt gerade als ${esc(o.disk)}` : " – ist nicht mehr angeschlossen"}. Die Seriennummer steht auf dem Etikett der Platte; sdX-Namen ändern sich nach einem Neustart.</p>
      ${info.offline ? `<p class="small">Hat der Server einen freien Anschluss, die neue Platte zusätzlich einbauen – ZFS liest beim Tausch dann noch von der alten, das ist sicherer. Sonst die alte erst aus dem Pool nehmen und dann ausbauen:</p>${codeBlock(info.offline)}` : ""}</div>`);
    steps.push(`<div><div class="flex"><b>Neue Platte wählen</b><button class="link-btn small" type="button" data-rescan>Neu suchen</button></div>${candList}</div>`);
    if (c && !c.empty) {
      steps.push(`<div><b>Neue Platte leeren</b>
        <p class="small">Auf ${esc(c.label)} (${esc(c.serial)}) liegen noch ${esc(c.content)}. ZFS nimmt die Platte so nicht. Beim Leeren geht alles darauf verloren.</p>
        ${info.can_wipe ? `<div class="flex"><button class="btn red sm" type="button" data-wipe>${icon("trash")} Platte leeren</button><span class="small muted">oder in der Shell:</span></div>` : `<p class="small">In der Shell:</p>`}
        ${codeBlock(c.wipe)}</div>`);
    }
    steps.push(`<div><b>Tauschen</b>
      <p class="small">Den Befehl in der Shell ausführen – ${shell}${host ? ` (<a href="https://${esc(host)}" target="_blank" rel="noopener">Oberfläche öffnen</a>)` : ""}.</p>
      ${c ? (c.empty ? codeBlock(c.command) : `<p class="small muted">Erst nach dem Leeren.</p>`) : `<p class="small muted">Erst eine neue Platte wählen.</p>`}</div>`);
    steps.push(`<div><b>Warten und prüfen</b>
      <p class="small">ZFS kopiert jetzt alles auf die neue Platte (Resilver) – das dauert Stunden. Den Fortschritt zeigt diese Seite; ist er fertig, meldet die Appliance „ZFS-Pool wieder vollständig“. Dann einmal alles prüfen lassen:</p>${codeBlock(info.scrub)}</div>`);
    qs("[data-body]", d).innerHTML = `${dlgHead({ ic: "disk", title: `Platte tauschen – ${esc(info.pool)}`, text: `${esc(info.host)}. Proxmox bietet den Tausch nicht über seine Schnittstelle an: die Appliance sucht die Platten heraus, der Befehl läuft in der Shell.` })}
      <div class="dlg-body">${info.resilver ? callout("blue", "Es läuft schon ein Resilver", "Ein Tausch jetzt startet ihn neu – sinnvoll, wenn er auf eine Platte läuft, die raus soll.") : ""}<ol class="steps zsteps">${steps.map((s) => `<li>${s}</li>`).join("")}</ol></div>
      <div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" data-close>Fertig</button></div>`;
    qs("[data-close]", d).onclick = () => d.close();
    bindCopy(d);
    qsa('input[name="zc"]', d).forEach((r) => r.onchange = () => { pick = r.value; draw(); });
    qs("[data-rescan]", d).onclick = (e) => run(e.currentTarget, async () => { info = await GET(`/api/health/replace?pool=${enc(poolID)}&dev=${enc(dev)}`); draw(); });
    const wipe = qs("[data-wipe]", d);
    if (wipe) wipe.onclick = async () => {
      const token = await askPassword({ title: "Platte leeren", text: `${esc(c.label)} · Seriennummer <b>${esc(c.serial)}</b> (${esc(c.name)}): alles darauf geht verloren.`, button: "Leeren" });
      if (!token) return;
      await run(qs("[data-wipe]", d), async () => {
        info = await POST("/api/health/replace/wipe", { pool: poolID, dev, disk: c.name, serial: c.serial }, confirmHeader(token));
        draw();
      }, "Platte geleert.");
    };
  };
  draw();
  d.addEventListener("close", () => onDone && onDone());
}
const fmtYears = (h) => h < 0 ? "—" : h < 8766 ? `${Math.round(h / 730)} Monate` : `${(h / 8766).toFixed(1).replace(".", ",")} Jahre`;

// healthLine is the short health of a rotation or archive disk.
function healthLine(h) {
  if (!h) return "";
  const [l, t] = HEALTH[h.status] || HEALTH.unknown;
  const what = h.status === "unknown" ? esc(h.note || "keine SMART-Werte") : (h.problems || []).length ? `<span class="${h.status === "error" ? "bad" : ""}">${esc(h.problems.join(" "))}</span>` : "keine Fehler";
  return `<tr><td>Zustand</td><td>${pill(l, t)} <span class="small">${what}</span><div class="t-sub">SMART geprüft ${esc(fmtAgo(h.last_check))}${h.hours > 0 ? ` · ${fmtYears(h.hours)} in Betrieb` : ""}</div></td></tr>`;
}

// healthCell is the short health of a rotation disk in its table row.
function healthCell(h) {
  if (!h) return '<span class="muted small">noch nicht geprüft</span>';
  const [l, t] = HEALTH[h.status] || HEALTH.unknown;
  const sub = h.status === "warning" || h.status === "error" ? (h.problems || [])[0] || "" : h.hours > 0 ? `${fmtYears(h.hours)} in Betrieb` : h.note || "";
  return `${pill(l, t)}${sub ? `<div class="t-sub ${h.status === "error" ? "bad" : h.status === "warning" ? "warnc" : ""}">${esc(sub)}</div>` : ""}`;
}

PAGES["/festplatten"] = async (el, token) => {
  let showAll = false;
  try { showAll = localStorage.getItem("pk95pb-disks-all") === "1"; } catch (e) { /* ignore */ }
  let last = [], lastMap = null, watch = { internal: true, usb: true }, lastPools = [];
  const admin = can("admin");
  const watchDialog = () => formDialog({ title: "Festplatten überwachen", ic: "cog", button: "Speichern",
    text: "Was hier aus ist, prüft die Appliance nicht mehr und meldet dazu nichts – sinnvoll, wenn ein anderes Monitoring (z. B. Checkmk oder Zabbix) die Platten schon im Blick hat.",
    fields: [
      { name: "internal", label: "Eingebaute Platten überwachen", type: "checkbox", value: watch.internal, wide: true, hint: "Platten der Backup-Server und der Proxmox-VE-Knoten unter dieser Appliance – täglich." },
      { name: "usb", label: "USB-Platten überwachen", type: "checkbox", value: watch.usb, wide: true, hint: "Wechsel- und Archiv-Platten und alles, was per USB angeschlossen ist – gleich nach dem Einstecken und täglich." },
    ],
    submit: async (v) => {
      const r = await PUT("/api/health/watch", { internal: !!v.internal, usb: !!v.usb });
      draw(r.disks, r.map, r.watch, r.pools);
      toast(v.internal || v.usb ? "Überwachung gespeichert." : "Festplatten-Überwachung ausgeschaltet.");
    } });
  const draw = (all, map, w, pl) => {
    if (token !== pageToken) return;
    last = all;
    if (map) lastMap = map;
    if (w) watch = w;
    if (pl) lastPools = pl;
    const watchBtn = admin ? `<button class="btn gray" type="button" data-watch>${icon("cog")} Überwachung</button>` : "";
    if (!watch.internal && !watch.usb) {
      el.innerHTML = pageHead("Festplatten", "SMART-Werte der Platten, auf denen die Sicherungen liegen.", watchBtn) +
        `<div class="panel">${empty("Festplatten-Überwachung ausgeschaltet", "Die Appliance liest keine SMART-Werte und meldet nichts zu den Platten – das übernimmt ein anderes Monitoring." + (admin ? "" : " Einschalten kann ein Administrator."), "", "heart")}</div>`;
      if (admin) qs("[data-watch]", el).onclick = watchDialog;
      return;
    }
    const off = !watch.internal ? "Eingebaute Platten (Backup-Server, Proxmox-VE-Knoten)" : !watch.usb ? "USB-Platten (Wechsel- und Archiv-Platten)" : "";
    // Only what matters for the backup: real disks of the backup servers, USB disks and the
    // disks of a Proxmox VE node under this appliance. Virtual disks have no values of their own.
    const hidden = all.filter((d) => !d.relevant).length;
    const disks = showAll ? all : all.filter((d) => d.relevant);
    const n = (st) => disks.filter((d) => d.status === st && d.relevant).length;
    const groups = new Map();
    for (const d of disks) {
      const k = d.host + (d.source.startsWith("pve:") ? " (Proxmox VE)" : "");
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(d);
    }
    // ZFS pools sit with the disks of their server; one with a problem always shows
    const pools = new Map();
    for (const z of lastPools) {
      const k = zpoolKey(z);
      if (!groups.has(k) && z.status === "ok" && !showAll) continue;
      if (!groups.has(k)) groups.set(k, []);
      if (!pools.has(k)) pools.set(k, []);
      pools.get(k).push(z);
    }
    const badPools = lastPools.filter((z) => z.status === "error");
    const inPool = new Map();
    for (const z of lastPools) for (const dv of z.devices) if (dv.disk_id) inPool.set(dv.disk_id, z.name);
    const state1 = (d) => {
      if (d.status === "unknown") return `<span class="muted small">${esc(d.note || "Keine SMART-Werte")}</span>`;
      const p = (d.problems || []).map((x) => `<div class="${d.status === "error" ? "bad" : "warnc"} small">${esc(x)}</div>`).join("");
      const s = d.smart || {};
      const facts = [s.reallocated >= 0 ? `${s.reallocated} ersetzte Sektoren` : "", s.wearout >= 0 ? `Lebensdauer ${s.wearout} %` : ""].filter(Boolean).join(" · ");
      return p || `<span class="small">Keine Fehler</span>${facts ? `<div class="t-sub">${esc(facts)}</div>` : ""}${d.info ? `<div class="t-sub">${esc(d.info)}</div>` : ""}`;
    };
    const row = (d) => {
      const [l, t] = HEALTH[d.status] || HEALTH.unknown;
      const s = d.smart || {};
      return `<tr class="${d.present ? "" : "dim"}">
        <td data-l="Zustand">${pill(l, t, true)}${d.present ? "" : `<div class="t-sub">nicht angeschlossen</div>`}${d.relevant ? "" : `<div class="t-sub">ohne Bezug zur Sicherung, keine Meldungen</div>`}</td>
        <td data-l="Platte"><div class="t-main">${esc(d.label)}</div><div class="t-sub mono">${esc(d.disk.replace("/dev/", ""))} · ${esc(fmtBytes(d.size))}${d.serial ? " · " + esc(d.serial) : ""}</div></td>
        <td data-l="Verwendung"><span class="small">${esc(d.use || (inPool.has(d.id) ? "ZFS-Pool " + inPool.get(d.id) : "") || (d.virtual ? "Virtuelle Platte" : DISK_KIND[d.type] || d.type || "—"))}</span></td>
        <td data-l="Befund">${state1(d)}</td>
        <td data-l="In Betrieb" class="nowrap">${s.power_on_hours >= 0 ? esc(fmtYears(s.power_on_hours)) + `<div class="t-sub">${s.power_on_hours.toLocaleString("de-DE")} Std.</div>` : "—"}</td>
        <td data-l="Temperatur" class="nowrap">${s.temperature >= 0 ? `<span class="${s.temperature >= 60 ? "bad" : ""}">${s.temperature} °C</span>` : "—"}</td>
        <td data-l="Geprüft" class="nowrap small">${d.virtual ? "—" : esc(fmtAgo(d.last_check))}${d.present ? "" : `<div class="t-sub">gesehen ${esc(fmtAgo(d.last_seen))}</div>`}</td>
        <td class="act">${d.present ? "" : `<button class="ib red" type="button" title="Aus der Liste entfernen" aria-label="Aus der Liste entfernen" data-forget="${esc(d.id)}">${icon("trash")}</button>`}</td></tr>`;
    };
    const bad = n("error"), warn = n("warning");
    const order = [...groups.keys()].sort((a, b) => (a.includes("(Proxmox VE)") - b.includes("(Proxmox VE)")) || a.localeCompare(b, "de"));
    el.innerHTML = pageHead("Festplatten", "SMART-Werte der Platten, auf denen die Sicherungen liegen: Backup-Server, Wechsel- und Archiv-Platten und die Platten der Proxmox-VE-Knoten unter dieser Appliance. Geprüft wird täglich und gleich nach dem Einstecken.",
      `${hidden ? `<label class="check"><input type="checkbox" data-all ${showAll ? "checked" : ""}><span>Alle Platten (${hidden} weitere)</span></label>` : ""}<button class="btn gray" type="button" data-check>${icon("refresh")} Jetzt prüfen</button>${watchBtn}`) +
      (off ? `<p class="small muted watch-off">${icon("info", "sm")}<span>${esc(off)} überwacht die Appliance nicht – das übernimmt ein anderes Monitoring.${admin ? ` <button class="link-btn small" type="button" data-watch>ändern</button>` : ""}</span></p>` : "") +
      badPools.map((z) => callout("red", `ZFS-Pool ${z.name} auf ${z.host}: ${ZSTATE[z.health]?.[0] || z.health}`, esc(z.problems.join(" ")) + " Fällt jetzt noch eine Platte aus, sind die Daten verloren." + (admin && z.devices.some((d) => d.replace) ? " „Platte tauschen“ unten am Pool führt Schritt für Schritt durch den Tausch." : ""))).join("") +
      (bad ? callout("red", `${bad} ${bad === 1 ? "Platte sollte" : "Platten sollten"} bald ersetzt werden`, "Unlesbare oder schwebende Sektoren, neue Lesefehler einer SSD bzw. ein nicht bestandener Selbsttest: Die Platte kann jederzeit ausfallen. Liegt eine Wechselplatte darauf, aus dem Satz nehmen und eine neue hinzufügen.") : "") +
      (!bad && warn ? callout("yellow", `${warn} ${warn === 1 ? "Platte zeigt" : "Platten zeigen"} erste Verschleißspuren`, "Noch kein Grund zur Sorge, aber im Blick behalten. Wächst die Zahl der ersetzten Sektoren oder der Lesefehler, kommt eine neue Meldung.") : "") +
      (groups.size ? order.map((host) => [host, groups.get(host)]).map(([host, list]) => `<div class="panel flush"><div class="panel-head"><div class="panel-title">${esc(host)}</div><span class="muted small">${list.length} ${list.length === 1 ? "Platte" : "Platten"}${pools.get(host) ? ` · ${pools.get(host).length} ${pools.get(host).length === 1 ? "ZFS-Pool" : "ZFS-Pools"}` : ""}</span></div>
        ${list.length ? `<div class="table-wrap"><table class="resp health-table"><thead><tr><th>Zustand</th><th>Platte</th><th>Verwendung</th><th>Befund</th><th>In Betrieb</th><th>Temp.</th><th>Geprüft</th><th></th></tr></thead><tbody>${list.map(row).join("")}</tbody></table></div>` : ""}
        ${(pools.get(host) || []).map((z) => zpoolBlock(z, admin)).join("")}</div>`).join("") :
        `<div class="panel">${empty("Noch keine Platte geprüft", "Die erste Prüfung läuft wenige Minuten nach dem Start. Mit „Jetzt prüfen“ geht es sofort.", "", "heart")}</div>`) +
      `<p class="muted small" style="margin:16px 29px">Virtuelle Platten haben keine SMART-Werte – die echten Platten darunter findet und prüft die Appliance über Proxmox VE (Recht Sys.Audit): bei ihrer eigenen VM und bei Backup-Servern, die als VM laufen. Andere Platten der Knoten erscheinen nur unter „Alle Platten“ und lösen keine Meldung aus. Manche USB-Gehäuse geben keine Werte weiter.</p>` +
      (lastMap && lastMap.lines.length ? `<details class="panel diskmap"><summary>So wurden die Platten unter den Sicherungen gefunden${lastMap.at ? ` <span class="muted small">(${esc(fmtAgo(lastMap.at))})</span>` : ""}</summary>
        <ul>${lastMap.lines.map((l) => `<li class="${/keine|nicht|unbekannt/.test(l) ? "warnc" : ""}">${esc(l)}</li>`).join("")}</ul>${lastMap.found ? "" : `<p class="small">Ohne gefundene VM zählen alle Platten der Knoten.</p>`}</details>` : "");
    const cb = qs("[data-all]", el);
    if (cb) cb.onchange = () => { showAll = cb.checked; try { localStorage.setItem("pk95pb-disks-all", showAll ? "1" : "0"); } catch (e) { /* ignore */ } draw(last); };
    const det = qs(".diskmap", el);
    if (det) { det.open = !!draw.mapOpen; det.ontoggle = () => { draw.mapOpen = det.open; }; }
    qs("[data-check]", el).onclick = (e) => run(e.currentTarget, async () => { const r = await POST("/api/health/check"); draw(r.disks, r.map, r.watch, r.pools); }, "Alle Platten geprüft.");
    qsa("[data-forget]", el).forEach((b) => b.onclick = () => run(b, async () => { await DEL("/api/health?id=" + enc(b.dataset.forget)); const r = await GET("/api/health"); draw(r.disks, r.map, r.watch, r.pools); }));
    qsa("[data-zreplace]", el).forEach((b) => b.onclick = () => zreplaceDialog(b.dataset.pool, b.dataset.zreplace, load));
    qsa("[data-watch]", el).forEach((b) => b.onclick = watchDialog);
  };
  el.innerHTML = pageHead("Festplatten", "Lade …");
  const load = async () => { const r = await GET("/api/health"); draw(r.disks, r.map, r.watch, r.pools); };
  await load();
  every(60000, token, load);
};

// ---------- Verschlüsselung, Löschschutz ----------
PAGES["/verschluesselung"] = async (el) => {
  el.innerHTML = pageHead("Verschlüsselung") + `<div class="settings-body" data-tab></div>`;
  await SET_PAGES.verschluesselung(qs("[data-tab]", el));
};
PAGES["/loeschschutz"] = async (el) => {
  el.innerHTML = pageHead("Löschschutz") + `<div class="settings-body" data-tab></div>`;
  await SET_PAGES.loeschschutz(qs("[data-tab]", el));
};

// ---------- Einstellungen ----------
const SET_TABS = [
  ["sicherung", "Sicherung der Appliance", "archive"], ["aktualisierung", "Aktualisierung", "download"],
  ["zugriff", "Zugriff", "globe"], ["api", "API-Zugriff", "link"], ["system", "System", "server"], ["konten", "Konten", "user"], ["protokoll", "Protokoll", "list"], ["konto", "Mein Konto", "key"],
];

PAGES["/einstellungen"] = async (el) => {
  const tab = location.pathname.replace(/^\/einstellungen\/?/, "").split("/")[0];
  const tabs = state.role === "admin" ? SET_TABS : SET_TABS.filter((t) => t[0] === "konto");
  const cur = tabs.find((t) => t[0] === tab) || tabs[0];
  const head = pageHead("Einstellungen") + `<nav class="tabbar" aria-label="Bereiche der Einstellungen">${tabs.map(([k, l, ic]) =>
    `<a href="/einstellungen${k ? "/" + k : ""}" data-go ${k === cur[0] ? 'aria-current="page"' : ""}>${icon(ic)}<span>${esc(l)}</span>${k === "aktualisierung" ? '<span class="tab-dot" data-update-dot hidden></span>' : ""}</a>`).join("")}</nav>`;
  el.innerHTML = head + `<div class="settings-body" data-tab></div>`;
  GET("/api/update").then((u) => { const d = qs("[data-update-dot]", el); if (d && u.available) d.hidden = false; }).catch(() => {});
  const on = qs('.tabbar [aria-current="page"]', el);
  if (on) on.scrollIntoView({ block: "nearest", inline: "center" });
  const box = qs("[data-tab]", el);
  await SET_PAGES[cur[0]](box);
};

const SET_PAGES = {};
const NOTIFY_PAGES = {};

// notifyFailures warns about channels whose last message did not go out.
const notifyFailures = (list) => (list || []).map((f) => callout("red", `${f.label}: Benachrichtigungen kommen nicht an`,
  `${esc(f.error)}<br>${f.count === 1 ? `1 Fehlversuch ${fmtAgo(f.last)}` : `${f.count} Fehlversuche, der erste ${fmtAgo(f.since)}, der letzte ${fmtAgo(f.last)}`}<br>Nach dem Beheben eine Testnachricht schicken – klappt sie, verschwindet dieser Hinweis von selbst. Oder als behoben markieren: Schlägt der Versand weiter fehl, kommt der Hinweis mit der nächsten Nachricht zurück.`,
  can("admin") ? `<button type="button" class="btn gray sm" data-nfail-clear="${esc(f.channel)}">${icon("check")} Als behoben markieren</button>` : "", "mb16")).join("");

NOTIFY_PAGES[""] = async (box) => {
  const set = await GET("/api/settings");
  const n = set.notify;
  box.innerHTML = `<form class="settings-cols" data-notify novalidate>
    <div class="settings-main">
      <div data-nfail>${notifyFailures(set.notify_failures)}</div>
      <div class="form-error" hidden></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">E-Mail</div></div><div class="form-grid">
        ${field({ name: "mail_enabled", label: "Per E-Mail benachrichtigen", type: "checkbox", value: n.mail_enabled, wide: true })}
        ${field({ name: "smtp_host", label: "SMTP-Server", value: n.smtp_host, mono: true, placeholder: "smtp.example.org" })}
        ${field({ name: "smtp_port", label: "Port", type: "number", value: n.smtp_port })}
        ${field({ name: "smtp_security", label: "Verschlüsselung", type: "select", value: n.smtp_security, options: [["starttls", "STARTTLS (587)"], ["tls", "TLS (465)"], ["none", "keine"]], hint: "„keine“ nur für interne Mailserver ohne Verschlüsselung: Benutzer und Passwort gehen dann lesbar durchs Netz." })}
        ${field({ name: "smtp_user", label: "Benutzer", value: n.smtp_user })}
        ${field({ name: "smtp_password", label: "Passwort", type: "password", placeholder: set.has_smtp_password ? "unverändert" : "" })}
        ${field({ name: "mail_from", label: "Absender", value: n.mail_from, placeholder: "backup@example.org" })}
        ${field({ type: "html", name: "mail_to_hint", wide: true, html: `<div class="hint">Die Empfänger – und was jeder bekommt – trägst du unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> ein.</div>` })}
        ${field({ name: "mail_links", label: "Knopf „Details ansehen“ in Mails", type: "checkbox", value: n.mail_links, wide: true, hint: "Nur einschalten, wenn die Empfänger sich an der Appliance anmelden können. Kunden ohne Zugang bekommen alles in der Mail: Details, Screenshots und den Bericht als Anhang." })}
      </div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Telegram</div></div><div class="form-grid">
        ${field({ name: "telegram_enabled", label: "Per Telegram benachrichtigen", type: "checkbox", value: n.telegram_enabled, wide: true, hint: "Bot bei @BotFather anlegen (/newbot), dem Bot eine Nachricht schreiben oder ihn in die Gruppe aufnehmen – dann „Chat-ID ermitteln“." })}
        ${field({ name: "telegram_token", label: "Bot-Token", type: "password", mono: true, placeholder: set.has_telegram_token ? "unverändert" : "123456789:AA…", wide: true })}
        ${field({ name: "telegram_chat", label: "Chat-ID", value: n.telegram_chat, mono: true, placeholder: "z. B. 123456789 oder -100…", button: "Chat-ID ermitteln", wide: true, hint: "Person, Gruppe oder Kanal (@kanalname). Gruppen-IDs beginnen mit einem Minus." })}
        ${field({ type: "html", name: "telegram_found", wide: true, html: `<div data-tg-chats></div>` })}
        ${field({ name: "telegram_files", label: "Screenshots und Berichte mitschicken", type: "checkbox", value: n.telegram_files, wide: true, hint: "Bei Restore-Tests: die Bildschirmfotos als Bilder und den Bericht als Datei." })}
      </div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Push (ntfy, Gotify, Webhook)</div></div><div class="form-grid">
        ${field({ name: "hook_enabled", label: "Per Push benachrichtigen", type: "checkbox", value: n.hook_enabled, wide: true })}
        ${field({ name: "hook_kind", label: "Art", type: "select", value: n.hook_kind, options: [["ntfy", "ntfy"], ["gotify", "Gotify"], ["json", "Webhook (JSON)"]] })}
        ${field({ name: "hook_token", label: "Token (optional)", type: "password", placeholder: set.has_hook_token ? "unverändert" : "" })}
        ${field({ name: "hook_url", label: "URL", value: n.hook_url, mono: true, placeholder: "https://ntfy.sh/mein-thema", wide: true })}
      </div></div>
      <div class="flex"><button class="btn" type="submit">Speichern</button><span class="small muted">Wer welche Meldungen bekommt, stellst du unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> ein.</span></div>
    </div>
    <div class="settings-side">
      <div class="panel"><div class="panel-head"><div class="panel-title">Testen</div></div>
        <p class="panel-intro">Schickt eine Nachricht über alle eingeschalteten Wege – mit den Angaben im Formular, auch ungespeichert.</p>
        ${field({ name: "test_to", label: "An andere Adresse (optional)", type: "email", placeholder: "du@example.org", hint: "Dann geht nur die Testmail an diese Adresse – ohne Telegram und Push. Wird nicht gespeichert." })}
        <select data-test-status aria-label="Art der Testnachricht"><option value="ok">Erfolg</option><option value="warning">Warnung</option><option value="error">Fehler</option><option value="usb">USB fertig</option><option value="restoretest">Restore-Test (mit Bildern und Bericht)</option></select>
        <div class="flex mt"><button class="btn gray" type="button" data-test>${icon("bell")} Testnachricht senden</button></div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">So sieht die Mail aus</div></div>
        <p class="panel-intro">Grün bei Erfolg, Gelb bei Warnungen, Rot bei Fehlern – jeweils mit der Liste der gesicherten VMs und Container.</p>
        <div class="preview-links">
          <a href="/api/settings/preview?status=ok" target="_blank" rel="noopener"><span class="dot green"></span> Erfolg</a>
          <a href="/api/settings/preview?status=warning" target="_blank" rel="noopener"><span class="dot amber"></span> Warnung</a>
          <a href="/api/settings/preview?status=error" target="_blank" rel="noopener"><span class="dot rose"></span> Fehler</a>
          <a href="/api/settings/preview?status=usb" target="_blank" rel="noopener"><span class="dot green"></span> USB fertig</a>
          <a href="/api/settings/preview?status=restoretest" target="_blank" rel="noopener"><span class="dot green"></span> Restore-Test</a></div></div>
    </div></form>`;
  const nf = qs("[data-notify]", box);
  const nv = () => { const v = formValues(nf); delete v.test_to; v.smtp_port = Number(v.smtp_port) || 587; return { notify: v }; };
  nf.onsubmit = async (e) => { e.preventDefault(); try { showErrors(nf, null); await PUT("/api/settings", nv()); toast("Gespeichert."); } catch (err) { showErrors(nf, err); } };
  const tgBtn = qs('[data-fbtn="telegram_chat"]', box), tgBox = qs("[data-tg-chats]", box);
  tgBtn.onclick = () => run(tgBtn, async () => {
    showErrors(nf, null);
    tgBox.innerHTML = "";
    let r;
    try { r = await POST("/api/settings/telegram/chats", { token: qs('[name="telegram_token"]', nf).value }); }
    catch (err) { showErrors(nf, err); return; }
    const set1 = (c) => { qs('[name="telegram_chat"]', nf).value = String(c.id); qs('[name="telegram_enabled"]', nf).checked = true; tgBox.innerHTML = ""; toast(`Chat „${c.title || c.id}“ übernommen – jetzt speichern.`); };
    if (!r.chats.length) {
      tgBox.innerHTML = callout("yellow", "Noch keine Nachricht an den Bot", "Schreib dem Bot in Telegram etwas (z. B. /start). Für eine Gruppe: Bot hinzufügen und dort eine Nachricht schreiben. Dann noch einmal „Chat-ID ermitteln“.");
      return;
    }
    if (r.chats.length === 1) { set1(r.chats[0]); return; }
    const kind = { private: "Person", group: "Gruppe", supergroup: "Gruppe", channel: "Kanal" };
    tgBox.innerHTML = `<div class="fl">Welcher Chat?</div><div class="radio-cards">${r.chats.map((c, i) => `<label class="radio-card"><input type="radio" name="tg_pick" value="${i}"><span><b>${esc(c.title || String(c.id))}</b><small>${esc(kind[c.type] || c.type)} · <span class="mono">${c.id}</span></small></span></label>`).join("")}</div>`;
    qsa('[name="tg_pick"]', tgBox).forEach((x) => x.onchange = () => set1(r.chats[+x.value]));
  });
  qs("[data-test]", box).onclick = (e) => run(e.currentTarget, async () => { showErrors(nf, null); try { const to = qs("[name=test_to]", nf).value.trim(); const res = await POST("/api/settings/test?status=" + qs("[data-test-status]", box).value + (to ? "&to=" + encodeURIComponent(to) : ""), nv()); qs("[data-nfail]", nf).innerHTML = notifyFailures(res.notify_failures); toast(to ? "Testmail an " + to + " verschickt." : "Testnachricht verschickt."); } catch (err) { showErrors(nf, err); } });
  qs("[data-nfail]", nf).onclick = (e) => {
    const btn = e.target.closest("[data-nfail-clear]");
    if (btn) run(btn, async () => { const res = await DEL("/api/settings/notify-failures/" + enc(btn.dataset.nfailClear)); qs("[data-nfail]", nf).innerHTML = notifyFailures(res.notify_failures); }, "Als behoben markiert.");
  };
  qs("[name=test_to]", nf).onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); qs("[data-test]", box).click(); } };
};

// Which kind of message goes to whom: one row per recipient (each mail address, Telegram, Push)
// with what it gets; a dialog sets it for one recipient. Each address is stored as
// "mail:<address>"; until it has its own choice it shows that of the e-mail channel.
NOTIFY_PAGES.auswahl = async (box) => {
  const set = await GET("/api/settings");
  const n = set.notify, cats = set.categories || [];
  const prefs = { ...(n.channels || {}) };
  let addrs = (n.mail_to || "").split(",").map((a) => a.trim()).filter(Boolean);
  const mailKey = (a) => "mail:" + a.toLowerCase();
  const recipList = () => [
    ...addrs.map((a) => ({ key: mailKey(a), kind: "E-Mail", name: a, addr: a, ic: "bell", on: n.mail_enabled })),
    ...(n.telegram_enabled || n.telegram_chat ? [{ key: "telegram", kind: "Telegram", name: "Telegram", ic: "signal", on: n.telegram_enabled }] : []),
    ...(n.hook_enabled || n.hook_url ? [{ key: "hook", kind: "Push", name: "Push", ic: "globe", on: n.hook_enabled }] : []),
  ];
  let recips = recipList();
  const prefsOf = (k) => prefs[k] || (k.startsWith("mail:") ? prefs.mail : null) || {};
  const LEVELS = [["all", "Alles"], ["problems", "Ab Warnung"], ["errors", "Nur Fehler"], ["off", "Aus"]];
  const LV_RANK = { all: 0, problems: 1, errors: 2, off: 3 };
  const SEV_LV = { info: "all", warning: "problems", critical: "errors" };
  let std = n.min_severity || "warning";
  // level is what a recipient really gets of a category. The server applies the level of the
  // category and the lowest severity (own, else the default) together, the stricter wins; the
  // dialog saves severity "info" with a level for every category, so there the levels alone decide.
  // The monthly report ignores the severity.
  const level = (k, cat) => {
    const p = prefsOf(k);
    const own = (p.levels || {})[cat] || ((p.off || []).includes(cat) ? "off" : "all");
    if (cat === "report") return own === "all" ? "all" : "off";
    const min = SEV_LV[p.min_severity || std] || "all";
    return LV_RANK[min] > LV_RANK[own] ? min : own;
  };
  const followsStd = (k) => { const p = prefsOf(k); return !p.min_severity && !Object.keys(p.levels || {}).length && !(p.off || []).length; };
  const save = async () => { await PUT("/api/settings/channels", { channels: prefs, min_severity: std, mail_to: addrs.join(", ") }); };
  const STD = [["info", "Alles – auch Erfolge und „Platte kann gewechselt werden“"], ["warning", "Ab Warnung – Warnungen und Fehler, keine Erfolge"], ["critical", "Nur Fehler"]];

  const draw = () => {
    recips = recipList();
    box.innerHTML = `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">Was wohin</div>
        <div class="muted small">Wer welche Meldungen bekommt – je Bereich <b>Alles</b>, <b>Ab Warnung</b> (Warnungen und Fehler), <b>Nur Fehler</b> oder <b>Aus</b>. Wie verschickt wird (Mailserver, Telegram-Bot, Push), steht unter <a href="/benachrichtigungen" data-go>Kanäle</a>. Testnachrichten gehen immer an alle.</div></div>
        <div class="actions"><button class="btn" type="button" data-add-mail>${icon("plus")} E-Mail-Empfänger hinzufügen</button></div></div>
      ${addrs.length && !n.mail_enabled ? `<div class="flush-pad">${callout("yellow", "E-Mail ist ausgeschaltet", `Die Empfänger bekommen erst etwas, wenn E-Mail unter <a href="/benachrichtigungen" data-go>Kanäle</a> eingerichtet und eingeschaltet ist.`)}</div>` : ""}
      <div class="flush-pad std-sev"><label class="fl" for="std-sev">Standard für neue Empfänger</label>
        <select id="std-sev" data-std>${STD.map(([v, t]) => `<option value="${v}" ${std === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
        <div class="hint">Gilt für jeden Empfänger, bei dem unter „Bearbeiten“ noch nichts eingestellt wurde.</div></div>
      <div class="rows">${addrs.length ? "" : `<div class="row muted">Noch kein E-Mail-Empfänger – oben „E-Mail-Empfänger hinzufügen“.</div>`}${recips.map((r) => {
        const areas = cats.filter((c) => c.key !== "report"); // the report is a switch of its own: on or off
        const line = ([lv, label]) => {
          const list = areas.filter((c) => level(r.key, c.key) === lv).map((c) => c.label);
          if (!list.length) return "";
          const tone = { all: "green", problems: "warning", errors: "error", off: "" }[lv];
          return `<div class="recip-line"><span class="sdot ${tone}"></span><span>${list.length === areas.length ? `<b>${label}</b> in allen Bereichen` : `<b>${label}:</b> ${list.map(esc).join(", ")}`}</span></div>`;
        };
        const report = cats.some((c) => c.key === "report")
          ? `<div class="recip-line"><span class="sdot ${level(r.key, "report") === "all" ? "green" : ""}"></span><span><b>Monatsbericht:</b> ${level(r.key, "report") === "all" ? "ein" : "aus"}</span></div>` : "";
        const meta = [r.key.startsWith("mail:") ? "E-Mail" : "", !r.on ? "unter Kanäle ausgeschaltet" : followsStd(r.key) ? "wie Standard" : ""].filter(Boolean).join(" · ");
        return `<div class="row recip ${r.on ? "" : "dim"}"><span class="recip-ic">${icon(r.ic)}</span>
          <div class="grow"><div class="title"><b class="${r.key.startsWith("mail:") ? "mono" : ""}">${esc(r.name)}</b> <span class="muted small">${esc(meta)}</span></div>
            ${LEVELS.map(line).join("")}${report}</div>
          <div class="row-actions"><button class="btn gray sm" type="button" data-edit="${esc(r.key)}">${icon("pencil")} Bearbeiten</button>${r.addr ? `<button class="ib red" type="button" title="Empfänger entfernen" aria-label="${esc(r.addr)} entfernen" data-del-mail="${esc(r.addr)}">${icon("trash")}</button>` : ""}</div></div>`;
      }).join("")}</div></div>`;
    qsa("[data-edit]", box).forEach((b) => b.onclick = () => edit(recips.find((r) => r.key === b.dataset.edit)));
    qs("[data-std]", box).onchange = (e) => run(null, async () => { std = e.target.value; await save(); draw(); }, "Gespeichert.");
    qs("[data-add-mail]", box).onclick = () => formDialog({
      title: "E-Mail-Empfänger hinzufügen", ic: "plus", button: "Hinzufügen", cls: "",
      text: "Danach legst du fest, welche Meldungen diese Adresse bekommt.",
      fields: [{ name: "addr", label: "E-Mail-Adresse", placeholder: "technik@firma.de", wide: true }],
      submit: async (v) => {
        const a = v.addr.trim();
        if (!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(a)) throw Object.assign(new Error("Bitte eine E-Mail-Adresse angeben."), { fields: { addr: "Bitte eine E-Mail-Adresse angeben." } });
        if (addrs.some((x) => x.toLowerCase() === a.toLowerCase())) throw Object.assign(new Error("Diese Adresse ist schon eingetragen."), { fields: { addr: "Schon eingetragen." } });
        addrs = [...addrs, a];
        prefs[mailKey(a)] = { min_severity: "", levels: {} };
        try { await save(); } catch (e) { addrs = addrs.filter((x) => x !== a); delete prefs[mailKey(a)]; throw e; }
        draw();
        setTimeout(() => edit(recips.find((r) => r.addr === a)), 0);
      },
    });
    qsa("[data-del-mail]", box).forEach((b) => b.onclick = async () => {
      const a = b.dataset.delMail;
      if (!(await confirmDialog({ title: `${a} entfernen?`, text: "Diese Adresse bekommt danach keine Meldungen mehr.", button: "Entfernen" }))) return;
      run(b, async () => { addrs = addrs.filter((x) => x !== a); delete prefs[mailKey(a)]; await save(); draw(); }, "Entfernt.");
    });
  };

  const edit = (r) => {
    const rows = cats.map((c) => `<div class="recip-cat"><div class="grow"><b>${esc(c.label)}</b><div class="t-sub">${esc(c.hint)}</div></div>
      <div class="seg" role="group" aria-label="${esc(c.label)}">${LEVELS.filter(([v]) => c.key !== "report" || v === "all" || v === "off").map(([v, t]) =>
        `<button type="button" data-cat="${esc(c.key)}" data-lv="${v}" aria-pressed="${level(r.key, c.key) === v}">${c.key === "report" && v === "all" ? "Ein" : t}</button>`).join("")}</div></div>`).join("");
    const d = openDialog(`${dlgHead({ ic: r.ic, title: `Was ${esc(r.name)} bekommt`, text: (r.on ? "" : "Dieser Kanal ist unter Kanäle ausgeschaltet – die Auswahl gilt, sobald er eingeschaltet ist. ") + "„Ab Warnung“ heißt Warnungen und Fehler, aber keine Erfolgsmeldungen." })}
      <div class="dlg-body">
        <div class="flex" style="gap:6px"><span class="small muted">Alle auf:</span>${LEVELS.map(([v, t]) => `<button class="btn gray sm" type="button" data-allto="${v}">${t}</button>`).join("")}</div>
        <div class="recip-cats">${rows}</div></div>
      <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Abbrechen</button><button class="btn" type="button" data-ok>Speichern</button></div>`, "wide");
    const pick = (b) => qsa(`[data-cat="${CSS.escape(b.dataset.cat)}"]`, d).forEach((x) => x.setAttribute("aria-pressed", x === b));
    qsa("[data-lv]", d).forEach((b) => b.onclick = () => pick(b));
    qsa("[data-allto]", d).forEach((b) => b.onclick = () => cats.forEach((c) => {
      const want = c.key === "report" && b.dataset.allto !== "off" ? "all" : b.dataset.allto; // the report has no severity
      const x = qs(`[data-cat="${CSS.escape(c.key)}"][data-lv="${want}"]`, d);
      if (x) pick(x);
    }));
    qs("[data-ok]", d).onclick = (e) => run(e.currentTarget, async () => {
      const levels = Object.fromEntries(qsa('[data-lv][aria-pressed="true"]', d).map((x) => [x.dataset.cat, x.dataset.lv]));
      prefs[r.key] = { min_severity: "info", levels }; // "info": the levels alone decide
      await save();
      d.close();
      draw();
    }, "Gespeichert.");
  };
  draw();
};

NOTIFY_PAGES.monatsbericht = async (box) => {
  box.innerHTML = `<div data-monthly></div>`;
  await monthlyPanel(qs("[data-monthly]", box));
};

NOTIFY_PAGES.sicherungsjobs = async (box) => {
  await loadConn();
  if (!state.clusters.length) {
    box.innerHTML = `<div class="panel">${empty("Kein Proxmox VE verbunden", "Die Mails zu Sicherungsjobs kommen aus Proxmox VE. Zuerst eine Verbindung eintragen.", `<a class="btn" href="/proxmox-ve" data-go>Proxmox VE</a>`, "calendar")}</div>`;
    return;
  }
  const draw = async () => {
    const all = await Promise.all(state.clusters.map(async (c) => ({ c, mail: await GET(`/api/pve/${c.id}/mail`).catch((e) => ({ err: e.message })) })));
    box.innerHTML = `<div class="panel"><div class="panel-head"><div class="panel-title">Mails zu Sicherungsjobs</div></div>
      <p class="panel-intro">Proxmox VE schickt nach jedem Sicherungsjob eine eigene, schlichte Mail. Die Appliance kann das je Cluster übernehmen: ein Lauf, eine Mail im eigenen Design mit allen Servern, Ergebnis, Dauer und Datenmenge – über dieselben Wege wie ihre übrigen Meldungen.</p>
      ${all.map(({ c, mail }) => `<div class="section-title mt">${esc(c.name)}</div>${mail.err ? callout("red", "Nicht erreichbar", esc(mail.err)) : mailStrip(c, mail)}`).join("")}</div>`;
    bindPveMail(box, draw);
  };
  await draw();
};

const NOTIFY_TABS = [["", "Kanäle", "bell"], ["auswahl", "Was wohin", "list"], ["monatsbericht", "Monatsbericht", "calendar"], ["sicherungsjobs", "Mails zu Sicherungsjobs", "archive"]];

PAGES["/benachrichtigungen"] = async (el) => {
  const tab = location.pathname.replace(/^\/benachrichtigungen\/?/, "").split("/")[0];
  const cur = NOTIFY_TABS.find((t) => t[0] === tab) || NOTIFY_TABS[0];
  el.innerHTML = pageHead("Benachrichtigungen", "Wie die Appliance meldet, was passiert: per E-Mail, Telegram oder Push, der Monatsbericht für Kunden und die Mails zu den Sicherungsjobs von Proxmox VE.") +
    `<nav class="tabbar" aria-label="Bereiche der Benachrichtigungen">${NOTIFY_TABS.map(([k, l, ic]) =>
      `<a href="/benachrichtigungen${k ? "/" + k : ""}" data-go ${k === cur[0] ? 'aria-current="page"' : ""}>${icon(ic)}<span>${esc(l)}</span></a>`).join("")}</nav><div class="settings-body" data-tab></div>`;
  await NOTIFY_PAGES[cur[0]](qs("[data-tab]", el));
};

// monthlyPanel: the monthly report for the customer (settings, preview, send now).
async function monthlyPanel(p) {
  const m = await GET("/api/report/monthly/settings");
  const prevName = new Date(m.previous + "-01T12:00:00").toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  // the same layout as the channels tab: settings on the left, looking and sending on the right
  p.innerHTML = `<div class="settings-cols">
    <div class="settings-main" data-mform><div class="form-error" hidden></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Monatsbericht</div></div>
        <p class="panel-intro">Am 1. jedes Monats: oben eine Kurzfassung in einfachen Worten für die Geschäftsführung, darunter alle Sicherungen, USB-Kopien, Restore-Tests, Festplatten und Hinweise des Vormonats – in der Mail kurz, vollständig als PDF im Anhang.</p>
        <div class="form-grid">${field({ name: "m_enabled", label: "Monatsbericht senden", type: "checkbox", value: m.enabled, wide: true })}</div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Absender und Kunde</div></div><div class="form-grid cols-2">
        ${field({ name: "company", label: "Ihre Firma", value: m.company, placeholder: "z. B. IT-Service Muster GmbH", hint: "Steht statt „PK95 ProxBackup“ oben im Bericht, im Betreff und im Kopf der Mail. Die Absender-Adresse bleibt die der Benachrichtigungen." })}
        ${field({ name: "customer", label: "Kunde", value: m.customer, placeholder: "z. B. Musterfirma GmbH", hint: "Für wen der Bericht ist – steht auf dem Bericht und im Betreff." })}
        ${field({ name: "contact", label: "Kontakt bei Fragen", type: "textarea", rows: 3, value: m.contact, placeholder: "Telefon 0123 456789\nservice@example.de", hint: "Steht am Ende des Berichts und in der Mail.", wide: true })}
        <div class="field wide" data-field="logo"><span class="fl">Logo</span>
          ${m.logo
            ? `<div class="logo-set" data-logodrop><div class="logo-paper"><img src="/api/report/monthly/logo?t=${Date.now()}" alt="Ihr Logo"></div>
                <div class="logo-meta"><span class="small muted">So steht es oben im Bericht und in der Mail.</span>
                  <div class="flex"><label class="btn gray sm" tabindex="0" role="button" data-logopick>${icon("upload")} Anderes Logo<input type="file" accept="image/png,image/jpeg" data-logofile hidden></label>
                    <button class="btn gray sm" type="button" data-logodel>${icon("trash")} Entfernen</button></div></div></div>`
            : `<label class="logo-drop" tabindex="0" role="button" data-logodrop data-logopick>${icon("photo")}
                <span><b>Logo hierher ziehen</b> oder <span class="logo-pick">auswählen</span></span>
                <span class="small muted">PNG oder JPEG, höchstens 512 KB – am besten quer und mit durchsichtigem Hintergrund</span>
                <input type="file" accept="image/png,image/jpeg" data-logofile hidden></label>`}
          <span class="err" hidden></span></div>
      </div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Empfänger</div></div><div class="form-grid"><div class="field wide">${(m.recipients || []).length
        ? `<div>Geht an: <b>${m.recipients.map(esc).join(", ")}</b></div>`
        : callout("yellow", "Niemand bekommt den Bericht", "Unter „Was wohin“ steht „Monatsbericht“ bei keinem Empfänger auf „Alles“.")}
        <span class="hint">Wer den Bericht bekommt, stellst du unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> ein. Für die Geschäftsführung des Kunden dort eine eigene Adresse anlegen und nur „Monatsbericht“ einschalten. Jede Adresse bekommt eine eigene Mail, ohne Link zur Appliance.</span></div></div></div>
      <div class="flex"><button class="btn" type="button" data-msave>Speichern</button></div></div>
    <div class="settings-side">
      <div class="panel"><div class="panel-head"><div class="panel-title">Ansehen</div></div>
        <p class="panel-intro">So sieht der Bericht aus – mit den gespeicherten Angaben.</p>
        <div class="preview-links">
          <a href="/api/report/monthly.pdf?month=${esc(m.previous)}" target="_blank" rel="noopener">${icon("external")} PDF ${esc(prevName)}</a>
          <a href="/api/report/monthly?month=${esc(m.previous)}" target="_blank" rel="noopener">${icon("external")} ${esc(prevName)} als Webseite</a>
          <a href="/api/report/monthly.pdf?month=${esc(new Date().toISOString().slice(0, 7))}" target="_blank" rel="noopener">${icon("external")} Laufender Monat bis heute</a></div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Senden</div></div>
        <p class="panel-intro">${m.last_sent ? `Zuletzt automatisch versandt: ${esc(m.last_sent)}.` : "Noch nicht automatisch versandt."}</p>
        <div class="preview-links">
          <a href="#" data-mtest>${icon("eye")} Test an mich senden</a>
          <a href="#" data-msend>${icon("bell")} Bericht ${esc(prevName)} jetzt senden</a></div></div>
    </div></div>`;
  const f = qs("[data-mform]", p);
  const values = () => ({ enabled: qs('[name="m_enabled"]', f).checked, company: qs('[name="company"]', f).value,
    customer: qs('[name="customer"]', f).value, contact: qs('[name="contact"]', f).value });
  qs("[data-msave]", p).onclick = (e) => run(e.currentTarget, async () => {
    showErrors(f, null);
    try { await PUT("/api/report/monthly/settings", values()); toast("Gespeichert."); }
    catch (err) { showErrors(f, err); }
  });
  const upload = (file) => run(null, async () => {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error("Bitte ein PNG oder JPEG.");
    if (file.size > 512 * 1024) throw new Error("Das Logo darf höchstens 512 KB groß sein.");
    const r = await fetch("/api/report/monthly/logo", { method: "PUT", headers: { "X-PK95": "1", "Content-Type": file.type }, body: file });
    if (!r.ok) throw apiError(r, await r.json().catch(() => ({})), "Logo nicht gespeichert.");
    await monthlyPanel(p);
  }, "Logo gespeichert.");
  const fileIn = qs("[data-logofile]", p);
  fileIn.onchange = () => upload(fileIn.files[0]);
  qsa("[data-logopick]", p).forEach((l) => l.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileIn.click(); } });
  const drop = qs("[data-logodrop]", p);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = (e) => { if (!drop.contains(e.relatedTarget)) drop.classList.remove("over"); };
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); upload(e.dataTransfer.files[0]); };
  qsa("[data-logodel]", p).forEach((b) => b.onclick = () => run(b, async () => { await DEL("/api/report/monthly/logo"); await monthlyPanel(p); }, "Logo entfernt."));
  qs("[data-msend]", p).onclick = (e) => { e.preventDefault(); run(null, async () => { await POST("/api/report/monthly/send?month=" + m.previous); }, "Monatsbericht verschickt."); };
  qs("[data-mtest]", p).onclick = (e) => {
    e.preventDefault();
    formDialog({
      title: "Test an mich senden", ic: "eye", button: "Test senden",
      text: `Der Bericht ${esc(prevName)} geht so, wie ihn der Kunde bekommt – mit Logo, Kurzfassung und PDF –, aber nur an die Adresse unten und mit „[Test]“ im Betreff. Gespeicherte Änderungen oben gelten schon; der Kunde bekommt nichts.`,
      fields: [{ name: "to", label: "An", placeholder: "Empfänger der Benachrichtigungen", wide: true, hint: "Leer = an die Empfänger der übrigen Benachrichtigungen." }],
      submit: async (v) => { const r = await POST("/api/report/monthly/test?month=" + m.previous, { to: v.to }); toast("Test an " + r.to + " verschickt."); },
    });
  };
}

SET_PAGES.sicherung = async (box) => {
  box.innerHTML = `<div class="settings-wide"><div class="panel"><div class="panel-head"><div class="panel-title">Sicherung der Appliance</div></div><div data-selfbackup></div></div></div>`;
  await selfBackupPanel(qs("[data-selfbackup]", box));
};

SET_PAGES.aktualisierung = async (box) => {
  box.innerHTML = `<div class="settings-pair">
    <div class="panel"><div class="panel-head"><div class="panel-title">PK95 ProxBackup</div></div><div data-update></div></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">System und Proxmox Backup Server</div></div><div data-sys></div></div></div>`;
  await Promise.all([updatePanel(qs("[data-update]", box)), sysUpdatesPanel(qs("[data-sys]", box))]);
};

// sysUpdatesPanel: Debian and Proxmox packages of the Backup Servers – look for updates,
// install them (in the background, the log follows), restart services or the machine.
async function sysUpdatesPanel(box) {
  const following = new Set();
  let list = [];
  const load = async () => { list = (await GET("/api/sysupdates")).servers; draw(); };
  const state = (s) => {
    const h = s.health;
    if (s.upgrade.state === "running") return pill("Updates laufen", "blue", true, true);
    if (!h) return pill("Noch nicht geprüft");
    if (h.error) return pill("Nicht erreichbar", "rose");
    if (h.reboot_needed) return pill("Neustart nötig", "amber", true);
    if (h.restart_needed) return pill("Dienste neu laden", "amber", true);
    if (h.updates) return pill(`${h.updates} ${h.updates === 1 ? "Update" : "Updates"}`, "blue", true);
    return pill("Aktuell", "green", true);
  };
  const last = (u) => {
    if (u.state === "ok") return `<p class="small muted mt">Zuletzt eingespielt ${esc(fmtTime(u.finished, true))} von ${esc(u.by)}: ${u.upgraded ? `${u.upgraded} ${u.upgraded === 1 ? "Paket" : "Pakete"}` : "nichts zu tun"}.</p>`;
    if (u.state === "failed") return `<div class="mt">${callout("red", "Updates nicht vollständig eingespielt", esc(u.error || "") + ` <span class="muted">(${esc(fmtTime(u.finished, true))}, ${esc(u.by)})</span>`)}</div>
      ${u.log.length ? `<details class="sys-pkgs mt"><summary>Protokoll</summary><pre class="log">${u.log.map(esc).join("\n")}</pre></details>` : ""}`;
    return "";
  };
  const block = (s) => {
    const h = s.health || {}, u = s.upgrade, running = u.state === "running";
    const facts = [h.running && "PBS " + h.running, h.kernel && "Kernel " + h.kernel.replace(/-pve$/, ""), h.checked && "geprüft " + fmtAgo(h.checked)].filter(Boolean);
    const more = (h.updates || 0) - (h.update_list || []).length;
    return `<div class="sys-srv" data-srv="${esc(s.server_id)}">
      <div class="sys-head"><div><div class="t-main">${esc(s.name)} ${s.local ? pill("Appliance", "blue") : ""}</div>${facts.length ? `<div class="t-sub">${esc(facts.join(" · "))}</div>` : ""}</div>${state(s)}</div>
      ${h.error ? `<p class="small bad mt">${esc(h.error)}</p>` : ""}
      ${autoLine(s)}
      ${!running && h.reboot_needed ? `<p class="small warnc mt">Kernel ${esc(h.newest_kernel)} ist installiert, es läuft noch ${esc(h.kernel)}. Ein Neustart bringt ihn in Betrieb.</p>` : ""}
      ${!running && h.restart_needed ? `<p class="small warnc mt">Installiert ist PBS ${esc(h.installed)}, die Dienste laufen noch mit ${esc(h.running)}.</p>` : ""}
      ${!running && h.updates ? `<details class="sys-pkgs mt"><summary>${h.updates} ${h.updates === 1 ? "Paket kann" : "Pakete können"} aktualisiert werden</summary>
        <ul>${(h.update_list || []).map((l) => `<li>${esc(l)}</li>`).join("")}${more > 0 ? `<li class="muted">… und ${more} weitere</li>` : ""}</ul></details>` : ""}
      ${running ? `<div class="phase-line mt"><span class="spinner"></span><span>Updates werden eingespielt – gestartet ${esc(fmtAgo(u.started))} von ${esc(u.by)}</span></div>
        <pre class="log mt" data-log>${u.log.length ? u.log.map(esc).join("\n") : "Startet …"}</pre>` : last(u)}
      ${!s.shell && h.updates ? `<div class="mt">${callout("yellow", "Einspielen nur mit SSH-Zugang", "Die Updates spielt die Appliance über die Kommandozeile des Servers ein. Einmal SSH einrichten – dann geht es per Klick oder automatisch.",
        `<button class="btn sm" type="button" data-sshsetup>${icon("terminal")} SSH einrichten</button>`)}</div>` : ""}
      ${running ? "" : `<div class="flex mt">
        ${h.updates && s.shell ? `<button class="btn" type="button" data-upgrade>${icon("download")} Updates einspielen</button>` : ""}
        ${h.restart_needed ? `<button class="btn" type="button" data-reload>${icon("refresh")} Dienste neu laden</button>` : ""}
        ${h.reboot_needed ? `<button class="btn" type="button" data-reboot>${icon("power")} Neu starten</button>` : ""}
        <button class="btn gray" type="button" data-refresh>${icon("refresh")} Nach Updates suchen</button>
        ${!h.reboot_needed && !h.error ? `<button class="btn gray" type="button" data-reboot>${icon("power")} Neu starten</button>` : ""}
      </div>`}</div>`;
  };
  const autoLine = (s) => {
    const a = s.auto;
    if (!a.enabled) return `<div class="sys-auto mt">${icon("clock", "sm")}<span class="muted">Automatisch: aus</span>${s.shell ? `<button class="link-btn small" type="button" data-auto>einrichten</button>` : `<span class="muted">– braucht den SSH-Zugang</span><button class="link-btn small" type="button" data-sshsetup>SSH einrichten</button>`}</div>`;
    const days = a.weekdays.slice().sort().map((d) => DAY_SHORT[d - 1]).join(", ");
    return `<div class="sys-auto mt">${icon("clock", "sm")}<span>Automatisch ${esc(days)} um ${esc(a.time)}${a.reboot ? ", danach bei Bedarf neu starten" : ", ohne Neustart"}${s.next ? ` <span class="muted">· nächster Termin ${esc(fmtTime(s.next, true))}</span>` : ""}</span><button class="link-btn small" type="button" data-auto>ändern</button></div>
      ${s.postponed ? `<p class="small warnc">Neustart verschoben: ${esc(s.postponed)}</p>` : ""}`;
  };
  const autoForm = (s) => {
    const a = s.auto;
    formDialog({ title: s.local ? "Automatische Updates dieser Appliance" : `Automatische Updates – ${s.name}`, ic: "clock",
      text: "Zum Termin lädt die Appliance die Paketlisten und spielt vorhandene Updates ein – am besten zu einer Zeit ohne Sicherungen. Läuft beim Neustart gerade eine Sicherung, Kopie oder Prüfung, wartet sie bis zu drei Stunden; sonst bleibt der Neustart bis zum nächsten Termin liegen.",
      fields: [
        { name: "enabled", label: "Updates automatisch einspielen", type: "checkbox", value: a.enabled, wide: true },
        { type: "html", name: "weekdays", html: `<span class="fl">Wochentage</span>${dayPick(a.weekdays, "data-wd")}<span class="err" hidden></span>` },
        { name: "time", label: "Uhrzeit", type: "time", value: a.time },
        { name: "reboot", label: "Danach neu starten, wenn ein neuer Kernel es braucht", type: "checkbox", value: a.reboot, wide: true,
          hint: s.local ? "Die Appliance ist dabei ein bis zwei Minuten nicht erreichbar." : "Der Backup-Server ist dabei ein bis zwei Minuten nicht erreichbar." },
      ],
      submit: async (v, d) => {
        v.weekdays = pickedDays(d);
        await PUT(`/api/pbs/${enc(s.server_id)}/autoupdate`, v);
        toast(v.enabled ? "Automatische Updates eingeschaltet." : "Automatische Updates ausgeschaltet.");
        await load();
      } });
  };
  const sshSetup = async (s) => {
    let conn;
    try { conn = await GET("/api/pbs"); } catch (e) { toastErr(e); return; }
    const srv = conn.servers.find((x) => x.id === s.server_id) || {};
    const cmd = `mkdir -p /root/.ssh && echo '${conn.ssh_key}' >> /root/.ssh/authorized_keys`;
    formDialog({ title: `SSH-Zugang zu ${s.name}`, ic: "terminal", button: "Verbinden und prüfen", grid: "cols-3",
      text: "Damit spielt die Appliance Updates auf diesem Backup-Server ein und kann dort auch NFS- und SMB-Freigaben einhängen. Eingeschaltet wird erst, wenn die Verbindung klappt.",
      fields: [
        { type: "html", wide: true, html: `<div class="section-title">1. Schlüssel der Appliance eintragen</div><p class="hint">In der Shell des Backup-Servers als root – in der PBS-Oberfläche unter Administration → Shell:</p>${codeBlock(cmd)}` },
        { type: "html", wide: true, html: `<div class="section-title">2. Verbindung</div>` },
        { name: "host", label: "SSH-Adresse", value: srv.ssh_host || srv.host || "", mono: true, required: true },
        { name: "port", label: "Port", type: "number", min: 1, value: srv.ssh_port || 22 },
        { name: "user", label: "Benutzer", value: srv.ssh_user || "root", mono: true, hint: "root – Updates brauchen volle Rechte." },
      ],
      onMount: (d) => bindCopy(d),
      submit: async (v) => {
        const r = await POST(`/api/pbs/${enc(s.server_id)}/ssh`, { host: v.host, port: Number(v.port) || 22, user: v.user });
        toast(`SSH funktioniert – ${r.output}`);
        await load();
      } });
  };
  const draw = () => {
    if (!box.isConnected) return;
    box.innerHTML = `<p class="panel-intro">Debian- und Proxmox-Pakete der Backup-Server. Eingespielt wird auf Klick oder automatisch nach Plan; laufende Sicherungen arbeiten dabei weiter.</p>` +
      (list.length ? list.map(block).join("") : empty("Kein Backup-Server verbunden", "", "", "server"));
    for (const s of list) {
      const el = qs(`[data-srv="${CSS.escape(s.server_id)}"]`, box);
      const b = (k) => qs(`[data-${k}]`, el);
      if (b("refresh")) b("refresh").onclick = (e) => run(e.currentTarget, async () => { await POST(`/api/pbs/${enc(s.server_id)}/packages`); await load(); }, "Paketlisten neu geladen.");
      if (b("upgrade")) b("upgrade").onclick = async () => {
        const ok = await confirmDialog({ title: s.local ? "Updates auf dieser Appliance einspielen?" : `Updates auf ${s.name} einspielen?`, tone: "", ic: "download", button: "Einspielen",
          text: `${s.health.updates} ${s.health.updates === 1 ? "Paket wird" : "Pakete werden"} mit <code>apt dist-upgrade</code> aktualisiert; geänderte Konfigurationsdateien bleiben, wie sie sind. Laufende Sicherungen und Kopien arbeiten weiter. Das dauert meist ein paar Minuten.` +
            ((s.health.update_list || []).some((l) => l.startsWith("proxmox-kernel")) ? " Ein neuer Kernel läuft erst nach einem Neustart." : "") });
        if (ok) run(b("upgrade"), async () => { await POST(`/api/pbs/${enc(s.server_id)}/upgrade`); await load(); }, "Updates werden eingespielt.");
      };
      if (b("reload")) b("reload").onclick = async () => {
        if (await confirmDialog({ title: "Dienste neu laden?", tone: "", ic: "refresh", button: "Neu laden",
          text: "proxmox-backup und proxmox-backup-proxy werden sanft neu geladen; laufende Sicherungen und Kopien arbeiten im alten Prozess zu Ende." }))
          run(b("reload"), async () => { await POST(`/api/pbs/${enc(s.server_id)}/reload`); await load(); }, "Dienste neu geladen.");
      };
      if (b("reboot")) b("reboot").onclick = () => reboot(s, b("reboot"));
      if (b("auto")) b("auto").onclick = () => autoForm(s);
      qsa("[data-sshsetup]", el).forEach((x) => x.onclick = () => sshSetup(s));
    }
    list.filter((s) => s.upgrade.state === "running").forEach((s) => follow(s.server_id));
  };
  const reboot = async (s, btn) => {
    const what = s.local ? "Die Appliance" : s.name;
    if (!await confirmDialog({ title: s.local ? "Appliance neu starten?" : `${s.name} neu starten?`, tone: "", ic: "power", button: "Neu starten",
      text: `${esc(what)} ist ein bis zwei Minuten nicht erreichbar.${s.local ? " Diese Oberfläche lädt danach von selbst neu." : ""}` })) return;
    const go = async (force) => { await POST(`/api/pbs/${enc(s.server_id)}/reboot`, { force }); };
    try { await go(false); }
    catch (e) {
      if (e.status !== 409 || !e.data?.busy) { toastErr(e); return; }
      if (!await confirmDialog({ title: "Es läuft gerade noch etwas", button: "Trotzdem neu starten", ic: "power",
        text: `<b>${e.data.busy.map(esc).join(", ")}</b> würde abgebrochen. Besser warten, bis es fertig ist.` })) return;
      try { await go(true); } catch (e2) { toastErr(e2); return; }
    }
    if (s.local) return waitForRestart("Die Appliance startet neu …", null, true);
    toast(`${s.name} startet neu.`);
    btn.disabled = true;
    setTimeout(() => box.isConnected && POST(`/api/pbs/${enc(s.server_id)}/health`).catch(() => {}).then(load), 90000);
  };
  const follow = async (id) => {
    if (following.has(id)) return;
    following.add(id);
    try {
      while (box.isConnected) {
        await sleep(2000);
        const u = await GET(`/api/pbs/${enc(id)}/upgrade`);
        const log = qs(`[data-srv="${CSS.escape(id)}"] [data-log]`, box);
        if (u.state !== "running") {
          const s = list.find((x) => x.server_id === id);
          toast(u.state === "ok" ? `${s ? s.name : id}: Updates eingespielt.` : `${s ? s.name : id}: ${u.error}`, u.state === "ok" ? "ok" : "error");
          await load();
          break;
        }
        if (log && u.log.length) { const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 8; log.textContent = u.log.join("\n"); if (atEnd) log.scrollTop = log.scrollHeight; }
      }
    } catch (e) { /* page left or server gone: the next visit picks it up */ }
    following.delete(id);
  };
  try { await load(); } catch (e) { box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
}

SET_PAGES.zugriff = async (box) => {
  const [sys, set] = await Promise.all([GET("/api/system"), GET("/api/settings")]);
  box.innerHTML = `<div class="settings-pair"><div class="panel"><div class="panel-head"><div class="panel-title">Adresse und Reverse Proxy</div></div>
    <form class="form" data-access novalidate><div class="form-error" hidden></div>
      ${set.seen_proxy && set.seen_proxy.url ? callout("", "Reverse Proxy erkannt", `${esc(set.seen_proxy.url)} über ${esc(set.seen_proxy.proxy_ip)}`,
        `<button class="btn gray sm" type="button" data-adopt>Übernehmen</button>`, "flat") : ""}
      <div class="form-grid">
        ${field({ name: "public_url", label: "Adresse der Oberfläche", value: set.access.public_url, placeholder: set.public_url, mono: true, wide: true, hint: "Für die Links in Mails und Push-Nachrichten. Leer = automatisch (jetzt: " + set.public_url + ")." })}
        ${field({ name: "trusted_proxies", label: "IP des Reverse Proxys", value: (set.access.trusted_proxies || []).join(", "), mono: true, wide: true, placeholder: "z. B. 192.168.1.2", hint: "Dann gilt die Login-Sperre für die echte Adresse des Aufrufers statt für den Proxy. Du kommst gerade von " + set.client_ip + (set.client_ip !== set.remote_ip ? " (über " + set.remote_ip + ")" : "") + "." })}
      </div>
      <div class="hint">Proxy-Ziel: <code>https://${esc((sys.ips || [])[0] || "IP")}:443</code> (Zertifikatsprüfung aus, selbst signiert) oder <code>http://${esc((sys.ips || [])[0] || "IP")}:80</code>; der Proxy muss dann <code>X-Forwarded-Proto: https</code> mitschicken. Websockets sind nicht nötig.</div>
      <div><button class="btn" type="submit">Speichern</button></div></form></div></div>`;
  const sp = set.sessions, ch = set.session_choices;
  const minutes = (m) => m < 60 ? `${m} Minuten` : m === 60 ? "1 Stunde" : `${m / 60} Stunden`;
  const hours = (h) => h % 24 ? `${h} Stunden` : h === 24 ? "1 Tag" : `${h / 24} Tage`;
  box.querySelector(".settings-pair").insertAdjacentHTML("beforeend", `<div class="panel"><div class="panel-head"><div class="panel-title">Abmeldung</div></div>
    <form class="form" data-sessions novalidate><div class="form-error" hidden></div>
      <div class="form-grid">
        ${field({ name: "idle_minutes", label: "Ohne Benutzung abmelden nach", type: "select", value: sp.idle_minutes, options: ch.idle_minutes.slice().sort((a, b) => a - b).map((m) => [m, minutes(m)]), hint: "Seiten, die sich selbst aktualisieren, zählen nicht als Benutzung. Zwei Minuten vorher fragt die Oberfläche nach." })}
        ${field({ name: "max_hours", label: "Höchstens angemeldet", type: "select", value: sp.max_hours, options: ch.max_hours.slice().sort((a, b) => a - b).map((h) => [h, hours(h)]), hint: "Danach ist eine neue Anmeldung nötig, auch bei Benutzung." })}
      </div>
      <div><button class="btn" type="submit">Speichern</button></div></form></div>`);
  const sf = qs("[data-sessions]", box);
  sf.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(sf);
    try { showErrors(sf, null); await PUT("/api/settings/sessions", { idle_minutes: Number(v.idle_minutes), max_hours: Number(v.max_hours) }); toast("Gespeichert. Gilt sofort für alle Anmeldungen."); }
    catch (err) { showErrors(sf, err); }
  };
  const af = qs("[data-access]", box);
  const av = () => { const v = formValues(af); return { public_url: v.public_url.trim(), trusted_proxies: v.trusted_proxies.split(/[\s,]+/).filter(Boolean) }; };
  af.onsubmit = async (e) => { e.preventDefault(); try { showErrors(af, null); await PUT("/api/settings/access", av()); toast("Gespeichert."); render(); } catch (err) { showErrors(af, err); } };
  const adopt = qs("[data-adopt]", box);
  if (adopt) adopt.onclick = () => { qs('[name="public_url"]', af).value = set.seen_proxy.url; qs('[name="trusted_proxies"]', af).value = set.seen_proxy.proxy_ip; af.requestSubmit(); };
};

SET_PAGES.system = async (box) => {
  const sys = await GET("/api/system");
  box.innerHTML = `<div class="settings-wide"><div class="settings-pair"><div class="panel"><div class="panel-head"><div class="panel-title">Appliance</div></div>
      <table class="kv"><tr><td>Version</td><td>PK95 ProxBackup ${esc(sys.version)} <a class="small" href="/einstellungen/aktualisierung" data-go>Aktualisierung</a></td></tr>
        <tr><td>Hostname</td><td class="mono">${esc(sys.hostname)}</td></tr>
        <tr><td>Adressen</td><td class="mono">${(sys.ips || []).map(esc).join("<br>") || "—"}</td></tr></table></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">Eigener Backup-Server</div></div><div data-localpbs><div class="flex"><span class="spinner"></span> Lade …</div></div></div></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">SSH-Schlüssel der Appliance</div></div>
      <p class="panel-intro">Für NFS/SMB-Freigaben auf einem externen PBS. Auf dem PBS eintragen:</p>${codeBlock(`mkdir -p /root/.ssh && echo '${sys.ssh_key}' >> /root/.ssh/authorized_keys`)}</div></div>`;
  bindCopy(box);
  await localPBSPanel(qs("[data-localpbs]", box), sys);
};

// localPBSPanel: the Proxmox Backup Server inside the appliance – install it later or take it
// away again (only when nothing uses it any more); both run in the background with a log.
async function localPBSPanel(box, sys) {
  const admin = can("admin");
  let v, following = false;
  const load = async () => { v = await GET("/api/localpbs"); draw(); };
  const verb = (op) => op.action === "remove" ? "entfernt" : "installiert";
  const last = (op) => {
    if (op.state === "failed") return `<div class="mt">${callout("red", op.action === "remove" ? "Backup-Server nicht entfernt" : "Backup-Server nicht installiert", esc(op.error || "") + ` <span class="muted">(${esc(fmtTime(op.finished, true))}, ${esc(op.by)})</span>`)}</div>
      ${op.log.length ? `<details class="sys-pkgs mt"><summary>Protokoll</summary><pre class="log">${op.log.map(esc).join("\n")}</pre></details>` : ""}`;
    if (op.state === "ok" && op.error) return `<div class="mt">${callout("yellow", "Installiert, aber noch nicht eingetragen", esc(op.error))}</div>`;
    if (op.state === "ok") return `<p class="small muted mt">${op.action === "remove" ? "Entfernt" : "Installiert"} ${esc(fmtTime(op.finished, true))} von ${esc(op.by)}.</p>`;
    return "";
  };
  const draw = () => {
    if (!box.isConnected) return;
    const op = v.op, running = op.state === "running";
    const ip = (sys.ips || [])[0];
    let html;
    if (running) {
      html = `<div class="phase-line"><span class="spinner"></span><span>Proxmox Backup Server wird ${verb(op)} – gestartet ${esc(fmtAgo(op.started))} von ${esc(op.by)}</span></div>
        <pre class="log mt" data-log>${op.log.length ? op.log.map(esc).join("\n") : "Startet …"}</pre>
        <p class="small muted mt">Das dauert einige Minuten. Die Seite darf geschlossen werden – es läuft im Hintergrund weiter.</p>`;
    } else if (v.installed) {
      html = `<p class="panel-intro">Proxmox Backup Server läuft in dieser VM${v.server ? ` und ist als <a href="/backup-server" data-go>${esc(v.server)}</a> eingetragen` : ""}. Weboberfläche auf Port 8007, Anmeldung als root.</p>
        ${last(op)}
        <div class="flex mt">${ip ? `<a class="btn gray" href="https://${esc(ip)}:8007" target="_blank" rel="noopener">${icon("external")} PBS-Oberfläche öffnen</a>` : ""}
          ${admin ? `<button class="btn gray" type="button" data-remove>${icon("trash")} Entfernen …</button>` : ""}</div>`;
    } else {
      html = `<p class="panel-intro">Diese Appliance hat keinen eigenen Backup-Server und sichert auf die verbundenen. Bei Bedarf lässt sich Proxmox Backup Server nachträglich in dieser VM installieren.</p>
        ${last(op)}
        ${v.can_install ? `<p class="small muted mt">${esc(v.can_install)}</p>` : admin ? `<div class="flex mt"><button class="btn" type="button" data-install>${icon("download")} Backup-Server installieren</button></div>` : ""}`;
    }
    box.innerHTML = html;
    const ins = qs("[data-install]", box), rem = qs("[data-remove]", box);
    if (ins) ins.onclick = async () => {
      if (!await confirmDialog({ title: "Eigenen Backup-Server installieren?", tone: "", ic: "download", button: "Installieren",
        text: "Proxmox Backup Server kommt aus dem Paketarchiv von Proxmox (pbs-no-subscription) in diese VM. Das dauert einige Minuten; danach trägt die Appliance ihn selbst ein. " +
          "Für die Sicherungen braucht er einen Datastore – am besten auf einer eigenen Platte der VM. Debian-Updates spielt danach die Appliance ein (Aktualisierung), nicht mehr Debian selbst." })) return;
      run(ins, async () => { await POST("/api/localpbs/install"); await load(); }, "Installation gestartet.");
    };
    if (rem) rem.onclick = () => localPBSRemoveDialog(load);
    if (running) follow();
  };
  const follow = async () => {
    if (following) return;
    following = true;
    try {
      while (box.isConnected) {
        await sleep(2000);
        const n = await GET("/api/localpbs");
        if (n.op.state !== "running") {
          const op = n.op;
          toast(op.state === "ok" ? `Backup-Server ${verb(op)}.` : op.error, op.state === "ok" ? "ok" : "error");
          state.hasLocal = undefined; // menus and the overview ask again
          v = n; draw();
          break;
        }
        const log = qs("[data-log]", box);
        if (log && n.op.log.length) { const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 8; log.textContent = n.op.log.join("\n"); if (atEnd) log.scrollTop = log.scrollHeight; }
      }
    } catch (e) { /* page left or appliance busy: the next visit picks it up */ }
    following = false;
  };
  try { await load(); } catch (e) { box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
}

// localPBSRemoveDialog shows what still uses the Backup Server of the appliance; only when
// nothing does, it can be taken away – with the host name typed and the password.
async function localPBSRemoveDialog(done) {
  const d = openDialog(`${dlgHead({ ic: "trash", tone: "red", title: "Eigenen Backup-Server entfernen", text: "Proxmox Backup Server wird aus dieser VM deinstalliert. Die Appliance arbeitet danach nur noch mit den verbundenen Backup-Servern." })}
    <form class="dlg-body" data-form novalidate><div data-body><div class="flex"><span class="spinner"></span> Prüfe, was ihn noch nutzt …</div></div></form>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Abbrechen</button><button class="btn red" type="button" data-go-del disabled>Backup-Server entfernen</button></div>`, "wide");
  qs("[data-form]", d).addEventListener("submit", (e) => e.preventDefault());
  const body = qs("[data-body]", d), btn = qs("[data-go-del]", d);
  let r;
  try { r = await GET("/api/localpbs/removal"); }
  catch (e) { body.innerHTML = `<div class="form-error">${esc(e.message)}</div>`; return; }
  const notes = r.notes.length ? `<ul class="small muted mt">${r.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : "";
  if (r.blockers.length) {
    btn.hidden = true;
    body.innerHTML = callout("yellow", "Wird noch gebraucht", "Erst diese Dinge entfernen oder auf einen anderen Backup-Server umstellen, dann lässt er sich entfernen:") +
      `<ul class="block-list mt">${r.blockers.map((b) => `<li>${b.link ? `<a href="${esc(b.link)}" data-go>${esc(b.what)}</a>` : esc(b.what)}</li>`).join("")}</ul>` + notes;
    qsa("a[data-go]", body).forEach((a) => a.addEventListener("click", () => d.close()));
    return;
  }
  const stores = r.stores.length ? r.stores.map((s) => `<b>${esc(s)}</b>`).join(", ") : "";
  body.innerHTML = (r.stores.length ? callout("red", "Die Sicherungen darauf sind danach nicht mehr erreichbar",
      `${r.stores.length === 1 ? "Datastore" : "Datastores"} ${stores} mit ${r.snapshots} ${r.snapshots === 1 ? "Sicherung" : "Sicherungen"} von ${r.groups} ${r.groups === 1 ? "Server" : "Servern"}. Die Dateien bleiben auf der Platte, nutzen lassen sie sich aber nur mit einem Backup-Server.`)
      : callout("blue", "Keine Datastores", "Auf diesem Backup-Server liegen keine Sicherungen.")) + notes +
    `<div class="field mt"><label class="fl" for="pbs-confirm">Zur Bestätigung den Hostnamen <b class="mono">${esc(r.confirm)}</b> eintippen</label><input type="text" id="pbs-confirm" class="mono" data-confirm autocomplete="off"></div>
     <div class="field"><label class="fl" for="pbs-pw">Und dein Passwort</label><input type="password" id="pbs-pw" data-pw autocomplete="current-password"><span class="err" data-err hidden></span></div>`;
  const update = () => { btn.disabled = qs("[data-confirm]", d).value.trim() !== r.confirm || !qs("[data-pw]", d).value; };
  body.addEventListener("input", update);
  update();
  btn.onclick = async () => {
    const errBox = qs("[data-err]", d);
    errBox.hidden = true;
    btn.disabled = true;
    d.dataset.busy = "1";
    try {
      const tok = (await POST("/api/account/confirm", { password: qs("[data-pw]", d).value })).token;
      await POST("/api/localpbs/remove", { confirm: qs("[data-confirm]", d).value.trim() }, confirmHeader(tok));
    } catch (e) {
      delete d.dataset.busy;
      errBox.hidden = false;
      errBox.textContent = e.fields?.confirm || e.message;
      qs("[data-pw]", d).select();
      update();
      return;
    }
    delete d.dataset.busy;
    d.close();
    toast("Backup-Server wird entfernt.");
    done();
  };
}

SET_PAGES.konto = async (box) => {
  const [sys, tf] = await Promise.all([GET("/api/system"), GET("/api/account/totp")]);
  if (tf.enabled && state.totpRequired) { state.totpRequired = false; app.innerHTML = ""; return render(); }
  const pk = state.totpRequired ? null : await GET("/api/account/passkeys");
  box.innerHTML = `<div class="settings-wide">${state.totpRequired ? callout("yellow", "Zwei-Faktor-Anmeldung einrichten", "Für dein Konto ist die Anmeldung mit Code aus einer Authenticator-App vorgeschrieben. Bitte jetzt einrichten – danach stehen dir alle Seiten offen.") : ""}${pk ? `<div class="settings-pair"><div class="panel" data-passkeys></div><div class="panel" data-totp></div></div>` : `<div class="panel" data-totp></div>`}<div class="panel"><div class="panel-head"><div class="panel-title">Passwort ändern</div><span class="muted small">Angemeldet als <b>${esc(sys.user)}</b></span></div>
    <form class="form" data-pw novalidate><div class="form-error" hidden></div><div class="form-grid">
      ${field({ name: "current", label: "Aktuelles Passwort", type: "password", autocomplete: "current-password" })}
      ${field({ name: "new", label: "Neues Passwort", type: "password", hint: "Mindestens 10 Zeichen. Andere Sitzungen werden danach abgemeldet.", autocomplete: "new-password" })}
    </div><div><button class="btn" type="submit">Passwort ändern</button></div></form></div></div>`;
  const pf = qs("[data-pw]", box);
  pf.onsubmit = async (e) => { e.preventDefault(); try { showErrors(pf, null); await POST("/api/account/password", formValues(pf)); pf.reset(); toast("Passwort geändert. Andere Sitzungen wurden abgemeldet."); } catch (err) { showErrors(pf, err); } };
  totpPanel(qs("[data-totp]", box), tf, () => SET_PAGES.konto(box));
  if (pk) passkeyPanel(qs("[data-passkeys]", box), pk, () => SET_PAGES.konto(box));
};

// ---------- Verschlüsselung der Sicherungen ----------
const keyPill = (fp) => fp ? `<span class="pill blue" title="Verschlüsselt, Schlüssel ${esc(fp.slice(0, 23))}">${icon("lock", "sm")}verschlüsselt</span>` : "";

function storageKeyCell(fp, name) {
  if (!fp) return pill("unverschlüsselt");
  if (!name) return `${pill("Schlüssel fehlt in der Appliance", "amber")}<div class="t-sub mono">${esc(fp.slice(0, 23))}</div>`;
  return `${pill("verschlüsselt", "green", true)}<div class="t-sub">${esc(name)}</div>`;
}

SET_PAGES.verschluesselung = async (box) => {
  const r = await GET("/api/enckeys");
  const reload = () => SET_PAGES.verschluesselung(box);
  const missing = r.storages.filter((s) => s.state === "missing");
  const unsaved = r.keys.filter((k) => !k.saved);
  const plain = r.storages.filter((s) => s.state === "plain");
  const stRows = r.storages.map((s, i) => `<tr><td data-l="Speicher"><div class="t-main">${esc(s.storage)} ${s.disabled ? pill("aus") : ""}</div><div class="t-sub">${esc(s.cluster_name)}</div></td>
      <td data-l="Ziel">${esc(s.target)}</td><td data-l="Verschlüsselung">${storageKeyCell(s.key_fp, s.key_name)}</td>
      <td class="act"><button class="btn gray sm" type="button" data-st="${i}">${s.state === "plain" ? "Einschalten" : s.state === "missing" ? "Schlüssel importieren" : "Ändern"}</button></td></tr>`).join("");
  const keyRows = r.keys.map((k) => `<tr><td data-l="Name"><div class="t-main">${esc(k.name)}</div><div class="t-sub"><span class="mono" title="Fingerabdruck">${esc(k.short)}</span> · erstellt ${esc(fmtTime(k.created, true))}</div></td>
      <td data-l="Verwendet">${k.used.length ? k.used.map((u) => `<div>${esc(u.cluster_name)} / <b>${esc(u.storage)}</b></div>`).join("") : k.unconfirmed ? `${pill("nicht bestätigt", "amber")}<div class="t-sub">Proxmox VE hat das Eintragen nicht bestätigt. Verwendet ihn kein Speicher, kann er gelöscht werden.</div>` : '<span class="muted small">nicht in Proxmox VE</span>'}</td>
      <td data-l="Kopie außer Haus">${k.saved ? pill("gesichert", "green") : pill("noch nicht", "amber")}</td>
      <td class="act"><button class="ib" type="button" title="Anzeigen und sichern" aria-label="${esc(k.name)} anzeigen und sichern" data-show="${k.id}">${icon("key")}</button><button class="ib" type="button" title="Umbenennen" aria-label="${esc(k.name)} umbenennen" data-ren="${k.id}">${icon("pencil")}</button><button class="ib red" type="button" title="Löschen" aria-label="${esc(k.name)} löschen" data-delkey="${k.id}">${icon("trash")}</button></td></tr>`).join("");
  box.innerHTML = `<div class="settings-wide">
    <div class="panel"><div class="panel-head"><div class="panel-title">Verschlüsselte Sicherungen</div></div>
      <p class="panel-intro">Proxmox VE verschlüsselt jede Sicherung, bevor sie den Knoten verlässt (AES-256-GCM). Auf dem Backup-Server, den Wechsel- und Archiv-Platten und in Kopien liegen dann nur verschlüsselte Daten – wer eine Platte findet, kann damit nichts anfangen. Prüfen, Aufräumen und Kopieren funktionieren wie bisher; für Wiederherstellungen und Restore-Tests trägt die Appliance den passenden Schlüssel selbst ein.</p>
      ${(r.errors || []).map((e) => callout("red", "Proxmox VE nicht erreichbar", esc(e), "", "mb12")).join("")}
      ${missing.length ? callout("yellow", `${missing.length === 1 ? "Ein Speicher verschlüsselt" : missing.length + " Speicher verschlüsseln"} mit einem Schlüssel, den die Appliance nicht hat`,
        "Fällt Proxmox VE aus, sind diese Sicherungen ohne den Schlüssel verloren. Bitte importieren – Proxmox VE hat ihn auf jedem Knoten unter <code>/etc/pve/priv/storage/&lt;speicher&gt;.enc</code>.", "", "mb12") : ""}
      ${unsaved.length ? callout("yellow", `${unsaved.length === 1 ? "Ein Schlüssel ist" : unsaved.length + " Schlüssel sind"} noch nicht außer Haus gesichert`,
        "Die Appliance verwahrt die Schlüssel und nimmt sie in ihre eigene Sicherung auf. Für den Fall, dass alles weg ist, gehört zusätzlich eine Kopie in den Tresor: ausdrucken oder im Passwort-Manager ablegen.", "", "mb12") : ""}
      ${r.storages.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Speicher in Proxmox VE</th><th>Ziel</th><th>Verschlüsselung</th><th></th></tr></thead><tbody>${stRows}</tbody></table></div>`
        : `<div class="empty">${icon("database")}<b>Kein PBS-Speicher in Proxmox VE</b><p>Unter Datastores „Mit Proxmox VE verbinden“ wählen.</p></div>`}
      ${plain.length && !missing.length ? `<p class="hint mt">Beim Einschalten überträgt die nächste Sicherung jedes Gasts noch einmal alles (verschlüsselte Daten lassen sich nicht mit den bisherigen zusammenlegen) und braucht entsprechend Platz. Die alten, unverschlüsselten Stände verschwinden nach und nach über die Aufbewahrung.</p>` : ""}
    </div>
    <div class="panel"><div class="panel-head"><div class="panel-title">Schlüssel</div><div class="btn-row"><button class="btn gray sm" type="button" data-import>${icon("download")} Importieren</button><button class="btn sm" type="button" data-new>${icon("plus")} Neuer Schlüssel</button></div></div>
      ${r.keys.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Name</th><th>Verwendet von</th><th>Kopie außer Haus</th><th></th></tr></thead><tbody>${keyRows}</tbody></table></div>`
        : `<div class="empty">${icon("key")}<b>Noch kein Schlüssel</b><p>Beim Einschalten der Verschlüsselung erzeugt die Appliance einen.</p></div>`}
    </div></div>`;
  qsa("[data-st]", box).forEach((b) => b.onclick = () => {
    const st = r.storages[+b.dataset.st];
    if (st.state === "missing") importKeyDialog(reload, st);
    else storageKeyDialog(st, r.keys, reload);
  });
  qs("[data-import]", box).onclick = () => importKeyDialog(reload);
  qs("[data-new]", box).onclick = () => formDialog({
    title: "Neuer Schlüssel", ic: "key", button: "Erzeugen", cls: "",
    text: "Ein Schlüssel kann für mehrere Speicher und Cluster gelten. Eingesetzt wird er beim Einschalten der Verschlüsselung eines Speichers.",
    fields: [{ name: "name", label: "Name", placeholder: "z. B. Kunde Müller", wide: true }],
    submit: async (v) => { const res = await POST("/api/enckeys", v); setTimeout(() => keyDialog(res.id, reload, true), 0); },
  });
  qsa("[data-show]", box).forEach((b) => b.onclick = () => keyDialog(b.dataset.show, reload));
  qsa("[data-ren]", box).forEach((b) => b.onclick = () => {
    const k = r.keys.find((x) => x.id === b.dataset.ren);
    formDialog({ title: "Schlüssel umbenennen", ic: "pencil", cls: "", fields: [{ name: "name", label: "Name", value: k.name, wide: true }],
      submit: async (v) => { await PUT(`/api/enckeys/${k.id}`, { name: v.name }); toast("Gespeichert."); reload(); } });
  });
  qsa("[data-delkey]", box).forEach((b) => b.onclick = () => {
    const k = r.keys.find((x) => x.id === b.dataset.delkey);
    formDialog({
      title: `Schlüssel „${k.name}“ löschen?`, ic: "trash", tone: "red", button: "Löschen", cls: "",
      text: "Sicherungen, die mit diesem Schlüssel verschlüsselt sind, lassen sich danach nur noch mit einer Kopie (Papier oder Datei) wiederherstellen. Solange ein Speicher in Proxmox VE ihn verwendet, geht das Löschen nicht.",
      fields: [{ name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
      submit: async (v) => { await POST(`/api/enckeys/${k.id}/delete`, v); toast("Schlüssel gelöscht."); reload(); },
    });
  });
};

// ---------- Löschschutz ----------
SET_PAGES.loeschschutz = async (box) => {
  const r = await GET("/api/protect");
  const reload = () => SET_PAGES.loeschschutz(box);
  const set = r.settings;
  const stateCell = (g) => g.state === "protected" ? pill("darf nicht löschen", "green", true)
    : g.state === "open" ? pill("darf löschen", "amber", true) : pill("nicht änderbar");
  const rows = r.storages.map((g, i) => `<tr><td data-l="Speicher"><div class="t-main">${esc(g.storage)}</div><div class="t-sub">${esc(g.cluster_name)}</div></td>
      <td data-l="Ziel">${esc(g.server_name || "?")} / <b>${esc(g.datastore)}</b><div class="t-sub mono">${esc(g.auth_id)}</div></td>
      <td data-l="Proxmox VE">${stateCell(g)}${g.problem ? `<div class="t-sub">${esc(g.problem)}</div>` : ""}
        ${g.retention.length ? `<div class="t-sub" style="color:var(--amber-ink)">${icon("warn", "sm")} Räumt selbst auf: ${g.retention.map(esc).join("; ")}</div>` : ""}</td>
      <td class="act">${g.state === "open" && !g.problem ? `<button class="btn sm" type="button" data-guard="${i}|1">${icon("shield")} Schützen</button>` : g.state === "protected" ? `<button class="btn gray sm" type="button" data-guard="${i}|0">Freigeben</button>` : ""}</td></tr>`).join("");
  const open = r.storages.filter((g) => g.state === "open" && !g.problem).length;
  const auto = r.auto || {};
  box.innerHTML = `<div class="settings-wide">
    <div class="panel"><div class="panel-head"><div class="panel-title">Proxmox VE darf nicht löschen</div>${open > 1 ? `<button class="btn sm" type="button" data-all>${icon("shield")} Alle schützen</button>` : ""}</div>
      <p class="panel-intro">Übernimmt jemand Proxmox VE – etwa Erpressersoftware mit Root-Zugang –, kann er über dessen Zugang zum Backup-Server auch die Sicherungen löschen. Mit Löschschutz darf Proxmox VE nur noch sichern und lesen (Rolle <code>DatastoreBackup</code> statt <code>DatastorePowerUser</code>). Wiederherstellen geht weiter; das Aufräumen alter Stände übernimmt der Backup-Server nach der Aufbewahrung des Datastores.</p>
      ${(r.errors || []).map((e) => callout("red", "Nicht erreichbar", esc(e), "", "mb12")).join("")}
      ${r.storages.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Speicher in Proxmox VE</th><th>Ziel und Zugang</th><th>Löschrecht</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="empty">${icon("database")}<b>Kein PBS-Speicher in Proxmox VE</b></div>`}
      <form class="form mt" data-newst novalidate>${field({ name: "new_storages", type: "checkbox", value: set.new_storages, wide: true, label: "Neue Speicher gleich ohne Löschrecht eintragen", hint: "Gilt für Speicher, die die Appliance in Proxmox VE einträgt – auch die für Wiederherstellungen." })}</form>
    </div>
    <div class="settings-pair"><div class="panel"><div class="panel-head"><div class="panel-title">Monats- und Jahresstände schützen</div></div>
      <p class="panel-intro">Die letzte Sicherung jedes Monats bzw. Jahres bekommt auf dem Backup-Server den Schutz-Vermerk: Weder die Aufbewahrung noch ein Löschbefehl entfernt sie. Fällt ein Stand aus dem Zeitraum, hebt die Appliance den Schutz wieder auf. Gilt für feste Datastores, nicht für Wechsel- und Archiv-Platten.</p>
      <form class="form" data-auto novalidate><div class="form-error" hidden></div><div class="form-grid">
        ${field({ name: "months", label: "Monatsstände (Anzahl Monate)", type: "number", min: 0, value: set.months, hint: "0 = aus. Zum Beispiel 12: ein Stand je Monat für ein Jahr." })}
        ${field({ name: "years", label: "Jahresstände (Anzahl Jahre)", type: "number", min: 0, value: set.years, hint: "0 = aus. Zum Beispiel 3." })}
      </div>
      <div class="hint">${auto.last ? `${auto.protected} ${auto.protected === 1 ? "Sicherung" : "Sicherungen"} von der Appliance geschützt · zuletzt angewandt ${esc(fmtAgo(auto.last))}` : "Noch nicht angewandt."}${auto.error ? ` · <span style="color:var(--rose-ink)">${esc(auto.error)}</span>` : ""}</div>
      <div class="btn-row"><button class="btn" type="submit">Speichern</button><button class="btn gray" type="button" data-run>Jetzt anwenden</button></div></form>
    </div>
    <div class="panel"><div class="panel-head"><div class="panel-title">Alarm bei auffälligem Löschen</div>${pill("immer an", "green", true)}</div>
      <p class="panel-intro">Alle zehn Minuten vergleicht die Appliance die Sicherungen der festen Datastores mit dem letzten Stand. Verschwinden alle Sicherungen eines Servers oder mehr als ein Fünftel auf einmal, kommt eine kritische Meldung per Mail, Telegram oder Push. Was du in der Appliance selbst löschst, zählt nicht. Das normale Aufräumen nach der Aufbewahrung bleibt darunter.</p></div></div>
    <div class="panel flush" id="auffaellig" data-arules><div class="flex" style="padding:16px"><span class="spinner"></span> Lade …</div></div>
  </div>`;
  anomalyRulesPanel(qs("[data-arules]", box));
  const nf = qs("[data-newst]", box);
  qs('[name="new_storages"]', nf).onchange = (e) => run(null, async () => { await PUT("/api/protect", { ...set, new_storages: e.target.checked }); set.new_storages = e.target.checked; }, "Gespeichert.");
  const af = qs("[data-auto]", box);
  af.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(af);
    try { showErrors(af, null); await PUT("/api/protect", { ...set, months: v.months, years: v.years }); toast("Gespeichert – wird jetzt angewandt."); setTimeout(reload, 1500); }
    catch (err) { showErrors(af, err); }
  };
  const rb = qs("[data-run]", box);
  rb.onclick = () => run(rb, async () => { await POST("/api/protect/run"); reload(); }, "Angewandt.");
  const guard = async (g, on) => {
    if (on && g.retention.length && !(await confirmDialog({ title: `${g.storage}: Proxmox VE räumt selbst auf`, tone: "", ic: "warn", button: "Trotzdem schützen",
      text: `Eingestellt ist: ${g.retention.map(esc).join("; ")}. Mit Löschschutz schlägt dieses Aufräumen fehl (die Sicherung selbst gelingt). Besser: die Aufbewahrung im Datastore einstellen und im Job auf „vom Speicher“ stellen.` }))) return false;
    if (!on && !(await confirmDialog({ title: `Löschschutz für ${g.storage} aufheben?`, tone: "red", ic: "shield", button: "Freigeben",
      text: "Proxmox VE darf danach wieder Sicherungen auf dem Backup-Server löschen – auch jemand, der Proxmox VE übernimmt." }))) return false;
    await PUT(`/api/protect/storages/${enc(g.cluster)}/${enc(g.storage)}`, { protected: on });
    return true;
  };
  qsa("[data-guard]", box).forEach((b) => b.onclick = async () => {
    const [i, on] = b.dataset.guard.split("|");
    await run(b, async () => { if (await guard(r.storages[+i], on === "1")) { toast(on === "1" ? "Löschschutz eingeschaltet." : "Löschschutz aufgehoben."); reload(); } });
  });
  const all = qs("[data-all]", box);
  if (all) all.onclick = () => run(all, async () => {
    for (const g of r.storages.filter((x) => x.state === "open" && !x.problem)) await guard(g, true);
    toast("Löschschutz eingeschaltet."); reload();
  });
};

// anomalyRulesPanel shows what the appliance learned as normal per guest and from where on a
// backup is unusual, with the limits for all guests and for single ones.
async function anomalyRulesPanel(p) {
  let r;
  try { r = await GET("/api/anomalies/rules"); } catch (e) { p.innerHTML = `<p class="bad small" style="padding:16px">${esc(e.message)}</p>`; return; }
  const num = (f) => String(f).replace(".", ",");
  const shrinkText = (pct) => pct > 0 ? `unter ${pct} % der üblichen Größe` : "nie wegen der Größe";
  const ruleText = (x) => x.off ? "nicht geprüft" : `ab dem ${num(x.factor)}-Fachen, mindestens ${num(x.min_up_gib)} GiB · ${shrinkText(x.shrink_pct)}`;
  const d = r.rules.default;
  // one line per guest: the datastore with the newest backup, the others named below it
  const byGuest = new Map();
  for (const g of r.guests) {
    const k = g.type + "/" + g.guest_id;
    if (!byGuest.has(k)) byGuest.set(k, { ...g, more: [] }); else byGuest.get(k).more.push(g.server_name + " / " + g.store);
  }
  const rows = [...byGuest.values()];
  const limitCell = (g) => {
    if (g.rule.off) return '<span class="muted">wird nicht geprüft</span>';
    if (g.count < g.need) return `<span class="muted">lernt noch (${g.count} von ${g.need} Sicherungen)</span>`;
    return `über ${esc(fmtBytes(g.burst_at))} neue Daten${g.shrink_at ? `<div class="t-sub">oder kleiner als ${esc(fmtBytes(g.shrink_at))}</div>` : ""}`;
  };
  const shrinkOpts = (cur) => {
    const o = [[75, "unter 75 %"], [50, "unter 50 %"], [33, "unter 33 %"], [25, "unter 25 %"], [-1, "nie"]];
    if (!o.some(([v]) => v === cur)) o.unshift([cur, `unter ${cur} %`]);
    return o.map(([v, l]) => [String(v), l]);
  };
  const ruleFields = (x) => [
    { name: "factor", label: "Neue Daten: auffällig ab dem …-Fachen", type: "number", min: 1.5, step: 0.5, value: x.factor, hint: "Des Üblichen. Standard 5." },
    { name: "min_up_gib", label: "… und mindestens (GiB)", type: "number", min: 0.1, step: 0.1, value: x.min_up_gib, hint: "Schützt kleine Gäste vor Meldungen um wenige MiB. Standard 1." },
    { name: "shrink_pct", label: "Größe: auffällig", type: "select", value: String(x.shrink_pct), options: shrinkOpts(x.shrink_pct), hint: "Nur bei Gästen ab 1 GiB. Standard unter 50 %." },
  ];
  const ruleOf = (v) => ({ factor: v.factor, min_up_gib: v.min_up_gib, shrink_pct: Number(v.shrink_pct) });
  p.innerHTML = `<div class="panel-head"><div><div class="panel-title">Auffällige Sicherungen erkennen</div>
      <p class="panel-intro" style="margin:4px 0 0">Die Appliance lernt je Gast, wie viele neue Daten eine Sicherung üblich schickt und wie groß sie ist – aus den letzten 14 Sicherungen, frühestens ab der fünften. Was deutlich darüber oder darunter liegt, meldet sie und schützt den letzten unauffälligen Stand. Wer eine Meldung als geprüft markiert, macht den neuen Wert zum üblichen.</p></div>
      ${can("admin") ? `<button class="btn gray sm" type="button" data-arall>${icon("pencil")} Grenzen ändern</button>` : ""}</div>
    <div class="ar-common small" style="padding:0 16px 12px"><b>Für alle Gäste:</b> ${esc(ruleText(d))}</div>
    ${rows.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Gast</th><th>Üblich</th><th>Auffällig bei</th><th>Letzte Sicherung</th><th>Grenzen</th><th></th></tr></thead><tbody>
      ${rows.map((g, i) => `<tr>
        <td data-l="Gast"><div class="t-main"><span class="tag mono">${guestKind(g.type)}</span> ${esc(g.guest_id)} ${esc(g.name || "")}</div><div class="t-sub">${esc(g.server_name || g.server_id)} / ${esc(g.store)}${g.more.length ? ` · auch ${esc(g.more.join(", "))}` : ""}</div></td>
        <td data-l="Üblich">${g.count ? `${esc(fmtBytes(g.normal_up))} neue Daten${g.normal_size ? `<div class="t-sub">${esc(fmtBytes(g.normal_size))} groß</div>` : ""}` : '<span class="muted">—</span>'}${g.since ? `<div class="t-sub">gezählt ab ${esc(fmtTime(g.since, true))}</div>` : ""}</td>
        <td data-l="Auffällig bei">${limitCell(g)}</td>
        <td data-l="Letzte Sicherung">${(g.burst_at && g.last_up >= g.burst_at) || (g.shrink_at && g.last_size && g.last_size < g.shrink_at) ? `<span class="warnc" title="Über der Grenze">${icon("warn", "sm")} ${esc(fmtBytes(g.last_up))} neue Daten</span>` : `${esc(fmtBytes(g.last_up))} neue Daten`}<div class="t-sub">${esc(fmtAgo(g.last))}${g.last_size ? " · " + esc(fmtBytes(g.last_size)) + " groß" : ""}</div></td>
        <td data-l="Grenzen">${g.own ? pill(g.rule.off ? "aus" : "eigene", g.rule.off ? "" : "blue") : '<span class="muted small">wie alle</span>'}</td>
        <td class="act">${can("admin") ? `<button class="ib" type="button" data-arg="${i}" title="Grenzen für diesen Gast" aria-label="Grenzen für ${esc(guestKind(g.type) + " " + g.guest_id)}">${icon("pencil")}</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>`
      : `<div class="empty">${icon("chart")}<b>Noch keine Sicherungen gelernt</b><p>Die Appliance liest die Sicherungen der Backup-Server alle zehn Minuten.</p></div>`}`;
  if (location.hash === "#auffaellig") p.scrollIntoView({ block: "start" });
  const again = () => anomalyRulesPanel(p);
  const all = qs("[data-arall]", p);
  if (all) all.onclick = () => formDialog({
    title: "Grenzen für alle Gäste", ic: "warn", cls: "",
    text: "Gilt für neue Sicherungen. Gäste mit eigenen Grenzen behalten ihre.",
    fields: ruleFields(d),
    extraButtons: `<button class="btn gray" type="button" data-shipped>Standard</button>`,
    onMount: (dlg) => { qs("[data-shipped]", dlg).onclick = () => { const s = r.shipped; qs('[name="factor"]', dlg).value = s.factor; qs('[name="min_up_gib"]', dlg).value = s.min_up_gib; qs('[name="shrink_pct"]', dlg).value = String(s.shrink_pct); }; },
    submit: async (v) => { await PUT("/api/anomalies/rules", ruleOf(v)); toast("Gespeichert."); again(); },
  });
  qsa("[data-arg]", p).forEach((b) => b.onclick = () => {
    const g = rows[+b.dataset.arg];
    const mode = !g.own ? "common" : g.rule.off ? "off" : "own";
    formDialog({
      title: `Grenzen für ${guestKind(g.type)} ${g.guest_id}${g.name ? " " + g.name : ""}`, ic: "warn", cls: "",
      text: "Für Gäste, deren Daten von Natur aus stark schwanken – etwa ein Datenbank- oder Dateiserver mit großen Umzügen.",
      fields: [
        { name: "mode", type: "radio", label: "Prüfen", value: mode, options: [["common", "Wie bei allen Gästen", ruleText(d)], ["own", "Eigene Grenzen"], ["off", "Nicht prüfen", "Keine Meldungen für diesen Gast."]] },
        ...ruleFields(g.rule),
      ],
      onMount: (dlg) => {
        const show = () => { const own = formValues(qs("form", dlg)).mode === "own"; ["factor", "min_up_gib", "shrink_pct"].forEach((n) => { qs(`[data-field="${n}"]`, dlg).hidden = !own; }); };
        qsa('[name="mode"]', dlg).forEach((x) => x.addEventListener("change", show));
        show();
      },
      submit: async (v) => {
        await PUT(`/api/anomalies/rules/${g.type}/${g.guest_id}`, v.mode === "off" ? { off: true } : v.mode === "own" ? ruleOf(v) : {});
        toast("Gespeichert."); again();
      },
    });
  });
}

// storageKeyDialog switches encryption of a PVE storage on, to another key or off.
function storageKeyDialog(st, keys, reload) {
  const on = st.state !== "plain";
  const opts = [["new", "Neuer Schlüssel", "Die Appliance erzeugt einen Schlüssel und verwahrt ihn."],
    ...keys.map((k) => [k.id, k.name, k.short + (!k.used ? "" : k.used.length ? " · schon für " + k.used.map((u) => u.storage).join(", ") : " · noch nicht verwendet")])];
  if (on) opts.push(["", "Nicht mehr verschlüsseln", "Neue Sicherungen wieder unverschlüsselt. Bisherige brauchen weiter den Schlüssel."]);
  formDialog({
    title: `Verschlüsselung für ${st.storage}`, ic: "lock", button: on ? "Übernehmen" : "Einschalten",
    text: `${esc(st.cluster_name)}${st.target ? " · " + esc(st.target) : ""}. Gilt für neue Sicherungen. Die nächste Sicherung jedes Gasts überträgt einmal alles neu und braucht entsprechend Platz; die bisherigen Stände bleiben lesbar.`,
    fields: [{ name: "key", type: "radio", label: "Schlüssel", value: st.key_id || (keys[0]?.id ?? "new"), options: opts }],
    submit: async (v) => {
      if (v.key === (st.key_id || undefined)) return;
      const res = await PUT(`/api/pve/${st.cluster}/storages/${enc(st.storage)}/key`, { key: v.key ?? "" });
      toast(v.key ? "Verschlüsselung eingeschaltet." : "Verschlüsselung ausgeschaltet.");
      await reload();
      if (res.new_key) setTimeout(() => keyDialog(res.new_key, reload, true), 0);
    },
  });
}

function importKeyDialog(reload, st) {
  formDialog({
    title: "Schlüssel importieren", ic: "key", button: "Importieren",
    text: st ? `Der Speicher <b>${esc(st.storage)}</b> in ${esc(st.cluster_name)} verschlüsselt mit dem Schlüssel <span class="mono">${esc(st.key_fp.slice(0, 23))}</span>. Auf einem Knoten in der Shell ausgeben und hier einfügen:${codeBlock(`cat ${shq(`/etc/pve/priv/storage/${st.storage}.enc`)}`)}`
      : "Schlüsseldatei (JSON) oder Papierschlüssel einfügen, z.&nbsp;B. von einer alten Appliance, aus Proxmox VE oder von einer fremden Platte. Die Appliance prüft den Fingerabdruck und meldet Tippfehler.",
    fields: [{ name: "name", label: "Name", value: st ? `${st.cluster_name} / ${st.storage}` : "", wide: true },
      { name: "key", label: "Schlüssel", type: "textarea", rows: 8, mono: true, wide: true, placeholder: '{"kdf":null,"created":"…","data":"…","fingerprint":"…"}' }],
    onMount: (d) => bindCopy(d),
    submit: async (v) => {
      const res = await POST("/api/enckeys", v);
      toast(res.existed ? `Den Schlüssel gab es schon („${res.name}“).` : "Schlüssel importiert.");
      reload();
    },
  });
}

// keyDialog shows a key for saving it outside: QR code, text, paper key, file.
async function keyDialog(id, reload, fresh) {
  let k;
  try { k = await GET(`/api/enckeys/${id}`); } catch (err) { return toastErr(err); }
  const d = openDialog(`
    ${dlgHead({ ic: "key", title: fresh ? "Neuen Schlüssel sichern" : `Schlüssel „${esc(k.name)}“`, text: "Ohne diesen Schlüssel lassen sich die verschlüsselten Sicherungen nicht wiederherstellen – auch nicht von den USB-Platten. Die Appliance verwahrt ihn und nimmt ihn in ihre eigene Sicherung auf. <b>Zusätzlich gehört eine Kopie in den Tresor:</b> ausdrucken oder als Datei im Passwort-Manager ablegen, getrennt von den Platten." })}
    <div class="dlg-body"><div class="totp-setup"><div class="qr-box" title="Papierschlüssel als QR-Code">${k.qr}</div>
      <div><table class="kv"><tr><td>Name</td><td>${esc(k.name)}</td></tr><tr><td>Fingerabdruck</td><td class="mono small" style="word-break:break-all">${esc(k.fingerprint)}</td></tr>
        <tr><td>Erstellt</td><td>${esc(fmtTime(k.created, true))}</td></tr><tr><td>Kopie außer Haus</td><td>${k.saved ? pill("gesichert am " + fmtTime(k.saved, true), "green") : pill("noch nicht", "amber")}</td></tr></table>
      <div class="mt">${codeBlock(k.paper)}</div></div></div></div>
    <div class="dlg-foot"><a class="btn gray" href="/api/enckeys/${esc(id)}/paper" target="_blank" rel="noopener">${icon("external")} Papierschlüssel drucken</a><button class="btn gray" type="button" data-file>${icon("download")} Als Datei laden</button><span class="spacer"></span>
      ${k.saved ? `<button class="btn" type="button" data-close>Schließen</button>` : `<button class="btn gray" type="button" data-close>Später</button><button class="btn" type="button" data-saved>Schlüssel ist gesichert</button>`}</div>`, "wide");
  if (fresh) d.dataset.busy = "1";
  bindCopy(d);
  qs("[data-file]", d).onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([k.key + "\n"], { type: "application/json" }));
    a.download = `pk95-schluessel-${k.fingerprint.replaceAll(":", "").slice(0, 8)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const sv = qs("[data-saved]", d);
  if (sv) sv.onclick = () => run(sv, async () => { await PUT(`/api/enckeys/${id}`, { saved: true }); d.close(); }, "Vermerkt.");
  d.addEventListener("close", () => { if (reload) reload(); });
}

// ---------- Konten und Protokoll ----------
const ROLE_HELP = {
  admin: "Alles, auch Einstellungen, Verbindungen, Schlüssel und Konten.",
  operator: "Alltag: jetzt sichern, wiederherstellen, Restore-Tests und Kopien starten, USB-Platten ein- und aushängen, prüfen und freigeben. Keine Einstellungen.",
  files: "Für Kunden: einzelne Dateien und Ordner aus Sicherungen herunterladen. Sonst nur ansehen – keine ganzen VMs zurückspielen, nichts starten oder ändern.",
  viewer: "Sieht alles, ändert nichts. Keine Dateien aus Sicherungen, keine Schlüssel.",
};
const roleOptions = () => Object.keys(ROLE_HELP).map((k) => [k, ROLE_NAMES[k], ROLE_HELP[k]]);

SET_PAGES.konten = async (box) => {
  const r = await GET("/api/users");
  const reload = () => SET_PAGES.konten(box);
  box.innerHTML = `<div class="settings-wide"><div class="panel"><div class="panel-head"><div class="panel-title">Konten</div><button class="btn sm" type="button" data-uadd>${icon("plus")} Konto anlegen</button></div>
    <p class="panel-intro">Wer sich an der Appliance anmeldet und was er darf. Jede Änderung und jeder Zugriff auf Schlüssel und Dateien aus Sicherungen steht im Protokoll.</p>
    <div class="table-wrap"><table class="resp"><thead><tr><th>Konto</th><th>Rolle</th><th>Zwei-Faktor</th><th>Zuletzt angemeldet</th><th></th></tr></thead><tbody>
    ${r.users.map((u) => `<tr><td data-l="Konto"><div class="t-main">${esc(u.username)} ${u.me ? pill("du", "blue") : u.invite ? (u.invite.expired ? pill("Einladung abgelaufen", "amber") : pill("eingeladen", "blue")) : ""}</div>
        <div class="t-sub">${u.invite ? `${esc(u.invite.email)}, Link ${u.invite.expired ? "galt" : "gilt"} bis ${esc(fmtTime(u.invite.expires, true))}` : `angelegt ${esc(fmtTime(u.created, true))}`}</div></td>
      <td data-l="Rolle">${esc(ROLE_NAMES[u.role] || u.role)}</td>
      <td data-l="Zwei-Faktor">${u.totp ? pill("an", "green", true) : u.must_set_up ? (u.invite ? pill("vorgeschrieben") : pill("vorgeschrieben, nicht eingerichtet", "amber")) : pill("aus")}${u.totp_required && u.totp ? `<div class="t-sub">vorgeschrieben</div>` : ""}${u.passkeys ? `<div class="t-sub">${u.passkeys === 1 ? "1 Passkey" : u.passkeys + " Passkeys"}</div>` : ""}</td>
      <td data-l="Zuletzt angemeldet" class="small">${u.last_login ? esc(fmtAgo(u.last_login)) : '<span class="muted">nie</span>'}</td>
      <td class="act"><div class="row-actions"><button class="ib" type="button" title="Rolle und Zwei-Faktor" aria-label="${esc(u.username)} bearbeiten" data-uedit="${u.id}">${icon("pencil")}</button>
        ${u.invite ? `<button class="ib" type="button" title="Einladung erneut senden" aria-label="${esc(u.username)} erneut einladen" data-uinvite="${u.id}">${icon("envelope")}</button>` : ""}
        ${u.me ? "" : `<button class="ib" type="button" title="${u.invite ? "Passwort selbst festlegen" : "Neues Passwort setzen"}" aria-label="Passwort von ${esc(u.username)} setzen" data-upw="${u.id}">${icon("key")}</button>
        ${u.totp ? `<button class="ib" type="button" title="Zwei-Faktor zurücksetzen (Telefon verloren)" aria-label="Zwei-Faktor von ${esc(u.username)} zurücksetzen" data-utotp="${u.id}">${icon("shield")}</button>` : ""}
        ${u.passkeys ? `<button class="ib" type="button" title="Passkeys entfernen (Gerät verloren)" aria-label="Passkeys von ${esc(u.username)} entfernen" data-upk="${u.id}">${icon("lock")}</button>` : ""}
        <button class="ib red" type="button" title="Konto löschen" aria-label="${esc(u.username)} löschen" data-udel="${u.id}">${icon("trash")}</button>`}</div></td></tr>`).join("")}
    </tbody></table></div></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">Was die Rollen dürfen</div></div>
      <table class="kv">${Object.keys(ROLE_HELP).map((k) => `<tr><td>${esc(ROLE_NAMES[k])}</td><td>${esc(ROLE_HELP[k])}</td></tr>`).join("")}</table></div></div>`;
  const byId = (id) => r.users.find((u) => String(u.id) === String(id));
  // the address field of an invitation says where the link leads, or what is missing
  const inviteMail = (value) => ({ name: "email", label: "E-Mail", type: "email", value, autocomplete: "off", hintHTML: true,
    hint: r.can_invite ? `Der Link gilt 7 Tage und führt zu ${esc(r.address)} (<a href="/einstellungen/zugriff" data-go>ändern</a>).`
      : `Zum Einladen zuerst unter <a href="/benachrichtigungen" data-go>Benachrichtigungen</a> den Mailserver eintragen.` });
  qs("[data-uadd]", box).onclick = () => formDialog({
    title: "Konto anlegen", ic: "user", button: "Anlegen", grid: "cols-2",
    fields: [{ name: "access", label: "Passwort", type: "radio", value: r.can_invite ? "invite" : "password", options: [
        ["invite", "Per E-Mail einladen", "Der Benutzer bekommt einen Link und vergibt sein Passwort selbst."],
        ["password", "Selbst festlegen", "Du vergibst ein erstes Passwort und gibst es weiter."]] },
      { name: "username", label: "Benutzername", autocomplete: "off" }, inviteMail(""),
      { name: "password", label: "Erstes Passwort", type: "password", autocomplete: "new-password", hint: "Mindestens 10 Zeichen; der Benutzer ändert es unter „Mein Konto“." },
      { name: "totp_required", label: "Zwei-Faktor-Anmeldung vorschreiben", type: "checkbox", value: true, wide: true, hint: "Bei der ersten Anmeldung richtet der Benutzer sie ein, vorher kommt er an nichts heran." },
      { name: "role", label: "Rolle", type: "radio", value: "operator", options: roleOptions() }],
    onMount: (d) => {
      const sync = () => {
        const invite = formValues(d).access === "invite";
        qs('[data-field="email"]', d).hidden = !invite;
        qs('[data-field="password"]', d).hidden = invite;
      };
      qsa('[name="access"]', d).forEach((x) => x.addEventListener("change", sync));
      sync();
    },
    submit: async ({ access, ...v }) => {
      v.invite = access === "invite";
      if (v.invite) v.password = "";
      await POST("/api/users", v);
      toast(v.invite ? `Einladung an ${v.email.trim()} verschickt.` : `Konto ${v.username} angelegt.`); reload();
    },
  });
  qsa("[data-uinvite]", box).forEach((b) => b.onclick = () => {
    const u = byId(b.dataset.uinvite);
    formDialog({ title: `${u.username} erneut einladen`, ic: "envelope", cls: "", button: "Senden", text: "Der bisherige Link gilt danach nicht mehr.",
      fields: [{ ...inviteMail(u.invite.email), wide: true }],
      submit: async (v) => { await POST(`/api/users/${u.id}/invite`, v); toast(`Einladung an ${v.email.trim()} verschickt.`); reload(); } });
  });
  qsa("[data-uedit]", box).forEach((b) => b.onclick = () => {
    const u = byId(b.dataset.uedit);
    formDialog({ title: `${u.username} bearbeiten`, ic: "user",
      fields: [{ name: "role", label: "Rolle", type: "radio", value: u.role, options: roleOptions() },
        { name: "totp_required", label: "Zwei-Faktor-Anmeldung vorschreiben", type: "checkbox", value: u.totp_required, wide: true }],
      submit: async (v) => { await PUT(`/api/users/${u.id}`, v); toast("Gespeichert."); reload(); } });
  });
  qsa("[data-upw]", box).forEach((b) => b.onclick = () => {
    const u = byId(b.dataset.upw);
    formDialog({ title: `Neues Passwort für ${u.username}`, ic: "key", cls: "", button: "Setzen", text: (u.invite ? "Die Einladung gilt danach nicht mehr." : "Alle Sitzungen des Kontos werden beendet.") + (u.passkeys ? " Passkeys des Kontos gelten weiter." : ""),
      fields: [{ name: "password", label: "Neues Passwort", type: "password", autocomplete: "new-password", wide: true, hint: "Mindestens 10 Zeichen." }],
      submit: async (v) => { await POST(`/api/users/${u.id}/password`, v); toast("Passwort gesetzt."); reload(); } });
  });
  qsa("[data-utotp]", box).forEach((b) => b.onclick = async () => {
    const u = byId(b.dataset.utotp);
    if (await confirmDialog({ title: `Zwei-Faktor von ${u.username} zurücksetzen?`, tone: "red", ic: "shield", button: "Zurücksetzen",
      text: u.totp_required ? "Bei der nächsten Anmeldung richtet der Benutzer sie neu ein." : "Danach reicht für dieses Konto wieder das Passwort." }))
      run(b, async () => { await POST(`/api/users/${u.id}/totp-reset`); reload(); }, "Zurückgesetzt.");
  });
  qsa("[data-upk]", box).forEach((b) => b.onclick = async () => {
    const u = byId(b.dataset.upk);
    if (await confirmDialog({ title: `Passkeys von ${u.username} entfernen?`, text: "Alle Passkeys des Kontos werden ungültig und seine Sitzungen beendet. Die Anmeldung mit Passwort bleibt.", button: "Entfernen" }))
      run(b, async () => { await DEL(`/api/users/${u.id}/passkeys`); reload(); }, "Entfernt.");
  });
  qsa("[data-udel]", box).forEach((b) => b.onclick = async () => {
    const u = byId(b.dataset.udel);
    if (await confirmDialog({ title: `Konto ${u.username} löschen?`, text: "Der Benutzer wird sofort abgemeldet. Das Protokoll behält seine Einträge.", button: "Löschen" }))
      run(b, async () => { await DEL(`/api/users/${u.id}`); reload(); }, "Gelöscht.");
  });
};

SET_PAGES.protokoll = async (box) => {
  const users = (await GET("/api/users")).users;
  const draw = async (user) => {
    const r = await GET("/api/audit" + (user ? "?user=" + enc(user) : ""));
    box.innerHTML = `<div class="panel flush"><div class="panel-head"><div class="panel-title">Protokoll</div>
      <select data-auser aria-label="Konto" style="width:auto;min-width:180px"><option value="">Alle Konten</option>${users.map((u) => `<option ${u.username === user ? "selected" : ""}>${esc(u.username)}</option>`).join("")}</select></div>
      <p class="panel-intro" style="padding:0 16px">Wer wann was geändert hat – dazu An- und Abmeldungen, abgelehnte Versuche und jeder Zugriff auf Schlüssel und Dateien aus Sicherungen. Die letzten 500 Einträge, aufbewahrt 400 Tage.</p>
      ${r.entries.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Zeit</th><th>Konto</th><th>Was</th><th>Ergebnis</th><th>Von</th></tr></thead><tbody>
      ${r.entries.map((e) => `<tr><td data-l="Zeit" class="nowrap small">${esc(fmtTime(e.ts, true))}</td><td data-l="Konto">${esc(e.user)}</td>
        <td data-l="Was"><div>${esc(e.action)}</div>${e.target ? `<div class="t-sub mono">${esc(e.target)}</div>` : ""}</td>
        <td data-l="Ergebnis">${e.status < 300 ? pill("ok", "green") : e.status === 403 ? pill("keine Rechte", "amber") : e.status === 401 ? pill("abgelehnt", "rose") : pill("Fehler " + e.status, "rose")}</td>
        <td data-l="Von" class="mono small">${esc(e.ip)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="flush-pad">${empty("Noch keine Einträge")}</div>`}</div>`;
    qs("[data-auser]", box).onchange = (ev) => draw(ev.target.value);
  };
  await draw("");
};

// API tokens for monitoring: each reads GET /api/status and nothing else.
SET_PAGES.api = async (box) => {
  const draw = async () => {
    const r = await GET("/api/apitokens");
    const url = `${location.origin}/api/status`;
    box.innerHTML = `<div class="panel flush"><div class="panel-head"><div class="panel-title">API-Tokens für das Monitoring</div><button class="btn sm" type="button" data-tadd>${icon("plus")} Token anlegen</button></div>
      <p class="panel-intro" style="padding:0 16px">Checkmk, Zabbix, Uptime Kuma, Prometheus oder PK95 Monitoring fragen damit den Zustand der Appliance ab – dieselben Hinweise wie auf der Übersicht. Ein Token liest nur <code>/api/status</code>, sonst nichts; ändern kann er nichts.</p>
      ${r.tokens.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Token</th><th>Gültig</th><th>Zuletzt benutzt</th><th></th></tr></thead><tbody>
      ${r.tokens.map((t) => `<tr><td data-l="Token"><div class="t-main">${esc(t.name)}</div><div class="t-sub">angelegt ${esc(fmtTime(t.created, true))} von ${esc(t.created_by)} · <span class="mono">pk95pb_${esc(t.id)}_…</span></div></td>
        <td data-l="Gültig">${t.expired ? pill("abgelaufen", "rose") : t.expires ? `bis ${esc(fmtTime(t.expires))}` : '<span class="muted">unbegrenzt</span>'}</td>
        <td data-l="Zuletzt benutzt" class="small">${t.last_used ? `${esc(fmtAgo(t.last_used))} <span class="mono muted">${esc(t.last_ip || "")}</span>` : '<span class="muted">nie</span>'}</td>
        <td class="act"><div class="row-actions"><button class="ib red" type="button" title="Widerrufen" aria-label="Token ${esc(t.name)} widerrufen" data-tdel="${esc(t.id)}">${icon("trash")}</button></div></td></tr>`).join("")}
      </tbody></table></div>` : `<div class="flush-pad">${empty("Noch kein Token")}</div>`}</div>
      <div class="panel"><div class="panel-head"><div class="panel-title">So fragt das Monitoring ab</div></div>
        <p class="panel-intro">Die Antwort ist immer 200; der Zustand steht in <code>status</code>: <code>ok</code>, <code>warning</code> oder <code>critical</code>, dazu die Hinweise mit Text und Link.</p>
        ${codeBlock(`curl -s -H "Authorization: Bearer pk95pb_…" ${url}`)}
        <p class="panel-intro mt">Für Prometheus dieselbe Adresse mit <code>?format=prometheus</code> (Metriken <code>pk95pb_status</code>, <code>pk95pb_issues</code>, <code>pk95pb_last_backup_timestamp_seconds</code> …).</p>
        ${codeBlock(`curl -s -H "Authorization: Bearer pk95pb_…" "${url}?format=prometheus"`)}</div>`;
    bindCopy(box);
    qs("[data-tadd]", box).onclick = () => formDialog({
      title: "API-Token anlegen", ic: "link", button: "Anlegen", cls: "",
      text: "Der Token wird nur einmal angezeigt. Er liest den Zustand der Appliance und kann nichts ändern.",
      fields: [{ name: "name", label: "Name", placeholder: "z. B. Checkmk", wide: true, hint: "Wofür er gebraucht wird – damit er sich später zuordnen lässt." },
        { name: "days", label: "Gültig", type: "select", value: "365", wide: true, options: [["30", "30 Tage"], ["90", "90 Tage"], ["365", "1 Jahr"], ["0", "unbegrenzt"]] }],
      submit: async (v) => { const res = await POST("/api/apitokens", { name: v.name, days: Number(v.days) }); setTimeout(() => apiTokenDialog(res, url), 0); draw(); },
    });
    qsa("[data-tdel]", box).forEach((b) => b.onclick = async () => {
      const t = r.tokens.find((x) => x.id === b.dataset.tdel);
      if (await confirmDialog({ title: `Token ${t.name} widerrufen?`, text: "Das Monitoring, das ihn benutzt, bekommt danach keine Antwort mehr.", button: "Widerrufen" }))
        run(b, async () => { await DEL(`/api/apitokens/${enc(t.id)}`); draw(); }, "Widerrufen.");
    });
  };
  await draw();
};

// apiTokenDialog shows a new API token once; the appliance keeps only its hash.
function apiTokenDialog(res, url) {
  const d = openDialog(`
    ${dlgHead({ ic: "link", title: `Token „${esc(res.name)}“ angelegt`, text: "<b>Er wird nur jetzt angezeigt</b> – bitte gleich im Monitoring eintragen oder im Passwort-Manager ablegen." })}
    <div class="dlg-body">${codeBlock(res.token)}<p class="small muted mt">Abfrage:</p>${codeBlock(`curl -s -H "Authorization: Bearer ${res.token}" ${url}`)}</div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" data-done>Token ist gesichert</button></div>`);
  d.dataset.busy = "1"; // no close by clicking beside it
  bindCopy(d);
  qs("[data-done]", d).onclick = () => d.close();
}

// passkeyPanel lists the passkeys of the account; new ones need the password.
function passkeyPanel(el, r, reload) {
  const list = r.passkeys, works = passkeysWork();
  const why = byIP()
    ? `Passkeys gehören zu einem Hostnamen, über die IP-Adresse bietet der Browser sie nicht an. ${r.address ? `Bitte die Appliance über <a href="${esc(r.address)}/einstellungen/konto">${esc(r.address)}</a> öffnen.` : "Bitte die Appliance über einen Namen mit gültigem Zertifikat öffnen, z.&nbsp;B. hinter einem Reverse Proxy."}`
    : !window.isSecureContext ? "Passkeys brauchen HTTPS." : "Dieser Browser unterstützt keine Passkeys.";
  el.innerHTML = `<div class="panel-head"><div class="panel-title">Passkeys</div>${works ? `<button class="btn sm" type="button" data-pkadd>${icon("plus")} Passkey hinzufügen</button>` : ""}</div>
    <p class="panel-intro">Anmelden mit Fingerabdruck, Gesicht, Geräte-PIN oder Sicherheitsschlüssel – ohne Passwort und ohne Code. Das Passwort bleibt als zweiter Weg.</p>
    ${works ? "" : callout("blue", "Hier nicht möglich", why)}
    ${list.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Passkey</th><th>Für die Adresse</th><th>Zuletzt benutzt</th><th></th></tr></thead><tbody>
    ${list.map((p) => `<tr><td data-l="Passkey"><div class="t-main">${esc(p.name)}</div><div class="t-sub">angelegt ${esc(fmtTime(p.created, true))}</div></td>
      <td data-l="Für die Adresse"><span class="mono small">${esc(p.origin.replace(/^https:\/\//, ""))}</span></td>
      <td data-l="Zuletzt benutzt" class="small">${p.last_used ? esc(fmtAgo(p.last_used)) : '<span class="muted">nie</span>'}</td>
      <td class="act"><div class="row-actions"><button class="ib red" type="button" title="Entfernen" aria-label="Passkey ${esc(p.name)} entfernen" data-pkdel="${p.id}">${icon("trash")}</button></div></td></tr>`).join("")}
    </tbody></table></div>` : works ? `<p class="muted small">Noch kein Passkey eingerichtet.</p>` : ""}`;
  const add = qs("[data-pkadd]", el);
  if (add) add.onclick = () => formDialog({
    title: "Passkey hinzufügen", ic: "key", button: "Weiter", cls: "",
    text: `Danach fragt der Browser, wo der Passkey gespeichert wird. Er gilt nur für ${esc(location.host)}.`,
    fields: [{ name: "name", label: "Name", placeholder: "z. B. MacBook", wide: true, hint: "Damit du ihn später wiedererkennst." },
      { name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
    submit: async (v) => { await passkeyCreate(v); toast("Passkey hinzugefügt."); reload(); },
  });
  qsa("[data-pkdel]", el).forEach((b) => b.onclick = async () => {
    const p = list.find((x) => String(x.id) === b.dataset.pkdel);
    if (await confirmDialog({ title: `Passkey ${p.name} entfernen?`, text: "Damit ist keine Anmeldung mehr möglich. Den Eintrag auf dem Gerät oder im Passwort-Manager bitte dort löschen.", button: "Entfernen" }))
      run(b, async () => { await DEL(`/api/account/passkeys/${p.id}`); reload(); }, "Entfernt.");
  });
}

// totpPanel shows the state of the two-factor sign-in and its actions.
function totpPanel(el, tf, reload) {
  const head = `<div class="panel-head"><div class="panel-title">Zwei-Faktor-Anmeldung</div>${tf.enabled ? pill("An", "green", true) : pill("Aus")}</div>`;
  if (!tf.enabled) {
    el.innerHTML = `${head}<p class="panel-intro">Schützt die Anmeldung zusätzlich mit einem 6-stelligen Code aus einer Authenticator-App (TOTP), z.&nbsp;B. Microsoft oder Google Authenticator, Bitwarden, 1Password. Wer nur das Passwort kennt, kommt dann nicht mehr hinein.</p>
      <div><button class="btn" type="button" data-setup>${icon("shield")} Einrichten</button></div>`;
    qs("[data-setup]", el).onclick = () => totpSetup(reload);
    return;
  }
  const low = tf.recovery_left < 4;
  el.innerHTML = `${head}<p class="panel-intro">Eingeschaltet seit ${esc(fmtTime(tf.since, true))}. Bei der Anmeldung fragt die Appliance nach dem Passwort und dem Code aus der Authenticator-App.</p>
    <table class="kv"><tr><td>Wiederherstellungscodes</td><td>${tf.recovery_left} übrig ${low ? pill("Bald neue erzeugen", "amber") : ""}<div class="t-sub">Für die Anmeldung, wenn das Telefon fehlt. Jeder Code gilt einmal.</div></td></tr></table>
    <div class="btn-row mt"><button class="btn gray" type="button" data-rec>${icon("key")} Neue Wiederherstellungscodes</button><button class="btn gray" type="button" data-off>Ausschalten</button></div>`;
  qs("[data-rec]", el).onclick = () => formDialog({
    title: "Neue Wiederherstellungscodes", ic: "key", button: "Erzeugen", cls: "",
    text: "Die bisherigen Codes werden damit ungültig.",
    fields: [{ name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
    submit: async (v) => { const r = await POST("/api/account/totp/recovery", v); setTimeout(() => recoveryDialog(r.recovery, reload), 0); },
  });
  qs("[data-off]", el).onclick = () => formDialog({
    title: "Zwei-Faktor-Anmeldung ausschalten", ic: "warn", tone: "red", button: "Ausschalten", cls: "",
    text: "Danach reicht wieder das Passwort für die Anmeldung. Der Eintrag in der Authenticator-App kann gelöscht werden.",
    fields: [{ name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
    submit: async (v) => { await POST("/api/account/totp/disable", v); toast("Zwei-Faktor-Anmeldung ausgeschaltet."); reload(); },
  });
}

async function totpSetup(reload) {
  let r;
  try { r = await POST("/api/account/totp/setup"); } catch (err) { return toastErr(err); }
  const steps = `<div class="totp-setup">
      <div class="qr-box" title="${esc(r.issuer)} – ${esc(r.account)}">${r.qr}</div>
      <div class="totp-steps"><ol>
        <li>In der Authenticator-App einen neuen Eintrag hinzufügen und den <b>QR-Code scannen</b>.</li>
        <li>Kein Scanner zur Hand? Diesen Schlüssel von Hand eingeben (zeitbasiert, 6 Stellen):${codeBlock(r.secret)}</li>
        <li>Den Code eingeben, den die App jetzt anzeigt.</li></ol></div></div>`;
  formDialog({
    title: "Zwei-Faktor-Anmeldung einrichten", ic: "shield", button: "Einschalten", cls: "",
    fields: [{ type: "html", wide: true, html: steps },
      { name: "code", label: "Code aus der App", mono: true, placeholder: "123456", autocomplete: "one-time-code", wide: true },
      { name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
    onMount: (d) => { bindCopy(d); const c = qs('[name="code"]', d); c.setAttribute("inputmode", "numeric"); c.classList.add("otp-input"); c.focus(); },
    submit: async (v) => { const res = await POST("/api/account/totp/enable", v); setTimeout(() => recoveryDialog(res.recovery, reload, true), 0); },
  });
}

// recoveryDialog shows new recovery codes once; they cannot be shown again.
function recoveryDialog(codes, reload, fresh) {
  const text = codes.join("\n");
  const d = openDialog(`
    ${dlgHead({ ic: "key", title: fresh ? "Eingeschaltet – Wiederherstellungscodes sichern" : "Neue Wiederherstellungscodes", text: "Mit diesen Codes kommst du hinein, wenn das Telefon verloren oder kaputt ist. Jeder Code gilt einmal. <b>Sie werden nur jetzt angezeigt</b> – bitte ausdrucken oder im Passwort-Manager ablegen." })}
    <div class="dlg-body"><div class="recovery-codes">${codes.map((c) => `<span>${esc(c)}</span>`).join("")}</div></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-copy="${esc(text)}">${icon("copy")} Kopieren</button><button class="btn gray" type="button" data-file>${icon("download")} Als Datei laden</button><span class="spacer"></span><button class="btn" type="button" data-done>Codes sind gesichert</button></div>`);
  d.dataset.busy = "1"; // no close by clicking beside it
  bindCopy(d);
  qs("[data-file]", d).onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`PK95 ProxBackup – Wiederherstellungscodes (${state.user})\n\n${text}\n`], { type: "text/plain" }));
    a.download = "pk95proxbackup-wiederherstellungscodes.txt";
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  qs("[data-done]", d).onclick = () => d.close();
  d.addEventListener("close", reload);
}

// notesHTML renders release notes (Markdown headings and lists only).
function notesHTML(md) {
  let html = "", list = false;
  for (const raw of String(md || "").split("\n")) {
    const line = raw.trim();
    const item = /^[-*] (.*)/.exec(line);
    if (item) { if (!list) { html += "<ul>"; list = true; } html += `<li>${esc(item[1])}</li>`; continue; }
    if (list) { html += "</ul>"; list = false; }
    if (!line) continue;
    const h = /^#+ (.*)/.exec(line);
    html += h ? `<b>${esc(h[1])}</b>` : `<div>${esc(line)}</div>`;
  }
  return html + (list ? "</ul>" : "");
}

const UPDATE_STEPS = [["downloading", "Laden"], ["verifying", "Prüfsumme"], ["installing", "Probelauf und Einsetzen"], ["restarting", "Neustart"]];

// selfAutoLine shows the plan for installing new versions of the appliance automatically.
function selfAutoLine(u) {
  const a = u.auto || {};
  const edit = can("admin") ? `<button class="link-btn small" type="button" data-selfauto>${a.enabled ? "ändern" : "einrichten"}</button>` : "";
  if (!a.enabled) return `<div class="sys-auto mt">${icon("clock", "sm")}<span class="muted">Neue Versionen automatisch installieren: aus</span>${edit}</div>`;
  const days = a.weekdays.length === 7 ? "täglich" : a.weekdays.slice().sort().map((d) => DAY_SHORT[d - 1]).join(", ");
  return `<div class="sys-auto mt">${icon("clock", "sm")}<span>Neue Versionen automatisch installieren: ${esc(days)} um ${esc(a.time)}${a.next ? ` <span class="muted">· nächster Termin ${esc(fmtTime(a.next, true))}</span>` : ""}</span>${edit}</div>
    ${a.waiting?.length ? `<p class="small muted">Das geplante Update wartet, bis fertig ist: ${a.waiting.map(esc).join(", ")}.</p>` : ""}
    ${a.postponed ? `<p class="small warnc">Zuletzt verschoben: ${esc(a.postponed)}</p>` : ""}`;
}

function selfAutoForm(u, done) {
  const a = u.auto || {};
  formDialog({ title: "Neue Versionen automatisch installieren", ic: "clock",
    text: "Zum Termin sieht die Appliance bei GitHub nach und installiert eine neue Version selbst. Sie startet dabei neu und ist etwa eine Minute nicht erreichbar; Sicherungen in Proxmox VE laufen weiter. Kopiert sie gerade auf eine USB- oder Archiv-Platte, läuft ein Restore-Test oder ein Systemupdate, wartet sie bis zu drei Stunden – sonst folgt das Update zum nächsten Termin. Startet die neue Version nicht, kehrt sie von selbst zur bisherigen zurück.",
    fields: [
      { name: "enabled", label: "Neue Versionen automatisch installieren", type: "checkbox", value: a.enabled, wide: true },
      { type: "html", name: "weekdays", html: `<span class="fl">Wochentage</span>${dayPick(a.weekdays, "data-wd")}<span class="err" hidden></span>` },
      { name: "time", label: "Uhrzeit", type: "time", value: a.time || "05:00", hint: "Am besten eine Zeit ohne Sicherungen und USB-Kopien." },
    ],
    submit: async (v, d) => {
      v.weekdays = pickedDays(d);
      await PUT("/api/update/auto", v);
      toast(v.enabled ? "Neue Versionen werden automatisch installiert." : "Automatisches Installieren ausgeschaltet.");
      await done();
    } });
}

async function updatePanel(box) {
  const draw = (u) => {
    if (!box.isConnected) return;
    const busy = UPDATE_STEPS.some(([k]) => k === u.phase);
    const step = UPDATE_STEPS.findIndex(([k]) => k === u.phase);
    box.innerHTML = `<table class="kv">
        <tr><td>Installiert</td><td>PK95 ProxBackup ${esc(u.current)}</td></tr>
        <tr><td>Neueste Version</td><td>${u.latest ? esc(u.latest) + " " + (u.available ? pill("neu", "blue") : pill("aktuell", "green")) + (u.published ? `<div class="t-sub">veröffentlicht ${esc(fmtTime(u.published))}</div>` : "") : '<span class="muted">noch nicht nachgesehen</span>'}</td></tr>
        <tr><td>Nachgesehen</td><td>${u.checked ? esc(fmtAgo(u.checked)) : "nie"}${u.error ? `<div class="t-sub bad">${esc(u.error)}</div>` : ""}</td></tr></table>
      ${u.available && u.notes ? `<div class="mt"><div class="fl">Was ist neu in ${esc(u.latest)}</div><div class="notes">${notesHTML(u.notes)}</div></div>` : ""}
      ${busy ? `<div class="mt phase-line"><span class="spinner"></span><span>Update auf ${esc(u.latest)} läuft …</span></div>
        <div class="steps-mini mt">${UPDATE_STEPS.map(([k, l], i) => `<span class="${i < step ? "done" : i === step ? "on" : ""}">${i < step ? "✓ " : ""}${esc(l)}</span>`).join("<span>›</span>")}</div>` : ""}
      ${u.phase === "failed" ? `<div class="mt">${callout("red", "Update nicht installiert", esc(u.phase_error || ""))}</div>` : ""}
      ${u.available && !u.can_install ? `<div class="mt">${callout("yellow", "Von hier aus nicht möglich", esc(u.reason || ""))}</div>` : ""}
      <div class="flex mt">
        ${u.available ? `<button class="btn" type="button" data-install ${busy || !u.can_install ? "disabled" : ""}>${icon("download")} Auf ${esc(u.latest)} aktualisieren</button>` : ""}
        <button class="btn gray" type="button" data-check ${busy ? "disabled" : ""}>${icon("refresh")} Nach Updates suchen</button>
        ${/^https:\/\/github\.com\//.test(u.url || "") ? `<a class="btn gray" href="${esc(u.url)}" target="_blank" rel="noopener">${icon("external")} Release</a>` : ""}</div>
      <label class="check mt"><input type="checkbox" data-auto ${u.auto_check ? "checked" : ""}><span class="ct"><span>Zweimal täglich nach Updates suchen</span>
        <small>Fragt nur bei GitHub nach der neuesten Version; übertragen wird dabei allein die installierte Versionsnummer.</small></span></label>
      ${selfAutoLine(u)}`;
    const ib = qs("[data-install]", box);
    if (ib) ib.onclick = async () => {
      const cur = await GET("/api/update");
      const busy = cur.busy || [];
      const ok = await confirmDialog({ title: `Auf Version ${u.latest} aktualisieren?`,
        text: (busy.length ? `<b>Gerade läuft:</b> ${busy.map(esc).join(", ")}. Ein Neustart unterbricht das; die Appliance nimmt es danach wieder auf, soweit möglich. Besser warten, bis es fertig ist.<br><br>` : "") +
          "Die Appliance lädt das Programm, prüft die Prüfsumme, testet es und startet neu. Die Oberfläche ist dabei etwa eine Minute nicht erreichbar; Sicherungen, die Proxmox gerade schreibt, laufen weiter. Startet die neue Version nicht, kehrt die Appliance von selbst zur jetzigen zurück.",
        button: busy.length ? "Trotzdem aktualisieren" : "Jetzt aktualisieren", tone: busy.length ? "red" : "", ic: "download" });
      if (!ok) return;
      await run(ib, async () => { draw(await POST("/api/update/install")); poll(u.latest); });
    };
    qs("[data-check]", box).onclick = (e) => run(e.currentTarget, async () => { const r = await POST("/api/update/check"); draw(r); toast(r.available ? `Version ${r.latest} ist verfügbar.` : "Die Appliance ist auf dem neuesten Stand."); });
    const sa = qs("[data-selfauto]", box);
    if (sa) sa.onclick = () => selfAutoForm(u, async () => draw(await GET("/api/update")));
    qs("[data-auto]", box).onchange = async (e) => { try { draw(await PUT("/api/update", { auto_check: e.target.checked })); } catch (err) { toastErr(err); } };
    if (busy) poll(u.latest);
  };
  let polling = false;
  const poll = async (version) => {
    if (polling) return;
    polling = true;
    while (box.isConnected) {
      await sleep(1500);
      let u;
      try { u = await GET("/api/update"); } catch (e) { break; }
      if (u.current === version) { polling = false; state.version = u.current; draw(u); toast(`Version ${version} ist installiert.`); return; }
      if (u.phase === "restarting") break;
      draw(u);
      if (!UPDATE_STEPS.some(([k]) => k === u.phase)) { polling = false; return; }
    }
    if (box.isConnected) waitForRestart(`Update auf ${version} wird installiert …`, version);
  };
  try { draw(await GET("/api/update")); } catch (e) { box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
}

async function selfBackupPanel(box) {
  const draw = (sb) => {
    if (!box.isConnected) return;
    if (!sb.has_key) {
      box.innerHTML = `<p class="panel-intro">Verbindungen, Pläne, Konten und die Konfiguration des Backup-Servers werden einmal täglich verschlüsselt in den Datastore geschrieben – und wandern so auch auf die Wechselplatten. Fällt die VM aus, ist eine neue Appliance in wenigen Minuten wieder eingerichtet.</p>
        <form class="form" data-sbset novalidate><div class="form-error" hidden></div><div class="form-grid">
          ${field({ name: "password", label: "Wiederherstellungs-Passwort", type: "password", autocomplete: "new-password", hint: "Mindestens 12 Zeichen. Ohne dieses Passwort lässt sich die Sicherung nicht öffnen – im Passwort-Manager oder ausgedruckt beim Notfallordner aufbewahren, nicht nur auf dieser Appliance." })}
          ${field({ name: "repeat", label: "Passwort wiederholen", type: "password", autocomplete: "new-password" })}
        </div><div class="flex"><button class="btn" type="submit">${icon("lock")} Festlegen und Sicherung einschalten</button>
          <button class="btn gray" type="button" data-sbrestore>${icon("restore")} Aus Sicherung wiederherstellen</button></div></form>`;
      const f = qs("[data-sbset]", box);
      f.onsubmit = async (e) => {
        e.preventDefault();
        try { showErrors(f, null); const v = formValues(f); draw(await PUT("/api/selfbackup", { enabled: true, password: v.password, repeat: v.repeat })); toast("Eingeschaltet – die erste Sicherung läuft."); setTimeout(reload, 2500); }
        catch (err) { showErrors(f, err); }
      };
    } else {
      const ok = sb.last_ok && !sb.last_error;
      box.innerHTML = `<table class="kv">
          <tr><td>Status</td><td>${sb.enabled ? pill("Täglich", "green", true) : pill("Ausgeschaltet", "amber", true)}${sb.running ? " " + pill("Läuft", "blue", true, true) : ""}</td></tr>
          <tr><td>Letzte Sicherung</td><td>${sb.last_ok ? `${esc(fmtTime(sb.last_ok, true))} <span class="muted">(${esc(fmtAgo(sb.last_ok))})</span>` : '<span class="muted">noch keine</span>'}${sb.last_error ? `<div class="t-sub bad">${esc(sb.last_error)}</div>` : ""}</td></tr>
          <tr><td>Ziel</td><td>${(sb.dest_names || []).length ? sb.dest_names.map(esc).join("<br>") : '<span class="muted">Automatisch</span>'}${can("admin") ? ` <button class="link-btn" type="button" data-sbdest>Ändern</button>` : ""}</td></tr>
          ${(sb.targets || []).length ? `<tr><td>Abgelegt in</td><td>${sb.targets.map(esc).join("<br>")}<div class="t-sub">Namespace pk95-appliance, Gruppe host/pk95proxbackup, die letzten 14 Stände${sb.last_size ? " · " + esc(fmtBytes(sb.last_size)) : ""}</div></td></tr>` : ""}</table>
        <label class="check mt"><input type="checkbox" data-sbon ${sb.enabled ? "checked" : ""}><span class="ct"><span>Täglich sichern</span><small>Die Wechselplatten-Sätze kopieren die Sicherung automatisch mit.</small></span></label>
        <div class="flex mt">
          <button class="btn gray" type="button" data-sbrun ${sb.running ? "disabled" : ""}>${icon("play")} Jetzt sichern</button>
          <a class="btn gray" href="/api/selfbackup/download" download>${icon("download")} Als Datei laden</a>
          <button class="btn gray" type="button" data-sbpw>${icon("key")} Passwort ändern</button>
          <button class="btn gray" type="button" data-sbrestore>${icon("restore")} Wiederherstellen …</button></div>
        ${!ok && sb.enabled && !sb.running && !sb.last_ok ? `<p class="muted small mt">Die erste Sicherung läuft gleich nach dem Einschalten; Voraussetzung ist ein Datastore auf einem Backup-Server.</p>` : ""}`;
      const dst = qs("[data-sbdest]", box);
      if (dst) dst.onclick = () => selfBackupDestDialog((x) => { draw(x); follow(); });
      qs("[data-sbon]", box).onchange = async (e) => { try { draw(await PUT("/api/selfbackup", { enabled: e.target.checked })); } catch (err) { toastErr(err); draw(sb); } };
      qs("[data-sbrun]", box).onclick = (e) => run(e.currentTarget, async () => draw(await POST("/api/selfbackup/run")), "Konfiguration gesichert.");
      qs("[data-sbpw]", box).onclick = () => formDialog({ title: "Wiederherstellungs-Passwort ändern", ic: "key",
        text: "Neue Sicherungen werden mit dem neuen Passwort verschlüsselt. Ältere Stände in den Datastores und auf den Wechselplatten lassen sich weiterhin nur mit dem bisherigen öffnen.",
        fields: [{ name: "password", label: "Neues Passwort", type: "password", autocomplete: "new-password", hint: "Mindestens 12 Zeichen.", wide: true }, { name: "repeat", label: "Wiederholen", type: "password", autocomplete: "new-password", wide: true }],
        button: "Ändern", submit: async (v) => { draw(await PUT("/api/selfbackup", { enabled: sb.enabled, password: v.password, repeat: v.repeat })); toast("Passwort geändert."); } });
    }
    qs("[data-sbrestore]", box).onclick = () => restoreConfigDialog();
  };
  const reload = async () => { try { draw(await GET("/api/selfbackup")); } catch (e) { /* keep */ } };
  // after a change that starts a run: show where it landed once it is done
  const follow = async () => {
    for (let i = 0; i < 60 && box.isConnected; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try { const x = await GET("/api/selfbackup"); draw(x); if (!x.running) return; } catch (e) { return; }
    }
  };
  try { draw(await GET("/api/selfbackup")); } catch (e) { box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
}

// selfBackupDestDialog chooses the datastores the backup of the appliance goes to.
async function selfBackupDestDialog(draw) {
  let r;
  try { r = await GET("/api/selfbackup/targets"); } catch (e) { return toastErr(e); }
  const auto = r.choices.filter((c) => c.auto).map((c) => `${c.server}: ${c.store}`);
  const list = r.choices.length ? r.choices.map((c) => `<label class="check"><input type="checkbox" value="${esc(c.id)}" ${r.dest.includes(c.id) ? "checked" : ""}><span class="ct"><span>${esc(c.store)}</span><small>${esc(c.server)}</small></span></label>`).join("")
    : '<p class="muted small">Kein Datastore gefunden. Wechsel- und Archiv-Platten kommen nicht in Frage, sie kopieren die Sicherung ohnehin mit.</p>';
  formDialog({
    title: "Ziel der Sicherung", ic: "archive", button: "Speichern",
    text: "Wohin die verschlüsselte Konfiguration der Appliance täglich geschrieben wird. Mehrere Ziele sind möglich.",
    fields: [
      { name: "mode", type: "radio", label: "Ziel", value: r.dest.length ? "pick" : "auto", options: [["auto", "Automatisch"], ["pick", "Selbst wählen"]],
        hint: auto.length ? `Automatisch: ${auto.join(", ")}` : "Automatisch: alle festen Datastores." },
      { type: "html", name: "dest", wide: true, html: `<div class="check-list">${list}</div><span class="err" hidden></span>` },
    ],
    onMount: (d) => {
      const show = () => { qs('[data-field="dest"]', d).hidden = formValues(qs("form", d)).mode !== "pick"; };
      qsa('[name="mode"]', d).forEach((i) => i.addEventListener("change", show));
      show();
    },
    submit: async (v, d) => {
      const dest = v.mode === "pick" ? qsa('[data-field="dest"] input:checked', d).map((i) => i.value) : [];
      if (v.mode === "pick" && !dest.length) throw new Error("Mindestens einen Datastore wählen.");
      draw(await PUT("/api/selfbackup/targets", { dest }));
      toast(dest.length ? "Ziel gespeichert – die Sicherung läuft." : "Ziel: automatisch.");
    },
  });
}

// restoreConfigDialog replaces the configuration with a backup from a datastore or a file.
async function restoreConfigDialog() {
  let found = [];
  try { found = (await GET("/api/selfbackup/found")).backups || []; } catch (e) { /* only the file then */ }
  const opts = found.slice(0, 12).map((b, i) => [String(i), `${fmtTime(b.time, true)} · ${b.store}`, `${b.server_name} · ${fmtBytes(b.size)}`]);
  formDialog({
    title: "Konfiguration wiederherstellen", ic: "restore", tone: "red", button: "Wiederherstellen und neu starten",
    text: "Ersetzt alle Einstellungen dieser Appliance – Verbindungen, Pläne, Konten – und die Konfiguration des lokalen Backup-Servers durch den Stand der Sicherung. Danach startet die Appliance neu; angemeldet wird mit den Zugangsdaten aus der Sicherung. Die bisherige Datenbank bleibt als before-restore.db erhalten.",
    fields: [
      ...(opts.length ? [{ name: "pick", label: "Sicherung", type: "radio", value: "0", options: [...opts, ["file", "Aus einer Datei", ".pk95cfg von „Als Datei laden“"]] }] :
        [{ type: "html", name: "nofound", wide: true, html: `<p class="small muted">In den erreichbaren Datastores liegt keine Sicherung. Eine Wechselplatte mit Sicherung lässt sich unter Wechselplatten → „Fremde Platte einlesen“ einbinden – oder die Datei hochladen.</p>` }]),
      { type: "html", name: "file", wide: true, html: `<div data-filebox ${opts.length ? "hidden" : ""}><label class="fl" for="f-cfgfile">Sicherungsdatei</label><input type="file" id="f-cfgfile" accept=".pk95cfg,application/octet-stream"><span class="err" hidden></span></div>` },
      { name: "password", label: "Wiederherstellungs-Passwort", type: "password", autocomplete: "off", wide: true },
    ],
    onMount: (d) => qsa('[name="pick"]', d).forEach((x) => x.onchange = () => { qs("[data-filebox]", d).hidden = x.value !== "file"; }),
    submit: async (v, d) => {
      const useFile = !opts.length || v.pick === "file";
      let r;
      if (useFile) {
        const f = qs("#f-cfgfile", d).files[0];
        if (!f) throw Object.assign(new Error("Bitte die Sicherungsdatei wählen."), { fields: { file: "Bitte die Sicherungsdatei (.pk95cfg) wählen." } });
        const fd = new FormData();
        fd.append("file", f); fd.append("password", v.password);
        r = await upload("/api/selfbackup/restore", fd);
      } else {
        const b = found[+v.pick];
        r = await POST("/api/selfbackup/restore", { server_id: b.server_id, store: b.store, time: b.time, password: v.password });
      }
      d.close();
      waitForRestart(`Konfiguration von ${r.host} (${fmtTime(r.created)}) wird eingespielt …`);
      return false;
    },
  });
}

render();
