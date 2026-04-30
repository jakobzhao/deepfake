export type Lang = "en" | "zh";

const KEY = "deepfake-geo:lang";

export function getLang(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "en" || v === "zh") return v;
  } catch {
    /* ignore */
  }
  return navigator.language?.startsWith("zh") ? "zh" : "en";
}

export function setLang(v: Lang): void {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* ignore */
  }
}

interface Strings_ {
  brand: string;
  sub: string;
  search: string;
  rectangle: string;
  polygon: string;
  selectArea: string;
  reSelect: string;
  dragHint: string;
  clickHint: string;
  finish: string;
  clear: string;
  prompt: string;
  promptPh: string;
  quality: string;
  qualityLow: string;
  qualityMed: string;
  qualityHigh: string;
  generate: string;
  generating: string;
  examples: string;
  saved: string;
  total: string;
  clearAll: string;
  download: string;
  save: string;
  saved_label: string;
  delete: string;
  settings: string;
  cite: string;
  apiKey: string;
  apiKeyHelp: string;
  apiKeyPh: string;
  apiKeyPhSet: string;
  model: string;
  listModels: string;
  listChecking: string;
  saveBtn: string;
  clearBtn: string;
  close: string;
  keySet: string;
  keyMissing: string;
  err_select: string;
  err_prompt: string;
  err_key: string;
  err_small: (n: number) => string;
  rect_label: string;
  poly_label: string;
  copyrightLine: (year: number) => string;
  citeSoftwareLabel: string;
  citePaperLabel: string;
  copy: string;
  exportBundle: string;
  exportBundleHelp: string;
  exportBundleEmpty: string;
  dontShowAgain: string;
}

const STRINGS: Record<Lang, Strings_> = {
  en: {
    brand: "Deepfake Geography",
    sub: "HGIS Lab · research instrument",
    search: "Search a place",
    rectangle: "Rectangle",
    polygon: "Polygon",
    selectArea: "Select area",
    reSelect: "Re-select",
    dragHint: "Drag on map…",
    clickHint: "Click vertices…",
    finish: "Finish",
    clear: "Clear",
    prompt: "Prompt",
    promptPh: "e.g. Remove all the buildings and replace with dense forest. Keep the river.",
    quality: "Quality",
    qualityLow: "low",
    qualityMed: "medium",
    qualityHigh: "high",
    generate: "Generate",
    generating: "Generating…",
    examples: "Examples",
    saved: "saved",
    total: "total",
    clearAll: "Clear all",
    download: "Download",
    save: "Save",
    saved_label: "Saved",
    delete: "Delete",
    settings: "Settings",
    cite: "How to cite",
    apiKey: "OpenAI API key",
    apiKeyHelp:
      "We never save your key on any backend or server. It stays only in your own browser (localStorage) and is sent directly from this page to api.openai.com.",
    apiKeyPh: "sk-…",
    apiKeyPhSet: "•••• key already set — replace to change",
    model: "Model",
    listModels: "List my models",
    listChecking: "checking…",
    saveBtn: "Save",
    clearBtn: "Clear",
    close: "Close",
    keySet: "Key set",
    keyMissing: "Set key",
    err_select: "Select an area on the map first.",
    err_prompt: "Write a prompt — what should change in the selected area?",
    err_key: "OpenAI API key required.",
    err_small: (n: number) =>
      `Heads up — your selection is only ~${n}px in the model image. Zoom in for sharper detail.`,
    rect_label: "Rectangle",
    poly_label: "Polygon",
    copyrightLine: (year: number) =>
      `© ${year} Bo Zhao · Humanistic GIS Lab, University of Washington`,
    citeSoftwareLabel: "Software (APA 7)",
    citePaperLabel: "Original concept paper (APA 7)",
    copy: "Copy",
    exportBundle: "Export as system bundle",
    exportBundleHelp:
      "Downloads a manifest.json with all your saved examples. Drop it into public/examples/ in the repo and redeploy — every visitor will then see them as built-in demos.",
    exportBundleEmpty: "No saved examples yet — Save one first.",
    dontShowAgain: "Don't show this welcome again on future visits",
  },
  zh: {
    brand: "深度伪造地理",
    sub: "人文 GIS 实验室 · 研究工具",
    search: "搜索地点",
    rectangle: "矩形",
    polygon: "多边形",
    selectArea: "选择区域",
    reSelect: "重选",
    dragHint: "在地图上拖拽…",
    clickHint: "依次点击顶点…",
    finish: "完成",
    clear: "清除",
    prompt: "提示词",
    promptPh: "例如：把所有建筑移除，换成密林，保留河道。",
    quality: "质量",
    qualityLow: "低",
    qualityMed: "中",
    qualityHigh: "高",
    generate: "生成",
    generating: "生成中…",
    examples: "样本",
    saved: "已存",
    total: "总计",
    clearAll: "清空",
    download: "下载",
    save: "收藏",
    saved_label: "已存",
    delete: "删除",
    settings: "设置",
    cite: "引用方式",
    apiKey: "OpenAI API Key",
    apiKeyHelp:
      "我们不会在任何后台或服务器上保存你的 key。它只存在于你自己的浏览器（localStorage），并由本页面直接发送到 api.openai.com，不经任何中间服务器。",
    apiKeyPh: "sk-…",
    apiKeyPhSet: "•••• 已设置，输入新值可替换",
    model: "模型",
    listModels: "列出可用模型",
    listChecking: "查询中…",
    saveBtn: "保存",
    clearBtn: "清除",
    close: "关闭",
    keySet: "Key 已设",
    keyMissing: "设置 Key",
    err_select: "请先在地图上选择一个区域。",
    err_prompt: "请写明你希望选区内发生什么变化。",
    err_key: "需要 OpenAI API key。",
    err_small: (n: number) =>
      `选区在送给模型的图中只有约 ${n}px，建议放大或框大一点以保细节。`,
    rect_label: "矩形",
    poly_label: "多边形",
    copyrightLine: (year: number) =>
      `© ${year} 赵博 · 华盛顿大学人文 GIS 实验室`,
    citeSoftwareLabel: "软件（APA 7）",
    citePaperLabel: "原始概念论文（APA 7）",
    copy: "复制",
    exportBundle: "导出为系统预设",
    exportBundleHelp:
      "下载包含所有本地保存样本的 manifest.json。把它放到仓库的 public/examples/ 下重新部署，所有访问者都能看到这些预设样本。",
    exportBundleEmpty: "还没有任何保存的样本——先 Save 一个。",
    dontShowAgain: "下次访问不再显示此欢迎页",
  },
};

export type Strings = Strings_;

export function t(lang: Lang): Strings {
  return STRINGS[lang];
}
