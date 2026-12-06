import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const React = require('react');

class Dugum {
  constructor(document, ad, tur, data = '') {
    this.ownerDocument = document;
    this.nodeType = tur;
    this.nodeName = ad;
    this.tagName = ad;
    this.namespaceURI = 'http://www.w3.org/1999/xhtml';
    this.parentNode = null;
    this.childNodes = [];
    this.attributes = {};
    this.style = { setProperty(ad, deger) { this[ad] = deger; } };
    this.data = data;
    this.listeners = new Map();
    this.selectionStart = 0;
    this.selectionEnd = 0;
  }

  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get parentElement() { return this.parentNode; }
  getRootNode() { return this.ownerDocument; }
  getBoundingClientRect() { return { x: 0, y: 0, top: 0, left: 0, width: 720, height: 720, right: 720, bottom: 720 }; }
  get type() { return this.getAttribute('type') ?? (this.tagName === 'INPUT' ? 'text' : ''); }
  set type(deger) { this.setAttribute('type', deger); }
  get defaultValue() { return this._defaultValue ?? ''; }
  set defaultValue(deger) { this._defaultValue = deger; }
  get value() { return this._value ?? this.defaultValue; }
  set value(deger) { this._value = deger; }
  get textContent() {
    return this.nodeType === 3 ? this.data : this.childNodes.map((d) => d.textContent).join('');
  }

  set textContent(metin) {
    while (this.firstChild) this.removeChild(this.firstChild);
    if (metin) this.appendChild(this.ownerDocument.createTextNode(metin));
  }

  // Gerçek DOM gibi: React metin düğümünü yerinde `nodeValue` ile günceller.
  get nodeValue() { return this.nodeType === 3 ? this.data : null; }
  set nodeValue(metin) { if (this.nodeType === 3) this.data = String(metin); }

  setAttribute(ad, deger) { this.attributes[ad] = String(deger); }
  getAttribute(ad) { return this.attributes[ad] ?? null; }
  hasAttribute(ad) { return ad in this.attributes; }
  removeAttribute(ad) { delete this.attributes[ad]; }

  appendChild(cocuk) { return this.insertBefore(cocuk, null); }

  insertBefore(cocuk, sonraki) {
    cocuk.parentNode?.removeChild(cocuk);
    const indis = sonraki === null ? this.childNodes.length : this.childNodes.indexOf(sonraki);
    this.childNodes.splice(indis, 0, cocuk);
    cocuk.parentNode = this;
    return cocuk;
  }

  removeChild(cocuk) {
    const indis = this.childNodes.indexOf(cocuk);
    if (indis === -1) throw new Error('Çocuk düğüm bulunamadı');
    this.childNodes.splice(indis, 1);
    cocuk.parentNode = null;
    return cocuk;
  }

  contains(dugum) {
    return this === dugum || this.childNodes.some((cocuk) => cocuk.contains(dugum));
  }

  setSelectionRange(start, end) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  focus() {
    if (this.ownerDocument.activeElement === this) return;
    this.ownerDocument.activeElement = this;
    this.dispatch('focusin');
  }

  addEventListener(tur, dinleyici, yakala) {
    const anahtar = tur + ':' + (yakala === true);
    this.listeners.set(anahtar, [...(this.listeners.get(anahtar) ?? []), dinleyici]);
  }

  removeEventListener() {}
  attachEvent(tur, dinleyici) { this.addEventListener(tur.slice(2), dinleyici); }
  detachEvent() {}

  dispatch(type) {
    let durdu = false;
    const olay = {
      type, target: this, altKey: false,
      stopPropagation() { durdu = true; },
      preventDefault() { this.defaultPrevented = true; },
    };
    const yol = [];
    for (let dugum = this; dugum; dugum = dugum.parentNode) yol.push(dugum);
    for (const yakala of [true, false]) {
      for (const dugum of yakala ? [...yol].reverse() : yol) {
        for (const dinleyici of dugum.listeners.get(type + ':' + yakala) ?? []) dinleyici(olay);
        if (durdu) return;
      }
    }
  }
}

export function domKur(t, { tarayici = false } = {}) {
  const sunucuWeb = tarayici ? null : require('react-native-web');
  const document = {
    nodeType: 9,
    oninput: null,
    createElement: (ad) => new Dugum(document, ad.toUpperCase(), 1),
    createElementNS: (ns, ad) => Object.assign(new Dugum(document, ad, 1), { namespaceURI: ns }),
    createTextNode: (metin) => new Dugum(document, '#text', 3, metin),
    getElementById: () => null,
    contains: node => document.documentElement.contains(node),
    addEventListener() {},
    removeEventListener() {},
  };
  document.documentElement = document.createElement('html');
  document.head = document.createElement('head');
  document.documentElement.appendChild(document.head);
  document.body = document.createElement('body');
  document.documentElement.appendChild(document.body);
  document.activeElement = document.body;
  const pencere = { document, location: new URL("https://local.invalid/"), HTMLElement: Dugum, HTMLIFrameElement: class {},
    addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ direction: 'ltr' }) };
  document.defaultView = pencere;
  const onceki = { window: globalThis.window, document: globalThis.document, act: globalThis.IS_REACT_ACT_ENVIRONMENT,
    Node: globalThis.Node, ShadowRoot: globalThis.ShadowRoot };
  globalThis.window = pencere;
  globalThis.document = document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  if (tarayici) {
    globalThis.Node = Dugum;
    globalThis.ShadowRoot = class {};
  }
  const nativeWeb = sunucuWeb ?? require('react-native-web');
  const { createRoot } = require('react-dom/client');
  const host = tarayici ? document.body.appendChild(document.createElement("div")) : document.body;
  const domKoku = createRoot(host);
  t.after(async () => {
    try { await React.act(() => domKoku.unmount()); }
    finally {
      globalThis.window = onceki.window;
      globalThis.document = onceki.document;
      globalThis.IS_REACT_ACT_ENVIRONMENT = onceki.act;
      globalThis.Node = onceki.Node;
      globalThis.ShadowRoot = onceki.ShadowRoot;
    }
  });
  const dugumler = (ust = document.body) => [ust, ...ust.childNodes.flatMap((d) => dugumler(d))];
  return {
    React, nativeWeb, document, dugumler,
    goster: (agac) => React.act(() => domKoku.render(agac)),
    tikla: (dugum) => React.act(() => dugum.dispatch('click')),
    sec: (dugum, start, end) => React.act(() => {
      dugum.focus();
      dugum.setSelectionRange(start, end);
      dugum.dispatch('keyup');
    }),
    yaz: (dugum, metin) => React.act(() => {
      dugum.focus();
      // Tarayıcı girdisi, React'in JS değer izleyicisinin dışında değişir.
      Object.getOwnPropertyDescriptor(Dugum.prototype, 'value').set.call(dugum, metin);
      if (tarayici) dugum.dispatch('input');
      dugum.dispatch('keyup');
    }),
  };
}
