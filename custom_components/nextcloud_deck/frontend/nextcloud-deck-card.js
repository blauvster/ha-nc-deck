/* Nextcloud Deck board card for Home Assistant. No build step, no dependencies. */
import { renderMarkdown, toggleTask } from "./markdown.js";

const DOMAIN = "nextcloud_deck";
const HOLD_MS = 380; // long press before a finger picks something up
const HOLD_SLOP = 9;

/** Build a DOM node. Text is always set as text, never parsed as HTML. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key === "style") el.style.cssText = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key in el && typeof value !== "string") el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const icon = (name) => h("ha-icon", { icon: `mdi:${name}` });
const iconButton = (name, title, onclick, extra = "") =>
  h("button", { type: "button", class: `icon ${extra}`, title, "aria-label": title, onclick }, icon(name));

const hex = (color, fallback) => (/^[0-9a-f]{6}$/i.test(color || "") ? `#${color}` : fallback);
const textOn = (color) => {
  const n = parseInt((color || "888888").slice(0, 6), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? "#000" : "#fff";
};
const chip = (label) =>
  h("span", { class: "chip", style: `background:${hex(label.color, "#888")};color:${textOn(label.color)}` }, label.title);

const person = (p) => (p && typeof p === "object" ? p.participant || p : { uid: p, displayname: p });
const initials = (name) =>
  String(name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

const pad = (n) => String(n).padStart(2, "0");
const toInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromInput = (value) => (value ? new Date(value).toISOString() : null);
const shortDate = (iso, locale) => {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(locale, { month: "short", day: "numeric", year: sameYear ? undefined : "numeric" });
};
const longDate = (iso, locale) =>
  new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
const fileSize = (n) =>
  n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n || 0} B`;
const errorText = (err) => err?.message || err?.body?.message || String(err);

function markdown(source, onToggle) {
  const el = h("div", { class: "md" });
  el.innerHTML = renderMarkdown(source); // escapes before formatting
  for (const a of el.querySelectorAll("a")) a.target = "_blank";
  for (const box of el.querySelectorAll("input[data-md-line]")) {
    box.disabled = !onToggle;
    box.addEventListener("click", (ev) => {
      ev.stopPropagation();
      onToggle(toggleTask(source, Number(box.dataset.mdLine)));
    });
  }
  return el;
}

const STYLE = `
:host { display: block; }
* { box-sizing: border-box; }
ha-card { display: flex; flex-direction: column; overflow: hidden; }
button, input, textarea, select { font: inherit; color: inherit; }
input, textarea, select {
  background: var(--secondary-background-color); border: 1px solid var(--divider-color);
  border-radius: 8px; padding: 7px 9px; min-width: 0;
}
input[type=color] { padding: 2px; width: 44px; height: 36px; }
input[type=checkbox] { width: 16px; height: 16px; padding: 0; vertical-align: middle; }
textarea { width: 100%; resize: vertical; }
button {
  cursor: pointer; border: 1px solid var(--divider-color); background: none;
  border-radius: 8px; padding: 6px 12px;
}
button:hover { background: var(--secondary-background-color); }
button.primary { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
button.danger { color: var(--error-color); }
button.icon { border: 0; padding: 4px; line-height: 0; border-radius: 50%; flex: none; }
[hidden] { display: none !important; }
button.link { border: 0; padding: 0 4px; color: var(--primary-color); font-size: .9em; }
ha-icon { --mdc-icon-size: 18px; }
.header { display: flex; align-items: center; gap: 8px; padding: 12px 12px 8px 16px; flex-wrap: wrap; }
.header h2 { margin: 0; font-size: 1.25rem; font-weight: 500; flex: 1; min-width: 120px; }
.header .dot { width: 14px; height: 14px; border-radius: 4px; flex: none; }
.tools { display: flex; align-items: center; gap: 8px; margin-left: auto; max-width: 100%; }
.header input { width: 150px; flex: 0 1 auto; }
.banner { margin: 0 12px 8px; padding: 8px 12px; border-radius: 8px; background: var(--error-color); color: #fff; display: flex; gap: 8px; align-items: center; }
.banner span { flex: 1; }
.board { display: flex; gap: 10px; overflow-x: auto; padding: 0 12px 12px; align-items: stretch; flex: 1 1 auto; min-height: 0; }
.stack {
  flex: 0 0 272px; max-width: 85%; display: flex; flex-direction: column; min-height: 0;
  background: var(--secondary-background-color); border-radius: 12px; padding: 8px;
}
.stack > header { display: flex; align-items: center; gap: 4px; padding: 0 0 6px 4px; user-select: none; -webkit-user-select: none; }
.stack > header b { flex: 1; font-weight: 500; overflow-wrap: anywhere; }
.stack > header.grab { cursor: grab; }
.count, .muted { color: var(--secondary-text-color); font-size: .85em; }
.cards { flex: 1 1 auto; padding-bottom: 3px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; min-height: 36px; }
.tile {
  background: var(--card-background-color, #fff); border-radius: 8px; padding: 8px 10px; cursor: pointer; flex: none;
  box-shadow: 0 1px 3px rgba(0,0,0,.2); border-left: 4px solid transparent;
  user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; overflow-wrap: anywhere;
}
.tile:focus-visible { outline: 2px solid var(--primary-color); }
.tile.done .title { text-decoration: line-through; color: var(--secondary-text-color); }
.chips { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 4px; }
.chip { border-radius: 10px; padding: 1px 8px; font-size: .75em; }
.badges { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; font-size: .8em; color: var(--secondary-text-color); align-items: center; }
.badges:empty { display: none; }
.badges span { display: inline-flex; align-items: center; gap: 2px; }
.badges ha-icon { --mdc-icon-size: 14px; }
.badges .overdue { color: var(--error-color); font-weight: 600; }
.badges .ok { color: var(--success-color, #2e7d32); }
.avatars { margin-left: auto; }
.avatar { width: 22px; height: 22px; border-radius: 50%; background: var(--primary-color); color: var(--text-primary-color, #fff); justify-content: center; font-size: .75em; }
.add { margin-top: 8px; display: flex; flex-direction: column; gap: 6px; }
.add > button { border: 0; text-align: left; color: var(--secondary-text-color); }
.row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.row > .grow { flex: 1; min-width: 0; }
.ghost { position: fixed; margin: 0; padding: 0; border: 0; background: none; overflow: visible; pointer-events: none; opacity: .92; transform: rotate(2deg); color: var(--primary-text-color); }
.placeholder { border: 2px dashed var(--primary-color); border-radius: 8px; flex: none; }
.empty { padding: 24px; text-align: center; color: var(--secondary-text-color); width: 100%; }

dialog {
  border: 0; border-radius: 16px; padding: 0; width: min(680px, calc(100vw - 24px)); max-height: calc(100vh - 32px);
  background: var(--card-background-color, #fff); color: var(--primary-text-color); box-shadow: 0 8px 40px rgba(0,0,0,.45);
}
dialog::backdrop { background: rgba(0,0,0,.55); }
dialog .body { padding: 16px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; max-height: calc(100vh - 32px); }
dialog h3 { margin: 0 0 6px; font-size: .95rem; font-weight: 600; }
dialog .title-input { font-size: 1.2rem; flex: 1; }
.fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
.fields label { display: flex; flex-direction: column; gap: 4px; font-size: .85em; color: var(--secondary-text-color); min-width: 0; }
.fields label > * { color: var(--primary-text-color); font-size: 1rem; }
.toggle { border-radius: 14px; padding: 3px 10px; font-size: .85em; }
.toggle.off { opacity: .55; }
.toggle.on { border-color: var(--primary-text-color); font-weight: 600; }
.md { overflow-wrap: anywhere; line-height: 1.45; }
.md p, .md ul, .md ol, .md pre, .md blockquote { margin: 0 0 8px; }
.md h1, .md h2, .md h3, .md h4, .md h5, .md h6 { margin: 8px 0 4px; font-size: 1.05rem; }
.md pre { background: var(--secondary-background-color); padding: 8px; border-radius: 8px; overflow-x: auto; }
.md blockquote { border-left: 3px solid var(--divider-color); padding-left: 10px; }
.md li.task { list-style: none; margin-left: -20px; }
.md a { color: var(--primary-color); }
.item { padding: 6px 0; border-bottom: 1px solid var(--divider-color); }
.item.reply { margin-left: 24px; }
.message { white-space: pre-wrap; overflow-wrap: anywhere; }
.actions { display: flex; gap: 8px; flex-wrap: wrap; }
`;

class NextcloudDeckCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("nextcloud-deck-card-editor");
  }

  static getStubConfig() {
    return {};
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._board = null;
    this._filter = "";
    this._adding = null; // stack id with an open "add card" box
    this._draft = "";
    this._seq = 0;
  }

  setConfig(config) {
    const changed = this._config && (config.board_id !== this._config.board_id || config.entry_id !== this._config.entry_id);
    this._config = { refresh_interval: 30, ...config };
    if (changed) {
      this._board = null;
      this._json = null;
    }
    this._build();
    if (this._hass) this._load();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first && this._config) this._load();
  }

  /** Set by Home Assistant; a panel view gives the board the whole screen. */
  set layout(value) {
    this._layout = value;
    this._size();
  }

  set isPanel(value) {
    this.layout = value ? "panel" : undefined;
  }

  _size() {
    if (!this._root) return;
    const screen = "calc(100vh - var(--header-height, 56px) - 16px)";
    const height = this._config.height ? String(this._config.height) : this._layout === "panel" ? screen : "";
    this._root.style.height = height;
    this._root.style.maxHeight = height ? "" : screen;
  }

  getCardSize() {
    return 8;
  }

  getGridOptions() {
    return { columns: "full", min_columns: 6 };
  }

  connectedCallback() {
    this._timer = setInterval(() => this._poll(), 1000);
    this._lastPoll = Date.now();
    this._onVisible = () => !document.hidden && this._hass && this._load();
    document.addEventListener("visibilitychange", this._onVisible);
    if (this._hass && this._board) this._load();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    document.removeEventListener("visibilitychange", this._onVisible);
    this._endDrag(false);
    this._closeDialog();
  }

  _poll() {
    const every = Math.max(5, Number(this._config?.refresh_interval) || 30) * 1000;
    if (document.hidden || !this._hass || Date.now() - this._lastPoll < every) return;
    this._load();
  }

  // ---- data ---------------------------------------------------------------

  _call(type, data = {}) {
    const msg = { type: `${DOMAIN}/${type}`, ...data };
    if (this._config.entry_id) msg.entry_id = this._config.entry_id;
    return this._hass.callWS(msg);
  }

  async _load() {
    if (!this._config.board_id) return this._render();
    const seq = ++this._seq;
    this._lastPoll = Date.now();
    try {
      const board = await this._call("board", { board_id: Number(this._config.board_id) });
      if (seq !== this._seq) return; // a newer request is on its way
      this._loadError = null;
      const json = JSON.stringify(board);
      if (json !== this._json) {
        this._json = json;
        this._board = board;
        this._render();
      } else this._renderBanner();
    } catch (err) {
      if (seq !== this._seq) return;
      this._loadError = errorText(err);
      this._board ? this._renderBanner() : this._render();
    }
  }

  /** Run a change, show what went wrong, and reload the board either way. */
  async _do(action) {
    let ok = true;
    try {
      this._error = null;
      await action();
    } catch (err) {
      ok = false;
      this._error = errorText(err);
    }
    this._json = null; // the screen may hold an optimistic change
    await this._load();
    this._renderBanner();
    return ok;
  }

  get _canEdit() {
    return !!this._board?.permissions?.PERMISSION_EDIT && !this._board.archived;
  }

  get _canManage() {
    return !!this._board?.permissions?.PERMISSION_MANAGE && !this._board.archived;
  }

  _ids(stackId, cardId) {
    return { board_id: this._board.id, stack_id: stackId, card_id: cardId };
  }

  _findCard(cardId) {
    for (const stack of this._board?.stacks || []) {
      const card = stack.cards.find((c) => c.id === cardId);
      if (card) return { card, stack };
    }
    return null;
  }

  // ---- board --------------------------------------------------------------

  _build() {
    if (!this._root) {
      this._header = h("div", { class: "header" });
      this._banners = h("div");
      this._boardEl = h("div", { class: "board" });
      this._dialogs = h("div");
      this._root = h("ha-card", {}, this._header, this._banners, this._boardEl);
      this.shadowRoot.append(h("style", {}, STYLE), this._root, this._dialogs);
      // Must be non-passive and registered up front to be able to stop scrolling mid-drag.
      this._boardEl.addEventListener("touchmove", (ev) => this._drag?.active && ev.preventDefault(), { passive: false });
    }
    this._size();
    this._render();
  }

  _renderBanner() {
    if (!this._banners) return;
    const messages = [this._error, this._loadError].filter(Boolean);
    this._banners.replaceChildren(
      ...messages.map((m) =>
        h("div", { class: "banner" }, h("span", {}, m), iconButton("close", "Dismiss", () => {
          this._error = this._loadError = null;
          this._renderBanner();
        }))
      )
    );
  }

  _render() {
    if (!this._boardEl) return;
    this._renderBanner();
    if (this._drag?.active) {
      this._renderPending = true;
      return;
    }
    const board = this._board;
    if (!board) {
      this._header.replaceChildren(h("h2", {}, this._config.title || "Nextcloud Deck"));
      const text = !this._config.board_id ? "Edit this card and choose a board." : this._loadError ? "The board could not be loaded." : "Loading…";
      this._boardEl.replaceChildren(h("div", { class: "empty" }, text));
      return;
    }
    this._renderHeader(board);

    const scrollLeft = this._boardEl.scrollLeft;
    const scrollTops = new Map([...this._boardEl.querySelectorAll(".cards")].map((el) => [el.dataset.stackId, el.scrollTop]));
    const focused = this.shadowRoot.activeElement;
    const typing = focused?.classList.contains("new-card");
    const focusedTile = focused?.dataset?.cardId;

    this._boardEl.replaceChildren(...board.stacks.map((stack) => this._renderStack(stack)));
    if (!board.stacks.length) this._boardEl.append(h("div", { class: "empty" }, "This board has no lists yet."));

    this._boardEl.scrollLeft = scrollLeft;
    for (const el of this._boardEl.querySelectorAll(".cards")) el.scrollTop = scrollTops.get(el.dataset.stackId) || 0;
    if (typing) this._boardEl.querySelector(".new-card")?.focus();
    else if (focusedTile) this._boardEl.querySelector(`[data-card-id="${Number(focusedTile)}"]`)?.focus();
  }

  _renderHeader(board) {
    // Keep the filter box itself across renders so typing is not interrupted.
    this._search ||= h("input", {
      type: "search",
      placeholder: "Filter cards",
      "aria-label": "Filter cards",
      oninput: (ev) => {
        this._filter = ev.target.value.trim().toLowerCase();
        this._applyFilter();
      },
    });
    this._titleEl ||= h("h2");
    this._titleEl.textContent = this._config.title || board.title;
    // The buttons are made once: replacing them on refresh would swallow a click in progress.
    this._buttons ||= {
      add: iconButton("playlist-plus", "Add list", () => this._addStack()),
      labels: iconButton("label-multiple-outline", "Labels", () => this._openLabels()),
      archived: iconButton("archive-outline", "Archived cards", () => this._openArchived()),
      refresh: iconButton("refresh", "Refresh", () => this._load()),
    };
    this._buttons.add.hidden = this._buttons.labels.hidden = !this._canManage;
    this._dot ||= h("span", { class: "dot" });
    this._dot.style.background = hex(board.color, "var(--primary-color)");
    this._tools ||= h("div", { class: "tools" }, this._search, Object.values(this._buttons));
    if (this._tools.parentNode !== this._header) this._header.replaceChildren(this._dot, this._titleEl, this._tools);
  }

  _matches(card) {
    if (!this._filter) return true;
    const text = [
      card.title,
      card.description,
      ...(card.labels || []).map((l) => l.title),
      ...(card.assignedUsers || []).map((u) => person(u).displayname),
    ];
    return text.join("\n").toLowerCase().includes(this._filter);
  }

  _applyFilter() {
    for (const tile of this._boardEl.querySelectorAll(".tile[data-card-id]")) {
      const found = this._findCard(Number(tile.dataset.cardId));
      tile.hidden = !!found && !this._matches(found.card);
    }
  }

  _renderStack(stack) {
    const header = h(
      "header",
      { class: this._canManage ? "grab" : "" },
      stack.isDoneColumn && icon("check-circle-outline"),
      h("b", {}, stack.title),
      h("span", { class: "count" }, String(stack.cards.length)),
      this._canManage && iconButton("dots-vertical", "List options", () => this._openStack(stack))
    );
    const list = h("div", { class: "cards", dataset: { stackId: stack.id } }, stack.cards.map((c) => this._renderTile(c, stack)));
    const el = h("section", { class: "stack", dataset: { stackId: stack.id } }, header, list);
    if (this._canManage)
      header.addEventListener("pointerdown", (ev) => this._pointerDown(ev, { type: "stack", el, stackId: stack.id }));
    if (this._canEdit) el.append(this._renderAdd(stack));
    return el;
  }

  _renderTile(card, stack) {
    const locale = this._hass.locale?.language;
    const badges = [];
    if (card.done) badges.push(h("span", { class: "ok" }, icon("check"), "Done"));
    if (card.duedate) {
      const overdue = !card.done && new Date(card.duedate) < new Date();
      badges.push(h("span", { class: overdue ? "overdue" : "", title: longDate(card.duedate, locale) }, icon("clock-outline"), shortDate(card.duedate, locale)));
    }
    if (card.description) {
      const tasks = card.description.match(/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/gm) || [];
      const done = tasks.filter((t) => /\[[xX]\]$/.test(t)).length;
      badges.push(
        tasks.length
          ? h("span", {}, icon("checkbox-marked-outline"), `${done}/${tasks.length}`)
          : h("span", { title: "Has a description" }, icon("text"))
      );
    }
    if (card.commentsCount) badges.push(h("span", {}, icon("comment-outline"), String(card.commentsCount)));
    if (card.attachmentCount) badges.push(h("span", {}, icon("paperclip"), String(card.attachmentCount)));
    const people = (card.assignedUsers || []).map(person);
    if (people.length)
      badges.push(h("span", { class: "avatars" }, people.map((p) => h("span", { class: "avatar", title: p.displayname }, initials(p.displayname)))));

    const tile = h(
      "div",
      {
        class: `tile${card.done ? " done" : ""}`,
        tabindex: "0",
        role: "button",
        hidden: !this._matches(card),
        dataset: { cardId: card.id },
        style: card.color ? `border-left-color:${hex(card.color, "transparent")}` : "",
        onclick: () => !this._suppressClick && this._openCard(card.id),
        onkeydown: (ev) => (ev.key === "Enter" || ev.key === " ") && (ev.preventDefault(), this._openCard(card.id)),
        oncontextmenu: (ev) => this._drag && ev.preventDefault(),
      },
      card.labels?.length ? h("div", { class: "chips" }, card.labels.map(chip)) : null,
      h("div", { class: "title" }, card.title),
      h("div", { class: "badges" }, badges)
    );
    if (this._canEdit)
      tile.addEventListener("pointerdown", (ev) => this._pointerDown(ev, { type: "card", el: tile, cardId: card.id, stackId: stack.id }));
    return tile;
  }

  _renderAdd(stack) {
    const wrap = h("div", { class: "add" });
    if (this._adding !== stack.id) {
      wrap.append(
        h("button", {
          type: "button",
          onclick: () => {
            this._adding = stack.id;
            this._draft = "";
            this._render();
            this._boardEl.querySelector(".new-card")?.focus();
          },
        }, "+ Add card")
      );
      return wrap;
    }
    const close = () => {
      this._adding = null;
      this._render();
    };
    const submit = async () => {
      const title = this._draft.trim();
      if (!title || this._saving) return;
      this._saving = true;
      this._draft = "";
      const input = this._boardEl.querySelector(".new-card");
      if (input) input.value = "";
      const ok = await this._do(() => this._call("card_create", { board_id: this._board.id, stack_id: stack.id, title }));
      this._saving = false;
      if (!ok) {
        this._draft = title;
        this._render();
      }
    };
    wrap.append(
      h("input", {
        class: "new-card",
        placeholder: "Card title",
        maxlength: "255",
        value: this._draft,
        oninput: (ev) => (this._draft = ev.target.value),
        onkeydown: (ev) => {
          if (ev.key === "Enter") submit();
          if (ev.key === "Escape") close();
        },
      }),
      h("div", { class: "row" }, h("button", { type: "button", class: "primary", onclick: submit }, "Add"), h("button", { type: "button", onclick: close }, "Cancel"))
    );
    return wrap;
  }

  // ---- drag and drop (mouse, pen and touch) -------------------------------

  _pointerDown(ev, source) {
    if (ev.button !== 0 || this._drag || ev.target.closest("button, input, a")) return;
    const drag = { ...source, x: ev.clientX, y: ev.clientY, startX: ev.clientX, startY: ev.clientY, pointerId: ev.pointerId, touch: ev.pointerType === "touch", active: false };
    this._drag = drag;
    this._suppressClick = false;
    drag.move = (e) => this._pointerMove(e);
    drag.up = (e) => e.pointerId === drag.pointerId && this._endDrag(e.type === "pointerup");
    drag.key = (e) => e.key === "Escape" && this._endDrag(false);
    window.addEventListener("pointermove", drag.move);
    window.addEventListener("pointerup", drag.up);
    window.addEventListener("pointercancel", drag.up);
    window.addEventListener("keydown", drag.key);
    if (drag.touch) drag.hold = setTimeout(() => this._lift(), HOLD_MS);
  }

  _pointerMove(ev) {
    const drag = this._drag;
    if (!drag || ev.pointerId !== drag.pointerId) return;
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    if (!drag.active) {
      const far = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
      if (drag.touch) {
        if (far > HOLD_SLOP) this._endDrag(false); // the finger is scrolling
        return;
      }
      if (far < 6) return;
      this._lift();
    }
    ev.preventDefault();
  }

  _lift() {
    const drag = this._drag;
    const rect = drag.el.getBoundingClientRect();
    drag.active = true;
    drag.offsetX = drag.startX - rect.left;
    drag.offsetY = drag.startY - rect.top;
    const copy = drag.el.cloneNode(true);
    copy.style.width = `${rect.width}px`;
    if (drag.type === "stack") copy.style.maxHeight = `${rect.height}px`;
    // A popover sits in the top layer, so transformed ancestors cannot offset it.
    drag.ghost = h("div", { class: "ghost", popover: "manual" }, copy);
    this._dialogs.append(drag.ghost);
    drag.ghost.showPopover?.();
    drag.placeholder = h("div", { class: "placeholder" });
    drag.placeholder.style.height = `${rect.height}px`;
    if (drag.type === "stack") drag.placeholder.style.flex = `0 0 ${rect.width}px`;
    drag.el.after(drag.placeholder);
    drag.el.style.display = "none";
    this.shadowRoot.activeElement?.blur();
    if (drag.touch) navigator.vibrate?.(30);
    const frame = () => {
      if (this._drag !== drag) return;
      this._dragFrame();
      drag.raf = requestAnimationFrame(frame);
    };
    frame();
  }

  _dragFrame() {
    const drag = this._drag;
    const { x, y } = drag;
    drag.ghost.style.left = `${x - drag.offsetX}px`;
    drag.ghost.style.top = `${y - drag.offsetY}px`;
    const step = (pos, start, end) => (pos < start + 48 ? -12 : pos > end - 48 ? 12 : 0);
    const board = this._boardEl.getBoundingClientRect();
    this._boardEl.scrollLeft += step(x, board.left, board.right);

    if (drag.type === "stack") {
      const others = [...this._boardEl.querySelectorAll(".stack")].filter((s) => s !== drag.el);
      const before = others.find((s) => {
        const r = s.getBoundingClientRect();
        return x < r.left + r.width / 2;
      });
      this._boardEl.insertBefore(drag.placeholder, before || null);
      return;
    }
    const column = [...this._boardEl.querySelectorAll(".stack")].find((s) => {
      const r = s.getBoundingClientRect();
      return x >= r.left && x <= r.right;
    });
    if (!column) return;
    const list = column.querySelector(".cards");
    const r = list.getBoundingClientRect();
    list.scrollTop += step(y, r.top, r.bottom);
    const before = [...list.querySelectorAll(".tile")]
      .filter((t) => t !== drag.el && !t.hidden)
      .find((t) => {
        const b = t.getBoundingClientRect();
        return y < b.top + b.height / 2;
      });
    list.insertBefore(drag.placeholder, before || null);
  }

  _endDrag(drop) {
    const drag = this._drag;
    if (!drag) return;
    this._drag = null;
    clearTimeout(drag.hold);
    cancelAnimationFrame(drag.raf);
    window.removeEventListener("pointermove", drag.move);
    window.removeEventListener("pointerup", drag.up);
    window.removeEventListener("pointercancel", drag.up);
    window.removeEventListener("keydown", drag.key);
    if (!drag.active) return;
    this._suppressClick = true;
    setTimeout(() => (this._suppressClick = false), 50);
    const parent = drag.placeholder.parentNode;
    // Position among the other items: everything before the placeholder, not counting the dragged one.
    const selector = drag.type === "stack" ? ".stack" : ".tile";
    const previous = [];
    for (let el = drag.placeholder.previousElementSibling; el; el = el.previousElementSibling)
      if (el !== drag.el && el.matches(selector)) previous.unshift(el);
    drag.ghost.remove();
    drag.placeholder.remove();
    drag.el.style.display = "";
    this._renderPending = false;
    if (drop && parent) {
      if (drag.type === "stack") this._dropStack(drag.stackId, previous.length);
      else this._dropCard(drag.cardId, drag.stackId, Number(parent.dataset.stackId), previous.length);
    }
    this._render();
  }

  _dropStack(stackId, index) {
    const stacks = [...this._board.stacks];
    const from = stacks.findIndex((s) => s.id === stackId);
    if (from < 0 || from === index) return;
    stacks.splice(index, 0, ...stacks.splice(from, 1));
    this._board = { ...this._board, stacks };
    this._seq++; // an answer already on its way is out of date
    this._do(() => this._call("stack_reorder", { board_id: this._board.id, stack_ids: stacks.map((s) => s.id) }));
  }

  _dropCard(cardId, fromId, toId, index) {
    const from = this._board.stacks.find((s) => s.id === fromId);
    const to = this._board.stacks.find((s) => s.id === toId);
    const at = from?.cards.findIndex((c) => c.id === cardId) ?? -1;
    if (!to || at < 0 || (from === to && at === index)) return;
    const [card] = from.cards.splice(at, 1);
    to.cards.splice(index, 0, card);
    this._seq++;
    this._do(() => this._call("card_move", { ...this._ids(toId, cardId), order: index }));
  }

  // ---- dialogs ------------------------------------------------------------

  _dialog(onclose) {
    this._closeDialog();
    const body = h("div", { class: "body" });
    const dialog = h("dialog", {}, body);
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (this._modal?.dialog === dialog) this._modal = null;
      onclose?.();
    });
    // A click on the backdrop lands on the dialog element itself.
    let downOutside = false;
    dialog.addEventListener("pointerdown", (ev) => (downOutside = ev.target === dialog));
    dialog.addEventListener("click", (ev) => downOutside && ev.target === dialog && dialog.close());
    // Keep Home Assistant's keyboard shortcuts out of the dialog.
    dialog.addEventListener("keydown", (ev) => ev.stopPropagation());
    this._dialogs.append(dialog);
    this._modal = { dialog, body };
    dialog.showModal();
    return this._modal;
  }

  _closeDialog() {
    this._modal?.dialog.close();
    this._modal = null;
  }

  _dialogHeader(modal, title) {
    return h("div", { class: "row" }, h("h3", { class: "grow" }, title), iconButton("close", "Close", () => modal.dialog.close()));
  }

  /** Run a change from a dialog; errors are shown at the top of the dialog. */
  async _inDialog(modal, action) {
    modal.body.querySelector(".banner")?.remove();
    try {
      await action();
      this._json = null;
      this._load();
      return true;
    } catch (err) {
      modal.body.prepend(h("div", { class: "banner" }, h("span", {}, errorText(err))));
      modal.body.scrollTop = 0;
      return false;
    }
  }

  _nameForm(value, button, onsubmit, max = 100) {
    const input = h("input", { class: "grow", value, maxlength: String(max), placeholder: "Name" });
    const submit = () => input.value.trim() && onsubmit(input.value.trim());
    input.addEventListener("keydown", (ev) => ev.key === "Enter" && submit());
    return h("div", { class: "row" }, input, h("button", { type: "button", class: "primary", onclick: submit }, button));
  }

  _addStack() {
    const modal = this._dialog();
    const form = this._nameForm("", "Add list", async (title) => {
      if (await this._inDialog(modal, () => this._call("stack_create", { board_id: this._board.id, title }))) modal.dialog.close();
    });
    modal.body.append(this._dialogHeader(modal, "New list"), form);
    form.querySelector("input").focus();
  }

  _openStack(stack) {
    const modal = this._dialog();
    const ids = { board_id: this._board.id, stack_id: stack.id };
    const run = async (type, data) => {
      if (await this._inDialog(modal, () => this._call(type, data))) modal.dialog.close();
    };
    modal.body.append(
      this._dialogHeader(modal, "List"),
      this._nameForm(stack.title, "Rename", (title) => run("stack_rename", { ...ids, title })),
      h("div", { class: "actions" },
        h("button", { type: "button", onclick: () => run("stack_set_done", { ...ids, is_done: !stack.isDoneColumn }) },
          stack.isDoneColumn ? "Stop using as “done” list" : "Use as “done” list"),
        h("button", {
          type: "button",
          class: "danger",
          onclick: () => confirm(`Delete the list “${stack.title}” and its ${stack.cards.length} card(s)?`) && run("stack_delete", ids),
        }, "Delete list"))
    );
  }

  _openLabels() {
    const modal = this._dialog();
    const boardId = this._board.id;
    const labelRow = (label) => {
      const color = h("input", { type: "color", value: hex(label?.color, "#0082c9"), "aria-label": "Colour" });
      const name = h("input", { class: "grow", value: label?.title || "", maxlength: "100", placeholder: "New label" });
      const save = async () => {
        if (!name.value.trim()) return;
        const data = { board_id: boardId, title: name.value.trim(), color: color.value.slice(1) };
        const ok = await this._inDialog(modal, () =>
          label ? this._call("label_update", { ...data, label_id: label.id }) : this._call("label_create", data));
        if (ok) await refresh();
      };
      name.addEventListener("keydown", (ev) => ev.key === "Enter" && save());
      return h("div", { class: "row" }, color, name,
        h("button", { type: "button", onclick: save }, label ? "Save" : "Add"),
        label && iconButton("delete-outline", "Delete label", async () => {
          if (!confirm(`Delete the label “${label.title}” from all cards?`)) return;
          if (await this._inDialog(modal, () => this._call("label_delete", { board_id: boardId, label_id: label.id }))) await refresh();
        }, "danger"));
    };
    const rows = h("div", { class: "body", style: "padding:0;overflow:visible;max-height:none" });
    const refresh = async () => {
      await this._load();
      rows.replaceChildren(...(this._board.labels || []).map(labelRow), labelRow(null));
    };
    modal.body.append(this._dialogHeader(modal, "Labels"), rows);
    rows.replaceChildren(...(this._board.labels || []).map(labelRow), labelRow(null));
  }

  async _openArchived() {
    const modal = this._dialog();
    const boardId = this._board.id;
    const list = h("div", {}, "Loading…");
    modal.body.append(this._dialogHeader(modal, "Archived cards"), list);
    const load = async () => {
      let stacks;
      try {
        stacks = await this._call("archived", { board_id: boardId });
      } catch (err) {
        list.textContent = errorText(err);
        return;
      }
      const cards = stacks.flatMap((s) => (s.cards || []).map((c) => ({ card: c, stack: s })));
      list.replaceChildren(...cards.map(({ card, stack }) =>
        h("div", { class: "item row" },
          h("div", { class: "grow" }, h("div", {}, card.title), h("div", { class: "muted" }, stack.title)),
          this._canEdit && h("button", {
            type: "button",
            onclick: async () => (await this._inDialog(modal, () =>
              this._call("card_archive", { board_id: boardId, stack_id: stack.id, card_id: card.id, archived: false }))) && load(),
          }, "Restore"))));
      if (!cards.length) list.textContent = "No archived cards.";
    };
    load();
  }

  // ---- card details -------------------------------------------------------

  _openCard(cardId) {
    const found = this._findCard(cardId);
    if (!found) return;
    const modal = this._dialog();
    new CardDetails(this, modal, found.card, found.stack.id).render();
  }
}

/** The content of one card's dialog. */
class CardDetails {
  constructor(view, modal, card, stackId) {
    this.view = view;
    this.modal = modal;
    this.card = card;
    this.stackId = stackId;
    this.locale = view._hass.locale?.language;
    this.sections = {};
  }

  get ids() {
    return this.view._ids(this.stackId, this.card.id);
  }

  async run(action) {
    return this.view._inDialog(this.modal, action);
  }

  /** Re-read the card after a change and redraw the parts that show it. */
  async refresh() {
    await this.run(async () => {
      this.card = await this.view._call("card", this.ids);
    });
    this.renderMeta();
    this.renderDescription();
  }

  /** Lock the controls until the screen shows the result, so no click acts on stale state. */
  async locked(action) {
    const parts = [this.sections.meta, this.sections.description];
    for (const part of parts) part.inert = true;
    try {
      return await action();
    } finally {
      for (const part of parts) part.inert = false;
    }
  }

  async change(type, data) {
    return this.locked(async () => {
      const ok = await this.run(() => this.view._call(type, { ...this.ids, ...data }));
      if (ok) await this.refresh();
      else this.renderMeta(); // put the controls back to what is saved
      return ok;
    });
  }

  async update(changes, extra = {}) {
    return this.locked(() => this.save(changes, extra));
  }

  async save(changes, extra) {
    let updated;
    const ok = await this.run(async () => {
      updated = await this.view._call("card_update", { ...this.ids, changes, ...extra });
    });
    if (ok) {
      this.stackId = updated.stackId || this.stackId;
      await this.refresh();
    } else this.renderMeta();
    return ok;
  }

  render() {
    for (const name of ["meta", "description", "attachments", "comments", "actions"])
      this.sections[name] = h("section");
    const edit = this.view._canEdit;
    const title = h("input", { class: "title-input", value: this.card.title, maxlength: "255", readonly: !edit, "aria-label": "Title" });
    title.addEventListener("change", async () => {
      const value = title.value.trim();
      if (!value || !(await this.update({ title: value }))) title.value = this.card.title;
    });
    title.addEventListener("keydown", (ev) => ev.key === "Enter" && title.blur());
    this.modal.body.replaceChildren(
      h("div", { class: "row" }, title, iconButton("close", "Close", () => this.modal.dialog.close())),
      ...Object.values(this.sections)
    );
    title.blur();
    this.renderMeta();
    this.renderDescription();
    this.renderAttachments();
    this.renderComments();
    this.renderActions();
  }

  renderMeta() {
    const { view, card } = this;
    const board = view._board;
    const edit = view._canEdit;

    const list = h("select", { disabled: !edit }, board.stacks.map((s) => h("option", { value: String(s.id) }, s.title)));
    list.value = String(this.stackId);
    list.addEventListener("change", () => this.locked(async () => {
      const target = board.stacks.find((s) => s.id === Number(list.value));
      const ok = await this.run(() =>
        view._call("card_move", { board_id: board.id, stack_id: target.id, card_id: card.id, order: target.cards.length }));
      if (ok) this.stackId = target.id;
      await this.refresh();
    }));

    const date = (key) => {
      const input = h("input", { type: "datetime-local", value: toInput(card[key]), disabled: !edit });
      input.addEventListener("change", () => this.update({ [key]: fromInput(input.value) }));
      return input;
    };
    const done = h("input", { type: "checkbox", checked: !!card.done, disabled: !edit });
    done.addEventListener("change", () => this.update({ done: done.checked ? new Date().toISOString() : null }));

    const color = h("input", { type: "color", value: hex(card.color, "#888888"), disabled: !edit });
    color.addEventListener("change", () => this.update({ color: color.value.slice(1) }));

    const assignedLabels = new Set((card.labels || []).map((l) => l.id));
    const labels = (board.labels || []).filter((l) => edit || assignedLabels.has(l.id)).map((label) => {
      const on = assignedLabels.has(label.id);
      return h("button", {
        type: "button",
        class: `toggle ${on ? "on" : "off"}`,
        "aria-pressed": String(on),
        disabled: !edit,
        style: `background:${hex(label.color, "#888")};color:${textOn(label.color)}`,
        onclick: () => this.change("card_label", { label_id: label.id, assigned: !on }),
      }, `${on ? "✓ " : ""}${label.title}`);
    });

    const assigned = new Map((card.assignedUsers || []).map((u) => [person(u).uid, u]));
    const members = new Map((board.users || []).map((u) => [u.uid, u]));
    for (const [uid, u] of assigned) if (!members.has(uid)) members.set(uid, { ...person(u), type: u.type });
    const users = [...members.values()].filter((u) => edit || assigned.has(u.uid)).map((user) => {
      const on = assigned.has(user.uid);
      return h("button", {
        type: "button",
        class: `toggle ${on ? "on" : ""}`,
        "aria-pressed": String(on),
        disabled: !edit,
        onclick: () => this.change("card_user", { user_id: user.uid, user_type: assigned.get(user.uid)?.type ?? 0, assigned: !on }),
      }, `${on ? "✓ " : ""}${user.displayname || user.uid}`);
    });

    this.sections.meta.replaceChildren(
      h("div", { class: "fields" },
        h("label", {}, "List", list),
        h("label", {}, "Start", date("startdate")),
        h("label", {}, "Due", date("duedate")),
        h("label", {}, "Colour", h("span", { class: "row" }, color,
          card.color && edit && h("button", { type: "button", class: "link", onclick: () => this.update({ color: null }) }, "Remove")))),
      h("p", { class: "row" }, h("label", { class: "row" }, done, card.done ? `Done ${longDate(card.done, this.locale)}` : "Done")),
      h("h3", {}, "Labels"),
      h("div", { class: "row" }, labels.length ? labels : h("span", { class: "muted" }, "None")),
      h("h3", { style: "margin-top:12px" }, "Assigned"),
      h("div", { class: "row" }, users.length ? users : h("span", { class: "muted" }, "Nobody"))
    );
  }

  renderDescription() {
    if (this.editing) return;
    const edit = this.view._canEdit;
    const source = this.card.description || "";
    const startEdit = () => {
      this.editing = true;
      const area = h("textarea", { rows: String(Math.min(18, Math.max(6, source.split("\n").length + 2))), "aria-label": "Description" });
      area.value = source;
      const stop = () => {
        this.editing = false;
        this.renderDescription();
      };
      const save = async () => {
        // The server refuses if the text changed since this editor was opened.
        const ok = await this.run(() => this.view._call("card_update", { ...this.ids, changes: { description: area.value }, expected_description: source }));
        if (!ok) return; // keep what was typed
        this.editing = false;
        await this.refresh();
      };
      area.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) save();
      });
      this.sections.description.replaceChildren(
        h("h3", {}, "Description"), area,
        h("div", { class: "row" },
          h("button", { type: "button", class: "primary", onclick: save }, "Save"),
          h("button", { type: "button", onclick: stop }, "Cancel"),
          h("span", { class: "muted" }, "Markdown")));
      area.focus();
    };
    this.sections.description.replaceChildren(
      h("h3", { class: "row" }, "Description", edit && h("button", { type: "button", class: "link", onclick: startEdit }, source ? "Edit" : "Add")),
      source
        ? markdown(source, edit && ((text) => this.update({ description: text }, { expected_description: source })))
        : h("span", { class: "muted" }, "No description")
    );
  }

  async renderAttachments() {
    const box = this.sections.attachments;
    const { view } = this;
    let items = [];
    let failed = null;
    try {
      items = await view._call("attachments", this.ids);
    } catch (err) {
      failed = errorText(err);
    }
    const base = () => `/api/${DOMAIN}/${this.entryId}/${view._board.id}/${this.stackId}/${this.card.id}/attachments`;
    const download = (a) => this.run(async () => {
      const name = a.extendedData?.info?.basename || a.data;
      await this.findEntry();
      const signed = await view._hass.callWS({ type: "auth/sign_path", path: `${base()}/${a.type}/${a.id}?filename=${encodeURIComponent(name)}`, expires: 60 });
      h("a", { href: view._hass.hassUrl ? view._hass.hassUrl(signed.path) : signed.path, download: name }).click();
    });
    const file = h("input", { type: "file", hidden: true });
    file.addEventListener("change", async () => {
      if (!file.files[0]) return;
      const ok = await this.run(async () => {
        await this.findEntry();
        const form = new FormData();
        form.append("file", file.files[0]);
        const response = await view._hass.fetchWithAuth(base(), { method: "POST", body: form });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.message || (response.status === 413 ? "The file is too large" : `Upload failed (${response.status})`));
        }
      });
      if (ok) this.renderAttachments();
      file.value = "";
    });
    box.replaceChildren(
      h("h3", { class: "row" }, "Attachments", view._canEdit && h("button", { type: "button", class: "link", onclick: () => file.click() }, "Upload")),
      file,
      ...(failed || !items.length ? [h("span", { class: "muted" }, failed || "None")] : []),
      ...items.map((a) =>
        h("div", { class: "item row" },
          h("div", { class: "grow" }, h("button", { type: "button", class: "link", onclick: () => download(a) }, a.extendedData?.info?.basename || a.data),
            h("span", { class: "muted" }, ` ${fileSize(a.extendedData?.filesize)}`)),
          view._canEdit && iconButton("delete-outline", "Delete attachment", async () => {
            if (!confirm(`Delete “${a.data}”?`)) return;
            if (await this.run(() => view._call("attachment_delete", { ...this.ids, attachment_id: a.id, kind: a.type }))) this.renderAttachments();
          }, "danger")))
    );
  }

  /** The upload and download URLs need the account id even if the card config omits it. */
  async findEntry() {
    this.entryId = this.view._config.entry_id || (await this.view._hass.callWS({ type: `${DOMAIN}/entries` }))[0]?.entry_id;
  }

  async renderComments() {
    const box = this.sections.comments;
    const { view } = this;
    const cardId = this.card.id;
    const list = h("div", {}, h("span", { class: "muted" }, "Loading…"));
    const input = h("textarea", { rows: "2", maxlength: "1000", placeholder: "Write a comment…", "aria-label": "New comment" });
    const replying = h("div", { class: "muted" });
    let parent = null;
    const replyTo = (c) => {
      parent = c;
      replying.replaceChildren(...(c ? [`Replying to ${c.actorDisplayName} `, h("button", { type: "button", class: "link", onclick: () => replyTo(null) }, "Cancel")] : []));
      if (c) input.focus();
    };
    let me;
    let comments = [];
    const load = async (more = false) => {
      try {
        const [page, entries] = await Promise.all([
          view._call("comments", { card_id: cardId, offset: more ? comments.length : 0 }),
          view._hass.callWS({ type: `${DOMAIN}/entries` }),
        ]);
        comments = more ? [...comments, ...page] : page;
        me = (entries.find((e) => e.entry_id === view._config.entry_id) || entries[0])?.username;
        draw(page.length === 50);
      } catch (err) {
        list.textContent = errorText(err);
      }
    };
    const draw = (hasMore) => {
      list.replaceChildren(...comments.map((c) => {
        const text = h("div", { class: "message" }, c.message);
        const item = h("div", { class: `item${c.replyTo ? " reply" : ""}` },
          h("div", { class: "muted" }, `${c.actorDisplayName} · ${longDate(c.creationDateTime, this.locale)}`), text);
        const actions = h("div", { class: "row" });
        if (view._canEdit) actions.append(h("button", { type: "button", class: "link", onclick: () => replyTo(c) }, "Reply"));
        // Only the author may change a comment.
        if (c.actorId?.toLowerCase() === me?.toLowerCase()) {
          actions.append(
            h("button", { type: "button", class: "link", onclick: () => {
              const area = h("textarea", { rows: "3", maxlength: "1000" });
              area.value = c.message;
              text.replaceChildren(area, h("button", { type: "button", class: "primary", onclick: async () => {
                if (area.value.trim() && (await this.run(() => view._call("comment_update", { card_id: cardId, comment_id: c.id, message: area.value })))) load();
              } }, "Save"));
              area.focus();
            } }, "Edit"),
            h("button", { type: "button", class: "link danger", onclick: async () => {
              if (confirm("Delete this comment?") && (await this.run(() => view._call("comment_delete", { card_id: cardId, comment_id: c.id })))) load();
            } }, "Delete"));
        }
        item.append(actions);
        return item;
      }));
      if (!comments.length) list.replaceChildren(h("span", { class: "muted" }, "No comments yet"));
      if (hasMore) list.append(h("button", { type: "button", class: "link", onclick: () => load(true) }, "Older comments"));
    };
    const post = async () => {
      const message = input.value.trim();
      if (!message || this.posting) return;
      this.posting = true;
      const ok = await this.run(() => view._call("comment_create", { card_id: cardId, message, ...(parent && { parent_id: parent.id }) }));
      this.posting = false;
      if (ok) {
        input.value = "";
        replyTo(null);
        load();
      }
    };
    box.replaceChildren(h("h3", {}, "Comments"), replying, input,
      h("div", { class: "row" }, h("button", { type: "button", onclick: post }, "Comment")), list);
    load();
  }

  renderActions() {
    const { view } = this;
    if (!view._canEdit) return;
    const closeAfter = async (action) => {
      if (await this.run(action)) this.modal.dialog.close();
    };
    const move = h("div", { class: "row" });
    const chooseBoard = async () => {
      await this.run(async () => {
        const boards = (await view._call("boards")).filter((b) => b.id !== view._board.id && !b.archived && b.permissions?.PERMISSION_EDIT !== false);
        if (!boards.length) throw new Error("There is no other board to move to");
        const board = h("select", {}, boards.map((b) => h("option", { value: String(b.id) }, b.title)));
        const stack = h("select");
        const loadStacks = () => this.run(async () => {
          const target = await view._call("board", { board_id: Number(board.value) });
          stack.replaceChildren(...target.stacks.map((s) => h("option", { value: String(s.id) }, s.title)));
        });
        board.addEventListener("change", loadStacks);
        move.replaceChildren(board, stack, h("button", { type: "button", class: "primary", onclick: () =>
          stack.value && closeAfter(() => view._call("card_move_board", { ...this.ids, target_board_id: Number(board.value), target_stack_id: Number(stack.value) })) }, "Move"));
        loadStacks();
      });
    };
    this.sections.actions.replaceChildren(
      h("div", { class: "actions" },
        h("button", { type: "button", onclick: () => closeAfter(() => view._call("card_clone", this.ids)) }, "Duplicate"),
        h("button", { type: "button", onclick: chooseBoard }, "Move to board…"),
        h("button", { type: "button", onclick: () => closeAfter(() => view._call("card_archive", { ...this.ids, archived: true })) }, "Archive"),
        h("button", { type: "button", class: "danger", onclick: () =>
          confirm(`Delete the card “${this.card.title}”?`) && closeAfter(() => view._call("card_delete", this.ids)) }, "Delete")),
      move
    );
  }
}

class NextcloudDeckCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config;
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._loadOptions();
    else if (this._form) this._form.hass = hass;
  }

  async _loadOptions() {
    try {
      this._entries = await this._hass.callWS({ type: `${DOMAIN}/entries` });
      const entry_id = this._config.entry_id || this._entries[0]?.entry_id;
      this._boards = entry_id ? await this._hass.callWS({ type: `${DOMAIN}/boards`, entry_id }) : [];
      this._error = this._entries.length ? null : "Add the Nextcloud Deck integration first (Settings → Devices & services).";
    } catch (err) {
      this._boards = [];
      this._error = errorText(err);
    }
    this._render();
  }

  _render() {
    if (!this._hass || !this._config || !this._boards) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => ({
        entry_id: "Nextcloud account",
        board_id: "Board",
        title: "Title (defaults to the board name)",
        height: "Height, e.g. 600px (optional)",
        refresh_interval: "Refresh every (seconds)",
      })[s.name];
      this._form.addEventListener("value-changed", (ev) => {
        const config = { ...ev.detail.value };
        if (config.entry_id !== this._config.entry_id) delete config.board_id;
        const reload = config.entry_id !== this._config.entry_id;
        // With several accounts the card must say which one its board belongs to.
        if (this._entries.length > 1 && !config.entry_id) config.entry_id = this._entries[0].entry_id;
        if (config.board_id) config.board_id = Number(config.board_id);
        for (const key of Object.keys(config)) if (config[key] === "" || config[key] === undefined) delete config[key];
        this._config = config;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
        if (reload) this._loadOptions();
      });
      this._message = h("p");
      this.append(this._message, this._form);
    }
    this._message.textContent = this._error || "";
    const select = (options) => ({ select: { mode: "dropdown", options } });
    this._form.hass = this._hass;
    this._form.schema = [
      ...(this._entries?.length > 1 ? [{ name: "entry_id", selector: select(this._entries.map((e) => ({ value: e.entry_id, label: e.title }))) }] : []),
      { name: "board_id", selector: select(this._boards.map((b) => ({ value: String(b.id), label: b.title }))) },
      { name: "title", selector: { text: {} } },
      { name: "height", selector: { text: {} } },
      { name: "refresh_interval", selector: { number: { min: 5, max: 3600, mode: "box" } } },
    ];
    this._form.data = {
      refresh_interval: 30,
      ...this._config,
      ...(this._config.board_id ? { board_id: String(this._config.board_id) } : {}),
    };
  }
}

if (!customElements.get("nextcloud-deck-card")) {
  customElements.define("nextcloud-deck-card", NextcloudDeckCard);
  customElements.define("nextcloud-deck-card-editor", NextcloudDeckCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "nextcloud-deck-card",
    name: "Nextcloud Deck board",
    description: "A Deck board with lists and cards",
  });
}
