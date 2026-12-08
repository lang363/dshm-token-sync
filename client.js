window.__ModuleLoader__.load({
  id: 'dshm-token-sync',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const tokenURL = 'https://github.com/settings/personal-access-tokens/new';
    const repoCreateURL = 'https://github.com/new';
    const templateName = 'dshm-token-dashboard-starter.zip';
    const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
    const pollMs = 15_000;
    const labelPattern = /^[\p{L}\p{N} ._()（）-]{1,32}$/u;
    const repositoryPattern = /^([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\/([A-Za-z0-9._-]{1,100})$/;
    const phases = {
      setup: '尚未连接', paused: '已暂停自动同步', checking: '正在检查并同步',
      'insights-not-ready': '上下文洞察尚未就绪，稍后重试', 'no-usable-days': '暂无可同步的每日汇总',
      'waiting-for-credential': '需要登录 GitHub 或配置令牌', synced: '已同步到 GitHub',
      'no-changes': '本次检查没有新变化', partial: '仍有待同步项或冲突；不会覆盖冲突数据',
      'will-retry': '本次同步未完成，稍后重试', 'migration-required': '需要迁移旧版同步数据；请勿创建替代设备标识',
      'configuration-error': '本机同步配置异常，请检查设置', 'oauth-waiting': '等待 GitHub 授权',
    };
    const errors = {
      INVALID_INPUT: '请检查目标仓库、设备名和令牌的格式。',
      FORBIDDEN: '本机拒绝了请求。请在提供此设置的 Host 上使用本机所有者会话。',
      BUSY: '本机正在处理另一个操作，请稍后再试。',
      MISSING_CREDENTIAL: '请先登录 GitHub，或填写细粒度令牌。',
      MIGRATION_REQUIRED: '检测到旧版同步数据。请先迁移旧数据，避免重复计算。',
      NOT_PRIVATE_PERSONAL: '目标不是私有个人仓库，已停止操作。',
      WRONG_BRANCH: '目标仓库的默认分支不可用。',
      AUTHENTICATION: 'GitHub 未接受当前凭证；请重新登录或更换令牌。',
      PERMISSION: 'GitHub 拒绝了访问；请检查令牌是否选了目标仓库并授予 Contents 读写权限。',
      REPOSITORY_NOT_FOUND: '找不到目标仓库，或当前凭证没有访问权限。',
      REPOSITORY_LOCKED: '此 Host 已绑定目标仓库，暂停不会解除绑定。',
      RATE_LIMIT: 'GitHub 限制了请求频率，请稍后重试。',
      NETWORK: '网络请求失败，请检查本机能否连接 GitHub。',
      BAD_RESPONSE: '收到无法识别的响应，请重试。',
      STORAGE: '本机无法读取或保存同步设置。',
      NOT_ENABLED: '当前 Host 尚未开启同步。',
      OAUTH_PENDING: '等待 GitHub 授权完成。',
      OAUTH_EXPIRED: '登录码已过期，请重新登录。',
      OAUTH_DENIED: 'GitHub 授权被拒绝。',
      DEPLOY_PARTIAL: '部分文件已部署，请看提示。',
    };
    const messages = {
      connect: '正在验证连接…', pause: '正在暂停…', sync: '正在请求同步…',
      deploy: '正在创建仓库并部署看板…', 'oauth-start': '正在获取登录码…', 'oauth-poll': '正在确认授权…',
      resume: '正在恢复同步…',
    };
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
      ['waiting-for-credential', 'migration-required', 'partial', 'insights-not-ready', 'oauth-waiting'].includes(phase) ? 'warn' :
      ['synced', 'no-changes'].includes(phase) ? 'success' : phase === 'checking' ? 'brand' : 'idle';
    const css = `
.dts{--bg:var(--dsw-alias-bg-layer-1);--nested:var(--dsw-alias-bg-layer-2);--edge:var(--dsw-alias-border-l1);--strong:var(--dsw-alias-border-l2);--ink:var(--dsw-alias-label-primary);--muted:var(--dsw-alias-label-secondary);--brand:var(--dsw-alias-brand-primary);--ok:var(--dsw-alias-state-success-primary);--warn:var(--dsw-alias-state-warn-primary);--error:var(--dsw-alias-state-error-primary);color:var(--ink);display:grid;gap:14px;max-width:860px;min-width:0;margin:0 auto;font-size:14px;line-height:1.55}
.dts *{box-sizing:border-box}.dts :where(h2,h3,p,dl,dd){margin:0}.dts h2{font-size:clamp(22px,4vw,30px);line-height:1.18;letter-spacing:-.03em}.dts h3{font-size:16px;line-height:1.3}.dts a{color:var(--brand);overflow-wrap:anywhere;text-decoration:underline;text-underline-offset:.2em}.dts .dts-muted,.dts small{color:var(--muted)}
.dts .dts-hero,.dts .dts-card{border:1px solid var(--edge);background:var(--bg);border-radius:16px;padding:clamp(14px,3vw,22px);min-width:0}.dts .dts-hero{background:linear-gradient(130deg,color-mix(in srgb,var(--brand) 9%,var(--bg)),var(--bg) 70%);display:flex;flex-wrap:wrap;gap:14px;justify-content:space-between;align-items:flex-start}.dts .dts-identity{display:flex;min-width:0;gap:13px;align-items:flex-start}.dts .dts-mark{border:1px solid var(--edge);width:44px;height:44px;display:grid;place-items:center;border-radius:12px;color:var(--brand);background:var(--bg);flex:none}.dts .dts-mark svg{width:23px;height:23px}.dts .dts-kicker{color:var(--muted);margin-bottom:3px;font-size:11px;font-weight:650;letter-spacing:.07em}.dts .dts-subtitle{margin-top:7px;font-size:13px;color:var(--muted);max-width:46ch}
.dts .dts-badge{display:inline-flex;align-items:center;gap:7px;max-width:100%;border-radius:100px;padding:4px 10px;color:var(--tone,var(--muted));background:color-mix(in srgb,var(--tone,var(--muted)) 12%,var(--bg));border:1px solid var(--edge);font-size:12px;font-weight:650}.dts .dts-badge:before{content:'';display:block;width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}.dts [data-tone=success]{--tone:var(--ok)}.dts [data-tone=warn]{--tone:var(--warn)}.dts [data-tone=error]{--tone:var(--error)}.dts [data-tone=brand]{--tone:var(--brand)}
.dts .dts-head,.dts .dts-actions,.dts .dts-login{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.dts .dts-head{justify-content:space-between;margin-bottom:14px}.dts .dts-actions{margin-top:14px}.dts button{appearance:none;font:inherit;font-size:13px;font-weight:650;min-height:42px;padding:8px 13px;border-radius:9px;border:1px solid var(--strong);color:var(--ink);background:var(--bg);cursor:pointer;text-align:center}.dts button[data-primary]{background:var(--brand);border-color:var(--brand);color:#fff}.dts button:hover:not(:disabled){filter:brightness(.94)}.dts button:disabled{opacity:.54;cursor:default}.dts :is(a,button,input,summary):focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.dts .dts-code{font-family:ui-monospace,monospace;font-size:clamp(20px,5vw,28px);font-weight:700;letter-spacing:.18em;padding:10px 14px;border:1px dashed var(--strong);border-radius:10px;background:var(--nested);user-select:all}
.dts .dts-info,.dts .dts-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr));gap:12px}.dts .dts-info div{min-width:0}.dts .dts-info dt{font-size:12px;color:var(--muted);margin-bottom:2px}.dts .dts-info dd{overflow-wrap:anywhere;font-weight:600}.dts .dts-info small{display:block;font-weight:400;margin-top:3px}
.dts .dts-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,110px),1fr));gap:8px;margin-top:14px}.dts .dts-stats div{background:var(--nested);border:1px solid var(--edge);border-radius:10px;min-width:0;padding:8px 11px}.dts .dts-stats dt{font-size:12px;color:var(--muted)}.dts .dts-stats dd{font-size:clamp(17px,4vw,23px);font-variant-numeric:tabular-nums;font-weight:700;line-height:1.25;color:var(--tone,var(--ink))}
.dts .dts-devices{display:grid;gap:8px;margin-top:12px}.dts .dts-device{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border:1px solid var(--edge);background:var(--nested);border-radius:10px;padding:9px 12px}.dts .dts-device strong{overflow-wrap:anywhere}.dts .dts-device small{display:block;margin-top:2px}
.dts .dts-starter{display:grid;gap:10px}.dts .dts-starter summary{cursor:pointer;font-weight:650}.dts .dts-starter ol,.dts .dts-help ol{padding-left:1.4em;margin:0}.dts .dts-starter li+li,.dts .dts-help li+li{margin-top:7px}.dts .dts-starter code{overflow-wrap:anywhere}.dts .dts-download{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border:1px solid var(--strong);background:var(--bg);color:var(--ink);padding:8px 13px;border-radius:9px;font-size:13px;font-weight:650;text-decoration:none}.dts a.dts-download:hover{background:var(--nested)}
.dts .dts-field{display:grid;align-content:start;gap:6px;min-width:0}.dts .dts-field label{font-weight:650}.dts .dts-field input{min-width:0;width:100%;min-height:44px;padding:9px 11px;border:1px solid var(--strong);border-radius:9px;font:inherit;background:var(--nested);color:var(--ink)}.dts .dts-field input:disabled{opacity:.65}.dts .dts-wide{grid-column:1/-1}.dts .dts-field small{font-size:12px}.dts .dts-notice{border:1px solid var(--edge);border-left:3px solid var(--tone,var(--brand));border-radius:9px;padding:9px 11px;background:var(--nested);overflow-wrap:anywhere}.dts .dts-help{margin-top:14px;border-top:1px solid var(--edge);padding-top:11px;color:var(--muted);font-size:13px}.dts .dts-help summary{cursor:pointer;font-weight:650}.dts .dts-help ol{margin:8px 0 0}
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
          '已有私有看板？直接填写仓库并连接。空仓库只会收到数据，模板才会生成热力图。'),
        h('div', { className: 'dts-actions' },
          h('a', { className: 'dts-download', href: repoCreateURL, target: '_blank', rel: 'noopener noreferrer' }, '在 GitHub 新建仓库'),
          h('a', { className: 'dts-download', download: templateName, href: '/api/dshm-token-sync/template' }, '下载看板模板')),
        h('ol', null,
          h('li', null, '在自己的 GitHub 账号下新建仓库，选择 ', h('strong', null, 'Private'), '（私有）。'),
          h('li', null, '解压模板，把其中的文件提交到仓库根目录。请确认隐藏的 ', h('code', null, '.github/workflows'), ' 目录也已提交。'),
          h('li', null, '在 GitHub 打开 ', h('strong', null, 'Actions → Token 用量热力图 → Run workflow'), '，选择默认分支。')));
      return paired ? h('details', { className: 'dts-card dts-starter' }, h('summary', null, '搭建私有看板'), contents) :
        h('section', { className: 'dts-card dts-starter', 'aria-label': '搭建私有看板' }, h('h3', null, '搭建私有看板'), contents);
    }

    function confirmation(action, state) {
      if (action === 'deploy' && state.deploy) {
        return `看板部署完成：写入 ${count(state.deploy.files)} 个文件${state.deploy.created ? '，并新建了私有仓库' : ''}。`;
      }
      if (action === 'connect' && state.enabled) return '本机已开启同步。GitHub 写入是否成功，请查看下方记录。';
      if (action === 'resume' && state.enabled) return '本机已恢复自动同步。';
      if (action === 'pause' && !state.enabled) return '本机已暂停自动同步。';
      if (action === 'sync') return '本机已收到手动同步请求。请查看下方状态确认结果。';
      if (action === 'oauth-start' && state.oauth?.pending) return '已生成登录码，请在 GitHub 页面完成授权。';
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
          const [deployNote, setDeployNote] = React.useState('');

          async function request(engine, body, options = {}) {
            if (!engine || runtime.current !== engine) return;
            if (engine.active) {
              if (engine.active.action === body?.action) return;
              if (!body) return;
              clearTimeout(engine.active.timeout);
              engine.active.controller.abort();
            }
            const action = body?.action;
            const controller = new AbortController();
            const active = { action, controller, timeout: setTimeout(() => controller.abort(), action ? 120_000 : 15_000) };
            engine.active = active;
            const current = () => runtime.current === engine && engine.active === active;
            let recheck = false;
            if (action && !options.silent) { setWork(action); setNotice(''); setRefreshing(false); }
            if (!action) setRefreshing(true);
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
                  if ((action === 'connect' || action === 'deploy') && next.enabled) { setLabelDraft(null); setEditing(false); }
                  if (action === 'deploy') setDeployNote(confirmation(action, { ...next, deploy: next.deploy }));
                  else if (!options.silent) setNotice(confirmation(action, next));
                }
              } else {
                const text = lookup(errors, result?.code, lookup(errors, response.status === 403 ? 'FORBIDDEN' : 'BAD_RESPONSE', ''));
                if (action) {
                  if (!options.silent) setNotice(text);
                  recheck = true;
                } else setReadError(text);
              }
            } catch {
              if (!current()) return;
              if (action) {
                if (!options.silent) { setNotice('本机没有确认操作结果。请先查看最新状态，再决定是否重试。'); recheck = true; }
              } else setReadError('无法读取当前 Host 的同步状态。请确认插件已运行，或稍后刷新。');
            } finally {
              clearTimeout(active.timeout);
              if (current()) {
                engine.active = null;
                if (action && !options.silent) setWork(null);
                if (!action) setRefreshing(false);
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

          const pending = status?.oauth?.pending;
          React.useEffect(() => {
            const engine = runtime.current;
            if (!local || !pending || !engine) return;
            const delay = Math.max(5, Math.min(30, status.oauth.interval ?? 5)) * 1000;
            const timer = setTimeout(() => { void request(engine, { action: 'oauth-poll' }, { silent: true }); }, delay);
            return () => clearTimeout(timer);
          }, [local, pending, status?.oauth?.userCode, status?.oauth?.interval]);

          const label = labelDraft ?? status?.deviceLabel ?? 'DSHM 设备';
          const pairedRepository = status?.repository ?? null;
          const suggested = status?.account ? `${status.account}/dshm-token-dashboard` : '';
          const repository = pairedRepository ?? (repositoryDraft || suggested);
          const loginPending = Boolean(status?.oauth?.pending);
          const hasToken = Boolean(status?.hasCredential);
          const tokenInField = () => password.current?.value?.trim() ?? '';

          function connect(event) {
            event.preventDefault();
            const engine = runtime.current;
            if (!local || !status || readError || !engine || engine.active?.action) return;
            const token = tokenInField();
            if (password.current) password.current.value = '';
            const deviceLabel = label.trim();
            if (!validRepository(repository)) { setNotice('请填写私有仓库的 owner/repo。'); return; }
            if (!labelPattern.test(deviceLabel)) { setNotice('设备名需要 1–32 个字符。'); return; }
            if (!token && !hasToken) { setNotice('请先登录 GitHub，或填写细粒度令牌。'); return; }
            if (token && !/^(?:github_pat_[A-Za-z0-9_]{20,245}|gh[ou]_[A-Za-z0-9]{20,255})$/.test(token)) {
              setNotice('令牌格式无法识别。'); return;
            }
            setDeployNote('');
            void request(engine, { action: 'connect', deviceLabel, repository, ...(token ? { token } : {}) });
          }

          function deploy() {
            const engine = runtime.current;
            if (!local || !status || readError || !engine || engine.active?.action) return;
            const token = tokenInField();
            if (password.current) password.current.value = '';
            const deviceLabel = label.trim();
            if (!validRepository(repository)) { setNotice('请填写私有仓库的 owner/repo。'); return; }
            if (!labelPattern.test(deviceLabel)) { setNotice('设备名需要 1–32 个字符。'); return; }
            if (!token && !hasToken) { setNotice('请先登录 GitHub，或填写细粒度令牌。'); return; }
            setNotice('');
            void request(engine, { action: 'deploy', deviceLabel, repository, ...(token ? { token } : {}) });
          }

          const controlsDisabled = !status || Boolean(readError || work);
          const paired = validRepository(pairedRepository);
          const showForm = status && (!paired || editing);
          const canConnect = status?.phase !== 'migration-required' && status?.phase !== 'configuration-error';
          const phase = status?.phase;
          const counts = status?.counts;
          const devices = Array.isArray(status?.devices) ? status.devices : [];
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
                  h('p', { className: 'dts-subtitle' }, '登录 GitHub，一键创建私有看板，自动同步每日 Token 用量。'))),
              badge(statusLabel, readError ? 'error' : status?.enabled ? 'success' : 'idle')),
            !local ? h('p', { className: 'dts-notice', 'data-tone': 'warn' }, '请在目标 Host 本机，以所有者身份打开此页。远程页面不会显示令牌输入框。') : h(React.Fragment, null,
              readError && h('p', { className: 'dts-notice', role: 'alert', 'data-tone': 'error' }, readError, status ? ' 下方为上次读取的状态。' : ''),

              status && h('section', { className: 'dts-card', 'aria-label': '一键接入' },
                h('div', { className: 'dts-head' }, h('h3', null, '一键接入'),
                  status && badge(status.authMode === 'oauth' ? '已用 GitHub 登录' : status.authMode === 'pat' ? '已配置令牌' : '未登录',
                    status.authMode ? 'success' : 'idle')),
                loginPending ? h('div', { className: 'dts-login' },
                  h('p', null, '在 GitHub 输入此登录码：', h('span', { className: 'dts-code' }, status.oauth.userCode)),
                  h('a', { className: 'dts-download', href: status.oauth.verificationUri, target: '_blank', rel: 'noopener noreferrer' }, '打开 GitHub 授权页'),
                  button('取消登录', () => { void request(runtime.current, { action: 'oauth-cancel' }); }, Boolean(work))) :
                  h('div', { className: 'dts-login' },
                    h('p', { className: 'dts-muted' }, status?.authMode === 'oauth'
                      ? `已登录${status.account ? ` ${status.account}` : ''}。可直接创建看板或填入已有仓库。`
                      : '用 GitHub 设备码登录，无需手动创建令牌；也可在下方使用细粒度令牌。'),
                    button(work === 'oauth-start' ? '正在获取登录码…' : '使用 GitHub 登录', () => {
                      void request(runtime.current, { action: 'oauth-start' });
                    }, Boolean(work) || !canConnect, status?.authMode !== 'oauth')),

                showForm && h('form', { autoComplete: 'off', onSubmit: connect },
                  h('div', { className: 'dts-fields' },
                    field('目标仓库', repositoryHintId, paired ? '已绑定；暂停不会解除绑定。' : '填写个人私有仓库的 owner/repo；留空会使用建议名称。',
                      { type: 'text', value: repository, placeholder: suggested || 'owner/repo', maxLength: 140, required: true, readOnly: paired,
                        disabled: controlsDisabled || !canConnect, autoCapitalize: 'none', spellCheck: false,
                        onChange: event => setRepositoryDraft(event.currentTarget.value) }),
                    field('设备名', labelHintId, '1–32 个字符，支持文字、数字和常见分隔符。',
                      { type: 'text', value: label, placeholder: '例如：鸿蒙平板', maxLength: 64, required: true,
                        disabled: controlsDisabled || !canConnect, onChange: event => setLabelDraft(event.currentTarget.value) }),
                    field('细粒度令牌（可选）', tokenHintId, hasToken ? '已保存登录凭证；留空继续使用。' : '不使用 GitHub 登录时填写。',
                      { ref: password, type: 'password', placeholder: hasToken ? '留空保持不变' : 'github_pat_…', autoComplete: 'new-password',
                        disabled: controlsDisabled || !canConnect, required: !hasToken && !status?.authMode, maxLength: 256,
                        autoCapitalize: 'none', spellCheck: false }, true)),
                  h('div', { className: 'dts-actions' },
                    canConnect && button(work === 'deploy' ? '正在部署…' : '一键部署看板并开启',
                      deploy, controlsDisabled || (!hasToken && !tokenInField()), true))),
                h('div', { className: 'dts-actions' },
                  paired && button('立即同步', () => { void request(runtime.current, { action: 'sync' }); }, controlsDisabled || !status.enabled),
                  paired && button(status.enabled ? '暂停同步' : '恢复同步', () => {
                    if (password.current) password.current.value = '';
                    void request(runtime.current, { action: status.enabled ? 'pause' : 'resume' });
                  }, controlsDisabled),
                  paired && button(editing ? '收起设置' : '编辑连接', setEditingVisible, controlsDisabled),
                  paired && status.authMode === 'oauth' && button('退出登录', () => {
                    void request(runtime.current, { action: 'logout' });
                  }, controlsDisabled)),
                deployNote && h('p', { className: 'dts-notice', role: 'status' }, deployNote),
                h('p', { className: 'dts-muted', style: { marginTop: '10px' } },
                  '一键部署会创建私有仓库并写入看板模板；已存在的仓库只补齐缺失文件。日常同步只上传每日汇总，不上传对话。')),

              activity && h('p', { className: 'dts-notice', role: 'status' }, activity),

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
                  status.code && h('p', { className: 'dts-notice', 'data-tone': tone(phase), style: { marginTop: '12px' } }, lookup(errors, status.code, '请查看当前状态后重试。'))) :
                  h('p', { className: 'dts-muted', role: 'status' }, readError ? '可刷新状态重试。' : '正在读取本机同步状态…'),
                devices.length > 0 && h('div', { className: 'dts-devices', 'aria-label': '看板中的设备' },
                  devices.map(device => h('div', { className: 'dts-device', key: device.deviceId },
                    h('div', null, h('strong', null, device.deviceId === status.deviceId ? (status.deviceLabel || '本机') : device.deviceId.slice(0, 8) + '…'),
                      h('small', null, `${count(device.days)} 天 · 最近 ${device.latestDate}`)),
                    device.deviceId === status.deviceId ? badge('本机', 'brand') : h('span', null))))),

              status && h(DashboardStarter, { paired }),

              h('details', { className: 'dts-card dts-help' }, h('summary', null, '令牌权限和同步范围'),
                h('ol', null,
                  h('li', null, 'GitHub 登录会请求仓库和 Actions 工作流权限；也可改用', link(tokenURL, '细粒度令牌'), '，只需目标仓库的 Contents 读写。'),
                  h('li', null, '登录使用兼容 GitHub CLI 的公开 OAuth 应用；自有应用可在 Host 配置中指定 oauthClientId。'),
                  h('li', null, '每台 Host 单独接入；运行时约每 5 分钟检查一次。'),
                  h('li', null, '只上传每日用量和会话计数，不上传对话。')))));
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dshm-token-sync',
          order: 36, label: 'GitHub 用量同步' }, TokenSyncPanel));
      },
    };
  },
});