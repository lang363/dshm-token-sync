import { Buffer } from 'node:buffer';
import { lstat, readFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';

const workflow = `name: Token 用量热力图

on:
  push:
    paths:
      - 'usage/**'
      - 'tools/render.py'
      - 'tools/render_warm.py'
      - '.github/workflows/dashboard.yml'
  schedule:
    - cron: '17 16 * * *'
  workflow_dispatch:

concurrency:
  group: dsh-token-dashboard-\${{ github.ref }}
  cancel-in-progress: false

permissions:
  contents: write

jobs:
  dashboard:
    if: \${{ github.event.repository.private && github.ref == format('refs/heads/{0}', github.event.repository.default_branch) }}
    runs-on: ubuntu-latest
    timeout-minutes: 10
    env:
      DASHBOARD_BRANCH: \${{ github.event.repository.default_branch }}
      PYTHONDONTWRITEBYTECODE: '1'
    steps:
      - uses: actions/checkout@v4
        with:
          ref: \${{ github.event.repository.default_branch }}
          fetch-depth: 1
      - name: Render and push if changed
        shell: bash
        run: |
          set -euo pipefail
          git config user.name 'github-actions[bot]'
          git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
          branch_ref="refs/heads/$DASHBOARD_BRANCH"
          for attempt in 1 2 3 4 5; do
            # Render from the latest snapshot set, not an earlier event or an old generated commit.
            git fetch --no-tags origin "$branch_ref"
            git reset --hard FETCH_HEAD
            python3 tools/render.py
            git add -A -- README.md dashboards
            if git diff --cached --quiet; then
              echo 'Dashboard already up to date.'
              exit 0
            fi
            git commit -m 'Update private token dashboard'
            if git push origin "HEAD:$branch_ref"; then
              exit 0
            fi
            # A concurrent upload advances the branch; fetch and render again without force-pushing.
            if (( attempt < 5 )); then
              sleep "$((attempt * 2))"
            fi
          done
          echo 'Could not publish the dashboard after five attempts; check branch permissions and push errors.' >&2
          exit 1
`;

const readme = `# DSH Token 用量看板

尚无用量数据。这是用于个人私有仓库的空白模板；工作流首次运行后会把本页替换成看板。

1. 新建一个由你个人账号持有的专用 **Private** 仓库，不要开启 GitHub Pages。
2. 将 ZIP 解压出的**内容**提交到仓库默认分支的根目录，确保包含隐藏目录中的 \`.github/workflows/dashboard.yml\`，而不是提交 ZIP 文件或套一层目录。浏览器批量上传可能漏掉隐藏目录；如果 GitHub 上找不到工作流文件，请用仓库的 **Add file → Create new file** 按完整路径手动创建并粘贴文件内容（先上传其他文件，最后创建工作流），或用有权更新工作流的 Git 客户端提交。
3. 在 **Actions → Token 用量热力图 → Run workflow** 选择默认分支，确认能生成空看板，再按插件设置页的提示连接这个仓库。

工作流使用 GitHub 自动提供的令牌；不要在仓库文件或 Actions Secrets 里放设备凭证。如果工作流未运行或不能提交，请检查仓库的 Actions 和默认分支规则是否允许该工作流写入。详见[配置与使用指南](SETUP.md)。
`;

const setup = `# 配置与使用指南

## 安装看板

1. 新建或选用一个归你个人账号所有的专用 GitHub **私有**仓库。保持私有，不开启 Pages，不公开分享快照。
2. 将压缩包内的文件原样提交到仓库默认分支根目录。若浏览器上传遗漏隐藏文件，先提交 \`README.md\`、本指南和 \`tools/\` 内的两个文件，再用 **Add file → Create new file** 创建 \`.github/workflows/dashboard.yml\` 并粘贴内容。\`usage/.gitkeep\` 只是空目录标记，即使没上传也不影响渲染。
3. 打开 **Actions → Token 用量热力图 → Run workflow**，选默认分支。没有快照时也会提交包含当年 SVG 的空看板。使用 GitHub 提供的工作流令牌，不必创建 Actions Secret；如果失败，请查看日志并确认仓库允许 Actions 运行及写入默认分支。
4. 在 DSHM 插件设置页连接同一个仓库。设备同步凭证只在插件的凭证输入处使用，不要提交到 GitHub 或用于上传工作流文件。

## 查看用量

- 仓库首页显示总览；按设备或年份查看热力图。首次同步后，点击图下的「查看每日用量」可看到对应日期的汇总表。
- 灰格表示没有快照，不是用量为零。不同设备和年份共用固定红色色阶。推送用量后工作流会重新生成看板，即使没有新快照也会每日刷新近期窗口。
- 看板和快照是你的私有用量记录；暂停同步不会移除已提交的数据或历史。根 README 和 \`dashboards/\` 下的看板由工作流生成，持续保留的说明请写在本指南中。
`;

const sourceFiles = ['tools/render.py', 'tools/render_warm.py'];
const maxFileBytes = 1024 * 1024; // Small allowlist; no Zip64, extra fields, or data descriptors needed.
const flags = 0x0800; // UTF-8 names.
const method = 8; // Raw DEFLATE.
const epoch = 0x0021; // DOS date: 1980-01-01 (time remains zero).

function crc32(data) {
  // ZIP CRC-32; works even with Node 22.0, before node:zlib exposed crc32().
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(entries) {
  const files = [], directory = [];
  let offset = 0, size = 0;
  for (const [path, data] of entries) {
    const name = Buffer.from(path);
    if (data.length > maxFileBytes) throw new Error(`Dashboard template entry is too large: ${path}`);
    const compressed = deflateRawSync(data);
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(epoch, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    files.push(local, name, compressed);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    local.copy(entry, 6, 4, 30); // Copy the matching metadata through the extra-field size.
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, name);
    offset += local.length + name.length + compressed.length;
    size += entry.length + name.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, ...directory, end]);
}

/** The same starter files as text, for one-touch repository deployment. */
export async function dashboardTemplateFiles() {
  const renderers = await Promise.all(sourceFiles.map(async path => {
    const source = new URL(`../${path}`, import.meta.url);
    const stat = await lstat(source);
    if (!stat.isFile() || stat.size > maxFileBytes) throw new Error(`Expected a small, regular renderer: ${path}`);
    return { path, content: await readFile(source, 'utf8') };
  }));
  return [
    { path: '.github/workflows/dashboard.yml', content: workflow },
    ...renderers,
    { path: 'README.md', content: readme },
    { path: 'SETUP.md', content: setup },
    { path: 'usage/.gitkeep', content: '' },
  ];
}

/** Zip an explicit file list; no filesystem walk and no Host state. */
export function zipFiles(files) {
  return zip(files.map(file => [file.path, Buffer.from(file.content, 'utf8')]));
}

/** Build a clean starter asset at plugin build time. No Host state or GitHub access. */
export async function buildDashboardZip() {
  return zipFiles(await dashboardTemplateFiles());
}
