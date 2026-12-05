window.__ModuleLoader__.load({
  id: 'dshm-token-sync',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const tokenURL = 'https://github.com/settings/personal-access-tokens/new';
    const repoCreateURL = 'https://github.com/new';
    const dashboardArchive = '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';
    const templateName = 'dshm-token-dashboard-starter.zip';
    const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
    const pollMs = 15_000;
    const labelPattern = /^[\p{L}\p{N} ._()（）-]{1,32}$/u;
    const repositoryPattern = /^([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\/([A-Za-z0-9._-]{1,100})$/;
    const phases = {
      setup: '尚未连接', paused: '已暂停自动同步', checking: '正在检查并同步',
      'insights-not-ready': '上下文洞察尚未就绪，稍后重试', 'no-usable-days': '暂无可同步的每日汇总',
      'waiting-for-credential': '需要配置本机令牌', synced: '已同步到 GitHub', 'no-changes': '本次检查没有新变化',
      partial: '仍有待同步项或冲突；不会覆盖冲突数据', 'will-retry': '本次同步未完成，稍后重试',
      'migration-required': '需要迁移旧版同步数据；请勿创建替代设备标识',
      'configuration-error': '本机同步配置异常，请检查设置',
    };
    const errors = {
      INVALID_INPUT: '请确认目标仓库、设备名和令牌的格式后重试。',
      FORBIDDEN: '本机拒绝了请求。请在提供此设置的 Host 上使用本机所有者会话。',
      BUSY: '本机正在处理另一个同步操作，请稍后再试。',
      MISSING_CREDENTIAL: '本机没有可用令牌，请填写新的细粒度令牌。',
      MIGRATION_REQUIRED: '检测到旧版同步数据。请先迁移旧数据，避免重复计算。',
      NOT_PRIVATE_PERSONAL: '目标不是私有个人仓库，已停止操作。',
      WRONG_BRANCH: '目标仓库的默认分支不符合要求，已停止操作。',
      AUTHENTICATION: 'GitHub 未接受此令牌；请检查它是否失效、过期或已吊销。',
      PERMISSION: 'GitHub 拒绝访问；请检查令牌是否仅选择了目标仓库，并授予 Contents 读取和写入权限。',
      REPOSITORY_NOT_FOUND: 'GitHub 找不到目标仓库，或者此令牌没有该仓库的访问权限。',
      REPOSITORY_LOCKED: '此 Host 已绑定目标仓库，暂停同步也不会解除绑定。请刷新状态并使用已绑定的仓库。',
      RATE_LIMIT: 'GitHub 限制了请求频率，请稍后重试。',
      NETWORK: '网络请求失败，请检查本机能否连接 GitHub 后重试。',
      BAD_RESPONSE: '收到无法识别的响应，请稍后重试。',
      STORAGE: '本机无法读取或保存同步设置。',
      NOT_ENABLED: '当前 Host 尚未开启同步。',
    };
    const messages = { connect: '正在验证连接…', pause: '正在暂停…', sync: '正在请求同步…' };
    const lookup = (labels, key, fallback) => typeof key === 'string' && Object.hasOwn(labels, key) ? labels[key] : fallback;
    const link = (href, title) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, title);
    function validRepository(value) {
      if (typeof value !== 'string') return false;
      const match = repositoryPattern.exec(value);
      return Boolean(match && match[0] === value && match[1].length <= 39 &&
        match[2] !== '.' && match[2] !== '..' && !/\.git$/i.test(match[2]));
    }
    const count = value => Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString() : '—';
    const tone = phase => ['configuration-error', 'will-retry'].includes(phase) ? 'error' :
      ['waiting-for-credential', 'migration-required', 'partial', 'insights-not-ready'].includes(phase) ? 'warn' :
      ['synced', 'no-changes'].includes(phase) ? 'success' : phase === 'checking' ? 'brand' : 'idle';
    const css = `
.dts{--bg:var(--dsw-alias-bg-layer-1);--nested:var(--dsw-alias-bg-layer-2);--edge:var(--dsw-alias-border-l1);--strong:var(--dsw-alias-border-l2);--ink:var(--dsw-alias-label-primary);--muted:var(--dsw-alias-label-secondary);--brand:var(--dsw-alias-brand-primary);--ok:var(--dsw-alias-state-success-primary);--warn:var(--dsw-alias-state-warn-primary);--error:var(--dsw-alias-state-error-primary);color:var(--ink);display:grid;gap:14px;max-width:840px;min-width:0;margin:0 auto;font-size:14px;line-height:1.55}
.dts *{box-sizing:border-box}.dts :where(h2,h3,p,dl,dd){margin:0}.dts h2{font-size:clamp(22px,4vw,30px);line-height:1.18;letter-spacing:-.03em}.dts h3{font-size:16px;line-height:1.3}.dts a{color:var(--brand);overflow-wrap:anywhere;text-decoration:underline;text-underline-offset:.2em}.dts .dts-muted,.dts small{color:var(--muted)}
.dts .dts-hero,.dts .dts-card{border:1px solid var(--edge);background:var(--bg);border-radius:16px;padding:clamp(14px,3vw,22px);min-width:0}.dts .dts-hero{background:var(--bg);background:linear-gradient(130deg,color-mix(in srgb,var(--brand) 9%,var(--bg)),var(--bg) 70%);display:flex;flex-wrap:wrap;gap:14px;justify-content:space-between;align-items:flex-start}.dts .dts-identity{display:flex;min-width:0;gap:13px;align-items:flex-start}.dts .dts-mark{border:1px solid var(--edge);width:44px;height:44px;display:grid;place-items:center;border-radius:12px;color:var(--brand);background:var(--bg);flex:none}.dts .dts-mark svg{width:23px;height:23px}.dts .dts-kicker{color:var(--muted);margin-bottom:3px;font-size:11px;font-weight:650;letter-spacing:.07em}.dts .dts-subtitle{margin-top:7px;font-size:13px;color:var(--muted);max-width:45ch}
.dts .dts-badge{display:inline-flex;align-items:center;gap:7px;max-width:100%;border-radius:100px;padding:4px 10px;color:var(--tone,var(--muted));background:var(--nested);background:color-mix(in srgb,var(--tone,var(--muted)) 12%,var(--bg));border:1px solid var(--edge);font-size:12px;font-weight:650}.dts .dts-badge:before{content:'';display:block;width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}.dts [data-tone=success]{--tone:var(--ok)}.dts [data-tone=warn]{--tone:var(--warn)}.dts [data-tone=error]{--tone:var(--error)}.dts [data-tone=brand]{--tone:var(--brand)}
.dts .dts-head,.dts .dts-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.dts .dts-head{justify-content:space-between;margin-bottom:14px}.dts .dts-actions{margin-top:14px}.dts button{appearance:none;font:inherit;font-size:13px;font-weight:650;min-height:42px;padding:8px 13px;border-radius:9px;border:1px solid var(--strong);color:var(--ink);background:var(--bg);cursor:pointer;text-align:center}.dts button[data-primary]{background:var(--brand);border-color:var(--brand);color:#fff}.dts button:hover:not(:disabled){filter:brightness(.94)}.dts button:disabled{opacity:.54;cursor:default}.dts :is(a,button,input,summary):focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.dts .dts-info,.dts .dts-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr));gap:12px}.dts .dts-info div{min-width:0}.dts .dts-info dt{font-size:12px;color:var(--muted);margin-bottom:2px}.dts .dts-info dd{overflow-wrap:anywhere;font-weight:600}.dts .dts-info small{display:block;font-weight:400;margin-top:3px}
.dts .dts-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,110px),1fr));gap:8px;margin-top:14px}.dts .dts-stats div{background:var(--nested);border:1px solid var(--edge);border-radius:10px;min-width:0;padding:8px 11px}.dts .dts-stats dt{font-size:12px;color:var(--muted)}.dts .dts-stats dd{font-size:clamp(17px,4vw,23px);font-variant-numeric:tabular-nums;font-weight:700;line-height:1.25;color:var(--tone,var(--ink))}
.dts .dts-starter{display:grid;gap:10px}.dts .dts-starter summary{cursor:pointer;font-weight:650}.dts .dts-starter ol{padding-left:1.4em;margin:0}.dts .dts-starter li+li{margin-top:7px}.dts .dts-starter code{overflow-wrap:anywhere}.dts .dts-starter .dts-actions{margin-top:2px}.dts .dts-download{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border:1px solid var(--strong);background:var(--bg);color:var(--ink);padding:8px 13px;border-radius:9px;font-size:13px;font-weight:650;text-decoration:none}.dts a.dts-download:hover{background:var(--nested)}.dts .dts-field{display:grid;align-content:start;gap:6px;min-width:0}.dts .dts-field label{font-weight:650}.dts .dts-field input{min-width:0;width:100%;min-height:44px;padding:9px 11px;border:1px solid var(--strong);border-radius:9px;font:inherit;background:var(--nested);color:var(--ink)}.dts .dts-field input:disabled{opacity:.65}.dts .dts-wide{grid-column:1/-1}.dts .dts-field small{font-size:12px}.dts .dts-notice{border:1px solid var(--edge);border-left:3px solid var(--tone,var(--brand));border-radius:9px;padding:9px 11px;background:var(--nested);overflow-wrap:anywhere}.dts .dts-help{margin-top:14px;border-top:1px solid var(--edge);padding-top:11px;color:var(--muted);font-size:13px}.dts .dts-help summary{cursor:pointer;font-weight:650}.dts .dts-help ol{padding-left:1.4em;margin:8px 0 0}.dts .dts-help li+li{margin-top:4px}
@media(max-width:480px){.dts .dts-actions button{flex:1 1 auto}.dts .dts-hero,.dts .dts-card{border-radius:12px}}
@media(forced-colors:active){.dts button[data-primary]{color:ButtonText;background:ButtonFace}.dts .dts-badge{border-color:currentColor}}
`;
    function time(value) {
      if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return '—';
      return new Date(value).toLocaleString();
    }
    function DashboardStarter({ paired }) {
      const contents = h('div', { className: 'dts-starter' },
        h('p', { className: 'dts-muted' }, paired ? '已在使用看板时无需重新搭建，也不要把模板覆盖到现有仓库。' :
          '已有私有看板？跳到下方「接入此设备」。空仓库只会收到每日数据，模板才会生成热力图。'),
        h('div', { className: 'dts-actions' },
          h('a', { className: 'dts-download', href: repoCreateURL, target: '_blank', rel: 'noopener noreferrer' }, '在 GitHub 新建仓库'),
          dashboardArchive.startsWith('UEsDB') ? h('a', { className: 'dts-download', download: templateName,
            href: `data:application/zip;base64,${dashboardArchive}` }, '下载看板模板') : h('small', null, '当前开发版未打包模板。')),
        h('ol', null,
          h('li', null, '在自己的 GitHub 账号下新建仓库，选择 ', h('strong', null, 'Private'), '（私有），并添加一个初始 README。'),
          h('li', null, '解压模板，把其中的文件提交到仓库根目录。不要上传 ZIP 本身；请确认隐藏的 ', h('code', null, '.github/workflows'), ' 目录也已提交。'),
          h('li', null, '在 GitHub 打开 ', h('strong', null, 'Actions → Token 用量热力图 → Run workflow'), '，选择默认分支。首页出现空白热力图后，回到本页填写仓库并连接设备。')),
        h('small', null, '如果浏览器漏传隐藏目录，模板内有补传工作流的步骤。日常同步令牌仍只需 Contents 读写权限。'));
      return paired ? h('details', { className: 'dts-card dts-starter' }, h('summary', null, '搭建私有看板'), contents) :
        h('section', { className: 'dts-card dts-starter', 'aria-label': '搭建私有看板' }, h('h3', null, '搭建私有看板'), contents);
    }

    function confirmation(action, state) {
      if (action === 'connect' && state.enabled) return '本机已开启同步。GitHub 写入是否成功，请查看下方记录。';
      if (action === 'pause' && !state.enabled) return '本机已暂停自动同步。';
      if (action === 'sync') return '本机已收到手动同步请求。请查看下方状态确认结果。';
      return '本机没有确认所请求的设置，请查看下方状态。';
    }

    return {
      name: 'dshm-token-sync', inject: ['slots'],
      apply(ctx) {
        function TokenSyncPanel() {
          const local = loopback.has(window.location.hostname);
          const password = React.useRef(null);
          const runtime = React.useRef(null);
          const repositoryHintId = React.useId();
          const labelHintId = React.useId();
          const tokenHintId = React.useId();
          const [status, setStatus] = React.useState(null);
          const [repositoryDraft, setRepositoryDraft] = React.useState('');
          const [labelDraft, setLabelDraft] = React.useState(null);
          const [work, setWork] = React.useState(null);
          const [refreshing, setRefreshing] = React.useState(false);
          const [readError, setReadError] = React.useState('');
          const [notice, setNotice] = React.useState('');
          const [editing, setEditing] = React.useState(false);

          async function request(engine, body) {
            if (!engine || runtime.current !== engine || engine.active?.action) return;
            if (!body && engine.active) return;
            clearTimeout(engine.timer);
            if (engine.active) {
              clearTimeout(engine.active.timeout);
              engine.active.controller.abort();
            }
            const action = body?.action;
            const controller = new AbortController();
            const active = { action, controller, timeout: setTimeout(() => controller.abort(), action ? 60_000 : 12_000) };
            engine.active = active;
            const current = () => runtime.current === engine && engine.active === active;
            let recheck = false;
            if (action) {
              setWork(action);
              setNotice('');
              setRefreshing(false);
            } else {
              setRefreshing(true);
            }
            try {
              const response = await fetch(action ? '/api/dshm-token-sync/action' : '/api/dshm-token-sync/status', {
                method: action ? 'POST' : 'GET', mode: 'same-origin', credentials: 'same-origin',
                cache: 'no-store', redirect: 'error', signal: controller.signal,
                ...(action ? { headers: { 'Content-Type': 'application/json', 'X-DSHM-Token-Sync': '1' },
                  body: JSON.stringify(body) } : {}),
              });
              const result = await response.json().catch(() => null);
              if (!current()) return;
              if (controller.signal.aborted) throw new Error('Request aborted');
              const next = result?.status;
              if (response.ok && result?.ok === true && typeof next?.enabled === 'boolean' && typeof next?.hasCredential === 'boolean' &&
                (next.repository === null || typeof next.repository === 'string')) {
                engine.status = next;
                setStatus(next);
                setReadError('');
                if (action) {
                  if (action === 'connect' && next.enabled) {
                    setLabelDraft(null);
                    setEditing(false);
                  }
                  setNotice(confirmation(action, next));
                }
              } else {
                const text = lookup(errors, result?.code, lookup(errors, response.status === 403 ? 'FORBIDDEN' : 'BAD_RESPONSE', ''));
                if (action) {
                  setNotice(text);
                  recheck = true;
                } else setReadError(text);
              }
            } catch {
              if (!current()) return;
              if (action) {
                setNotice('本机没有确认操作结果。请先查看最新状态，再决定是否重试。');
                recheck = true;
              } else setReadError('无法读取当前 Host 的同步状态。请确认插件已运行，或稍后刷新。');
            } finally {
              clearTimeout(active.timeout);
              if (current()) {
                engine.active = null;
                if (action) setWork(null);
                else setRefreshing(false);
                if (recheck) void request(engine);
                else if (engine.status?.enabled) engine.timer = setTimeout(() => { void request(engine); }, pollMs);
              }
            }
          }

          React.useEffect(() => {
            if (!local) return;
            const engine = { active: null, status: null, timer: null };
            const input = password.current;
            runtime.current = engine;
            void request(engine);
            return () => {
              runtime.current = null;
              clearTimeout(engine.timer);
              if (engine.active) {
                clearTimeout(engine.active.timeout);
                engine.active.controller.abort();
              }
              if (input) input.value = '';
              if (password.current) password.current.value = '';
            };
          }, [local]);

          const label = labelDraft ?? status?.deviceLabel ?? '';
          const pairedRepository = status?.repository ?? null;
          const repository = pairedRepository ?? repositoryDraft;
          function connect(event) {
            event.preventDefault();
            const engine = runtime.current;
            if (!local || !status || readError || !engine || engine.active?.action || !password.current) return;
            const token = password.current.value.trim();
            password.current.value = '';
            const deviceLabel = label.trim();
            if (!validRepository(repository)) { setNotice('请按目标仓库下方的提示填写后重试。'); return; }
            if (!labelPattern.test(deviceLabel)) { setNotice('请按设备名下方的提示填写后重试。'); return; }
            if ((!token && !status.hasCredential) || (token && !/^github_pat_[A-Za-z0-9_]{20,245}$/.test(token))) {
              setNotice('请输入 GitHub 细粒度令牌（以 github_pat_ 开头）。');
              return;
            }
            void request(engine, { action: 'connect', deviceLabel, repository, ...(token ? { token } : {}) });
          }

          const controlsDisabled = !status || Boolean(readError || work);
          const paired = validRepository(pairedRepository);
          const showForm = status && (!paired || editing);
          const canConnect = status?.phase !== 'migration-required' && status?.phase !== 'configuration-error';
          const phase = status?.phase;
          const counts = status?.counts;
          const statusLabel = !local ? '需在本机设置' : readError ? '状态读取失败' :
            status ? status.enabled ? '自动同步已启用' : paired ? '已暂停' : '尚未接入' : '读取中';
          const info = (title, value, extra) => h('div', null, h('dt', null, title), h('dd', null, value, extra));
          const badge = (text, kind) => h('span', { className: 'dts-badge', 'data-tone': kind }, text);
          const button = (text, handler, disabled, primary) => h('button', { type: 'button', onClick: handler, disabled,
            ...(primary ? { 'data-primary': '' } : {}) }, text);
          const setEditingVisible = () => {
            if (password.current) password.current.value = '';
            setEditing(!editing);
          };
          const field = (text, id, hint, props, wide) => h('div', { className: `dts-field${wide ? ' dts-wide' : ''}` },
            h('label', { htmlFor: `${id}-input` }, text),
            h('input', { ...props, id: `${id}-input`, 'aria-describedby': id }),
            h('small', { id }, hint));
          const metric = (title, value, kind) => h('div', { key: title, 'data-tone': kind },
            h('dt', null, title), h('dd', null, count(value)));
          const activity = work ? lookup(messages, work, '') : notice;
          return h('section', { className: 'dts', 'data-dshm-token-sync-view': 'overview' },
            h('style', null, css),
            h('header', { className: 'dts-hero' },
              h('div', { className: 'dts-identity' },
                h('span', { className: 'dts-mark', 'aria-hidden': true }, h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
                  h('path', { d: 'M4 16V8m4 11V5m4 12V7m4 14V3m4 13V8' }))),
                h('div', null, h('p', { className: 'dts-kicker' }, 'DSHM · 上下文洞察'), h('h2', null, 'GitHub 用量同步'),
                  h('p', { className: 'dts-subtitle' }, '把本机的每日 Token 汇总同步到私有仓库。'))),
              badge(statusLabel, readError ? 'error' : status?.enabled ? 'success' : 'idle')),
            !local ? h('p', { className: 'dts-notice', 'data-tone': 'warn' }, '请在目标 Host 本机，以所有者身份打开此页。远程页面不会显示令牌输入框。') : h(React.Fragment, null,
              readError && h('p', { className: 'dts-notice', role: 'alert', 'data-tone': 'error' }, readError, status ? ' 下方为上次读取的状态。' : ''),
              h('section', { className: 'dts-card', 'aria-label': '同步概览' },
                h('div', { className: 'dts-head' }, h('h3', null, '同步概览'),
                  h('div', { className: 'dts-head', style: { marginBottom: 0 } },
                    paired && h('a', { className: 'dts-download', href: `https://github.com/${pairedRepository}`, target: '_blank', rel: 'noopener noreferrer' }, '打开看板'),
                    button(refreshing ? '正在刷新…' : '刷新状态', () => { void request(runtime.current); }, Boolean(work || refreshing)))),

                status ? h(React.Fragment, null,
                  h('dl', { className: 'dts-info' },
                    info('当前阶段', badge(lookup(phases, phase, '状态未知'), tone(phase))),
                    info('本机设备', status.deviceLabel || '尚未命名', status.deviceId ? h('small', null, `ID · ${status.deviceId}`) : null),
                    info('最近写入 GitHub', time(status.lastSuccessAt)), info('最近检查', time(status.checkedAt))),
                  status.checkedAt && h('dl', { className: 'dts-stats', 'aria-label': '最近一轮结果（天）' },
                    metric('已上传 / 天', counts?.uploaded, 'success'), metric('无变化 / 天', counts?.unchanged),
                    metric('待同步 / 天', counts?.pending, counts?.pending > 0 ? 'warn' : 'idle'),
                    metric('冲突 / 天', counts?.conflicts, counts?.conflicts > 0 ? 'error' : 'idle')),
                  status.code && h('p', { className: 'dts-notice', 'data-tone': tone(phase), style: { marginTop: '12px' } }, lookup(errors, status.code, '请查看当前状态后重试。')),
                  status.enabled && h('div', { className: 'dts-actions' },
                    button('立即同步', () => { void request(runtime.current, { action: 'sync' }); }, controlsDisabled, true),
                    button('暂停同步', () => { if (password.current) password.current.value = ''; void request(runtime.current, { action: 'pause' }); }, controlsDisabled))) :
                  h('p', { className: 'dts-muted', role: 'status' }, readError ? '可刷新状态重试。' : '正在读取本机同步状态…')),
              activity && h('p', { className: 'dts-notice', role: 'status' }, activity),
              status && h(DashboardStarter, { paired }),
              status && h('section', { className: 'dts-card', 'aria-label': '连接设置' },
                h('div', { className: 'dts-head' }, h('h3', null, paired ? '连接设置' : '接入此设备'),
                  paired && button(editing ? '收起设置' : status.enabled ? '编辑连接' : '恢复同步', setEditingVisible, controlsDisabled, !status.enabled && !editing)),
                paired && !editing && h('dl', { className: 'dts-info' },
                  info('私有仓库', link(`https://github.com/${pairedRepository}`, pairedRepository)),
                  info('令牌', status.hasCredential ? '已保存在本机' : '待配置')),
                showForm && h('form', { autoComplete: 'off', onSubmit: connect },
                  h('div', { className: 'dts-fields' },
                    field('目标仓库', repositoryHintId, paired ? '已绑定；暂停不会解除绑定。' : '填写个人私有仓库的 owner/repo，不要填写网址。',
                      { type: 'text', value: repository, placeholder: 'owner/repo', maxLength: 140, required: true, readOnly: paired,
                        disabled: controlsDisabled || !canConnect, autoCapitalize: 'none', spellCheck: false, onChange: event => setRepositoryDraft(event.currentTarget.value) }),
                    field('设备名', labelHintId, '1–32 个字符，支持文字、数字和常见分隔符。',
                      { type: 'text', value: label, placeholder: '例如：鸿蒙平板', maxLength: 64, required: true,
                        disabled: controlsDisabled || !canConnect, onChange: event => setLabelDraft(event.currentTarget.value) }),
                    field('GitHub 细粒度令牌', tokenHintId, status.hasCredential ? '留空继续使用已保存的令牌。' : '仅保存在本机，不要发到聊天。',
                      { ref: password, type: 'password', placeholder: status.hasCredential ? '留空保持不变' : 'github_pat_…', autoComplete: 'new-password',
                        disabled: controlsDisabled || !canConnect, required: !status.hasCredential, maxLength: 256, autoCapitalize: 'none', spellCheck: false }, true)),
                  canConnect ? h('div', { className: 'dts-actions' }, h('button', { type: 'submit', 'data-primary': '', disabled: controlsDisabled },
                    work === 'connect' ? '正在验证…' : status.enabled ? '保存连接' : '连接并开启')) :
                    h('p', { className: 'dts-notice', 'data-tone': 'warn', style: { marginTop: '12px' } }, lookup(phases, phase, '请先检查本机配置。'))),
                h('details', { className: 'dts-help' }, h('summary', null, '令牌权限和同步范围'),
                  h('ol', null,
                    h('li', null, link(tokenURL, '创建细粒度个人访问令牌'), '，只选目标私有仓库，将 Contents 设为 Read and write。'),
                    h('li', null, '每台 Host 单独接入；运行时约每 5 分钟检查一次。'),
                    h('li', null, '只上传每日用量和会话计数，不上传对话。'))))));
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dshm-token-sync',
          order: 36, label: 'GitHub 用量同步' }, TokenSyncPanel));
      },
    };
  },
});
