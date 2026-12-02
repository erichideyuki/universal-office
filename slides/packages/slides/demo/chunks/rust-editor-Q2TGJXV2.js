import {
  DEFAULT_LIMITS,
  DecodeError,
  EncodeError,
  Reader,
  Writer,
  bitAt,
  currentSlidesModule,
  loadSlidesModule,
  tagIndex
} from "./chunk-GFUPCMQY.js";
import {
  bindRender
} from "./chunk-WATTS2EI.js";

// ../../../core/crates/uo-wasm/js/gen/slides-edit.ts
var MAGIC = new Uint8Array([85, 79, 83, 69]);
var SCHEMA_HASH = new Uint8Array([44, 231, 245, 21, 114, 252, 16, 254]);
var MSG_APPLY = 0;
var MSG_EDIT_RESULT = 1;
var MSG_BLANK = 2;
var MSG_CLIP = 3;
var MSG_QUERY = 4;
var MSG_QUERY_RESULT = 5;
var MSG_FONT_REQUESTS = 6;
var MSG_FONT_FACES = 7;
var MSG_SAVE_RESULT = 8;
function writeApply(w, v, t) {
  void t;
  writeOp(w, v.op, t);
}
function readEditResult(r, t) {
  void t;
  const f_outcome = readApplyOutcome(r, t);
  const f_state = readUiState(r, t);
  const f_changes = r.list(16, () => readPartChange(r, t));
  const o = { outcome: f_outcome, state: f_state, changes: f_changes };
  return o;
}
function writeBlank(w, v, t) {
  void t;
  writeBlankDeckOptions(w, v.opts, t);
}
function readClip(r, t) {
  void t;
  const f_clip = readShapeClip(r, t);
  const o = { clip: f_clip };
  return o;
}
function writeQuery(w, v, t) {
  void t;
  writeQueryOp(w, v.q, t);
}
function readQueryResult(r, t) {
  void t;
  const f_r = readQueryAnswer(r, t);
  const o = { r: f_r };
  return o;
}
function readFontRequests(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_embed = bitAt(bm, 0);
  const f_subset = bitAt(bm, 1);
  const f_requests = r.list(16, () => readFaceRequest(r, t));
  const o = { embed: f_embed, subset: f_subset, requests: f_requests };
  return o;
}
function writeFontFaces(w, v, t) {
  void t;
  w.len(v.faces.length);
  for (const e0 of v.faces) {
    writeOptBytes(w, e0, t);
  }
}
function readSaveResult(r, t) {
  void t;
  const f_bytes = r.bytes();
  const f_embedded = r.list(8, () => r.utf16());
  const f_skipped = r.list(16, () => readSkipped(r, t));
  const o = { bytes: f_bytes, embedded: f_embedded, skipped: f_skipped };
  return o;
}
function readApplyOutcome(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "ok", v: readOutcome(r, t) };
      break;
    case 1:
      out = { t: "err", v: r.utf16() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ApplyOutcome`);
  }
  return out;
}
function readOutcome(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "nothing" };
      break;
    case 1:
      out = { t: "bool", v: r.bool() };
      break;
    case 2:
      out = { t: "index", v: r.i32() };
      break;
    case 3:
      out = Object.assign(readOptUtf16(r, t), { t: "shape" });
      break;
    case 4:
      out = { t: "count", v: r.f64() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of Outcome`);
  }
  return out;
}
function readOptUtf16(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.utf16();
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeOptBytes(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.bytes(v.value);
  }
}
function readUiState(r, t) {
  void t;
  const bm = r.bitmap(8);
  const f_index = r.u32();
  let f_selected;
  if (bitAt(bm, 0)) f_selected = r.utf16();
  const f_can_undo = bitAt(bm, 1);
  const f_can_redo = bitAt(bm, 2);
  let f_undo_label;
  if (bitAt(bm, 3)) f_undo_label = r.utf16();
  let f_redo_label;
  if (bitAt(bm, 4)) f_redo_label = r.utf16();
  const f_dirty = bitAt(bm, 5);
  const f_slides = r.u32();
  const f_embed = bitAt(bm, 6);
  const f_subset = bitAt(bm, 7);
  const o = { index: f_index, canUndo: f_can_undo, canRedo: f_can_redo, dirty: f_dirty, slides: f_slides, embed: f_embed, subset: f_subset };
  if (f_selected !== void 0) o.selected = f_selected;
  if (f_undo_label !== void 0) o.undoLabel = f_undo_label;
  if (f_redo_label !== void 0) o.redoLabel = f_redo_label;
  return o;
}
function readPartChange(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_name = r.utf16();
  let f_bytes;
  if (bitAt(bm, 0)) f_bytes = r.bytes();
  const o = { name: f_name };
  if (f_bytes !== void 0) o.bytes = f_bytes;
  return o;
}
function readSkipped(r, t) {
  void t;
  const f_family = r.utf16();
  const f_reason = readSkipReason(r, t);
  const o = { family: f_family, reason: f_reason };
  return o;
}
var SKIP_REASON_TAGS = ["common", "license", "unavailable", "alreadyEmbedded"];
var SKIP_REASON_INDEX = new Map(SKIP_REASON_TAGS.map((s, i) => [s, i]));
function readSkipReason(r, t) {
  void t;
  return SKIP_REASON_TAGS[r.tag("SkipReason", SKIP_REASON_TAGS.length)];
}
var VARIANT_TAGS = ["regular", "bold", "italic", "boldItalic"];
var VARIANT_INDEX = new Map(VARIANT_TAGS.map((s, i) => [s, i]));
function readVariant(r, t) {
  void t;
  return VARIANT_TAGS[r.tag("Variant", VARIANT_TAGS.length)];
}
function readFaceRequest(r, t) {
  void t;
  const f_family = r.utf16();
  const f_variant = readVariant(r, t);
  const o = { family: f_family, variant: f_variant };
  return o;
}
function writeQueryOp(w, v, t) {
  void t;
  switch (v.t) {
    case "findText":
      w.u32(0);
      writeQueryFind(w, v, t);
      break;
    case "defaultNewLayout":
      w.u32(1);
      break;
    case "fontEmbedding":
      w.u32(2);
      break;
    case "slide":
      w.u32(3);
      writeQuerySlide(w, v, t);
      break;
    case "findShapes":
      w.u32(4);
      writeQueryFind(w, v, t);
      break;
    case "layouts":
      w.u32(5);
      break;
    case "slideLayout":
      w.u32(6);
      writeQuerySlide(w, v, t);
      break;
    case "properties":
      w.u32(7);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of QueryOp`);
  }
}
function writeQueryFind(w, v, t) {
  void t;
  w.bitmap([!!v.matchCase]);
  w.utf16(v.query);
}
function writeQuerySlide(w, v, t) {
  void t;
  w.i32(v.i);
}
function readQueryAnswer(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "hits", v: r.list(16, () => readTupI32Utf16(r, t)) };
      break;
    case 1:
      out = Object.assign(readOptUtf16(r, t), { t: "layout" });
      break;
    case 2:
      out = Object.assign(readEmbeddingState(r, t), { t: "embedding" });
      break;
    case 3:
      out = Object.assign(readEdSlide(r, t), { t: "slide" });
      break;
    case 4:
      out = { t: "found", v: r.list(16, () => readFoundShape(r, t)) };
      break;
    case 5:
      out = { t: "layouts", v: r.list(32, () => readLayoutRow(r, t)) };
      break;
    case 6:
      out = Object.assign(readDocProperties(r, t), { t: "properties" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of QueryAnswer`);
  }
  return out;
}
function readFoundShape(r, t) {
  void t;
  const f_slide = r.i32();
  const f_shape = r.i32();
  const o = { slide: f_slide, shape: f_shape };
  return o;
}
function readLayoutRow(r, t) {
  void t;
  const f_path = r.utf16();
  const f_name = r.utf16();
  const f_type = r.utf16();
  const f_master = r.utf16();
  const o = { path: f_path, name: f_name, type: f_type, master: f_master };
  return o;
}
function readEdSlide(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_exists = bitAt(bm, 0);
  const f_hidden = bitAt(bm, 1);
  let f_bg_color;
  if (bitAt(bm, 2)) f_bg_color = r.utf16();
  let f_transition;
  if (bitAt(bm, 3)) f_transition = readEdTransition(r, t);
  const f_steps = r.list(16, () => readEdStep(r, t));
  const f_shapes = r.list(40, () => readEdShape(r, t));
  const o = { exists: f_exists, hidden: f_hidden, steps: f_steps, shapes: f_shapes };
  if (f_bg_color !== void 0) o.bgColor = f_bg_color;
  if (f_transition !== void 0) o.transition = f_transition;
  return o;
}
function readEdTransition(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_kind = r.utf16();
  let f_dir;
  if (bitAt(bm, 0)) f_dir = r.utf16();
  const f_dur_ms = r.f64();
  let f_adv_tm_ms;
  if (bitAt(bm, 1)) f_adv_tm_ms = r.f64();
  const f_adv_click = bitAt(bm, 2);
  const o = { kind: f_kind, durMs: f_dur_ms, advClick: f_adv_click };
  if (f_dir !== void 0) o.dir = f_dir;
  if (f_adv_tm_ms !== void 0) o.advTmMs = f_adv_tm_ms;
  return o;
}
function readEdStep(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_auto = bitAt(bm, 0);
  const f_effects = r.list(208, () => readEdEffect(r, t));
  const o = { auto: f_auto, effects: f_effects };
  return o;
}
function readEdEffect(r, t) {
  void t;
  const bm = r.bitmap(2);
  let f_node_type;
  if (bitAt(bm, 0)) f_node_type = r.utf16();
  const f_preset_class = r.utf16();
  const f_preset_id = r.f64();
  const f_dur_ms = r.f64();
  const f_start_ms = r.f64();
  let f_spid;
  if (bitAt(bm, 1)) f_spid = r.utf16();
  const o = { presetClass: f_preset_class, presetId: f_preset_id, durMs: f_dur_ms, startMs: f_start_ms };
  if (f_node_type !== void 0) o.nodeType = f_node_type;
  if (f_spid !== void 0) o.spid = f_spid;
  return o;
}
function readEdShape(r, t) {
  void t;
  const bm = r.bitmap(14);
  const f_id = r.utf16();
  const f_name = r.utf16();
  const f_inherited = bitAt(bm, 0);
  const f_text_box = bitAt(bm, 1);
  const f_media = bitAt(bm, 2);
  const f_image = bitAt(bm, 3);
  const f_table = bitAt(bm, 4);
  const f_chart = bitAt(bm, 5);
  let f_ph_type;
  if (bitAt(bm, 6)) f_ph_type = r.utf16();
  let f_ph_idx;
  if (bitAt(bm, 7)) f_ph_idx = r.utf16();
  let f_geom;
  if (bitAt(bm, 8)) f_geom = r.utf16();
  let f_dgm_id;
  if (bitAt(bm, 9)) f_dgm_id = r.utf16();
  let f_dgm_text_of;
  if (bitAt(bm, 10)) f_dgm_text_of = r.utf16();
  const f_group_ids = r.list(8, () => r.utf16());
  let f_xfrm;
  if (bitAt(bm, 11)) f_xfrm = readEdXfrm(r, t);
  let f_body;
  if (bitAt(bm, 12)) f_body = readEdBody(r, t);
  const f_hidden = bitAt(bm, 13);
  const o = { id: f_id, name: f_name, inherited: f_inherited, textBox: f_text_box, media: f_media, image: f_image, table: f_table, chart: f_chart, groupIds: f_group_ids, hidden: f_hidden };
  if (f_ph_type !== void 0) o.phType = f_ph_type;
  if (f_ph_idx !== void 0) o.phIdx = f_ph_idx;
  if (f_geom !== void 0) o.geom = f_geom;
  if (f_dgm_id !== void 0) o.dgmId = f_dgm_id;
  if (f_dgm_text_of !== void 0) o.dgmTextOf = f_dgm_text_of;
  if (f_xfrm !== void 0) o.xfrm = f_xfrm;
  if (f_body !== void 0) o.body = f_body;
  return o;
}
function readEdXfrm(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_x = r.f64();
  const f_y = r.f64();
  const f_cx = r.f64();
  const f_cy = r.f64();
  let f_rot;
  if (bitAt(bm, 0)) f_rot = r.f64();
  const o = { x: f_x, y: f_y, cx: f_cx, cy: f_cy };
  if (f_rot !== void 0) o.rot = f_rot;
  return o;
}
function readEdBody(r, t) {
  void t;
  const bm = r.bitmap(2);
  let f_anchor;
  if (bitAt(bm, 0)) f_anchor = r.utf16();
  let f_font_scale;
  if (bitAt(bm, 1)) f_font_scale = r.f64();
  const f_paragraphs = r.list(16, () => readEdPara(r, t));
  const o = { paragraphs: f_paragraphs };
  if (f_anchor !== void 0) o.anchor = f_anchor;
  if (f_font_scale !== void 0) o.fontScale = f_font_scale;
  return o;
}
function readEdPara(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_align;
  if (bitAt(bm, 0)) f_align = r.utf16();
  let f_end_sz;
  if (bitAt(bm, 1)) f_end_sz = r.f64();
  const f_bullet = bitAt(bm, 2);
  let f_bullet_auto_num;
  if (bitAt(bm, 3)) f_bullet_auto_num = r.utf16();
  const f_runs = r.list(16, () => readEdRun(r, t));
  const o = { bullet: f_bullet, runs: f_runs };
  if (f_align !== void 0) o.align = f_align;
  if (f_end_sz !== void 0) o.endSz = f_end_sz;
  if (f_bullet_auto_num !== void 0) o.bulletAutoNum = f_bullet_auto_num;
  return o;
}
function readEdRun(r, t) {
  void t;
  const bm = r.bitmap(8);
  const f_text = r.utf16();
  const f_bold = bitAt(bm, 0);
  const f_italic = bitAt(bm, 1);
  const f_underline = bitAt(bm, 2);
  const f_strike = bitAt(bm, 3);
  let f_sz;
  if (bitAt(bm, 4)) f_sz = r.f64();
  let f_font;
  if (bitAt(bm, 5)) f_font = r.utf16();
  let f_color;
  if (bitAt(bm, 6)) f_color = r.utf16();
  let f_hyperlink;
  if (bitAt(bm, 7)) f_hyperlink = r.utf16();
  const o = { text: f_text, bold: f_bold, italic: f_italic, underline: f_underline, strike: f_strike };
  if (f_sz !== void 0) o.sz = f_sz;
  if (f_font !== void 0) o.font = f_font;
  if (f_color !== void 0) o.color = f_color;
  if (f_hyperlink !== void 0) o.hyperlink = f_hyperlink;
  return o;
}
function writeTupI32Utf16(w, v, t) {
  void t;
  w.i32(v.f0);
  w.utf16(v.f1);
}
function readTupI32Utf16(r, t) {
  void t;
  const f_f0 = r.i32();
  const f_f1 = r.utf16();
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function readEmbeddingState(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_embed = bitAt(bm, 0);
  const f_subset = bitAt(bm, 1);
  const o = { embed: f_embed, subset: f_subset };
  return o;
}
function writeOp(w, v, t) {
  void t;
  switch (v.t) {
    case "addSlide":
      w.u32(0);
      writeOpAddSlide(w, v, t);
      break;
    case "duplicateSlide":
      w.u32(1);
      writeOpSlide(w, v, t);
      break;
    case "deleteSlide":
      w.u32(2);
      writeOpSlide(w, v, t);
      break;
    case "moveSlide":
      w.u32(3);
      writeOpMoveSlide(w, v, t);
      break;
    case "setSlideHidden":
      w.u32(4);
      writeOpSetSlideHidden(w, v, t);
      break;
    case "setSlideLayout":
      w.u32(5);
      writeOpSetSlideLayout(w, v, t);
      break;
    case "setSlideBackground":
      w.u32(6);
      writeOpSetSlideBackground(w, v, t);
      break;
    case "setSlideTransition":
      w.u32(7);
      writeOpSetSlideTransition(w, v, t);
      break;
    case "setShowSettings":
      w.u32(8);
      writeShowSettingsSpec(w, v, t);
      break;
    case "setShapeText":
      w.u32(9);
      writeOpShapeText(w, v, t);
      break;
    case "typing":
      w.u32(10);
      writeOpTyping(w, v, t);
      break;
    case "formatText":
      w.u32(11);
      writeOpFormatText(w, v, t);
      break;
    case "growFont":
      w.u32(12);
      writeOpGrowFont(w, v, t);
      break;
    case "alignText":
      w.u32(13);
      writeOpAlignText(w, v, t);
      break;
    case "setBullets":
      w.u32(14);
      writeOpSetBullets(w, v, t);
      break;
    case "clearFormatting":
      w.u32(15);
      writeOpShape(w, v, t);
      break;
    case "setLink":
      w.u32(16);
      writeOpSetLink(w, v, t);
      break;
    case "insertTextBox":
      w.u32(17);
      writeOpInsertTextBox(w, v, t);
      break;
    case "insertShape":
      w.u32(18);
      writeOpInsertShape(w, v, t);
      break;
    case "insertImage":
      w.u32(19);
      writeOpInsertImage(w, v, t);
      break;
    case "setShapeFrame":
      w.u32(20);
      writeOpSetShapeFrame(w, v, t);
      break;
    case "setShapeFill":
      w.u32(21);
      writeOpShapeColor(w, v, t);
      break;
    case "setShapeOutline":
      w.u32(22);
      writeOpShapeColor(w, v, t);
      break;
    case "arrangeShape":
      w.u32(23);
      writeOpArrangeShape(w, v, t);
      break;
    case "deleteShape":
      w.u32(24);
      writeOpShape(w, v, t);
      break;
    case "pasteShape":
      w.u32(25);
      writeOpPasteShape(w, v, t);
      break;
    case "setSlideNotes":
      w.u32(26);
      writeOpSetSlideNotes(w, v, t);
      break;
    case "setProperties":
      w.u32(27);
      writeDocProperties(w, v, t);
      break;
    case "replaceText":
      w.u32(28);
      writeOpReplaceText(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of Op`);
  }
}
function writeOpAddSlide(w, v, t) {
  void t;
  w.bitmap([v.layout !== void 0]);
  if (v.layout !== void 0) {
    w.utf16(v.layout);
  }
}
function writeOpSlide(w, v, t) {
  void t;
  w.i32(v.i);
}
function writeOpMoveSlide(w, v, t) {
  void t;
  w.i32(v.from);
  w.i32(v.to);
}
function writeOpSetSlideHidden(w, v, t) {
  void t;
  w.bitmap([!!v.hidden]);
  w.i32(v.i);
}
function writeOpSetSlideLayout(w, v, t) {
  void t;
  w.i32(v.i);
  w.utf16(v.layout);
}
function writeOpSetSlideBackground(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0]);
  writeTarget(w, v.target, t);
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
}
function writeOpSetSlideTransition(w, v, t) {
  void t;
  w.bitmap([v.spec !== void 0]);
  writeTarget(w, v.target, t);
  if (v.spec !== void 0) {
    writeTransitionSpec(w, v.spec, t);
  }
}
function writeOpShapeText(w, v, t) {
  void t;
  w.utf16(v.shape);
  w.utf16(v.text);
}
function writeOpTyping(w, v, t) {
  void t;
  w.i32(v.slide);
  w.utf16(v.shape);
  w.utf16(v.text);
}
function writeOpFormatText(w, v, t) {
  void t;
  w.utf16(v.shape);
  writeRunFormat(w, v.f, t);
}
function writeOpGrowFont(w, v, t) {
  void t;
  w.utf16(v.shape);
  w.i32(v.dir);
  w.f64(v.base);
}
function writeOpAlignText(w, v, t) {
  void t;
  w.utf16(v.shape);
  w.utf16(v.algn);
}
function writeOpSetBullets(w, v, t) {
  void t;
  w.utf16(v.shape);
  writeBulletKind(w, v.kind, t);
}
function writeOpShape(w, v, t) {
  void t;
  w.utf16(v.shape);
}
function writeOpSetLink(w, v, t) {
  void t;
  w.bitmap([v.url !== void 0]);
  w.utf16(v.shape);
  if (v.url !== void 0) {
    w.utf16(v.url);
  }
}
function writeOpInsertTextBox(w, v, t) {
  void t;
  w.bitmap([v.frame !== void 0]);
  w.utf16(v.text);
  if (v.frame !== void 0) {
    writeFrame(w, v.frame, t);
  }
}
function writeOpInsertShape(w, v, t) {
  void t;
  w.bitmap([v.frame !== void 0]);
  w.utf16(v.prst);
  if (v.frame !== void 0) {
    writeFrame(w, v.frame, t);
  }
}
function writeOpInsertImage(w, v, t) {
  void t;
  w.bitmap([v.frame !== void 0, v.sizePx !== void 0]);
  w.bytes(v.bytes);
  w.utf16(v.mime);
  if (v.frame !== void 0) {
    writeFrame(w, v.frame, t);
  }
  if (v.sizePx !== void 0) {
    writeTupF64F64(w, v.sizePx, t);
  }
}
function writeOpSetShapeFrame(w, v, t) {
  void t;
  w.utf16(v.shape);
  writeFrame(w, v.frame, t);
}
function writeOpShapeColor(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0]);
  w.utf16(v.shape);
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
}
function writeOpArrangeShape(w, v, t) {
  void t;
  w.utf16(v.shape);
  writeArrangeMode(w, v.mode, t);
}
function writeOpPasteShape(w, v, t) {
  void t;
  writeShapeClip(w, v.clip, t);
}
function writeOpSetSlideNotes(w, v, t) {
  void t;
  w.i32(v.i);
  w.utf16(v.text);
}
function writeOpReplaceText(w, v, t) {
  void t;
  w.bitmap([!!v.matchCase, v.hit !== void 0]);
  w.utf16(v.query);
  w.utf16(v.replacement);
  if (v.hit !== void 0) {
    writeTupI32Utf16(w, v.hit, t);
  }
}
function writeTupF64F64(w, v, t) {
  void t;
  w.f64(v.f0);
  w.f64(v.f1);
}
function writeTarget(w, v, t) {
  void t;
  switch (v.t) {
    case "slide":
      w.u32(0);
      w.i32(v.v);
      break;
    case "all":
      w.u32(1);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of Target`);
  }
}
function writeFrame(w, v, t) {
  void t;
  w.f64(v.x);
  w.f64(v.y);
  w.f64(v.cx);
  w.f64(v.cy);
}
function writeRunFormat(w, v, t) {
  void t;
  w.bitmap([v.bold !== void 0, v.italic !== void 0, v.underline !== void 0, v.strike !== void 0, v.size !== void 0, v.font !== void 0, v.color !== void 0]);
  if (v.bold !== void 0) {
    w.bool(v.bold);
  }
  if (v.italic !== void 0) {
    w.bool(v.italic);
  }
  if (v.underline !== void 0) {
    w.bool(v.underline);
  }
  if (v.strike !== void 0) {
    w.bool(v.strike);
  }
  if (v.size !== void 0) {
    w.f64(v.size);
  }
  if (v.font !== void 0) {
    w.utf16(v.font);
  }
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
}
var BULLET_KIND_TAGS = ["bullet", "number", "none"];
var BULLET_KIND_INDEX = new Map(BULLET_KIND_TAGS.map((s, i) => [s, i]));
function writeBulletKind(w, v, t) {
  void t;
  w.u32(tagIndex("BulletKind", BULLET_KIND_INDEX, v));
}
var ARRANGE_MODE_TAGS = ["front", "back", "forward", "backward"];
var ARRANGE_MODE_INDEX = new Map(ARRANGE_MODE_TAGS.map((s, i) => [s, i]));
function writeArrangeMode(w, v, t) {
  void t;
  w.u32(tagIndex("ArrangeMode", ARRANGE_MODE_INDEX, v));
}
function writeTransitionSpec(w, v, t) {
  void t;
  w.bitmap([v.dir !== void 0, v.speed !== void 0, v.advanceOnClick !== void 0, v.advanceAfterMs !== void 0]);
  w.utf16(v.type);
  if (v.dir !== void 0) {
    w.utf16(v.dir);
  }
  if (v.speed !== void 0) {
    w.utf16(v.speed);
  }
  if (v.advanceOnClick !== void 0) {
    w.bool(v.advanceOnClick);
  }
  if (v.advanceAfterMs !== void 0) {
    w.f64(v.advanceAfterMs);
  }
}
function writeShowSettingsSpec(w, v, t) {
  void t;
  w.bitmap([v.loop !== void 0, v.useTimings !== void 0, v.showAnimation !== void 0, v.kiosk !== void 0]);
  if (v.loop !== void 0) {
    w.bool(v.loop);
  }
  if (v.useTimings !== void 0) {
    w.bool(v.useTimings);
  }
  if (v.showAnimation !== void 0) {
    w.bool(v.showAnimation);
  }
  if (v.kiosk !== void 0) {
    w.bool(v.kiosk);
  }
}
function writeDocProperties(w, v, t) {
  void t;
  w.bitmap([v.title !== void 0, v.subject !== void 0, v.author !== void 0, v.keywords !== void 0, v.description !== void 0, v.lastModifiedBy !== void 0, v.created !== void 0, v.modified !== void 0]);
  if (v.title !== void 0) {
    w.utf16(v.title);
  }
  if (v.subject !== void 0) {
    w.utf16(v.subject);
  }
  if (v.author !== void 0) {
    w.utf16(v.author);
  }
  if (v.keywords !== void 0) {
    w.utf16(v.keywords);
  }
  if (v.description !== void 0) {
    w.utf16(v.description);
  }
  if (v.lastModifiedBy !== void 0) {
    w.utf16(v.lastModifiedBy);
  }
  if (v.created !== void 0) {
    w.utf16(v.created);
  }
  if (v.modified !== void 0) {
    w.utf16(v.modified);
  }
}
function readDocProperties(r, t) {
  void t;
  const bm = r.bitmap(8);
  let f_title;
  if (bitAt(bm, 0)) f_title = r.utf16();
  let f_subject;
  if (bitAt(bm, 1)) f_subject = r.utf16();
  let f_author;
  if (bitAt(bm, 2)) f_author = r.utf16();
  let f_keywords;
  if (bitAt(bm, 3)) f_keywords = r.utf16();
  let f_description;
  if (bitAt(bm, 4)) f_description = r.utf16();
  let f_last_modified_by;
  if (bitAt(bm, 5)) f_last_modified_by = r.utf16();
  let f_created;
  if (bitAt(bm, 6)) f_created = r.utf16();
  let f_modified;
  if (bitAt(bm, 7)) f_modified = r.utf16();
  const o = {};
  if (f_title !== void 0) o.title = f_title;
  if (f_subject !== void 0) o.subject = f_subject;
  if (f_author !== void 0) o.author = f_author;
  if (f_keywords !== void 0) o.keywords = f_keywords;
  if (f_description !== void 0) o.description = f_description;
  if (f_last_modified_by !== void 0) o.lastModifiedBy = f_last_modified_by;
  if (f_created !== void 0) o.created = f_created;
  if (f_modified !== void 0) o.modified = f_modified;
  return o;
}
function writeClipRel(w, v, t) {
  void t;
  w.bitmap([!!v.external, v.bytes !== void 0, v.contentType !== void 0]);
  w.utf16(v.id);
  w.utf16(v.type);
  w.utf16(v.target);
  if (v.bytes !== void 0) {
    w.bytes(v.bytes);
  }
  if (v.contentType !== void 0) {
    w.utf16(v.contentType);
  }
}
function readClipRel(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_id = r.utf16();
  const f_type = r.utf16();
  const f_target = r.utf16();
  const f_external = bitAt(bm, 0);
  let f_bytes;
  if (bitAt(bm, 1)) f_bytes = r.bytes();
  let f_content_type;
  if (bitAt(bm, 2)) f_content_type = r.utf16();
  const o = { id: f_id, type: f_type, target: f_target, external: f_external };
  if (f_bytes !== void 0) o.bytes = f_bytes;
  if (f_content_type !== void 0) o.contentType = f_content_type;
  return o;
}
function writeShapeClip(w, v, t) {
  void t;
  w.utf16(v.xml);
  w.len(v.rels.length);
  for (const e0 of v.rels) {
    writeClipRel(w, e0, t);
  }
  w.utf16(v.text);
  w.f64(v.sourceId);
  w.utf16(v.slidePath);
}
function readShapeClip(r, t) {
  void t;
  const f_xml = r.utf16();
  const f_rels = r.list(32, () => readClipRel(r, t));
  const f_text = r.utf16();
  const f_source_id = r.f64();
  const f_slide_path = r.utf16();
  const o = { xml: f_xml, rels: f_rels, text: f_text, sourceId: f_source_id, slidePath: f_slide_path };
  return o;
}
function writeBlankDeckOptions(w, v, t) {
  void t;
  w.bitmap([!!v.wide, v.title !== void 0]);
  if (v.title !== void 0) {
    w.utf16(v.title);
  }
  w.utf16(v.lang);
  w.utf16(v.now);
}
function newTables() {
  return { generation: void 0 };
}
function tableLens(t) {
  void t;
  return [];
}
function newEncodeState(generation, tables = newTables()) {
  return { generation, tables, sent: new Array(0).fill(0) };
}
function encodeApply(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeApply(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_APPLY, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeEditResult(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_EDIT_RESULT) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_EDIT_RESULT}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readEditResult(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeBlank(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeBlank(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_BLANK, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeClip(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_CLIP) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_CLIP}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readClip(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeQuery(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeQuery(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_QUERY, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeQueryResult(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_QUERY_RESULT) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_QUERY_RESULT}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readQueryResult(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function decodeFontRequests(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_FONT_REQUESTS) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_FONT_REQUESTS}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readFontRequests(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeFontFaces(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeFontFaces(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_FONT_FACES, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeSaveResult(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_SAVE_RESULT) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_SAVE_RESULT}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readSaveResult(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}

// ../../../core/crates/uo-wasm/js/slides-editor.mjs
var enc = new TextEncoder();
var dec = new TextDecoder();
var LIMITS = { maxDepth: 32, maxListLen: 2 ** 30, maxTotal: 2 ** 30 };
var STATUS = { 1: "none", 3: "the package could not be written", 5: "invalid message or argument", 7: "the command failed", 11: "null handle or another deck" };
var SlidesEditError = class extends Error {
  constructor(status, detail, what) {
    super(`${what}: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ""}`);
    this.status = status;
    this.detail = detail;
  }
};
function hasEditorExports(w) {
  return typeof w.uo_slides_editor_new === "function";
}
function bindSlidesEditor(w, uo) {
  const r = bindRender(w);
  const { Buf, put } = r;
  const registry = new FinalizationRegistry((ptr) => w.uo_slides_editor_free(ptr));
  const arg = (bytes) => bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length];
  const text = (s) => arg(enc.encode(s ?? ""));
  const message = (encodeFn, msg) => encodeFn(msg, newEncodeState(0));
  const take = (ptr) => new Buf(ptr).take();
  const answer = (ptr, decodeFn, what) => {
    const { status, data } = take(ptr);
    if (status === 1) return null;
    if (status !== 0) throw new SlidesEditError(status, dec.decode(data), what);
    return decodeFn(data, newTables(), LIMITS);
  };
  const bytesOf = (ptr, what) => {
    const { status, data } = take(ptr);
    if (status !== 0) throw new SlidesEditError(status, dec.decode(data), what);
    return data;
  };
  class SlidesEditor {
    #ptr;
    #deck;
    constructor(ptr, deck) {
      if (!ptr) throw new SlidesEditError(11, "", "editor_new");
      this.#ptr = ptr;
      this.#deck = deck;
      registry.register(this, ptr, this);
    }
    #live() {
      if (this.#ptr === 0) throw new SlidesEditError(11, "the editor was freed", "editor");
      return this.#ptr;
    }
    get freed() {
      return this.#ptr === 0;
    }
    #result(ptr, what) {
      return answer(ptr, decodeEditResult, what);
    }
    /** one editing command (`Op` of the codec) */
    apply(op) {
      return this.#result(w.uo_slides_editor_apply(this.#live(), this.#deck, ...arg(message(encodeApply, { op }))), "apply");
    }
    undo() {
      return this.#result(w.uo_slides_editor_history(this.#live(), this.#deck, 0), "undo");
    }
    redo() {
      return this.#result(w.uo_slides_editor_history(this.#live(), this.#deck, 1), "redo");
    }
    /** the shell's current slide and selected shape id (null = none) before a command */
    setUi(index, selected) {
      const has = selected !== null && selected !== void 0;
      return this.#result(w.uo_slides_editor_set_ui(this.#live(), this.#deck, index >>> 0, has ? 1 : 0, ...text(has ? selected : "")), "set_ui");
    }
    state() {
      return this.#result(w.uo_slides_editor_state(this.#live(), this.#deck), "state");
    }
    markClean() {
      return this.#result(w.uo_slides_editor_mark_clean(this.#live(), this.#deck), "mark_clean");
    }
    /** `{ embed?, subset? }` (absent keeps the value) */
    setFontEmbedding(s) {
      const v = (b) => b === void 0 ? -1 : b ? 1 : 0;
      return this.#result(w.uo_slides_editor_set_font_embedding(this.#live(), this.#deck, v(s.embed), v(s.subset)), "set_font_embedding");
    }
    /** PowerPoint's "Maximum number of undos" (clamped to 3-150; default 20): an `EditResult` with the history flags */
    setUndoLevels(n) {
      return this.#result(w.uo_slides_editor_set_undo_levels(this.#live(), this.#deck, Math.max(0, Math.min(4294967295, Math.trunc(Number(n) || 0))) >>> 0), "set_undo_levels");
    }
    /** the "Maximum number of undos" in force */
    undoLevels() {
      return w.uo_slides_editor_undo_levels(this.#live());
    }
    setRandomSeed(seed) {
      w.uo_slides_editor_set_random_seed(this.#live(), seed >>> 0);
    }
    setTextLang(lang) {
      w.uo_slides_editor_set_text_lang(this.#live(), ...text(lang));
    }
    /** false: the answers name the changed parts without their bytes (an empty `bytes`; absent = removed) */
    setMirror(on) {
      w.uo_slides_editor_set_mirror(this.#live(), on ? 1 : 0);
    }
    /** the identity of the editor (the `sourceId` of the clips it copies; ids count from 1 per instance) */
    sessionId() {
      return w.uo_slides_editor_session_id(this.#live());
    }
    /** the clip bytes of a shape of the current slide (a `Clip` message), or null when it cannot be copied */
    copyShape(id) {
      const { status, data } = take(w.uo_slides_editor_copy_shape(this.#live(), this.#deck, ...text(id)));
      if (status === 1) return null;
      if (status !== 0) throw new SlidesEditError(status, dec.decode(data), "copy_shape");
      return data;
    }
    /** a query (`QueryOp` of the codec): the `QueryAnswer` */
    query(q) {
      return answer(w.uo_slides_editor_query(this.#live(), this.#deck, ...arg(message(encodeQuery, { q }))), decodeQueryResult, "query").r;
    }
    /** phase 1 of the save with fonts: `{ embed, subset, requests: [{ family, variant }] }` */
    fontRequests() {
      return answer(w.uo_slides_editor_font_requests(this.#live(), this.#deck), decodeFontRequests, "font_requests");
    }
    /** phase 2: one `Uint8Array | undefined` per request, in order: `{ bytes, embedded, skipped }` */
    saveWithFonts(faces) {
      const msg = message(encodeFontFaces, { faces: faces.map((f) => f ? { value: f } : {}) });
      return answer(w.uo_slides_editor_save_with_fonts(this.#live(), this.#deck, ...arg(msg)), decodeSaveResult, "save_with_fonts");
    }
    /** the `.pptx` bytes as they are */
    save() {
      return bytesOf(w.uo_slides_editor_save(this.#live(), this.#deck), "save");
    }
    free() {
      if (this.#ptr === 0) return;
      registry.unregister(this);
      w.uo_slides_editor_free(this.#ptr);
      this.#ptr = 0;
    }
  }
  return {
    /** an editor over the open deck handle `deckPtr` (`SlidesDeck.ptr`) */
    newEditor(deckPtr) {
      return new SlidesEditor(w.uo_slides_editor_new(deckPtr), deckPtr);
    },
    /** the bytes of a blank presentation: `{ wide, title?, lang, now }` */
    blank(opts) {
      return bytesOf(w.uo_slides_editor_blank(...arg(message(encodeBlank, { opts }))), "blank");
    },
    /** the shape clip of a `copyShape` answer (its `text` is the plain text for the system clipboard) */
    decodeClip(bytes) {
      return decodeClip(bytes, newTables(), LIMITS).clip;
    },
    uo,
    SlidesEditor
  };
}

// ../../../core/crates/uo-wasm/js/slides-editor-engine.ts
var STOPPED = "uo-wasm: the Slides editor instance stopped after a trap; open the presentation again";
var NO_EDITOR = "uo-wasm: the Slides module of this page has no editor exports (a viewer loaded uo-slides.wasm first: configure uo-slides-editor.wasm)";
var bindings = /* @__PURE__ */ new WeakMap();
var liveSessions = 0;
function bind(mod) {
  const ex = mod.exports;
  if (!hasEditorExports(ex)) throw new SlidesEditError(11, NO_EDITOR, "load");
  let b = bindings.get(ex);
  if (!b) {
    b = bindSlidesEditor(ex, null);
    bindings.set(ex, b);
  }
  return b;
}
async function preloadEditor(source) {
  bind(await loadSlidesModule(source));
}
function editorReady(source) {
  const mod = currentSlidesModule(source);
  return mod !== null && hasEditorExports(mod.exports);
}
function blankPresentationSync(opts, source) {
  const mod = currentSlidesModule(source);
  if (!mod) throw new SlidesEditError(11, "the Slides module is not instantiated yet", "blank");
  return bind(mod).blank(opts);
}
function openEditSessionSync(bytes, source) {
  const mod = currentSlidesModule(source);
  if (!mod || bytes.length > 3 && bytes[0] === 208 && bytes[1] === 207 && bytes[2] === 17 && bytes[3] === 224) return null;
  const b = bind(mod);
  const doc = mod.openSync(bytes);
  return session(doc, b);
}
function session(doc, b) {
  let ed;
  try {
    ed = b.newEditor(doc.deckPtr);
  } catch (e) {
    doc.free();
    throw e;
  }
  return new SlidesEditSession(doc, ed, b);
}
async function binding(opts) {
  const mod = await loadSlidesModule(opts);
  return { b: bind(mod), open: (bytes) => mod.open(bytes) };
}
async function blankPresentation(opts, source) {
  const { b } = await binding(source);
  return b.blank(opts);
}
async function openEditSession(bytes, source) {
  const { b, open } = await binding(source);
  return session(await open(bytes), b);
}
var SlidesEditSession = class {
  doc;
  #ed;
  #b;
  #dead = false;
  #freed = false;
  constructor(doc, ed, b) {
    this.doc = doc;
    this.#ed = ed;
    this.#b = b;
    liveSessions++;
  }
  get freed() {
    return this.#freed || this.#dead || this.doc.freed;
  }
  #call(f) {
    if (this.#freed) throw new Error("uo-wasm: the Slides edit session was freed");
    if (this.#dead || this.doc.freed) throw new Error(STOPPED);
    try {
      return f(this.#ed);
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) this.#dead = true;
      throw e;
    }
  }
  /** An editing answer: the document re-reads its slide list when the package changed. */
  #edit(f) {
    const r = this.#call(f);
    if (r.changes.length > 0) this.doc.refresh();
    return r;
  }
  apply(op) {
    return this.#edit((ed) => ed.apply(op));
  }
  undo() {
    return this.#edit((ed) => ed.undo());
  }
  redo() {
    return this.#edit((ed) => ed.redo());
  }
  setUi(index, selected) {
    return this.#edit((ed) => ed.setUi(index, selected));
  }
  state() {
    return this.#edit((ed) => ed.state());
  }
  markClean() {
    return this.#edit((ed) => ed.markClean());
  }
  setFontEmbedding(s) {
    return this.#edit((ed) => ed.setFontEmbedding(s));
  }
  /** PowerPoint's "Maximum number of undos" (clamped to 3-150; default 20); lowering it drops the oldest steps */
  setUndoLevels(n) {
    return this.#edit((ed) => ed.setUndoLevels(n));
  }
  get undoLevels() {
    return this.#call((ed) => ed.undoLevels());
  }
  setRandomSeed(seed) {
    this.#call((ed) => ed.setRandomSeed(seed));
  }
  setTextLang(lang) {
    this.#call((ed) => ed.setTextLang(lang));
  }
  /** false: the answers name the changed parts without their bytes (the element without the TS model keeps no copy) */
  setMirror(on) {
    this.#call((ed) => ed.setMirror(on));
  }
  /** the identity of the editor: the `sourceId` of the clips it copies (a paste of one of them shares the parts) */
  get id() {
    return this.#call((ed) => ed.sessionId());
  }
  /** the clip of a shape of the current slide (bytes that paste in any editor session of the page), or null */
  copyShape(id) {
    return this.#call((ed) => ed.copyShape(id));
  }
  /** the shape clip inside clip bytes (its `text` is the plain text of the shape) */
  decodeClip(bytes) {
    return this.#b.decodeClip(bytes);
  }
  query(q) {
    return this.#call((ed) => ed.query(q));
  }
  fontRequests() {
    return this.#call((ed) => ed.fontRequests());
  }
  saveWithFonts(faces) {
    return this.#call((ed) => ed.saveWithFonts(faces));
  }
  save() {
    return this.#call((ed) => ed.save());
  }
  /** Frees the editor, then the document (its deck). */
  free() {
    if (this.#freed) return;
    this.#freed = true;
    liveSessions--;
    try {
      if (!this.#dead) this.#ed.free();
    } catch {
    }
    try {
      this.doc.free();
    } catch {
    }
  }
};

// src/rust-editor.ts
var WASM_FILE = "uo-slides-editor.wasm";
var PPT_FILE = "uo-slides-ppt.wasm";
function engineSource(s) {
  return { ...s, wasm: s?.wasm ?? new URL(WASM_FILE, import.meta.url), ppt: s?.ppt ?? new URL(PPT_FILE, import.meta.url) };
}
async function openSession(bytes, source) {
  return openEditSession(bytes, engineSource(source));
}
async function preload(source) {
  await preloadEditor(engineSource(source));
}
function ready(source) {
  return editorReady(engineSource(source));
}
function openSessionSync(bytes, source) {
  return openEditSessionSync(bytes, engineSource(source));
}
function blankBytesSync(opts, source) {
  return blankPresentationSync(opts, engineSource(source));
}
async function blankBytes(opts, source) {
  return blankPresentation(opts, engineSource(source));
}
var RUST_CLIP = /* @__PURE__ */ Symbol("uo-rust-clip");
function clipFromRust(bytes, s, source) {
  const c = s.decodeClip(bytes);
  const clip = {
    xml: c.xml,
    rels: c.rels.map((r) => ({
      id: r.id,
      type: r.type,
      target: r.target,
      external: !!r.external,
      ...r.bytes ? { bytes: r.bytes } : {},
      ...r.contentType !== void 0 ? { contentType: r.contentType } : {}
    })),
    text: c.text,
    source,
    slidePath: c.slidePath
  };
  clip[RUST_CLIP] = bytes;
  return clip;
}
function clipToWire(clip, s, same) {
  const raw = clip[RUST_CLIP];
  const sourceId = same ? s.id : 0;
  if (raw) return { ...s.decodeClip(raw), sourceId };
  return {
    xml: clip.xml,
    rels: clip.rels.map((r) => ({
      id: r.id,
      type: r.type,
      target: r.target,
      external: r.external,
      ...r.bytes ? { bytes: r.bytes } : {},
      ...r.contentType !== void 0 ? { contentType: r.contentType } : {}
    })),
    text: clip.text,
    sourceId,
    slidePath: clip.slidePath
  };
}
async function answerFontRequests(resolver, requests) {
  if (!requests.length) return [];
  const families = [...new Map(requests.map((r) => [r.family.toLowerCase(), r.family])).values()];
  const resolved = new Map((await resolver.resolve(families)).map((r) => [r.family.toLowerCase(), r]));
  const out = [];
  for (const q of requests) {
    const r = resolved.get(q.family.toLowerCase());
    const own = r && (r.source === "host" || r.source === "local-access" || r.source === "bundled");
    const v = q.variant;
    let bytes;
    try {
      bytes = own ? r.faces[v] ?? await resolver.loadFace(r, v) : void 0;
    } catch {
      bytes = void 0;
    }
    out.push(bytes ?? void 0);
  }
  return out;
}
export {
  answerFontRequests,
  blankBytes,
  blankBytesSync,
  clipFromRust,
  clipToWire,
  engineSource,
  openSession,
  openSessionSync,
  preload,
  ready
};
