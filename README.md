# TakeTwo

拿一张或两张人物照片在本机快速跑通的 AI 视频工具站教学项目，支持 **Duo（双图角色替换）** 与 **Solo（单图生视频）** 两种模式，默认零成本本地 `mock` 运行，可按需单独测试接入上游视频模型。

![TakeTwo 预览](public/lobby.jpg)

> 致谢：本项目基于浅水虾（qianshuixia）开源项目 [https://github.com/qianshuixia/shrimpreel](https://github.com/qianshuixia/shrimpreel) 整理改造，**完整保留原项目 MIT 开源协议**。

## 环境要求

- **Node.js 24 LTS**（建议前往 [nodejs.org](https://nodejs.org/) 安装）
- **Git（可选）**：仅在使用 `git clone` 时需要；新手直接点击仓库页 `Code → Download ZIP` 下载解压即可

## 快速开始（本地 mock 模式）

1. 下载仓库压缩包并解压，确认进入**直接包含 `package.json` 的项目根目录**（不要停留在外层套壳目录）。
2. 在项目根目录打开终端，依次执行（Windows PowerShell 如遇脚本策略拦截，请将 `npm` 替换为 `npm.cmd` 或改用 cmd）：

```bash
npm ci
npm run setup
npm run dev
```

3. 保持开发站终端运行，在浏览器打开终端输出的地址（默认 `http://localhost:3000`）。
4. 如需自动校验本地 mock 链路，确认开发站处于 `mock` 模式且运行在 **3000** 端口后，另开一个终端执行：

```bash
npm run verify:local
```

## 安全与模式提示

- **默认本地 mock 模式**：`npm run setup` 仅在本地初始化随机会话密钥、本地 D1 与本地 R2 示例素材，无需注册 Cloudflare，也不会发起线上模型调用。`mock` 演示模式只会返回模板演示片，**不会真实换人**；页面里的站内积分仅为本地虚拟分，与外部模型平台的 Credits 完全独立。
- **切勿公开密钥**：`.dev.vars` 中的 `SESSION_SECRET` 与个人 API Key 均属于私密凭证，**严禁截图、发给 AI、公开分享或提交到 Git 仓库**。每次修改 `.dev.vars` 后需在终端按 `Ctrl+C` 停掉并重新运行 `npm run dev` 生效。
- **双图素材合规说明**：双图模式（Duo）默认依赖课件提供的公网静音参考视频进行演示，请在合法合规范围内使用；如需二次开发、商用或自行合成音轨，请务必使用已获合法授权的视频与音频素材。
- **真实接入需单独测试**：如需接入真实视频模型（如 Wan 3.0 / LYRouter）或部署到线上、接入真实支付，请结合自身账号额度与合规要求**单独配置并测试**（本地媒体桥接固定对接 `3000` 端口；只有在真实模式下点击生成并提交成功才涉及平台 Credits 消耗）。

## 配套 Prompt 文件

- [prompts/start.txt](prompts/start.txt) — 本机启动与 mock 自检指令
- [prompts/duo.txt](prompts/duo.txt) — 双图模式（Duo · 2 photos）改站指令
- [prompts/solo.txt](prompts/solo.txt) — 单图模式（Solo · 1 photo）改站指令
- [prompts/model-duo.txt](prompts/model-duo.txt) — 双图模式视频生成 Prompt 模板
- [prompts/model-solo.txt](prompts/model-solo.txt) — 单图模式视频生成 Prompt 模板

## License

本项目保留上游 [qianshuixia/shrimpreel](https://github.com/qianshuixia/shrimpreel) 的 **MIT License**。
