/* @ds-bundle: {"format":4,"namespace":"Winterlight","components":[{"name":"Button"},{"name":"IconButton"},{"name":"Toggle"},{"name":"Checkbox"},{"name":"Radio"},{"name":"Select"},{"name":"Slider"},{"name":"NumberField"},{"name":"ColorPicker"},{"name":"Tabs"},{"name":"Tooltip"},{"name":"Menu"},{"name":"ContextMenu"},{"name":"Dialog"},{"name":"Sheet"},{"name":"Toast"},{"name":"EmptyState"},{"name":"ErrorState"},{"name":"Progress"},{"name":"SceneCard"},{"name":"LayerRow"},{"name":"PropertyInspector"},{"name":"PerformanceMeter"},{"name":"DisplayCard"},{"name":"ProfileSwitcher"}]} */
(function () {
  var React = window.React;
  var h = React.createElement;
  var useState = React.useState;

  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(' '); }
  function useControlled(value, def) {
    var s = useState(def);
    return value !== undefined ? [value, function () {}] : s;
  }

  var PATHS = {
    play: 'M8 5.5v13l10-6.5z', pause: 'M8 5v14M16 5v14', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
    check: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18', down: 'M6 9l6 6 6-6', right: 'M9 6l6 6-6 6',
    eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
    'eye-off': 'M4 4l16 16M9.9 6A9.6 9.6 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 01-3 3.8M6.2 7.8A16 16 0 002.5 12S6 18.5 12 18.5c1.5 0 2.8-.4 4-1',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 016.8-1.2',
    copy: 'M9 9h10v11H9zM5 15V4h10', trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13',
    snow: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5',
    tree: 'M12 3l-5 7h3l-4 6h4l-2 3h8l-2-3h4l-4-6h3zM12 19v2.5',
    flame: 'M12 3c1 3.5 5 5.5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 .3 1.5 1 2 2 2 0-3-.5-5 1-8z',
    star: 'M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z',
    monitor: 'M3.5 5h17v11h-17zM9 20h6M12 16v4', alert: 'M12 4l9 16H3zM12 10v4.5M12 17.2v.1',
    info: 'M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM12 11v5M12 8v.1', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4.5 4.5',
    dots: 'M6 12h.01M12 12h.01M18 12h.01', heart: 'M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0112 7.8 4.2 4.2 0 0119.5 10c0 5.4-7.5 10-7.5 10z',
    layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5', sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', refresh: 'M20 12a8 8 0 10-2.5 5.8M20 5v5h-5',
    user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4.5 20c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5', gauge: 'M4 16a8 8 0 1116 0M12 16l3.5-5'
  };
  function Icon(p) {
    var d = PATHS[p.name] || PATHS.star;
    return h('svg', { className: cx('wl-ico', p.small && 'wl-ico--sm', p.className), viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: d }));
  }

  /* ---------- Actions ---------- */
  function Button(p) {
    var variant = p.variant || 'primary';
    var busy = !!p.loading;
    return h('button', {
      type: p.type || 'button', className: cx('wl-btn', 'wl-btn--' + variant, p.size === 'sm' && 'wl-btn--sm', p.className),
      disabled: p.disabled, 'aria-busy': busy || undefined, 'aria-disabled': busy ? 'true' : undefined, onClick: busy ? undefined : p.onClick
    }, busy ? h('span', { className: 'wl-spin', 'aria-hidden': 'true' }) : (p.icon ? h(Icon, { name: p.icon, small: true }) : null), p.children);
  }
  function IconButton(p) {
    return h('button', {
      type: 'button', className: cx('wl-ibtn', p.variant && p.variant !== 'quiet' && 'wl-ibtn--' + p.variant, p.size === 'sm' && 'wl-ibtn--sm', p.className),
      'aria-label': p.label, title: p.label, disabled: p.disabled, 'aria-pressed': p.pressed === undefined ? undefined : p.pressed, onClick: p.onClick
    }, h(Icon, { name: p.icon, small: p.size === 'sm' }));
  }

  /* ---------- Formulaires ---------- */
  function Toggle(p) {
    var st = useControlled(p.checked, !!p.defaultChecked), on = st[0], set = st[1];
    return h('label', { className: 'wl-field', 'data-disabled': !!p.disabled },
      h('button', { type: 'button', role: 'switch', 'aria-checked': on, className: 'wl-switch', disabled: p.disabled,
        onClick: function () { set(!on); p.onChange && p.onChange(!on); } }),
      p.label ? h('span', { className: 'wl-field__text' }, p.label) : null);
  }
  function Checkbox(p) {
    var st = useControlled(p.checked, !!p.defaultChecked), on = st[0], set = st[1];
    var state = p.indeterminate ? 'mixed' : on;
    return h('label', { className: 'wl-field', 'data-disabled': !!p.disabled },
      h('button', { type: 'button', role: 'checkbox', 'aria-checked': state, className: 'wl-check', disabled: p.disabled,
        onClick: function () { set(!on); p.onChange && p.onChange(!on); } },
        state === 'mixed' ? h(Icon, { name: 'minus', small: true }) : on ? h(Icon, { name: 'check', small: true }) : null),
      p.label ? h('span', { className: 'wl-field__text' }, p.label) : null);
  }
  function Radio(p) {
    return h('label', { className: 'wl-field', 'data-disabled': !!p.disabled },
      h('button', { type: 'button', role: 'radio', 'aria-checked': !!p.checked, className: 'wl-radio', disabled: p.disabled, onClick: function () { p.onChange && p.onChange(p.value); } }),
      p.label ? h('span', { className: 'wl-field__text' }, p.label) : null);
  }
  function Select(p) {
    var st = useControlled(p.value, p.defaultValue !== undefined ? p.defaultValue : (p.options && p.options[0] && p.options[0].value)), v = st[0], set = st[1];
    return h('label', { className: 'wl-lbl' }, p.label,
      h('span', { className: 'wl-select' },
        h('select', { value: v, disabled: p.disabled, onChange: function (e) { set(e.target.value); p.onChange && p.onChange(e.target.value); } },
          (p.options || []).map(function (o) { return h('option', { key: o.value, value: o.value }, o.label); })),
        h(Icon, { name: 'down', small: true })));
  }
  function Slider(p) {
    var min = p.min !== undefined ? p.min : 0, max = p.max !== undefined ? p.max : 100;
    var st = useControlled(p.value, p.defaultValue !== undefined ? p.defaultValue : min), v = st[0], set = st[1];
    var pct = ((v - min) / (max - min)) * 100;
    return h('label', { className: 'wl-lbl wl-slider' },
      h('span', { className: 'wl-lbl__row' }, h('span', null, p.label), h('span', { className: 'wl-lbl__val' }, v + (p.unit || ''))),
      h('input', { type: 'range', min: min, max: max, step: p.step || 1, value: v, disabled: p.disabled, style: { '--p': pct + '%' },
        onChange: function (e) { var n = Number(e.target.value); set(n); p.onChange && p.onChange(n); } }));
  }
  function NumberField(p) {
    var min = p.min !== undefined ? p.min : -Infinity, max = p.max !== undefined ? p.max : Infinity, step = p.step || 1;
    var st = useControlled(p.value, p.defaultValue !== undefined ? p.defaultValue : 0), v = st[0], set = st[1];
    function put(n) { n = Math.min(max, Math.max(min, n)); set(n); p.onChange && p.onChange(n); }
    return h('div', { className: 'wl-lbl' }, p.label,
      h('div', { className: 'wl-num', 'data-disabled': !!p.disabled },
        h('button', { type: 'button', className: 'wl-num__step', 'aria-label': 'Diminuer', disabled: p.disabled || v <= min, onClick: function () { put(v - step); } }, h(Icon, { name: 'minus', small: true })),
        h('input', { type: 'text', inputMode: 'decimal', value: v, disabled: p.disabled, 'aria-label': p.label,
          onChange: function (e) { var n = parseFloat(e.target.value); if (!isNaN(n)) put(n); } }),
        p.unit ? h('span', { className: 'wl-num__unit' }, p.unit) : null,
        h('button', { type: 'button', className: 'wl-num__step', 'aria-label': 'Augmenter', disabled: p.disabled || v >= max, onClick: function () { put(v + step); } }, h(Icon, { name: 'plus', small: true }))));
  }
  var DEFAULT_SWATCHES = [
    { name: 'Blanc chaud', value: '#FFD9A0' }, { name: 'Ambre', value: '#F5A94A' }, { name: 'Or', value: '#F0C06C' }, { name: 'Blanc glacé', value: '#BFE6F2' },
    { name: 'Rubis', value: '#D9575F' }, { name: 'Émeraude', value: '#4FBF8A' }
  ];
  function ColorPicker(p) {
    var sw = p.swatches || DEFAULT_SWATCHES;
    var st = useControlled(p.value, p.defaultValue || sw[0].value), v = st[0], set = st[1];
    function put(c) { set(c); p.onChange && p.onChange(c); }
    return h('div', { className: 'wl-cp' }, h('span', { className: 'wl-lbl' }, p.label),
      h('div', { className: 'wl-cp__sw', role: 'radiogroup', 'aria-label': p.label },
        sw.map(function (s) {
          return h('button', { key: s.value, type: 'button', role: 'radio', 'aria-checked': v.toLowerCase() === s.value.toLowerCase(), 'aria-label': s.name, title: s.name,
            className: 'wl-swatch', style: { background: s.value }, disabled: p.disabled, onClick: function () { put(s.value); } });
        })),
      h('input', { className: 'wl-hex', type: 'text', value: v, 'aria-label': (p.label || 'Couleur') + ' (hexadécimal)', disabled: p.disabled, spellCheck: false,
        onChange: function (e) { put(e.target.value); } }));
  }

  /* ---------- Navigation ---------- */
  function Tabs(p) {
    var st = useControlled(p.value, p.defaultValue || (p.items[0] && p.items[0].id)), v = st[0], set = st[1];
    return h('div', { className: 'wl-tabs', role: 'tablist', 'aria-label': p.label }, p.items.map(function (t) {
      return h('button', { key: t.id, type: 'button', role: 'tab', className: 'wl-tab', 'aria-selected': v === t.id, disabled: t.disabled, tabIndex: v === t.id ? 0 : -1,
        onClick: function () { set(t.id); p.onChange && p.onChange(t.id); } }, t.label);
    }));
  }
  function MenuPanel(p) {
    return h('div', { className: cx('wl-menu', p.className), role: 'menu', style: p.style }, p.items.map(function (it, i) {
      if (it.separator) return h('div', { key: i, className: 'wl-menu__sep', role: 'separator' });
      return h('button', { key: i, type: 'button', role: 'menuitem', className: 'wl-menu__item', disabled: it.disabled, 'data-danger': !!it.danger,
        onClick: function () { it.onSelect && it.onSelect(); p.onClose && p.onClose(); } },
        it.icon ? h(Icon, { name: it.icon, small: true }) : null, h('span', null, it.label), it.shortcut ? h('span', { className: 'wl-menu__key' }, it.shortcut) : null);
    }));
  }
  function Menu(p) { return h(MenuPanel, p); }
  function ContextMenu(p) {
    var st = useState(p.defaultPoint || null), pt = st[0], set = st[1];
    return h('div', { className: 'wl-ctx', onContextMenu: function (e) {
        e.preventDefault(); var r = e.currentTarget.getBoundingClientRect(); set({ x: e.clientX - r.left, y: e.clientY - r.top }); },
      onClick: function () { if (pt) set(null); }, onKeyDown: function (e) { if (e.key === 'Escape') set(null); } },
      p.children, pt ? h(MenuPanel, { items: p.items, style: { left: pt.x, top: pt.y }, onClose: function () { set(null); } }) : null);
  }
  function ProfileSwitcher(p) {
    var st = useState(!!p.defaultOpen), open = st[0], setOpen = st[1];
    var vs = useControlled(p.value, p.defaultValue || (p.profiles[0] && p.profiles[0].id)), v = vs[0], setV = vs[1];
    var cur = p.profiles.filter(function (x) { return x.id === v; })[0] || p.profiles[0];
    return h('div', { className: 'wl-prof' },
      h('button', { type: 'button', className: 'wl-prof__btn', 'aria-haspopup': 'listbox', 'aria-expanded': open, onClick: function () { setOpen(!open); } },
        h(Icon, { name: 'user', small: true }), h('span', { className: 'wl-prof__name' }, cur.name), h(Icon, { name: 'down', small: true })),
      open ? h('div', { className: 'wl-prof__list', role: 'listbox', 'aria-label': 'Profils' }, p.profiles.map(function (x) {
        return h('button', { key: x.id, type: 'button', role: 'option', className: 'wl-prof__opt', 'aria-selected': x.id === v,
          onClick: function () { setV(x.id); setOpen(false); p.onChange && p.onChange(x.id); } },
          h('span', null, x.name), x.id === v ? h(Icon, { name: 'check', small: true }) : null);
      })) : null);
  }

  /* ---------- Superpositions ---------- */
  function Tooltip(p) {
    var st = useState(!!p.open), o = st[0], set = st[1];
    var show = p.open !== undefined ? p.open : o;
    return h('span', { className: 'wl-tip', onMouseEnter: function () { set(true); }, onMouseLeave: function () { set(false); }, onFocus: function () { set(true); }, onBlur: function () { set(false); },
      onKeyDown: function (e) { if (e.key === 'Escape') set(false); } }, p.children,
      h('span', { role: 'tooltip', className: 'wl-tip__bubble', hidden: !show }, p.content));
  }
  function Dialog(p) {
    if (p.open === false) return null;
    return h('div', { className: cx('wl-scrim', p.inline && 'wl-scrim--inline') },
      h('div', { className: 'wl-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wl-dlg-t' },
        h('h2', { className: 'wl-dialog__title', id: 'wl-dlg-t' }, p.title),
        p.description ? h('p', { className: 'wl-dialog__desc' }, p.description) : null,
        p.children ? h('div', { className: 'wl-dialog__body' }, p.children) : null,
        p.actions ? h('div', { className: 'wl-dialog__act' }, p.actions) : null));
  }
  function Sheet(p) {
    if (p.open === false) return null;
    return h('div', { className: cx('wl-scrim', 'wl-scrim--end', p.inline && 'wl-scrim--inline') },
      h('aside', { className: 'wl-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wl-sh-t' },
        h('div', { className: 'wl-sheet__head' }, h('h2', { className: 'wl-dialog__title', id: 'wl-sh-t' }, p.title),
          h(IconButton, { icon: 'x', label: 'Fermer', size: 'sm', onClick: p.onClose })),
        h('div', { className: 'wl-sheet__body' }, p.children),
        p.actions ? h('div', { className: 'wl-sheet__foot' }, p.actions) : null));
  }
  var TONE = { success: ['check', 'Réussi'], warning: ['alert', 'Attention'], danger: ['alert', 'Erreur'], info: ['info', 'Information'] };
  function Toast(p) {
    var tone = p.tone || 'info', t = TONE[tone];
    return h('div', { className: 'wl-toast', 'data-tone': tone, role: tone === 'danger' ? 'alert' : 'status' },
      h(Icon, { name: t[0], className: 'wl-toast__ico' }),
      h('div', { className: 'wl-toast__main' }, h('div', { className: 'wl-toast__title' }, p.title || t[1]), p.children ? h('div', { className: 'wl-toast__msg' }, p.children) : null),
      p.action || null, p.onClose ? h(IconButton, { icon: 'x', label: 'Fermer', size: 'sm', onClick: p.onClose }) : null);
  }

  /* ---------- États ---------- */
  function EmptyState(p) {
    return h('div', { className: 'wl-state' }, h('span', { className: 'wl-state__ico' }, h(Icon, { name: p.icon || 'snow' })),
      h('h3', { className: 'wl-state__title' }, p.title), p.description ? h('p', { className: 'wl-state__desc' }, p.description) : null, p.action || null);
  }
  function ErrorState(p) {
    return h('div', { className: 'wl-state wl-state--error', role: 'alert' }, h('span', { className: 'wl-state__ico' }, h(Icon, { name: 'alert' })),
      h('h3', { className: 'wl-state__title' }, p.title), p.description ? h('p', { className: 'wl-state__desc' }, p.description) : null,
      p.details ? h('pre', { className: 'wl-state__detail' }, p.details) : null,
      p.onRetry ? h(Button, { variant: 'secondary', icon: 'refresh', onClick: p.onRetry }, p.retryLabel || 'Réessayer') : null);
  }
  function Progress(p) {
    var ind = p.value === undefined;
    return h('div', { className: cx('wl-prog', ind && 'wl-prog--ind'), 'data-tone': p.tone },
      p.label ? h('div', { className: 'wl-prog__lbl' }, h('span', null, p.label), ind ? null : h('span', { className: 'wl-lbl__val' }, Math.round(p.value) + ' %')) : null,
      h('div', { className: 'wl-prog__track', role: 'progressbar', 'aria-label': p.label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': ind ? undefined : p.value },
        h('div', { className: 'wl-prog__bar', style: ind ? undefined : { width: Math.max(0, Math.min(100, p.value)) + '%' } })));
  }

  /* ---------- Scène ---------- */
  function SceneCard(p) {
    var Tag = p.onSelect ? 'button' : 'div';
    return h(Tag, { type: p.onSelect ? 'button' : undefined, className: cx('wl-card', p.onSelect && 'wl-card--btn'), 'aria-pressed': p.onSelect ? !!p.selected : undefined, 'data-selected': !!p.selected, onClick: p.onSelect },
      h('div', { className: 'wl-card__thumb' }, p.image ? h('img', { src: p.image, alt: '' }) : h('span', { className: 'wl-card__ph', 'aria-hidden': 'true' }, h(Icon, { name: p.icon || 'tree' })),
        h('div', { className: 'wl-card__badges' },
          h('span', null, p.active ? h('span', { className: 'wl-badge wl-badge--accent' }, h(Icon, { name: 'play', small: true }), 'Active') : null),
          p.favorite ? h('span', { className: 'wl-badge wl-badge--fav' }, h(Icon, { name: 'heart', small: true }), 'Favori') : null)),
      h('div', { className: 'wl-card__body' }, h('span', { className: 'wl-card__title' }, p.title), p.subtitle ? h('span', { className: 'wl-card__sub' }, p.subtitle) : null));
  }
  function LayerRow(p) {
    return h('div', { className: 'wl-layer', role: 'option', tabIndex: 0, 'aria-selected': !!p.selected, 'data-hidden': p.visible === false, onClick: p.onSelect,
      style: { paddingLeft: 8 + (p.depth || 0) * 16 },
      onKeyDown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.onSelect && p.onSelect(); } } },
      h('span', { className: 'wl-layer__type' }, h(Icon, { name: p.icon || 'layers', small: true })),
      h('span', { className: 'wl-layer__name' }, p.name),
      h('span', { className: 'wl-layer__act' },
        h(IconButton, { icon: p.locked ? 'lock' : 'unlock', label: p.locked ? 'Déverrouiller ' + p.name : 'Verrouiller ' + p.name, size: 'sm', pressed: !!p.locked,
          onClick: function (e) { e.stopPropagation(); p.onLockChange && p.onLockChange(!p.locked); } }),
        h(IconButton, { icon: p.visible === false ? 'eye-off' : 'eye', label: p.visible === false ? 'Afficher ' + p.name : 'Masquer ' + p.name, size: 'sm',
          onClick: function (e) { e.stopPropagation(); p.onVisibleChange && p.onVisibleChange(p.visible === false); } })));
  }
  function InspectorSection(p) {
    var st = useState(p.defaultOpen !== false), o = st[0], set = st[1];
    return h('div', { className: 'wl-insp__sec' },
      h('button', { type: 'button', className: 'wl-insp__head', 'aria-expanded': o, onClick: function () { set(!o); } }, p.title, h(Icon, { name: 'down', small: true })),
      o ? h('div', { className: 'wl-insp__body' }, p.children) : null);
  }
  function PropertyInspector(p) {
    return h('section', { className: 'wl-insp', 'aria-label': 'Propriétés' },
      h('div', { className: 'wl-insp__title' }, h('h3', null, p.title), p.subtitle ? h('p', null, p.subtitle) : null),
      (p.sections || []).map(function (s, i) { return h(InspectorSection, { key: i, title: s.title, defaultOpen: s.defaultOpen }, s.children); }));
  }
  function PerformanceMeter(p) {
    var warn = p.warnAt !== undefined ? p.warnAt : 0.7, crit = p.critAt !== undefined ? p.critAt : 0.9;
    var ratio = p.value / p.max, level = ratio >= crit ? 'crit' : ratio >= warn ? 'warn' : 'ok';
    var word = { ok: 'Normal', warn: 'Élevé', crit: 'Critique' }[level], icon = { ok: 'check', warn: 'alert', crit: 'alert' }[level];
    return h('div', { className: 'wl-meter', 'data-level': level },
      h('div', { className: 'wl-meter__row' }, h('span', { className: 'wl-meter__lbl' }, p.label), h('span', { className: 'wl-meter__val' }, p.value + ' / ' + p.max + (p.unit ? ' ' + p.unit : ''))),
      h('div', { className: 'wl-meter__track', role: 'meter', 'aria-label': p.label, 'aria-valuemin': 0, 'aria-valuemax': p.max, 'aria-valuenow': p.value, 'aria-valuetext': p.value + ' sur ' + p.max + ' ' + (p.unit || '') + ', ' + word },
        h('div', { className: 'wl-meter__bar', style: { width: Math.min(100, ratio * 100) + '%' } })),
      h('span', { className: 'wl-meter__state' }, h(Icon, { name: icon, small: true }), word));
  }
  function DisplayCard(p) {
    var on = p.enabled !== false;
    return h('div', { className: 'wl-disp', 'data-selected': !!p.selected, 'data-enabled': on },
      h('div', { className: 'wl-disp__screen' }, on ? (p.scene || 'Aucune scène') : 'Écran désactivé'),
      h('div', { className: 'wl-disp__head' }, h('span', { className: 'wl-disp__name' }, p.name), p.primary ? h('span', { className: 'wl-badge wl-badge--cool' }, 'Principal') : null),
      h('span', { className: 'wl-disp__meta' }, p.resolution),
      h(Toggle, { label: 'Afficher la scène', checked: on, onChange: p.onEnabledChange }));
  }

  window.Winterlight = {
    Button: Button, IconButton: IconButton, Toggle: Toggle, Checkbox: Checkbox, Radio: Radio, Select: Select, Slider: Slider, NumberField: NumberField,
    ColorPicker: ColorPicker, Tabs: Tabs, Tooltip: Tooltip, Menu: Menu, ContextMenu: ContextMenu, Dialog: Dialog, Sheet: Sheet, Toast: Toast,
    EmptyState: EmptyState, ErrorState: ErrorState, Progress: Progress, SceneCard: SceneCard, LayerRow: LayerRow, PropertyInspector: PropertyInspector,
    PerformanceMeter: PerformanceMeter, DisplayCard: DisplayCard, ProfileSwitcher: ProfileSwitcher
  };
})();
