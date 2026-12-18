const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('voiceideaDesktop', {
  platform: process.platform,
  isDesktop: true,
  setRecordingActive: (active) => ipcRenderer.invoke('app:set-recording-active', active),
  feishuFetch: (payload) => ipcRenderer.invoke('feishu:proxy-fetch', payload),
  feishuLarkCliCreate: (payload) => ipcRenderer.invoke('feishu:lark-cli-create', payload),
  feishuLarkCliInspect: (payload) => ipcRenderer.invoke('feishu:lark-cli-inspect', payload),
});
