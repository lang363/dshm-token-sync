window.__ModuleLoader__.load({
  id: 'dshm-token-sync',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';
    const REPO_URL = 'https://github.com/new';
    const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
    const LABEL = /^[\p{L}\p{N} ._()（）-]{1,32}$/u;
    const NAME = /^([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\/([A-Za-z0-9._-]{1,100})$/;

    const PHASES = {
      setup: '尚未接入', paused: '已暂停', checking: '正在检查', synced: '已同步',
      'no-changes': '没有新变化', partial: '仍有待同步或冲突', 'will-retry': '稍后重试',
      'waiting-credential': '等待登录凭证', 'ledger-unavailable': '成本账本不可用',
      'no-data': '暂无每日数据', error: '同步出错',
    };
    const CODES = {
      INVALID: '请检查填写的仓库、设备名或令牌。',
      BUSY: '本机正在执行另一个操作，请稍后。',
      NO_PAIR: '尚未接入，请先登录并部署或连接看板。',
      LOCKED: '本机已绑定其他仓库，暂停不会解除绑定。',
      NO_CREDENTIAL: '请先登录 GitHub，或填写令牌。',
      NOT_FOUND: '仓库不存在，或当前凭证无权访问。',
      NOT_PRIVATE: '目标必须是本人名下的私有个人仓库。',
      AUTHENTICATION: 'GitHub 未接受凭证，请重新登录。',
      PERMISSION: 'GitHub 拒绝访问，请检查令牌权限。',
      RATE_LIMIT: 'GitHub 请求过于频繁，请稍后重试。',
      NETWORK: '网络请求失败，请检查连接。',
      STORAGE: '本机无法读写同步状态。',
      OAUTH_EXPIRED: '登录码已过期，请重新登录。',
      OAUTH_DENIED: 'GitHub 授权被拒绝。',
      LEDGER: '读不到 dsh-cost-meter 的账本，或账本格式异常。',
      TEMPLATE: '看板模板无法读取。',
      FORBIDDEN: '本机拒绝了请求，请使用 Host 本机的所有者会话。',
    };
    const TONES = {
      synced: 'ok', 'no-changes': 'ok', paused: 'idle', checking: 'brand',
      partial: 'warn', 'will-retry': 'warn', 'waiting-credential': 'warn',
      'ledger-unavailable': 'warn', 'no-data': 'warn', error: 'bad',
    };
    const style = `
.v2{--bg:var(--dsw-alias-bg-layer-1);--nested:var(--dsw-alias-bg-layer-2);--edge:var(--dsw-alias-border-l1);
--strong:var(--dsw-alias-border-l2);--ink:var(--dsw-alias-label-primary);--muted:var(--dsw-alias-label-secondary);
--brand:var(--dsw-alias-brand-primary);--ok:var(--dsw-alias-state-success-primary);--warn:var(--dsw-alias-state-warn-primary);
--bad:var(--dsw-alias-state-error-primary);color:var(--ink);display:grid;gap:14px;max-width:840px;margin:0 auto;font-size:14px;line-height:1.55}
.v2 *{box-sizing:border-box}.v2 :where(h2,h3,p,dl,dd){margin:0}.v2 h2{font-size:clamp(21px,4vw,28px);letter-spacing:-.02em}
.v2 h3{font-size:15px}.v2 a{color:var(--brand);overflow-wrap:anywhere}.v2 small{color:var(--muted)}
.v2-card{border:1px solid var(--edge);background:var(--bg);border-radius:14px;padding:clamp(13px,3vw,20px);min-width:0}
.v2-hero{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:flex-start;
background:linear-gradient(130deg,color-mix(in srgb,var(--brand) 9%,var(--bg)),var(--bg) 70%)}
.v2-kicker{font-size:11px;letter-spacing:.08em;color:var(--muted);font-weight:650}
.v2-sub{margin-top:6px;color:var(--muted);font-size:13px;max-width:46ch}
.v2-pill{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--edge);border-radius:99px;
padding:4px 10px;font-size:12px;font-weight:650;color:var(--t,var(--muted));
background:color-mix(in srgb,var(--t,var(--muted)) 12%,var(--bg))}
.v2-pill:before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
.v2 [data-tone=ok]{--t:var(--ok)}.v2 [data-tone=warn]{--t:var(--warn)}.v2 [data-tone=bad]{--t:var(--bad)}
.v2 [data-tone=brand]{--t:var(--brand)}
.v2-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.v2-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.v2-row+.v2-row{margin-top:12px}
.v2 button{font:inherit;font-size:13px;font-weight:650;min-height:40px;padding:7px 12px;border-radius:9px;
border:1px solid var(--strong);background:var(--bg);color:var(--ink);cursor:pointer}
.v2 button[data-primary]{background:var(--brand);border-color:var(--brand);color:#fff}
.v2 button:disabled{opacity:.5;cursor:default}
.v2 :is(a,button,input,summary):focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.v2-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px}
.v2-grid dt{font-size:12px;color:var(--muted)}.v2-grid dd{overflow-wrap:anywhere;font-weight:600}
.v2-grid dd small{display:block;font-weight:400;margin-top:2px}
.v2-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,105px),1fr));gap:8px;margin-top:12px}
.v2-stats div{background:var(--nested);border:1px solid var(--edge);border-radius:9px;padding:8px 10px}
.v2-stats dt{font-size:12px;color:var(--muted)}
.v2-stats dd{font-size:clamp(17px,4vw,22px);font-weight:700;font-variant-numeric:tabular-nums}
.v2-field{display:grid;gap:5px;min-width:0}.v2-field label{font-weight:650}
.v2-field input{width:100%;min-height:42px;padding:8px 10px;border:1px solid var(--strong);border-radius:8px;
font:inherit;background:var(--nested);color:var(--ink)}
.v2-field small{font-size:12px}
.v2-devs{display:grid;gap:8px;margin-top:10px}
.v2-dev{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;
border:1px solid var(--edge);background:var(--nested);border-radius:9px;padding:8px 11px}
.v2-dev strong{overflow-wrap:anywhere}.v2-dev small{display:block;margin-top:2px}
.v2-code{font-family:ui-monospace,monospace;font-size:clamp(19px,5vw,26px);font-weight:700;
letter-spacing:.16em;padding:8px 12px;border:1px dashed var(--strong);border-radius:9px;user-select:all}
.v2-note{border:1px solid var(--edge);border-left:3px solid var(--t,var(--brand));border-radius:8px;
padding:8px 10px;background:var(--nested);overflow-wrap:anywhere}
.v2-help{margin-top:12px;border-top:1px solid var(--edge);padding-top:10px;color:var(--muted);font-size:13px}
.v2-help summary{cursor:pointer;font-weight:650}.v2-help li+li{margin-top:5px}
.v2-dl{display:inline-flex;align-items:center;min-height:40px;padding:7px 12px;border:1px solid var(--strong);
border-radius:9px;text-decoration:none;color:var(--ink);font-weight:650;font-size:13px}
@media(max-width:480px){.v2 .v2-row button{flex:1 1 auto}}
`;

    const validRepo = value => {
      if (typeof value !== 'string') return false;
      const match = NAME.exec(value);
      return Boolean(match && match[0] === value && match[1].length <= 39
        && match[2] !== '.' && match[2] !== '..' && !/\.git$/i.test(match[2]));
    };
    const when = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
      ? new Date(value).toLocaleString() : '—';
    const number = value => Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString() : '—';

    function Starter({ paired }) {
      const body = h('div', null,
        h('p', { className: 'v2-sub' }, paired
          ? '已使用的看板不会被模板覆盖。'
          : '空仓库只会收到数据；模板才会生成热力图。'),
        h('div', { className: 'v2-row' },
          h('a', { className: 'v2-dl', href: REPO_URL, target: '_blank', rel: 'noopener noreferrer' }, '新建私有仓库'),
          h('a', { className: 'v2-dl', href: '/api/dshm-token-sync/template', download: 'dshm-token-dashboard.zip' }, '下载看板模板')),
        h('ol', null,
          h('li', null, '新建 **Private** 仓库，或直接让插件创建。'),
          h('li', null, '解压模板并把文件提交到仓库根目录（包括 .github/workflows）。'),
          h('li', null, 'Actions → Token 用量热力图 → Run workflow，运行一次。')));
      return paired
        ? h('details', { className: 'v2-card' }, h('summary', null, '搭建私有看板'), body)
        : h('section', { className: 'v2-card' }, h('h3', null, '搭建私有看板'), body);
    }

    return {
      name: 'dshm-token-sync',
      inject: ['slots'],
      apply(ctx) {
        function Panel() {
          const local = LOCAL.has(window.location.hostname);
          const runtime = React.useRef(null);
          const password = React.useRef(null);
          const repoHint = React.useId();
          const labelHint = React.useId();
          const tokenHint = React.useId();
          const [status, setStatus] = React.useState(null);
          const [repo, setRepo] = React.useState('');
          const [label, setLabel] = React.useState(null);
          const [busy, setBusy] = React.useState(null);
          const [refreshing, setRefreshing] = React.useState(false);
          const [error, setError] = React.useState('');
          const [notice, setNotice] = React.useState('');
          const [editing, setEditing] = React.useState(false);

          async function call(engine, body, quiet = false) {
            if (!engine || runtime.current !== engine) return;
            if (engine.active) {
              if (!body || engine.active.action === body.action) return;
              clearTimeout(engine.active.timer);
              engine.active.controller.abort();
            }
            const controller = new AbortController();
            const active = {
              action: body?.action, controller,
              timer: setTimeout(() => controller.abort(), body ? 120_000 : 15_000),
            };
            engine.active = active;
            const current = () => runtime.current === engine && engine.active === active;
            if (body && !quiet) { setBusy(body.action); setNotice(''); }
            if (!body) setRefreshing(true);
            try {
              const response = await fetch(body ? '/api/dshm-token-sync/action' : '/api/dshm-token-sync/status', {
                method: body ? 'POST' : 'GET',
                mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
                signal: controller.signal,
                ...(body ? {
                  headers: { 'Content-Type': 'application/json', 'X-DSHM-Token-Sync': '1' },
                  body: JSON.stringify(body),
                } : {}),
              });
              const payload = await response.json().catch(() => null);
              if (!current()) return;
              if (response.ok && payload?.ok === true) {
                engine.status = payload.status;
                setStatus(payload.status);
                setError('');
                if (body?.action === 'deploy' && payload.status?.deploy) {
                  const result = payload.status.deploy;
                  setNotice(`看板部署完成：${number(result.files)} 个文件${result.created ? '，并新建了仓库' : ''}。`);
                }
                if (body?.action === 'deploy' || body?.action === 'connect') { setEditing(false); setLabel(null); }
                if (body?.action === 'poll' && payload.status?.authMode === 'oauth') {
                  setNotice(payload.status.hasCredential ? '登录成功，可以一键部署看板并开启同步。' : '登录成功，但凭证未保存；请点「自定义设置」重新登录。');
                }
                if (body?.action === 'pause') setNotice('已暂停自动同步。');
                if (body?.action === 'resume') setNotice('已恢复自动同步。');
              } else {
                const text = CODES[payload?.code] ?? '本机没有确认操作结果，请刷新状态后重试。';
                if (body) {
                  setNotice(text);
                  setTimeout(() => { if (runtime.current === engine && !engine.active) void call(engine, body); }, 4_000);
                } else setError(text);
              }
            } catch {
              if (!current()) return;
              if (body) {
                setNotice('本机没有返回结果，请稍后重试。');
                setTimeout(() => { if (runtime.current === engine && !engine.active) void call(engine, body); }, 4_000);
              } else setError('无法读取本机状态。');
            } finally {
              clearTimeout(active.timer);
              if (current()) {
                engine.active = null;
                if (body && !quiet) setBusy(null);
                if (!body) setRefreshing(false);
              }
            }
          }

          React.useEffect(() => {
            if (!local) return;
            const engine = { active: null, status: null };
            const field = password.current;
            runtime.current = engine;
            void call(engine);
            return () => {
              runtime.current = null;
              if (engine.active) { clearTimeout(engine.active.timer); engine.active.controller.abort(); }
              if (field) field.value = '';
            };
          }, [local]);

          const oauth = status?.oauth;
          React.useEffect(() => {
            const engine = runtime.current;
            if (!local || !oauth?.pending || !engine) return;
            const timer = setTimeout(() => {
              void call(engine, { action: 'poll' });
            }, Math.max(5, Math.min(30, oauth.interval ?? 5)) * 1000);
            return () => clearTimeout(timer);
          }, [local, oauth?.pending, oauth?.userCode, oauth?.interval]);

          const accountTries = React.useRef(0);
          React.useEffect(() => {
            const engine = runtime.current;
            if (!local || !engine) return;
            if (status?.authMode !== 'oauth') { accountTries.current = 0; return; }
            if (status?.account) return;
            if (accountTries.current >= 5) return;
            accountTries.current += 1;
            const timer = setTimeout(() => { void call(engine); }, 2_000);
            return () => clearTimeout(timer);
          }, [local, status?.authMode, status?.account]);

          const paired = Boolean(status?.paired);
          const authMode = status?.authMode;
          const formOpen = status && editing;
          const currentLabel = label ?? status?.deviceLabel ?? 'DSHM 设备';
          const suggestion = status?.account ? `${status.account}/dshm-token-dashboard` : '';
          const value = status?.repository ?? (repo || suggestion);
          const disabled = !status || Boolean(error || busy);
          const phases = PHASES[status?.phase] ?? '未知状态';
          const tone = TONES[status?.phase] ?? 'idle';
          const field = (title, hint, props, wide) => h('div', { className: 'v2-field', ...(wide ? { style: { gridColumn: '1/-1' } } : {}) },
            h('label', null, title), h('input', { ...props, 'aria-describedby': hint }), h('small', { id: hint }, hint));
          const take = () => {
            const token = password.current?.value?.trim() ?? '';
            if (password.current) password.current.value = '';
            return token;
          };
          const submit = body => {
            const engine = runtime.current;
            if (!local || !status || !engine || engine.active) return;
            const token = take();
            const deviceLabel = currentLabel.trim();
            if (!validRepo(value)) { setNotice('请填写 owner/repo 形式的私有仓库。'); return; }
            if (!LABEL.test(deviceLabel)) { setNotice('设备名需要 1–32 个字符。'); return; }
            if (!token && !status.hasCredential) { setNotice('请先登录 GitHub，或填写令牌。'); return; }
            void call(engine, { action: body, repository: value, deviceLabel, ...(token ? { token } : {}) });
          };
          const quickDeploy = () => {
            const engine = runtime.current;
            if (!local || !status || !engine || engine.active || !status.hasCredential) return;
            if (!validRepo(value)) { setNotice('请先登录 GitHub 以获取默认仓库。'); return; }
            void call(engine, { action: 'deploy', repository: value, deviceLabel: currentLabel.trim() });
          };
          const quickSync = () => {
            const engine = runtime.current;
            if (!local || !status || !engine || engine.active) return;
            if (!status.enabled) { setNotice('同步未启用，请先点「恢复同步」。'); return; }
            void call(engine, { action: 'sync' });
          };

          return h('section', { className: 'v2' },
            h('style', null, style),
            h('header', { className: 'v2 v2-card v2-hero' },
              h('div', null,
                h('p', { className: 'v2-kicker' }, 'DSHM · 上下文洞察'),
                h('h2', null, 'GitHub 用量同步'),
                h('p', { className: 'v2-sub' }, '登录 GitHub，一键部署私有看板，自动同步每日 Token 用量。')),
              h('span', { className: 'v2-pill', 'data-tone': error ? 'bad' : status?.enabled ? 'ok' : 'idle' },
                !local ? '需在本机设置' : error ? '状态异常' : status?.enabled ? '自动同步已启用' : paired ? '已暂停' : '尚未接入')),
            !local ? h('p', { className: 'v2-note', 'data-tone': 'warn' }, '请在目标 Host 本机以所有者身份打开此页。远程页面不会显示令牌输入框。')
              : h(React.Fragment, null,
                error && h('p', { className: 'v2-note', role: 'alert', 'data-tone': 'bad' }, error),
                status && h('section', { className: 'v2-card' },
                  h('div', { className: 'v2-head' },
                    h('h3', null, '接入'),
                    h('span', { className: 'v2-pill', 'data-tone': authMode ? 'ok' : 'idle' },
                      authMode === 'oauth' ? `已登录${status.account ? ` ${status.account}` : ''}` : authMode ? '已配置令牌' : '未登录')),
                  oauth?.pending ? h('div', { className: 'v2-row' },
                    h('p', null, '在 GitHub 输入：', h('span', { className: 'v2-code' }, oauth.userCode)),
                    h('a', { className: 'v2-dl', href: oauth.verificationUri, target: '_blank', rel: 'noopener noreferrer' }, '打开授权页'),
                    h('button', { onClick: () => void call(runtime.current, { action: 'cancel' }), disabled: Boolean(busy) }, '取消'))
                    : h('div', { className: 'v2-row' },
                      h('p', { className: 'v2-sub' }, authMode === 'oauth'
                        ? `已登录${status.account ? ` ${status.account}` : ''}。`
                        : '用设备码登录，或使用细粒度令牌。'),
                      h('button', {
                        'data-primary': authMode !== 'oauth' ? '' : undefined,
                        onClick: () => void call(runtime.current, { action: 'login' }),
                        disabled: Boolean(busy),
                      }, busy === 'login' ? '正在获取登录码…' : '使用 GitHub 登录')),
                  formOpen && h('form', { autoComplete: 'off', onSubmit: event => { event.preventDefault(); submit(paired ? 'connect' : 'deploy'); } },
                    h('div', { className: 'v2-grid', style: { marginTop: '12px' } },
                      field('目标仓库', repoHint, {
                        type: 'text', value, placeholder: suggestion || 'owner/repo', maxLength: 140, required: true,
                        readOnly: paired, disabled: disabled, spellCheck: false, autoCapitalize: 'none',
                        onChange: event => setRepo(event.currentTarget.value),
                      }),
                      field('设备名', labelHint, {
                        type: 'text', value: currentLabel, maxLength: 32, required: true, disabled,
                        onChange: event => setLabel(event.currentTarget.value),
                      }),
                      field('细粒度令牌（可选）', tokenHint, {
                        ref: password, type: 'password', placeholder: status.hasCredential ? '留空继续使用' : 'github_pat_…',
                        autoComplete: 'new-password', maxLength: 256, disabled,
                      }, true)),
                    h('div', { className: 'v2-row' },
                      h('button', { type: 'submit', 'data-primary': '', disabled: disabled || (!status.hasCredential && !password.current?.value) },
                        busy === 'deploy' || busy === 'connect' ? '正在处理…' : paired ? '保存连接' : '按填写内容部署'))),
                  h('div', { className: 'v2-row' },
                    !paired && h('button', { 'data-primary': '', onClick: quickDeploy, disabled: disabled || !status.hasCredential || busy === 'deploy' },
                      busy === 'deploy' ? '正在部署…' : '一键部署看板并开启同步'),
                    !paired && h('button', { onClick: () => setEditing(true), disabled }, '自定义设置'),
                    paired && h('button', { 'data-primary': '', onClick: quickSync, disabled: disabled || !status.enabled },
                      busy === 'sync' ? '正在同步…' : '一键同步'),
                    paired && h('button', {
                      onClick: () => { if (password.current) password.current.value = ''; void call(runtime.current, { action: status.enabled ? 'pause' : 'resume' }); },
                      disabled,
                    }, status.enabled ? '暂停同步' : '恢复同步'),
                    paired && h('button', { onClick: () => { if (password.current) password.current.value = ''; setEditing(!editing); }, disabled }, editing ? '收起设置' : '编辑连接'),
                    paired && authMode === 'oauth' && h('button', { onClick: () => void call(runtime.current, { action: 'logout' }), disabled }, '退出登录')),
                  notice && h('p', { className: 'v2-note', role: 'status', style: { marginTop: '10px' } }, notice),
                  h('details', { className: 'v2-help' }, h('summary', null, '权限与范围'),
                    h('ul', null,
                      h('li', null, '登录请求 repo 与 workflow 权限；也可改用', h('a', { href: TOKEN_URL, target: '_blank', rel: 'noopener noreferrer' }, '细粒度令牌'), '，只需目标仓库的 Contents 读写。'),
                      h('li', null, '只同步每日用量与会话计数，不上传对话。'),
                      h('li', null, 'Host 运行时约每 5 分钟检查一次。'))))),
                h('section', { className: 'v2-card' },
                  h('div', { className: 'v2-head' },
                    h('h3', null, '同步概览'),
                    h('div', { className: 'v2-row' },
                      paired && h('a', { className: 'v2-dl', href: `https://github.com/${status.repository}`, target: '_blank', rel: 'noopener noreferrer' }, '打开看板'),
                      h('button', { onClick: () => void call(runtime.current), disabled: Boolean(busy || refreshing) }, refreshing ? '刷新中…' : '刷新状态'))),
                  status ? h(React.Fragment, null,
                    h('dl', { className: 'v2-grid' },
                      h('div', null, h('dt', null, '阶段'), h('dd', null, h('span', { className: 'v2-pill', 'data-tone': tone }, phases))),
                      h('div', null, h('dt', null, '数据来源'), h('dd', null, status.dataSource ?? 'dsh-cost-meter')),
                      h('div', null, h('dt', null, '设备'), h('dd', null, status.deviceLabel ?? '未命名',
                        status.deviceId ? h('small', null, status.deviceId) : null)),
                      h('div', null, h('dt', null, '最近写入'), h('dd', null, when(status.lastSuccessAt))),
                      h('div', null, h('dt', null, '最近检查'), h('dd', null, when(status.checkedAt)))),
                    status.lastRun && h('dl', { className: 'v2-stats' },
                      h('div', null, h('dt', null, '已上传'), h('dd', null, number(status.lastRun.uploaded))),
                      h('div', null, h('dt', null, '无变化'), h('dd', null, number(status.lastRun.unchanged))),
                      h('div', null, h('dt', null, '待同步'), h('dd', null, number(status.lastRun.pending))),
                      h('div', null, h('dt', null, '冲突'), h('dd', null, number(status.lastRun.conflicts)))),
                    status.detail && h('p', { className: 'v2-note', 'data-tone': tone, style: { marginTop: '10px' } },
                      CODES[status.detail] ?? status.detail)) : h('p', { className: 'v2-sub' }, '正在读取状态…'),
                  status?.devices?.length > 0 && h('div', { className: 'v2-devs' },
                    status.devices.map(device => h('div', { className: 'v2-dev', key: device.deviceId },
                      h('div', null,
                        h('strong', null, device.deviceId === status.deviceId ? (status.deviceLabel || '本机') : `${device.deviceId.slice(0, 8)}…`),
                        h('small', null, `${number(device.days)} 天 · 最近 ${device.latest}`)),
                      device.deviceId === status.deviceId ? h('span', { className: 'v2-pill', 'data-tone': 'brand' }, '本机') : null)),
                status && h(Starter, { paired }))));
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'dshm-token-sync', order: 36, label: 'GitHub 用量同步',
        }, Panel));
      },
    };
  },
});
