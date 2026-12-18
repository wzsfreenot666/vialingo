/* ============================================================================
   * 60 - Shadow DOM 样式
   * ========================================================================== */

  const SHADOW_CSS = `
.vl-app {
  --vl-accent: #4f7cff;
  --vl-accent-2: #7c5cff;
  --vl-bg: #ffffff;
  --vl-bg-soft: #f3f5fb;
  --vl-card: #ffffff;
  --vl-text: #14171f;
  --vl-sub: #667085;
  --vl-border: rgba(15, 23, 42, 0.11);
  --vl-danger: #e5484d;
  --vl-ok: #16a34a;
  --vl-shadow: 0 18px 50px rgba(15, 23, 42, 0.24);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  font-size: 14px;
  line-height: 1.5;
  color: var(--vl-text);
  -webkit-text-size-adjust: 100%;
  text-align: left;
  letter-spacing: 0;
}
.vl-app[data-theme="dark"] {
  --vl-bg: #171a22;
  --vl-bg-soft: #222634;
  --vl-card: #1c202b;
  --vl-text: #eef1f7;
  --vl-sub: #98a2b3;
  --vl-border: rgba(255, 255, 255, 0.12);
  --vl-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
}
.vl-app, .vl-app * { box-sizing: border-box; }
.vl-hidden { display: none !important; }

/* 悬浮球：停靠时缩到屏幕边缘，只露出约 2/3 个圆，尽量不挡文字 */
.vl-ball {
  position: fixed;
  width: 42px;
  height: 42px;
  border: 0;
  border-radius: 50%;
  background: linear-gradient(135deg, #4f7cff 0%, #7c5cff 100%);
  color: #fff;
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 5px 16px rgba(79, 124, 255, 0.38), 0 2px 5px rgba(0, 0, 0, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2147483000;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  cursor: pointer;
  padding: 0;
  margin: 0;
  outline: none;
  transition: left 0.24s cubic-bezier(0.2, 0.8, 0.2, 1), top 0.24s cubic-bezier(0.2, 0.8, 0.2, 1), transform 0.15s ease, opacity 0.15s ease;
}
/* 扩大触控热区（不改变视觉大小）：贴边露出 28px 时，可点区域向屏幕内延伸 */
.vl-ball::before {
  content: "";
  position: absolute;
  inset: -10px;
  border-radius: 50%;
}
.vl-ball-txt {
  display: block;
  position: relative;
  pointer-events: none;
  transition: transform 0.2s ease;
}
.vl-ball[data-side="left"] .vl-ball-txt { transform: translateX(7px); }
.vl-ball[data-side="right"] .vl-ball-txt { transform: translateX(-7px); }
.vl-ball:active { transform: scale(0.93); }
.vl-ball.vl-dragging { cursor: grabbing; opacity: 0.92; transform: scale(1.08); transition: transform 0.15s ease, opacity 0.15s ease; }
.vl-ball.vl-dragging .vl-ball-txt { transform: translateX(0); }

/* 划词后的“译”气泡 */
.vl-bubble {
  position: fixed;
  min-width: 44px;
  height: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: 22px;
  background: linear-gradient(135deg, #4f7cff 0%, #7c5cff 100%);
  color: #fff;
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  box-shadow: 0 6px 20px rgba(79, 124, 255, 0.45), 0 2px 6px rgba(0, 0, 0, 0.2);
  z-index: 2147483600;
  display: none;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-user-select: none;
  user-select: none;
  outline: none;
  margin: 0;
  line-height: 1;
}
.vl-bubble.vl-show { display: inline-flex; }
.vl-bubble:active { transform: scale(0.94); }

/* 遮罩 */
.vl-mask {
  position: fixed;
  top: 0; right: 0; bottom: 0; left: 0;
  background: rgba(8, 12, 22, 0.42);
  z-index: 2147483500;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease;
}
.vl-mask.vl-open { opacity: 1; pointer-events: auto; }

/* 主面板（底部抽屉） */
.vl-panel {
  position: fixed;
  left: 50%;
  bottom: 0;
  width: 100%;
  max-width: 560px;
  max-height: 84vh;
  background: var(--vl-bg);
  color: var(--vl-text);
  border-radius: 22px 22px 0 0;
  box-shadow: var(--vl-shadow);
  z-index: 2147483550;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: translate(-50%, 105%);
  transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  border: 1px solid var(--vl-border);
  border-bottom: 0;
}
.vl-panel.vl-open { transform: translate(-50%, 0); }
@media (min-width: 700px) {
  .vl-panel { bottom: 18px; border-radius: 22px; border-bottom: 1px solid var(--vl-border); }
  .vl-panel:not(.vl-open) { transform: translate(-50%, 115%); }
}

.vl-panel-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 15px 16px 8px 18px;
  flex-shrink: 0;
}
.vl-logo {
  width: 32px; height: 32px; border-radius: 10px; flex-shrink: 0;
  background: linear-gradient(135deg, #4f7cff 0%, #7c5cff 100%);
  color: #fff; font-weight: 700; font-size: 16px;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 4px 10px rgba(79, 124, 255, 0.3);
}
.vl-head-text { flex: 1; min-width: 0; }
.vl-title { font-size: 16.5px; font-weight: 700; line-height: 1.25; }
.vl-title small { font-weight: 500; color: var(--vl-sub); font-size: 12px; margin-left: 4px; }
.vl-subtitle { font-size: 11.5px; color: var(--vl-sub); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vl-icon-btn {
  width: 34px; height: 34px; border-radius: 50%; border: 0; flex-shrink: 0;
  background: var(--vl-bg-soft); color: var(--vl-sub);
  font-size: 18px; line-height: 1; display: flex; align-items: center; justify-content: center;
  cursor: pointer; font-family: inherit; padding: 0; margin: 0;
}
.vl-icon-btn:active { transform: scale(0.94); }

.vl-tabs { display: flex; gap: 6px; padding: 4px 16px 8px; flex-shrink: 0; }
.vl-tab {
  flex: 1; padding: 9px 4px; border: 0; border-radius: 11px; background: transparent;
  color: var(--vl-sub); font-family: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer;
}
.vl-tab.vl-active { background: var(--vl-bg-soft); color: var(--vl-accent); }

.vl-body {
  flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch;
  padding: 4px 16px 20px 16px;
}
.vl-body::-webkit-scrollbar { width: 5px; }
.vl-body::-webkit-scrollbar-thumb { background: var(--vl-border); border-radius: 3px; }

.vl-section-title {
  font-size: 12px; font-weight: 600; color: var(--vl-sub);
  margin: 14px 2px 8px; letter-spacing: 0.02em;
}
.vl-section-title:first-child { margin-top: 6px; }
.vl-card {
  background: var(--vl-card); border: 1px solid var(--vl-border);
  border-radius: 15px; padding: 13px; margin-bottom: 10px;
}
.vl-row { display: flex; align-items: center; gap: 10px; }
.vl-row.vl-wrap { flex-wrap: wrap; }
.vl-grow { flex: 1; min-width: 0; }
.vl-col { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
.vl-col:last-child { margin-bottom: 0; }
.vl-label { font-size: 12.5px; color: var(--vl-sub); font-weight: 500; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.vl-hint { font-size: 11.5px; color: var(--vl-sub); line-height: 1.5; }

.vl-input, .vl-select, .vl-textarea {
  width: 100%; border: 1px solid var(--vl-border); background: var(--vl-bg); color: var(--vl-text);
  border-radius: 10px; padding: 10px 12px; font-family: inherit; font-size: 14px; line-height: 1.4;
  outline: none; margin: 0; -webkit-appearance: none; appearance: none;
}
.vl-select {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5L6 6.5L11 1.5' stroke='%23667085' stroke-width='1.8' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 12px center; padding-right: 32px;
}
.vl-input:focus, .vl-select:focus, .vl-textarea:focus {
  border-color: var(--vl-accent); box-shadow: 0 0 0 3px rgba(79, 124, 255, 0.15);
}
.vl-textarea { min-height: 110px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.55; white-space: pre; }
.vl-select-sm {
  width: auto; min-width: 116px; max-width: 64%; padding: 6px 26px 6px 10px;
  font-size: 12.5px; line-height: 1.3; border-radius: 9px;
  background-position: right 9px center;
}
.vl-inline-field {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--vl-border);
}
.vl-inline-field .vl-label { flex: 1; min-width: 0; }
.vl-preset-fold {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  width: 100%; text-align: left; padding: 10px 12px; margin: 10px 0 6px;
  border: 1px dashed var(--vl-border); border-radius: 12px; background: var(--vl-bg-soft);
  color: var(--vl-text); font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
  line-height: 1.4;
}
.vl-preset-fold.vl-open { border-style: solid; }
.vl-preset-fold:active { transform: scale(0.99); }

.vl-btn {
  border: 0; border-radius: 12px; padding: 9px 13px; font-family: inherit; font-size: 13.5px; font-weight: 600;
  background: var(--vl-bg-soft); color: var(--vl-text); cursor: pointer; line-height: 1.3;
  touch-action: manipulation; transition: transform 0.12s ease, opacity 0.12s ease; white-space: nowrap;
}
.vl-btn:active { transform: scale(0.97); }
.vl-btn[disabled] { opacity: 0.5; pointer-events: none; }
.vl-btn-primary {
  background: linear-gradient(135deg, #4f7cff 0%, #7c5cff 100%); color: #fff;
  box-shadow: 0 6px 16px rgba(79, 124, 255, 0.28);
}
.vl-btn-ghost { background: transparent; color: var(--vl-sub); border: 1px solid var(--vl-border); }
.vl-btn-danger { background: rgba(229, 72, 77, 0.1); color: var(--vl-danger); }
.vl-btn-ok { background: rgba(22, 163, 74, 0.12); color: var(--vl-ok); }
.vl-btn-block { width: 100%; padding: 13px 16px; font-size: 15px; border-radius: 14px; }
.vl-btn-small { padding: 6px 10px; font-size: 12px; border-radius: 9px; }
.vl-btn-row { display: flex; gap: 8px; flex-wrap: wrap; }
.vl-btn-row .vl-btn { flex: 1; min-width: 72px; }

.vl-seg { display: flex; background: var(--vl-bg-soft); border-radius: 12px; padding: 3px; gap: 2px; }
.vl-seg-item {
  flex: 1; text-align: center; padding: 8px 6px; font-size: 13px; border-radius: 9px;
  color: var(--vl-sub); background: transparent; border: 0; font-family: inherit; cursor: pointer; font-weight: 500;
}
.vl-seg-item.vl-active { background: var(--vl-bg); color: var(--vl-text); font-weight: 600; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.1); }

.vl-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 5px 0; cursor: pointer; font-size: 14px; }
.vl-switch input { position: absolute; opacity: 0; width: 0; height: 0; }
.vl-switch-track {
  width: 42px; height: 24px; border-radius: 12px; background: #cbd2e0; position: relative; flex-shrink: 0; transition: background 0.18s ease;
}
.vl-switch-track::after {
  content: ""; position: absolute; width: 20px; height: 20px; border-radius: 50%; background: #fff;
  top: 2px; left: 2px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25); transition: transform 0.18s ease;
}
.vl-switch input:checked + .vl-switch-track { background: var(--vl-accent); }
.vl-switch input:checked + .vl-switch-track::after { transform: translateX(18px); }
.vl-app[data-theme="dark"] .vl-switch-track { background: #3a4256; }

.vl-progress { height: 8px; border-radius: 4px; background: var(--vl-bg-soft); overflow: hidden; margin: 8px 0 6px; }
.vl-progress-bar { height: 100%; width: 0; border-radius: 4px; background: linear-gradient(90deg, #4f7cff, #7c5cff); transition: width 0.25s ease; }

.vl-badge {
  display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px;
  font-size: 10.5px; font-weight: 600; line-height: 1.5; white-space: nowrap;
  background: rgba(79, 124, 255, 0.12); color: var(--vl-accent);
}
.vl-badge-warn { background: rgba(245, 158, 11, 0.16); color: #b45309; }
.vl-badge-ok { background: rgba(22, 163, 74, 0.13); color: var(--vl-ok); }
.vl-app[data-theme="dark"] .vl-badge-warn { color: #fbbf24; }
.vl-app[data-theme="dark"] .vl-badge-ok { color: #4ade80; }

.vl-provider {
  display: flex; gap: 10px; align-items: flex-start; padding: 12px; margin-bottom: 8px;
  border: 1px solid var(--vl-border); border-radius: 14px; background: var(--vl-card);
}
.vl-provider.vl-provider-active { border-color: var(--vl-accent); box-shadow: 0 0 0 2px rgba(79, 124, 255, 0.13); }
.vl-provider-info { flex: 1; min-width: 0; }
.vl-provider-name { font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.vl-provider-meta { font-size: 11.5px; color: var(--vl-sub); margin-top: 3px; word-break: break-all; line-height: 1.45; }
.vl-provider-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }

.vl-preset-item {
  display: block; width: 100%; text-align: left; padding: 10px 12px; margin-bottom: 6px;
  border: 1px solid var(--vl-border); border-radius: 12px; background: var(--vl-card); color: var(--vl-text);
  font-family: inherit; cursor: pointer;
}
.vl-preset-item:active { background: var(--vl-bg-soft); }
.vl-preset-name { font-size: 13.5px; font-weight: 600; }
.vl-preset-note { font-size: 11.5px; color: var(--vl-sub); margin-top: 2px; line-height: 1.45; }

.vl-note { font-size: 12px; color: var(--vl-sub); line-height: 1.55; }
.vl-error { font-size: 12.5px; color: var(--vl-danger); line-height: 1.55; white-space: pre-wrap; word-break: break-word; }
.vl-success { font-size: 12.5px; color: var(--vl-ok); line-height: 1.55; white-space: pre-wrap; word-break: break-word; }
.vl-empty { text-align: center; color: var(--vl-sub); font-size: 13px; padding: 22px 10px; line-height: 1.6; }
.vl-divider { height: 1px; background: var(--vl-border); margin: 12px 0; }

/* 划词翻译结果抽屉 */
.vl-sheet {
  position: fixed; left: 50%; bottom: 0; width: 100%; max-width: 560px; max-height: 72vh;
  background: var(--vl-bg); color: var(--vl-text); border-radius: 22px 22px 0 0;
  box-shadow: var(--vl-shadow); z-index: 2147483560; display: flex; flex-direction: column; overflow: hidden;
  transform: translate(-50%, 105%); transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
  padding-bottom: env(safe-area-inset-bottom, 0px); border: 1px solid var(--vl-border); border-bottom: 0;
}
.vl-sheet.vl-open { transform: translate(-50%, 0); }
@media (min-width: 700px) {
  .vl-sheet { bottom: 18px; border-radius: 22px; border-bottom: 1px solid var(--vl-border); }
  .vl-sheet:not(.vl-open) { transform: translate(-50%, 115%); }
}
.vl-sheet-head { display: flex; align-items: center; gap: 8px; padding: 14px 16px 6px; flex-shrink: 0; }
.vl-sheet-title { font-size: 14px; font-weight: 700; flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.vl-sheet-body { padding: 4px 16px 6px; overflow-y: auto; -webkit-overflow-scrolling: touch; flex: 1; }
.vl-source-text {
  font-size: 13px; color: var(--vl-sub); background: var(--vl-bg-soft); border-radius: 12px;
  padding: 10px 12px; margin-bottom: 10px; white-space: pre-wrap; word-break: break-word;
  max-height: 130px; overflow-y: auto; line-height: 1.55;
}
.vl-result-text { font-size: 16px; line-height: 1.68; white-space: pre-wrap; word-break: break-word; min-height: 26px; }
.vl-loading { display: flex; align-items: center; gap: 8px; color: var(--vl-sub); font-size: 13.5px; padding: 8px 0; }
.vl-spinner {
  width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--vl-border);
  border-top-color: var(--vl-accent); animation: vl-spin 0.9s linear infinite; flex-shrink: 0;
}
@keyframes vl-spin { to { transform: rotate(360deg); } }
.vl-sheet-actions { display: flex; gap: 8px; padding: 10px 16px 16px; flex-shrink: 0; }
.vl-sheet-actions .vl-btn { flex: 1; }

/* Toast */
.vl-toast {
  position: fixed; left: 50%; bottom: calc(104px + env(safe-area-inset-bottom, 0px));
  transform: translate(-50%, 16px); max-width: 86vw; padding: 9px 15px; border-radius: 999px;
  background: rgba(17, 24, 39, 0.93); color: #fff; font-size: 13px; line-height: 1.4; text-align: center;
  z-index: 2147483646; opacity: 0; pointer-events: none; transition: opacity 0.2s ease, transform 0.2s ease;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28); word-break: break-word;
}
.vl-toast.vl-show { opacity: 1; transform: translate(-50%, 0); }
`;