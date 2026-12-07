# 林里 · 项目宣讲台 v2.0.1

当前包为 2026-11-03 已获用户授权上线的 v2.0.1。先读 [修订说明](docs/审查修订说明.md) 和 [生成规范](docs/宣讲会生成规范.md)。部署与验收细节见修订说明。

正式目标地址：https://briefing.auspex-ai.cn/

2026-11-03 从 ChatGPT Sites 迁移到用户自己的腾讯 EdgeOne 项目，页面和生成接口均无需账户登录。独立部署，不覆盖测算台。

## 维护

- `app/page.tsx`、`app/globals.css`：原宣讲台 React 页面。
- `lib/briefing.mjs`、`lib/pptx.mjs`：内容校验、分页及基于原母版的可编辑 PPT 导出。
- `cloud-functions/api/generate.js`：EdgeOne Node 云函数入口（新加坡区，120 秒）。
- `lib/public-api.mjs`：无登录接口适配、资料校验、来源检查与基础限流。
- 只在服务端环境变量配置 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`；`PUBLIC_ORIGINS` 配置允许访问的公开域名，密钥不进浏览器或静态构建。
- `npm ci && npm test && npm run build`；通过 EdgeOne CLI 从项目根目录执行构建部署，静态文件输出 `dist/`，云函数单独打包。
- 本包不包含生产密钥、历史发布脚本或用户项目数据。部署使用目标 EdgeOne 项目的既有服务端环境变量。

## 数据和访问

网页公开访问，无 ChatGPT 依赖。资料和项目内容仍在当前浏览器 IndexedDB 中；只有点击生成时才把当前项目资料提交给模型服务。下载 PPT 在浏览器中完成。换域名会形成独立存储空间，旧站资料通过“项目备份”导出，再在新站“恢复宣讲备份”导入；不会自动迁移。

可导入测算台 JSON 项目备份并保留固定项目 ID，目前不跨站自动同步。活动产品及运营方案仅保留章节分隔页，不生成正文。未确认内容保持“待确认”。PDF 需先复制正文；上传文档的图片需单独补充。

基础限流：每服务实例每小时最多 100 次、每来源 IP 12 次；使用平台 `clientIp` 而非转发头，不存储原 IP。计数随实例冷启动重置，不是跨实例的全局费用上限。同一来源同时仅执行一次生成任务。

## 飞书方案链接

- 支持 `https://*.feishu.cn/docx/...` 和 `/wiki/...` 中的新版文档。知识库节点解析后读取文档元信息和分页内容块，保留普通表格的行列关系。
- 使用飞书用户 OAuth 授权：`docx:document:readonly wiki:node:read docs:document.media:download sheets:spreadsheet:read`，无写权限、不申请离线访问。读取接口只使用当前会话的用户 token，绝不回退到机器人身份。
- `lib/feishu-auth.mjs`：同源 POST 发起授权、随机 state、PKCE S256、v2 兼容端点 token 交换（始终携带 S256 PKCE）、AES-256-GCM 加密 HttpOnly/Secure/SameSite Cookie（长 token 分片）、按 token 实际有效期过期，最多两小时；断开连接清除当前浏览器会话。凭证不进入前端 JS、IndexedDB、项目备份或日志。
- 服务端需配置 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`、`FEISHU_SESSION_SECRET`（32 字节随机十六进制）、`FEISHU_ENABLED=true` 和 `PUBLIC_SITE_URL=https://briefing.auspex-ai.cn`。
- 飞书应用安全设置添加精确回调 `https://briefing.auspex-ai.cn/api/feishu/callback`；所需用户身份权限已经存在。回调已保存，用户已完成只读授权。
- `lib/feishu-document.mjs`：仅允许飞书 HTTPS 链接，不直接抓取用户提供的任意网址；匿名/跨站请求拒绝。最多 5,000 块、正文 50,000 字，读取失败不覆盖现有资料。
- 读取文档图片、普通表格和内嵌电子表格（包括单元格图片与浮动图片）。合并单元格将标题展开到对应格，保留阅读含义；电子表格使用计算后格式化值，导出可编辑的原始表格。图片按原文上下文匹配宣讲页面，完整原文、原表和全部配图保存在项目中，仅在用户勾选附录后进入 PPT。图片文字不会 OCR，任意附件、多维表格、子文档和外部 iframe 仍会明确提示未展开，不递归扫描知识库。
- 同一文档重新读取时替换未修改的旧导入片段；若用户手动改过旧片段，则先确认再追加新版，保留手工修改。生成与导出仍采用既有品牌模板。

## 模型连接修复与故障区分

2026-11-03 云端受保护探测确认：`api.deepseek.com` 的系统 DNS 正常，但平台全局 `fetch` 对模型请求使用未替换的 `{{pages_proxy_host}}`，产生 ENOTFOUND。`lib/https-fetch.mjs` 改用 Node 原生 HTTPS，保留 TLS/SNI 验证、发送 Content-Length、总超时及响应体上限，不固定 IP，也不关闭证书校验。云端原生 HTTPS 请求模型列表已返回 200。

模型 POST 的 502/503/504 最多三次尝试，共用原 110 秒截止时间；授权失败、限流、用户取消不自动重试。模型服务自身繁忙或超时仍会显示真实失败，保留项目资料。不得把探测接口成功当成完整 PPT 生成验收通过。

- EdgeOne Node 适配层会用 `Object.fromEntries(response.headers)` 转换响应。`edgeOneCookies` 保留多个 Set-Cookie 为 Node 响应头数组，避免回调与退出时丢失 Cookie；测试覆盖长 token 分片和退出清理。

## 飞书图表接入（2026-11-03）

- 原有连接须点“补充图表授权”，新增两项用户权限均已在应用中开通，无需修改机器人权限。飞书仍按当前用户的原文权限决定是否允许读取和下载。
- `feishu-media.mjs` 签发 30 分钟、绑定当前用户会话的图片票据；浏览器通过同源 POST 下载，服务端检查图片魔数与 10 MB 上限，不把用户凭证暴露给浏览器或 CDN。重定向只允许飞书 HTTPS 域名。图片数据不进入模型请求，仅发送来源 ID 和原文上下文。
- `feishu-client.mjs` 最多三个图片请求并发，每秒最多约四次；短暂限流或上游失败最多重试两次。图片本机压缩保存，原长宽比不变，GIF 使用首帧。失败项逐项留痕，不假装完整导入。
- 内嵌电子表格最多 12 个，每表 2,000 行、100 列、50,000 单元格；跨批次校验版本。最多 150 张图片，本机图片数据上限 80 MB，PPT 最多 400 页，项目备份恢复上限 120 MB。超过上限报错或明确标记，不静默丢弃。
- `source-pages.mjs` 独立保存原始资料附录，不依赖模型摘要完整性。宽表横向分页重复首列，长单元格在后续原文页完整展开；图片等比放入母版正文区域，附原文位置。PPT 中图片去重嵌入，文字和表格保持可编辑。
- 此次接入的真实验收以迁移记录为准；未完成新权限授权时不得标记为通过。


## 2026-11-05 Favicon release

Added browser tab icons and updated source references. Production deployment `dp3tbn66k1zf`: Success / UsedInProd=true. Production icon bytes match local assets. Calculator model regression and application builds passed. Monitor authentication still rejects unsigned API reads. Browser automation timed out; no browser screenshot acceptance claimed. Receipt: `/Users/fiora/Documents/Codex/2026-11-05/new-chat/work/favicon/verification.json`.
