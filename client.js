window.__ModuleLoader__.load({
  id: 'dshm-token-sync',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const tokenURL = 'https://github.com/settings/personal-access-tokens/new';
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
    const count = value => Number.isSafeInteger(value) && value >= 0 ? String(value) : '—';
    function time(value) {
      if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return '—';
      return new Date(value).toLocaleString();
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
                  if (action === 'connect' && next.enabled) setLabelDraft(null);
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
          const counts = status?.counts;
          return h('section', null,
            h('h3', null, 'DSHM 上下文洞察 · GitHub 用量同步'),
            h('p', null, '只同步「上下文洞察」按设备、按日的用量汇总，不上传对话，也不会向公开仓库上传。只连接当前 Host；其他设备需各自在本机开启。Host 运行时约每 5 分钟检查一次，停机时不运行。'),
            !local ? h('p', null, '请在当前 Host 本机用所有者会话打开此设置；不要在远程页面输入令牌。') : h(React.Fragment, null,
              h('p', null, link(tokenURL, '创建 GitHub 细粒度个人访问令牌'), '：仅选要绑定的目标仓库，将仓库权限 Contents（内容）设为 Read and write（读取和写入）。每台设备使用一枚独立令牌。'),
              h('form', { autoComplete: 'off', onSubmit: connect },
                h('p', null, h('label', null, '目标仓库 ', h('input', { type: 'text', value: repository, placeholder: 'owner/repo', maxLength: 140, required: true,
                  disabled: controlsDisabled || pairedRepository !== null, autoCapitalize: 'none', spellCheck: false,
                  'aria-describedby': repositoryHintId, onChange: event => setRepositoryDraft(event.currentTarget.value) }))),
                h('p', { id: repositoryHintId }, pairedRepository !== null ? '此 Host 已绑定该仓库，暂停同步也不会解除绑定。' :
                  '填写私有个人仓库的 owner/repo；仅使用 ASCII 字符，不要填写网址。连接成功后，此 Host 会锁定目标仓库。'),
                h('p', null, h('label', null, '设备名 ', h('input', { type: 'text', value: label, maxLength: 64, required: true,
                  disabled: controlsDisabled, 'aria-describedby': labelHintId, onChange: event => setLabelDraft(event.currentTarget.value) }))),
                h('p', { id: labelHintId }, '1–32 个字符，可用中英文等文字、数字、空格和 . _ - ( ) （ ）。'),
                h('p', null, h('label', null, 'GitHub 细粒度令牌 ', h('input', { ref: password, type: 'password', autoComplete: 'new-password',
                  disabled: controlsDisabled, required: Boolean(status && !status.hasCredential), maxLength: 256,
                  autoCapitalize: 'none', spellCheck: false, 'aria-describedby': tokenHintId }))),
                h('p', { id: tokenHintId }, status?.hasCredential ? '已保存本机令牌；留空会继续使用它。' : '仅在此处输入令牌，不要把令牌发送到对话。'),
                h('p', null,
                  h('button', { type: 'submit', disabled: controlsDisabled }, status?.enabled ? '更新连接' : '连接并开启'), ' ',
                  h('button', { type: 'button', disabled: controlsDisabled || !status?.enabled, onClick: () => { void request(runtime.current, { action: 'sync' }); } }, '立即同步'), ' ',
                  h('button', { type: 'button', disabled: controlsDisabled || !status?.enabled, onClick: () => {
                    if (password.current) password.current.value = '';
                    void request(runtime.current, { action: 'pause' });
                  } }, '暂停同步'), ' ',
                  h('button', { type: 'button', 'aria-disabled': Boolean(work || refreshing), onClick: () => { void request(runtime.current); } }, '刷新状态'))),
              h('p', { role: 'status' }, work ? lookup(messages, work, '') : notice),
              h('h4', null, '本机状态'),
              h('p', { role: 'status' }, readError ? `${readError}${status ? ' 下方为上次读取的状态。' : ''}` :
                !status ? '正在读取本机状态…' : ''),
              status && h('dl', null,
                h('dt', null, '目标仓库'), h('dd', null, validRepository(pairedRepository) ? link(`https://github.com/${pairedRepository}`, pairedRepository) : '未确认'),
                h('dt', null, '自动同步'), h('dd', null, status.enabled ? '已开启' : '未开启'),
                h('dt', null, '当前阶段'), h('dd', null, lookup(phases, status.phase, '状态未知，请刷新。')),
                h('dt', null, '设备'), h('dd', null, status.deviceLabel || '未命名', status.deviceId ? `（${status.deviceId}）` : ''),
                h('dt', null, '上次检查'), h('dd', null, time(status.checkedAt)),
                h('dt', null, '最近一次 GitHub 写入确认'), h('dd', null, time(status.lastSuccessAt)),
                h('dt', null, '最近一轮结果（按天）'), h('dd', null,
                  `上传 ${count(counts?.uploaded)} · 无变化 ${count(counts?.unchanged)} · 待同步 ${count(counts?.pending)} · 冲突 ${count(counts?.conflicts)}`))));
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dshm-token-sync',
          order: 69, label: 'DSHM GitHub 用量同步' }, TokenSyncPanel));
      },
    };
  },
});
