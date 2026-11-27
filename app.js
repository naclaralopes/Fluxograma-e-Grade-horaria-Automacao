/* ==========================================================================
   Fluxograma GAUT — Interactive Curriculum Flowchart & Schedule Planner
   Dados carregados de dados.js (window.DADOS_CURSO)
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.DADOS_CURSO;
  if (!DATA) {
    document.body.innerHTML =
      '<div style="padding:32px;font-family:sans-serif;"><h2>Erro ao carregar dados.js</h2><p>Verifique se o arquivo <b>dados.js</b> está na mesma pasta que <b>index.html</b>.</p></div>';
    return;
  }

  const STORAGE_KEY = "fluxograma_gaut_2017_2_v1";
  const STATUS_CYCLE = ["A Fazer", "Já Paguei", "Cursando"];

  // ==================== INDEXES & GRAPH ====================
  const discByCode = new Map();
  const turmasByCode = new Map();
  const turmaById = new Map();
  const prereqMap = new Map(); // code -> [prereqCodes]
  const depMap = new Map();    // code -> [dependentCodes]

  DATA.disciplinas.forEach((d) => {
    discByCode.set(d.codigo, d);
    turmasByCode.set(d.codigo, []);
    prereqMap.set(d.codigo, [...(d.preRequisitosCodigos || [])]);
    depMap.set(d.codigo, []);
  });

  DATA.disciplinas.forEach((d) => {
    (d.preRequisitosCodigos || []).forEach((pre) => {
      if (depMap.has(pre)) {
        depMap.get(pre).push(d.codigo);
      }
    });
  });

  DATA.turmas.forEach((t) => {
    turmaById.set(t.id, t);
    if (turmasByCode.has(t.codigo)) {
      turmasByCode.get(t.codigo).push(t);
    }
  });

  // Sort each subject's turmas so GAUT appears first
  turmasByCode.forEach((list) => {
    list.sort((a, b) => {
      if (a.cursoOferta === "GAUT" && b.cursoOferta !== "GAUT") return -1;
      if (a.cursoOferta !== "GAUT" && b.cursoOferta === "GAUT") return 1;
      return a.cursoOferta.localeCompare(b.cursoOferta) || a.turma.localeCompare(b.turma);
    });
  });

  // Precompute teachers text per subject for search
  const teachersTextByCode = new Map();
  DATA.disciplinas.forEach((d) => {
    const tList = turmasByCode.get(d.codigo) || [];
    teachersTextByCode.set(
      d.codigo,
      tList.map((t) => `${t.docentes} ${t.cursoOferta} ${t.turma}`).join(" ").toLowerCase()
    );
  });

  // ==================== STATE ====================
  let state = loadState();
  let ui = {
    activeView: "fluxograma",
    fluxSearch: "",
    fluxFilter: "all",
    hoveredCode: null,
    drawerCode: null,
    turmaSearch: "",
    turmaPeriodo: "",
    turmaTipo: "",
    turmaCurso: "",
    turmaTurno: "",
    turmaConflito: "",
    turmaElegibilidade: "",
  };

  function defaultState() {
    const statuses = {};
    DATA.disciplinas.forEach((d) => {
      statuses[d.codigo] = d.statusInicial || "A Fazer";
    });
    const selectedTurmas = DATA.turmas.filter((t) => t.pegarInicial).map((t) => t.id);
    return {
      statuses,
      selectedTurmas,
      theme: "light",
      arrowMode: "focus",
      compact: false,
      quickMode: false,
    };
  }

  function loadState() {
    const base = defaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (parsed.statuses && typeof parsed.statuses === "object") {
        Object.keys(base.statuses).forEach((code) => {
          const v = parsed.statuses[code];
          if (STATUS_CYCLE.includes(v)) base.statuses[code] = v;
        });
      }
      if (Array.isArray(parsed.selectedTurmas)) {
        base.selectedTurmas = parsed.selectedTurmas.filter((id) => turmaById.has(id));
      }
      if (parsed.theme === "dark" || parsed.theme === "light") base.theme = parsed.theme;
      if (["focus", "all", "none"].includes(parsed.arrowMode)) base.arrowMode = parsed.arrowMode;
      if (typeof parsed.compact === "boolean") base.compact = parsed.compact;
      if (typeof parsed.quickMode === "boolean") base.quickMode = parsed.quickMode;
    } catch (_) {
      // ignore storage errors
    }
    return base;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // ignore storage quota errors
    }
  }

  // ==================== GRAPH & ELIGIBILITY HELPERS ====================
  function getStatus(code) {
    return state.statuses[code] || "A Fazer";
  }

  function getPaidCredits() {
    let total = 0;
    DATA.disciplinas.forEach((d) => {
      if (getStatus(d.codigo) === "Já Paguei") total += d.creditos;
    });
    return total;
  }

  function getEligibility(d, paidCredits) {
    const missingCodes = (d.preRequisitosCodigos || []).filter(
      (c) => getStatus(c) !== "Já Paguei"
    );
    const missingCredits =
      d.minCreditos > 0 ? Math.max(0, d.minCreditos - paidCredits) : 0;
    const unlocked = missingCodes.length === 0 && missingCredits === 0;
    return { unlocked, missingCodes, missingCredits };
  }

  function getVisualState(d, paidCredits) {
    const st = getStatus(d.codigo);
    if (st === "Já Paguei") return "pago";
    if (st === "Cursando") return "cursando";
    const { unlocked } = getEligibility(d, paidCredits);
    return unlocked ? "disponivel" : "bloqueada";
  }

  function getAncestors(code) {
    const direct = new Set(prereqMap.get(code) || []);
    const all = new Set();
    const queue = [...direct];
    while (queue.length) {
      const cur = queue.shift();
      if (all.has(cur)) continue;
      all.add(cur);
      (prereqMap.get(cur) || []).forEach((p) => {
        if (!all.has(p)) queue.push(p);
      });
    }
    return { direct, all };
  }

  function getDescendants(code) {
    const direct = new Set(depMap.get(code) || []);
    const all = new Set();
    const queue = [...direct];
    while (queue.length) {
      const cur = queue.shift();
      if (all.has(cur)) continue;
      all.add(cur);
      (depMap.get(cur) || []).forEach((dep) => {
        if (!all.has(dep)) queue.push(dep);
      });
    }
    return { direct, all };
  }

  function getSelectedSlotMap() {
    // slotKey -> [turma, ...]
    const map = new Map();
    state.selectedTurmas.forEach((id) => {
      const t = turmaById.get(id);
      if (!t) return;
      (t.slots || []).forEach((s) => {
        if (!map.has(s)) map.set(s, []);
        map.get(s).push(t);
      });
    });
    return map;
  }

  function getTurmaConflictInfo(turma, slotMap) {
    const isSelected = state.selectedTurmas.includes(turma.id);
    const conflictingSet = new Set();
    (turma.slots || []).forEach((s) => {
      const list = slotMap.get(s) || [];
      list.forEach((other) => {
        if (other.id !== turma.id) {
          conflictingSet.add(other.codigo);
        }
      });
    });
    const conflicts = [...conflictingSet];
    return {
      isSelected,
      hasConflict: conflicts.length > 0,
      conflicts,
    };
  }

  function getSelectedBySubjectCode() {
    const set = new Set();
    state.selectedTurmas.forEach((id) => {
      const t = turmaById.get(id);
      if (t) set.add(t.codigo);
    });
    return set;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function subjectHue(code) {
    let h = 0;
    for (let i = 0; i < code.length; i++) {
      h = (h * 31 + code.charCodeAt(i)) % 360;
    }
    return h;
  }

  // ==================== TOAST ====================
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  // ==================== MUTATIONS ====================
  function setSubjectStatus(code, newStatus, silent = false) {
    if (!discByCode.has(code) || !STATUS_CYCLE.includes(newStatus)) return;
    state.statuses[code] = newStatus;
    saveState();
    renderAll();
    if (!silent) {
      const d = discByCode.get(code);
      showToast(`${d.codigo} marcada como "${newStatus}"`);
    }
  }

  function cycleSubjectStatus(code) {
    const cur = getStatus(code);
    const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(cur) + 1) % STATUS_CYCLE.length];
    setSubjectStatus(code, next);
  }

  function togglePeriodPaid(periodoNum) {
    const list = DATA.disciplinas.filter(
      (d) => d.tipo === "Obrigatória" && d.periodoNum === periodoNum
    );
    const allPaid = list.every((d) => getStatus(d.codigo) === "Já Paguei");
    const target = allPaid ? "A Fazer" : "Já Paguei";
    list.forEach((d) => {
      state.statuses[d.codigo] = target;
    });
    saveState();
    renderAll();
    showToast(
      allPaid
        ? `${periodoNum}º Período desmarcado (A Fazer)`
        : `${periodoNum}º Período marcado como Já Paguei!`
    );
  }

  function markUpToPeriod(maxPeriodo) {
    DATA.disciplinas.forEach((d) => {
      if (d.tipo === "Obrigatória" && d.periodoNum <= maxPeriodo) {
        state.statuses[d.codigo] = "Já Paguei";
      }
    });
    saveState();
    renderAll();
    showToast(`Obrigatórias do 1º ao ${maxPeriodo}º período marcadas como Já Paguei!`);
  }

  function toggleTurmaSelection(turmaId) {
    const t = turmaById.get(turmaId);
    if (!t) return;
    const idx = state.selectedTurmas.indexOf(turmaId);
    if (idx >= 0) {
      state.selectedTurmas.splice(idx, 1);
      saveState();
      renderAll();
      showToast(`Removida da grade: ${t.codigo} (${t.cursoOferta} • ${t.turma})`);
      return;
    }

    // Check if another turma of the same discipline is already selected; replace cleanly
    const sameSubjIdx = state.selectedTurmas.findIndex((id) => {
      const other = turmaById.get(id);
      return other && other.codigo === t.codigo;
    });
    let replaced = false;
    if (sameSubjIdx >= 0) {
      state.selectedTurmas.splice(sameSubjIdx, 1);
      replaced = true;
    }

    state.selectedTurmas.push(turmaId);
    saveState();
    renderAll();
    showToast(
      replaced
        ? `Turma trocada: ${t.codigo} → ${t.cursoOferta} (${t.turma})`
        : `Adicionada à grade: ${t.codigo} (${t.cursoOferta} • ${t.turma})`
    );
  }

  function clearFlowchartSelections() {
    const markedCount = DATA.disciplinas.filter(
      (d) => getStatus(d.codigo) !== "A Fazer"
    ).length;
    if (markedCount === 0) {
      showToast("Nenhuma matéria está marcada no fluxograma.");
      return;
    }
    if (
      !confirm(
        `Deseja limpar todas as ${markedCount} matéria(s) marcada(s) no fluxograma e voltar todas para "A Fazer"?`
      )
    ) {
      return;
    }
    DATA.disciplinas.forEach((d) => {
      state.statuses[d.codigo] = "A Fazer";
    });
    saveState();
    renderAll();
    showToast("Todas as seleções do fluxograma foram limpas.");
  }

  function clearGrade() {
    if (state.selectedTurmas.length === 0) return;
    if (!confirm("Deseja remover todas as turmas selecionadas da sua Grade 2026.2?")) return;
    state.selectedTurmas = [];
    saveState();
    renderAll();
    showToast("Grade 2026.2 limpa.");
  }

  function resetAllProgress() {
    if (
      !confirm(
        "Tem certeza que deseja resetar TODO o seu progresso (matérias pagas e grade selecionada)?"
      )
    ) {
      return;
    }
    const theme = state.theme;
    state = defaultState();
    state.theme = theme;
    saveState();
    renderAll();
    showToast("Progresso resetado para o estado inicial da planilha.");
  }

  // ==================== HEADER & KPIs ====================
  function renderHeader() {
    let obrigPagas = 0;
    let credPagos = 0;
    let optHorasPagas = 0;

    DATA.disciplinas.forEach((d) => {
      if (getStatus(d.codigo) === "Já Paguei") {
        credPagos += d.creditos;
        if (d.tipo === "Obrigatória") obrigPagas++;
        else optHorasPagas += d.ch;
      }
    });

    const pct = Math.round((obrigPagas / DATA.meta.totalObrigatorias) * 100);
    document.getElementById("kpi-obrig").textContent = `${obrigPagas} / ${DATA.meta.totalObrigatorias} (${pct}%)`;
    document.getElementById("kpi-cred").textContent = `${credPagos} cr`;
    document.getElementById("kpi-opt").textContent = `${optHorasPagas} / ${DATA.meta.minimoOptativasHoras}h`;
    document.getElementById("kpi-grade").textContent =
      state.selectedTurmas.length === 1
        ? "1 turma"
        : `${state.selectedTurmas.length} turmas`;
    document.getElementById("badge-grade-count").textContent = state.selectedTurmas.length;
    document.getElementById("global-progress-fill").style.width = `${pct}%`;

    // Theme icon & label (shows action: moon + "Modo Escuro" when light; sun + "Modo Claro" when dark)
    document.documentElement.setAttribute("data-theme", state.theme);
    const isDark = state.theme === "dark";
    document.getElementById("icon-sun").style.display = isDark ? "block" : "none";
    document.getElementById("icon-moon").style.display = isDark ? "none" : "block";
    document.getElementById("theme-label").textContent = isDark ? "Modo Claro" : "Modo Escuro";

    // Toolbar toggles
    document.getElementById("arrow-mode").value = state.arrowMode;
    document.getElementById("btn-compact").classList.toggle("active", state.compact);
    document.getElementById("btn-quick-mode").classList.toggle("active", state.quickMode);
    document.getElementById("flowchart-stage").classList.toggle("compact", state.compact);
    document.getElementById("legend-hint").textContent = state.quickMode
      ? "Modo Marcação Rápida ATIVO: clique em qualquer matéria para alternar A Fazer → Já Paguei → Cursando"
      : "Passe o mouse em qualquer matéria para ver a cadeia de pré-requisitos • Clique para ver turmas 2026.2 e detalhes";
  }

  // ==================== VIEW 1: FLUXOGRAMA ====================
  let cardElements = new Map(); // code -> HTMLElement

  function buildCardHtml(d, paidCredits, selectedCodes) {
    const vState = getVisualState(d, paidCredits);
    const { unlocked, missingCodes, missingCredits } = getEligibility(d, paidCredits);
    const tList = turmasByCode.get(d.codigo) || [];
    const inGrade = selectedCodes.has(d.codigo);

    const statusSymbol =
      vState === "pago" ? "✓" : vState === "cursando" ? "▶" : "";
    const statusTitle =
      vState === "pago"
        ? "Já Paguei (clique para alternar)"
        : vState === "cursando"
        ? "Cursando (clique para alternar)"
        : "A Fazer (clique para marcar Já Paguei)";

    let reqBadge = "";
    if (vState === "bloqueada") {
      if (missingCodes.length > 0) {
        reqBadge = `<span class="mini-tag tag-lock" title="Faltam pré-requisitos: ${escapeHtml(
          missingCodes.join(", ")
        )}">🔒 ${missingCodes.length} pré</span>`;
      } else if (missingCredits > 0) {
        reqBadge = `<span class="mini-tag tag-lock" title="Exige mínimo de ${d.minCreditos} créditos pagos (faltam ${missingCredits})">🔒 ${d.minCreditos} cr</span>`;
      }
    } else if (vState === "disponivel") {
      reqBadge = `<span class="mini-tag tag-free" title="Todos os pré-requisitos cumpridos">🔓 Livre</span>`;
    }

    const gradeBadge = inGrade
      ? `<span class="mini-tag tag-in-grade" title="Selecionada na sua Grade 2026.2">📅 Grade</span>`
      : tList.length > 0
      ? `<span class="mini-tag" title="${tList.length} turma(s) ofertada(s) em 2026.2">${tList.length}T</span>`
      : `<span class="mini-tag" title="Sem turma ofertada em 2026.2">0T</span>`;

    return `
      <article class="subj-card state-${vState}" data-code="${d.codigo}" title="${escapeHtml(
      d.codigo + " — " + d.nome + " (" + d.creditos + " cr, " + d.ch + "h)"
    )}">
        <div class="card-top">
          <span class="card-code">${d.codigo}</span>
          <button class="card-status-btn" data-action="cycle" data-code="${d.codigo}" title="${statusTitle}">${statusSymbol}</button>
        </div>
        <div class="card-name">${escapeHtml(d.nome)}</div>
        <div class="card-footer">
          <span>${d.creditos} cr • ${d.ch}h</span>
          <div class="card-badges">
            ${reqBadge}
            ${gradeBadge}
          </div>
        </div>
      </article>
    `;
  }

  function renderFlowchart() {
    const paidCredits = getPaidCredits();
    const selectedCodes = getSelectedBySubjectCode();
    const periodsGrid = document.getElementById("periods-grid");
    const optGrid = document.getElementById("optativas-grid");

    // Counts for filter chips
    const counts = { all: 0, disponivel: 0, pago: 0, cursando: 0, bloqueada: 0 };
    DATA.disciplinas.forEach((d) => {
      counts.all++;
      counts[getVisualState(d, paidCredits)]++;
    });
    document.getElementById("cnt-all").textContent = counts.all;
    document.getElementById("cnt-disp").textContent = counts.disponivel;
    document.getElementById("cnt-pago").textContent = counts.pago;
    document.getElementById("cnt-curs").textContent = counts.cursando;
    document.getElementById("cnt-bloq").textContent = counts.bloqueada;

    // Render 1..10 periods
    let periodsHtml = "";
    for (let p = 1; p <= 10; p++) {
      const list = DATA.disciplinas.filter(
        (d) => d.tipo === "Obrigatória" && d.periodoNum === p
      );
      const credSum = list.reduce((acc, d) => acc + d.creditos, 0);
      const chSum = list.reduce((acc, d) => acc + d.ch, 0);
      const paidCount = list.filter((d) => getStatus(d.codigo) === "Já Paguei").length;
      const pct = list.length ? Math.round((paidCount / list.length) * 100) : 0;
      const allDone = paidCount === list.length && list.length > 0;

      periodsHtml += `
        <div class="period-col" data-periodo="${p}">
          <div class="period-header">
            <div class="period-header-top">
              <span class="period-title">${p}º Período</span>
              <span class="period-count-badge ${allDone ? "all-done" : ""}">${paidCount}/${list.length}</span>
            </div>
            <div class="period-meta">
              <span>${credSum} cr • ${chSum}h</span>
              <span>${pct}%</span>
            </div>
            <div class="mini-bar"><div class="mini-bar-fill" style="width:${pct}%"></div></div>
            <button class="btn-period-check ${allDone ? "all-done" : ""}" data-period-toggle="${p}" title="${
        allDone
          ? "Clique para desmarcar todas as matérias deste período"
          : "Clique para marcar todas as matérias deste período como concluídas"
      }">
              ${allDone ? "✓ Período concluído" : "✓ Concluir período"}
            </button>
          </div>
          <div class="period-cards">
            ${list.map((d) => buildCardHtml(d, paidCredits, selectedCodes)).join("")}
          </div>
        </div>
      `;
    }
    periodsGrid.innerHTML = periodsHtml;

    // Render Optativas
    const optList = DATA.disciplinas.filter((d) => d.tipo === "Optativa");
    const optHoursPaid = optList
      .filter((d) => getStatus(d.codigo) === "Já Paguei")
      .reduce((acc, d) => acc + d.ch, 0);
    const optPct = Math.min(100, Math.round((optHoursPaid / DATA.meta.minimoOptativasHoras) * 100));
    document.getElementById("opt-hours-text").textContent = `${optHoursPaid}h / ${DATA.meta.minimoOptativasHoras}h concluídas`;
    document.getElementById("opt-hours-bar").style.width = `${optPct}%`;
    optGrid.innerHTML = optList
      .map((d) => buildCardHtml(d, paidCredits, selectedCodes))
      .join("");

    // Index DOM cards
    cardElements = new Map();
    document.querySelectorAll(".subj-card").forEach((el) => {
      cardElements.set(el.dataset.code, el);
    });

    applyFlowchartFilters();
    scheduleDrawArrows();
  }

  function applyFlowchartFilters() {
    const paidCredits = getPaidCredits();
    const q = ui.fluxSearch.trim().toLowerCase();

    cardElements.forEach((el, code) => {
      const d = discByCode.get(code);
      const vState = getVisualState(d, paidCredits);
      const matchFilter = ui.fluxFilter === "all" || vState === ui.fluxFilter;
      let matchSearch = true;
      if (q) {
        const hay =
          `${d.codigo} ${d.nome} ${d.periodo} ${d.preRequisitosTexto}`.toLowerCase() +
          " " +
          (teachersTextByCode.get(code) || "");
        matchSearch = hay.includes(q);
      }
      el.classList.toggle("filtered-out", !(matchFilter && matchSearch));
    });
  }

  // ==================== SVG ARROWS & HIGHLIGHT ====================
  let arrowRaf = null;
  let edgeElements = []; // { from, to, pathEl }

  function scheduleDrawArrows() {
    if (arrowRaf) cancelAnimationFrame(arrowRaf);
    arrowRaf = requestAnimationFrame(drawArrows);
  }

  function drawArrows() {
    arrowRaf = null;
    const stage = document.getElementById("flowchart-stage");
    const svg = document.getElementById("flowchart-svg");
    const layer = document.getElementById("svg-edges-layer");
    if (!stage || !svg || !layer) return;

    const stageRect = stage.getBoundingClientRect();
    if (stageRect.width === 0 || stageRect.height === 0) return;

    svg.setAttribute("width", stage.scrollWidth);
    svg.setAttribute("height", stage.scrollHeight);

    // Precompute card geometry relative to stage
    const rects = new Map();
    cardElements.forEach((el, code) => {
      const r = el.getBoundingClientRect();
      rects.set(code, {
        left: r.left - stageRect.left,
        right: r.right - stageRect.left,
        top: r.top - stageRect.top,
        bottom: r.bottom - stageRect.top,
        cx: r.left - stageRect.left + r.width / 2,
        cy: r.top - stageRect.top + r.height / 2,
        w: r.width,
        h: r.height,
      });
    });

    const frag = document.createDocumentFragment();
    edgeElements = [];

    DATA.disciplinas.forEach((target) => {
      const toRect = rects.get(target.codigo);
      if (!toRect) return;
      (target.preRequisitosCodigos || []).forEach((preCode) => {
        const fromRect = rects.get(preCode);
        if (!fromRect) return;

        const dPath = computeEdgePath(fromRect, toRect);
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", dPath);
        path.setAttribute("class", "edge-path");
        path.setAttribute("marker-end", "url(#arrow-muted)");
        frag.appendChild(path);
        edgeElements.push({ from: preCode, to: target.codigo, pathEl: path });
      });
    });

    layer.innerHTML = "";
    layer.appendChild(frag);
    applyDependencyHighlight();
  }

  function computeEdgePath(a, b) {
    // Case 1: Left-to-right across period columns (standard case)
    if (b.left > a.right + 6) {
      const x1 = a.right;
      const y1 = a.cy;
      const x2 = b.left - 3;
      const y2 = b.cy;
      const dx = Math.max(24, (x2 - x1) * 0.45);
      // Slight vertical curve offset if spanning multiple columns so long lines don't completely hide behind middle cards
      const span = x2 - x1;
      const arc = span > 260 ? (y2 >= y1 ? -22 : 22) : 0;
      return `M ${x1} ${y1} C ${x1 + dx} ${y1 + arc}, ${x2 - dx} ${y2 + arc}, ${x2} ${y2}`;
    }

    // Case 2: Target is below (e.g. mandatory -> Optativa)
    if (b.top > a.bottom + 8) {
      const x1 = a.cx;
      const y1 = a.bottom;
      const x2 = b.cx;
      const y2 = b.top - 4;
      const dy = Math.max(30, (y2 - y1) * 0.45);
      return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
    }

    // Case 3: Right-to-left (rare, e.g. optativa -> optativa wrapped)
    const x1 = a.left;
    const y1 = a.cy;
    const x2 = b.right + 3;
    const y2 = b.cy;
    const dx = Math.max(24, Math.abs(x1 - x2) * 0.4);
    return `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
  }

  function applyDependencyHighlight() {
    const focusCode = ui.hoveredCode || ui.drawerCode;
    const mode = state.arrowMode;

    if (!focusCode) {
      cardElements.forEach((el) => {
        el.classList.remove("dimmed", "hl-focus", "hl-pre", "hl-dep");
      });
      edgeElements.forEach(({ pathEl }) => {
        pathEl.className.baseVal =
          mode === "all" ? "edge-path" : "edge-path edge-hidden";
        pathEl.setAttribute("marker-end", "url(#arrow-muted)");
      });
      return;
    }

    const anc = getAncestors(focusCode);
    const desc = getDescendants(focusCode);

    cardElements.forEach((el, code) => {
      el.classList.remove("dimmed", "hl-focus", "hl-pre", "hl-dep");
      if (code === focusCode) {
        el.classList.add("hl-focus");
      } else if (anc.all.has(code)) {
        el.classList.add("hl-pre");
      } else if (desc.all.has(code)) {
        el.classList.add("hl-dep");
      } else {
        el.classList.add("dimmed");
      }
    });

    const layer = document.getElementById("svg-edges-layer");
    edgeElements.forEach(({ from, to, pathEl }) => {
      if (mode === "none") {
        pathEl.className.baseVal = "edge-path edge-hidden";
        return;
      }

      // Direct prerequisite edge into focus
      if (to === focusCode && anc.direct.has(from)) {
        pathEl.className.baseVal = "edge-path edge-pre";
        pathEl.setAttribute("marker-end", "url(#arrow-pre)");
        layer.appendChild(pathEl); // bring to front
      } else if (anc.all.has(from) && anc.all.has(to)) {
        pathEl.className.baseVal = "edge-path edge-pre-indirect";
        pathEl.setAttribute("marker-end", "url(#arrow-pre)");
        layer.appendChild(pathEl);
      } else if (from === focusCode && desc.direct.has(to)) {
        pathEl.className.baseVal = "edge-path edge-dep";
        pathEl.setAttribute("marker-end", "url(#arrow-dep)");
        layer.appendChild(pathEl);
      } else if (desc.all.has(from) && desc.all.has(to)) {
        pathEl.className.baseVal = "edge-path edge-dep-indirect";
        pathEl.setAttribute("marker-end", "url(#arrow-dep)");
        layer.appendChild(pathEl);
      } else {
        pathEl.className.baseVal = "edge-path edge-hidden";
      }
    });
  }

  // ==================== SUBJECT DETAIL DRAWER ====================
  function openDrawer(code) {
    if (!discByCode.has(code)) return;
    ui.drawerCode = code;
    renderDrawer();
    document.getElementById("drawer-backdrop").hidden = false;
    document.getElementById("subject-drawer").classList.add("open");
    document.getElementById("subject-drawer").setAttribute("aria-hidden", "false");
    applyDependencyHighlight();
  }

  function closeDrawer() {
    ui.drawerCode = null;
    document.getElementById("drawer-backdrop").hidden = true;
    document.getElementById("subject-drawer").classList.remove("open");
    document.getElementById("subject-drawer").setAttribute("aria-hidden", "true");
    applyDependencyHighlight();
  }

  function renderDrawer() {
    const code = ui.drawerCode;
    if (!code) return;
    const d = discByCode.get(code);
    const paidCredits = getPaidCredits();
    const curStatus = getStatus(code);
    const elig = getEligibility(d, paidCredits);
    const slotMap = getSelectedSlotMap();
    const tList = turmasByCode.get(code) || [];
    const deps = depMap.get(code) || [];

    // Header badges & title
    const tipoClass = d.tipo === "Obrigatória" ? "pill-gaut" : "pill-warn";
    const statusPill =
      curStatus === "Já Paguei"
        ? '<span class="pill pill-ok">✓ Já Paguei</span>'
        : curStatus === "Cursando"
        ? '<span class="pill pill-info">▶ Cursando</span>'
        : elig.unlocked
        ? '<span class="pill pill-gaut">🔓 Liberada</span>'
        : '<span class="pill pill-muted">🔒 Bloqueada</span>';

    document.getElementById("drawer-badges").innerHTML = `
      <span class="pill pill-muted" style="font-family:var(--font-mono)">${d.codigo}</span>
      <span class="pill ${tipoClass}">${d.tipo}</span>
      <span class="pill pill-muted">${d.periodo}</span>
      ${statusPill}
    `;
    document.getElementById("drawer-title").textContent = d.nome;

    // Prerequisites HTML
    let prereqHtml = "";
    if (d.preRequisitosTexto === "Nenhum") {
      prereqHtml = `<div class="empty-state">Nenhum pré-requisito exigido.</div>`;
    } else {
      const parts = [];
      if (d.preRequisitosCodigos.length > 0) {
        d.preRequisitosCodigos.forEach((pCode) => {
          const pd = discByCode.get(pCode);
          const pSt = getStatus(pCode);
          const pBadge =
            pSt === "Já Paguei"
              ? '<span class="pill pill-ok">✓ Pago</span>'
              : pSt === "Cursando"
              ? '<span class="pill pill-info">▶ Cursando</span>'
              : '<span class="pill pill-err">✗ Falta</span>';
          parts.push(`
            <button class="dep-chip" data-jump-code="${pCode}">
              <div class="dep-chip-info">
                <span class="dep-chip-code">${pCode} • ${pd ? pd.periodo : ""}</span>
                <span class="dep-chip-name">${escapeHtml(pd ? pd.nome : pCode)}</span>
              </div>
              ${pBadge}
            </button>
          `);
        });
      }
      if (d.minCreditos > 0) {
        const ok = paidCredits >= d.minCreditos;
        const pct = Math.min(100, Math.round((paidCredits / d.minCreditos) * 100));
        parts.push(`
          <div class="turma-card">
            <div class="turma-card-head">
              <strong>Mínimo de ${d.minCreditos} créditos${
          d.minPeriodo ? ` (${d.minPeriodo}º período)` : ""
        }</strong>
              <span class="pill ${ok ? "pill-ok" : "pill-warn"}">${paidCredits} / ${
          d.minCreditos
        } cr</span>
            </div>
            <div class="mini-bar"><div class="mini-bar-fill" style="width:${pct}%"></div></div>
          </div>
        `);
      }
      if (d.consultarCoordenacao) {
        parts.push(
          `<div class="turma-card"><span class="pill pill-warn">ℹ Consultar coordenação GAUT</span><div class="turma-card-line">Pré-requisitos sujeitos à confirmação da coordenação do curso.</div></div>`
        );
      }
      prereqHtml = `<div class="dep-list">${parts.join("")}</div>`;
    }

    // Dependents HTML
    let depsHtml = "";
    if (deps.length === 0) {
      depsHtml = `<div class="empty-state">Nenhuma outra disciplina depende diretamente desta.</div>`;
    } else {
      depsHtml = `<div class="dep-list">${deps
        .map((depCode) => {
          const dd = discByCode.get(depCode);
          return `
            <button class="dep-chip" data-jump-code="${depCode}">
              <div class="dep-chip-info">
                <span class="dep-chip-code">${depCode} • ${dd.periodo}</span>
                <span class="dep-chip-name">${escapeHtml(dd.nome)}</span>
              </div>
              <span class="pill pill-muted">${dd.creditos} cr</span>
            </button>
          `;
        })
        .join("")}</div>`;
    }

    // Turmas 2026.2 HTML
    let turmasHtml = "";
    if (tList.length === 0) {
      turmasHtml = `<div class="empty-state">Nenhuma turma ofertada na base 2026.2 para esta disciplina.</div>`;
    } else {
      turmasHtml = `<div class="dep-list">${tList
        .map((t) => {
          const ci = getTurmaConflictInfo(t, slotMap);
          let statusBadge = "";
          if (ci.isSelected) {
            statusBadge = ci.hasConflict
              ? `<span class="pill pill-err">⚠ Choque (${ci.conflicts.join(", ")})</span>`
              : `<span class="pill pill-ok">✔ Na sua Grade</span>`;
          } else {
            statusBadge = ci.hasConflict
              ? `<span class="pill pill-err">⚠ Choque (${ci.conflicts.join(", ")})</span>`
              : `<span class="pill pill-ok">✅ Livre</span>`;
          }
          const cursoPill =
            t.cursoOferta === "GAUT"
              ? `<span class="pill pill-gaut">GAUT</span>`
              : `<span class="pill pill-muted">${escapeHtml(t.cursoOferta)}</span>`;

          return `
            <div class="turma-card ${ci.isSelected ? "turma-selected" : ""}">
              <div class="turma-card-head">
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                  ${cursoPill}
                  <strong>Turma ${escapeHtml(t.turma)}</strong>
                  <span class="pill pill-muted">${escapeHtml(t.turno)}</span>
                  ${statusBadge}
                </div>
                <button class="btn-pick ${ci.isSelected ? "picked" : ""}" data-pick-turma="${t.id}">
                  ${ci.isSelected ? "Remover" : "+ Pegar"}
                </button>
              </div>
              <div class="turma-card-line"><strong>Horário:</strong> ${escapeHtml(
                t.horarioCompleto || "Sem horário fixo"
              )}</div>
              <div class="turma-card-line"><strong>Docente(s):</strong> ${escapeHtml(
                t.docentes || "A definir"
              )}</div>
            </div>
          `;
        })
        .join("")}</div>`;
    }

    document.getElementById("drawer-body").innerHTML = `
      <div class="drawer-section">
        <h3>Meu Status na Matriz</h3>
        <div class="status-segmented">
          <button class="status-opt ${curStatus === "A Fazer" ? "active-afazer" : ""}" data-set-status="A Fazer">A Fazer</button>
          <button class="status-opt ${curStatus === "Cursando" ? "active-cursando" : ""}" data-set-status="Cursando">▶ Cursando</button>
          <button class="status-opt ${curStatus === "Já Paguei" ? "active-pago" : ""}" data-set-status="Já Paguei">✓ Já Paguei</button>
        </div>
      </div>

      <div class="info-grid">
        <div class="info-tile"><span>Créditos</span><strong>${d.creditos}</strong></div>
        <div class="info-tile"><span>Carga Horária</span><strong>${d.ch}h</strong></div>
        <div class="info-tile"><span>Turmas 2026.2</span><strong>${tList.length}</strong></div>
      </div>

      <div class="drawer-section">
        <h3>Pré-Requisitos (Estrutura 2017/2)</h3>
        ${prereqHtml}
      </div>

      <div class="drawer-section">
        <h3>Desbloqueia (${deps.length})</h3>
        ${depsHtml}
      </div>

      <div class="drawer-section">
        <h3>Turmas Ofertadas em 2026.2 (${tList.length})</h3>
        ${turmasHtml}
      </div>
    `;
  }

  // ==================== VIEW 2: GRADE SEMANAL ====================
  function renderGrade() {
    const slotMap = getSelectedSlotMap();
    const selectedTurmas = state.selectedTurmas.map((id) => turmaById.get(id)).filter(Boolean);

    const totalCred = selectedTurmas.reduce((s, t) => s + t.creditos, 0);
    const totalCH = selectedTurmas.reduce((s, t) => s + t.ch, 0);
    let conflictSlotCount = 0;
    slotMap.forEach((list) => {
      if (list.length > 1) conflictSlotCount++;
    });

    document.getElementById("grade-stat-turmas").textContent = selectedTurmas.length;
    document.getElementById("grade-stat-cred").textContent = totalCred;
    document.getElementById("grade-stat-ch").textContent = `${totalCH}h`;
    const choqueEl = document.getElementById("grade-stat-choque");
    const choqueCard = document.getElementById("grade-stat-choque-card");
    if (conflictSlotCount > 0) {
      choqueEl.textContent = `⚠ EXISTE CHOQUE (${conflictSlotCount} horário${
        conflictSlotCount > 1 ? "s" : ""
      })!`;
      choqueEl.className = "stat-value err";
      choqueCard.classList.add("conflict");
    } else {
      choqueEl.textContent = "✅ Sem choques de horário";
      choqueEl.className = "stat-value ok";
      choqueCard.classList.remove("conflict");
    }

    // Timetable rows
    const tbody = document.getElementById("timetable-body");
    const dias = DATA.meta.diasSemana;
    let prevTurno = "";
    tbody.innerHTML = DATA.horariosGrade
      .map((h) => {
        const divider = prevTurno && prevTurno !== h.turno ? "turno-divider" : "";
        prevTurno = h.turno;
        const turnoCls =
          h.turno === "Manhã"
            ? "turno-manha"
            : h.turno === "Tarde"
            ? "turno-tarde"
            : "turno-noite";

        const cells = dias
          .map((dia) => {
            const key = `${dia}|${h.tempo}`;
            const items = slotMap.get(key) || [];
            if (items.length === 0) return `<td class="slot-cell"></td>`;
            const isConflict = items.length > 1;
            const inner = items
              .map((t) => {
                const detail = (t.slotsDetalhe || []).find((sd) => sd.chave === key);
                const salaMatch = detail ? detail.label.match(/\| ([^)]+)\)/) : null;
                const sala = salaMatch ? salaMatch[1] : "";
                const hue = subjectHue(t.codigo);
                const style = isConflict
                  ? ""
                  : `style="border-left-color:hsl(${hue},70%,46%);background:hsla(${hue},80%,52%,0.12)"`;
                return `
                  <div class="slot-item" ${style} data-jump-code="${t.codigo}" title="${escapeHtml(
                  t.codigo + " — " + t.disciplina + " | " + t.docentes
                )}">
                    <strong>${t.codigo}</strong>
                    <span>${escapeHtml(t.disciplina.slice(0, 22))}${
                  t.disciplina.length > 22 ? "…" : ""
                }</span>
                    <span>${escapeHtml(t.cursoOferta)}${sala ? " • " + escapeHtml(sala) : ""}</span>
                  </div>
                `;
              })
              .join("");

            return `
              <td class="slot-cell ${isConflict ? "slot-conflict" : ""}">
                ${
                  isConflict
                    ? `<span class="slot-conflict-badge">⚠ CHOQUE (${items.length})</span>`
                    : ""
                }
                ${inner}
              </td>
            `;
          })
          .join("");

        return `
          <tr class="${divider}">
            <td class="cell-turno ${turnoCls}">${h.turno}</td>
            <td class="cell-tempo">${h.tempo}</td>
            <td class="cell-hora">${h.horario}</td>
            ${cells}
          </tr>
        `;
      })
      .join("");

    // Sidebar list of selected turmas
    document.getElementById("selected-list-count").textContent = selectedTurmas.length;
    const listEl = document.getElementById("selected-turmas-list");
    if (selectedTurmas.length === 0) {
      listEl.innerHTML = `<div class="empty-state">Nenhuma turma selecionada ainda.<br/>Clique em uma matéria no <b>Fluxograma</b> ou acesse <b>Turmas 2026.2</b> para montar sua grade.</div>`;
    } else {
      listEl.innerHTML = selectedTurmas
        .map((t) => {
          const ci = getTurmaConflictInfo(t, slotMap);
          return `
            <div class="sel-turma-card ${ci.hasConflict ? "has-conflict" : ""}">
              <div class="sel-turma-top">
                <div class="sel-turma-title" data-jump-code="${t.codigo}">
                  ${t.codigo} — ${escapeHtml(t.disciplina)}
                </div>
                <button class="btn-pick picked" data-pick-turma="${t.id}" title="Remover da grade">&times;</button>
              </div>
              <div class="sel-turma-meta">
                <strong>${escapeHtml(t.cursoOferta)}</strong> • Turma ${escapeHtml(t.turma)} • ${
            t.creditos
          } cr (${t.ch}h)
              </div>
              <div class="sel-turma-meta">${escapeHtml(t.horarioCompleto)}</div>
              <div class="sel-turma-meta">${escapeHtml(t.docentes)}</div>
              ${
                ci.hasConflict
                  ? `<div style="margin-top:3px"><span class="pill pill-err">⚠ Choque com ${ci.conflicts.join(
                      ", "
                    )}</span></div>`
                  : ""
              }
            </div>
          `;
        })
        .join("");
    }
  }

  // ==================== VIEW 3: TURMAS 2026.2 ====================
  function populateTurmaFilterOptions() {
    const periodos = [
      "1º Período",
      "2º Período",
      "3º Período",
      "4º Período",
      "5º Período",
      "6º Período",
      "7º Período",
      "8º Período",
      "9º Período",
      "10º Período",
      "Optativa",
    ];
    const cursos = [...new Set(DATA.turmas.map((t) => t.cursoOferta))].sort((a, b) =>
      a === "GAUT" ? -1 : b === "GAUT" ? 1 : a.localeCompare(b)
    );
    const turnos = [...new Set(DATA.turmas.map((t) => t.turno))].sort();

    document.getElementById("filter-periodo").innerHTML =
      `<option value="">Todos os períodos</option>` +
      periodos.map((p) => `<option value="${p}">${p}</option>`).join("");

    document.getElementById("filter-curso").innerHTML =
      `<option value="">Todos os cursos</option>` +
      cursos.map((c) => `<option value="${c}">${c}</option>`).join("");

    document.getElementById("filter-turno").innerHTML =
      `<option value="">Todos os turnos</option>` +
      turnos.map((t) => `<option value="${t}">${t}</option>`).join("");
  }

  function renderTurmasTable() {
    const slotMap = getSelectedSlotMap();
    const paidCredits = getPaidCredits();
    const q = ui.turmaSearch.trim().toLowerCase();

    const filtered = DATA.turmas.filter((t) => {
      if (ui.turmaPeriodo && t.periodo !== ui.turmaPeriodo) return false;
      if (ui.turmaTipo && t.tipo !== ui.turmaTipo) return false;
      if (ui.turmaCurso && t.cursoOferta !== ui.turmaCurso) return false;
      if (ui.turmaTurno && t.turno !== ui.turmaTurno) return false;

      const ci = getTurmaConflictInfo(t, slotMap);
      if (ui.turmaConflito === "livre" && ci.hasConflict) return false;
      if (ui.turmaConflito === "selecionada" && !ci.isSelected) return false;

      const d = discByCode.get(t.codigo);
      if (ui.turmaElegibilidade === "liberada") {
        if (!d || getVisualState(d, paidCredits) !== "disponivel") return false;
      } else if (ui.turmaElegibilidade === "afazer") {
        if (!d || getStatus(d.codigo) !== "A Fazer") return false;
      }

      if (q) {
        const hay =
          `${t.codigo} ${t.disciplina} ${t.docentes} ${t.turma} ${t.cursoOferta} ${t.horarioCompleto} ${t.periodo}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    document.getElementById(
      "turmas-count-label"
    ).textContent = `Exibindo ${filtered.length} de ${DATA.turmas.length} turmas ofertadas em 2026.2`;

    const tbody = document.getElementById("turmas-tbody");
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="12" style="text-align:center;padding:28px;color:var(--text-subtle)">Nenhuma turma encontrada com os filtros atuais.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((t) => {
        const ci = getTurmaConflictInfo(t, slotMap);
        const st = getStatus(t.codigo);
        const stPill =
          st === "Já Paguei"
            ? `<span class="pill pill-ok">Já Paguei</span>`
            : st === "Cursando"
            ? `<span class="pill pill-info">Cursando</span>`
            : `<span class="pill pill-muted">A Fazer</span>`;

        const confPill = ci.isSelected
          ? ci.hasConflict
            ? `<span class="pill pill-err">⚠ Choque!</span>`
            : `<span class="pill pill-ok">✔ Na Grade</span>`
          : ci.hasConflict
          ? `<span class="pill pill-err" title="Choque com ${ci.conflicts.join(", ")}">⚠ Choque</span>`
          : `<span class="pill pill-ok">✅ Livre</span>`;

        const cursoPill =
          t.cursoOferta === "GAUT"
            ? `<span class="pill pill-gaut">GAUT</span>`
            : `<span class="pill pill-muted">${escapeHtml(t.cursoOferta)}</span>`;

        return `
          <tr class="${ci.isSelected ? "row-selected" : ""}">
            <td>
              <button class="btn-pick ${ci.isSelected ? "picked" : ""}" data-pick-turma="${t.id}">
                ${ci.isSelected ? "✔ Remover" : "+ Pegar"}
              </button>
            </td>
            <td>${confPill}</td>
            <td>${stPill}</td>
            <td>${escapeHtml(t.periodo)}</td>
            <td><button class="code-link" data-jump-code="${t.codigo}">${t.codigo}</button></td>
            <td><strong>${escapeHtml(t.disciplina)}</strong></td>
            <td>${t.creditos} / ${t.ch}h</td>
            <td>${cursoPill}</td>
            <td style="font-family:var(--font-mono);font-size:11.5px">${escapeHtml(t.turma)}</td>
            <td>${escapeHtml(t.turno)}</td>
            <td style="font-size:12px">${escapeHtml(t.horarioCompleto)}</td>
            <td style="font-size:11.5px;color:var(--text-muted)">${escapeHtml(t.docentes)}</td>
          </tr>
        `;
      })
      .join("");
  }

  // ==================== VIEW 4: PROGRESSO & ESTRUTURA ====================
  function renderProgresso() {
    const obrig = DATA.disciplinas.filter((d) => d.tipo === "Obrigatória");
    const opt = DATA.disciplinas.filter((d) => d.tipo === "Optativa");

    const obrigPagas = obrig.filter((d) => getStatus(d.codigo) === "Já Paguei");
    const obrigCursando = obrig.filter((d) => getStatus(d.codigo) === "Cursando");
    const optPagas = opt.filter((d) => getStatus(d.codigo) === "Já Paguei");

    const credObrigPagos = obrigPagas.reduce((s, d) => s + d.creditos, 0);
    const chObrigPaga = obrigPagas.reduce((s, d) => s + d.ch, 0);
    const chOptPaga = optPagas.reduce((s, d) => s + d.ch, 0);
    const credTotaisPagos = credObrigPagos + optPagas.reduce((s, d) => s + d.creditos, 0);

    const pctObrig = Math.round((obrigPagas.length / obrig.length) * 100);
    const pctCH = Math.round((chObrigPaga / DATA.meta.totalCHObrigatoria) * 100);
    const pctOpt = Math.min(100, Math.round((chOptPaga / DATA.meta.minimoOptativasHoras) * 100));

    document.getElementById("progress-summary-grid").innerHTML = `
      <div class="stat-card">
        <span class="stat-label">Obrigatórias Concluídas</span>
        <strong class="stat-value">${obrigPagas.length} / ${obrig.length} (${pctObrig}%)</strong>
        <div class="mini-bar"><div class="mini-bar-fill" style="width:${pctObrig}%"></div></div>
      </div>
      <div class="stat-card">
        <span class="stat-label">Créditos Totais Pagos</span>
        <strong class="stat-value">${credTotaisPagos} cr</strong>
        <span style="font-size:11.5px;color:var(--text-subtle)">${credObrigPagos} / ${DATA.meta.totalCreditosObrigatorios} obrigatórios</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">CH Obrigatória Cumprida</span>
        <strong class="stat-value">${chObrigPaga}h / ${DATA.meta.totalCHObrigatoria}h</strong>
        <div class="mini-bar"><div class="mini-bar-fill" style="width:${pctCH}%"></div></div>
      </div>
      <div class="stat-card">
        <span class="stat-label">Optativas (Mín. 90h)</span>
        <strong class="stat-value">${chOptPaga}h / ${DATA.meta.minimoOptativasHoras}h (${pctOpt}%)</strong>
        <div class="mini-bar"><div class="mini-bar-fill" style="width:${pctOpt}%"></div></div>
      </div>
      <div class="stat-card">
        <span class="stat-label">Cursando Atualmente</span>
        <strong class="stat-value">${obrigCursando.length + opt.filter((d) => getStatus(d.codigo) === "Cursando").length} matérias</strong>
        <span style="font-size:11.5px;color:var(--text-subtle)">${DATA.disciplinas
          .filter((d) => getStatus(d.codigo) === "Cursando")
          .reduce((s, d) => s + d.creditos, 0)} créditos em andamento</span>
      </div>
    `;

    // Period table
    const groups = [
      "1º Período",
      "2º Período",
      "3º Período",
      "4º Período",
      "5º Período",
      "6º Período",
      "7º Período",
      "8º Período",
      "9º Período",
      "10º Período",
      "Optativa",
    ];

    let sumMat = 0,
      sumCred = 0,
      sumCH = 0,
      sumGaut = 0,
      sumOutros = 0;

    document.getElementById("period-summary-tbody").innerHTML = groups
      .map((g) => {
        const list = DATA.disciplinas.filter((d) => d.periodo === g);
        const cred = list.reduce((s, d) => s + d.creditos, 0);
        const ch = list.reduce((s, d) => s + d.ch, 0);
        let gaut = 0,
          outros = 0;
        list.forEach((d) => {
          (turmasByCode.get(d.codigo) || []).forEach((t) => {
            if (t.cursoOferta === "GAUT") gaut++;
            else outros++;
          });
        });
        const pagas = list.filter((d) => getStatus(d.codigo) === "Já Paguei").length;
        const pct = list.length ? Math.round((pagas / list.length) * 100) : 0;

        sumMat += list.length;
        sumCred += cred;
        sumCH += ch;
        sumGaut += gaut;
        sumOutros += outros;

        return `
          <tr>
            <td><strong>${g}</strong></td>
            <td>${list.length}</td>
            <td>${cred}</td>
            <td>${ch}h</td>
            <td>${gaut}</td>
            <td>${outros}</td>
            <td>${pagas} / ${list.length}</td>
            <td>
              <div style="display:flex;align-items:center;gap:8px;">
                <div class="mini-bar" style="flex:1;margin:0"><div class="mini-bar-fill" style="width:${pct}%"></div></div>
                <span style="font-size:11.5px;font-weight:700;min-width:34px;text-align:right">${pct}%</span>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    document.getElementById("period-summary-tfoot").innerHTML = `
      <tr>
        <td>TOTAL GERAL</td>
        <td>${sumMat}</td>
        <td>${sumCred}</td>
        <td>${sumCH}h</td>
        <td>${sumGaut}</td>
        <td>${sumOutros}</td>
        <td>${obrigPagas.length} / ${obrig.length} obrig.</td>
        <td>${pctObrig}% das obrigatórias</td>
      </tr>
    `;

    // Official notes
    document.getElementById("official-notes-list").innerHTML = DATA.meta.notas
      .map((n) => `<li>${escapeHtml(n)}</li>`)
      .join("");

    // Quick period mark buttons
    let quickHtml = "";
    for (let p = 1; p <= 9; p++) {
      quickHtml += `<button class="btn-secondary btn-sm" data-mark-upto="${p}">Pagar 1º ao ${p}º</button>`;
    }
    document.getElementById("quick-period-actions").innerHTML = quickHtml;
  }

  // ==================== MASTER RENDER ====================
  function renderAll() {
    renderHeader();
    renderFlowchart();
    renderGrade();
    renderTurmasTable();
    renderProgresso();
    if (ui.drawerCode) renderDrawer();
  }

  // ==================== BACKUP EXPORT / IMPORT ====================
  function exportBackup() {
    const payload = {
      app: "Fluxograma GAUT - CEFET/RJ (2017/2 • 2026.2)",
      exportedAt: new Date().toISOString(),
      state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fluxograma_gaut_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup exportado com sucesso!");
  }

  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const src = parsed.state || parsed;
        if (!src || !src.statuses) throw new Error("Formato inválido");
        const next = defaultState();
        Object.keys(next.statuses).forEach((code) => {
          if (STATUS_CYCLE.includes(src.statuses[code])) {
            next.statuses[code] = src.statuses[code];
          }
        });
        if (Array.isArray(src.selectedTurmas)) {
          next.selectedTurmas = src.selectedTurmas.filter((id) => turmaById.has(id));
        }
        next.theme = state.theme;
        state = next;
        saveState();
        renderAll();
        showToast("Backup importado com sucesso!");
      } catch (_) {
        showToast("Erro: arquivo de backup inválido.");
      }
    };
    reader.readAsText(file);
  }

  // ==================== EVENT BINDINGS ====================
  function switchView(viewName) {
    ui.activeView = viewName;
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      const active = btn.dataset.view === viewName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".view-section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === `view-${viewName}`);
    });
    if (viewName === "fluxograma") {
      scheduleDrawArrows();
    }
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    // Header actions
    document.getElementById("btn-theme").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      saveState();
      renderHeader();
      showToast(
        state.theme === "dark"
          ? "Modo Escuro (Preto) ativado"
          : "Modo Claro ativado"
      );
    });

    document.getElementById("btn-export").addEventListener("click", exportBackup);
    document.getElementById("btn-import").addEventListener("click", () => {
      document.getElementById("file-import").click();
    });
    document.getElementById("file-import").addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) {
        importBackup(e.target.files[0]);
        e.target.value = "";
      }
    });

    // Flowchart toolbar
    const fluxSearchInput = document.getElementById("flux-search");
    const fluxSearchClear = document.getElementById("flux-search-clear");
    fluxSearchInput.addEventListener("input", () => {
      ui.fluxSearch = fluxSearchInput.value;
      fluxSearchClear.hidden = !ui.fluxSearch;
      applyFlowchartFilters();
    });
    fluxSearchClear.addEventListener("click", () => {
      fluxSearchInput.value = "";
      ui.fluxSearch = "";
      fluxSearchClear.hidden = true;
      applyFlowchartFilters();
    });

    document.getElementById("flux-status-filters").addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      ui.fluxFilter = chip.dataset.filter;
      document
        .querySelectorAll("#flux-status-filters .chip")
        .forEach((c) => c.classList.toggle("active", c === chip));
      applyFlowchartFilters();
    });

    document.getElementById("arrow-mode").addEventListener("change", (e) => {
      state.arrowMode = e.target.value;
      saveState();
      applyDependencyHighlight();
    });

    document.getElementById("btn-quick-mode").addEventListener("click", () => {
      state.quickMode = !state.quickMode;
      saveState();
      renderHeader();
      showToast(
        state.quickMode
          ? "Modo Marcação Rápida ativado!"
          : "Modo Marcação Rápida desativado."
      );
    });

    document.getElementById("btn-compact").addEventListener("click", () => {
      state.compact = !state.compact;
      saveState();
      renderHeader();
      scheduleDrawArrows();
    });

    document
      .getElementById("btn-clear-flux")
      .addEventListener("click", clearFlowchartSelections);

    // Flowchart card interactions (delegated)
    const stage = document.getElementById("flowchart-stage");
    stage.addEventListener("click", (e) => {
      const periodBtn = e.target.closest("[data-period-toggle]");
      if (periodBtn) {
        togglePeriodPaid(parseInt(periodBtn.dataset.periodToggle, 10));
        return;
      }

      const cycleBtn = e.target.closest("[data-action='cycle']");
      if (cycleBtn) {
        e.stopPropagation();
        cycleSubjectStatus(cycleBtn.dataset.code);
        return;
      }

      const card = e.target.closest(".subj-card");
      if (card) {
        if (state.quickMode) {
          cycleSubjectStatus(card.dataset.code);
        } else {
          openDrawer(card.dataset.code);
        }
      }
    });

    stage.addEventListener("mouseover", (e) => {
      const card = e.target.closest(".subj-card");
      const code = card ? card.dataset.code : null;
      if (code !== ui.hoveredCode) {
        ui.hoveredCode = code;
        applyDependencyHighlight();
      }
    });

    stage.addEventListener("mouseleave", () => {
      if (ui.hoveredCode !== null) {
        ui.hoveredCode = null;
        applyDependencyHighlight();
      }
    });

    // Drawer events
    document.getElementById("drawer-close").addEventListener("click", closeDrawer);
    document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && ui.drawerCode) closeDrawer();
    });

    document.getElementById("drawer-body").addEventListener("click", (e) => {
      const stBtn = e.target.closest("[data-set-status]");
      if (stBtn && ui.drawerCode) {
        setSubjectStatus(ui.drawerCode, stBtn.dataset.setStatus);
        return;
      }
      const jumpBtn = e.target.closest("[data-jump-code]");
      if (jumpBtn) {
        openDrawer(jumpBtn.dataset.jumpCode);
        return;
      }
      const pickBtn = e.target.closest("[data-pick-turma]");
      if (pickBtn) {
        toggleTurmaSelection(pickBtn.dataset.pickTurma);
      }
    });

    // Grade view events
    document.getElementById("btn-go-turmas").addEventListener("click", () => switchView("turmas"));
    document.getElementById("btn-clear-grade").addEventListener("click", clearGrade);
    document.getElementById("view-grade").addEventListener("click", (e) => {
      const pickBtn = e.target.closest("[data-pick-turma]");
      if (pickBtn) {
        toggleTurmaSelection(pickBtn.dataset.pickTurma);
        return;
      }
      const jumpBtn = e.target.closest("[data-jump-code]");
      if (jumpBtn) {
        openDrawer(jumpBtn.dataset.jumpCode);
      }
    });

    // Turmas view filters & actions
    const bindTurmaFilter = (id, key) => {
      const el = document.getElementById(id);
      el.addEventListener(el.tagName === "INPUT" ? "input" : "change", () => {
        ui[key] = el.value;
        renderTurmasTable();
      });
    };
    bindTurmaFilter("turmas-search", "turmaSearch");
    bindTurmaFilter("filter-periodo", "turmaPeriodo");
    bindTurmaFilter("filter-tipo", "turmaTipo");
    bindTurmaFilter("filter-curso", "turmaCurso");
    bindTurmaFilter("filter-turno", "turmaTurno");
    bindTurmaFilter("filter-conflito", "turmaConflito");
    bindTurmaFilter("filter-elegibilidade", "turmaElegibilidade");

    document.getElementById("btn-reset-turma-filters").addEventListener("click", () => {
      ui.turmaSearch = "";
      ui.turmaPeriodo = "";
      ui.turmaTipo = "";
      ui.turmaCurso = "";
      ui.turmaTurno = "";
      ui.turmaConflito = "";
      ui.turmaElegibilidade = "";
      [
        "turmas-search",
        "filter-periodo",
        "filter-tipo",
        "filter-curso",
        "filter-turno",
        "filter-conflito",
        "filter-elegibilidade",
      ].forEach((id) => (document.getElementById(id).value = ""));
      renderTurmasTable();
    });

    document.getElementById("turmas-tbody").addEventListener("click", (e) => {
      const pickBtn = e.target.closest("[data-pick-turma]");
      if (pickBtn) {
        toggleTurmaSelection(pickBtn.dataset.pickTurma);
        return;
      }
      const jumpBtn = e.target.closest("[data-jump-code]");
      if (jumpBtn) {
        openDrawer(jumpBtn.dataset.jumpCode);
      }
    });

    // Progresso view actions
    document.getElementById("btn-reset-all").addEventListener("click", resetAllProgress);
    document.getElementById("quick-period-actions").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mark-upto]");
      if (btn) markUpToPeriod(parseInt(btn.dataset.markUpto, 10));
    });

    // Redraw arrows on resize
    window.addEventListener("resize", scheduleDrawArrows);
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(scheduleDrawArrows);
      ro.observe(stage);
    }
  }

  // ==================== INIT ====================
  populateTurmaFilterOptions();
  bindEvents();
  renderAll();
})();
