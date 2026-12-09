'use strict';

(function () {
  const SERVER_OFFLINE_MSG =
    'Không kết nối được bảng điều khiển. Chạy lại lệnh node tools/attack-demo/server.js.';

  const VERDICT_META = {
    blocked: { label: 'Đã chặn', className: 'verdict-safe' },
    rejected: { label: 'Bị từ chối', className: 'verdict-safe' },
    limited: { label: 'Bị giới hạn', className: 'verdict-safe' },
    passed: { label: 'Đi qua', className: 'verdict-passed' },
    error: { label: 'Lỗi', className: 'verdict-error' },
  };

  const els = {
    targetList: document.getElementById('target-list'),
    modeBadge: document.getElementById('mode-badge'),
    refreshModeBtn: document.getElementById('refresh-mode-btn'),
    connectionBanner: document.getElementById('connection-banner'),
    scenarioList: document.getElementById('scenario-list'),
    scenarioTitle: document.getElementById('scenario-title'),
    scenarioSummary: document.getElementById('scenario-summary'),
    runBtn: document.getElementById('run-btn'),
    runError: document.getElementById('run-error'),
    ratelimitPanel: document.getElementById('ratelimit-panel'),
    ratelimitGrid: document.getElementById('ratelimit-grid'),
    ratelimitNote: document.getElementById('ratelimit-note'),
    clickjackingPanel: document.getElementById('clickjacking-panel'),
    clickjackingFrameBox: document.getElementById('clickjacking-frame-box'),
    runSummary: document.getElementById('run-summary'),
    stepsList: document.getElementById('steps-list'),
  };

  const state = {
    targets: [],
    scenarios: [],
    selectedTargetId: 'live',
    selectedScenarioId: null,
    isRunning: false,
    first429StepIndex: null,
  };

  function showConnectionError(message) {
    els.connectionBanner.textContent = message || SERVER_OFFLINE_MSG;
    els.connectionBanner.hidden = false;
  }

  function clearConnectionError() {
    els.connectionBanner.textContent = '';
    els.connectionBanner.hidden = true;
  }

  function showRunError(message) {
    els.runError.textContent = message;
    els.runError.hidden = false;
  }

  function clearRunError() {
    els.runError.textContent = '';
    els.runError.hidden = true;
  }

  function getSelectedTarget() {
    return state.targets.find((t) => t.id === state.selectedTargetId) || null;
  }

  function getSelectedScenario() {
    return state.scenarios.find((s) => s.id === state.selectedScenarioId) || null;
  }

  function updateModeBadge(mode) {
    els.modeBadge.className = 'mode-badge';
    if (mode === 'IDS') {
      els.modeBadge.textContent = 'Chế độ của web: IDS (chỉ phát hiện)';
      els.modeBadge.classList.add('mode-ids');
    } else if (mode === 'IPS') {
      els.modeBadge.textContent = 'Chế độ của web: IPS (phát hiện và chặn)';
      els.modeBadge.classList.add('mode-ips');
    } else {
      els.modeBadge.textContent = 'Chế độ của web: không đọc được';
      els.modeBadge.classList.add('mode-unknown');
    }
  }

  async function fetchJson(url) {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      let msg = `HTTP ${response.status}`;
      try {
        const errData = await response.json();
        if (errData && errData.message) msg = errData.message;
      } catch {
        // Ignore JSON parse error
      }
      const err = new Error(msg);
      err.status = response.status;
      throw err;
    }
    return response.json();
  }

  async function refreshMode() {
    if (!state.selectedTargetId) return;
    try {
      const data = await fetchJson(`/api/mode?target=${encodeURIComponent(state.selectedTargetId)}`);
      clearConnectionError();
      updateModeBadge(data.mode);
    } catch (err) {
      if (!err.status) {
        showConnectionError(SERVER_OFFLINE_MSG);
      }
      updateModeBadge(null);
    }
  }

  function renderTargets() {
    els.targetList.replaceChildren();
    for (const target of state.targets) {
      const label = document.createElement('label');
      label.className = 'target-option';

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'target';
      radio.value = target.id;
      radio.checked = target.id === state.selectedTargetId;
      radio.disabled = state.isRunning;

      radio.addEventListener('change', () => {
        if (!radio.checked || state.isRunning) return;
        state.selectedTargetId = target.id;
        renderScenarios();
        refreshMode();
      });

      const text = document.createElement('span');
      text.textContent = target.label;

      label.appendChild(radio);
      label.appendChild(text);
      els.targetList.appendChild(label);
    }
  }

  function renderScenarios() {
    els.scenarioList.replaceChildren();
    const isLocal = state.selectedTargetId === 'local';

    for (const scenario of state.scenarios) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scenario-item';
      if (scenario.id === state.selectedScenarioId) {
        btn.classList.add('is-active');
      }
      if (scenario.liveOnly && isLocal) {
        btn.classList.add('is-dimmed');
      }

      const top = document.createElement('div');
      top.className = 'scenario-item-top';

      const title = document.createElement('span');
      title.className = 'scenario-item-title';
      title.textContent = scenario.title;
      top.appendChild(title);

      if (scenario.liveOnly && isLocal) {
        const note = document.createElement('span');
        note.className = 'scenario-live-note';
        note.textContent = 'Chỉ với web thật';
        top.appendChild(note);
      }

      const summary = document.createElement('span');
      summary.className = 'scenario-item-summary';
      summary.textContent = scenario.summary;

      btn.appendChild(top);
      btn.appendChild(summary);

      btn.addEventListener('click', () => {
        if (state.isRunning) return;
        selectScenario(scenario.id);
      });

      els.scenarioList.appendChild(btn);
    }
  }

  function clearResults() {
    clearRunError();
    els.stepsList.replaceChildren();
    els.runSummary.textContent = '';
    els.runSummary.hidden = true;
    els.ratelimitGrid.replaceChildren();
    els.ratelimitNote.textContent = '';
    els.ratelimitNote.hidden = true;
    els.ratelimitPanel.hidden = true;
    els.clickjackingFrameBox.replaceChildren();
    els.clickjackingPanel.hidden = true;
    state.first429StepIndex = null;
  }

  function selectScenario(scenarioId) {
    state.selectedScenarioId = scenarioId;
    const scenario = getSelectedScenario();
    if (scenario) {
      els.scenarioTitle.textContent = scenario.title;
      els.scenarioSummary.textContent = scenario.summary;
      els.runBtn.disabled = state.isRunning;
    } else {
      els.scenarioTitle.textContent = 'Chọn một kịch bản';
      els.scenarioSummary.textContent = '';
      els.runBtn.disabled = true;
    }
    clearResults();
    renderScenarios();
  }

  function setRunningState(running) {
    state.isRunning = running;
    els.runBtn.disabled = running || !state.selectedScenarioId;
    els.runBtn.textContent = running ? 'Đang tấn công...' : 'Chạy tấn công';
    els.refreshModeBtn.disabled = running;
    const radios = els.targetList.querySelectorAll('input[type="radio"]');
    for (const r of radios) {
      r.disabled = running;
    }
  }

  function truncateText(text, maxLen) {
    const str = String(text ?? '');
    if (str.length <= maxLen) return str;
    return `${str.slice(0, maxLen)}...`;
  }

  function formatHeadersMap(headersObj) {
    if (!headersObj || typeof headersObj !== 'object') return '(không có)';
    const entries = Object.entries(headersObj);
    if (entries.length === 0) return '(không có)';
    return entries.map(([k, v]) => `${k}: ${v}`).join('\n');
  }

  function buildHeaderChecksTable(headerChecks) {
    const wrap = document.createElement('div');
    wrap.className = 'header-checks-wrap';

    const table = document.createElement('table');
    table.className = 'header-checks-table';

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (const heading of ['Header', 'Trạng thái', 'Giá trị']) {
      const th = document.createElement('th');
      th.textContent = heading;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const item of headerChecks) {
      const tr = document.createElement('tr');

      const nameTd = document.createElement('td');
      nameTd.className = 'mono-cell';
      nameTd.textContent = item.name;

      const statusTd = document.createElement('td');
      statusTd.className = item.present ? 'header-check-present' : 'header-check-missing';
      statusTd.textContent = item.present ? 'Có' : 'Thiếu';

      const valTd = document.createElement('td');
      valTd.className = 'mono-cell';
      valTd.textContent = item.present ? truncateText(item.value, 160) : '—';

      tr.appendChild(nameTd);
      tr.appendChild(statusTd);
      tr.appendChild(valTd);
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function addDetailBlock(container, title, content) {
    const block = document.createElement('div');
    const heading = document.createElement('p');
    heading.className = 'detail-block-title';
    heading.textContent = title;
    const pre = document.createElement('pre');
    pre.className = 'detail-pre';
    pre.textContent = content;
    block.appendChild(heading);
    block.appendChild(pre);
    container.appendChild(block);
  }

  function renderStepCard(step) {
    const card = document.createElement('article');
    card.className = 'step-card';

    // Dòng 1: số thứ tự, huy hiệu phương thức, đường dẫn, nhãn kết quả
    const row1 = document.createElement('div');
    row1.className = 'step-row-1';

    const reqGroup = document.createElement('div');
    reqGroup.className = 'step-req-group';

    const indexSpan = document.createElement('span');
    indexSpan.className = 'step-index';
    indexSpan.textContent = `#${step.index}`;

    const methodSpan = document.createElement('span');
    methodSpan.className = 'method-badge';
    methodSpan.textContent = step.request?.method || 'GET';

    const pathSpan = document.createElement('span');
    pathSpan.className = 'step-path';
    const fullPath = step.request?.path || '';
    pathSpan.textContent = fullPath;
    pathSpan.title = fullPath;

    reqGroup.appendChild(indexSpan);
    reqGroup.appendChild(methodSpan);
    reqGroup.appendChild(pathSpan);

    const verdictInfo = VERDICT_META[step.verdict] || VERDICT_META.error;
    const verdictSpan = document.createElement('span');
    verdictSpan.className = `verdict-badge ${verdictInfo.className}`;
    verdictSpan.textContent = verdictInfo.label;

    row1.appendChild(reqGroup);
    row1.appendChild(verdictSpan);
    card.appendChild(row1);

    // Dòng 2: chip lớp bảo vệ, mã HTTP, code, thời gian, Retry-After
    const row2 = document.createElement('div');
    row2.className = 'step-row-2';

    const layerChip = document.createElement('span');
    layerChip.className = 'layer-chip';
    layerChip.textContent = step.layer || '';
    row2.appendChild(layerChip);

    if (step.response?.status !== null && step.response?.status !== undefined) {
      const statusPill = document.createElement('span');
      statusPill.className = 'meta-pill';
      statusPill.textContent = `HTTP ${step.response.status}`;
      row2.appendChild(statusPill);
    }

    if (step.response?.code) {
      const codePill = document.createElement('span');
      codePill.className = 'meta-pill';
      codePill.textContent = step.response.code;
      row2.appendChild(codePill);
    }

    const msPill = document.createElement('span');
    msPill.className = 'meta-pill';
    msPill.textContent = `${step.response?.ms ?? 0} ms`;
    row2.appendChild(msPill);

    if (step.response?.retryAfter !== null && step.response?.retryAfter !== undefined && step.response.retryAfter !== '') {
      const retryPill = document.createElement('span');
      retryPill.className = 'retry-pill';
      retryPill.textContent = `Chờ ${step.response.retryAfter} giây`;
      row2.appendChild(retryPill);
    }

    card.appendChild(row2);

    // Dòng 3: lời giải thích
    const explainP = document.createElement('p');
    explainP.className = 'step-explain';
    explainP.textContent = step.explain || '';
    card.appendChild(explainP);

    if (step.extra && Array.isArray(step.extra.headerChecks)) {
      card.appendChild(buildHeaderChecksTable(step.extra.headerChecks));
    }

    // Nút Chi tiết
    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'step-actions';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'details-toggle';
    toggleBtn.textContent = 'Chi tiết';
    toggleBtn.setAttribute('aria-expanded', 'false');
    actionsDiv.appendChild(toggleBtn);
    card.appendChild(actionsDiv);

    const detailsDiv = document.createElement('div');
    detailsDiv.className = 'step-details';
    detailsDiv.hidden = true;

    addDetailBlock(detailsDiv, 'Header đã gửi', formatHeadersMap(step.request?.headers));
    if (step.request && step.request.body !== undefined) {
      addDetailBlock(detailsDiv, 'Body đã gửi', String(step.request.body));
    }
    addDetailBlock(
      detailsDiv,
      'Thông điệp máy chủ (message)',
      step.response?.message ? String(step.response.message) : '(không có)',
    );
    if (step.response?.headers && Object.keys(step.response.headers).length > 0) {
      addDetailBlock(detailsDiv, 'Header phản hồi', formatHeadersMap(step.response.headers));
    }

    toggleBtn.addEventListener('click', () => {
      const nextOpen = detailsDiv.hidden;
      detailsDiv.hidden = !nextOpen;
      toggleBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    });

    card.appendChild(detailsDiv);
    els.stepsList.appendChild(card);
  }

  function handleRateLimitStep(step) {
    els.ratelimitPanel.hidden = false;
    const status = step.response?.status;
    const cell = document.createElement('span');
    cell.className = 'rl-cell';
    if (status === 429) {
      cell.classList.add('rl-cell-429');
    } else if (status >= 200 && status < 300) {
      cell.classList.add('rl-cell-200');
    } else {
      cell.classList.add('rl-cell-other');
    }
    cell.textContent = String(step.index);
    cell.title = `#${step.index}: HTTP ${status ?? 'ERR'}`;
    els.ratelimitGrid.appendChild(cell);

    if (status === 429 && state.first429StepIndex === null) {
      state.first429StepIndex = step.index;
      els.ratelimitNote.textContent = `Yêu cầu thứ ${step.index} bắt đầu bị giới hạn`;
      els.ratelimitNote.hidden = false;
    }
  }

  function renderClickjackingFrame(target) {
    if (!target) return;
    els.clickjackingPanel.hidden = false;
    els.clickjackingFrameBox.replaceChildren();
    const iframe = document.createElement('iframe');
    iframe.className = 'clickjacking-iframe';
    iframe.src = target.base;
    iframe.title = `Khung thử nhúng ${target.base}`;
    els.clickjackingFrameBox.appendChild(iframe);
  }

  function renderRunSummary(summary) {
    els.runSummary.textContent =
      `${summary.total} yêu cầu: ${summary.blocked} bị chặn, ${summary.limited} bị giới hạn, ${summary.rejected} bị từ chối, ${summary.passed} đi qua, ${summary.errors} lỗi.`;
    els.runSummary.hidden = false;
  }

  function processSseBlock(rawBlock, scenarioId, target) {
    const lines = rawBlock.split(/\r?\n/);
    let eventName = 'message';
    const dataLines = [];

    for (const line of lines) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) return;
    const payload = JSON.parse(dataLines.join('\n'));

    if (eventName === 'step') {
      renderStepCard(payload);
      if (scenarioId === 'ratelimit') {
        handleRateLimitStep(payload);
      } else if (scenarioId === 'clickjacking' && payload.index === 1) {
        renderClickjackingFrame(target);
      }
    } else if (eventName === 'done') {
      renderRunSummary(payload);
    } else if (eventName === 'failed') {
      showRunError(payload.message || 'Lỗi khi chạy kịch bản.');
    }
  }

  async function runSelectedScenario() {
    if (state.isRunning || !state.selectedScenarioId || !state.selectedTargetId) return;

    const scenarioId = state.selectedScenarioId;
    const target = getSelectedTarget();

    clearResults();
    clearConnectionError();
    setRunningState(true);

    try {
      const url = `/api/run?scenario=${encodeURIComponent(scenarioId)}&target=${encodeURIComponent(state.selectedTargetId)}`;
      const response = await fetch(url, { cache: 'no-store' });

      if (!response.ok) {
        let msg = `Không chạy được kịch bản (HTTP ${response.status}).`;
        try {
          const errJson = await response.json();
          if (errJson && errJson.message) msg = errJson.message;
        } catch {
          // Ignore JSON parse error
        }
        showRunError(msg);
        return;
      }

      if (!response.body) {
        showRunError('Trình duyệt không hỗ trợ đọc luồng phản hồi.');
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (value) {
          buffer += decoder.decode(value, { stream: !done });
          let sepIdx = buffer.indexOf('\n\n');
          while (sepIdx !== -1) {
            const block = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            if (block.trim()) {
              processSseBlock(block, scenarioId, target);
            }
            sepIdx = buffer.indexOf('\n\n');
          }
        }
        if (done) {
          if (buffer.trim()) {
            processSseBlock(buffer, scenarioId, target);
          }
          break;
        }
      }
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        showConnectionError(SERVER_OFFLINE_MSG);
      }
    } finally {
      setRunningState(false);
      await refreshMode();
    }
  }

  async function init() {
    els.refreshModeBtn.addEventListener('click', () => {
      refreshMode();
    });

    els.runBtn.addEventListener('click', () => {
      runSelectedScenario();
    });

    try {
      const [targets, scenarios] = await Promise.all([
        fetchJson('/api/targets'),
        fetchJson('/api/scenarios'),
      ]);
      clearConnectionError();
      state.targets = targets;
      state.scenarios = scenarios;
      if (targets.length > 0 && !targets.some((t) => t.id === state.selectedTargetId)) {
        state.selectedTargetId = targets[0].id;
      }
      renderTargets();
      if (scenarios.length > 0) {
        selectScenario(scenarios[0].id);
      } else {
        renderScenarios();
      }
      await refreshMode();
    } catch {
      showConnectionError(SERVER_OFFLINE_MSG);
    }
  }

  init();
})();
