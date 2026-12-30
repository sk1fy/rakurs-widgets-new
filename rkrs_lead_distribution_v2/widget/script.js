function createWorkspace({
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
  add,
  dow,
  fmt,
  short,
  days,
  crmProfile,
  person,
  modal,
  closeModal,
  openDesk,
  warn,
  times,
  line,
  table,
  tr,
  prefChoice,
  openAmoPicker,
}) {
  let snapshot,
    tab = 0;

  let plan = add(s.date, 1),
    selectedFilter = 'all';
  const sections = ['Сегодня', 'Планирование', 'Очередь', 'История', 'Правило группы'];
  const periods = { day: 'День', week: 'Неделя', month: 'Месяц' };
  const groupDefaults = () => ({ enabled: true, max: 2, stage: 0, limit: 8, period: 'day' });
  let currentId = 1,
    editGroup = null,
    groupSearch = '',
    groupFilter = 'all',
    findMember = '';
  function cur() {
    return s.groups.find((o) => o.id === currentId) || s.groups[0];
  }
  function member(id) {
    return { ...s.people[id], ...cur().members[id] };
  }
  function withGroup(o, fn) {
    let last = currentId;
    currentId = o.id;
    try {
      return fn();
    } finally {
      currentId = last;
    }
  }
  let inGroup = false;
  function openGroup(id, i = 0) {
    currentId = id;
    inGroup = true;
    tab = i;
    selectedFilter = 'all';
    historyFilter = 'all';
    plan = add(s.date, 1);
    render();
    viewport.scrollTop = 0;
  }
  function homeGroups() {
    inGroup = false;
    tab = 0;
    render();
    viewport.scrollTop = 0;
  }
  function isList() {
    return !inGroup;
  }
  function groupNav() {
    return (
      '<div class="row wrap gnav">' +
      B(
        'Все группы',
        () => {
          homeGroups();
        },
        'left',
        'plain link',
      ) +
      '<span class="divider"></span><select aria-label="Группа распределения" data-change="group">' +
      opts(Object.fromEntries(s.groups.map((o) => [o.id, o.groupName])), cur().id) +
      '</select><small>' +
      esc(cur().pipeline) +
      ' → ' +
      esc(cur().stageName) +
      '</small></div>'
    );
  }
  function groupCards() {
    const query = groupSearch.trim().toLowerCase();
    const list = s.groups.filter(
      (o) =>
        (groupFilter === 'all' || o.active === (groupFilter === 'yes')) &&
        [o.groupName, o.pipeline, o.stageName, ...o.group.map((i) => s.people[i].name)]
          .join(' ')
          .toLowerCase()
          .includes(query),
    );
    if (!list.length) return '<div class="empty">Группы не найдены</div>';

    const avatar = (p) => {
      const [bg, text] = colors[p.id % colors.length].split(':');
      const initials = p.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join('');
      return `<span class="avatar" style="background:${bg};color:${text}">${esc(initials)}</span>`;
    };
    const stat = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
    return list
      .map((o) =>
        withGroup(o, () => {
          const members = group();
          const available = members.filter((p) => !reason(p)).length;
          const assigned = assignedToday(o);
          const shown = members.slice(0, 3);
          const extra = members.length - shown.length;
          const remainder = extra ? `<span class="avatar gc-overflow">+${extra}</span>` : '';
          const hours = o.hours ? `${esc(o.a)}–${esc(o.b)} ${esc(s.timezone)}` : 'Круглосуточно';
          const missing = o.linked && !s.installed;
          const shifts = missing
            ? 'Нет доступа к сменам'
            : o.linked
              ? 'По сменам'
              : 'Без учёта смен';
          const settings = B(
            '',
            () => openGroup(o.id, 4),
            'settings',
            'gc-settings',
            'Настройки группы ' + o.groupName,
          );
          const open = B(
            'Открыть',
            () => openGroup(o.id),
            'right',
            'open',
            'Открыть группу ' + o.groupName,
          );
          return `<article class="panel gcard">
            <div class="gc-heading">
              <h2>${esc(o.groupName)}</h2>
              ${badge(o.active ? 'Включено' : 'На паузе', o.active ? 'green' : 'gray')}
            </div>
            <div class="gc-route">${o.pipelineId ? '<span class="route-source">amoCRM</span>' : ''}<span>${esc(o.pipeline)}</span>${I('right')}<span>${esc(o.stageName)}</span></div>
            <dl class="gc-metrics">
              ${stat('Доступны', available + ' <span>/ ' + members.length + '</span>')}
              ${stat('Ожидают', o.waiting)}
              ${stat('Выдано сегодня', assigned)}
            </dl>
            <div class="gc-hours">
              <span>${I('clock')}${hours}</span>
              <span class="${missing ? 'danger' : ''}">${I('calendar')}${shifts}</span>
            </div>
            <div class="gc-footer">
              <div class="gc-team">
                <span class="gc-avatars" aria-hidden="true">${shown.map(avatar).join('')}${remainder}</span>
                <span>${members.length} в группе</span>
              </div>
              <div class="gc-buttons">${settings}${open}</div>
            </div>
          </article>`;
        }),
      )
      .join('');
  }
  function groupsHome() {
    let activeCount = s.groups.filter((o) => o.active).length;
    return `<section class="groupsHome"><div class="between wrap gh"><div><h2>Группы распределения · ${s.groups.length}</h2><small>Включено ${activeCount} из ${s.groups.length} · У каждой группы своя очередь, лимиты и план</small></div><div class="row wrap"><label class="search">${I('search')}<input type="search" placeholder="Группа, этап или сотрудник" value="${esc(groupSearch)}" data-input="groups"></label><select aria-label="Статус группы" data-change="groups">${opts({ all: 'Все статусы', yes: 'Включены', no: 'На паузе' }, groupFilter)}</select></div></div><div class="cards" id="cards">${groupCards()}</div></section>`;
  }
  function sameRoute(a, b) {
    return a.pipelineId === b.pipelineId && a.stageId === b.stageId;
  }
  function conflict(o) {
    return s.groups.find((x) => x.id !== o.id && o.active && x.active && sameRoute(o, x));
  }

  let groupCatalog, groupRequest;
  function clearGroupCatalog() {
    groupRequest?.abort();
    groupRequest = null;
    groupCatalog = null;
  }
  signal.addEventListener('abort', clearGroupCatalog, { once: true });
  $('modal').addEventListener('close', () => {
    if (!$('modal').open && $('modal').classList.contains('groupEditor')) {
      clearGroupCatalog();
      editGroup = null;
      $('modal').replaceChildren();
    }
  });

  function buildCatalog(routes, users) {
    const byUserId = new Map();
    for (const user of users) {
      const profile = crmProfile(user, s.people[user.id]);
      byUserId.set(user.id, { profile, groupId: user.groupId });
    }
    return { routes, byUserId };
  }
  function crmOptions(items, selected, placeholder) {
    const counts = new Map();
    for (const entry of items) counts.set(entry.name, (counts.get(entry.name) || 0) + 1);
    const option = (value, caption) =>
      '<option value="' +
      esc(value) +
      '" ' +
      (String(value) === String(selected) ? 'selected' : '') +
      '>' +
      esc(caption) +
      '</option>';
    return (
      option('', placeholder) +
      items
        .map((item) =>
          option(item.id, item.name + (counts.get(item.name) > 1 ? ' · ID ' + item.id : '')),
        )
        .join('')
    );
  }
  function groupField(name) {
    return $('modal').querySelector('[name="' + name + '"]');
  }
  function readRoute() {
    const routeId = groupField('pipeline').value;
    const statusId = groupField('stageName').value;
    const route = groupCatalog?.routes.find((p) => p.id === Number(routeId));
    const stage = route?.stages.find((t) => t.id === Number(statusId));
    return stage
      ? { pipelineId: route.id, stageId: stage.id, pipeline: route.name, stageName: stage.name }
      : null;
  }
  function refreshStages(initial = false) {
    const pipeline = groupField('pipeline').value;
    const field = groupField('stageName');
    const route = groupCatalog.routes.find((p) => p.id === Number(pipeline));
    const stages = route?.stages || [];
    const existing = initial && stages.some((row) => row.id === editGroup.stageId);
    const selected = existing ? editGroup.stageId : '';
    const prompt = !pipeline
      ? 'Сначала выберите воронку'
      : route && !stages.length
        ? 'Нет доступных этапов'
        : 'Выберите этап';
    field.innerHTML = crmOptions(stages, selected, prompt);
    field.disabled = !stages.length;
    routeFeedback(initial);
  }
  function routeFeedback(initial = false) {
    const route = readRoute();
    const target = $('routeNote');
    const used =
      route && conflict({ ...route, id: editGroup.id, active: groupField('active').checked });
    target.classList.toggle('warn', !!used);
    target.textContent = used
      ? 'Этап уже использует группа «' +
        used.groupName +
        '». Выберите другой этап или сохраните группу на паузе.'
      : initial && editGroup.pipelineId && !route
        ? 'Сохранённая воронка или этап больше недоступны. Выберите новый этап.'
        : '';
    $('deskmsg').textContent = '';
  }
  function showGroupCatalog() {
    const { routes } = groupCatalog;
    const pipeline = groupField('pipeline');
    const selected = routes.some((row) => row.id === editGroup.pipelineId)
      ? editGroup.pipelineId
      : '';
    pipeline.innerHTML = crmOptions(routes, selected, 'Выберите воронку');
    pipeline.disabled = false;
    refreshStages(true);
    $('modal').querySelector('[data-input="member"]').disabled = false;
    $('modal').querySelector('.deskfoot .primary').disabled = false;
    $('catalogStatus').hidden = true;
    fillManagers();
    fillMembers();
  }

  async function fetchGroupCatalog() {
    clearGroupCatalog();
    const request = new AbortController();
    groupRequest = request;
    const note = $('catalogStatus');
    const current = () => groupRequest === request && note.isConnected && $('modal').open;
    note.hidden = false;
    note.textContent = 'Загружаем сотрудников, воронки и этапы amoCRM…';
    const timer = setTimeout(() => request.abort(), 20000);
    let routes, users;
    try {
      ({ pipelines: routes = [], users = [] } = await core.references(request.signal));
      if (!current()) return;
      if (!routes.length) throw Error('empty-routes');
      if (!users.length) throw Error('empty-users');
    } catch (error) {
      if (!current()) return;
      request.abort();
      const message =
        error.status === 403
          ? 'Недостаточно прав. Для загрузки сотрудников откройте виджет под администратором amoCRM.'
          : error.status === 401
            ? 'Обновите страницу и войдите в amoCRM снова.'
            : error.status === 429
              ? 'Лимит запросов amoCRM исчерпан. Попробуйте через минуту.'
              : error.message === 'empty-routes'
                ? 'В аккаунте нет доступных воронок. Проверьте настройки amoCRM.'
                : error.message === 'empty-users'
                  ? 'В аккаунте нет активных сотрудников.'
                  : 'Не удалось загрузить данные amoCRM. Проверьте подключение и повторите попытку.';
      fill(
        note,
        '<span role="alert">' +
          message +
          '</span>' +
          B('Повторить', fetchGroupCatalog, 'reset', 'mini'),
      );
      return;
    } finally {
      clearTimeout(timer);
      if (groupRequest === request) groupRequest = null;
    }
    groupCatalog = buildCatalog(routes, users);
    showGroupCatalog();
  }
  function unavailableMember(id) {
    return s.people[id]?.amoUserId && groupCatalog && !groupCatalog.byUserId.has(id);
  }
  function memberCaption(id, profile) {
    if (unavailableMember(id)) return 'Недоступен в amoCRM · отключите или уберите из группы';
    const source = 'ID ' + profile.amoUserId;
    return source + (editGroup.linked && s.installed ? ' · ' + status(profile) : '');
  }
  function commitGroupPeople(o) {
    for (const id of o.group) {
      const profile = groupCatalog.byUserId.get(id)?.profile;
      if (profile) s.people[id] = profile;
    }
  }
  function toggleGroup() {
    let o = cur(),
      x = conflict({ ...o, active: !o.active });
    if (x)
      return toast(
        'Этот этап уже использует группа «' +
          x.groupName +
          '». Выберите другой этап или приостановите ту группу.',
      );
    if (!o.active && !confirmActivation()) return;
    o.active = !o.active;
    update(o.active ? 'Распределение включено' : 'Группа на паузе');
  }
  function groupLink(id) {
    let o = s.groups.find((x) => x.id === id);
    if (!o.linked && !s.installed)
      return toast('Откройте «График работы» и разрешите доступ к сменам в настройках');
    o.linked = !o.linked;
    update('Учёт смен изменён · ' + o.groupName);
  }
  function confirmActivation() {
    return (
      snapshot.mode !== 'active' ||
      window.confirm(
        'Настройки аккаунта разрешают реальные назначения. Включить обработку сделок для этой группы?',
      )
    );
  }
  function startGroup(create = false) {
    if (!snapshot.is_admin) return;
    findMember = '';
    editGroup = create
      ? {
          group: [],
          managerIds: [],
          groupName: '',
          active: false,
          keepCurrent: false,
          linked: s.installed && s.preferences.linked,
          hours: false,
          a: '09:00',
          b: '18:00',
          days: [0, 1, 2, 3, 4],
          order: s.preferences.order,
          pipeline: '',
          stageName: '',
          members: {},
          plans: {},
          history: [],
          queue: [],
          cursor: 0,
          stats: {},
          waiting: 0,
        }
      : structuredClone(cur());
    let o = editGroup;
    let checkbox = (k, t, d) =>
      '<label class="growcheck"><input type="checkbox" name="' +
      k +
      '" ' +
      (o[k] ? 'checked' : '') +
      (k === 'linked' && !s.installed && !o.linked ? ' disabled' : '') +
      (k === 'active' ? ' data-change="groupActive"' : '') +
      (k === 'hours' ? ' data-change="hours"' : k === 'linked' ? ' data-change="shifts"' : '') +
      '><span><b>' +
      t +
      '</b><small>' +
      d +
      '</small></span></label>';
    openDesk(
      'groupEditor',
      `<div class="deskhead"><div><h2>${create ? 'Новая группа распределения' : 'Настройки группы'}</h2><small>Новые группы по умолчанию на паузе</small></div>${B(
        '',
        () => {
          closeModal();
        },
        'x',
        'plain',
        'Закрыть',
      )}</div>
<div class="deskbody"><section>${field('Название группы', inp('groupName', o.groupName, 'text', 'maxlength="50" placeholder="Например, Первичные продажи"'))}
<div id="catalogStatus" class="catalog-status" role="status"></div>
<div class="grid route-grid"><label class="field">Воронка<select name="pipeline" data-change="pipeline" disabled><option value="">Выберите воронку</option></select></label>
<label class="field">Этап<select name="stageName" data-change="stageName" disabled><option value="">Сначала выберите воронку</option></select></label></div>
<small id="routeNote" aria-live="polite"></small>
${field('Выдача сделок из очереди', sel('order', { old: 'Сначала старые', new: 'Сначала новые' }, o.order))}
${checkbox('active', 'Распределение включено', 'Включите, когда правило готово к обработке сделок.') + checkbox('keepCurrent', 'Сохранять текущего ответственного', 'Если сотрудник доступен, сделка останется у него и не займёт лимит выдачи.')}</section>
<section><div class="between"><h3>Сотрудники и порядок очереди</h3><small id="mcount"></small></div><small>Выберите активных пользователей amoCRM. Лимиты действуют внутри этой группы.</small>
<div id="editMembers"></div><label class="search">${I('search')}<input type="search" placeholder="Поиск в amoCRM по имени или ID" data-input="member" disabled></label><div id="choices"></div></section>
<section><h3>Кураторы группы</h3><small>Куратор может управлять очередью, составом и лимитами, если все участники из его отдела.</small><div id="managers"></div></section>
<section><h3>Расписание</h3>${checkbox('linked', 'Учитывать график сотрудников', s.installed ? 'Пропускать сотрудников вне смены и без графика.' : 'Откройте «График работы» и разрешите доступ к сменам.') + checkbox('hours', 'Ограничить часы выдачи', 'Часовой пояс ' + esc(s.timezone) + '. При включённом графике действуют оба условия.')}<div id="ghours" ${o.hours ? '' : 'hidden'}>${dayPicker(o) + times(o.a, o.b)}</div></section></div>
<div class="deskfoot"><small role="alert" id="deskmsg"></small><div class="row">${
        B('Отмена', () => {
          closeModal();
        }) +
        B(
          create ? 'Создать группу' : 'Сохранить',
          () => {
            storeGroup();
          },
          'check',
          'primary',
        )
      }</div></div>`,
    );
    $('modal').querySelector('.deskfoot .primary').disabled = true;
    fetchGroupCatalog();
    if (create) $('modal').querySelector('[name=groupName]').focus();
  }
  function availability(p) {
    return cur().linked && s.installed ? status(p) : 'Без учёта смен';
  }
  function fillChoices() {
    if (!groupCatalog) return;
    const q = findMember.toLocaleLowerCase('ru').trim();
    const picked = new Set(editGroup.group);
    const available = Array.from(groupCatalog.byUserId.values()).filter(
      ({ profile: p }) =>
        !p.fired &&
        !picked.has(p.id) &&
        [p.name, p.amoUserId].join(' ').toLocaleLowerCase('ru').includes(q),
    );
    const rows = available.map(({ profile: p }) => {
      const hint = 'ID ' + p.amoUserId;
      const tag =
        editGroup.linked && s.installed ? badge(status(p), active(p) ? 'green' : 'gray') : '';
      return B(
        person(p, hint) + tag + I('plus'),
        () => pickMember(p.id),
        '',
        'pickrow',
        'Добавить · ' + p.name + ' · ' + p.amoUserId,
      );
    });
    fill(
      $('choices'),
      rows.join('') ||
        '<small>' +
          (q ? 'Сотрудники не найдены' : 'Все доступные сотрудники добавлены') +
          '</small>',
    );
    $('choices').scrollTop = 0;
  }
  function pickMember(id) {
    let o = editGroup;
    if (!groupCatalog?.byUserId.has(id) || o.group.includes(id)) return;
    o.members[id] ??= groupDefaults();
    o.members[id].enabled = true;
    o.group.push(id);
    findMember = '';
    $('modal').querySelector('input[type=search]').value = '';
    fillMembers();
  }
  function shiftRow(i, d) {
    let a = editGroup.group;
    if (!d) a.splice(i, 1);
    else [a[i], a[i + d]] = [a[i + d], a[i]];
    fillMembers();
  }
  function fillManagers() {
    const ids = (editGroup.managerIds ||= []);
    const users = groupCatalog.byUserId;
    const choices = Array.from(users.values())
      .filter(({ profile, groupId }) => groupId && !ids.includes(profile.id))
      .map(({ profile }) => profile);
    const rows = ids
      .map((id) =>
        line(
          esc(users.get(id)?.profile.name || 'Недоступен'),
          'ID ' + id,
          B(
            'Убрать',
            () => {
              editGroup.managerIds = ids.filter((x) => x !== id);
              fillManagers();
            },
            'x',
            'mini',
          ),
        ),
      )
      .join('');
    fill(
      $('managers'),
      rows +
        field(
          'Добавить куратора',
          '<select data-change="manager">' +
            crmOptions(choices, '', 'Выберите сотрудника') +
            '</select>',
        ),
    );
  }
  function fillMembers() {
    if (!groupCatalog) return;
    let o = editGroup;
    $('mcount').textContent = o.group.length + ' в группе';
    fill(
      $('editMembers'),
      o.group
        .map((id, i) => {
          let m = o.members[id],
            p = groupCatalog.byUserId.get(id)?.profile || s.people[id];
          let limit = (k, name) =>
            field(
              name,
              inp(
                k,
                m[k],
                'number',
                'min="1" max="999" data-input="limit" data-member="' + id + '"',
              ),
            );
          return `<div class="mem"><div class="between wrap"><div class="row"><small>${i + 1}</small>${person(p, memberCaption(id, p))}</div><div class="row tight">${
            sw(
              m.enabled,
              () => {
                editGroup.members[id].enabled = !editGroup.members[id].enabled;
                fillMembers();
              },
              p.name,
            ) +
            (i
              ? B(
                  '',
                  () => {
                    shiftRow(i, -1);
                  },
                  'up',
                  'plain',
                  'Поднять ' + p.name,
                )
              : '') +
            (i < o.group.length - 1
              ? B(
                  '',
                  () => {
                    shiftRow(i, 1);
                  },
                  'down',
                  'plain',
                  'Опустить ' + p.name,
                )
              : '') +
            B(
              '',
              () => {
                shiftRow(i, 0);
              },
              'x',
              'plain',
              'Убрать ' + p.name,
            )
          }</div></div><div class="mlimits">${limit('max', 'Макс. на этапе') + limit('limit', 'Макс. за период') + field('Период', '<select data-change="period" data-member="' + id + '">' + opts(periods, m.period) + '</select>')}</div></div>`;
        })
        .join(''),
    );
    fillChoices();
  }
  function storeGroup() {
    let o = editGroup,
      el = (k) => $('modal').querySelector('[name="' + k + '"]');
    if (!groupCatalog) return;
    for (let k of ['groupName', 'order', 'a', 'b']) o[k] = el(k).value.trim();
    for (let k of ['active', 'linked', 'hours', 'keepCurrent']) o[k] = el(k).checked;
    o.days = Array.from($('ghours').querySelectorAll('input:checked'), (e) => +e.value);
    if (!o.groupName) return warn('Укажите название группы');
    if (
      s.groups.some((x) => x.id !== o.id && x.groupName.toLowerCase() === o.groupName.toLowerCase())
    )
      return warn('Это название уже занято');
    const route = readRoute();
    if (!route) return warn('Выберите воронку и её этап');
    if (!o.group.length) return warn('Добавьте хотя бы одного сотрудника');
    for (const id of o.managerIds) {
      const dept = groupCatalog.byUserId.get(id)?.groupId;
      if (!dept || !o.group.every((uid) => groupCatalog.byUserId.get(uid)?.groupId === dept))
        return warn('Куратор и участники должны быть из одного отдела amoCRM.');
    }
    if (o.group.some((id) => unavailableMember(id) && o.members[id].enabled))
      return warn('Отключите или уберите сотрудников, недоступных в amoCRM');
    if (
      o.group.some((id) =>
        [o.members[id].max, o.members[id].limit].some(
          (n) => !Number.isInteger(n) || n < 1 || n > 999,
        ),
      )
    )
      return warn('Лимиты должны быть целыми от 1 до 999');
    if (o.hours && (!o.days.length || !o.a || !o.b || o.a >= o.b))
      return warn('Выберите дни и часы в пределах суток');
    let c = conflict({ id: o.id, active: o.active, ...route });
    if (c)
      return warn(
        'Этап занят группой «' + c.groupName + '». Измените этап или создайте правило на паузе.',
      );
    const create = !o.id;
    const prev = create ? null : cur();
    const changedRoute = prev && !sameRoute(prev, route);
    if (o.active && (!prev?.active || changedRoute) && !confirmActivation()) return;
    if (changedRoute && prev.waiting) return warn('Сначала разберите очередь прежнего этапа.');
    if (changedRoute) for (const m of Object.values(o.members)) m.stage = 0;
    Object.assign(o, route);
    commitGroupPeople(o);
    if (create) {
      o.id = s.nextGroup++;
      s.groups.push(o);
    } else {
      o.cursor = prev.cursor % o.group.length;
      s.groups[s.groups.indexOf(prev)] = o;
    }
    clearGroupCatalog();
    closeModal();
    editGroup = null;
    if (create) {
      groupSearch = '';
      groupFilter = 'all';
      openGroup(o.id);
    }
    update(create ? 'Группа создана' : 'Настройки группы сохранены');
  }
  function distSettings() {
    let o = cur();
    return (
      '<div class="panel config pad"><div class="between wrap"><h2>Правило · ' +
      esc(o.groupName) +
      '</h2>' +
      (snapshot.is_admin
        ? B(
            'Изменить настройки',
            () => {
              startGroup();
            },
            'edit',
            'primary',
          )
        : '') +
      '</div>' +
      line(
        'Правило',
        esc(o.pipeline) + ' → ' + esc(o.stageName),
        badge(o.active ? 'Включено' : 'На паузе', o.active ? 'green' : 'gray'),
      ) +
      line(
        'Состав и лимиты',
        o.group.length + ' в группе · лимиты на этапе и за период',
        B(
          'Участники',
          () => {
            go(0);
          },
          'users',
        ),
      ) +
      line(
        'Порядок выдачи',
        'По кругу · ' + (o.order === 'old' ? 'сначала старые' : 'сначала новые'),
        '',
      ) +
      line(
        'Расписание',
        o.hours
          ? o.days.map((i) => days[i]).join(', ') +
              ' · ' +
              esc(o.a) +
              '–' +
              esc(o.b) +
              ' ' +
              esc(s.timezone)
          : 'Круглосуточно',
        '',
      ) +
      line(
        'Учитывать график сотрудников',
        !s.installed
          ? o.linked
            ? 'Нет доступа к сменам. Выдача приостановлена.'
            : 'Для подключения откройте настройки «Графика работы».'
          : o.linked
            ? 'Выдача только во время смены'
            : 'Индивидуальные смены не учитываются',
        sw(
          o.linked,
          () => {
            groupLink(o.id);
          },
          'Учитывать график работы',
        ),
      ) +
      '</div>' +
      tip(
        'История, очередь, планы и лимиты относятся только к этой группе. При смене этапа текущая загрузка на нём обнулится.',
      )
    );
  }
  function dayPicker(t) {
    return (
      '<div class="days">' +
      days
        .map(
          (v, i) =>
            '<label><input type="checkbox" name="days" value="' +
            i +
            '" ' +
            (t.days.includes(i) ? 'checked' : '') +
            '>' +
            v +
            '</label>',
        )
        .join('') +
      '</div>'
    );
  }

  function modeName() {
    return (
      { active: 'Реальные назначения', shadow: 'Проверка без записи в CRM' }[snapshot.mode] ||
      'Обработка отключена'
    );
  }

  function onSnapshot(data) {
    snapshot = data;
    if (!s.groups.some((g) => g.id === currentId)) {
      currentId = s.groups[0]?.id;
      inGroup = false;
      tab = 0;
    }
    if (plan < s.date) plan = s.date;
  }
  const active = (p) => s.availability[p.id] === true;
  function status(p) {
    if (!s.installed) return 'Нет подключения';
    if (!Object.hasOwn(s.availability, p.id)) return 'Нет данных о смене';
    return active(p) ? 'На смене' : 'Вне смены или без графика';
  }
  const group = () => cur().group.map(member),
    count = (p, period = 'day') => cur().stats[p.id]?.[period] || 0;
  function assignedToday(o) {
    return Object.values(o.stats).reduce((n, m) => n + m.day, 0);
  }
  function cap(p) {
    return cur().plans[s.date]?.[p.id] ?? (p.period === 'day' ? p.limit : null);
  }
  function reason(p, simulate = false) {
    if (p.fired) return 'Уволен';
    if (!simulate && !cur().active) return 'Пауза';
    if (!p.enabled) return 'Отключён';
    if (cur().hours && (!cur().days.includes(dow(s.date)) || s.time < cur().a || s.time >= cur().b))
      return 'Вне графика отдела';
    if (cur().linked && !s.installed) return 'Нет подключения';
    if (cur().linked && !active(p)) return status(p);
    if (p.stage >= p.max) return 'Лимит этапа';
    if (cap(p) != null && count(p) >= cap(p)) return 'Лимит дня';
    if (p.period !== 'day' && count(p, p.period) >= p.limit) return 'Лимит периода';
    return '';
  }
  function next() {
    for (let k = 0; k < cur().group.length; k++) {
      let i = (cur().cursor + k) % cur().group.length;
      if (!reason(group()[i])) return i;
    }
    return -1;
  }
  function go(i) {
    openGroup(currentId, i);
  }

  function actionsBar() {
    if (isList() && !snapshot.is_admin) return '';
    if (isList())
      return B('Создать группу', () => startGroup(true), 'plus', 'primary create-action');
    return (
      B(cur().active ? 'Пауза' : 'Запустить', toggleGroup, cur().active ? 'pause' : 'play') +
      B('Симуляция', leadsDialog, 'eye', 'primary')
    );
  }
  function workspace() {
    if (isList()) return '<div class="inside">' + groupsHome() + '</div>';
    const navigation = sections
      .map((t, i) => B(t, () => go(i), '', tab === i ? 'selected' : ''))
      .join('');
    const page = [today, planning, queue, historyPage, distSettings][tab];
    return (
      groupNav() +
      '<nav aria-label="Разделы" class="subtabs">' +
      navigation +
      '</nav><div class="inside">' +
      page() +
      '</div>'
    );
  }
  function preferences() {
    return (
      '<section class="panel pad"><h2>Новые группы</h2>' +
      line(
        'Порядок выдачи',
        'Существующие группы сохранят свои правила.',
        prefChoice('order', 'Порядок выдачи', { old: 'Сначала старые', new: 'Сначала новые' }),
      ) +
      (s.installed
        ? line(
            'Учитывать смены по умолчанию',
            'Для каждой новой группы выбор можно изменить.',
            sw(
              s.preferences.linked,
              () => {
                s.preferences.linked = !s.preferences.linked;
                update('Правило для новых групп сохранено');
              },
              'Учитывать смены по умолчанию',
            ),
          )
        : '') +
      '</section>'
    );
  }
  function connection() {
    const count = s.groups.filter((g) => g.linked).length;
    let rows = '';
    if (!s.installed)
      rows += tip(
        'Для учёта смен разрешите доступ в настройках «Графика работы». Без подключения доступны независимые группы.',
      );
    if (s.installed || count) {
      rows +=
        '<div class="rel-head"><h3>Учитывать смены в группах</h3><small>Подключено ' +
        count +
        ' из ' +
        s.groups.length +
        '</small></div>';
      rows += s.groups
        .map((g) =>
          line(
            esc(g.groupName),
            esc(g.pipeline) +
              ' → ' +
              esc(g.stageName) +
              (g.linked && !s.installed ? ' · выдача остановлена' : ''),
            !s.installed && !g.linked
              ? badge('Без смен', 'gray')
              : sw(g.linked, () => groupLink(g.id), 'Учитывать смены · ' + g.groupName),
          ),
        )
        .join('');
      rows += tip(
        'При включённом графике сделки получают только сотрудники на смене. Участие, часы выдачи и лимиты действуют в любом режиме.',
      );
    }
    return (
      '<section class="panel pad"><h2>Связь с виджетом «График работы»</h2>' + rows + '</section>'
    );
  }
  function badges(settingsOpen) {
    const mode = badge(modeName(), snapshot.mode === 'active' ? 'green' : 'gray');
    if (settingsOpen || isList()) return mode;
    return mode + badge(cur().active ? 'Включено' : 'На паузе', cur().active ? 'green' : 'amber');
  }

  function selectAmoUser(user, existing) {
    if (existing?.fired) return;
    const p = crmProfile(user, existing);
    const o = cur();
    if (o.group.includes(p.id)) return;
    s.people[p.id] = p;
    o.members[p.id] ??= groupDefaults();
    o.members[p.id].enabled = true;
    o.group.push(p.id);
    closeModal();
    update(p.name + ' добавлен в группу');
  }
  function today() {
    let ps = group(),
      idx = next(),
      eligible = ps.filter((p) => !reason(p)).length;
    let rows = ps.map((p, i) => {
      let r = reason(p),
        limit = cap(p),
        n = count(p),
        v = p.period === 'day' ? n : count(p, p.period),
        total = p.period === 'day' ? limit : p.limit;
      return tr([
        '<div class="drag">' +
          (i + 1) +
          '<div style="display:grid">' +
          (i
            ? B(
                '',
                () => {
                  reorder(i, -1);
                },
                'up',
                'plain',
                'Поднять ' + p.name,
              )
            : '') +
          (i < ps.length - 1
            ? B(
                '',
                () => {
                  reorder(i, 1);
                },
                'down',
                'plain',
                'Опустить ' + p.name,
              )
            : '') +
          '</div></div>',
        B(
          person(
            p,
            i === idx ? 'Следующий в очереди' : cur().linked ? status(p) : 'Без учёта смен',
          ),
          () => {
            limits(p.id);
          },
          '',
          'name plain',
        ),
        '<div class="row tight"><span><b>' + p.stage + '</b> / ' + p.max + '</span>' + '</div>',
        '<b>' +
          v +
          ' / ' +
          total +
          '</b> <small>' +
          periods[p.period].toLowerCase() +
          '</small><div class="meter"><i style="width:' +
          Math.min(100, (100 * v) / (total || 1)) +
          '%;background:' +
          (v >= total ? '#f59e0b' : '#3d9e97') +
          '"></i></div>',
        n + (cur().plans[s.date]?.[p.id] != null ? ' <small>/ ' + limit + ' по плану</small>' : ''),
        badge(r || 'Доступен', !r ? 'green' : r.startsWith('Лимит') ? 'amber' : 'gray'),
        sw(
          p.enabled,
          () => {
            toggleMember(p.id);
          },
          p.name,
        ),
        B(
          '',
          () => {
            limits(p.id);
          },
          'edit',
          'plain',
          'Лимиты · ' + p.name,
        ),
      ]);
    });
    let kpi = (label, value, hint) =>
      '<div class="panel kpi"><small>' +
      label +
      '</small><b>' +
      value +
      '</b><small>' +
      hint +
      '</small></div>';
    let sect = (name, body) => '<div class="panel pad"><h3>' + name + '</h3>' + body + '</div>';
    let def = (n, t) => '<div class="def"><span>' + n + '</span><strong>' + t + '</strong></div>';
    let overview = sect(
      'Правило группы',
      def('Воронка', esc(cur().pipeline) + ' → ' + esc(cur().stageName)) +
        def('Запуск', 'Вход сделки на этап') +
        def(
          'Порядок',
          'По кругу · ' + (cur().order === 'old' ? 'сначала старые' : 'сначала новые'),
        ) +
        def(
          'Рабочие часы',
          cur().hours
            ? esc(cur().a) + '–' + esc(cur().b) + ' ' + esc(s.timezone)
            : 'Без ограничений',
        ) +
        def('Сохранить ответственного', cur().keepCurrent ? 'Да' : 'Нет') +
        def(
          'Участники',
          ps.length + ' в группе · участвуют ' + ps.filter((p) => p.enabled).length,
        ) +
        B(
          'Изменить правило',
          () => {
            go(4);
          },
          'settings',
          'link plain',
        ),
    );
    let avail = sect(
      'Доступность по графику',
      ps
        .map(
          (p) =>
            '<div class="between item">' +
            person(p, cur().linked ? status(p) : 'Без учёта смен') +
            badge(reason(p) || 'Доступен', reason(p) ? 'gray' : 'green') +
            '</div>',
        )
        .join(''),
    );
    return (
      '<div class="between wrap grouphead"><div class="row wrap"><h2>' +
      esc(cur().groupName) +
      '</h2>' +
      '</div><div class="seg">' +
      B(
        'Участники',
        () => {
          selectedFilter = 'all';
          render();
        },
        '',
        selectedFilter === 'all' ? 'chosen' : '',
      ) +
      B(
        'Обзор группы',
        () => {
          selectedFilter = 'summary';
          render();
        },
        '',
        selectedFilter === 'summary' ? 'chosen' : '',
      ) +
      '</div></div><div class="summary">' +
      kpi('Ожидают', cur().waiting, 'в очереди сейчас') +
      kpi('Распределены сегодня', assignedToday(cur()), 'подтверждённые назначения') +
      kpi(
        'Доступны сейчас',
        eligible + ' из ' + ps.length,
        cur().linked ? 'с учётом смен и лимитов' : 'без учёта смен',
      ) +
      kpi(
        'Сделок на этапе',
        ps.reduce((n, p) => n + p.stage, 0),
        cur().stageAsOf
          ? 'На ' + esc(new Date(cur().stageAsOf).toLocaleString('ru-RU', { timeZone: s.timezone }))
          : 'Снимок ещё не получен',
      ) +
      '</div>' +
      (selectedFilter === 'summary'
        ? '<div class="overview">' + overview + avail + '</div>'
        : '<div class="panel roster"><div class="tools"><div><h2>Участники распределения</h2><small>' +
          esc(cur().pipeline) +
          ' → ' +
          esc(cur().stageName) +
          '</small></div><div class="row wrap">' +
          B(
            cur().linked ? 'По графику' : 'Без графика',
            () => {
              go(4);
            },
            'calendar',
            'plain link',
          ) +
          B(
            'Добавить сотрудника',
            () => {
              openAmoPicker();
            },
            'userplus',
          ) +
          '</div></div>' +
          table(
            ['№', 'Сотрудник', 'На этапе', 'Лимит за период', 'Сегодня', 'Статус', 'Участие', ''],
            rows,
          ) +
          '</div>' +
          tip('Загрузка на этапе поступает из Core. Карандаш открывает настройки лимитов.'))
    );
  }

  function toggleMember(id) {
    let p = s.people[id];
    if (p.fired) return toast('Сотрудник уволен');
    let record = cur().members[id];
    record.enabled = !record.enabled;
    update(p.name + (record.enabled ? ' участвует' : ' отключён'));
  }
  function reorder(i, k) {
    let j = i + k;
    [cur().group[i], cur().group[j]] = [cur().group[j], cur().group[i]];
    update('Порядок изменён');
  }
  function limits(id) {
    let p = member(id);
    modal(
      'Лимиты сотрудника',
      person(p, availability(p)) +
        '<div class="grid">' +
        field('Максимум на этапе', num('max', p.max, 1)) +
        field('Лимит за период', num('limit', p.limit, 1)) +
        field('Период', sel('period', periods, p.period)) +
        '</div>' +
        tip(
          'Лимит этапа и лимит периода действуют одновременно. План на дату заменяет обычный дневной лимит.',
        ),
      (v) => {
        Object.assign(cur().members[id], {
          max: +v.max,
          limit: +v.limit,
          period: v.period,
        });
        return 'Лимиты обновлены';
      },
      'Сохранить',
      cur().group.length > 1
        ? B(
            'Убрать из группы',
            () => {
              removeMember(id);
            },
            '',
            'plain danger',
          )
        : '',
    );
  }
  function removeMember(id) {
    modal(
      'Убрать из распределения?',
      person(s.people[id]) + tip('График и история сотрудника сохранятся.'),
      () => {
        cur().group = cur().group.filter((i) => i !== id);
        cur().cursor %= cur().group.length;
        return 'Сотрудник убран';
      },
      'Убрать',
    );
  }
  function leadsDialog() {
    const o = cur();
    modal(
      'Симуляция распределения',
      field('Количество сделок', inp('qty', 5, 'number', 'min="1" max="100"')) +
        tip(
          'Прогноз для включённой группы и новых сделок без ответственного. Расчёт использует последний снимок данных и игнорирует паузу. Очередь, история и CRM останутся без изменений.',
        ) +
        (o.stageAsOf
          ? ''
          : '<p class="notice">Снимок этапа ещё не получен. Нагрузка на этапе принята за ноль.</p>') +
        '<div id="result" role="status"></div>',
      (v) => {
        const hits = {};
        let index = o.cursor;
        const rows = [];
        const people = group();
        for (let i = 0; i < +v.qty; i++) {
          let assigned = false;
          for (let step = 0; step < people.length; step++) {
            const p = people[index % people.length];
            index = (index + 1) % people.length;
            const n = hits[p.id] || 0;
            if (
              reason(p, true) ||
              p.stage + n >= p.max ||
              (cap(p) != null && count(p) + n >= cap(p)) ||
              (p.period !== 'day' && count(p, p.period) + n >= p.limit)
            )
              continue;
            hits[p.id] = n + 1;
            rows.push(tr([i + 1, esc(p.name)]));
            assigned = true;
            break;
          }
          if (!assigned) break;
        }
        fill(
          $('result'),
          '<p>Без получателя · ' +
            (+v.qty - rows.length) +
            '</p>' +
            table(['№', 'Получатель'], rows),
        );
        return false;
      },
      'Рассчитать',
    );
  }

  function queue() {
    const items = cur().queue;
    return (
      '<div class="panel"><div class="tools"><h2>Ожидают назначения · ' +
      cur().waiting +
      '</h2>' +
      B('Обновить очередь', refresh, 'reset') +
      '</div>' +
      (items.length
        ? table(
            ['Сделка', 'Поступила', 'Этап', 'Статус'],
            items.map((q) =>
              tr([
                '№' + esc(q.lead),
                short(q.date) + ' · ' + esc(q.time),
                esc(cur().stageName),
                badge(q.kind === 'confirming' ? 'Проверка назначения' : 'Ожидает', 'amber'),
              ]),
            ),
          )
        : '<div class="empty">Очередь пуста</div>') +
      '</div>' +
      tip(
        'Показано до 200 сделок. Порядок выдачи — ' +
          (cur().order === 'new' ? 'сначала новые.' : 'сначала старые.'),
      )
    );
  }

  let historyFilter = 'all';
  function historyPage() {
    const list = cur().history.filter((q) => historyFilter === 'all' || q.id == historyFilter);
    const labels = {
      assigned: 'Назначена',
      observed_target: 'Ответственный подтверждён без ответа на запись',
      kept: 'Ответственный сохранён',
      conflict: 'Конфликт',
      left: 'Вышла с этапа',
      rejected: 'Отказ',
      unconfirmed: 'Не подтверждена',
      shadow: 'Проверка без записи',
    };
    const users = Object.fromEntries(
      cur()
        .history.filter((q) => q.id)
        .map((q) => [q.id, s.people[q.id]?.name || 'ID ' + q.id]),
    );
    return (
      '<div class="panel"><div class="tools"><h2>История · ' +
      list.length +
      '</h2><select aria-label="Сотрудник" data-change="history"><option value="all">Все сотрудники</option>' +
      opts(users, historyFilter) +
      '</select></div>' +
      table(
        ['Дата и время', 'Сделка', 'Ответственный', 'Результат'],
        list.map((q) =>
          tr([
            short(q.date) + ' · ' + esc(q.time),
            '№' + esc(q.lead),
            q.id ? esc(users[q.id]) : '—',
            badge(labels[q.kind] || q.kind, q.kind === 'assigned' ? 'green' : 'gray'),
          ]),
        ),
      ) +
      (!list.length ? '<div class="empty">Событий пока нет</div>' : '') +
      '</div>' +
      tip('Показаны последние 200 событий группы.')
    );
  }
  function planning() {
    let ps = group(),
      values = cur().plans[plan] || {};
    return (
      '<form class="panel" data-save-plan><div class="tools"><div class="row wrap"><h2>План на дату</h2><input type="date" aria-label="Дата плана" min="' +
      s.date +
      '" value="' +
      plan +
      '" data-change="plan">' +
      badge(cur().plans[plan] ? 'Сохранён' : 'Черновик', cur().plans[plan] ? 'green' : 'gray') +
      '</div>' +
      B(
        'Копировать сегодня',
        () => {
          copyPlan();
        },
        'calendar',
      ) +
      '</div>' +
      table(
        ['Сотрудник', 'Лимит сегодня', 'План, сделок'],
        ps.map((p) => {
          return tr([
            person(p),
            cap(p) ?? 'По периоду',
            inp(
              'plan' + p.id,
              values[p.id] ?? (!p.enabled ? 0 : (cap(p) ?? 8)),
              'number',
              'min="0" max="999" data-plan data-input="plan" aria-label="' + esc(p.name) + '"',
            ),
          ]);
        }),
      ) +
      '<div class="tools"><div class="sum">Итого: <span id="sum"></span></div><div class="row">' +
      (cur().plans[plan]
        ? B(
            'Удалить план',
            () => {
              deletePlan();
            },
            '',
            'plain danger',
          )
        : '') +
      '<button class="primary">Сохранить план</button></div></div></form>' +
      tip(
        'План действует с полуночи по часовому поясу аккаунта. Лимиты этапа, недели и месяца сохраняются.',
      )
    );
  }
  function calcPlan() {
    $('sum').textContent =
      Array.from(ui.querySelectorAll('[data-plan]')).reduce((n, x) => n + (+x.value || 0), 0) +
      ' сделок';
  }
  function copyPlan() {
    for (let p of group()) ui.querySelector('[name="plan' + p.id + '"]').value = cap(p) ?? 8;
    calcPlan();
    toast('Значения скопированы в черновик');
  }
  function savePlan(e) {
    e.preventDefault();
    let f = new FormData(e.target);
    cur().plans[plan] = Object.fromEntries(group().map((p) => [p.id, +f.get('plan' + p.id)]));
    update('План сохранён на ' + fmt(plan));
  }
  function deletePlan() {
    modal(
      'Удалить план на ' + fmt(plan) + '?',
      '<p class="notice">Будут действовать обычные лимиты.</p>',
      () => {
        delete cur().plans[plan];
        return 'План удалён';
      },
      'Удалить',
    );
  }

  ui.addEventListener('input', (event) => {
    const el = event.target;
    const { value, name, dataset } = el;
    switch (dataset.input) {
      case 'groups':
        groupSearch = value;
        fill($('cards'), groupCards());
        break;
      case 'member':
        findMember = value;
        fillChoices();
        break;
      case 'limit':
        editGroup.members[dataset.member][name] = +value;
        break;
      case 'plan':
        calcPlan();
        break;
    }
  });
  ui.addEventListener('change', (event) => {
    const el = event.target;
    const { value, dataset } = el;
    switch (dataset.change) {
      case 'pipeline':
        refreshStages();
        break;
      case 'manager':
        if (value && editGroup.managerIds.length < 50) {
          editGroup.managerIds.push(+value);
          fillManagers();
        }
        break;
      case 'stageName':
      case 'groupActive':
        if (groupCatalog) routeFeedback();
        break;
      case 'group':
        openGroup(+value, tab);
        break;
      case 'groups':
        groupFilter = value;
        fill($('cards'), groupCards());
        break;
      case 'hours':
        $('ghours').hidden = !el.checked;
        break;
      case 'shifts':
        editGroup.linked = el.checked;
        fillMembers();
        break;
      case 'period':
        editGroup.members[dataset.member].period = value;
        break;
      case 'history':
        historyFilter = value;
        render();
        break;
      case 'plan':
        if (value >= s.date) {
          plan = value;
          render();
        } else el.value = plan;
        break;
      case 'order':
        s.preferences.order = value;
        update('Порядок для новых групп сохранён');
        break;
    }
  });
  ui.addEventListener('submit', (event) => {
    if (event.target.hasAttribute('data-save-plan')) savePlan(event);
  });

  return {
    icon: 'flow',
    onSnapshot,
    badges,
    actionsBar,
    workspace,
    preferences,
    connection,
    afterRender() {
      if (!isList() && tab === 1) calcPlan();
    },
    picker: {
      heading: () => 'В группу «' + esc(cur().groupName) + '»',
      hint: 'Нажмите на сотрудника, чтобы добавить его в группу.',
      icon: 'plus',
      selected: 'В группе',
      assigned: (employee) => cur().group.includes(employee?.id),
      select: selectAmoUser,
    },
  };
}
