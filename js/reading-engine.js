/**
 * 美灵塔罗 · 智能解读合成与签文海报生成引擎
 * 结合牌阵位次、正逆位格局、四元素分布与问卜主题生成连贯的综合启示，
 * 并支持在前端纯 Canvas 绘制高颜值塔罗签文海报（PNG导出）。
 */

(function (global) {
  'use strict';

  const Data = global.MeilingTarotData;

  /**
   * 使用 Web Crypto + 时间熵进行公平洗牌（Fisher-Yates）
   */
  function secureShuffle(items) {
    const arr = items.slice();
    const randomBuf = new Uint32Array(arr.length);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(randomBuf);
    } else {
      for (let i = 0; i < arr.length; i++) {
        randomBuf[i] = Math.floor(Math.random() * 0xffffffff);
      }
    }
    const timeSalt = (Date.now() & 0xffff) ^ Math.floor(performance.now() * 100);
    for (let i = arr.length - 1; i > 0; i--) {
      const mixed = (randomBuf[i] ^ ((timeSalt * (i + 17)) >>> 0)) >>> 0;
      const j = mixed % (i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /**
   * 决定单张牌是否为逆位（开启逆位时约 35% 概率，符合真实塔罗体感）
   */
  function rollReversed(allowReversed) {
    if (!allowReversed) return false;
    const buf = new Uint32Array(1);
    let ratio = Math.random();
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(buf);
      ratio = buf[0] / 0xffffffff;
    }
    return ratio < 0.35;
  }

  /**
   * 获取指定主题下的专属释义字段
   */
  function getTopicGuidance(card, isReversed, topicId) {
    const side = isReversed ? card.reversed : card.upright;
    if (topicId === 'love') return { label: '情感指引', text: side.love };
    if (topicId === 'career') return { label: '事业与学业', text: side.career };
    if (topicId === 'wealth') return { label: '财富与抉择', text: side.wealth };
    if (topicId === 'growth') return { label: '内在课题', text: side.advice };
    return { label: '生活落点', text: `${side.career.split('。')[0]}。${side.advice}` };
  }

  /**
   * 合成整组牌阵的「美灵综合启示」
   */
  function synthesizeReading(reading) {
    const spread = Data.SPREADS.find((s) => s.id === reading.spreadId) || Data.SPREADS[0];
    const topic = Data.TOPICS.find((t) => t.id === reading.topicId) || Data.TOPICS[0];
    const drawn = reading.cards.map((entry, idx) => {
      const card = Data.getCardById(entry.cardId);
      const pos = spread.positions[idx] || { name: `牌位 ${idx + 1}`, short: `位${idx + 1}`, meaning: '' };
      const side = entry.reversed ? card.reversed : card.upright;
      return { card, reversed: entry.reversed, pos, side };
    });

    // 1. 元素统计
    const elementCounts = { 火: 0, 水: 0, 风: 0, 土: 0 };
    drawn.forEach((d) => {
      if (elementCounts[d.card.element] !== undefined) {
        elementCounts[d.card.element] += 1;
      }
    });

    const sortedElements = Object.entries(elementCounts).sort((a, b) => b[1] - a[1]);
    const dominantElement = sortedElements[0][0];
    const dominantMeta = Data.ELEMENTS_META[dominantElement];
    const missingElements = sortedElements.filter(([, count]) => count === 0).map(([el]) => el);

    // 2. 正逆位能量平衡
    const reversedCount = drawn.filter((d) => d.reversed).length;
    const total = drawn.length;
    let polarityTitle = '星流顺畅 · 显化共振';
    let polarityText = '本次牌面以正位能量为主导，说明外在局势与你的内在意图高度同频，顺势行动便能迎来明朗回响。';

    if (total === 1) {
      if (reversedCount === 1) {
        polarityTitle = '向内校准 · 温柔提醒';
        polarityText = '这张牌以逆位现身，并非否定或厄运，而是邀请你放慢半拍，看见被忽略的内在盲区或情绪阻滞，校准之后便能重归顺遂。';
      } else {
        polarityTitle = '星辰正位 · 清晰指引';
        polarityText = '牌面能量纯粹明亮，直指当下最关键的核心主题，顺着这份清晰启示迈出行动即可。';
      }
    } else if (reversedCount === total) {
      polarityTitle = '深度内省 · 破局前夜';
      polarityText = '多张逆位汇聚，说明真正的转机此刻藏在你的内在觉察里，而非盲目向外奔忙。先停下来理顺旧心结与节奏，局面便会豁然开朗。';
    } else if (reversedCount >= Math.ceil(total / 2)) {
      polarityTitle = '调频过渡 · 蓄力待发';
      polarityText = '牌阵中逆位占比较高，意味着事态正处在调整与沉淀期。不必急于一步到位，先化解牌面提示的细微卡点，后续推进会顺畅许多。';
    } else if (reversedCount > 0) {
      polarityTitle = '阴阳相济 · 有破有立';
      polarityText = '正位与逆位交织，呈现出机遇与微小功课并存的真实图景：把握正位带来的顺风助力，同时温柔修补逆位提醒的细节，结局大有可为。';
    }

    // 3. 按牌阵结构生成连贯叙事段落
    let narrative = '';
    const formatCardRef = (d) => `「${d.card.nameZh}·${d.reversed ? '逆位' : '正位'}」`;

    if (spread.id === 'daily') {
      const d0 = drawn[0];
      narrative = `围绕你关注的「${topic.label}」，今日落入牌桌的核心牌是${formatCardRef(d0)}（关键词：${d0.side.keywords.slice(0, 2).join('、')}）。${d0.side.summary} 建议你将这份能量落在实处：${d0.side.advice}`;
    } else if (spread.id === 'timeflow') {
      const [past, present, future] = drawn;
      narrative = `在「${topic.label}」的时间脉络里，过去由${formatCardRef(past)}奠定底色，呼应着「${past.side.keywords[0]}」的伏笔；行至当下，${formatCardRef(present)}成为核心场域，提醒你正视「${present.side.keywords[0]}与${present.side.keywords[1]}」；若沿此脉络顺势延展，未来的${formatCardRef(future)}将把局势引向「${future.side.keywords[0]}」的新风景。眼下最关键的一步，是吸收当下之牌的智慧：${present.side.advice}`;
    } else if (spread.id === 'crossroads') {
      const [mind, optA, optB] = drawn;
      narrative = `面对这次抉择，你当下的真实心境映照在${formatCardRef(mind)}之中（${mind.side.keywords.slice(0, 2).join('、')}）。若走向【选择 A】，${formatCardRef(optA)}呈现出「${optA.side.keywords.slice(0, 2).join('、')}」的能量轨迹——${optA.side.summary.split('。')[0]}；若转向【选择 B】，${formatCardRef(optB)}则带来「${optB.side.keywords.slice(0, 2).join('、')}」的体验——${optB.side.summary.split('。')[0]}。两条路径并无绝对对错，唯取决于你当下更渴望拥有哪一种状态。`;
    } else {
      const [core, help, block, advice, outcome] = drawn;
      narrative = `从星芒五牌的全景视角审视「${topic.label}」：事件核心落于${formatCardRef(core)}，你的隐藏王牌在于${formatCardRef(help)}赋予的「${help.side.keywords[0]}」助力；需要温柔留意的盲区是${formatCardRef(block)}所折射的「${block.side.keywords[0]}」。星辰给出的破局之钥正是${formatCardRef(advice)}——${advice.side.advice} 当你整合这些觉察，最终走向的${formatCardRef(outcome)}将引领你迈向「${outcome.side.keywords.slice(0, 2).join('、')}」的阶段成果。`;
    }

    // 4. 提炼本局灵魂箴言（取核心或最终牌的 oracle）
    const anchorCard = spread.id === 'pentagram' ? drawn[3] : drawn[drawn.length - 1];
    const headlineOracle = anchorCard.side.oracle;

    // 5. 大小阿卡纳结构与元素补充建议
    const majorCount = drawn.filter((d) => d.card.arcana === 'major').length;
    const minorCount = total - majorCount;
    let arcanaNote = '';
    if (reading.deckMode !== 'major') {
      if (total === 1) {
        arcanaNote =
          majorCount === 1
            ? '本次抽中大阿卡纳，提示此事牵动较深层的人生课题或重要转折节点。'
            : `本次抽中小阿卡纳（${drawn[0].card.suitCn}牌组），指引聚焦于眼下具体的日常行动、人际互动与可立即掌控的细节。`;
      } else if (majorCount === total) {
        arcanaNote = '整组牌阵全为大阿卡纳，象征高维灵魂课题与人生重要拐点正在汇流，请给予此事足够的敬畏与专注。';
      } else if (majorCount === 0) {
        arcanaNote = '整组牌阵均落于小阿卡纳，说明局势的主导权牢牢握在你自己的日常选择与执行节奏之中，调整具体做法即可改写走向。';
      } else if (majorCount >= Math.ceil(total / 2)) {
        arcanaNote = `牌阵包含 ${majorCount} 张大阿卡纳与 ${minorCount} 张小阿卡纳，宏观命定课题与现实落点交织，既要顺应大势，也要稳抓细节。`;
      } else {
        arcanaNote = `牌阵以 ${minorCount} 张小阿卡纳为主、辅以 ${majorCount} 张大阿卡纳，既有清晰可执行的日常指引，也暗藏值得留意的长期成长契机。`;
      }
    }

    const baseElementInsight =
      total === 1
        ? `此牌归属${dominantMeta.name}（${dominantMeta.traits}），${dominantMeta.dominantNote}`
        : `${dominantMeta.dominantNote}${
            missingElements.length > 0 && missingElements.length <= 2
              ? ` 此外，牌面中暂未出现${missingElements.join('、')}元素，${Data.ELEMENTS_META[missingElements[0]].lackingNote}`
              : ''
          }`;

    const elementInsight = arcanaNote ? `${arcanaNote} ${baseElementInsight}` : baseElementInsight;

    return {
      spread,
      topic,
      drawn,
      majorCount,
      minorCount,
      elementCounts,
      dominantElement,
      dominantMeta,
      polarityTitle,
      polarityText,
      narrative,
      elementInsight,
      headlineOracle
    };
  }

  function formatCardLabel(card) {
    return card.arcana === 'major' ? `${card.numeral} · ${card.nameZh}` : card.nameZh;
  }

  /**
   * 生成便于复制到微信/笔记的纯文本占卜摘要
   */
  function buildShareText(reading, synthesis) {
    const dateStr = formatDate(reading.createdAt);
    const deckLabel = reading.deckMode === 'major' ? '22大阿卡纳' : '78张完整牌库';
    const lines = [
      `✦ 美灵塔罗 · 星辰占卜记录 ✦`,
      `时间：${dateStr}`,
      `主题：${synthesis.topic.label} ｜ 牌阵：${synthesis.spread.name}（${deckLabel}）`,
      reading.question ? `问卜：${reading.question}` : `问卜：静心默念`,
      ``,
      `【抽得牌面】`,
      ...synthesis.drawn.map(
        (d, i) =>
          `${i + 1}. ${d.pos.name}：${formatCardLabel(d.card)}（${d.reversed ? '逆位' : '正位'}）· ${d.side.keywords.slice(0, 3).join(' / ')}`
      ),
      ``,
      `【美灵综合启示】`,
      synthesis.narrative,
      ``,
      `【星辰箴言】`,
      `“${synthesis.headlineOracle}”`,
      ``,
      `—— 美灵塔罗 Meiling Celestial Tarot`
    ];
    return lines.join('\n');
  }

  function formatDate(ts) {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  /**
   * 纯前端 Canvas 渲染高颜值竖版塔罗签文海报
   */
  async function renderReadingPoster(reading, synthesis) {
    const W = 900;
    const count = synthesis.drawn.length;
    const H = count === 1 ? 1480 : count <= 3 ? 1560 : 1720;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 1. 深邃午夜星空渐变背景
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#090817');
    bgGrad.addColorStop(0.5, '#130F29');
    bgGrad.addColorStop(1, '#080713');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 柔和金色光晕
    const radGlow = ctx.createRadialGradient(W / 2, 340, 20, W / 2, 340, 480);
    radGlow.addColorStop(0, 'rgba(212, 175, 106, 0.16)');
    radGlow.addColorStop(0.6, 'rgba(124, 92, 189, 0.08)');
    radGlow.addColorStop(1, 'rgba(9, 8, 23, 0)');
    ctx.fillStyle = radGlow;
    ctx.fillRect(0, 0, W, H);

    // 点缀星尘
    ctx.save();
    for (let i = 0; i < 95; i++) {
      const sx = ((i * 197 + 41) % (W - 60)) + 30;
      const sy = ((i * 313 + 73) % (H - 60)) + 30;
      const sr = (i % 3 === 0 ? 1.8 : 1.0);
      ctx.fillStyle = `rgba(244, 224, 178, ${0.18 + (i % 5) * 0.12})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. 鎏金双层复古画框
    ctx.strokeStyle = 'rgba(212, 175, 106, 0.55)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 28, 28, W - 56, H - 56, 22);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(212, 175, 106, 0.22)';
    ctx.lineWidth = 1;
    roundRectPath(ctx, 40, 40, W - 80, H - 80, 16);
    ctx.stroke();

    // 3. 顶部标题区
    ctx.textAlign = 'center';
    ctx.fillStyle = '#D4AF6A';
    ctx.font = '600 18px "PingFang SC", "Noto Serif SC", serif';
    ctx.fillText('✦  M E I L I N G   C E L E S T I A L   T A R O T  ✦', W / 2, 92);

    ctx.fillStyle = '#F6EFE2';
    ctx.font = '600 40px "Noto Serif SC", "Songti SC", "STSong", serif';
    ctx.fillText('美 灵 塔 罗 · 星 辰 签 文', W / 2, 148);

    ctx.fillStyle = 'rgba(232, 220, 200, 0.72)';
    ctx.font = '400 21px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(
      `${synthesis.topic.label}  ·  ${synthesis.spread.name}  ·  ${formatDate(reading.createdAt)}`,
      W / 2,
      190
    );

    // 问卜语句
    let cursorY = 232;
    if (reading.question) {
      ctx.fillStyle = 'rgba(212, 175, 106, 0.92)';
      ctx.font = '500 22px "Noto Serif SC", "PingFang SC", serif';
      const qLines = wrapText(ctx, `“${reading.question}”`, W - 160).slice(0, 2);
      qLines.forEach((line) => {
        ctx.fillText(line, W / 2, cursorY);
        cursorY += 32;
      });
      cursorY += 12;
    } else {
      cursorY += 14;
    }

    // 4. 加载并绘制卡牌图像
    const loadedImages = await Promise.all(
      synthesis.drawn.map((d) => loadImageSafe(d.card.image))
    );

    if (count === 1) {
      const cardW = 300;
      const cardH = 450;
      const x = (W - cardW) / 2;
      drawPosterCard(ctx, loadedImages[0], synthesis.drawn[0], x, cursorY, cardW, cardH);
      cursorY += cardH + 78;
    } else if (count <= 3) {
      const cardW = 226;
      const cardH = 339;
      const gap = 36;
      const totalW = count * cardW + (count - 1) * gap;
      const startX = (W - totalW) / 2;
      synthesis.drawn.forEach((d, idx) => {
        const x = startX + idx * (cardW + gap);
        drawPosterCard(ctx, loadedImages[idx], d, x, cursorY, cardW, cardH);
      });
      cursorY += cardH + 86;
    } else {
      // 5张牌：上3下2优雅排布
      const cardW = 196;
      const cardH = 294;
      const gap = 32;
      const topTotalW = 3 * cardW + 2 * gap;
      const topStartX = (W - topTotalW) / 2;
      for (let i = 0; i < 3; i++) {
        drawPosterCard(ctx, loadedImages[i], synthesis.drawn[i], topStartX + i * (cardW + gap), cursorY, cardW, cardH);
      }
      cursorY += cardH + 76;
      const botTotalW = 2 * cardW + gap;
      const botStartX = (W - botTotalW) / 2;
      for (let i = 3; i < 5; i++) {
        drawPosterCard(ctx, loadedImages[i], synthesis.drawn[i], botStartX + (i - 3) * (cardW + gap), cursorY, cardW, cardH);
      }
      cursorY += cardH + 82;
    }

    // 5. 灵魂箴言高亮框
    const boxX = 76;
    const boxW = W - 152;
    ctx.font = '600 26px "Noto Serif SC", "Songti SC", serif';
    const oracleLines = wrapText(ctx, `“${synthesis.headlineOracle}”`, boxW - 64);
    const oracleBoxH = Math.max(106, oracleLines.length * 40 + 48);

    ctx.fillStyle = 'rgba(212, 175, 106, 0.09)';
    ctx.strokeStyle = 'rgba(212, 175, 106, 0.42)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, boxX, cursorY, boxW, oracleBoxH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F5DFB0';
    ctx.textAlign = 'center';
    let oy = cursorY + 48;
    oracleLines.forEach((line) => {
      ctx.fillText(line, W / 2, oy);
      oy += 40;
    });
    cursorY += oracleBoxH + 40;

    // 6. 综合启示正文
    ctx.textAlign = 'left';
    ctx.fillStyle = '#D4AF6A';
    ctx.font = '600 22px "Noto Serif SC", "PingFang SC", serif';
    ctx.fillText(`✦  美灵综合启示 · ${synthesis.polarityTitle}`, boxX, cursorY);
    cursorY += 38;

    ctx.fillStyle = 'rgba(244, 236, 224, 0.9)';
    ctx.font = '400 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    const maxBodyLines = Math.max(4, Math.floor((H - cursorY - 120) / 36));
    const bodyLines = wrapText(ctx, synthesis.narrative, boxW).slice(0, maxBodyLines);
    bodyLines.forEach((line) => {
      ctx.fillText(line, boxX, cursorY);
      cursorY += 36;
    });

    // 7. 底部印章与落款
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(212, 175, 106, 0.25)';
    ctx.beginPath();
    ctx.moveTo(120, H - 102);
    ctx.lineTo(W - 120, H - 102);
    ctx.stroke();

    ctx.fillStyle = 'rgba(212, 175, 106, 0.72)';
    ctx.font = '400 18px "PingFang SC", sans-serif';
    ctx.fillText('愿星辰照见你的内在微光  ·  美灵塔罗 Meiling Tarot', W / 2, H - 64);

    return canvas.toDataURL('image/png');
  }

  function drawPosterCard(ctx, img, d, x, y, w, h) {
    ctx.save();
    // 阴影
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;

    roundRectPath(ctx, x, y, w, h, 14);
    ctx.fillStyle = '#18142E';
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // 裁剪绘制牌面（逆位旋转180度）
    ctx.save();
    roundRectPath(ctx, x + 3, y + 3, w - 6, h - 6, 11);
    ctx.clip();
    if (img) {
      if (d.reversed) {
        ctx.translate(x + w / 2, y + h / 2);
        ctx.rotate(Math.PI);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      } else {
        ctx.drawImage(img, x, y, w, h);
      }
    } else {
      ctx.fillStyle = '#221C42';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#D4AF6A';
      ctx.textAlign = 'center';
      ctx.font = '600 28px serif';
      ctx.fillText(d.card.numeral, x + w / 2, y + h / 2);
    }
    ctx.restore();

    // 金色描边
    ctx.strokeStyle = d.reversed ? 'rgba(182, 152, 238, 0.8)' : 'rgba(212, 175, 106, 0.85)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, x, y, w, h, 14);
    ctx.stroke();

    // 牌位与名称文字
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(212, 175, 106, 0.85)';
    ctx.font = '500 17px "PingFang SC", sans-serif';
    ctx.fillText(d.pos.name, x + w / 2, y + h + 28);

    ctx.fillStyle = '#F6EFE2';
    ctx.font = '600 19px "Noto Serif SC", "PingFang SC", serif';
    ctx.fillText(`${formatCardLabel(d.card)} (${d.reversed ? '逆位' : '正位'})`, x + w / 2, y + h + 56);
    ctx.restore();
  }

  function loadImageSafe(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapText(ctx, text, maxWidth) {
    const lines = [];
    let current = '';
    for (const ch of text) {
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = ch;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  global.MeilingEngine = {
    secureShuffle,
    rollReversed,
    getTopicGuidance,
    synthesizeReading,
    buildShareText,
    formatDate,
    renderReadingPoster
  };
})(window);
