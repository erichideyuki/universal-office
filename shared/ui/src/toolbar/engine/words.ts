// What the engine says by itself, by the names of its table of words (uui_core::Words).
import { pickLabels, type UiLang } from '../../i18n.js';
import type { LabelTable } from '../types.js';

const L = (en: string, pt: string, es: string): LabelTable => ({ en, pt, es });

const WORDS: Record<string, LabelTable> = {
  close: L('Close', 'Fechar', 'Cerrar'),
  more: L('More', 'Mais', 'Más'),
  menu_bar: L('Menus', 'Menus', 'Menús'),
  context_menu: L('Context', 'Contexto', 'Contexto'),
  settings: L('Settings', 'Configurações', 'Configuración'),
  more_tabs: L('More tabs', 'Mais guias', 'Más pestañas'),
  move_bar: L('Move', 'Mover', 'Mover'),
  toolbars: L('Toolbars', 'Barras de ferramentas', 'Barras de herramientas'),
  let_loose: L('Let loose', 'Soltar', 'Soltar'),
  put_back: L('Put back', 'Pôr de volta', 'Volver a colocar'),
  hide: L('Hide', 'Ocultar', 'Ocultar'),
  lock_toolbars: L('Lock the toolbars', 'Bloquear as barras de ferramentas', 'Bloquear las barras de herramientas'),
  first_arrangement: L('Restore the arrangement', 'Restaurar a disposição', 'Restaurar la disposición'),
  show_ribbon: L('Show the ribbon', 'Mostrar a faixa de opções', 'Mostrar la cinta de opciones'),
  collapse_to_toolbars: L('Collapse into toolbars', 'Recolher em barras de ferramentas', 'Contraer en barras de herramientas'),
  loose: L('Loose', 'Solta', 'Suelta'),
  side_top: L('Top', 'Em cima', 'Arriba'),
  side_bottom: L('Bottom', 'Embaixo', 'Abajo'),
  side_start: L('Start', 'Início', 'Inicio'),
  side_end: L('End', 'Fim', 'Fin'),
  row: L('row', 'linha', 'fila'),
  column: L('column', 'coluna', 'columna'),
  place: L('place', 'lugar', 'lugar'),
};

export const RIBBON_NAME: LabelTable = L('Ribbon', 'Faixa de opções', 'Cinta de opciones');

export const wordsIn = (lang: UiLang): Record<string, string> =>
  Object.fromEntries(Object.entries(WORDS).map(([name, l]) => [name, pickLabels(lang, l)]));
