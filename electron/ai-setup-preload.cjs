const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("fortifiedAiSetup", {
  save: (key, autoReview) => ipcRenderer.invoke("fortified-ai-save", key, autoReview === true),
  disable: () => ipcRenderer.invoke("fortified-ai-disable"),
});
