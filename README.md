# Ash-Trans

在 VS Code 中划词翻译的卡片插件：选中单词或文本后按快捷键，在右侧编辑器打开翻译卡片。

## 功能

- 选中单词或文本后按 `Alt+T`（可修改），在右侧新编辑组打开翻译卡片，焦点保留在编辑器。
- 再次划词按快捷键即可实时更新同一张卡片。
- 英文单词展示音标（英/美发音）、释义、考试标签、变形词、双语例句、词组搭配、同近义词。
- 中文单词展示英文释义、双语例句（可按释义筛选）。
- 其余文本或词条未收录时自动转为整句翻译，译文支持复制与朗读。
- 音色可按语言在下拉框中选择，选择结果会被记住；切换音色后立即试听。
- 卡片中的蓝色单词或词组可直接点击查询。
- 点击卡片关闭按钮或按 `Esc` 关闭卡片。

## 使用

1. 在编辑器中选中要翻译的文本。
2. 按 `Alt+T`（或从命令面板执行 `Ash-Trans: 翻译选中文本`）。
3. 在右侧卡片查看结果。

## 配置

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `ash-trans.targetLanguage` | string | `zh` | 译文的目标语言。当源语言与目标语言相同时自动切换：中文 ↔ 英文；其余语言切换为中文。 |
| 快捷键 `ash-trans.translateSelection` | keybinding | `Alt+T` | 可在「键盘快捷方式」中搜索 `ash-trans.translateSelection` 修改，条件为编辑器获得焦点。 |

## 开发

```bash
npm install
npm run build      # 构建 dist/extension.js 与 dist/webview/main.js
npm run watch      # 监听源码变更并持续构建
npm run typecheck  # TypeScript 类型检查
```

在 VS Code 中打开本目录，按 `F5` 启动「运行 Ash-Trans 扩展」即可调试。

## 目录结构

```
src/
  extension.ts        扩展入口：命令、卡片面板与消息处理
  panelHtml.ts        卡片面板 HTML 与 CSP
  api.ts              语言检测、词典、翻译、语音接口
  languages.ts        目标语言规则与音色表
  protocol.ts         扩展进程与 Webview 的消息类型
  types.ts            接口数据结构
  webview/
    main.ts           Webview 脚本：交互与音频播放
    render.ts         卡片界面渲染
    style.css         主题化样式
    icons.ts          内联 SVG 图标
media/
  icon.png            扩展图标
  playing.gif         播放中动画
```
