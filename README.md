# 77园区 · Hermes Agent 像素办公室

在同一张地图上看多个智能体：谁在写代码，哪个任务在等你确认，哪场群聊还在讨论。每个 Hermes profile 有自己的房间，房间里的人物代表会话。点开人物，可以继续看任务进度和最近活动。

**这是 [JU0998](https://github.com/JU0998) 基于 [Márcio Junior 的 Habblaud v1.0.11](https://github.com/marmottajr/habblaud/tree/v1.0.11) 二次开发与优化的独立社区项目**。我们沿用上游像素渲染、办公楼模拟和多数据源框架，新增 Hermes 原生接入、简体中文界面和一组为智能体设计的空间。不是上游或 Nous Research 的官方版本。

**[在线体验 77园区 →](https://ju0998.github.io/77-park/)** · [快速部署](#快速部署) · [接入 Hermes](#接入-hermes) · [定制房间](#定制房间) · [隐私边界](#隐私边界)

![像素游乐场、智造车间、配音棚与仿生实验室](docs/studios.png)

*本仓库渲染器生成的模拟场景。预览使用虚构角色与示例房间名，不是实时会话截图。*

## 我们改进了什么

| 方向 | 77园区的改动 |
|---|---|
| Hermes 原生接入 | [Python 插件](bridge/habblaud_hermes)上报生命周期和工具事件；[服务端适配器](server/sources/hermes)读取可用的会话、历史和统计。接入 Hermes 不需要安装 Claude Code。 |
| 多智能体 | 按 profile 隔离账号与房间，不按工作目录合并。会话保留像素人物名，真实标题另列；子代理跟随父会话，单独处理离场和超时。 |
| 中文体验 | 增加简体中文词典、日期和数字格式、状态与操作提示；重新绘制白金像素字标和前台门牌，统一启动页、页签和安装名称。 |
| 任务与用量 | 展示任务清单、工具与终端活动、今日及本周的输入输出、缓存和估算费用。MEMORY / USER 双条按 Unicode 码点统计，不是字节、内存或上下文窗口。 |
| 群聊会议 | 将可用的 Hermes 群聊事件映射到八座会议室；白板旁仅短暂显示最近发言摘要，避免大段文字挡住画面。 |
| 原创空间与动画 | 八套不同的工位、设备、灯牌和地毯；节日装饰不覆盖主题底色。符合条件的主会话空闲满两分钟后可走向睡眠舱，入舱才闭眼、飘出 Z 并显示「睡觉中」，新工作到来后回岗。 |

休息只改变画面，不暂停模型。街机是场景装饰。费用是估算值；群聊、历史、用量和审批取决于 Hermes 版本、可用字段及插件钩子。不要把演示画面当成真实执行结果；若审批未同步，请在 Hermes 原入口确认。

## 快速部署

准备 Git、Node.js **22.12 或更新版本**和 npm，建议使用受支持的 Node.js LTS。原生终端依赖若没有匹配的预编译包，可能还需 Python 3 和本机 C++ 构建工具。Windows 使用 Hermes 时建议在同一 WSL2 环境运行两者。

点击右上角 **Fork**，把下面的 `JU0998` 换成自己的 GitHub 用户名。只想本地运行可直接照抄：

```bash
git clone https://github.com/JU0998/77-park.git
cd 77-park
npm ci
npm run build
```

### 先看演示

**在线版**：打开 [77园区完整 Demo](https://ju0998.github.io/77-park/) 直接进入全楼视图。拖动地图、滚轮缩放，点左侧角色看任务和活动，按 `O` 回到全景。手机可直接拖动、双指缩放，从左上角打开角色列表。按 `M` 看当日统计，按 `L` 播放一段独立生成的模拟工作记录，再按一次返回实时模拟。

网页版使用原客户端和浏览器内的模拟器，无需安装、登录或提供密钥。角色、账号和任务均为虚构，消息和审批只影响模拟，不连接真实终端、账号或本地服务。偏好设置由浏览器保存。请勿输入敏感信息。

自行托管：在 `npm ci` 后运行 `npm run build:tour`，将 `dist/pages/` 中的 `index.html`、`LICENSE`、`NOTICE.txt` 和 `.nojekyll` 放到静态站点即可。不要上传本地数据或配置。

**本地版**：在 Bash 里运行下方命令，打开 **http://localhost:4747**。不需要模型密钥。`Ctrl+C` 停止。

```bash
HABBLAUD_LANG=zh HABBLAUD_WORLD=0 HABBLAUD_UPDATE_CHECK=0 HABBLAUD_TERMINAL=0 \
HABBLAUD_HERMES=0 HABBLAUD_CODEX=0 HABBLAUD_GROK=0 HABBLAUD_EXTERNAL=0 \
HABBLAUD_DATA_DIR="$HOME/.habblaud-demo" npm start -- --demo
```

演示使用内置模拟器，不会自动创建八个真实 profile。演示模式不等于安全沙箱；如需完全隔离，使用没有其他智能体数据的新系统账号。界面语言可在设置中切换到简体中文。

## 接入 Hermes

先按 [Hermes Agent 官方文档](https://hermes-agent.nousresearch.com/docs/)安装并完成配置。关闭演示，在仓库根目录用下面的命令启动真实面板，保持终端打开：

```bash
HABBLAUD_LANG=zh HABBLAUD_WORLD=0 HABBLAUD_UPDATE_CHECK=0 HABBLAUD_TERMINAL=0 \
HABBLAUD_HERMES=1 HABBLAUD_CODEX=0 HABBLAUD_GROK=0 HABBLAUD_EXTERNAL=0 \
HABBLAUD_DATA_DIR="$HOME/.habblaud-park" npm start
```

在另一个终端的仓库根目录安装实时事件插件。**以下命令只针对默认配置目录**，若已存在同名插件则停止，不覆盖现有文件：

```bash
(
  set -eu
  target="$HOME/.hermes/plugins/habblaud_hermes"
  test -d "$HOME/.hermes" && test -z "${HERMES_HOME:-}" || { echo '请核对 Hermes 配置目录'; exit 1; }
  mkdir -p "$HOME/.hermes/plugins"
  mkdir "$target"
  cp bridge/habblaud_hermes/{__init__.py,plugin.yaml} "$target/"
  hermes plugins enable habblaud_hermes
)
```

- 多 profile：将同一插件复制到目标 profile 自己的 `plugins/habblaud_hermes/`，再运行 `hermes --profile <名称> plugins enable habblaud_hermes`。不要把一个 profile 的记忆或数据库复制给另一个。使用自定义目录时先核对 `HERMES_HOME`。
- 批量脚本 `scripts/install-hermes-bridge.sh` 面向标准目录，会替换所有 profile 的同名插件；首次使用建议按上面的方法逐个启用。卸载时先在对应 profile 运行 `plugins disable habblaud_hermes`，再移走自己安装的插件目录。
- 新开一次 Hermes 对话，触发一个工具调用，观察角色是否出现。空办公室通常意味着尚无新事件、插件未加载或端口不匹配。手工集成时，首个 `POST /api/hermes/events` 需要 `session`、`event` 和绝对路径 `cwd`，详见[事件解析](server/hermes/http.ts)。
- 端口占用时通过 `HABBLAUD_PORT` 更改监听端口；同步在运行 Hermes 的进程中设置 `HABBLAUD_BRIDGE_URL`，使用同一台机器的回环地址和 `/api/hermes/events`。不要指向远程服务器。

## 定制房间

默认使用 profile 的界面标题、显示名或目录名匹配主题。下表是示例别名，**不需要使用作者的配置**。未匹配的名称沿用普通房间。编辑 [departmentFor](shared/hermes-departments.ts) 增加自己的别名后，重新构建并启动。请勿将私人别名提交到公开分支。

| 示例名 | 英文别名 | 视觉设计 |
|---|---|---|
| 调度大厅 | `command` / `default` | 调度屏与指挥工位 |
| 防护中枢 | `security` | 监控墙与双屏控制台 |
| 智造车间 | `robotics` | 芯片研发、机器人设备 |
| 档案馆 | `archive` | 文书桌、卷宗与档案柜 |
| 配音棚 | `voice` | 录音设备与话筒 |
| 音乐工坊 | `music` | 键盘、混音设备 |
| 仿生实验室 | `bionics` | 仿生舱与诊断台 |
| 像素游乐场 | `game` | 动态代码屏、关卡预览、双街机和手柄试玩台 |

## 隐私边界

**公开的是代码，不是运行中的办公室。** 示例仅供本机使用，不要把主端口暴露到公网或通过隧道转发。面板可能包含工作路径、消息、任务、命令和审批内容。插件与面板之间的事件也可能包含这些信息。使用可信设备，避免共享未脱敏的截图、日志和快照。

- 以只读方式打开 Hermes 的 `state.db`。面板仍会在自己的数据目录写入本地状态和历史转录副本；请将该目录保存在仓库外，按敏感数据保护。启用插件会修改所选 Hermes 环境的插件配置。
- 上述启动示例显式关闭 World、上游版本检查和交互终端。这些设置不是所有启动方式的默认值；直接执行 `npm start` 可能启用上游可选服务并发现其他本地数据源。项目沿用 `HABBLAUD_*` 变量、插件名和部分技术标识以保持兼容。
- 本仓库不需要任何作者的登录信息。不要提交 `.env`、访问令牌、聊天记录、运行目录或记忆文件。发布自己的 Fork 前，请检查暂存区和 Git 历史。

## 开发与许可

```bash
npm run typecheck
npm test
npm run i18n:check -- zh
```

主题布局在 [client/src/world/layout](client/src/world/layout)，像素家具在 [client/src/art/furniture](client/src/art/furniture)，简体中文词典在 [shared/locales/zh.ts](shared/locales/zh.ts)。欢迎通过 Issue 或 Pull Request 分享改进，复现步骤请使用虚构数据。

本项目保留上游 [MIT 许可证及版权声明](LICENSE)，感谢 **Márcio Junior** 和 [Habblaud](https://github.com/marmottajr/habblaud) 贡献者。上游说明其原有图标、插画和海报等素材包含 AI 生成后转换的像素画；本版本新增的部门家具、工位、睡眠舱与字标见源码。再分发请保留许可和版权声明。各产品商标归相应权利人所有。
