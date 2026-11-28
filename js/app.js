/**
 * 美灵塔罗 · Meiling Celestial Tarot 主应用控制器
 */

(function (global) {
  'use strict';

  const Data = global.MeilingTarotData;
  const Sound = global.MeilingSound;
  const Engine = global.MeilingEngine;

  const HISTORY_KEY = 'meiling_tarot_history_v1';

  const state = {
    view: 'welcome',
    topicId: 'general',
    spreadId: 'timeflow',
    deckMode: 'full', // 'full' (78张完整牌库) | 'major' (仅22张大阿卡纳)
    question: '',
    allowReversed: true,
    shuffledDeck: [],
    selectedCards: [], // [{ cardId, reversed, fanIndex }]
    currentReading: null,
    currentSynthesis: null,
    flippedSet: new Set(),
    history: []
  };

  function formatCardTitle(card) {
    return card.arcana === 'major' ? `${card.numeral} · ${card.nameZh}` : card.nameZh;
  }

  function getArcanaBadgeText(card) {
    return card.arcana === 'major' ? '大阿卡纳' : `小阿卡纳 · ${card.suitCn}`;
  }

  const $ = (id) => document.getElementById(id);

  /* ========================================================================
     星空粒子画布
     ======================================================================== */
  function initStarfield() {
    const canvas = $('starfield');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const reducedMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let stars = [];
    let width = 0;
    let height = 0;

    function resize() {
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      width = global.innerWidth;
      height = global.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.min(90, Math.max(36, Math.floor((width * height) / 16000)));
      stars = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.45 + 0.35,
        phase: Math.random() * Math.PI * 2,
        speed: 0.006 + Math.random() * 0.014,
        driftY: -(0.04 + Math.random() * 0.08),
        gold: i % 3 !== 0
      }));
    }

    function drawFrame() {
      ctx.clearRect(0, 0, width, height);
      for (const s of stars) {
        s.phase += s.speed;
        if (!reducedMotion) {
          s.y += s.driftY;
          if (s.y < -4) {
            s.y = height + 4;
            s.x = Math.random() * width;
          }
        }
        const alpha = 0.22 + (Math.sin(s.phase) * 0.5 + 0.5) * 0.65;
        ctx.fillStyle = s.gold
          ? `rgba(242, 216, 159, ${alpha.toFixed(3)})`
          : `rgba(196, 182, 245, ${(alpha * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reducedMotion) {
        global.requestAnimationFrame(drawFrame);
      }
    }

    resize();
    drawFrame();
    global.addEventListener('resize', resize);
  }

  /* ========================================================================
     视图切换与进度条
     ======================================================================== */
  const STEP_ORDER = ['setup', 'shuffle', 'draw', 'reveal'];

  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll('.view').forEach((el) => {
      el.classList.toggle('active', el.id === `view-${viewName}`);
    });

    const tracker = $('stepTracker');
    const stepIdx = STEP_ORDER.indexOf(viewName);
    if (stepIdx === -1) {
      tracker.classList.add('hidden');
    } else {
      tracker.classList.remove('hidden');
      tracker.querySelectorAll('.step-dot').forEach((dot) => {
        const idx = STEP_ORDER.indexOf(dot.dataset.step);
        dot.classList.toggle('active', idx === stepIdx);
        dot.classList.toggle('done', idx < stepIdx);
      });
    }

    global.scrollTo({ top: 0, behavior: 'smooth' });
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, 2400);
  }

  /* ========================================================================
     设定意图视图渲染
     ======================================================================== */
  function renderSetupView() {
    // 主题按钮
    const topicGrid = $('topicGrid');
    topicGrid.innerHTML = Data.TOPICS.map(
      (t) => `
      <button type="button" class="topic-btn ${t.id === state.topicId ? 'active' : ''}" data-topic="${t.id}">
        <span class="topic-icon">${t.icon}</span>
        <span>${t.label}</span>
      </button>
    `
    ).join('');

    topicGrid.querySelectorAll('.topic-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.topicId = btn.dataset.topic;
        Sound.playChime(587.33, 0.22, 0.04);
        renderSetupView();
      });
    });

    // 推荐问题胶囊
    const currentTopic = Data.TOPICS.find((t) => t.id === state.topicId) || Data.TOPICS[0];
    const promptChips = $('promptChips');
    promptChips.innerHTML = currentTopic.prompts
      .map((p) => `<button type="button" class="prompt-chip">${escapeHtml(p)}</button>`)
      .join('');

    promptChips.querySelectorAll('.prompt-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const input = $('questionInput');
        input.value = chip.textContent;
        state.question = chip.textContent;
        updateCharCounter();
        Sound.playChime(659.25, 0.2, 0.035);
      });
    });

    // 牌阵卡片
    const spreadGrid = $('spreadGrid');
    spreadGrid.innerHTML = Data.SPREADS.map(
      (s) => `
      <button type="button" class="spread-card ${s.id === state.spreadId ? 'active' : ''}" data-spread="${s.id}">
        <div class="spread-card-top">
          <span class="spread-name">${s.name}</span>
          <span class="spread-tag">${s.tag}</span>
        </div>
        <p class="spread-desc">${s.desc}</p>
        <div class="spread-meta-row">
          <span>✦ 需抽取 ${s.count} 张牌</span>
          <span>·</span>
          <span>${s.positions.map((p) => p.short).join(' / ')}</span>
        </div>
      </button>
    `
    ).join('');

    spreadGrid.querySelectorAll('.spread-card').forEach((card) => {
      card.addEventListener('click', () => {
        state.spreadId = card.dataset.spread;
        Sound.playChime(523.25, 0.24, 0.045);
        renderSetupView();
      });
    });

    // 牌组模式（78张全套 / 22张大阿卡纳）
    const deckModeGrid = $('deckModeGrid');
    if (deckModeGrid) {
      deckModeGrid.innerHTML = Data.DECK_MODES.map(
        (m) => `
        <button type="button" class="deck-mode-btn ${m.id === state.deckMode ? 'active' : ''}" data-deck-mode="${m.id}">
          <div class="deck-mode-top">
            <span class="deck-mode-name">${m.name}</span>
            <span class="deck-mode-badge">${m.count} 张</span>
          </div>
          <p class="deck-mode-desc">${m.desc}</p>
        </button>
      `
      ).join('');

      deckModeGrid.querySelectorAll('.deck-mode-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.deckMode = btn.dataset.deckMode;
          Sound.playChime(587.33, 0.22, 0.04);
          renderSetupView();
        });
      });
    }

    $('toggleReversed').checked = state.allowReversed;
    updateCharCounter();
  }

  function updateCharCounter() {
    const val = $('questionInput').value;
    $('charCounter').textContent = `${val.length} / 120`;
  }

  /* ========================================================================
     洗牌仪式视图
     ======================================================================== */
  let shuffleTimer = null;

  function enterShuffleView() {
    state.question = $('questionInput').value.trim();
    state.allowReversed = $('toggleReversed').checked;

    const echo = $('shuffleQuestionEcho');
    const topic = Data.TOPICS.find((t) => t.id === state.topicId) || Data.TOPICS[0];
    echo.textContent = state.question
      ? `“${state.question}”`
      : `「${topic.label}」· 静心默念你心中的困惑`;

    buildShuffleDeckVisual();
    switchView('shuffle');
    triggerShuffleMotion();
  }

  function buildShuffleDeckVisual() {
    const deck = $('shuffleDeck');
    const cardCount = 9;
    const offsets = [
      [-68, -28, -22],
      [66, -34, 24],
      [-74, 22, -16],
      [72, 26, 18],
      [0, -54, -8],
      [0, 52, 10],
      [-48, -48, -28],
      [50, 44, 26],
      [-26, 36, -14]
    ];
    deck.innerHTML = Array.from({ length: cardCount }, (_, i) => {
      const [dx, dy, rot] = offsets[i];
      return `<div class="shuffle-card" style="--i:${i};--dx:${dx};--dy:${dy};--rot:${rot};"></div>`;
    }).join('');
  }

  function triggerShuffleMotion() {
    const deck = $('shuffleDeck');
    const guide = $('shuffleGuide');
    const sourceDeck = Data.getDeckByMode(state.deckMode);
    const deckDesc = state.deckMode === 'major' ? '二十二张大阿卡纳' : '七十八张大小阿卡纳';
    state.shuffledDeck = Engine.secureShuffle(sourceDeck);

    deck.classList.remove('is-shuffling');
    void deck.offsetWidth;
    deck.classList.add('is-shuffling');
    guide.textContent = `正在打乱${deckDesc}星流……请深呼吸，将注意力柔和地放在你的问题上`;
    Sound.playShuffle();

    if (shuffleTimer) clearTimeout(shuffleTimer);
    shuffleTimer = setTimeout(() => {
      guide.textContent = `${deckDesc}洗牌已就绪，凭直觉点击「注入直觉并展牌」，或再洗一次`;
    }, 1500);
  }

  /* ========================================================================
     星弧抽牌视图
     ======================================================================== */
  function enterDrawView() {
    // 再次结合点击时刻进行一次切牌熵混合
    state.shuffledDeck = Engine.secureShuffle(state.shuffledDeck);
    state.selectedCards = [];

    const spread = getCurrentSpread();
    $('btnProceedReveal').classList.add('hidden');
    $('btnAutoDraw').classList.remove('hidden');
    $('btnAutoDraw').disabled = false;

    renderFanDeck();
    renderSlotTray();
    updateDrawHeader();
    switchView('draw');

    // 移动端自动滚到扇形中段方便左右滑动
    setTimeout(() => {
      const vp = $('deckFanViewport');
      if (vp && vp.scrollWidth > vp.clientWidth) {
        vp.scrollLeft = (vp.scrollWidth - vp.clientWidth) / 2;
      }
    }, 80);
  }

  function renderFanDeck() {
    const track = $('deckFanTrack');
    const vp = $('deckFanViewport');
    const prevBtn = $('btnDeckPrev');
    const nextBtn = $('btnDeckNext');
    const hint = $('drawScrollHint');
    const total = state.shuffledDeck.length;
    const isRibbon = total > 26;

    track.classList.toggle('is-ribbon', isRibbon);
    if (vp) vp.classList.toggle('is-ribbon-vp', isRibbon);
    if (prevBtn) prevBtn.classList.toggle('hidden', !isRibbon);
    if (nextBtn) nextBtn.classList.toggle('hidden', !isRibbon);
    if (hint) {
      hint.textContent = isRibbon
        ? `← 左右滑动、滚轮或点击两侧箭头，从 ${total} 张星辰牌河中凭直觉点选 →`
        : `← 左右滑动浏览全部 ${total} 张星辰牌背 →`;
      hint.classList.toggle('always-show', isRibbon);
    }

    const mid = (total - 1) / 2;

    track.innerHTML = state.shuffledDeck
      .map((_, idx) => {
        let rot = '0.00';
        let arcY = '0.0';
        if (isRibbon) {
          // 78张丝滑星辰牌河：轻盈波浪节奏，避免边缘过倾
          const wave = Math.sin((idx / total) * Math.PI * 3);
          rot = (wave * 2.4).toFixed(2);
          arcY = (Math.abs(wave) * 8).toFixed(1);
        } else {
          const offset = idx - mid;
          rot = (offset * 2.15).toFixed(2);
          arcY = (Math.pow(offset, 2) * 0.42).toFixed(1);
        }
        return `
          <button
            type="button"
            class="fan-card"
            data-fan-idx="${idx}"
            style="--arc-rot:${rot}deg; --arc-y:${arcY}px;"
            aria-label="第 ${idx + 1} 张牌背"
          ></button>
        `;
      })
      .join('');

    track.querySelectorAll('.fan-card').forEach((cardBtn) => {
      cardBtn.addEventListener('click', () => {
        const fanIdx = Number(cardBtn.dataset.fanIdx);
        pickFanCard(fanIdx, cardBtn);
      });
    });
  }

  function pickFanCard(fanIdx, btnEl) {
    const spread = getCurrentSpread();
    if (state.selectedCards.length >= spread.count) return;
    if (state.selectedCards.some((c) => c.fanIndex === fanIdx)) return;

    const chosen = state.shuffledDeck[fanIdx];
    const reversed = Engine.rollReversed(state.allowReversed);
    const slotIndex = state.selectedCards.length;

    state.selectedCards.push({
      cardId: chosen.id,
      reversed,
      fanIndex: fanIdx
    });

    if (btnEl) btnEl.classList.add('picked');
    Sound.playPick(slotIndex);

    renderSlotTray();
    updateDrawHeader();

    if (state.selectedCards.length === spread.count) {
      $('btnAutoDraw').classList.add('hidden');
      $('btnProceedReveal').classList.remove('hidden');
      showToast('星辰牌阵已集齐，准备揭晓命运启示');
    }
  }

  function autoDrawRemaining() {
    const spread = getCurrentSpread();
    const remain = spread.count - state.selectedCards.length;
    if (remain <= 0) return;

    $('btnAutoDraw').disabled = true;
    const available = [];
    for (let i = 0; i < state.shuffledDeck.length; i++) {
      if (!state.selectedCards.some((c) => c.fanIndex === i)) {
        available.push(i);
      }
    }
    const randomPick = Engine.secureShuffle(available).slice(0, remain);
    randomPick.forEach((fanIdx, step) => {
      setTimeout(() => {
        const btn = document.querySelector(`.fan-card[data-fan-idx="${fanIdx}"]`);
        pickFanCard(fanIdx, btn);
      }, step * 260);
    });
  }

  function renderSlotTray() {
    const spread = getCurrentSpread();
    const tray = $('slotTray');
    const filledCount = state.selectedCards.length;

    tray.innerHTML = spread.positions
      .map((pos, idx) => {
        const isFilled = idx < filledCount;
        const isCurrent = idx === filledCount;
        return `
          <div class="slot-box ${isFilled ? 'filled' : ''} ${isCurrent ? 'current' : ''}">
            <div class="slot-frame">${isFilled ? '' : idx + 1}</div>
            <span class="slot-label">${pos.short}</span>
          </div>
        `;
      })
      .join('');
  }

  function updateDrawHeader() {
    const spread = getCurrentSpread();
    const left = spread.count - state.selectedCards.length;
    if (left > 0) {
      const nextPos = spread.positions[state.selectedCards.length];
      $('drawTitle').textContent = `请凭直觉抽取第 ${state.selectedCards.length + 1} 张牌（还需 ${left} 张）`;
      $('drawSubtitle').textContent = `当前牌位：${nextPos.name} — ${nextPos.meaning}`;
    } else {
      $('drawTitle').textContent = `已集齐全部 ${spread.count} 张命运之牌`;
      $('drawSubtitle').textContent = '点击下方按钮，步入揭牌与深度解读殿堂';
    }
  }

  /* ========================================================================
     揭牌与深度解读视图
     ======================================================================== */
  function startRevealFromDraw() {
    const reading = {
      id: `rd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
      topicId: state.topicId,
      spreadId: state.spreadId,
      deckMode: state.deckMode,
      question: state.question,
      allowReversed: state.allowReversed,
      cards: state.selectedCards.map((c) => ({ cardId: c.cardId, reversed: c.reversed }))
    };

    saveReadingToHistory(reading);
    openRevealView(reading, false);
  }

  function openRevealView(reading, startFlipped = false) {
    state.currentReading = reading;
    state.currentSynthesis = Engine.synthesizeReading(reading);
    state.flippedSet = new Set();

    const syn = state.currentSynthesis;
    const deckLabel = reading.deckMode === 'major' ? '22大牌' : '78全库';
    $('revealTopicPill').textContent = `${syn.topic.icon} ${syn.topic.label}`;
    $('revealSpreadPill').textContent = `${syn.spread.name} · ${deckLabel}`;
    $('revealQuestion').textContent = reading.question
      ? `“${reading.question}”`
      : `「${syn.topic.label}」· 静心默念的星辰启示`;

    const board = $('spreadBoard');
    board.className = `spread-board layout-${syn.spread.layout}`;
    board.innerHTML = syn.drawn
      .map((d, idx) => {
        const reversedCls = d.reversed ? 'is-reversed' : '';
        const orientText = d.reversed ? '逆位' : '正位';
        return `
          <div class="tarot-slot-item ${startFlipped ? 'revealed' : ''}" data-slot="${idx}">
            <div class="tarot-pos-tag">${idx + 1}. ${d.pos.name}</div>
            <div class="tarot-card-scene ${startFlipped ? 'is-flipped' : ''}" data-slot="${idx}" role="button" tabindex="0" aria-label="翻开第${idx + 1}张牌">
              <div class="tarot-card-inner">
                <div class="tarot-card-face tarot-card-back">
                  <span class="tap-hint-badge">轻触揭牌</span>
                </div>
                <div class="tarot-card-face tarot-card-front ${d.reversed ? 'is-reversed-card' : ''}">
                  <img class="tarot-art-img ${reversedCls}" src="${d.card.image}" alt="${d.card.nameZh}" />
                  <span class="card-orientation-ribbon ${d.reversed ? 'ribbon-reversed' : 'ribbon-upright'}">${orientText}</span>
                </div>
              </div>
            </div>
            <div class="tarot-caption">
              <div class="tarot-caption-name">${formatCardTitle(d.card)}</div>
              <div class="tarot-caption-en">${d.card.nameEn}</div>
            </div>
          </div>
        `;
      })
      .join('');

    board.querySelectorAll('.tarot-card-scene').forEach((scene) => {
      const idx = Number(scene.dataset.slot);
      const handleAction = () => {
        if (state.flippedSet.has(idx)) {
          // 已翻开时点击可查看大图与正逆全解
          const d = syn.drawn[idx];
          openCardInspect(d.card.id, d.reversed ? 'reversed' : 'upright');
        } else {
          flipSlotCard(idx);
        }
      };
      scene.addEventListener('click', handleAction);
      scene.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleAction();
        }
      });
    });

    if (startFlipped) {
      syn.drawn.forEach((_, idx) => state.flippedSet.add(idx));
      $('revealControls').classList.add('hidden');
      $('revealTip').textContent = '点击任意已揭晓的牌面，可放大欣赏细节与完整牌义';
      renderReadingReport(syn);
      $('readingReport').classList.remove('hidden');
    } else {
      $('revealControls').classList.remove('hidden');
      $('revealTip').textContent = '轻触每一张牌面依次揭晓，或点击下方按钮一键翻牌';
      $('readingReport').classList.add('hidden');
    }

    switchView('reveal');
  }

  function flipSlotCard(idx) {
    if (state.flippedSet.has(idx)) return;
    const syn = state.currentSynthesis;
    const d = syn.drawn[idx];
    state.flippedSet.add(idx);

    const slotEl = document.querySelector(`.tarot-slot-item[data-slot="${idx}"]`);
    const sceneEl = document.querySelector(`.tarot-card-scene[data-slot="${idx}"]`);
    if (sceneEl) sceneEl.classList.add('is-flipped');
    if (slotEl) slotEl.classList.add('revealed');

    Sound.playFlip(d.reversed);

    if (state.flippedSet.size === syn.drawn.length) {
      $('revealControls').classList.add('hidden');
      $('revealTip').textContent = '全部牌面已揭晓 · 点击任意牌面可细览完整牌义';
      setTimeout(() => {
        renderReadingReport(syn);
        $('readingReport').classList.remove('hidden');
        Sound.playComplete();
        $('readingReport').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 620);
    }
  }

  function flipAllRemaining() {
    const syn = state.currentSynthesis;
    let delay = 0;
    syn.drawn.forEach((_, idx) => {
      if (!state.flippedSet.has(idx)) {
        setTimeout(() => flipSlotCard(idx), delay);
        delay += 260;
      }
    });
  }

  function renderReadingReport(syn) {
    $('reportOracle').textContent = `“${syn.headlineOracle}”`;
    $('reportPolarity').textContent = syn.polarityTitle;
    $('reportNarrative').textContent = syn.narrative;
    $('reportPolarityDesc').textContent = syn.polarityText;
    $('elementsNote').textContent = syn.elementInsight;

    const total = syn.drawn.length;
    $('elementsBars').innerHTML = Object.entries(Data.ELEMENTS_META)
      .map(([elKey, meta]) => {
        const count = syn.elementCounts[elKey] || 0;
        const pct = Math.round((count / total) * 100);
        return `
          <div class="el-meter">
            <div class="el-meter-head">
              <span style="color:${meta.color}">${meta.name}</span>
              <span>${count} 张</span>
            </div>
            <div class="el-track">
              <div class="el-fill" style="width:${pct}%; background:${meta.color}"></div>
            </div>
          </div>
        `;
      })
      .join('');

    const topicId = state.currentReading.topicId;
    $('cardDetailList').innerHTML = syn.drawn
      .map((d, idx) => {
        const topicGuide = Engine.getTopicGuidance(d.card, d.reversed, topicId);
        return `
          <article class="detail-card">
            <div class="detail-card-media">
              <div class="detail-thumb-frame ${d.reversed ? 'is-reversed-frame' : ''}" data-inspect-id="${d.card.id}" data-inspect-side="${d.reversed ? 'reversed' : 'upright'}" title="点击放大查看完整牌义">
                <img class="${d.reversed ? 'is-reversed' : ''}" src="${d.card.image}" alt="${d.card.nameZh}" loading="lazy" />
              </div>
              <div class="detail-astro">${d.card.element}元素 · ${d.card.astrology}</div>
            </div>
            <div class="detail-card-content">
              <div class="detail-top-meta">
                <span class="detail-pos-badge">牌位 ${idx + 1} · ${d.pos.name}</span>
                <span class="detail-arcana-badge">${getArcanaBadgeText(d.card)}</span>
                <span class="detail-orient-badge ${d.reversed ? 'reversed' : 'upright'}">${d.reversed ? '逆位 · 内在提醒' : '正位 · 顺势显化'}</span>
              </div>
              <h4 class="detail-card-heading">${formatCardTitle(d.card)}<span>${d.card.nameEn} · ${d.card.archetype}</span></h4>
              <p class="detail-pos-meaning">${d.pos.meaning}</p>
              <div class="keyword-row">
                ${d.side.keywords.map((k) => `<span class="keyword-tag">${k}</span>`).join('')}
              </div>
              <p class="detail-summary">${d.side.summary}</p>
              <div class="detail-sub-grid">
                <div class="detail-sub-box">
                  <h4>✦ ${topicGuide.label}</h4>
                  <p>${topicGuide.text}</p>
                </div>
                <div class="detail-sub-box">
                  <h4>✦ 行动建议</h4>
                  <p>${d.side.advice}</p>
                </div>
              </div>
              <p class="detail-symbolism"><strong>牌面意象：</strong>${d.card.symbolism}</p>
            </div>
          </article>
        `;
      })
      .join('');

    $('cardDetailList')
      .querySelectorAll('[data-inspect-id]')
      .forEach((el) => {
        el.addEventListener('click', () => {
          openCardInspect(Number(el.dataset.inspectId), el.dataset.inspectSide);
        });
      });
  }

  /* ========================================================================
     签文海报生成 & 文本复制
     ======================================================================== */
  async function handleGeneratePoster() {
    if (!state.currentReading || !state.currentSynthesis) return;
    showToast('正在绘制高清星辰签文海报……');
    try {
      const dataUrl = await Engine.renderReadingPoster(state.currentReading, state.currentSynthesis);
      $('posterPreviewImg').src = dataUrl;
      const dl = $('btnDownloadPoster');
      dl.href = dataUrl;
      dl.download = `meiling-tarot-${Date.now()}.png`;
      openModal('posterModal');
    } catch (err) {
      console.error(err);
      showToast('海报生成失败，请稍后重试');
    }
  }

  async function handleCopyShareText() {
    if (!state.currentReading || !state.currentSynthesis) return;
    const text = Engine.buildShareText(state.currentReading, state.currentSynthesis);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast('✦ 占卜解读文案已复制到剪贴板');
    } catch (_) {
      showToast('复制失败，请手动长按选择复制');
    }
  }

  /* ========================================================================
     占卜档案（LocalStorage）
     ======================================================================== */
  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      state.history = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(state.history)) state.history = [];
    } catch (_) {
      state.history = [];
    }
    updateHistoryBadge();
  }

  function saveReadingToHistory(reading) {
    state.history.unshift(reading);
    if (state.history.length > 30) {
      state.history = state.history.slice(0, 30);
    }
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
    } catch (_) {}
    updateHistoryBadge();
  }

  function updateHistoryBadge() {
    const badge = $('historyBadge');
    if (state.history.length > 0) {
      badge.textContent = String(state.history.length);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function renderHistoryDrawer() {
    const container = $('historyList');
    if (state.history.length === 0) {
      container.innerHTML = `<div class="history-empty">还没有星辰占卜档案。<br/>完成一次占卜后，记录会自动保存在这里。</div>`;
      return;
    }

    container.innerHTML = state.history
      .map((item) => {
        const spread = Data.SPREADS.find((s) => s.id === item.spreadId) || Data.SPREADS[0];
        const topic = Data.TOPICS.find((t) => t.id === item.topicId) || Data.TOPICS[0];
        const cardPills = item.cards
          .map((c) => {
            const card = Data.getCardById(c.cardId);
            return `<span class="mini-card-pill">${card ? card.nameZh : ''}${c.reversed ? '·逆' : ''}</span>`;
          })
          .join('');
        return `
          <div class="history-item" data-history-id="${item.id}">
            <div class="history-item-top">
              <span>${topic.label} · ${spread.name}</span>
              <span>${Engine.formatDate(item.createdAt)}</span>
            </div>
            <div class="history-item-q">${escapeHtml(item.question || '静心默念的星辰启示')}</div>
            <div class="history-item-cards">${cardPills}</div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('.history-item').forEach((el) => {
      el.addEventListener('click', () => {
        const record = state.history.find((h) => h.id === el.dataset.historyId);
        if (record) {
          closeModal('historyModal');
          openRevealView(record, true);
        }
      });
    });
  }

  /* ========================================================================
     七十八张完整塔罗牌义图鉴
     ======================================================================== */
  let codexSuit = 'all';
  let codexQuery = '';

  function renderCodexCardsHtml(cards) {
    return `
      <div class="codex-grid">
        ${cards
          .map(
            (c) => `
          <button type="button" class="codex-card" data-card-id="${c.id}">
            <img src="${c.image}" alt="${c.nameZh}" loading="lazy" />
            <div class="codex-card-name">${formatCardTitle(c)}</div>
            <div class="codex-card-sub">${c.element} · ${c.nameEn}</div>
          </button>
        `
          )
          .join('')}
      </div>
    `;
  }

  function renderCodexGrid() {
    const q = codexQuery.trim().toLowerCase();
    const filtered = Data.ALL_CARDS.filter((c) => {
      if (codexSuit !== 'all' && c.suit !== codexSuit) return false;
      if (!q) return true;
      const haystack = [
        c.nameZh,
        c.nameEn,
        c.numeral,
        c.suitCn,
        c.element,
        c.astrology,
        c.archetype,
        c.upright.keywords.join(' '),
        c.reversed.keywords.join(' ')
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    const body = $('codexBody');
    if (filtered.length === 0) {
      body.innerHTML = `<div class="history-empty">没有找到与「${escapeHtml(codexQuery)}」相关的塔罗牌，请换个关键词试试。</div>`;
      return;
    }

    if (codexSuit === 'all' && !q) {
      const groups = [
        { key: 'major', title: '☀ 大阿卡纳 · 灵魂主轴（22 张）' },
        { key: 'wands', title: '🜂 权杖牌组 · 火元素 · 意志与行动（14 张）' },
        { key: 'cups', title: '🜄 圣杯牌组 · 水元素 · 情感与直觉（14 张）' },
        { key: 'swords', title: '🜁 宝剑牌组 · 风元素 · 理智与抉择（14 张）' },
        { key: 'pentacles', title: '🜃 星币牌组 · 土元素 · 物质与丰盛（14 张）' }
      ];
      body.innerHTML = groups
        .map((g) => {
          const cards = filtered.filter((c) => c.suit === g.key);
          return `
            <div class="codex-group">
              <div class="codex-group-title">${g.title}</div>
              ${renderCodexCardsHtml(cards)}
            </div>
          `;
        })
        .join('');
    } else {
      body.innerHTML = renderCodexCardsHtml(filtered);
    }

    body.querySelectorAll('.codex-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        openCardInspect(Number(btn.dataset.cardId), 'upright');
      });
    });
  }

  function openCardInspect(cardId, initialSide = 'upright') {
    const card = Data.getCardById(cardId);
    if (!card) return;

    let activeSide = initialSide;

    function renderInspectContent() {
      const side = activeSide === 'reversed' ? card.reversed : card.upright;
      $('inspectHeadTitle').innerHTML = `
        <span class="section-kicker">${getArcanaBadgeText(card)} · ${card.element}元素 · ${card.astrology}</span>
        <h3>${formatCardTitle(card)} · ${card.nameEn}</h3>
      `;
      $('inspectBody').innerHTML = `
        <div class="inspect-layout">
          <div class="inspect-art">
            <img class="${activeSide === 'reversed' ? 'is-reversed' : ''}" src="${card.image}" alt="${card.nameZh}" />
          </div>
          <div>
            <div class="inspect-tabs">
              <button type="button" class="inspect-tab ${activeSide === 'upright' ? 'active' : ''}" data-side="upright">正位释义</button>
              <button type="button" class="inspect-tab ${activeSide === 'reversed' ? 'active' : ''}" data-side="reversed">逆位释义</button>
            </div>
            <div class="keyword-row">
              ${side.keywords.map((k) => `<span class="keyword-tag">${k}</span>`).join('')}
            </div>
            <p class="detail-summary"><strong>灵魂箴言：</strong>“${side.oracle}”</p>
            <p class="detail-summary">${side.summary}</p>
            <div class="detail-sub-grid">
              <div class="detail-sub-box"><h4>♡ 爱情情感</h4><p>${side.love}</p></div>
              <div class="detail-sub-box"><h4>❖ 事业学业</h4><p>${side.career}</p></div>
              <div class="detail-sub-box"><h4>◈ 财富抉择</h4><p>${side.wealth}</p></div>
              <div class="detail-sub-box"><h4>✦ 行动建议</h4><p>${side.advice}</p></div>
            </div>
            <p class="detail-symbolism"><strong>原型与意象（${card.archetype}）：</strong>${card.symbolism}</p>
          </div>
        </div>
      `;

      $('inspectBody')
        .querySelectorAll('.inspect-tab')
        .forEach((tab) => {
          tab.addEventListener('click', () => {
            activeSide = tab.dataset.side;
            renderInspectContent();
          });
        });
    }

    renderInspectContent();
    openModal('cardInspectModal');
  }

  /* ========================================================================
     通用弹窗管理 & 辅助函数
     ======================================================================== */
  function openModal(id) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  }

  function getCurrentSpread() {
    return Data.SPREADS.find((s) => s.id === state.spreadId) || Data.SPREADS[0];
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function syncSoundIcon() {
    const btn = $('btnSound');
    const icon = $('soundIcon');
    btn.classList.toggle('is-muted', !Sound.enabled);
    icon.textContent = Sound.enabled ? '♪' : '✕';
  }

  /* ========================================================================
     事件绑定与初始化
     ======================================================================== */
  function bindEvents() {
    $('btnHome').addEventListener('click', () => switchView('welcome'));

    $('btnStartRitual').addEventListener('click', () => {
      Sound.playChime(523.25, 0.35, 0.055);
      renderSetupView();
      switchView('setup');
    });

    $('btnQuickDaily').addEventListener('click', () => {
      Sound.playChime(659.25, 0.38, 0.06);
      state.topicId = 'general';
      state.spreadId = 'daily';
      state.question = '今日宇宙最想传递给我的启示是什么？';
      state.allowReversed = true;
      $('questionInput').value = state.question;
      renderSetupView();
      enterShuffleView();
    });

    $('btnBackWelcome').addEventListener('click', () => switchView('welcome'));

    $('questionInput').addEventListener('input', () => {
      state.question = $('questionInput').value;
      updateCharCounter();
    });

    $('toggleReversed').addEventListener('change', (e) => {
      state.allowReversed = e.target.checked;
    });

    $('btnToShuffle').addEventListener('click', enterShuffleView);
    $('btnReshuffle').addEventListener('click', triggerShuffleMotion);
    $('btnFinishShuffle').addEventListener('click', enterDrawView);

    $('btnAutoDraw').addEventListener('click', autoDrawRemaining);
    $('btnProceedReveal').addEventListener('click', startRevealFromDraw);

    // 78张星辰牌河左右导航 + 桌面鼠标滚轮横向滑动
    const deckVp = $('deckFanViewport');
    const prevBtn = $('btnDeckPrev');
    const nextBtn = $('btnDeckNext');
    if (prevBtn && deckVp) {
      prevBtn.addEventListener('click', () => {
        deckVp.scrollBy({ left: -Math.max(280, deckVp.clientWidth * 0.65), behavior: 'smooth' });
      });
    }
    if (nextBtn && deckVp) {
      nextBtn.addEventListener('click', () => {
        deckVp.scrollBy({ left: Math.max(280, deckVp.clientWidth * 0.65), behavior: 'smooth' });
      });
    }
    if (deckVp) {
      deckVp.addEventListener(
        'wheel',
        (e) => {
          if (deckVp.scrollWidth > deckVp.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            deckVp.scrollLeft += e.deltaY * 1.1;
          }
        },
        { passive: false }
      );
    }

    $('btnFlipAll').addEventListener('click', flipAllRemaining);
    $('btnGeneratePoster').addEventListener('click', handleGeneratePoster);
    $('btnCopyText').addEventListener('click', handleCopyShareText);
    $('btnNewReading').addEventListener('click', () => {
      state.question = '';
      $('questionInput').value = '';
      renderSetupView();
      switchView('setup');
    });

    // 音效开关
    $('btnSound').addEventListener('click', () => {
      const enabled = Sound.toggle();
      syncSoundIcon();
      showToast(enabled ? '已开启星辰仪式音效' : '已静音');
    });

    // 占卜档案抽屉
    $('btnHistory').addEventListener('click', () => {
      renderHistoryDrawer();
      openModal('historyModal');
    });

    $('btnClearHistory').addEventListener('click', () => {
      if (state.history.length === 0) return;
      state.history = [];
      try {
        localStorage.removeItem(HISTORY_KEY);
      } catch (_) {}
      updateHistoryBadge();
      renderHistoryDrawer();
      showToast('已清空全部占卜档案');
    });

    // 图鉴弹窗
    $('btnCodex').addEventListener('click', () => {
      renderCodexGrid();
      openModal('codexModal');
    });

    const codexSearch = $('codexSearchInput');
    if (codexSearch) {
      codexSearch.addEventListener('input', () => {
        codexQuery = codexSearch.value;
        renderCodexGrid();
      });
    }

    $('codexFilters')
      .querySelectorAll('.filter-pill')
      .forEach((pill) => {
        pill.addEventListener('click', () => {
          codexSuit = pill.dataset.suit;
          $('codexFilters')
            .querySelectorAll('.filter-pill')
            .forEach((p) => p.classList.toggle('active', p === pill));
          renderCodexGrid();
        });
      });

    // 通用关闭按钮与遮罩点击关闭
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });

    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.classList.add('hidden');
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-overlay:not(.hidden)').forEach((m) => m.classList.add('hidden'));
      }
    });
  }

  function init() {
    initStarfield();
    loadHistory();
    syncSoundIcon();
    renderSetupView();
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
