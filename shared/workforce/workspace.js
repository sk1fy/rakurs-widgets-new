function mount(host, kind, title, core, initial, css) {
  const ui = host.attachShadow({ mode: 'open' });
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const style = document.createElement('style');
  style.textContent = css;
  const viewport = document.createElement('div');
  viewport.className = 'viewport';
  viewport.innerHTML =
    '<div id="root"></div><dialog id="modal"></dialog><div id="toast" role="status"></div>';
  ui.append(style, viewport);
  let counter = 0;
  const actions = new Map();
  function register(handler) {
    actions.set(++counter, handler);
    return counter;
  }
  // Only bind handlers created while building this fragment. Detached nodes can be collected.
  function fill(node, html) {
    node.innerHTML = html;
    // Keep native keyboard interaction and form serialization.
    for (const select of node.querySelectorAll('select')) {
      const box = document.createElement('span');
      box.className = 'select-box';
      select.replaceWith(box);
      box.append(select);
    }
    for (const button of node.querySelectorAll('[data-action]')) {
      const id = Number(button.dataset.action);
      const handler = actions.get(id);
      if (handler) button.addEventListener('click', handler);
      actions.delete(id);
      button.removeAttribute('data-action');
    }
  }

  const icons = {
    calendar:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8.5 15l2.5 2.5 4.5-4.5"/></svg>',
    flow: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="16" y="4.5" width="16" height="11" rx="3"/><path d="M24 16v8m-13 15V28a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v11M4 34l7 7 7-7m12 0 7 7 7-7"/></svg>',
    users:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    clock:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    check:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
    right:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    settings:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>',
    reset:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    queue:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 12h11"/><path d="M10 18h11"/><path d="M10 6h11"/><path d="M4 10h2"/><path d="M4 6h1v4"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>',
    search:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    compact:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/></svg>',
    pause:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>',
    userplus:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/></svg>',
  };
  const I = (name) => icons[name] || '';
  const $ = (id) => ui.getElementById(id),
    esc = (x) =>
      String(x)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
  function B(t, a, i = '', c = '', title = '') {
    return (
      '<button type="button" class="' +
      c +
      '" data-action="' +
      register(a) +
      '" ' +
      (title ? 'aria-label="' + esc(title) + '" title="' + esc(title) + '"' : '') +
      '>' +
      I(i) +
      t +
      '</button>'
    );
  }
  const opts = (o, v) =>
    Object.entries(o)
      .map(
        ([k, t]) =>
          '<option value="' +
          esc(k) +
          '" ' +
          (k == v ? 'selected' : '') +
          '>' +
          esc(t) +
          '</option>',
      )
      .join('');
  const field = (t, h) => '<label class="field">' + t + h + '</label>',
    inp = (n, v, type = 'text', attrs = '') =>
      '<input name="' + n + '" type="' + type + '" value="' + esc(v) + '" required ' + attrs + '>',
    sel = (n, o, v) => '<select name="' + n + '">' + opts(o, v) + '</select>',
    num = (n, v, min = 0) => inp(n, v, 'number', 'min="' + min + '" max="999"');
  const sw = (v, a, label) =>
    '<button type="button" role="switch" aria-checked="' +
    !!v +
    '" aria-label="' +
    esc(label) +
    '" class="toggle ' +
    (v ? 'on' : '') +
    '" data-action="' +
    register(a) +
    '"></button>';
  const badge = (t, c) => '<span class="badge ' + c + '"><i class="dot"></i>' + esc(t) + '</span>',
    tip = (t) => '<div class="tip">' + I('info') + t + '</div>';
  const iso = (d) => d.toISOString().slice(0, 10),
    add = (d, k) => iso(new Date(Date.parse(d) + 86400000 * k)),
    dow = (d) => (new Date(d).getUTCDay() + 6) % 7,
    week = (d) => add(d, -dow(d)),
    fmt = (d, extra = {}) =>
      new Date(d).toLocaleDateString('ru-RU', {
        timeZone: 'UTC',
        day: 'numeric',
        month: 'long',
        ...extra,
      }),
    short = (d) => fmt(d, { month: 'short' }),
    days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const colors = [
    '#daebff:#25559b',
    '#ede3ff:#6c48aa',
    '#ffead9:#ae5525',
    '#d4f4ef:#127e73',
    '#fce1ec:#a13b69',
    '#e4eafb:#455f9b',
    '#ffefbc:#95650c',
    '#dbeee2:#23764b',
    '#fbe1ff:#8454a3',
    '#ddebf4:#306080',
  ];
  function crmProfile(user, existing) {
    return {
      calendar: false,
      template: 0,
      exceptions: {},
      position: '',
      phone: '',
      fired: false,
      ...existing,
      id: user.id,
      amoUserId: user.id,
      name: user.name,
      role: user.role,
    };
  }
  function toast(t) {
    $('toast').textContent = t;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($('toast').textContent = ''), 3600);
  }
  function modal(title, body, fn, ok = 'Сохранить', extra = '') {
    let m = $('modal');
    m.className = '';
    fill(
      m,
      '<form><div class="between"><h2>' +
        title +
        '</h2>' +
        B(
          '',
          () => {
            closeModal();
          },
          'x',
          'plain',
          'Закрыть',
        ) +
        '</div>' +
        body +
        '<div class="actions">' +
        extra +
        '<span class="grow"></span>' +
        B('Отмена', () => {
          closeModal();
        }) +
        '<button class="primary">' +
        ok +
        '</button></div></form>',
    );
    m.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      let f = new FormData(e.target);
      let msg = fn(Object.fromEntries(f), f);
      if (msg === false) return;
      m.close();
      update(msg);
    };
    if (!m.open) m.showModal();
  }
  function closeModal() {
    $('modal').close();
  }
  function person(p, sub = '') {
    let [bg, c] = colors[p.id % 10].split(':');
    return (
      '<div class="person" data-staff="' +
      p.id +
      '"><span class="avatar" style="background:' +
      bg +
      ';color:' +
      c +
      '">' +
      esc(
        p.name
          .split(' ')
          .map((v) => v[0])
          .join('')
          .slice(0, 2),
      ) +
      '</span><div><b>' +
      esc(p.name) +
      '</b><small>' +
      esc(sub) +
      '</small></div></div>'
    );
  }
  const table = (head, rows, cls = '') =>
      '<div class="scroll"><table class="' +
      cls +
      '"><thead><tr>' +
      head.map((h) => '<th>' + h + '</th>').join('') +
      '</tr></thead><tbody>' +
      rows.join('') +
      '</tbody></table></div>',
    tr = (a) => '<tr>' + a.map((v) => '<td>' + v + '</td>').join('') + '</tr>';
  function prefChoice(key, label, choices) {
    return (
      '<select aria-label="' +
      label +
      '" data-change="' +
      key +
      '">' +
      opts(choices, s.preferences[key]) +
      '</select>'
    );
  }
  function times(a, b) {
    return (
      '<div class="grid">' +
      field('Начало', inp('a', a, 'time')) +
      field('Окончание', inp('b', b, 'time')) +
      '</div>'
    );
  }
  function errorMsg(t) {
    let e = $('modal').querySelector('form .error');
    if (!e) {
      e = document.createElement('p');
      e.className = 'error danger';
      $('modal').querySelector('.actions').before(e);
    }
    e.textContent = t;
    return false;
  }
  function openDesk(cls, html) {
    let m = $('modal');
    m.className = 'desk ' + cls;
    fill(m, html);
    if (!m.open) m.showModal();
  }
  function warn(msg) {
    $('deskmsg').textContent = msg;
    $('deskmsg').className = 'danger';
    return false;
  }
  function line(title, sub, control) {
    return (
      '<div class="switchline"><div><h3>' +
      title +
      '</h3><small>' +
      sub +
      '</small></div>' +
      control +
      '</div>'
    );
  }

  let userRequest;
  function cancelUsers() {
    userRequest?.abort();
    userRequest = null;
  }
  signal.addEventListener('abort', cancelUsers, { once: true });
  $('modal').addEventListener('close', () => {
    if (!$('modal').open) {
      cancelUsers();
      if ($('modal').classList.contains('amo-picker')) $('modal').replaceChildren();
    }
  });
  function showAmoUsers(container, users) {
    const byId = s.people;
    fill(
      container,
      '<label class="search">' +
        I('search') +
        '<input type="search" aria-label="Поиск в amoCRM" placeholder="Имя или ID"></label>' +
        '<div class="between pickhead"><h3>Сотрудники amoCRM</h3><small role="status"></small></div>' +
        '<div class="picks"></div>',
    );
    const input = container.querySelector('input');
    const list = container.querySelector('.picks');
    const count = container.querySelector('.pickhead small');
    function filterUsers() {
      const q = input.value.trim().toLocaleLowerCase('ru');
      const match = users.filter((u) =>
        [u.name, u.id].join(' ').toLocaleLowerCase('ru').includes(q),
      );
      count.textContent = match.length + ' из ' + users.length;
      fill(
        list,
        match
          .map((user) => {
            const existing = byId[user.id];
            const row = person(user, 'ID ' + user.id);
            const assigned = app.picker.assigned(existing);
            if (assigned || existing?.fired) {
              return (
                '<div class="pickrow already">' +
                row +
                badge(existing.fired ? 'В архиве' : app.picker.selected, 'gray') +
                '</div>'
              );
            }
            return B(
              row + I(app.picker.icon),
              () => app.picker.select(user, existing),
              '',
              'pickrow',
              'Выбрать · ' + user.name + ' · ' + user.id,
            );
          })
          .join('') ||
          '<div class="empty">' +
            (users.length ? 'Сотрудники не найдены' : 'В аккаунте нет активных сотрудников') +
            '</div>',
      );
    }
    input.addEventListener('input', filterUsers);
    filterUsers();
    input.focus({ preventScroll: true });
  }
  async function openAmoPicker() {
    cancelUsers();
    const request = new AbortController();
    userRequest = request;
    openDesk(
      'picker amo-picker',
      '<div class="deskhead"><div><h2>Добавить сотрудника</h2>' +
        '<small>' +
        app.picker.heading() +
        '</small></div>' +
        B('', closeModal, 'x', 'plain', 'Закрыть') +
        '</div><div class="deskbody" id="amoPicker">' +
        '<p class="empty" role="status">Загружаем сотрудников…</p></div>' +
        '<div class="deskfoot"><small>' +
        app.picker.hint +
        '</small>' +
        B('Отмена', closeModal) +
        '</div>',
    );
    const container = $('amoPicker');
    const current = () => request === userRequest && container.isConnected && $('modal').open;
    const timer = setTimeout(() => request.abort(), 20000);
    try {
      const users = await core.users(request.signal);
      if (current()) showAmoUsers(container, users);
    } catch (error) {
      if (!current()) return;
      const message =
        error.status === 403
          ? 'Список сотрудников доступен администратору amoCRM. Проверьте права аккаунта.'
          : error.status === 401
            ? 'Обновите страницу amoCRM и войдите в аккаунт снова.'
            : error.status === 429
              ? 'Слишком много запросов. Попробуйте через минуту.'
              : 'Не удалось загрузить сотрудников amoCRM. Проверьте подключение и повторите попытку.';
      fill(
        container,
        '<div class="notice" role="alert">' +
          message +
          '</div>' +
          B('Повторить', openAmoPicker, 'reset'),
      );
    } finally {
      clearTimeout(timer);
      if (userRequest === request) userRequest = null;
    }
  }

  // Keep the model object stable for handlers registered by the active widget.
  const s = screenState(initial);
  let snapshot = initial,
    settingsOpen = false,
    busy = false,
    needsReload = false,
    warning = '',
    toastTimer;
  const app = createWorkspace({
    s,
    ui,
    signal,
    viewport,
    core,
    colors,
    refresh,
    render,
    update,
    toast,
    fill,
    $,
    I,
    esc,
    B,
    opts,
    field,
    inp,
    sel,
    num,
    sw,
    badge,
    tip,
    iso,
    add,
    dow,
    week,
    fmt,
    short,
    days,
    crmProfile,
    person,
    modal,
    closeModal,
    openDesk,
    warn,
    errorMsg,
    times,
    line,
    table,
    tr,
    prefChoice,
    openAmoPicker,
  });

  function applySnapshot(data) {
    snapshot = data;
    Object.assign(s, screenState(data));
    app.onSnapshot(data);
  }
  async function refresh() {
    if (busy || signal.aborted) return;
    if (
      app.hasChanges?.() &&
      !window.confirm('Загрузить сохранённые данные? Несохранённые правки будут потеряны.')
    )
      return;
    busy = viewport.inert = true;
    try {
      const data = await core.bootstrap();
      if (signal.aborted) return;
      applySnapshot(data);
      warning = '';
      needsReload = false;
      render();
    } catch (error) {
      if (!signal.aborted) {
        needsReload ||= [401, 403].includes(error.status);
        warning = coreMessage(error);
        render();
      }
    } finally {
      busy = viewport.inert = false;
    }
  }

  async function update(msg, path = 'config', config = configuration(s)) {
    if (busy || signal.aborted) return;
    const blocked = path === 'config' && app.blockedMessage?.();
    if (needsReload || blocked) {
      Object.assign(s, screenState(snapshot));
      app.resetPreferences?.();
      render();
      return toast(needsReload ? 'Сначала обновите данные.' : blocked);
    }
    busy = viewport.inert = true;
    let saved = false;
    toast('Сохраняем…');
    try {
      const response = await core.save(
        path === 'reset' ? 'config' : path,
        snapshot.version,
        config,
      );
      if (signal.aborted) return;
      if (!(response?.version > snapshot.version)) throw Error('version');
      saved = true;
      const next = await core.bootstrap();
      if (signal.aborted) return;
      applySnapshot(next);
      warning = '';
      render();
      toast(msg);
    } catch (error) {
      if (signal.aborted) return;
      needsReload =
        saved || [401, 403, 409].includes(error.status) || !error.status || error.status >= 500;
      warning =
        (saved
          ? 'Изменения сохранены. '
          : needsReload
            ? 'Проверьте состояние перед повтором. '
            : 'Не сохранено. ') + coreMessage(error);
      if (path === 'config') {
        applySnapshot(snapshot);
        app.resetPreferences?.();
      }
      render();
      toast(warning);
    } finally {
      busy = viewport.inert = false;
    }
  }
  function changePage(settings) {
    settingsOpen = settings;
    render();
    viewport.scrollTop = 0;
  }
  function appTabs() {
    return (
      '<nav aria-label="Вкладки виджета" class="tabs app-tabs">' +
      [
        ['Рабочая область', app.icon],
        ['Настройки', 'settings'],
      ]
        .map(([label, icon], i) =>
          B(label, () => changePage(!!i), icon, !!i === settingsOpen ? 'selected' : ''),
        )
        .join('') +
      '</nav>'
    );
  }
  function settingsPage() {
    return (
      '<div class="inside preferences">' +
      (snapshot.is_admin ? app.preferences() : '') +
      app.connection() +
      '</div>'
    );
  }
  function render() {
    const heading =
      '<div class="row wrap"><div class="mark ' +
      kind +
      '">' +
      I(app.icon) +
      '</div><h1>' +
      title +
      '</h1>' +
      (app.badges?.(settingsOpen) || '') +
      '</div>';
    const clock = B(
      short(s.date) + ' · ' + esc(s.time) + ' · ' + esc(s.timezone),
      () => refresh(),
      'reset',
      'clock',
      'Обновить данные',
    );
    const head =
      '<header class="mast"><div class="between wrap">' +
      heading +
      clock +
      '</div><div class="between wrap tabline">' +
      appTabs() +
      '<div class="row wrap">' +
      (settingsOpen || needsReload ? '' : app.actionsBar()) +
      '</div></div></header>';
    const notice =
      (warning
        ? '<div class="notice" role="alert">' +
          esc(warning) +
          ' ' +
          B('Обновить', () => refresh(), 'reset') +
          '</div>'
        : '') + (app.notice?.() || '');
    fill(
      $('root'),
      head +
        '<main class="main">' +
        notice +
        (settingsOpen ? settingsPage() : app.workspace()) +
        '<footer class="foot">' +
        I('info') +
        '<span>Данные аккаунта хранятся в Core. Для обновления нажмите на время вверху страницы.</span></footer></main>',
    );
    for (const el of ui.querySelectorAll('nav .selected')) el.setAttribute('aria-current', 'page');
    if (needsReload) {
      ui.querySelectorAll('main > :not([role=alert])').forEach((node) => {
        node.inert = true;
      });
    }
    if (settingsOpen) return;
    app.afterRender();
    const activeTab = ui.querySelector('.subtabs .selected');
    if (activeTab)
      activeTab.parentElement.scrollLeft = Math.max(
        0,
        activeTab.offsetLeft - activeTab.parentElement.clientWidth + activeTab.clientWidth + 16,
      );
  }
  for (const type of ['keydown', 'keypress', 'keyup'])
    ui.addEventListener(type, (e) => e.stopPropagation());
  app.onSnapshot(initial);
  render();
  return function dispose() {
    lifetime.abort();
    clearTimeout(toastTimer);
    if ($('modal').open) $('modal').close();
    host.remove();
  };
}
