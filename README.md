# 林里品牌工作坊 · AI 创作室

这是从工作坊本地预览提取的 React + TypeScript 前端。打开后直接进入创作室，使用演示身份。文字由本地规则回复，海报用 Canvas 绘制。运行预览无需 API Key。

## 启动

使用 Node.js 22.13 或更高的 22.x 版本，或 Node.js 24/26。解压后进入包含 package.json 的目录运行以下命令，打开终端显示的本地网址。

```sh
npm ci
npm run dev
```

用 `npm run build` 做 TypeScript 检查并生成 dist。如需查看构建结果，运行 `npm run preview`。

## 给前端修改者

| 文件 | 用途 |
| --- | --- |
| app/studio/CreativeStudio.tsx | 欢迎页、聊天记录、统一输入框、设置和快捷操作 |
| app/studio/studio.css | 组件布局、桌面和窄屏样式 |
| app/studio/PosterArt.tsx | 海报绘制、配色、画幅和 PNG 下载 |
| app/studio/settings.ts | 两个 GPT 模型、五档推理、三种输出方式和默认值 |
| app/studio/preview.ts | 示例回复、连续改图和每轮记录的数据结构 |
| src/main.tsx、src/preview-host.css | 独立预览入口，提供演示账号、工作坊主题变量和全屏布局 |

优化时可以从欢迎态、对话态和手机宽度下的输入区开始。模型、推理、输出三项属于当前输入框；已发送消息保留发送当时的设置。会话与草稿按 owner 存在当前标签页的 sessionStorage。主题跟随系统，工作坊内由根元素 data-theme 控制。

### 回归场景

1. 在自动判断模式想三个上新主题，再按第二个方向画海报。继续改颜色、放大杯子、改横版，最后下载 PNG。
2. 将输出切换为「仅对话」，发送画海报的要求，应收到文字构图建议。切换到「生图」再发送，图片应出现在同一个聊天框中。
3. 在 Sol 和 Astra 之间切换，检查低、中、高、超高、最高五档。刷新后确认模型、档位、输出、历史和未发送草稿都保留。
4. 检查浅色与深色、390 像素手机宽度、键盘发送、Shift + Enter 换行，以及中文输入法选词时的回车。

## 接回工作坊

当前工作坊本地预览已经有 `#studio` 入口。将改好的 `app/studio/` 按同一路径合回即可；如果新增图片、字体或依赖，也要一起带回，并更新工作坊依赖清单。独立运行用的 `src/main.tsx` 和 `src/preview-host.css` 仅供本包使用。

工作坊在 `app/Workshop.tsx` 懒加载默认导出的 `CreativeStudio`，挂载方式为 `<CreativeStudio key={user.id} owner={user.id}/>`。`app/CloudProjects.tsx` 负责恢复工具入口。真实模型调用属于后续服务端接入；当前可用本地模板验证前端体验。
