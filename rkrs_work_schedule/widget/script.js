function createWorkspace({
  s,
  ui,
  signal,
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
}) {
  let snapshot,
    tab = 0;

  let cal = s.date,
    view = s.preferences.view;
  const sections = ['Календарь', 'Сотрудники', 'Шаблоны'];
  const types = {
    work: 'Смена',
    off: 'Выходной',
    vac: 'Отпуск',
    sick: 'Больничный',
    trip: 'Командировка',
  };
  let compact = s.preferences.compact,
    mode = 'plan',
    brush = 'work',
    drafts = {},
    filter = 'all',
    search = '',
    folded = false,
    held = false;
  function onSnapshot(data) {
    snapshot = data;
    drafts = {};
    mode = 'plan';
    if (data.draft) {
      mode = 'edit';
      for (const p of data.draft.people || []) {
        for (const [date, shift] of Object.entries(p.exceptions || {})) {
          const saved = s.people[p.amoUserId]?.exceptions[date];
          if (!saved || ['type', 'a', 'b'].some((key) => saved[key] !== shift[key]))
            drafts[p.amoUserId + '|' + date] = shift;
        }
      }
    }
  }

  function resetPreferences() {
    view = s.preferences.view;
    compact = s.preferences.compact;
  }
  const hasChanges = () => Object.keys(drafts).length > 0;
  function blockedMessage() {
    return snapshot.draft || hasChanges()
      ? 'Сначала опубликуйте или сбросьте правки на вкладке «Календарь».'
      : '';
  }
  function notice() {
    if (!blockedMessage()) return '';
    return (
      '<p class="notice">' +
      (snapshot.draft ? 'В Core есть черновик. ' : '') +
      'Чтобы изменить другие настройки, опубликуйте или сбросьте правки в календаре. Распределение использует опубликованный график.</p>'
    );
  }

  function shift(p, d) {
    return p.exceptions[d] || modelShift(workModel(p), d);
  }
  const staff = () => Object.values(s.people).filter((p) => p.calendar && !p.fired);
  function go(i) {
    tab = i;
    render();
  }
  function actionsBar() {
    if (blockedMessage()) return '';
    return B('Добавить сотрудника', () => openAmoPicker(), 'userplus', 'primary create-action');
  }
  function workspace() {
    const navigation = sections
      .map((t, i) => B(t, () => go(i), '', tab === i ? 'selected' : ''))
      .join('');
    const page = [calendar, employees, templates][tab];
    return (
      '<nav aria-label="Разделы" class="subtabs">' +
      navigation +
      '</nav><div class="inside">' +
      page() +
      '</div>'
    );
  }
  function preferences() {
    return (
      '<section class="panel pad"><h2>Календарь</h2>' +
      line(
        'Вид при открытии',
        'Выберите период, с которого начнётся работа.',
        prefChoice('view', 'Вид при открытии', { month: 'Месяц', week: 'Неделя' }),
      ) +
      line(
        'Компактные строки',
        'Уменьшить высоту строк в календаре.',
        sw(
          s.preferences.compact,
          () => {
            compact = s.preferences.compact = !s.preferences.compact;
            update('Вид календаря сохранён');
          },
          'Компактные строки',
        ),
      ) +
      '</section>'
    );
  }
  function toggleShare() {
    s.installed = !s.installed;
    update(s.installed ? 'Доступ к сменам открыт' : 'Доступ к сменам закрыт');
  }
  function connection() {
    let rows = '';
    rows += line(
      'Открыть доступ к сменам',
      'При отключении выдача в связанных группах остановится. Остальные группы продолжат работу.',
      sw(s.installed, toggleShare, 'Открыть доступ к сменам'),
    );
    rows += tip(
      'После открытия доступа включите учёт смен в нужных группах в «Распределении сделок».',
    );
    return (
      '<section class="panel pad"><h2>Связь с виджетом «Распределение сделок»</h2>' +
      rows +
      '</section>'
    );
  }

  function centerDay() {
    let t = ui.querySelector('.matrix th.now');
    if (!t) return;
    let box = $('board'),
      w = box.querySelector('th').offsetWidth,
      r = box.querySelector('th:last-child').offsetWidth;
    box.scrollLeft +=
      t.getBoundingClientRect().left -
      box.getBoundingClientRect().left -
      w -
      (box.clientWidth - w - r - t.offsetWidth) / 2;
  }

  function move(k) {
    if (!k) cal = s.date;
    else if (view === 'week') cal = add(cal, 7 * k);
    else {
      let d = new Date(cal);
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + k);
      cal = iso(d);
    }
    render();
  }
  const signs = { vac: '🌴', sick: '🤒', trip: '✈️' },
    hours = (t) => {
      if (t.type !== 'work') return 0;
      let min = (x) => +x.slice(0, 2) * 60 + +x.slice(3);
      return ((min(t.b) - min(t.a) + 1440) % 1440) / 60;
    };
  function proposed(p, d) {
    return drafts[p.id + '|' + d] || shift(p, d);
  }
  function mark(p, d) {
    let k = p.id + '|' + d,
      t = proposed(p, d),
      base = shift({ ...p, exceptions: {} }, d),
      label = t.type === 'work' ? t.a + '–' + t.b : types[t.type],
      diff = hours(t) - hours(base);
    let symbol =
      t.type === 'work'
        ? t.a === base.a && t.b === base.b
          ? '<i class="standard"></i>'
          : '<span class="' +
            (diff > 0 ? 'more' : diff < 0 ? 'less' : '') +
            '">' +
            t.a +
            '<br>' +
            t.b +
            '</span>'
        : signs[t.type]
          ? '<em class="' + t.type + '">' + signs[t.type] + '</em>'
          : '';
    return (
      '<td class="' +
      dayClass(d) +
      ' ' +
      t.type +
      (drafts[k] ? ' draft' : '') +
      '"><button class="cell" data-k="' +
      k +
      '" title="' +
      esc(p.name + ', ' + fmt(d) + ' · ' + label) +
      '" aria-label="' +
      esc(p.name + ', ' + fmt(d) + ' · ' + label) +
      '">' +
      symbol +
      '</button></td>'
    );
  }
  function dayClass(d) {
    return (
      (d === s.date ? 'now ' : '') + (dow(d) >= 5 ? 'weekend ' : '') + (dow(d) === 0 ? 'mon' : '')
    );
  }
  function painted(k) {
    let [i, d] = k.split('|'),
      p = s.people[+i],
      t = workModel(p);
    if (!t.cycle && t.uniform === false && t.byDay?.[dow(d)]) t = t.byDay[dow(d)];
    drafts[k] = brush === 'work' ? { type: 'work', a: t.a, b: t.b } : { type: brush };
  }
  function refreshBoard() {
    let x = $('board')?.scrollLeft,
      y = $('board')?.scrollTop;
    render();
    if ($('board')) {
      $('board').scrollLeft = x || 0;
      $('board').scrollTop = y || 0;
    }
  }
  function changeMode(m) {
    if (m === 'plan' && (snapshot.draft || Object.keys(drafts).length))
      return toast('Сначала опубликуйте или сбросьте правки');
    mode = m;
    refreshBoard();
  }
  function publish(path) {
    const config = configuration(structuredClone(s));
    const index = new Map(config.people.map((p) => [p.amoUserId, p]));
    for (const [k, t] of Object.entries(drafts)) {
      const [id, d] = k.split('|');
      index.get(+id).exceptions[d] = t;
    }
    update(path === 'draft' ? 'Черновик сохранён' : 'График опубликован', path, config);
  }
  function resetDraft() {
    if (snapshot.draft) {
      if (window.confirm('Удалить сохранённый черновик графика?'))
        update('Черновик удалён', 'reset', snapshot.config);
    } else {
      drafts = {};
      refreshBoard();
    }
  }
  ui.addEventListener('click', (e) => {
    let el = e.target.closest('[data-k]');
    if (!el) return;
    let [i, d] = el.dataset.k.split('|');
    if (mode === 'plan') editShift(+i, d);
    else if (!e.detail) {
      painted(el.dataset.k);
      refreshBoard();
    }
  });
  function paintCell(el) {
    painted(el.dataset.k);
    el.parentElement.classList.add('draft');
    el.innerHTML = signs[brush] || (brush === 'work' ? '<i class="standard"></i>' : '—');
  }
  ui.addEventListener('pointerdown', (e) => {
    let el = e.target.closest('[data-k]');
    if (!el || mode !== 'edit' || e.button !== 0) return;
    held = true;
    paintCell(el);
  });
  ui.addEventListener('pointerover', (e) => {
    let el = e.target.closest('[data-k]');
    if (held && el) paintCell(el);
  });
  for (let ev of ['pointerup', 'pointercancel'])
    window.addEventListener(
      ev,
      () => {
        if (held) {
          held = false;
          refreshBoard();
        }
      },
      { signal },
    );
  function setSearch(v) {
    search = v;
    let pos = $('board').scrollLeft;
    fill($('board'), matrix());
    $('board').scrollLeft = pos;
  }
  function visibleStaff() {
    return listStaff().filter(
      (p) =>
        findPerson(p, search) &&
        (filter === 'all' || (filter === 'work' ? worksToday(p) : absentToday(p))),
    );
  }
  function matrix() {
    let first = view === 'week' ? week(cal) : cal.slice(0, 8) + '01',
      ds = Array.from(
        {
          length:
            view === 'week'
              ? 7
              : new Date(Date.UTC(+cal.slice(0, 4), +cal.slice(5, 7), 0)).getUTCDate(),
        },
        (_, i) => add(first, i),
      ),
      ps = visibleStaff();
    let rows = ps.map((p) => {
      let data = ds.map((d) => proposed(p, d)),
        norm = ds.map((d) => shift({ ...p, exceptions: {} }, d)),
        work = data.filter((t) => t.type === 'work').length,
        off = data.filter((t) => t.type === 'off').length,
        abs = data.length - work - off,
        H = Math.round(data.reduce((n, t) => n + hours(t), 0)),
        N = Math.round(norm.reduce((n, t) => n + hours(t), 0)),
        over = data.reduce((n, t, i) => n + Math.max(0, hours(t) - hours(norm[i])), 0);
      let stat = (l, v, c = '') =>
        '<div class="between ' +
        c +
        '"><span><i class="dot"></i>' +
        l +
        '</span><b>' +
        v +
        '</b></div>';
      return (
        '<tr><td>' +
        B(
          person(p, details(p).position).replace(
            '</small>',
            '</small><small>' + H + ' / ' + N + ' ч</small>',
          ),
          () => {
            editPerson(p.id);
          },
          '',
          'name plain',
        ) +
        '</td>' +
        ds.map((d) => mark(p, d)).join('') +
        '<td class="counts">' +
        stat('Рабочих', work + ' дн · ' + H + ' ч', 'total') +
        stat('Отсутствий', abs + ' дн') +
        (over
          ? stat('Переработка', '+' + Math.round(over) + ' ч', 'more')
          : stat('Выходных', off + ' дн')) +
        '</td></tr>'
      );
    });
    return (
      `<table class="matrix ${compact ? 'compact' : ''}" style="width:max(100%, calc(var(--employee) + var(--stat) + ${ds.length * 44}px))"><thead><tr><th>Сотрудник</th>${ds.map((d) => '<th class="' + dayClass(d) + '"><b>' + Number(d.slice(-2)) + '</b><small>' + days[dow(d)] + '</small></th>').join('')}<th>Статистика ${view === 'week' ? 'недели' : 'месяца'}</th></tr></thead><tbody>
<tr class="group"><td>${B(
        'Сотрудники · ' + ps.length,
        () => {
          folded = !folded;
          refreshBoard();
        },
        folded ? 'right' : 'down',
        'plain mini',
      )}</td><td colspan="${ds.length}"></td><td></td></tr>${folded ? '' : rows.join('')}</tbody><tfoot><tr><td>Покрытие по дням<small>сколько человек работает</small></td>${ds
        .map((d) => {
          let n = listStaff().filter((p) => ['work', 'trip'].includes(proposed(p, d).type)).length;
          return (
            '<td class="' +
            (dow(d) > 4 ? 'holiday' : n < Math.ceil(listStaff().length / 2) ? 'low' : '') +
            '">' +
            n +
            '</td>'
          );
        })
        .join('')}<td></td></tr></tfoot></table>` +
      (!ps.length ? '<div class="empty">Нет сотрудников с такими условиями</div>' : '')
    );
  }
  const monthNames = [
    'Январь',
    'Февраль',
    'Март',
    'Апрель',
    'Май',
    'Июнь',
    'Июль',
    'Август',
    'Сентябрь',
    'Октябрь',
    'Ноябрь',
    'Декабрь',
  ];
  function monthDropdown(label, date, forPreview = false) {
    const id = forPreview ? 'previewMonths' : 'calendarMonths';
    const button = B(
      esc(label) + I('down'),
      (e) => openMonths(e.currentTarget, date, forPreview),
      forPreview ? '' : 'calendar',
      'monthlabel',
      'Выбрать месяц · ' + label,
    );
    return (
      '<span class="month-control">' +
      button.replace(
        'type="button"',
        'type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="' + id + '"',
      ) +
      '<div id="' +
      id +
      '" class="months-panel" popover="auto" role="dialog" aria-label="Выбор месяца"></div></span>'
    );
  }
  function openMonths(trigger, date, forPreview) {
    const menu = trigger.nextElementSibling;
    if (menu.matches(':popover-open')) {
      menu.hidePopover();
      return;
    }
    let year = Number(date.slice(0, 4));
    const selected = +date.slice(5, 7) - 1;
    const choose = (index) => {
      const first =
        String(year).padStart(4, '0') + '-' + String(index + 1).padStart(2, '0') + '-01';
      menu.hidePopover();
      if (forPreview) {
        ed.month = first;
        preview();
      } else {
        cal = first;
        render();
        if (view === 'month' && cal.slice(0, 7) !== s.date.slice(0, 7)) $('board').scrollLeft = 0;
      }
      $(forPreview ? 'previewMonths' : 'calendarMonths')?.previousElementSibling?.focus({
        preventScroll: true,
      });
    };
    function yearStep(delta) {
      year = Math.max(1, Math.min(9999, year + delta));
      draw();
      menu
        .querySelectorAll('.month-year button')
        [delta === 1 ? 1 : 0].focus({ preventScroll: true });
    }
    function draw() {
      fill(
        menu,
        '<div class="between month-year">' +
          B('', () => yearStep(-1), 'left', 'mini plain', 'Предыдущий год') +
          '<b aria-live="polite">' +
          year +
          '</b>' +
          B('', () => yearStep(1), 'right', 'mini plain', 'Следующий год') +
          '</div><div class="months-grid">' +
          monthNames
            .map((name, index) =>
              B(
                name,
                () => choose(index),
                '',
                year === +date.slice(0, 4) && index === selected ? 'current' : '',
              ),
            )
            .join('') +
          '</div>',
      );
      menu.querySelector('.current')?.setAttribute('aria-current', 'date');
    }
    function align() {
      if (!menu.isConnected || !menu.matches(':popover-open')) return;
      const box = trigger.getBoundingClientRect();
      const top = box.bottom + 6;
      const height = menu.offsetHeight;
      const y =
        top + height > window.innerHeight - 10 && box.top > height + 10
          ? box.top - height - 6
          : top;
      menu.style.top = Math.max(8, Math.min(window.innerHeight - height - 8, y)) + 'px';
      menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, box.left)) + 'px';
    }
    draw();
    menu.showPopover({ source: trigger });
    trigger.setAttribute('aria-expanded', 'true');
    align();
    const controls = new AbortController();
    const options = { signal: controls.signal };
    const detach = () => {
      trigger.setAttribute('aria-expanded', 'false');
      controls.abort();
    };
    menu.addEventListener(
      'beforetoggle',
      (e) => {
        if (e.newState === 'closed') detach();
      },
      options,
    );
    menu.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          menu.hidePopover();
          trigger.focus({ preventScroll: true });
          return;
        }
        const delta = { ArrowUp: -3, ArrowDown: 3, ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!delta) return;
        const buttons = Array.from(menu.querySelectorAll('.months-grid button'));
        const index = buttons.indexOf(e.target);
        if (index === -1) return;
        e.preventDefault();
        buttons[(index + delta + 12) % 12].focus();
      },
      options,
    );
    ui.addEventListener('scroll', align, { ...options, capture: true });
    window.addEventListener('resize', align, options);
    const monitor = new MutationObserver(() => {
      if (!menu.isConnected) detach();
    });
    monitor.observe(ui, { subtree: true, childList: true });
    signal.addEventListener('abort', detach, options);
    controls.signal.addEventListener('abort', () => monitor.disconnect(), { once: true });
    (menu.querySelector('.current') || menu.querySelector('.months-grid button')).focus({
      preventScroll: true,
    });
  }

  function calendar() {
    let month = new Date(cal).toLocaleDateString('ru', { month: 'long', timeZone: 'UTC' }),
      ds = week(cal),
      title =
        view === 'week'
          ? short(ds) + ' – ' + short(add(ds, 6))
          : month[0].toUpperCase() + month.slice(1) + ' ' + cal.slice(0, 4),
      n = Object.keys(drafts).length,
      working = listStaff().filter(worksToday).length;
    let chip = (id, t, count) =>
      B(
        t + ' <b>' + count + '</b>',
        () => {
          filter = id;
          refreshBoard();
        },
        '',
        'chip ' + (filter === id ? 'picked' : ''),
      );
    return `<section class="panel controls"><div class="between wrap controlrow"><div class="row wrap tight">${B(
      '',
      () => {
        move(-1);
      },
      'left',
      'mini',
      'Назад',
    )}${monthDropdown(title, cal)}${B(
      '',
      () => {
        move(1);
      },
      'right',
      'mini',
      'Вперёд',
    )}</div>
<div class="row wrap"><div class="seg">${
      B(
        'Неделя',
        () => {
          view = 'week';
          render();
        },
        '',
        view === 'week' ? 'chosen' : '',
      ) +
      B(
        'Месяц',
        () => {
          view = 'month';
          render();
        },
        '',
        view === 'month' ? 'chosen' : '',
      )
    }</div><div class="seg modes">${
      B(
        'План',
        () => {
          changeMode('plan');
        },
        'eye',
        mode === 'plan' ? 'chosen' : '',
      ) +
      B(
        'Правка',
        () => {
          changeMode('edit');
        },
        'edit',
        mode === 'edit' ? 'chosen' : '',
      )
    }</div>${
      mode === 'plan'
        ? B(
            'Изменить смены',
            () => {
              editShift(staff()[0]?.id, s.date, true);
            },
            'calendar',
            'mini',
          )
        : n || snapshot.draft
          ? B('Сбросить правки', resetDraft, 'reset', 'mini amber') +
            B('Сохранить черновик', () => publish('draft'), 'check', 'mini') +
            B(
              'Опубликовать · ' + n,
              () => {
                publish('publish');
              },
              'send',
              'primary',
            )
          : ''
    }</div></div>
<div class="row wrap filters"><label class="search">${I('search')}<input type="search" value="${esc(search)}" data-input="calendar" placeholder="Поиск по имени"></label>${chip('all', 'Все', listStaff().length) + chip('work', 'Работают сегодня', working) + chip('abs', 'Отсутствуют', listStaff().filter(absentToday).length)}<div class="grow"></div><div class="seg">${
      B(
        'Активные · ' + staff().length,
        () => {
          archived = false;
          filter = 'all';
          refreshBoard();
        },
        '',
        !archived ? 'chosen' : '',
      ) +
      B(
        'Уволенные · ' + Object.values(s.people).filter((p) => p.calendar && p.fired).length,
        () => {
          archived = true;
          filter = 'all';
          refreshBoard();
        },
        '',
        archived ? 'chosen' : '',
      )
    }</div>${
      B('Сегодня', () => {
        move(0);
      }) +
      B(
        '',
        () => {
          compact = !compact;
          refreshBoard();
        },
        'compact',
        compact ? 'picked' : '',
        'Плотность строк',
      )
    }</div>
${
  mode === 'edit'
    ? '<div class="row wrap brushes"><b>Кисть</b>' +
      Object.entries(types)
        .map(([k, t]) =>
          B(
            '<i class="sw ' + k + '"></i>' + t,
            () => {
              brush = k;
              refreshBoard();
            },
            '',
            'mini ' + (brush === k ? 'picked' : ''),
          ),
        )
        .join('') +
      '<small>Проведите по ячейкам</small></div>'
    : ''
}</section>
<section class="panel timetable"><div id="board">${matrix()}</div>
<div class="legend"><span><i class="standard"></i>Смена по норме</span><span><b>08:00</b>Другое время</span><span><b class="more">10:00</b>Переработка</span><span><b class="less">10:00</b>Недоработка</span>${['vac', 'sick', 'trip', 'off'].map((k) => '<span><i class="sw ' + k + '"></i>' + types[k] + '</span>').join('')}</div></section>`;
  }

  function editShift(id, d, multi = false) {
    let p = s.people[id];
    if (!p) return openAmoPicker();
    let t = shift(p, d);
    modal(
      multi ? 'Изменить смены' : 'Смена · ' + fmt(d),
      (multi
        ? field(
            'Сотрудник',
            sel(
              'person',
              { ...Object.fromEntries(staff().map((x) => [x.id, x.name])), all: 'Все сотрудники' },
              p.id,
            ),
          )
        : person(p, days[dow(d)] + ', ' + fmt(d))) +
        '<div class="grid">' +
        field('С даты', inp('from', d, 'date')) +
        field('По дату включительно', inp('to', d, 'date')) +
        '</div>' +
        field('Тип дня', sel('type', { ...types, base: 'По шаблону' }, t.type)) +
        '<div id="shiftTimes">' +
        times(t.a || '09:00', t.b || '18:00') +
        '<small>Если окончание раньше начала, смена закончится на следующий день.</small></div>' +
        tip('Изменения сразу учитываются в распределении при подключённом графике.'),
      (v) => {
        if (v.to < v.from || Date.parse(v.to) - Date.parse(v.from) > 365 * 86400000)
          return errorMsg('Выберите период от 1 до 366 дней.');
        if (v.type === 'work' && v.a === v.b)
          return errorMsg('Укажите разное время начала и окончания.');
        for (let x of v.person === 'all' ? staff() : [s.people[v.person ?? id]])
          for (let k = v.from; k <= v.to; k = add(k, 1)) {
            if (v.type === 'base') delete x.exceptions[k];
            else x.exceptions[k] = { type: v.type, a: v.a, b: v.b };
          }
        return 'График обновлён';
      },
    );
    let el = $('modal').querySelector('[name=type]');
    el.onchange = () => ($('shiftTimes').hidden = el.value !== 'work');
    el.onchange();
  }
  const roleNames = { employee: 'Сотрудник', admin: 'Администратор', owner: 'Владелец' },
    weekdays = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
  let directoryQuery = '',
    roleFilter = '',
    stateFilter = '',
    sortField = 'id',
    direction = 1,
    archived = false,
    ed;
  const baseWeek = () => ({
    name: 'Пятидневка',
    cycle: false,
    days: [0, 1, 2, 3, 4],
    a: '09:00',
    b: '18:00',
    anchor: s.date,
    on: 2,
    off: 2,
    uniform: true,
    byDay: {},
  });
  function details(p) {
    return {
      position: '',
      phone: '',
      fired: false,
      ...p,
    };
  }
  const workModel = (p) => p.personal || s.templates[p.template] || baseWeek();
  function modelShift(t, d) {
    let day = dow(d),
      on = t.on || 2,
      off = t.off || 2,
      n = on + off;
    let work = t.cycle
      ? ((((Date.parse(d) - Date.parse(t.anchor)) / 86400000) % n) + n) % n < on
      : t.days.includes(day);
    let x = (!t.cycle && t.uniform === false && t.byDay?.[day]) || t;
    return work ? { type: 'work', a: x.a, b: x.b } : { type: 'off' };
  }
  function describe(t) {
    return t.cycle
      ? (t.on || 2) + '/' + (t.off || 2) + ' · ' + t.a + '–' + t.b
      : t.days.length +
          '/' +
          (7 - t.days.length) +
          ' · ' +
          (t.uniform === false ? 'По дням' : t.a + '–' + t.b);
  }
  function findPerson(p, q) {
    let x = details(p);
    return [x.name, x.position, x.phone, x.amoUserId]
      .join(' ')
      .toLowerCase()
      .includes(q.toLowerCase().trim());
  }
  function listStaff() {
    return Object.values(s.people).filter((p) => p.calendar && !!p.fired === archived);
  }
  const worksToday = (p) => ['work', 'trip'].includes(proposed(p, s.date).type),
    absentToday = (p) => ['vac', 'sick'].includes(proposed(p, s.date).type);
  function employees() {
    return (
      `<div class="between wrap peoplehead"><div><h2>Сотрудники · ${Object.keys(s.people).length}</h2><small>В рабочем графике ${staff().length} из ${Object.keys(s.people).length}</small></div><div class="row wrap"><label class="search">${I('search')}<input type="search" value="${esc(directoryQuery)}" placeholder="Имя или ID" data-input="employees"></label><select aria-label="Роль" data-change="role">${opts({ '': 'Все роли', ...roleNames }, roleFilter)}</select><select aria-label="Статус" data-change="status">${opts({ '': 'Все статусы', yes: 'В графике', no: 'Вне графика', fired: 'Уволенные' }, stateFilter)}</select></div></div><div class="panel directory" id="directory">${directory()}</div>` +
      tip(
        'Переключатель «Активен» управляет видимостью в графике. Нажмите на сотрудника, чтобы изменить его расписание, профиль или отсутствие.',
      )
    );
  }
  function refreshDirectory() {
    fill($('directory'), directory());
  }
  function sortDir(k) {
    direction = sortField === k ? -direction : 1;
    sortField = k;
    refreshDirectory();
  }
  function directory() {
    let ps = Object.values(s.people)
      .map(details)
      .filter(
        (p) =>
          findPerson(p, directoryQuery) &&
          (!roleFilter || p.role === roleFilter) &&
          (!stateFilter || (p.fired ? 'fired' : p.calendar ? 'yes' : 'no') === stateFilter),
      );
    if (sortField !== 'id')
      ps.sort((a, b) => String(a[sortField]).localeCompare(String(b[sortField]), 'ru') * direction);
    let head = (t, k) =>
      B(
        t,
        () => {
          sortDir(k);
        },
        sortField === k && direction === 1 ? 'up' : 'down',
        'plain mini',
      );
    return (
      table(
        [
          head('Сотрудник', 'name'),
          head('Роль', 'role'),
          head('Должность', 'position'),
          'Рабочий шаблон',
          'Статус',
          'Активен',
          '',
        ],
        ps.map((p) =>
          tr([
            B(
              person(p, identity(p)),
              () => {
                editPerson(p.id);
              },
              '',
              'plain name',
            ),
            roleNames[p.role],
            esc(p.position || '—'),
            B(
              esc(p.personal ? 'Индивидуальный' : workModel(p).name),
              () => {
                editPerson(p.id);
              },
              '',
              'link plain',
            ) +
              '<br><small>' +
              describe(workModel(p)) +
              '</small>',
            badge(
              p.fired ? 'Уволен' : p.calendar ? 'В графике' : 'Вне графика',
              p.fired ? 'red' : p.calendar ? 'green' : 'gray',
            ),
            p.fired
              ? '—'
              : sw(
                  p.calendar,
                  () => {
                    toggleCalendar(p.id);
                  },
                  'Активен · ' + p.name,
                ),
            B(
              '',
              () => {
                editPerson(p.id, 'profile');
              },
              'edit',
              'plain',
              'Профиль · ' + p.name,
            ),
          ]),
        ),
      ) + (ps.length ? '' : '<div class="empty">Сотрудники не найдены</div>')
    );
  }
  function toggleCalendar(id) {
    let p = s.people[id];
    if (p.fired) return;
    p.calendar = !p.calendar;
    if (p.calendar && !p.personal && !s.templates[p.template]) p.personal = baseWeek();
    update(
      p.calendar ? 'Сотрудник добавлен в график' : 'Сотрудник скрыт из графика. Шаблон сохранён',
    );
  }
  function selectAmoUser(user, existing) {
    if (existing?.fired) return;
    const p = crmProfile(user, existing);
    if (existing?.calendar) return;
    editPerson(p.id, 'schedule', true, p);
  }
  function identity(p) {
    return 'amoCRM · ID ' + p.amoUserId;
  }

  function normalModel(t) {
    return structuredClone({ ...baseWeek(), ...t, byDay: t.byDay || {} });
  }
  function editPerson(id, pane = 'schedule', activate = false, source = s.people[id]) {
    let p = structuredClone(details(source));
    if (activate) p.calendar = true;
    ed = {
      p,
      pane,
      t: normalModel(workModel(p)),
      month: s.date.slice(0, 8) + '01',
      custom: !!p.personal || !s.templates[p.template],
      activate,
    };
    drawEditor();
  }
  function editTemplate(id) {
    ed = {
      tid: id,
      t: id < 0 ? { ...baseWeek(), name: '' } : normalModel(s.templates[id]),
      month: s.date.slice(0, 8) + '01',
      pane: 'schedule',
    };
    drawEditor();
  }
  function switchPane(k) {
    ed.pane = k;
    drawEditor();
  }
  function drawEditor(keep = false) {
    let { p, pane, tid } = ed,
      m = $('modal'),
      y = keep ? m.querySelector('.deskbody')?.scrollTop || 0 : 0;
    let head = p
      ? person(p, identity(p))
      : '<h2>' + (tid < 0 ? 'Создать шаблон' : 'Редактировать шаблон') + '</h2>';
    let tabs = p
      ? '<div class="ptabs">' +
        ['График', 'Профиль', 'Отсутствия', 'Статус']
          .map((v, i) => {
            let k = ['schedule', 'profile', 'away', 'status'][i];
            return B(
              v,
              () => {
                switchPane(k);
              },
              '',
              pane === k ? 'active' : '',
            );
          })
          .join('') +
        '</div>'
      : '';
    let body =
      pane === 'schedule'
        ? scheduleForm()
        : pane === 'profile'
          ? profileForm()
          : pane === 'away'
            ? absenceForm()
            : statusForm();
    openDesk(
      'employee',
      `<div class="deskhead">${head}${B(
        '',
        () => {
          closeModal();
        },
        'x',
        'plain',
        'Закрыть',
      )}</div>${tabs}<div class="deskbody">${body}</div><div class="deskfoot"><small id="deskmsg">${p ? 'Изменения сохраняются вместе.' : 'Общий шаблон для сотрудников отдела'}</small><div class="row">${
        B('Отмена', () => {
          closeModal();
        }) +
        B(
          ed.activate ? 'Добавить в график' : 'Сохранить',
          () => {
            commitEditor();
          },
          'check',
          'primary',
        )
      }</div></div>`,
    );
    m.querySelector('.deskbody').scrollTop = y;
  }
  function valField(label, obj, key, v, type = 'text', attrs = '') {
    return field(
      label,
      inp(key, v || '', type, 'data-input="editor" data-object="' + obj + '" ' + attrs),
    );
  }
  function profileForm() {
    let p = ed.p;
    return (
      '<section><h3>Профиль сотрудника</h3><div class="grid">' +
      field('Имя в amoCRM', '<input readonly value="' + esc(p.name) + '">') +
      field('ID пользователя', '<input readonly value="' + esc(p.amoUserId) + '">') +
      valField(
        'Должность',
        'p',
        'position',
        p.position,
        'text',
        'maxlength="45" placeholder="Не указана"',
      ) +
      field('Роль в amoCRM', '<input readonly value="' + esc(roleNames[p.role]) + '">') +
      valField('Телефон', 'p', 'phone', p.phone, 'tel', 'maxlength="30"') +
      '</div><small>Эти данные используются только в графике. Профиль amoCRM не изменится.</small></section>'
    );
  }
  function statusForm() {
    let p = ed.p;
    return (
      '<section><h3>Статус сотрудника</h3>' +
      line(
        'Активен в графике',
        'Управляет показом сотрудника в календаре.',
        p.fired
          ? '—'
          : sw(
              p.calendar,
              () => {
                ed.p.calendar = !ed.p.calendar;
                drawEditor(true);
              },
              'Активен в графике',
            ),
      ) +
      line(
        p.fired ? 'Уволен' : 'Работает в отделе',
        'Уволенные видны в архиве и не получают сделки в группах с учётом смен.',
        B(
          p.fired ? 'Восстановить' : 'Уволить',
          () => {
            ed.p.fired = !ed.p.fired;
            drawEditor(true);
          },
          '',
          'mini',
        ),
      ) +
      '</section>'
    );
  }
  function absenceForm() {
    let p = ed.p,
      arr = Object.entries(p.exceptions)
        .filter(([, v]) => signs[v.type])
        .sort(([a], [b]) => a.localeCompare(b)),
      groups = [];
    for (let [d, v] of arr) {
      let prev = groups.at(-1);
      if (prev && prev.type === v.type && add(prev.to, 1) === d) prev.to = d;
      else groups.push({ from: d, to: d, type: v.type });
    }
    return (
      '<section><h3>Запланировать отсутствие</h3>' +
      field(
        'Причина',
        sel('awayType', { vac: 'Отпуск', sick: 'Больничный', trip: 'Командировка' }, 'vac'),
      ) +
      '<div class="grid">' +
      field('С даты', inp('startAt', s.date, 'date')) +
      field('По дату включительно', inp('endAt', s.date, 'date')) +
      '</div>' +
      B(
        'Добавить период',
        () => {
          addAway();
        },
        'plus',
      ) +
      '</section><section><h3>Отсутствия · ' +
      arr.length +
      ' дн.</h3>' +
      (groups
        .map((g) =>
          line(
            signs[g.type] + ' ' + types[g.type],
            fmt(g.from, { year: 'numeric' }) +
              (g.to !== g.from ? ' — ' + fmt(g.to, { year: 'numeric' }) : ''),
            B(
              '',
              () => {
                dropAway(g.from, g.to);
              },
              'x',
              'plain',
              'Удалить период',
            ),
          ),
        )
        .join('') || '<small>Пока нет запланированных отсутствий</small>') +
      '</section>'
    );
  }
  function addAway() {
    let value = (k) => $('modal').querySelector('[name=' + k + ']').value,
      a = value('startAt'),
      b = value('endAt');
    if (!a || !b || b < a || Date.parse(b) - Date.parse(a) > 365 * 86400000)
      return warn('Проверьте даты периода');
    for (let d = a; d <= b; d = add(d, 1)) ed.p.exceptions[d] = { type: value('awayType') };
    drawEditor(true);
  }
  function dropAway(a, b) {
    for (let d = a; d <= b; d = add(d, 1)) delete ed.p.exceptions[d];
    drawEditor(true);
  }
  function touch() {
    ed.custom = true;
    let x = $('modelSelect');
    if (x) x.value = 'own';
  }
  function pickTemplate(v) {
    if (v === 'own') {
      touch();
      return;
    }
    ed.p.template = +v;
    ed.custom = false;
    ed.t = normalModel(s.templates[+v]);
    drawEditor(true);
  }
  function chooseKind(v) {
    if (ed.t.cycle === v) return;
    ed.t.cycle = v;
    touch();
    drawEditor(true);
  }
  function changeWeek(i) {
    let t = ed.t;
    if (t.days.includes(i)) t.days = t.days.filter((d) => d !== i);
    else t.days.push(i);
    t.days.sort();
    touch();
    drawEditor(true);
  }
  function setTime(i, key, v) {
    let t = ed.t;
    if (i === -1) t[key] = v;
    else {
      t.byDay[i] ??= { a: t.a, b: t.b };
      t.byDay[i][key] = v;
    }
    touch();
    if (t.cycle) preview();
    else if (t.uniform)
      ui.querySelectorAll('.weekday small').forEach((el, i) => {
        if (t.days.includes(i)) el.textContent = t.a + '–' + t.b;
      });
  }
  function timeBoxes(i = -1) {
    let t = ed.t,
      x = i === -1 ? t : t.byDay[i] || t;
    return (
      '<div class="row timeboxes">' +
      ['a', 'b']
        .map(
          (k, j) =>
            '<label>' +
            (j ? 'до' : 'с') +
            '<input type="time" aria-label="' +
            (i < 0 ? 'Смена' : weekdays[i]) +
            (j ? ' до' : ' с') +
            '" value="' +
            esc(x[k]) +
            '" data-change="times" data-index="' +
            i +
            '" data-time="' +
            k +
            '"></label>',
        )
        .join('') +
      '</div>'
    );
  }
  function scheduleForm() {
    let { t, p } = ed;
    let top = p
      ? '<section>' +
        line(
          'Активен в графике',
          p.fired ? 'Сотрудник уволен' : 'Показывать в календаре отдела',
          p.fired
            ? '—'
            : sw(
                p.calendar,
                () => {
                  ed.p.calendar = !ed.p.calendar;
                  drawEditor(true);
                },
                'Активен в графике',
              ),
        ) +
        field(
          'Шаблон сотрудника',
          '<select id="modelSelect" data-change="template">' +
            opts(
              {
                ...Object.fromEntries(s.templates.map((v, i) => [i, v.name + ' · ' + describe(v)])),
                own: 'Индивидуальный график',
              },
              ed.custom ? 'own' : p.template,
            ) +
            '</select>',
        ) +
        '<small>Изменения ниже относятся только к этому сотруднику. Общие шаблоны редактируются на вкладке «Шаблоны».</small></section>'
      : '<section>' +
        valField('Название шаблона', 't', 'name', t.name, 'text', 'maxlength="42"') +
        '<small>Изменения применятся ко всем, кто использует этот шаблон. Индивидуальные расписания и исключения сохранятся.</small></section>';
    let cards = ['Рабочая неделя', 'Сменный график']
      .map((l, i) =>
        B(
          '<span class="row">' +
            I(i ? 'reset' : 'calendar') +
            '<b>' +
            l +
            '</b></span><small>' +
            (i ? 'Цикл рабочих и выходных дней' : 'Настройка дней недели вручную') +
            '</small>',
          () => {
            chooseKind(!!i);
          },
          '',
          'modecard ' + (t.cycle === !!i ? 'chosen' : ''),
        ),
      )
      .join('');
    let weekForm =
      line(
        'Применить ко всем',
        'Общее время для рабочих дней',
        sw(
          t.uniform,
          () => {
            ed.t.uniform = !ed.t.uniform;
            ed.t.byDay = {};
            touch();
            drawEditor(true);
          },
          'Применить ко всем',
        ),
      ) +
      (t.uniform ? timeBoxes() : '') +
      weekdays
        .map(
          (d, i) =>
            '<div class="weekday"><div class="row">' +
            sw(
              t.days.includes(i),
              () => {
                changeWeek(i);
              },
              d,
            ) +
            d +
            '</div>' +
            (t.days.includes(i)
              ? t.uniform
                ? '<small>' + t.a + '–' + t.b + '</small>'
                : timeBoxes(i)
              : '<small>Выходной</small>') +
            '</div>',
        )
        .join('');
    let cycleForm =
      '<div class="cyclegrid">' +
      ['on', 'off', 'anchor']
        .map((k, i) =>
          field(
            ['Рабочих дней', 'Выходных дней', 'Дата старта цикла'][i],
            inp(
              k,
              t[k],
              i === 2 ? 'date' : 'number',
              'min="' +
                (i === 2 ? '2000-01-01' : '1') +
                '" ' +
                (i === 2 ? '' : 'max="31"') +
                ' data-change="cycle"',
            ),
          ),
        )
        .join('') +
      '</div>' +
      timeBoxes() +
      '<div id="cyclePreview">' +
      cyclePreview() +
      '</div>';
    return (
      top +
      '<section><h3>Рабочий шаблон</h3><div class="grid modecards">' +
      cards +
      '</div>' +
      (t.cycle ? cycleForm : weekForm) +
      '<p class="mut">Если окончание раньше начала, смена продолжается до следующего дня.</p></section>'
    );
  }
  function preview() {
    if ($('cyclePreview')) fill($('cyclePreview'), cyclePreview());
  }
  function previewMonth(k) {
    let d = new Date(ed.month);
    d.setUTCMonth(d.getUTCMonth() + k);
    ed.month = k ? iso(d) : s.date.slice(0, 8) + '01';
    preview();
  }
  function changeDay(d) {
    let p = ed.p;
    if (signs[p.exceptions[d]?.type]) return warn('Измените период на вкладке «Отсутствия»');
    if (p.exceptions[d]) delete p.exceptions[d];
    else
      p.exceptions[d] =
        modelShift(ed.t, d).type === 'work'
          ? { type: 'off' }
          : { type: 'work', a: ed.t.a, b: ed.t.b };
    preview();
  }
  function cyclePreview() {
    let { month, t, p } = ed,
      label = new Date(month).toLocaleDateString('ru', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }),
      d = month,
      html =
        '<div class="between wrap"><div class="row">' +
        B(
          '',
          () => {
            previewMonth(-1);
          },
          'left',
          'mini',
          'Предыдущий месяц',
        ) +
        monthDropdown(label, month, true) +
        B(
          '',
          () => {
            previewMonth(1);
          },
          'right',
          'mini',
          'Следующий месяц',
        ) +
        '</div>' +
        B(
          'Сегодня',
          () => {
            previewMonth(0);
          },
          '',
          'mini',
        ) +
        '</div><div class="minical">' +
        days.map((d) => '<small>' + d + '</small>').join('') +
        '<span></span>'.repeat(dow(month));
    while (d.slice(0, 7) === month.slice(0, 7)) {
      const day = d;
      let x = p?.exceptions[d] || modelShift(t, d);
      let cl =
        'mc ' + x.type + (p?.exceptions[d] ? ' manual' : '') + (d === s.date ? ' todaymark' : '');
      let text = signs[x.type] || Number(d.slice(8));
      html += p
        ? B(
            text,
            () => {
              changeDay(day);
            },
            '',
            cl,
            fmt(d) + ' · ' + types[x.type],
          )
        : '<span class="' + cl + '">' + text + '</span>';
      d = add(d, 1);
    }
    return (
      html +
      '</div><small>Бирюзовые дни — рабочие. ' +
      (p
        ? 'Нажмите на день для разового изменения. Повторный клик вернёт шаблон.'
        : 'Цикл повторяется от даты старта.') +
      '</small>'
    );
  }
  function commitEditor() {
    let { t, p, tid } = ed,
      bad = (x) => !x.a || !x.b || x.a === x.b;
    if (
      t.cycle &&
      (!t.anchor || ![t.on, t.off].every((x) => Number.isInteger(x) && x > 0 && x <= 31))
    )
      return warn('Укажите старт цикла и от 1 до 31 дня каждого типа');
    if (!t.cycle && !t.days.length) return warn('Выберите хотя бы один рабочий день');
    if (bad(t) || Object.values(t.byDay).some(bad))
      return warn('Проверьте время начала и окончания');
    if (!p) {
      if (!t.name.trim()) return warn('Укажите название шаблона');
      s.templates[tid < 0 ? s.templates.length : tid] = t;
    } else {
      if (ed.activate && (!p.calendar || p.fired))
        return warn('Для добавления включите сотрудника в графике');
      p.name = p.name.trim();
      if (ed.custom) p.personal = t;
      else delete p.personal;
      s.people[p.id] = p;
      if (ed.activate) {
        filter = 'all';
        search = '';
        archived = false;
        stateFilter = '';
        roleFilter = '';
        directoryQuery = '';
        folded = false;
      }
    }
    closeModal();
    if (p && ed.activate && tab === 2) tab = 1;
    update(
      p
        ? ed.activate
          ? p.name + ' добавлен в график'
          : 'Карточка сотрудника сохранена'
        : 'Шаблон сохранён',
    );
    if (p && ed.activate) {
      const row = ui.querySelector('[data-staff="' + p.id + '"]');
      if (row) row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  function templates() {
    return (
      '<div class="panel directory"><div class="tools"><div><h2>Шаблоны графиков</h2><small>Общие режимы работы для всего отдела</small></div>' +
      B(
        'Создать шаблон',
        () => {
          editTemplate(-1);
        },
        'plus',
        'primary',
      ) +
      '</div>' +
      table(
        ['Название', 'Тип', 'Рабочие дни', 'Время', 'В графике', ''],
        s.templates.map((t, i) =>
          tr([
            '<b>' + esc(t.name) + '</b>',
            badge(t.cycle ? 'Сменный график' : 'Рабочая неделя', t.cycle ? 'violet' : 'blue'),
            t.cycle
              ? (t.on || 2) + ' через ' + (t.off || 2)
              : t.days.map((d) => days[d]).join(' · '),
            !t.cycle && t.uniform === false ? 'По дням' : t.a + '–' + t.b,
            staff().filter((p) => !p.personal && p.template === i).length,
            B(
              'Изменить',
              () => {
                editTemplate(i);
              },
              'edit',
              'plain link',
            ),
          ]),
        ),
      ) +
      '</div>' +
      tip(
        'Для назначения откройте сотрудника в календаре или на вкладке «Сотрудники» и выберите шаблон в его карточке.',
      )
    );
  }

  ui.addEventListener('input', (event) => {
    const el = event.target;
    const { value, name, dataset } = el;
    switch (dataset.input) {
      case 'calendar':
        setSearch(value);
        break;
      case 'employees':
        directoryQuery = value;
        refreshDirectory();
        break;
      case 'editor':
        ed[dataset.object][name] = value;
        break;
    }
  });
  ui.addEventListener('change', (event) => {
    const el = event.target;
    const { value, name, dataset } = el;
    switch (dataset.change) {
      case 'role':
        roleFilter = value;
        refreshDirectory();
        break;
      case 'status':
        stateFilter = value;
        refreshDirectory();
        break;
      case 'times':
        setTime(+dataset.index, dataset.time, value);
        break;
      case 'template':
        pickTemplate(value);
        break;
      case 'cycle':
        ed.t[name] = name === 'anchor' ? value : +value;
        touch();
        preview();
        break;
      case 'view':
        view = s.preferences.view = value;
        update('Вид календаря сохранён');
        break;
    }
  });

  return {
    icon: 'calendar',
    onSnapshot,
    resetPreferences,
    hasChanges,
    blockedMessage,
    notice,
    actionsBar,
    workspace,
    preferences,
    connection,
    afterRender() {
      if (!tab) centerDay();
    },
    picker: {
      heading: () => 'Выберите пользователя текущего аккаунта amoCRM',
      hint: 'Смены сохранятся для этого аккаунта.',
      icon: 'right',
      selected: 'В графике',
      assigned: (employee) => employee?.calendar,
      select: selectAmoUser,
    },
  };
}
