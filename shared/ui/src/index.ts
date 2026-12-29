// @universal-office/ui — interface COMPARTILHADA dos web components (Write,
// Sheet, Slides e os viewers): idioma da interface (i18n.ts), barra de
// controles dos viewers (viewer-controls.ts), o diálogo "fontes no arquivo"
// (font-embedding-dialog.ts), o framework das barras dos editores (toolbar/:
// comandos, barra compacta, ribbon, menus, diálogo) e o registro global de
// plugins dos elementos (plugin-registry.ts), o claro/escuro pelo `color-scheme`
// do contexto (color-scheme.ts), a limpeza do endereço de hiperlink digitado ou
// colado (link-address.ts) e a conversão da imagem que o Office não guarda para PNG
// (picture-file.ts). O que não é interface fica fora: a resolução de
// fontes em @universal-office/font-resolver, os motores no núcleo Rust (core/).
export * from './i18n.js';
export * from './viewer-controls.js';
export * from './font-embedding-dialog.js';
export * from './toolbar/index.js';
export * from './plugin-registry.js';
export * from './color-scheme.js';
export * from './link-address.js';
export * from './progress-dialog.js';
export * from './picture-file.js';
export * from './picture-shrink.js';
