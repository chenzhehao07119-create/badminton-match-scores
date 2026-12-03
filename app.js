const events = {
  MS: { name: '男子单打', qualified: 1 },
  MD: { name: '男子双打', qualified: 2 },
  XD: { name: '混合双打', qualified: 2 },
};
const siteBase = document.querySelector('meta[name="site-base"]')?.content || '/';
const externalApi = document.querySelector('meta[name="score-api"]')?.content;
const apiBase = externalApi || '/api/';
const playerPath = siteBase;
const refereePath = `${siteBase}referee${externalApi ? '/' : ''}`;
const refereePage = location.pathname.replace(/\/$/, '') === refereePath.replace(/\/$/, '');
const tokenKey = 'badminton-referee-session';
let refereeToken = externalApi ? sessionStorage.getItem(tokenKey) : null;
const query = new URLSearchParams(location.search);
const selection = {
  event: Object.hasOwn(events, query.get('event')) ? query.get('event') : 'MS',
  group: query.get('group') || 'A',
  court: '',
};
const main = document.querySelector('#main');
const nav = document.querySelector('#nav');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
let view;
let noticeTimer;

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function showNotice(message) {
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4500);
}

async function api(path, body) {
  const options = { credentials: externalApi ? 'omit' : 'same-origin', headers: {} };
  if (refereeToken) options.headers.Authorization = `Bearer ${refereeToken}`;
  if (body !== undefined) {
    options.method = 'POST';
    options.body = JSON.stringify(body);
    options.headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`${apiBase}${path}`, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  if (externalApi && path === 'login' && data.token) {
    refereeToken = data.token;
    sessionStorage.setItem(tokenKey, refereeToken);
  } else if (externalApi && (path === 'logout' || (path === 'tournament' && !data.referee))) {
    refereeToken = null;
    sessionStorage.removeItem(tokenKey);
  }
  return data;
}

async function load() {
  const next = await api('tournament');
  if (view && next.revision < view.revision) return;
  if (!view || next.revision !== view.revision || next.referee !== view.referee) {
    view = next;
    render();
  }
}

function activeGroups() {
  return Object.values(view.tournament.groups).filter((group) => group.event === selection.event);
}

function formatTime(value) { return escape(value); }

function participant(id) { return view.tournament.players[id]?.name; }

function slotName(slot) {
  if (slot.group) return `${slot.group} 组第 ${slot.rank} 名`;
  return `${slot.match} ${slot.outcome === 'winner' ? '胜者' : '负者'}`;
}

function hero() {
  const { groups, games } = view.tournament;
  return `<section class="hero">
    <div class="hero-copy">
      <h1>${refereePage ? '裁判录分' : '羽毛球赛程与积分'}</h1>
      <p class="hero-description">${refereePage ? '按场次录入和更正比赛结果' : '查看对阵、比赛结果和小组排名'}</p>
      <div class="hero-stats" aria-label="赛程概况"><span><strong>3</strong>个项目</span><span><strong>${Object.keys(groups).length}</strong>个小组</span><span><strong>${Object.keys(games).length}</strong>场比赛</span></div>
    </div>
    <div class="court-art" aria-hidden="true"><div class="court"><span class="court-service"></span><span class="court-sides"></span><span class="court-net"></span><span class="court-marker"></span></div></div>
    ${refereePage && view.referee ? '<button class="button-plain" type="button" data-action="logout">退出录分</button>' : ''}
  </section>`;
}

function filters(groups) {
  const groupButton = (key, label) => `<button type="button" class="group-chip" data-group="${key}" aria-pressed="${selection.group === key}">${label}</button>`;
  return `<div class="controls">
    <div class="filters-top">
      <div class="event-tabs" role="group" aria-label="比赛项目">${Object.entries(events).map(([key, event]) =>
        `<button type="button" class="event-tab" data-event="${key}" aria-pressed="${selection.event === key}">${event.name}</button>`).join('')}</div>
      ${refereePage ? `<label class="field inline">场地 <select id="court-filter"><option value="">全部场地</option>${[6, 7, 8, 9, 10, 11, 12].map((court) =>
        `<option value="${court}" ${String(court) === selection.court ? 'selected' : ''}>${court} 号场</option>`).join('')}</select></label>` : ''}
    </div>
    <div class="group-filters" role="group" aria-label="组别与阶段"><span class="group-label">组别</span>
      ${refereePage ? groupButton('all', '全部小组') : ''}
      ${groups.map(({ group }) => groupButton(group, `${group} 组`)).join('')}
      ${groupButton('bracket', '淘汰赛')}</div>
  </div>`;
}

function standings(group) {
  const started = group.rows.some((row) => row.played > 0);
  const qualifier = events[group.event].qualified;
  const tbody = group.rows.map((row) => {
    const qualified = group.complete && row.rank <= qualifier && !row.tied;
    const withdrawal = view.tournament.withdrawals[row.id];
    return `<tr${qualified ? ' class="qualifier"' : ''}>
      <td class="rank">${started || group.complete ? row.rank : '—'}</td>
      <td>${escape(participant(row.id))}${qualified ? ' <span class="withdrawn">出线</span>' : ''}${withdrawal === 'during' ? ' <span class="withdrawn">退赛</span>' : ''}</td>
      <td>${row.played}</td><td>${row.wins}</td><td>${row.losses}</td><td>${row.forfeits}</td><td class="points">${row.points}</td>
    </tr>`;
  }).join('');
  const tieActions = group.ties.map((tie) => `<button type="button" class="button-plain button-small" data-draw="${escape(tie.key)}">录入抽签顺序 · 并列第 ${group.rows.find((row) => row.id === tie.players[0]).rank} 名</button>`).join('');
  return `<section class="panel" aria-labelledby="rank-title">
    <div class="panel-heading"><div><h2 id="rank-title">${group.group} 组积分榜</h2><p class="panel-subtitle">${group.complete ? '小组赛已结束' : `已录入 ${group.matchIds.filter((id) => view.tournament.games[id].result).length} / ${group.matchIds.filter((id) => !view.tournament.games[id].cancelled).length} 场`}</p></div>
      ${refereePage ? `<button type="button" class="button-plain button-small" data-withdraw="${group.key}">退赛登记</button>` : ''}</div>
    ${tbody ? `<div class="table-wrap"><table class="standings"><thead><tr><th scope="col">排名</th><th scope="col">选手 / 组合</th><th scope="col">已赛</th><th scope="col">胜</th><th scope="col">负</th><th scope="col">弃权</th><th scope="col">积分</th></tr></thead><tbody>${tbody}</tbody></table></div>` : '<p class="empty">本组无有效参赛选手。</p>'}
    <div class="panel-foot"><span>胜 2 分 · 负 1 分 · 弃权 0 分</span><span>前 ${qualifier} 名出线</span>
    ${group.ties.length ? `<p class="tie-warning">同分排名待裁判长确认</p>${refereePage ? tieActions : ''}` : ''}</div>
  </section>`;
}

function gameRow(match, showGroup) {
  const result = match.result;
  const status = match.cancelled ? '已取消' : result?.kind === 'forfeit' ? '弃权' : result ? '已结束' : '未录入';
  const statusClass = result?.kind === 'forfeit' ? 'forfeit' : result ? 'done' : '';
  const sides = match.teams.map((id, index) => {
    const name = id ? participant(id) : slotName(match.slots[index]);
    const score = result?.scores.map((game) => game[index]).join(' / ');
    return `<span class="team${result?.winner === index ? ' is-winner' : ''}">${escape(name)}</span><span class="score-value">${score ?? '—'}</span>`;
  }).join('');
  const canEdit = refereePage && view.referee && !match.cancelled && !match.autoResult && match.teams.every(Boolean);
  return `<li class="match-row">
    <div><div class="match-time">${formatTime(match.start)}</div><div class="match-meta">${match.court} 号场${showGroup && match.group ? ` · ${match.group} 组` : ''}</div>${refereePage ? `<div class="match-id">${escape(match.id)}</div>` : ''}</div>
    <div class="match-teams">${sides}</div>
    <div class="match-status">${canEdit ? `<button type="button" class="${result ? 'button-plain' : 'button'} button-small" data-match="${escape(match.id)}" aria-label="${result ? '更正' : '录分'} ${escape(match.id)}">${result ? '更正' : '录分'}</button>${result?.kind === 'forfeit' ? '<span class="status forfeit">弃权</span>' : ''}` : `<span class="status ${statusClass}">${status}</span>`}</div>
  </li>`;
}

function schedulePanel(group) {
  const bracket = selection.group === 'bracket';
  const allGroups = selection.group === 'all';
  const matches = Object.values(view.tournament.games).filter((match) => match.event === selection.event &&
    (bracket ? !match.group : allGroups ? match.group : match.group === group?.group) &&
    (!selection.court || String(match.court) === selection.court))
    .sort((a, b) => a.start.localeCompare(b.start) || a.court - b.court);
  const stages = new Map();
  if (bracket) {
    for (const match of matches) {
      const stage = (match.stage.includes('决赛') || match.stage.includes('三四名')) && match.stage !== '半决赛' ? '决赛及三四名赛' : match.stage;
      if (!stages.has(stage)) stages.set(stage, []);
      stages.get(stage).push(match);
    }
  }
  const matchList = (items) => `<ul class="match-list">${items.map((match) => gameRow(match, allGroups)).join('')}</ul>`;
  const body = matches.length === 0 ? '<p class="empty">该场地暂无符合筛选条件的比赛。</p>' : bracket
    ? [...stages].map(([title, items]) => `<h3 class="stage-title">${escape(title)}</h3>${matchList(items)}`).join('')
    : matchList(matches);
  return `<section class="panel schedule" aria-labelledby="schedule-title">
    <div class="panel-heading"><div><h2 id="schedule-title">${bracket ? '淘汰赛' : allGroups ? '全部小组赛' : `${group.group} 组赛程`}</h2>
    <p class="panel-subtitle">${bracket ? '15 分三局两胜' : '15 分一局定胜负'} · 21 分封顶</p></div><span class="status">${matches.length} 场</span></div>${body}</section>`;
}

function filterUrl(path = location.pathname) {
  const filters = new URLSearchParams({ event: selection.event, group: selection.group });
  return `${path}?${filters}`;
}

function render(keepFocus = false) {
  const focused = keepFocus ? document.activeElement : null;
  const ref = refereePage ? ' aria-current="page"' : '';
  const player = refereePage ? '' : ' aria-current="page"';
  nav.innerHTML = `<a class="nav-item" href="${escape(filterUrl(playerPath))}"${player}>选手查询</a><a class="nav-item" href="${escape(filterUrl(refereePath))}"${ref}>裁判录分</a>`;
  if (refereePage && !view.referee) {
    main.innerHTML = `${hero()}<section class="panel login-panel" aria-labelledby="login-title"><h2 id="login-title">裁判登录</h2>
      <form id="login"><label class="field">裁判口令<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,12}" maxlength="12" autocomplete="current-password" required></label>
      <p class="form-error" role="alert"></p><button class="button" type="submit">进入录分</button></form></section>`;
    return;
  }
  const groups = activeGroups();
  if (!groups.some(({ group }) => group === selection.group) && selection.group !== 'bracket' && !(refereePage && selection.group === 'all')) selection.group = groups[0].group;
  const group = groups.find(({ group }) => group === selection.group);
  main.innerHTML = `${hero()}${filters(groups)}<div class="${group ? 'board' : 'board-wide'}${refereePage ? ' ref-board' : ''}">${group ? standings(group) : ''}${schedulePanel(group)}</div>`;
  if (focused?.dataset.event) main.querySelector(`[data-event="${focused.dataset.event}"]`)?.focus();
  if (focused?.dataset.group) main.querySelector(`[data-group="${focused.dataset.group}"]`)?.focus();
  if (focused?.id === 'court-filter') main.querySelector('#court-filter')?.focus();
}

function openDialog(title, meta, fields, submitLabel, retract = false) {
  dialog.innerHTML = `<div class="dialog-top"><div><h2 id="dialog-title">${title}</h2><p class="panel-subtitle">${meta}</p></div>
    <button class="dialog-close" type="button" data-close aria-label="关闭">×</button></div><form class="dialog-form">
    ${fields}<p class="form-error" role="alert"></p><div class="dialog-actions">
    ${retract ? '<button type="button" class="button-plain button-danger" data-retract>撤回比分</button>' : ''}
    <button type="button" class="button-plain" data-close>取消</button><button type="submit" class="button">${submitLabel}</button></div></form>`;
  const form = dialog.querySelector('form');
  dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => dialog.close()));
  dialog.showModal();
  return form;
}

async function save(form, action, data, button, success) {
  button.disabled = true;
  const alert = form.querySelector('.form-error');
  alert.textContent = '';
  try {
    const next = await api(action, data);
    view = { ...view, ...next };
    const refocus = document.activeElement?.closest('dialog') && data.id;
    dialog.close();
    render();
    if (refocus && action === 'result') {
      main.querySelector(`[data-match="${CSS.escape(refocus)}"]`)?.focus();
    }
    showNotice(success);
  } catch (error) {
    alert.textContent = error.message;
    if (error.status === 409) {
      await load().catch(() => {});
      form.querySelectorAll('button[type="submit"], [data-retract]').forEach((item) => { item.disabled = true; });
      return;
    }
    if (error.status === 401) {
      dialog.close();
      await load().catch(() => {});
      showNotice(error.message);
    }
  }
  button.disabled = false;
}

function scoreDialog(id) {
  const { revision, tournament } = view;
  const match = tournament.games[id];
  const names = match.teams.map((team) => escape(participant(team)));
  const existing = match.result;
  const version = JSON.stringify([match.teams, existing, Boolean(match.cancelled)]);
  const rows = Array.from({ length: match.group ? 1 : 3 }, (_, i) => `<span>第 ${i + 1} 局</span>${names.map((name, side) =>
    `<label class="field"><input type="number" min="0" max="21" step="1" inputmode="numeric" name="score-${i}-${side}" aria-label="${name}第 ${i + 1} 局比分" value="${existing?.kind === 'played' ? existing.scores[i]?.[side] ?? '' : ''}"></label>`).join('')}`).join('');
  const form = openDialog(existing ? '更正比分' : '录入比分', `${escape(match.id)} · ${formatTime(match.start)} · ${match.court} 号场`, `
    <label class="field">比赛结果<select name="kind"><option value="played">正常完赛</option>
    ${names.map((name, side) => `<option value="${side}" ${existing?.kind === 'forfeit' && existing.winner === 1 - side ? 'selected' : ''}>${name} 弃权</option>`).join('')}</select></label>
    <div class="score-grid"><span></span>${names.map((name) => `<strong>${name}</strong>`).join('')}${rows}</div>
    <p class="panel-subtitle">${match.group ? '小组赛填一局。' : '两局已决出胜负时，第三局留空。'} 请在双方签字确认后发布。</p>`, '发布赛果', Boolean(existing));
  const kind = form.elements.kind;
  function updateFields() {
    const played = kind.value === 'played';
    form.querySelector('.score-grid').hidden = !played;
    form.querySelectorAll('input').forEach((input) => { input.disabled = !played; });
  }
  kind.addEventListener('change', updateFields);
  updateFields();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const cells = Array.from({ length: match.group ? 1 : 3 }, (_, i) => [0, 1].map((side) => form.elements[`score-${i}-${side}`].value));
    while (cells.at(-1)?.every((cell) => cell === '')) cells.pop();
    const result = kind.value === 'played'
      ? { kind: 'played', scores: cells.map((row) => row.map((cell) => cell === '' ? null : Number(cell))) }
      : { kind: 'forfeit', loser: Number(kind.value) };
    void save(form, 'result', { revision, version, id, result }, event.submitter, '比分已发布');
  });
  form.querySelector('[data-retract]')?.addEventListener('click', (event) => {
    const button = event.currentTarget;
    if (button.textContent !== '确认撤回') { button.textContent = '确认撤回'; return; }
    void save(form, 'result', { revision, version, id, result: null }, button, '比分已撤回');
  });
}

function drawDialog(key) {
  const { revision, tournament } = view;
  const tie = Object.values(tournament.groups).flatMap((group) => group.ties).find((item) => item.key === key);
  const form = openDialog('录入抽签顺序', '按裁判长组织的抽签结果，从前到后选择选手。', tie.players.map((_, i) =>
    `<label class="field">抽签第 ${i + 1} 位<select name="draw-${i}" required><option value="">选择选手</option>${tie.players.map((id) =>
      `<option value="${escape(id)}">${escape(participant(id))}</option>`).join('')}</select></label>`).join(''), '保存抽签结果');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const order = tie.players.map((_, i) => form.elements[`draw-${i}`].value);
    void save(form, 'draw', { revision, key, order }, event.submitter, '抽签结果已保存');
  });
}

function withdrawalDialog(key) {
  const { revision, tournament } = view;
  const group = tournament.groups[key];
  const form = openDialog('退赛登记', `${events[group.event].name} · ${group.group} 组`, `
    <label class="field">选手 / 组合<select name="entrant" required><option value="">选择选手</option>${group.players.map((id) =>
      `<option value="${escape(id)}">${escape(participant(id))}</option>`).join('')}</select></label>
    <label class="field">参赛状态<select name="status"><option value="">正常参赛</option><option value="before">小组赛前退赛</option><option value="during">小组赛中途退赛</option></select></label>
    <p class="panel-subtitle">赛前退赛取消该选手全部小组场次。中途退赛保留已发布成绩，其余场次按弃权处理。</p>`, '保存退赛登记');
  form.elements.entrant.addEventListener('change', () => {
    form.elements.status.value = tournament.withdrawals[form.elements.entrant.value] ?? '';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void save(form, 'withdrawal', { revision, id: form.elements.entrant.value, status: form.elements.status.value || null }, event.submitter, '参赛状态已更新');
  });
}

function updateFilters() {
  history.replaceState(null, '', filterUrl());
  render(true);
}

main.addEventListener('click', async (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const actions = button.dataset;
  if (actions.action === 'retry') return load().catch(() => showNotice('暂时无法连接，请稍后重试。'));
  if (actions.action === 'logout') {
    try { await api('logout', {}); await load(); }
    catch (error) { showNotice(error.message); }
  }
  if (actions.event) {
    selection.event = actions.event;
    if (!['all', 'bracket'].includes(selection.group)) selection.group = 'A';
    updateFilters();
  }
  if (actions.group) { selection.group = actions.group; updateFilters(); }
  if (actions.match) scoreDialog(actions.match);
  if (actions.draw) drawDialog(actions.draw);
  if (actions.withdraw) withdrawalDialog(actions.withdraw);
});

main.addEventListener('change', (event) => {
  if (event.target.id === 'court-filter') { selection.court = event.target.value; updateFilters(); }
});

main.addEventListener('submit', async (event) => {
  if (event.target.id !== 'login') return;
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  try {
    await api('login', { pin: event.target.elements.pin.value });
    await load();
    showNotice('已进入裁判录分');
  } catch (error) {
    event.target.querySelector('.form-error').textContent = error.message;
    button.disabled = false;
  }
});

load().catch(() => {
  main.innerHTML = '<div class="loading"><p>暂时无法加载赛程。</p><button class="button" data-action="retry">重新加载</button></div>';
});
setInterval(() => {
  if (!document.hidden && !dialog.open && view && (view.referee || !refereePage)) void load().catch(() => {});
}, 8000);
