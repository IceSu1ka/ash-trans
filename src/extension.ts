import * as vscode from 'vscode';
import { ApiError, errorMessage, lookup, synthesizeSpeech } from './api';
import { buildCardHtml } from './panelHtml';
import type { CardState, HostToWebview, WebviewToHost } from './protocol';

const PANEL_ID = 'ash-trans.card';
const PANEL_TITLE = 'Ash-Trans';
const SPEAKERS_STATE_KEY = 'ash-trans.speakers';

class CardPanel {
  private panel: vscode.WebviewPanel | undefined;
  private ready = false;
  private state: CardState | null = null;
  private requestSeq = 0;
  private speakers: Record<string, string>;
  /** 仅开发调试时创建日志输出通道，正式版本不输出日志。 */
  private readonly output: vscode.OutputChannel | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {
    if (context.extensionMode !== vscode.ExtensionMode.Production) {
      this.output = vscode.window.createOutputChannel('Ash-Trans');
    }
    this.speakers = { ...context.globalState.get<Record<string, string>>(SPEAKERS_STATE_KEY, {}) };
  }

  private log(message: string): void {
    this.output?.appendLine(`[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${message}`);
  }

  /** 翻译当前编辑器中选中的文本。 */
  translateSelection(): void {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      void vscode.window.showWarningMessage('请先在编辑器中选中要翻译的文本');
      return;
    }
    const text = editor.document.getText(editor.selection).trim();
    if (!text) {
      void vscode.window.showWarningMessage('请先选中要翻译的文本');
      return;
    }
    void this.translate(text);
  }

  /** 关闭翻译卡片面板，输出日志通道保持可用。 */
  closePanel(): void {
    this.panel?.dispose();
  }

  dispose(): void {
    this.panel?.dispose();
    this.output?.dispose();
  }

  private ensurePanel(): vscode.WebviewPanel {
    if (this.panel) return this.panel;

    const { extensionUri } = this.context;
    const panel = vscode.window.createWebviewPanel(
      PANEL_ID,
      PANEL_TITLE,
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(extensionUri, 'dist', 'webview'),
          vscode.Uri.joinPath(extensionUri, 'media'),
        ],
      },
    );
    panel.iconPath = vscode.Uri.joinPath(extensionUri, 'media', 'icon.png');
    panel.webview.html = buildCardHtml(panel.webview, extensionUri);

    this.panel = panel;
    this.ready = false;

    panel.onDidDispose(() => {
      if (this.panel !== panel) return;
      this.panel = undefined;
      this.ready = false;
      this.state = null;
      this.requestSeq += 1;
    });

    panel.webview.onDidReceiveMessage((message: WebviewToHost) => {
      void this.handleMessage(panel, message);
    });

    return panel;
  }

  private post(message: HostToWebview): void {
    if (!this.panel) return;
    void this.panel.webview.postMessage(message);
  }

  private updateState(state: CardState): void {
    this.state = state;
    if (this.panel && this.ready) {
      this.post({ type: 'state', state });
    }
  }

  private async translate(text: string): Promise<void> {
    const seq = ++this.requestSeq;

    if (this.panel) {
      if (!this.panel.visible || !this.panel.active) {
        this.panel.reveal(vscode.ViewColumn.Beside, true);
      }
    } else {
      this.ensurePanel();
    }

    this.updateState({ kind: 'loading', text });

    try {
      const preferred = vscode.workspace.getConfiguration('ash-trans').get<string>('targetLanguage', 'zh');
      const result = await lookup(text, preferred, (line) => this.log(line));
      if (seq !== this.requestSeq) return;
      this.updateState({ kind: 'result', result });
    } catch (error) {
      if (!(error instanceof ApiError)) this.log(`✗ 查询异常：${String(error)}`);
      if (seq !== this.requestSeq) return;
      this.updateState({ kind: 'error', text, message: errorMessage(error) });
    }
  }

  private async handleMessage(panel: vscode.WebviewPanel, message: WebviewToHost): Promise<void> {
    if (panel !== this.panel || !message || typeof message !== 'object') return;

    switch (message.type) {
      case 'ready': {
        this.ready = true;
        const playingUrl = panel.webview
          .asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'playing.gif'))
          .toString();
        this.post({ type: 'init', state: this.state, speakers: this.speakers, playingUrl });
        break;
      }
      case 'tts': {
        const { id, text, speaker, lang } = message;
        if (typeof id !== 'number' || typeof text !== 'string' || typeof speaker !== 'string' || typeof lang !== 'string') {
          return;
        }
        try {
          const audio = await synthesizeSpeech(text, speaker, lang, (line) => this.log(line));
          if (panel !== this.panel) return;
          this.post({ type: 'ttsResult', id, ok: true, base64: audio.base64, mimeType: audio.mimeType });
        } catch (error) {
          if (!(error instanceof ApiError)) this.log(`✗ 语音异常：${String(error)}`);
          if (panel !== this.panel) return;
          this.post({ type: 'ttsResult', id, ok: false, message: errorMessage(error) });
        }
        break;
      }
      case 'copy':
        if (typeof message.text === 'string') {
          await vscode.env.clipboard.writeText(message.text);
        }
        break;
      case 'lookup':
        if (typeof message.text === 'string' && message.text.trim()) {
          void this.translate(message.text.trim());
        }
        break;
      case 'saveSpeaker':
        if (typeof message.lang === 'string' && typeof message.speaker === 'string') {
          this.speakers = { ...this.speakers, [message.lang]: message.speaker };
          await this.context.globalState.update(SPEAKERS_STATE_KEY, this.speakers);
        }
        break;
      case 'close':
        panel.dispose();
        break;
    }
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const card = new CardPanel(context);
  context.subscriptions.push(
    vscode.commands.registerCommand('ash-trans.translateSelection', () => card.translateSelection()),
    vscode.commands.registerCommand('ash-trans.closePanel', () => card.closePanel()),
    { dispose: () => card.dispose() },
  );
}

export function deactivate(): void {
  // 无需额外清理，面板随扩展停用自动释放。
}
