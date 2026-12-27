import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type NodeT = State["nodes"][number];
type EdgeT = State["edges"][number];
type NodeType = NodeT["type"];
type Panel = "none" | "assets" | "prompts" | "tasks" | "providers" | "help" | "team";

const TYPE_META: Record<NodeType, { label: string; icon: string; color: string; w: number; h: number }> = {
  text: { label: "文本", icon: "文", color: "#38bdf8", w: 300, h: 230 },
  image: { label: "图片", icon: "图", color: "#22d3ee", w: 300, h: 320 },
  video: { label: "视频", icon: "影", color: "#a78bfa", w: 320, h: 320 },
  audio: { label: "音频", icon: "声", color: "#fbbf24", w: 300, h: 180 },
  subject: { label: "主体", icon: "主", color: "#34d399", w: 280, h: 320 },
  character: { label: "角色", icon: "角", color: "#f472b6", w: 280, h: 340 },
  scene: { label: "场景", icon: "景", color: "#4ade80", w: 320, h: 300 },
  tool: { label: "工具", icon: "具", color: "#fb923c", w: 300, h: 220 },
  timeline: { label: "时间线", icon: "轴", color: "#e879f9", w: 340, h: 260 },
};
const TOOLS = [
  { id: "storyboard", name: "分镜脚本生成", desc: "把上游文本/商品信息拆成镜头表：景别、画面、台词、时长。" },
  { id: "character", name: "角色设定生成", desc: "生成角色外貌、服装、性格与一致性描述词。" },
  { id: "scene", name: "场景设定生成", desc: "生成场景空间、光线、道具与氛围描述词。" },
  { id: "hook", name: "带货钩子文案", desc: "生成前3秒钩子+卖点+CTA的口播脚本，不编造功效价格。" },
  { id: "prompt-polish", name: "提示词扩写润色", desc: "把简短想法扩写成可直接生图/生视频的详细提示词。" },
];
const FEATURES: { name: string; status: "done" | "partial" | "todo"; note: string }[] = [
  { name: "无限画布平移/缩放/小地图/网格吸附/框选/编组/自动布局/搜索定位", status: "done", note: "本版已可用" },
  { name: "文本/图片/视频/音频/主体/角色/场景/工具/时间线节点", status: "done", note: "双击空白或左侧工具栏新建" },
  { name: "引用连线（多对一/一对多、@引用、删线、隐藏线）", status: "done", note: "从节点右侧圆点拖到目标节点" },
  { name: "文生图（Muse 模型）", status: "done", note: "结果落新节点并入资产库" },
  { name: "文本生成/扩写/分镜/钩子脚本（Muse 模型）", status: "done", note: "工具节点与文本节点生成器" },
  { name: "图生图（参考图一致性）", status: "partial", note: "当前以文字引用上游描述生成变体；真参考图待第三方模型接入" },
  { name: "文生视频/图生视频/首尾帧", status: "partial", note: "可建任务、填首尾帧参考、导入成片回填；Muse 无视频生成接口，待 Seedance 等第三方接入" },
  { name: "资产库（跨项目）+生成历史回溯", status: "done", note: "上传/生成自动入库" },
  { name: "节点/批量下载、项目导出、时间线清单导出", status: "done", note: "顶部导出菜单" },
  { name: "多画布（多项目）", status: "done", note: "顶部切换/新建" },
  { name: "提示词库（内置带货模板+自建模板）", status: "done", note: "左侧「词库」一键填入选中节点，自建模板跨项目保存" },
  { name: "撤销/重做、快捷键、新手引导、示例工作流", status: "done", note: "带货视频链/产品图链/漫剧分镜链一键复制为新项目" },
  { name: "任务队列、失败重试、成本台账导出", status: "done", note: "左侧「任务」查看状态、重试、导出CSV台账" },
  { name: "工具箱模板（节点组存为模板）", status: "partial", note: "工具节点预制5种+示例工作流；自定义节点组模板下一期" },
  { name: "图片精修（扩图/抠图/超分/局部重绘/宫格）", status: "todo", note: "下一期，需图像编辑模型" },
  { name: "视频精修（抽帧/截取/重拍/延长）", status: "todo", note: "下一期" },
  { name: "TTS配音/配乐生成", status: "todo", note: "音频节点可上传导入；生成下一期" },
  { name: "多轨编辑器导出MP4/XML", status: "todo", note: "时间线先导出清单；合成下一期" },
  { name: "3D导演台/同步块/Agent对话建节点", status: "todo", note: "远期" },
  { name: "第三方API（Seedance 2.0等）", status: "partial", note: "配置结构已预留（服务商/模型/地址/能力/成本上限）；密钥走安全入口，接入后启用" },
];

// 内置提示词模板：小慕按带货场景自制（结构借鉴开源提示词库写法，文字原创）
const BUILTIN_TEMPLATES: { name: string; category: string; target: NodeType; body: string }[] = [
  { name: "产品图 · 锁包装", category: "产品图", target: "image", body: "{产品名}真实包装主体，形状颜色标签与参考图完全一致，不变形、不新增文字、手不遮挡标签；{场景：东方茶室/浴室梳妆台/茶园青石}，{光影：清晨柔光/电影感侧光}，水珠与{茶芽/泡沫/蒸汽}氛围，竖版9:16，高清细节，标签朝镜头清晰可读" },
  { name: "带货钩子首帧", category: "带货钩子", target: "image", body: "竖版9:16高清首帧，{人物：俊美外星人茶师/年轻女生}在{场景}，{动作：斟茶对坐/手持产品看镜头/湿发抱怨}，表情自然有故事感，{产品名}在画面{左下/右下/桌边}标签清晰，电影感光影，细节锐利，留出顶部花字空间" },
  { name: "图生视频 · 3-5秒钩子", category: "图生视频", target: "video", body: "镜头{缓推/横移/定格后轻推}，{主体动作}，{氛围动态：薄雾流动/水珠滑落/泡沫升起/发丝轻摆}，人物与产品保持一致不变形，标签全程清晰，2-5秒，竖版9:16，高清" },
  { name: "人物一致性", category: "人物一致性", target: "character", body: "同一{角色名}，面部、发型、服装与参考图一致，不同镜头不换脸；{景别：近景/中景/特写}，{表情}，{场景}，电影感光影，高清皮肤与发丝细节" },
  { name: "科普卡片", category: "科普卡片", target: "image", body: "竖版信息卡片，标题「{标题}」，三条要点：{要点一}、{要点二}、{要点三}；东方茶色配色，排版干净，中文准确无错字，留白充足，适合手机观看" },
  { name: "避坑对比（合规版）", category: "合规对比", target: "image", body: "{误区画面}与{正确做法画面}左右分屏，中间竖线分隔；只演示选购方法，不伪造使用前后效果，不出现功效承诺文字，AI生成标识可见" },
  { name: "运镜词库", category: "运镜", target: "video", body: "运镜从中选一：缓推、横移跟随、俯拍转平视、特写拉全景、定格后轻推、手持微晃（真实感）、环绕半圈（产品展示）。接在视频提示词开头说明镜头运动。" },
  { name: "约束词库（每条生成默认带）", category: "约束词", target: "text", body: "包装不变形、标签无错字、手指正常、人物不换脸、中文准确、AI生成角标、不宣称未备案功效、不出现虚假价格与销量" },
];
const SHORTCUTS: [string, string][] = [
  ["拖空白 / 双指", "平移画布"], ["滚轮 / 双指捏合", "缩放"], ["双击空白", "在此新建节点"],
  ["拖节点标题栏", "移动节点（多选一起动）"], ["从节点右侧圆点拖线", "建立引用连线"],
  ["Shift + 拖拽空白", "框选多个节点"], ["Shift + 点击", "加选 / 减选"],
  ["Ctrl/⌘ + Z", "撤销"], ["Ctrl/⌘ + Shift + Z", "重做"], ["Ctrl/⌘ + D", "复制所选节点"],
  ["Ctrl/⌘ + A", "全选节点"], ["Delete", "删除所选节点 / 连线"],
  ["0", "适合屏幕"], ["+ / −", "放大 / 缩小"], ["Esc", "关闭面板 / 取消选择"],
];
type WorkflowDef = { name: string; desc: string; nodes: { type: NodeType; title: string; x: number; y: number; content?: string; prompt?: string; params?: string }[]; edges: [number, number][] };
const WORKFLOWS: WorkflowDef[] = [
  {
    name: "带货视频链", desc: "脚本→钩子→首帧图→视频→旁白→时间线，一条龙出带货片",
    nodes: [
      { type: "text", title: "商品与卖点", x: 0, y: 80, content: "产品：{产品名}\n人群：{目标人群}\n卖点：{只写可证实的卖点，不编功效价格}" },
      { type: "tool", title: "钩子脚本", x: 420, y: 80, params: JSON.stringify({ tool: "hook" }), prompt: "前3秒钩子+卖点+下单引导，口播30秒" },
      { type: "image", title: "钩子首帧图", x: 840, y: 60, prompt: BUILTIN_TEMPLATES[1]!.body },
      { type: "video", title: "钩子视频", x: 1260, y: 60, prompt: BUILTIN_TEMPLATES[2]!.body, params: JSON.stringify({ ratio: "9:16", duration: "5", camera: "缓推" }) },
      { type: "audio", title: "旁白配音", x: 1260, y: 460, content: "把钩子脚本的台词粘到这里，上传配音文件" },
      { type: "timeline", title: "成片时间线", x: 1680, y: 220 },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 5], [4, 5]],
  },
  {
    name: "产品图链", desc: "主体锁包装→主图/场景图/科普卡，成系列打商品卡",
    nodes: [
      { type: "subject", title: "商品主体（锁包装）", x: 0, y: 220, content: "上传产品实拍图作主体参考；造型要点：{瓶型/颜色/标签文字}" },
      { type: "text", title: "卖点文案", x: 0, y: 620, content: "主图系列卖点：{卖点一}\n{卖点二}\n{卖点三}" },
      { type: "image", title: "主图 · 锁包装", x: 440, y: 40, prompt: BUILTIN_TEMPLATES[0]!.body },
      { type: "image", title: "场景图", x: 440, y: 440, prompt: "{产品名}在使用场景中，{浴室梳妆台/茶室桌面}，自然光，氛围感，标签清晰，竖版" },
      { type: "image", title: "科普卡片", x: 880, y: 240, prompt: BUILTIN_TEMPLATES[4]!.body },
    ],
    edges: [[0, 2], [0, 3], [1, 2], [1, 4]],
  },
  {
    name: "漫剧分镜链", desc: "剧本→分镜表→角色/场景设定→分镜图→视频",
    nodes: [
      { type: "text", title: "剧本", x: 0, y: 120, content: "故事梗概：{一句话梗概}\n主角：{角色名与性格}\n冲突：{核心冲突}" },
      { type: "tool", title: "分镜脚本", x: 420, y: 120, params: JSON.stringify({ tool: "storyboard" }), prompt: "拆成6个镜头：景别、画面、台词、时长" },
      { type: "character", title: "角色设定", x: 840, y: 0, content: "外貌/发型/服装/性格：{填写后锁一致性}", prompt: BUILTIN_TEMPLATES[3]!.body },
      { type: "scene", title: "场景设定", x: 840, y: 420, content: "地点/视角/光线/道具：{填写}" },
      { type: "image", title: "分镜图", x: 1260, y: 120, prompt: "按分镜表第一个镜头出图，角色与场景与上游设定一致，电影感" },
      { type: "video", title: "分镜视频", x: 1680, y: 120, prompt: BUILTIN_TEMPLATES[2]!.body, params: JSON.stringify({ ratio: "9:16", duration: "5", camera: "缓推" }) },
    ],
    edges: [[0, 1], [1, 4], [2, 4], [3, 4], [4, 5]],
  },
];

let uidCounter = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${(uidCounter++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function parseParams(s: string): Record<string, string> {
  try { const o = JSON.parse(s) as Record<string, unknown>; return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])); } catch { return {}; }
}

export function App() {
  const queryClient = useQueryClient();
  const [projectId, setProjectId] = useState<number | undefined>(undefined);
  const state = useQuery({ queryKey: ["state", projectId ?? 0], queryFn: () => api.getState(projectId ? { projectId } : {}) });
  const data = state.data;

  const [nodes, setNodes] = useState<NodeT[]>([]);
  const [edges, setEdges] = useState<EdgeT[]>([]);
  const [viewport, setViewport] = useState({ x: 40, y: 30, zoom: 0.9 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("none");
  const [hideEdges, setHideEdges] = useState(false);
  const [snap, setSnap] = useState(true);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [addMenu, setAddMenu] = useState<{ sx: number; sy: number; wx: number; wy: number } | null>(null);
  const [linkDrag, setLinkDrag] = useState<{ fromId: string; x: number; y: number } | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved");
  const [modelSource, setModelSource] = useState<string>("muse");
  const [renameText, setRenameText] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [undoTick, setUndoTick] = useState(0);
  const undoStack = useRef<string[]>([]);
  const redoStack = useRef<string[]>([]);
  const lastSnap = useRef<string>("");
  const applyingSnap = useRef(false);

  const canvasRef = useRef<HTMLDivElement>(null);
  const loadedFor = useRef<number>(0);
  const lastSaved = useRef<string>("");
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<string | null>(null);
  const dragRef = useRef<null | {
    kind: "pan" | "node" | "resize" | "marquee" | "link";
    startX: number; startY: number;
    origViewport?: { x: number; y: number; zoom: number };
    origNodes?: Map<string, { x: number; y: number; w: number; h: number }>;
    nodeId?: string;
  }>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; zoom: number; cx: number; cy: number; vx: number; vy: number } | null>(null);

  // Load canvas when project changes
  useEffect(() => {
    if (!data) return;
    if (loadedFor.current === data.project.id) return;
    loadedFor.current = data.project.id;
    setProjectId(data.project.id);
    setNodes(data.nodes);
    setEdges(data.edges);
    let vp = { x: 40, y: 30, zoom: 0.9 };
    try { vp = JSON.parse(data.project.viewport) as { x: number; y: number; zoom: number }; } catch { /* keep */ }
    setViewport(vp);
    setSelected(new Set());
    lastSaved.current = JSON.stringify({ n: data.nodes, e: data.edges, v: JSON.stringify(vp) });
    setSaveState("saved");
    undoStack.current = []; redoStack.current = [];
    lastSnap.current = JSON.stringify({ n: data.nodes, e: data.edges });
    setUndoTick((t) => t + 1);
    try { if (!localStorage.getItem("canvas-onboarded-v2")) setShowOnboarding(true); } catch { /* 忽略 */ }
  }, [data]);

  // 撤销/重做：节点与连线快照（输入与拖拽自动合并）
  useEffect(() => {
    if (!data || loadedFor.current !== data.project.id || applyingSnap.current) return;
    const snap = JSON.stringify({ n: nodes, e: edges });
    if (snap === lastSnap.current) return;
    const t = setTimeout(() => {
      if (snap === lastSnap.current) return;
      undoStack.current.push(lastSnap.current);
      if (undoStack.current.length > 60) undoStack.current.shift();
      redoStack.current = [];
      lastSnap.current = snap;
      setUndoTick((v) => v + 1);
    }, 650);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges, data?.project.id]);

  const applySnap = useCallback((snap: string) => {
    try {
      const parsed = JSON.parse(snap) as { n: NodeT[]; e: EdgeT[] };
      applyingSnap.current = true;
      setNodes(parsed.n); setEdges(parsed.e); setSelected(new Set()); setSelectedEdge(null);
      lastSnap.current = snap;
      setTimeout(() => { applyingSnap.current = false; }, 50);
    } catch { /* 快照损坏则忽略 */ }
  }, []);
  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(lastSnap.current);
    applySnap(prev); setUndoTick((v) => v + 1);
  }, [applySnap]);
  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(lastSnap.current);
    applySnap(next); setUndoTick((v) => v + 1);
  }, [applySnap]);

  const saveMut = useMutation({
    mutationFn: (payload: { projectId: number; viewport: string; nodes: NodeT[]; edges: EdgeT[] }) =>
      api.saveCanvas({
        projectId: payload.projectId, viewport: payload.viewport,
        nodes: payload.nodes.map(({ url: _url, ...n }) => n),
        edges: payload.edges,
      }),
    onSuccess: () => setSaveState("saved"),
    onError: () => { setSaveState("dirty"); setNotice("保存失败，改动还在画布上，请检查网络后继续操作会自动重试"); },
  });

  // Debounced autosave
  useEffect(() => {
    if (!data || loadedFor.current !== data.project.id) return;
    const snapshot = JSON.stringify({ n: nodes, e: edges, v: JSON.stringify(viewport) });
    if (snapshot === lastSaved.current) { setSaveState((s) => (s === "saving" ? s : "saved")); return; }
    setSaveState("dirty");
    const t = setTimeout(() => {
      lastSaved.current = snapshot;
      setSaveState("saving");
      saveMut.mutate({ projectId: data.project.id, viewport: JSON.stringify(viewport), nodes, edges });
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges, viewport, data?.project.id]);

  const invalidate = useCallback(() => queryClient.invalidateQueries({ queryKey: ["state"] }), [queryClient]);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const sx = clientX - (rect?.left ?? 0);
    const sy = clientY - (rect?.top ?? 0);
    return { x: (sx - viewport.x) / viewport.zoom, y: (sy - viewport.y) / viewport.zoom, sx, sy };
  }, [viewport]);

  const centerWorld = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return { x: ((rect?.width ?? 800) / 2 - viewport.x) / viewport.zoom, y: ((rect?.height ?? 600) / 2 - viewport.y) / viewport.zoom };
  }, [viewport]);

  const addNode = useCallback((type: NodeType, at?: { x: number; y: number }, extra?: Partial<NodeT>) => {
    const c = at ?? centerWorld();
    const meta = TYPE_META[type];
    const node: NodeT = {
      id: uid("n"), type, title: `${meta.label}节点`,
      x: c.x - meta.w / 2 + (Math.random() * 40 - 20), y: c.y - meta.h / 2 + (Math.random() * 40 - 20),
      w: meta.w, h: meta.h, content: "", blobKey: null, mime: null, prompt: "",
      params: type === "tool" ? JSON.stringify({ tool: "storyboard" }) : "{}",
      status: "idle", groupId: null, color: null,
      z: Math.max(0, ...nodes.map((n) => n.z)) + 1, url: null, ...extra,
    };
    setNodes((prev) => [...prev, node]);
    setSelected(new Set([node.id]));
    return node;
  }, [centerWorld, nodes]);

  const updateNode = useCallback((id: string, patch: Partial<NodeT>) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  }, []);

  const deleteSelected = useCallback(() => {
    if (selectedEdge) { setEdges((prev) => prev.filter((e) => e.id !== selectedEdge)); setSelectedEdge(null); return; }
    if (!selected.size) return;
    setNodes((prev) => prev.filter((n) => !selected.has(n.id)));
    setEdges((prev) => prev.filter((e) => !selected.has(e.sourceId) && !selected.has(e.targetId)));
    setSelected(new Set());
  }, [selected, selectedEdge]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSelected(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && e.shiftKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y")) { e.preventDefault(); redo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") { e.preventDefault(); setSelected(new Set(nodes.map((n) => n.id))); }
      if (e.key === "Escape") { setPanel("none"); setSelected(new Set()); setSelectedEdge(null); setAddMenu(null); }
      if (e.key === "+" || e.key === "=") setViewport((v) => ({ ...v, zoom: clamp(v.zoom * 1.15, 0.1, 3) }));
      if (e.key === "-") setViewport((v) => ({ ...v, zoom: clamp(v.zoom * 0.87, 0.1, 3) }));
      if (e.key === "0") {
        const rect = canvasRef.current?.getBoundingClientRect();
        if (rect && nodes.length) {
          const minX = Math.min(...nodes.map((n) => n.x)), minY = Math.min(...nodes.map((n) => n.y));
          const maxX = Math.max(...nodes.map((n) => n.x + n.w)), maxY = Math.max(...nodes.map((n) => n.y + n.h));
          const zoom = clamp(Math.min(rect.width / (maxX - minX + 120), rect.height / (maxY - minY + 120)), 0.1, 1.5);
          setViewport({ zoom, x: rect.width / 2 - ((minX + maxX) / 2) * zoom, y: rect.height / 2 - ((minY + maxY) / 2) * zoom });
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        const copies = nodes.filter((n) => selected.has(n.id)).map((n) => ({ ...n, id: uid("n"), x: n.x + 36, y: n.y + 36, title: `${n.title} 副本`, z: n.z + 100 }));
        if (copies.length) { setNodes((prev) => [...prev, ...copies]); setSelected(new Set(copies.map((c) => c.id))); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deleteSelected, nodes, selected, undo, redo]);

  const upstream = useCallback((id: string) => edges.filter((e) => e.targetId === id).map((e) => nodes.find((n) => n.id === e.sourceId)).filter((n): n is NodeT => !!n), [edges, nodes]);
  const selectedNode = selected.size === 1 ? nodes.find((n) => selected.has(n.id)) : undefined;

  // ---- generation ----
  const genMut = useMutation({
    mutationFn: async (node: NodeT) => {
      if (!data) throw new Error("项目未加载");
      const refs = upstream(node.id).map((u) => `@${u.title}（${TYPE_META[u.type].label}）：${u.content || u.prompt || (u.blobKey ? "媒体素材" : "")}`.slice(0, 1500));
      const params = parseParams(node.params);
      if (node.type === "image" || node.type === "subject" || node.type === "character" || node.type === "scene") {
        const orientation = (params.orientation as "square" | "landscape" | "portrait") || "portrait";
        const r = await api.generateImage({ projectId: data.project.id, prompt: node.prompt.trim(), orientation, refs });
        return { kind: "image" as const, node, blobKey: r.blobKey, url: r.url, mime: r.contentType };
      }
      if (node.type === "text" || node.type === "tool") {
        const tool = TOOLS.find((t) => t.id === params.tool);
        const prompt = node.type === "tool" && tool ? `${tool.name}：${tool.desc}\n具体要求：${node.prompt.trim() || "按上游素材直接产出"}` : node.prompt.trim();
        const r = await api.generateText({ projectId: data.project.id, prompt, refs: upstream(node.id).map((u) => u.content || u.prompt).filter(Boolean) });
        return { kind: "text" as const, node, text: r.text };
      }
      if (node.type === "video") {
        const r = await api.createVideoTask({ projectId: data.project.id, prompt: node.prompt.trim(), params: node.params, refs });
        return { kind: "video" as const, node, detail: r.detail };
      }
      throw new Error("该节点类型暂不支持生成");
    },
    onSuccess: (r) => {
      if (r.kind === "image") {
        const created = addNode("image", { x: r.node.x + r.node.w + 220, y: r.node.y + r.node.h / 2 }, {
          title: `${r.node.title} · 生成结果`, blobKey: r.blobKey, url: r.url, mime: r.mime, prompt: r.node.prompt, status: "done",
        });
        setEdges((prev) => [...prev, { id: uid("e"), sourceId: r.node.id, targetId: created.id }]);
        setNotice("图片已生成，落在新节点并存入资产库");
      } else if (r.kind === "text") {
        const created = addNode("text", { x: r.node.x + r.node.w + 220, y: r.node.y + r.node.h / 2 }, {
          title: `${r.node.title} · 生成结果`, content: r.text, prompt: r.node.prompt, status: "done", h: 320,
        });
        setEdges((prev) => [...prev, { id: uid("e"), sourceId: r.node.id, targetId: created.id }]);
        setNotice("文本已生成，落在新节点");
      } else {
        updateNode(r.node.id, { status: "queued" });
        setNotice(`视频任务已登记：${r.detail}`);
      }
      invalidate();
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "生成失败，请重试"),
  });

  // ---- upload ----
  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    for (const file of Array.from(files)) {
      const type = file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "audio" : null;
      if (!type) { setNotice(`不支持的文件类型：${file.name}`); continue; }
      if (file.size > 28 * 1024 * 1024) { setNotice(`${file.name} 超过 28MB，先压缩再上传`); continue; }
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      try {
        const r = await api.uploadAsset({ name: file.name, type, mime: file.type, dataBase64, tags: "上传" });
        if (uploadTarget.current) {
          updateNode(uploadTarget.current, { blobKey: r.blobKey, url: r.url, mime: r.mime, status: "done" });
          setNotice(`已导入到节点：${file.name}`);
        } else {
          addNode(type, undefined, { title: file.name.replace(/\.[^.]+$/, ""), blobKey: r.blobKey, url: r.url, mime: r.mime, status: "done" });
          setNotice(`已上传并建节点：${file.name}`);
        }
      } catch (e) { setNotice(e instanceof Error ? e.message : "上传失败"); }
    }
    uploadTarget.current = null;
    invalidate();
  };

  // ---- export ----
  const downloadNode = async (node: NodeT) => {
    if (node.url) {
      const res = await fetch(node.url);
      const blob = await res.blob();
      const ext = (node.mime?.split("/")[1] ?? "bin").replace(/[^a-z0-9]/gi, "");
      triggerDownload(URL.createObjectURL(blob), `${node.title || node.id}.${ext}`);
    } else {
      const text = node.type === "timeline"
        ? upstream(node.id).map((u, i) => `${i + 1}. [${TYPE_META[u.type].label}] ${u.title}${u.blobKey ? ` (${u.blobKey})` : ""}`).join("\n")
        : node.content || node.prompt;
      triggerDownload(URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" })), `${node.title || node.id}.txt`);
    }
  };
  const triggerDownload = (href: string, name: string) => {
    const a = document.createElement("a"); a.href = href; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(href), 4000);
  };
  const exportProject = () => {
    triggerDownload(URL.createObjectURL(new Blob([JSON.stringify({ project: data?.project.name, nodes, edges }, null, 2)], { type: "application/json" })), `${data?.project.name ?? "canvas"}.json`);
  };

  // ---- layout helpers ----
  const fitView = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !nodes.length) { setViewport({ x: 40, y: 30, zoom: 0.9 }); return; }
    const minX = Math.min(...nodes.map((n) => n.x)), minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + n.w)), maxY = Math.max(...nodes.map((n) => n.y + n.h));
    const zoom = clamp(Math.min(rect.width / (maxX - minX + 120), rect.height / (maxY - minY + 120)), 0.1, 1.5);
    setViewport({ zoom, x: rect.width / 2 - ((minX + maxX) / 2) * zoom, y: rect.height / 2 - ((minY + maxY) / 2) * zoom });
  }, [nodes]);

  const autoLayout = () => {
    const depth = new Map<string, number>();
    const calc = (id: string, seen: Set<string>): number => {
      if (depth.has(id)) return depth.get(id) ?? 0;
      if (seen.has(id)) return 0;
      seen.add(id);
      const ups = edges.filter((e) => e.targetId === id);
      const d = ups.length ? Math.max(...ups.map((e) => calc(e.sourceId, seen))) + 1 : 0;
      depth.set(id, d); return d;
    };
    nodes.forEach((n) => calc(n.id, new Set()));
    const colY = new Map<number, number>();
    setNodes((prev) => prev.map((n) => {
      const col = depth.get(n.id) ?? 0;
      const y = colY.get(col) ?? 0;
      colY.set(col, y + n.h + 60);
      return { ...n, x: col * 440, y };
    }));
    setNotice("已按引用关系自动布局");
    setTimeout(fitView, 50);
  };

  const locate = (node: NodeT) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const zoom = Math.max(viewport.zoom, 0.8);
    setViewport({ zoom, x: rect.width / 2 - (node.x + node.w / 2) * zoom, y: rect.height / 2 - (node.y + node.h / 2) * zoom });
    setSelected(new Set([node.id]));
    setSearch("");
  };

  // ---- 示例工作流：一键复制为新项目 ----
  const instantiateWorkflow = async (wf: WorkflowDef) => {
    try {
      const r = await api.createProject({ name: wf.name });
      const wfNodes: NodeT[] = wf.nodes.map((n, i) => ({
        id: uid("n"), type: n.type, title: n.title, x: n.x, y: n.y,
        w: TYPE_META[n.type].w, h: TYPE_META[n.type].h,
        content: n.content ?? "", blobKey: null, mime: null, prompt: n.prompt ?? "",
        params: n.params ?? "{}", status: "idle", groupId: null, color: null, z: i + 1, url: null,
      }));
      const wfEdges: EdgeT[] = wf.edges.map(([a, b]) => ({ id: uid("e"), sourceId: wfNodes[a]!.id, targetId: wfNodes[b]!.id }));
      await api.saveCanvas({
        projectId: r.id, viewport: JSON.stringify({ x: 90, y: 90, zoom: 0.62 }),
        nodes: wfNodes.map(({ url: _url, ...n }) => n), edges: wfEdges,
      });
      loadedFor.current = 0; setProjectId(r.id); setPanel("none"); setShowOnboarding(false);
      try { localStorage.setItem("canvas-onboarded-v2", "1"); } catch { /* 忽略 */ }
      invalidate();
      setNotice(`已复制「${wf.name}」为新项目，改占位文字后逐个节点生成即可`);
    } catch (e) { setNotice(e instanceof Error ? e.message : "复制工作流失败"); }
  };

  // ---- 提示词模板填入 ----
  const fillTemplate = (body: string, target: NodeType, name: string) => {
    if (selectedNode) {
      updateNode(selectedNode.id, { prompt: body });
      setNotice(`模板「${name}」已填入「${selectedNode.title}」，把 {占位} 改成你的内容再生成`);
    } else {
      const created = addNode(target, undefined, { title: name, prompt: body });
      setSelected(new Set([created.id]));
      setNotice(`已新建${TYPE_META[target].label}节点并填入模板「${name}」，改 {占位} 后生成`);
    }
    setPanel("none");
  };

  // ---- 任务重试：按历史记录重建节点并真实重新生成 ----
  const retryTask = (h: State["history"][number]) => {
    const type: NodeType = h.kind === "图片生成" ? "image" : h.kind === "视频任务" ? "video" : "text";
    const created = addNode(type, undefined, { title: `${h.kind} · 重试`, prompt: h.prompt });
    setPanel("none");
    setNotice("已按原提示词建好重试节点，正在重新生成…");
    setTimeout(() => genMut.mutate(created), 60);
  };

  // ---- pointer interactions ----
  const onCanvasPointerDown = (e: RPE<HTMLDivElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const pts = Array.from(pointers.current.values());
      const p0 = pts[0]!, p1 = pts[1]!;
      pinchRef.current = { dist: Math.hypot(p1.x - p0.x, p1.y - p0.y), zoom: viewport.zoom, cx: (p0.x + p1.x) / 2, cy: (p0.y + p1.y) / 2, vx: viewport.x, vy: viewport.y };
      dragRef.current = null;
      return;
    }
    if ((e.target as HTMLElement).closest("[data-node]") || (e.target as HTMLElement).closest("[data-ui]")) return;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    setAddMenu(null);
    if (e.shiftKey) {
      const w = screenToWorld(e.clientX, e.clientY);
      dragRef.current = { kind: "marquee", startX: w.x, startY: w.y };
      setMarquee({ x1: w.x, y1: w.y, x2: w.x, y2: w.y });
    } else {
      dragRef.current = { kind: "pan", startX: e.clientX, startY: e.clientY, origViewport: viewport };
      setSelected(new Set()); setSelectedEdge(null);
    }
  };

  const onCanvasPointerMove = (e: RPE<HTMLDivElement>) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinchRef.current && pointers.current.size === 2) {
      const pts = Array.from(pointers.current.values());
      const p0 = pts[0]!, p1 = pts[1]!;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const rect = canvasRef.current?.getBoundingClientRect();
      const cx = pinchRef.current.cx - (rect?.left ?? 0), cy = pinchRef.current.cy - (rect?.top ?? 0);
      const zoom = clamp(pinchRef.current.zoom * (dist / Math.max(1, pinchRef.current.dist)), 0.1, 3);
      const wx = (cx - pinchRef.current.vx) / pinchRef.current.zoom;
      const wy = (cy - pinchRef.current.vy) / pinchRef.current.zoom;
      setViewport({ zoom, x: cx - wx * zoom, y: cy - wy * zoom });
      return;
    }
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === "pan" && drag.origViewport) {
      setViewport({ ...drag.origViewport, x: drag.origViewport.x + (e.clientX - drag.startX), y: drag.origViewport.y + (e.clientY - drag.startY) });
    } else if (drag.kind === "node" && drag.origNodes) {
      let dx = (e.clientX - drag.startX) / viewport.zoom;
      let dy = (e.clientY - drag.startY) / viewport.zoom;
      if (snap) { dx = Math.round(dx / 20) * 20; dy = Math.round(dy / 20) * 20; }
      setNodes((prev) => prev.map((n) => {
        const o = drag.origNodes?.get(n.id);
        return o ? { ...n, x: o.x + dx, y: o.y + dy } : n;
      }));
    } else if (drag.kind === "resize" && drag.nodeId && drag.origNodes) {
      const o = drag.origNodes.get(drag.nodeId);
      if (o) updateNode(drag.nodeId, { w: clamp(o.w + (e.clientX - drag.startX) / viewport.zoom, 160, 1400), h: clamp(o.h + (e.clientY - drag.startY) / viewport.zoom, 110, 1400) });
    } else if (drag.kind === "marquee") {
      const w = screenToWorld(e.clientX, e.clientY);
      setMarquee({ x1: drag.startX, y1: drag.startY, x2: w.x, y2: w.y });
    } else if (drag.kind === "link" && drag.nodeId) {
      const w = screenToWorld(e.clientX, e.clientY);
      setLinkDrag({ fromId: drag.nodeId, x: w.x, y: w.y });
    }
  };

  const onCanvasPointerUp = (e: RPE<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (drag.kind === "marquee" && marquee) {
      const [x1, x2] = [Math.min(marquee.x1, marquee.x2), Math.max(marquee.x1, marquee.x2)];
      const [y1, y2] = [Math.min(marquee.y1, marquee.y2), Math.max(marquee.y1, marquee.y2)];
      setSelected(new Set(nodes.filter((n) => n.x + n.w > x1 && n.x < x2 && n.y + n.h > y1 && n.y < y2).map((n) => n.id)));
      setMarquee(null);
    }
    if (drag.kind === "link" && drag.nodeId) {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-node]") as HTMLElement | null;
      const targetId = el?.dataset.node;
      if (targetId && targetId !== drag.nodeId && !edges.some((ed) => ed.sourceId === drag.nodeId && ed.targetId === targetId)) {
        setEdges((prev) => [...prev, { id: uid("e"), sourceId: drag.nodeId!, targetId }]);
        setNotice("已建立引用连线：下游生成时会带上上游素材");
      }
      setLinkDrag(null);
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const sx = e.clientX - (rect?.left ?? 0), sy = e.clientY - (rect?.top ?? 0);
    const zoom = clamp(viewport.zoom * (e.deltaY < 0 ? 1.1 : 0.9), 0.1, 3);
    const wx = (sx - viewport.x) / viewport.zoom, wy = (sy - viewport.y) / viewport.zoom;
    setViewport({ zoom, x: sx - wx * zoom, y: sy - wy * zoom });
  };

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const groups = useMemo(() => {
    const map = new Map<string, NodeT[]>();
    nodes.forEach((n) => { if (n.groupId) map.set(n.groupId, [...(map.get(n.groupId) ?? []), n]); });
    return Array.from(map.entries()).filter(([, ns]) => ns.length > 1);
  }, [nodes]);
  const searchResults = search.trim() ? nodes.filter((n) => (n.title + n.content + n.prompt).toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8) : [];

  if (state.isPending) return <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--dim)]">正在打开画布…</div>;
  if (state.error || !data) return <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-6 text-center text-[var(--text)]">画布加载失败，请下拉重试。</div>;

  // 大画布性能：只渲染视口附近的节点（选中节点始终渲染）
  const viewRect = canvasRef.current?.getBoundingClientRect();
  const visX1 = -viewport.x / viewport.zoom - 700, visY1 = -viewport.y / viewport.zoom - 700;
  const visX2 = visX1 + (viewRect?.width ?? 1200) / viewport.zoom + 1400;
  const visY2 = visY1 + (viewRect?.height ?? 800) / viewport.zoom + 1400;
  const visibleNodes = nodes.length > 60
    ? nodes.filter((n) => selected.has(n.id) || (n.x + n.w > visX1 && n.x < visX2 && n.y + n.h > visY1 && n.y < visY2))
    : nodes;

  const edgePath = (s: NodeT, t: NodeT) => {
    const x1 = s.x + s.w, y1 = s.y + s.h / 2, x2 = t.x, y2 = t.y + t.h / 2;
    const dx = Math.max(60, Math.abs(x2 - x1) / 2);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <input ref={fileRef} type="file" accept="image/*,video/*,audio/*" multiple className="hidden" aria-label="上传素材文件"
        onChange={(e) => { void handleFiles(e.target.files); e.target.value = ""; }} />

      {/* 顶部栏 */}
      <header data-ui className="absolute inset-x-0 top-0 z-40 flex flex-wrap items-center gap-2 bg-[#0b0e14]/90 px-3 pb-2 pt-safe backdrop-blur md:flex-nowrap">
        <select aria-label="切换项目" value={data.project.id} className="max-w-[150px] shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
          onChange={(e) => { loadedFor.current = 0; setProjectId(Number(e.target.value)); }}>
          {data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button type="button" className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm" aria-label="新建项目"
          onClick={async () => { const r = await api.createProject({ name: `画布 ${data.projects.length + 1}` }); loadedFor.current = 0; setProjectId(r.id); invalidate(); }}>＋项目</button>
        <button type="button" className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm" aria-label="重命名项目"
          onClick={() => setRenameText(data.project.name)}>重命名</button>
        {renameText !== null && (
          <form className="flex shrink-0 items-center gap-1" onSubmit={async (e) => { e.preventDefault(); if (!renameText.trim()) { setNotice("项目名称不能为空"); return; } await api.renameProject({ id: data.project.id, name: renameText.trim() }); invalidate(); setRenameText(null); }}>
            <input {...FIELDS.renameProject.name} aria-label="项目新名称" autoFocus value={renameText} onChange={(e) => setRenameText(e.target.value)} className="w-32 rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-2 text-sm outline-none" />
            <button type="submit" aria-label="确认重命名" className="rounded-lg bg-[var(--accent)] px-2.5 text-sm font-medium text-[var(--on-accent)]">保存</button>
          </form>
        )}
        <input aria-label="搜索节点" placeholder="搜索节点…" value={search} onChange={(e) => setSearch(e.target.value)}
          className="w-32 shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm outline-none focus:border-[var(--accent)]" />
        <button type="button" aria-label="撤销" title="撤销 Ctrl+Z" disabled={undoStack.current.length === 0}
          className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm disabled:opacity-35" onClick={undo}>↩</button>
        <button type="button" aria-label="重做" title="重做 Ctrl+Shift+Z" disabled={redoStack.current.length === 0}
          className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm disabled:opacity-35" onClick={redo}>↪</button>
        <span className="hidden" aria-hidden>{undoTick}</span>
        <span className="shrink-0 font-mono text-xs text-[var(--dim)]">{Math.round(viewport.zoom * 100)}% · {nodes.length}节点 · {saveState === "saved" ? "已保存" : saveState === "saving" ? "保存中…" : "待保存"}</span>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button type="button" aria-label="自动布局" className="hidden rounded-lg md:block border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm" onClick={autoLayout}>布局</button>
          <button type="button" aria-label="适合屏幕" className="hidden rounded-lg md:block border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm" onClick={fitView}>适合屏幕</button>
          <button type="button" aria-label="隐藏或显示连线" className={`hidden rounded-lg md:block border px-2.5 text-sm ${hideEdges ? "border-[var(--accent)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface)]"}`} onClick={() => setHideEdges((v) => !v)}>连线</button>
          <button type="button" aria-label="网格吸附开关" className={`hidden rounded-lg md:block border px-2.5 text-sm ${snap ? "border-[var(--accent)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface)]"}`} onClick={() => setSnap((v) => !v)}>吸附</button>
          <button type="button" aria-label="导出选中节点" className="hidden rounded-lg md:block border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm"
            onClick={async () => { const list = nodes.filter((n) => selected.has(n.id)); if (!list.length) { setNotice("先选中要导出的节点（Shift+拖拽可框选）"); return; } for (const n of list) await downloadNode(n); setNotice(`已导出 ${list.length} 个节点`); }}>导出选中</button>
          <button type="button" aria-label="导出项目文件" className="rounded-lg bg-[var(--accent)] px-2.5 text-sm font-medium text-[var(--on-accent)]" onClick={exportProject}>导出项目</button>
        </div>
      </header>

      {searchResults.length > 0 && (
        <div data-ui className="fixed left-3 top-32 z-50 md:top-16 w-64 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface2)] shadow-2xl">
          {searchResults.map((n) => (
            <button key={n.id} type="button" aria-label={`定位节点 ${n.title}`} className="block w-full px-3 py-2 text-left text-sm hover:bg-white/5" onClick={() => locate(n)}>
              <span style={{ color: TYPE_META[n.type].color }}>{TYPE_META[n.type].label}</span> {n.title}
            </button>
          ))}
        </div>
      )}

      {/* 左侧工具栏 */}
      <nav data-ui aria-label="添加节点" className="absolute left-2 top-1/2 z-40 flex max-h-[calc(100dvh-130px)] -translate-y-1/2 flex-col gap-0.5 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 p-1.5 shadow-xl">
        {(Object.keys(TYPE_META) as NodeType[]).map((t) => (
          <button key={t} type="button" aria-label={`添加${TYPE_META[t].label}节点`} title={`添加${TYPE_META[t].label}节点`}
            className="flex h-9 w-10 shrink-0 flex-col items-center justify-center rounded-xl text-[10px] leading-tight hover:bg-white/10"
            onClick={() => addNode(t)}>
            <span className="text-sm font-bold" style={{ color: TYPE_META[t].color }}>{TYPE_META[t].icon}</span>{TYPE_META[t].label}
          </button>
        ))}
        <div className="my-0.5 h-px shrink-0 bg-[var(--border)]" />
        {([
          ["上传素材", "⬆", "上传", () => { uploadTarget.current = null; fileRef.current?.click(); }, false],
          ["打开提示词库", "词", "词库", () => setPanel(panel === "prompts" ? "none" : "prompts"), panel === "prompts"],
          ["打开资产库", "▦", "资产", () => setPanel(panel === "assets" ? "none" : "assets"), panel === "assets"],
          ["打开任务队列", "◷", "任务", () => setPanel(panel === "tasks" ? "none" : "tasks"), panel === "tasks"],
          ["打开模型配置", "⚙", "模型", () => setPanel(panel === "providers" ? "none" : "providers"), panel === "providers"],
          ["打开上手帮助", "?", "帮助", () => setPanel(panel === "help" ? "none" : "help"), panel === "help"],
          ["打开团队与开源规格", "团", "团队", () => setPanel(panel === "team" ? "none" : "team"), panel === "team"],
        ] as const).map(([label, icon, text, onClick, active]) => (
          <button key={label} type="button" aria-label={label}
            className={`flex h-9 w-10 shrink-0 flex-col items-center justify-center rounded-xl text-[10px] leading-tight hover:bg-white/10 ${active ? "bg-white/10 text-[var(--accent)]" : ""}`}
            onClick={onClick}><span className="text-sm font-bold">{icon}</span>{text}</button>
        ))}
      </nav>

      {/* 画布 */}
      <div ref={canvasRef} role="application" aria-label="无限画布"
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        style={{ backgroundImage: "radial-gradient(circle, #232b3f 1.2px, transparent 1.2px)", backgroundSize: `${24 * viewport.zoom}px ${24 * viewport.zoom}px`, backgroundPosition: `${viewport.x}px ${viewport.y}px` }}
        onPointerDown={onCanvasPointerDown} onPointerMove={onCanvasPointerMove} onPointerUp={onCanvasPointerUp} onPointerCancel={onCanvasPointerUp}
        onWheel={onWheel}
        onDoubleClick={(e) => { if ((e.target as HTMLElement).closest("[data-node]")) return; const w = screenToWorld(e.clientX, e.clientY); setAddMenu({ sx: w.sx, sy: w.sy, wx: w.x, wy: w.y }); }}>
        <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})` }}>
          {/* 编组框 */}
          {groups.map(([gid, ns]) => {
            const x = Math.min(...ns.map((n) => n.x)) - 24, y = Math.min(...ns.map((n) => n.y)) - 44;
            const w = Math.max(...ns.map((n) => n.x + n.w)) - x + 24, h = Math.max(...ns.map((n) => n.y + n.h)) - y + 24;
            return (
              <div key={gid} className="absolute rounded-3xl border border-dashed border-[var(--accent)]/50 bg-[var(--accent)]/5" style={{ left: x, top: y, width: w, height: h }}>
                <span className="absolute left-3 top-2 text-xs text-[var(--accent)]">编组 · {ns.length}个节点</span>
              </div>
            );
          })}
          {/* 连线 */}
          {!hideEdges && (
            <svg className="pointer-events-none absolute overflow-visible" style={{ left: 0, top: 0, width: 1, height: 1 }}>
              {edges.map((e) => {
                const s = nodeById.get(e.sourceId), t = nodeById.get(e.targetId);
                if (!s || !t) return null;
                const active = selectedEdge === e.id;
                return (
                  <g key={e.id}>
                    <path d={edgePath(s, t)} fill="none" stroke="transparent" strokeWidth={18} className="pointer-events-auto cursor-pointer"
                      onPointerDown={(ev) => { ev.stopPropagation(); setSelectedEdge(e.id); setSelected(new Set()); }} />
                    <path d={edgePath(s, t)} fill="none" stroke={active ? "#f87171" : TYPE_META[s.type].color} strokeWidth={active ? 3.5 : 2.2} strokeOpacity={0.85} />
                    <circle cx={t.x} cy={t.y + t.h / 2} r={4.5} fill={TYPE_META[s.type].color} />
                  </g>
                );
              })}
              {linkDrag && nodeById.get(linkDrag.fromId) && (() => {
                const s = nodeById.get(linkDrag.fromId)!;
                const x1 = s.x + s.w, y1 = s.y + s.h / 2;
                return <path d={`M ${x1} ${y1} C ${x1 + 70} ${y1}, ${linkDrag.x - 70} ${linkDrag.y}, ${linkDrag.x} ${linkDrag.y}`} fill="none" stroke="#22d3ee" strokeWidth={2.5} strokeDasharray="7 5" />;
              })()}
            </svg>
          )}
          {marquee && (
            <div className="absolute border border-[var(--accent)] bg-[var(--accent)]/10" style={{
              left: Math.min(marquee.x1, marquee.x2), top: Math.min(marquee.y1, marquee.y2),
              width: Math.abs(marquee.x2 - marquee.x1), height: Math.abs(marquee.y2 - marquee.y1),
            }} />
          )}
          {/* 节点 */}
          {visibleNodes.map((node) => (
            <NodeCard key={node.id} node={node} selected={selected.has(node.id)} upstreamNodes={upstream(node.id)}
              onSelect={(e) => {
                if (e.shiftKey) setSelected((prev) => { const next = new Set(prev); if (next.has(node.id)) next.delete(node.id); else next.add(node.id); return next; });
                else if (!selected.has(node.id)) setSelected(new Set([node.id]));
                setSelectedEdge(null);
              }}
              onDragStart={(e) => {
                const ids = selected.has(node.id) ? selected : new Set([node.id]);
                const orig = new Map<string, { x: number; y: number; w: number; h: number }>();
                nodes.forEach((n) => { if (ids.has(n.id)) orig.set(n.id, { x: n.x, y: n.y, w: n.w, h: n.h }); });
                dragRef.current = { kind: "node", startX: e.clientX, startY: e.clientY, origNodes: orig, nodeId: node.id };
                updateNode(node.id, { z: Math.max(0, ...nodes.map((n) => n.z)) + 1 });
              }}
              onResizeStart={(e) => {
                dragRef.current = { kind: "resize", startX: e.clientX, startY: e.clientY, nodeId: node.id, origNodes: new Map([[node.id, { x: node.x, y: node.y, w: node.w, h: node.h }]]) };
              }}
              onLinkStart={(e) => {
                e.stopPropagation();
                dragRef.current = { kind: "link", startX: e.clientX, startY: e.clientY, nodeId: node.id };
                const w = screenToWorld(e.clientX, e.clientY);
                setLinkDrag({ fromId: node.id, x: w.x, y: w.y });
              }}
              onUpdate={(patch) => updateNode(node.id, patch)}
              onDelete={() => { setNodes((prev) => prev.filter((n) => n.id !== node.id)); setEdges((prev) => prev.filter((ed) => ed.sourceId !== node.id && ed.targetId !== node.id)); }}
              onDownload={() => void downloadNode(node)}
              onImport={() => { uploadTarget.current = node.id; fileRef.current?.click(); }}
              onSaveAsset={async () => {
                if (!node.blobKey) return;
                const type = node.type === "video" ? "video" : node.type === "audio" ? "audio" : "image";
                await api.addAssetFromNode({ name: node.title, type, blobKey: node.blobKey, mime: node.mime ?? "application/octet-stream", prompt: node.prompt });
                setNotice("已存入资产库，可跨项目复用"); invalidate();
              }}
            />
          ))}
        </div>

        {nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center">
            <p className="text-lg font-medium">空白画布</p>
            <p className="max-w-xs text-sm text-[var(--dim)]">双击任意处新建节点，或用左侧工具栏。把文本/图片连到下游节点，生成时自动引用。</p>
          </div>
        )}

        {addMenu && (
          <div data-ui className="absolute z-50 w-44 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface2)] shadow-2xl" style={{ left: clamp(addMenu.sx, 8, (canvasRef.current?.clientWidth ?? 400) - 190), top: clamp(addMenu.sy, 60, (canvasRef.current?.clientHeight ?? 600) - 380) }}>
            <p className="px-3 pb-1 pt-2.5 text-xs text-[var(--dim)]">在此新建节点</p>
            {(Object.keys(TYPE_META) as NodeType[]).map((t) => (
              <button key={t} type="button" aria-label={`在此添加${TYPE_META[t].label}节点`} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-white/5"
                onClick={() => { addNode(t, { x: addMenu.wx, y: addMenu.wy }); setAddMenu(null); }}>
                <span className="font-bold" style={{ color: TYPE_META[t].color }}>{TYPE_META[t].icon}</span>{TYPE_META[t].label}节点
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 小地图（桌面）+ 缩放钮（全端） */}
      <div className="hidden md:block">
        <Minimap nodes={nodes} viewport={viewport} canvasRef={canvasRef} onJump={(wx, wy) => {
          const rect = canvasRef.current?.getBoundingClientRect();
          if (rect) setViewport((v) => ({ ...v, x: rect.width / 2 - wx * v.zoom, y: rect.height / 2 - wy * v.zoom }));
        }} />
      </div>
      <div data-ui className="absolute bottom-safe-offset-4 right-3 z-40 flex flex-col gap-1 md:bottom-36">
        <button type="button" aria-label="放大画布" className="h-9 w-9 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 text-base shadow-xl"
          onClick={() => setViewport((v) => ({ ...v, zoom: clamp(v.zoom * 1.2, 0.1, 3) }))}>＋</button>
        <button type="button" aria-label="缩小画布" className="h-9 w-9 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 text-base shadow-xl"
          onClick={() => setViewport((v) => ({ ...v, zoom: clamp(v.zoom * 0.83, 0.1, 3) }))}>－</button>
        <button type="button" aria-label="适合屏幕显示全部" className="h-9 w-9 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 text-xs shadow-xl" onClick={fitView}>全览</button>
      </div>

      {/* 多选操作条 */}
      {selected.size > 1 && (
        <div data-ui className="absolute bottom-36 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 shadow-xl">
          <span className="text-sm">已选 {selected.size} 个</span>
          <button type="button" aria-label="编组所选节点" className="rounded-full bg-white/10 px-3 text-sm"
            onClick={() => { const gid = uid("g"); setNodes((prev) => prev.map((n) => (selected.has(n.id) ? { ...n, groupId: gid } : n))); }}>编组</button>
          <button type="button" aria-label="解组所选节点" className="rounded-full bg-white/10 px-3 text-sm"
            onClick={() => setNodes((prev) => prev.map((n) => (selected.has(n.id) ? { ...n, groupId: null } : n)))}>解组</button>
          <button type="button" aria-label="批量导出所选节点" className="rounded-full bg-white/10 px-3 text-sm"
            onClick={async () => { for (const n of nodes.filter((x) => selected.has(x.id))) await downloadNode(n); }}>批量下载</button>
          <button type="button" aria-label="删除所选节点" className="rounded-full bg-red-500/20 px-3 text-sm text-red-300" onClick={deleteSelected}>删除</button>
        </div>
      )}
      {selectedEdge && (
        <div data-ui className="absolute bottom-36 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-red-400/40 bg-[var(--surface2)] px-3 py-1.5 shadow-xl">
          <span className="text-sm">已选连线</span>
          <button type="button" aria-label="删除所选连线" className="rounded-full bg-red-500/20 px-3 text-sm text-red-300" onClick={deleteSelected}>删除连线</button>
        </div>
      )}

      {/* 生成器面板 */}
      {selectedNode && (
        <GeneratorPanel node={selectedNode} upstreamNodes={upstream(selectedNode.id)} providers={data.providers}
          modelSource={modelSource} setModelSource={setModelSource}
          generating={genMut.isPending}
          onUpdate={(patch) => updateNode(selectedNode.id, patch)}
          onGenerate={() => {
            if (!selectedNode.prompt.trim() && selectedNode.type !== "tool") { setNotice("先写提示词再生成"); return; }
            genMut.mutate(selectedNode);
          }}
          onImport={() => { uploadTarget.current = selectedNode.id; fileRef.current?.click(); }}
          onOpenProviders={() => setPanel("providers")}
          onOpenPrompts={() => setPanel("prompts")}
        />
      )}

      {/* 侧面板 */}
      {panel !== "none" && (
        <aside data-ui className="absolute bottom-0 right-0 top-32 z-40 flex w-[min(380px,calc(100vw-64px))] md:top-14 flex-col border-l border-[var(--border)] bg-[var(--surface)]/97 shadow-2xl backdrop-blur">
          <div className="flex items-center justify-between px-4 py-3">
            <h2 className="font-medium">{panel === "assets" ? "资产库（跨项目）" : panel === "prompts" ? "提示词库" : panel === "tasks" ? "任务队列与台账" : panel === "providers" ? "模型来源 · API 自选" : panel === "help" ? "上手帮助" : "团队与开源规格"}</h2>
            <button type="button" aria-label="关闭面板" className="rounded-lg px-2 text-[var(--dim)] hover:bg-white/10" onClick={() => setPanel("none")}>✕</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-safe">
            {panel === "assets" && <AssetsPanel assets={data.assets} onNotice={setNotice} onAdd={(a) => {
              const t = (a.type === "video" ? "video" : a.type === "audio" ? "audio" : "image") as NodeType;
              addNode(t, undefined, { title: a.name.replace(/\.[^.]+$/, ""), blobKey: a.blobKey, url: a.url, mime: a.mime, prompt: a.prompt, status: "done" });
              setNotice("资产已放到画布");
            }} onDelete={async (id) => { await api.deleteAsset({ id }); invalidate(); }} />}
            {panel === "prompts" && <PromptsPanel templates={data.templates} selectedTitle={selectedNode?.title} selectedPrompt={selectedNode?.prompt ?? ""}
              onFill={fillTemplate} onChanged={invalidate} onNotice={setNotice} />}
            {panel === "tasks" && <TasksPanel history={data.history} providers={data.providers} generating={genMut.isPending}
              onRetry={retryTask} onOpenProviders={() => setPanel("providers")} />}
            {panel === "providers" && <ProvidersPanel providers={data.providers} onChanged={invalidate} />}
            {panel === "help" && <HelpPanel onWorkflow={(wf) => void instantiateWorkflow(wf)} onOnboarding={() => { setPanel("none"); setShowOnboarding(true); }} />}
            {panel === "team" && <TeamPanel />}
          </div>
        </aside>
      )}

      {showOnboarding && (
        <div data-ui role="dialog" aria-label="新手引导" className="absolute inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 pb-safe">
          <div className="flex max-h-[calc(100dvh-150px)] w-[min(560px,96vw)] flex-col rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl">
            <div className="min-h-0 overflow-y-auto"><p className="text-xs font-medium tracking-wide text-[var(--accent)]">开源免费 · API 自选 · 不被付费绑架</p>
            <h2 className="mt-1 text-xl font-semibold">无限画布 · 团队创作台</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">把脚本、图片、视频节点摆上画布，用连线引用素材，在节点下方生成。默认用 Muse 模型；第三方 API 与本地后端由你自己在「模型」里选，成本上限自己设。</p>
            <ol className="mt-4 space-y-2.5 text-sm leading-relaxed">
              <li><strong>1. 建节点</strong> — 左侧工具栏或双击空白处新建文本/图片/视频节点。</li>
              <li><strong>2. 连引用</strong> — 从节点右侧圆点拖线到下游节点，生成时自动带上上游素材。</li>
              <li><strong>3. 填提示词</strong> — 选中节点，在底部生成器写提示词，或从「词库」一键填模板。</li>
              <li><strong>4. 生成与导出</strong> — 点生成，结果落新节点并入资产库；顶部可导出选中/整个项目。</li>
            </ol>
            <p className="mt-4 text-sm font-medium">不知道从哪开始？一键复制一条现成工作流：</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {WORKFLOWS.map((wf) => (
                <button key={wf.name} type="button" aria-label={`复制示例工作流 ${wf.name}`}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3 text-left hover:border-[var(--accent)]"
                  onClick={() => void instantiateWorkflow(wf)}>
                  <span className="block text-sm font-semibold">{wf.name}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-[var(--dim)]">{wf.desc}</span>
                </button>
              ))}
            </div>
            </div><div className="mt-4 flex shrink-0 gap-2 border-t border-[var(--border)] pt-4">
              <button type="button" aria-label="开始使用画布" className="flex-1 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)]"
                onClick={() => { setShowOnboarding(false); try { localStorage.setItem("canvas-onboarded-v2", "1"); } catch { /* 忽略 */ } }}>开始使用</button>
              <button type="button" aria-label="查看快捷键" className="rounded-full border border-[var(--border)] px-4 text-sm"
                onClick={() => { setShowOnboarding(false); setPanel("help"); try { localStorage.setItem("canvas-onboarded-v2", "1"); } catch { /* 忽略 */ } }}>快捷键</button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div data-ui role="status" className="absolute left-1/2 top-32 z-50 flex w-[min(520px,92vw)] md:top-16 -translate-x-1/2 items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-4 py-2.5 text-sm shadow-2xl">
          <span className="flex-1">{notice}</span>
          <button type="button" aria-label="关闭提示" className="shrink-0 rounded-lg px-2 text-[var(--dim)]" onClick={() => setNotice("")}>✕</button>
        </div>
      )}
      <p className="pointer-events-none absolute bottom-4 left-16 z-30 hidden text-xs text-[var(--dim)] md:block">拖空白平移 · 滚轮缩放 · 双击新建 · 从节点右侧圆点拖线引用 · Shift+拖拽框选 · Ctrl+D 复制</p>
    </div>
  );
}

function NodeCard(props: {
  node: NodeT; selected: boolean; upstreamNodes: NodeT[];
  onSelect: (e: RPE) => void; onDragStart: (e: RPE) => void; onResizeStart: (e: RPE) => void; onLinkStart: (e: RPE) => void;
  onUpdate: (patch: Partial<NodeT>) => void; onDelete: () => void; onDownload: () => void; onImport: () => void; onSaveAsset: () => void;
}) {
  const { node } = props;
  const meta = TYPE_META[node.type];
  const params = parseParams(node.params);
  const tool = TOOLS.find((t) => t.id === params.tool) ?? TOOLS[0]!;
  return (
    <article data-node={node.id} aria-label={`${meta.label}节点 ${node.title}`}
      className={`absolute flex flex-col overflow-hidden rounded-2xl border bg-[var(--surface)] shadow-2xl ${props.selected ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/40" : "border-[var(--border)]"}`}
      style={{ left: node.x, top: node.y, width: node.w, height: node.h, zIndex: node.z }}
      onPointerDown={(e) => { e.stopPropagation(); props.onSelect(e); }}>
      {/* 输入口 */}
      <span aria-hidden className="absolute -left-1.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-2 border-[var(--bg)]" style={{ background: meta.color }} />
      {/* 输出口 */}
      <button type="button" aria-label={`从「${node.title}」拖出引用连线`} title="拖到目标节点建立引用"
        className="absolute -right-2 top-1/2 z-20 h-5 w-5 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-[var(--bg)] transition-transform hover:scale-125"
        style={{ background: meta.color, minHeight: 20 }}
        onPointerDown={(e) => props.onLinkStart(e)} />
      <header className="flex shrink-0 cursor-move items-center gap-1.5 border-b border-[var(--border)] bg-[var(--surface2)] px-2.5 py-1.5"
        onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button,input")) return; props.onDragStart(e); }}>
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold text-black/80" style={{ background: meta.color }}>{meta.icon}</span>
        <input {...FIELDS.saveCanvas.nodes.title} aria-label="节点标题" value={node.title} onChange={(e) => props.onUpdate({ title: e.target.value })}
          className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none" style={{ minHeight: 24 }} />
        {node.status === "queued" && <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">待生成</span>}
        {node.status === "done" && <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">完成</span>}
        <button type="button" aria-label="下载此节点" title="下载" className="shrink-0 rounded-md px-1.5 text-[var(--dim)] hover:bg-white/10" style={{ minHeight: 24 }} onClick={props.onDownload}>⬇</button>
        {(node.type === "image" || node.type === "video" || node.type === "audio" || node.type === "subject" || node.type === "character" || node.type === "scene") && (
          <button type="button" aria-label="导入媒体到此节点" title="导入媒体" className="shrink-0 rounded-md px-1.5 text-[var(--dim)] hover:bg-white/10" style={{ minHeight: 24 }} onClick={props.onImport}>⬆</button>
        )}
        {node.blobKey && <button type="button" aria-label="存入资产库" title="存入资产库" className="shrink-0 rounded-md px-1.5 text-[var(--dim)] hover:bg-white/10" style={{ minHeight: 24 }} onClick={props.onSaveAsset}>▦</button>}
        <button type="button" aria-label="删除此节点" title="删除" className="shrink-0 rounded-md px-1.5 text-[var(--dim)] hover:bg-red-500/20 hover:text-red-300" style={{ minHeight: 24 }} onClick={props.onDelete}>✕</button>
      </header>

      <div className="relative min-h-0 flex-1" onPointerDown={(e) => e.stopPropagation()}>
        {node.type === "text" && (
          <textarea {...FIELDS.saveCanvas.nodes.content} aria-label="文本内容" value={node.content} placeholder="写脚本、设定、对白…连到下游节点作引用"
            onChange={(e) => props.onUpdate({ content: e.target.value })}
            className="h-full w-full resize-none bg-transparent p-3 text-sm leading-relaxed outline-none placeholder:text-[var(--dim)]" />
        )}
        {(node.type === "image" || node.type === "subject" || node.type === "character" || node.type === "scene") && (
          <div className="flex h-full flex-col">
            <div className="relative min-h-0 flex-1 bg-black/40">
              {node.url ? <img src={node.url} alt={node.title} className="h-full w-full object-contain" draggable={false} />
                : <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center text-sm text-[var(--dim)]">
                    <span className="text-2xl" style={{ color: meta.color }}>{meta.icon}</span>
                    {node.type === "image" ? "选中后在下方写提示词生成，或点 ⬆ 上传" : `${meta.label}主图：上传或在下方生成`}
                  </div>}
            </div>
            {node.type !== "image" && (
              <textarea {...FIELDS.saveCanvas.nodes.content} aria-label={`${meta.label}设定描述`} value={node.content}
                placeholder={node.type === "character" ? "角色设定：外貌/服装/性格/音色…" : node.type === "scene" ? "场景设定：地点/视角/光线/道具…" : "主体设定：商品/道具造型要点，锁一致性…"}
                onChange={(e) => props.onUpdate({ content: e.target.value })}
                className="h-16 shrink-0 resize-none border-t border-[var(--border)] bg-transparent p-2 text-xs leading-relaxed outline-none placeholder:text-[var(--dim)]" />
            )}
          </div>
        )}
        {node.type === "video" && (
          <div className="flex h-full flex-col bg-black/40">
            {node.url ? <video src={node.url} controls playsInline className="min-h-0 flex-1 object-contain" />
              : <div className="flex flex-1 flex-col items-center justify-center gap-1 px-4 text-center text-sm text-[var(--dim)]">
                  <span className="text-2xl" style={{ color: meta.color }}>影</span>
                  {node.status === "queued" ? "任务已登记，待外部生成后点 ⬆ 导入回填" : "连入图片作首帧/尾帧，选中后填提示词登记生成任务，或 ⬆ 导入视频"}
                </div>}
            {props.upstreamNodes.length > 0 && (
              <div className="flex shrink-0 flex-wrap gap-1 border-t border-[var(--border)] bg-[var(--surface)] p-1.5">
                {props.upstreamNodes.map((u, i) => (
                  <span key={u.id} className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px]">{i === 0 ? "首帧/参考" : i === 1 ? "尾帧/参考" : "参考"} · {u.title}</span>
                ))}
              </div>
            )}
          </div>
        )}
        {node.type === "audio" && (
          <div className="flex h-full flex-col justify-center gap-2 p-3">
            {node.url ? <audio src={node.url} controls className="w-full" />
              : <p className="text-center text-sm text-[var(--dim)]">点 ⬆ 上传对白/旁白/BGM<br /><span className="text-xs">TTS配音/配乐生成：下一期</span></p>}
            <textarea {...FIELDS.saveCanvas.nodes.content} aria-label="音频台词或说明" value={node.content} placeholder="台词 / 音色说明…"
              onChange={(e) => props.onUpdate({ content: e.target.value })}
              className="h-14 resize-none rounded-lg bg-black/30 p-2 text-xs outline-none placeholder:text-[var(--dim)]" />
          </div>
        )}
        {node.type === "tool" && (
          <div className="flex h-full flex-col gap-2 p-3">
            <select aria-label="选择工具" value={tool.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2 text-sm"
              onChange={(e) => props.onUpdate({ params: JSON.stringify({ ...params, tool: e.target.value }) })}>
              {TOOLS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <p className="text-xs leading-relaxed text-[var(--dim)]">{tool.desc}</p>
            <p className="text-xs text-[var(--dim)]">把素材节点连进来，选中本节点在下方补充要求后点「运行工具」。</p>
          </div>
        )}
        {node.type === "timeline" && (
          <div className="h-full overflow-y-auto p-2.5">
            {props.upstreamNodes.length === 0
              ? <p className="pt-4 text-center text-sm text-[var(--dim)]">把视频/音频节点连进来排序成片<br /><span className="text-xs">导出清单可用；合成MP4下一期</span></p>
              : <ol className="space-y-1.5">
                  {props.upstreamNodes.map((u, i) => (
                    <li key={u.id} className="flex items-center gap-2 rounded-lg bg-[var(--surface2)] px-2.5 py-2 text-sm">
                      <span className="font-mono text-xs text-[var(--dim)]">{String(i + 1).padStart(2, "0")}</span>
                      <span className="font-bold" style={{ color: TYPE_META[u.type].color }}>{TYPE_META[u.type].icon}</span>
                      <span className="min-w-0 flex-1 truncate">{u.title}</span>
                      <span className="text-xs text-[var(--dim)]">{u.url ? "有素材" : "待素材"}</span>
                    </li>
                  ))}
                </ol>}
          </div>
        )}
      </div>
      <button type="button" aria-label="拖拽调整节点大小" className="absolute bottom-0 right-0 z-20 h-6 w-6 cursor-nwse-resize text-[var(--dim)]" style={{ minHeight: 24 }}
        onPointerDown={(e) => { e.stopPropagation(); props.onResizeStart(e); }}>◢</button>
    </article>
  );
}

function GeneratorPanel(props: {
  node: NodeT; upstreamNodes: NodeT[]; providers: State["providers"];
  modelSource: string; setModelSource: (v: string) => void; generating: boolean;
  onUpdate: (patch: Partial<NodeT>) => void; onGenerate: () => void; onImport: () => void; onOpenProviders: () => void; onOpenPrompts: () => void;
}) {
  const { node } = props;
  const params = parseParams(node.params);
  const setParam = (k: string, v: string) => props.onUpdate({ params: JSON.stringify({ ...params, [k]: v }) });
  const isThirdParty = props.modelSource !== "muse";
  const provider = props.providers.find((p) => `provider:${p.id}` === props.modelSource);
  const canGenerate = !isThirdParty && node.type !== "audio" && node.type !== "timeline";
  const genLabel = node.type === "video" ? "登记视频任务" : node.type === "tool" ? "运行工具" : node.type === "text" ? "生成文本" : "生成图片";
  return (
    <section data-ui aria-label="节点生成器" className="absolute bottom-safe-offset-4 left-1/2 z-40 w-[min(680px,calc(100vw-88px))] -translate-x-[calc(50%-26px)] rounded-3xl border border-[var(--border)] bg-[var(--surface)]/97 p-3 shadow-2xl backdrop-blur">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="text-sm font-medium" style={{ color: TYPE_META[node.type].color }}>{TYPE_META[node.type].label}生成器</span>
        <span className="max-w-[160px] truncate text-sm text-[var(--dim)]">{node.title}</span>
        {props.upstreamNodes.map((u) => (
          <span key={u.id} className="rounded-full bg-white/10 px-2 py-0.5 text-xs">@{u.title}</span>
        ))}
        {props.upstreamNodes.length === 0 && <span className="text-xs text-[var(--dim)]">无上游引用（拖线连入素材）</span>}
      </div>
      <textarea {...FIELDS.saveCanvas.nodes.prompt} aria-label="生成提示词" value={node.prompt} rows={2}
        placeholder={node.type === "video" ? "描述动作、镜头、时长…（首尾帧由上游连线决定）" : node.type === "tool" ? "补充要求（可空，按上游素材直接产出）" : node.type === "audio" ? "台词/配乐描述（生成下一期，先上传导入）" : "描述画面：主体、场景、风格、光影…"}
        onChange={(e) => props.onUpdate({ prompt: e.target.value })}
        className="w-full resize-none rounded-2xl border border-[var(--border)] bg-black/30 p-2.5 text-sm leading-relaxed outline-none placeholder:text-[var(--dim)] focus:border-[var(--accent)]" />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <select aria-label="模型来源" value={props.modelSource} onChange={(e) => props.setModelSource(e.target.value)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2 text-sm">
          <option value="muse">Muse 自带模型</option>
          {props.providers.map((p) => (
            <option key={p.id} value={`provider:${p.id}`}>{p.name}{p.model ? ` · ${p.model}` : ""}{p.enabled ? "" : "（未启用）"}</option>
          ))}
        </select>
        {(node.type === "image" || node.type === "subject" || node.type === "character" || node.type === "scene") && (
          <select aria-label="图片比例" value={params.orientation ?? "portrait"} onChange={(e) => setParam("orientation", e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2 text-sm">
            <option value="portrait">竖版 3:4</option><option value="square">方图 1:1</option><option value="landscape">横版 4:3</option>
          </select>
        )}
        {node.type === "video" && (<>
          <select aria-label="视频比例" value={params.ratio ?? "9:16"} onChange={(e) => setParam("ratio", e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2 text-sm">
            <option value="9:16">9:16</option><option value="16:9">16:9</option><option value="1:1">1:1</option><option value="3:4">3:4</option>
          </select>
          <select aria-label="视频时长" value={params.duration ?? "5"} onChange={(e) => setParam("duration", e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2 text-sm">
            <option value="3">3秒</option><option value="5">5秒</option><option value="10">10秒</option><option value="15">15秒</option>
          </select>
          <select aria-label="运镜" value={params.camera ?? "缓推"} onChange={(e) => setParam("camera", e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2 text-sm">
            {["缓推", "拉远", "环绕", "跟随", "固定", "手持"].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </>)}
        <button type="button" aria-label="打开提示词库填模板" className="rounded-lg bg-white/10 px-2.5 text-sm" onClick={props.onOpenPrompts}>词库模板</button>
        <button type="button" aria-label="配置第三方模型" className="rounded-lg px-2 text-sm text-[var(--dim)] underline-offset-2 hover:underline" onClick={props.onOpenProviders}>API自选配置</button>
        <div className="ml-auto flex items-center gap-1.5">
          {(node.type === "image" || node.type === "video" || node.type === "audio" || node.type === "subject" || node.type === "character" || node.type === "scene") && (
            <button type="button" aria-label="导入媒体到选中节点" className="rounded-full border border-[var(--border)] px-3.5 text-sm" onClick={props.onImport}>导入</button>
          )}
          {canGenerate ? (
            <button type="button" aria-label={genLabel} disabled={props.generating}
              className="rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50" onClick={props.onGenerate}>
              {props.generating ? "生成中…" : genLabel}
            </button>
          ) : (
            <span className="rounded-full bg-amber-500/15 px-3.5 py-1.5 text-sm text-amber-300">
              {isThirdParty ? `${provider?.name ?? "第三方"} 待接入（密钥走安全入口）` : node.type === "audio" ? "音频生成下一期" : "时间线用导出清单"}
            </span>
          )}
        </div>
      </div>
      {node.type === "video" && !isThirdParty && <p className="mt-1.5 text-xs text-[var(--dim)]">Muse 暂无视频生成接口：任务会登记提示词/参数/首尾帧参考，外部生成后导入回填；接 Seedance 等第三方后在此直接生成。</p>}
    </section>
  );
}

function AssetsPanel(props: { assets: State["assets"]; onAdd: (a: State["assets"][number]) => void; onDelete: (id: number) => void; onNotice: (s: string) => void }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const list = props.assets.filter((a) => (filter === "all" || a.type === filter) && (a.name + a.tags + a.prompt).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="pb-6">
      <input aria-label="搜索资产" placeholder="搜索资产…" value={q} onChange={(e) => setQ(e.target.value)}
        className="mb-2 w-full rounded-lg border border-[var(--border)] bg-black/30 px-2.5 text-sm outline-none focus:border-[var(--accent)]" />
      <div className="mb-3 flex gap-1.5">
        {([["all", "全部"], ["image", "图片"], ["video", "视频"], ["audio", "音频"]] as const).map(([v, label]) => (
          <button key={v} type="button" aria-label={`筛选${label}资产`} onClick={() => setFilter(v)}
            className={`rounded-full px-3 text-sm ${filter === v ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]" : "bg-white/10"}`}>{label}</button>
        ))}
      </div>
      <div className="mb-3 flex items-center gap-2">
        <span className="text-xs text-[var(--dim)]">共 {props.assets.length} 件 · 当前筛选 {list.length} 件</span>
        <button type="button" aria-label="批量下载当前筛选资产" disabled={list.length === 0}
          className="ml-auto rounded-full bg-white/10 px-3 text-sm disabled:opacity-40"
          onClick={async () => {
            let done = 0;
            for (const a of list) {
              if (!a.url) continue;
              try {
                const res = await fetch(a.url); const blob = await res.blob();
                const href = URL.createObjectURL(blob);
                const link = document.createElement("a"); link.href = href; link.download = a.name; link.click();
                setTimeout(() => URL.revokeObjectURL(href), 4000); done++;
              } catch { /* 跳过失败项 */ }
            }
            props.onNotice(done ? `已批量下载 ${done} 件资产` : "没有可下载的资产");
          }}>批量下载</button>
      </div>
      {list.length === 0 && <p className="text-sm text-[var(--dim)]">暂无资产。上传素材或生成图片后自动入库，可跨项目复用。</p>}
      <div className="grid grid-cols-2 gap-2">
        {list.map((a) => (
          <div key={a.id} className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface2)]">
            <button type="button" aria-label={`把资产 ${a.name} 放到画布`} className="block w-full text-left" onClick={() => props.onAdd(a)}>
              {a.type === "image" && a.url ? <img src={a.url} alt={a.name} className="h-24 w-full object-cover" />
                : <div className="flex h-24 items-center justify-center text-2xl text-[var(--dim)]">{a.type === "video" ? "影" : "声"}</div>}
              <span className="block truncate px-2 pt-1.5 text-xs">{a.name}</span>
              <span className="block px-2 pb-1.5 text-[10px] text-[var(--dim)]">{a.tags || a.type} · 点击放上画布</span>
            </button>
            <button type="button" aria-label={`删除资产 ${a.name}`} className="w-full border-t border-[var(--border)] py-1 text-xs text-red-300 hover:bg-red-500/10" onClick={() => props.onDelete(a.id)}>删除</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProvidersPanel(props: { providers: State["providers"]; onChanged: () => void }) {
  const [form, setForm] = useState({ name: "", model: "", endpoint: "", capabilities: "image,video", costCap: "50", note: "" });
  const [msg, setMsg] = useState("");
  const save = async (id?: number, enabled?: boolean, base?: State["providers"][number]) => {
    await api.saveProvider(base ? {
      id, name: base.name, model: base.model, endpoint: base.endpoint, capabilities: base.capabilities,
      enabled: enabled ?? base.enabled, costCap: base.costCap, note: base.note,
    } : {
      name: form.name.trim(), model: form.model.trim(), endpoint: form.endpoint.trim(),
      capabilities: form.capabilities, enabled: false, costCap: Number(form.costCap) || 0, note: form.note.trim(),
    });
    props.onChanged();
  };
  return (
    <div className="space-y-3 pb-6">
      <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 p-3 text-sm leading-relaxed">
        <p className="font-medium">默认来源：Muse 自带模型</p>
        <p className="mt-1 text-xs text-[var(--dim)]">生图、文本生成走 Muse 现有能力，在正常额度内运行。视频生成 Muse 暂无接口，先登记任务+导入回填。</p>
      </div>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 text-sm leading-relaxed">
        <p className="font-medium">可选来源：第三方 API / 本地后端（用户自选）</p>
        <p className="mt-1 text-xs text-[var(--dim)]">用不用付费工具由你决定，画布不预设、不推销任何付费服务。可接任意第三方 API（如 Seedance，名称待确认）或本地后端；这里只存服务商/模型/接口地址/能力/成本上限等配置结构，节点级可切换来源。<strong className="text-amber-300">API 密钥绝不在此填写</strong>，接入时走 Muse 安全入口单独录入，不进画布字段与明文文件。</p>
      </div>
      {props.providers.map((p) => (
        <div key={p.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">{p.name}{p.model ? <span className="text-sm text-[var(--dim)]"> · {p.model}</span> : null}</p>
            <span className={`rounded-full px-2 py-0.5 text-xs ${p.enabled ? "bg-emerald-500/15 text-emerald-300" : "bg-white/10 text-[var(--dim)]"}`}>{p.enabled ? "已启用（待密钥接入）" : "未启用"}</span>
          </div>
          <p className="mt-1 break-all text-xs text-[var(--dim)]">{p.endpoint || "接口地址未填"} · 能力 {p.capabilities} · 成本上限 ¥{p.costCap}</p>
          {p.note && <p className="mt-1 text-xs text-[var(--dim)]">{p.note}</p>}
          <div className="mt-2 flex gap-1.5">
            <button type="button" aria-label={`${p.enabled ? "停用" : "启用"}服务商 ${p.name}`} className="rounded-full bg-white/10 px-3 text-sm" onClick={() => void save(p.id, !p.enabled, p)}>{p.enabled ? "停用" : "启用"}</button>
            <button type="button" aria-label={`删除服务商 ${p.name}`} className="rounded-full bg-red-500/15 px-3 text-sm text-red-300"
              onClick={async () => { await api.deleteProvider({ id: p.id }); props.onChanged(); }}>删除</button>
          </div>
        </div>
      ))}
      <form className="space-y-2 rounded-xl border border-dashed border-[var(--border)] p-3" onSubmit={(e) => {
        e.preventDefault();
        if (!form.name.trim()) { setMsg("先填服务商名称"); return; }
        void save().then(() => { setForm({ name: "", model: "", endpoint: "", capabilities: "image,video", costCap: "50", note: "" }); setMsg("已保存配置（未收集密钥）"); });
      }}>
        <p className="text-sm font-medium">新增第三方服务商配置</p>
        <input aria-label="服务商名称" placeholder="服务商，如 Seedance" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-2.5 text-sm outline-none" />
        <input aria-label="模型名" placeholder="模型名，如 seedance-2.0" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-2.5 text-sm outline-none" />
        <input aria-label="接口地址" placeholder="接口地址 https://…" value={form.endpoint} onChange={(e) => setForm({ ...form, endpoint: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-2.5 text-sm outline-none" />
        <div className="flex gap-2">
          <select aria-label="能力类型" value={form.capabilities} onChange={(e) => setForm({ ...form, capabilities: e.target.value })} className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2 text-sm">
            <option value="video">视频</option><option value="image,video">图片+视频</option><option value="text,image,video,audio">文本+图片+视频+音频</option><option value="image">图片</option>
          </select>
          <label className="flex items-center gap-1 text-sm text-[var(--dim)]">成本上限¥
            <input aria-label="成本上限" type="number" min={0} value={form.costCap} onChange={(e) => setForm({ ...form, costCap: e.target.value })} className="w-20 rounded-lg border border-[var(--border)] bg-black/30 px-2 text-sm outline-none" />
          </label>
        </div>
        <input aria-label="备注" placeholder="备注（不要填密钥）" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-2.5 text-sm outline-none" />
        {msg && <p role="status" className="text-xs text-[var(--dim)]">{msg}</p>}
        <button type="submit" aria-label="保存服务商配置" className="w-full rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--on-accent)]">保存配置</button>
      </form>
    </div>
  );
}


function PromptsPanel(props: {
  templates: State["templates"]; selectedTitle?: string; selectedPrompt: string;
  onFill: (body: string, target: NodeType, name: string) => void; onChanged: () => void; onNotice: (s: string) => void;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("全部");
  const [form, setForm] = useState({ name: "", category: "自定义", body: "" });
  const [msg, setMsg] = useState("");
  const cats = ["全部", ...Array.from(new Set([...BUILTIN_TEMPLATES.map((t) => t.category), ...props.templates.map((t) => t.category)]))];
  const match = (name: string, category: string, body: string) =>
    (cat === "全部" || category === cat) && (name + category + body).toLowerCase().includes(q.toLowerCase());
  const builtin = BUILTIN_TEMPLATES.filter((t) => match(t.name, t.category, t.body));
  const mine = props.templates.filter((t) => match(t.name, t.category, t.body));
  const card = (key: string, name: string, category: string, body: string, target: NodeType, deletableId?: number) => (
    <div key={key} className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{name}</p>
        <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-[var(--dim)]">{category}</span>
      </div>
      <p className="mt-1.5 line-clamp-4 whitespace-pre-wrap text-xs leading-relaxed text-[var(--dim)]">{body}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" aria-label={`填入模板 ${name}`} className="rounded-full bg-[var(--accent)] px-3 text-sm font-medium text-[var(--on-accent)]"
          onClick={() => props.onFill(body, target, name)}>{props.selectedTitle ? `填入「${props.selectedTitle.slice(0, 8)}」` : "新建节点填入"}</button>
        <button type="button" aria-label={`复制模板 ${name}`} className="rounded-full bg-white/10 px-3 text-sm"
          onClick={async () => { try { await navigator.clipboard.writeText(body); props.onNotice("模板已复制"); } catch { props.onNotice("复制失败，请长按选中文字复制"); } }}>复制</button>
        {deletableId !== undefined && (
          <button type="button" aria-label={`删除模板 ${name}`} className="rounded-full bg-red-500/15 px-3 text-sm text-red-300"
            onClick={async () => { await api.deleteTemplate({ id: deletableId }); props.onChanged(); }}>删除</button>
        )}
      </div>
    </div>
  );
  return (
    <div className="space-y-3 pb-6">
      <p className="text-xs leading-relaxed text-[var(--dim)]">内置模板为带货场景自制，可直接用；{"{占位}"} 替换成你的产品/人物/场景。外部提示词只收公开且许可证允许的，逐条记来源，不整库搬运。</p>
      <input aria-label="搜索提示词模板" placeholder="搜索模板…" value={q} onChange={(e) => setQ(e.target.value)}
        className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-2.5 text-sm outline-none focus:border-[var(--accent)]" />
      <div className="flex flex-wrap gap-1.5">
        {cats.map((c) => (
          <button key={c} type="button" aria-label={`筛选模板分类 ${c}`} onClick={() => setCat(c)}
            className={`rounded-full px-2.5 text-xs ${cat === c ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]" : "bg-white/10"}`}>{c}</button>
        ))}
      </div>
      {builtin.length > 0 && <p className="text-xs font-medium text-[var(--dim)]">内置模板</p>}
      {builtin.map((t) => card(`b-${t.name}`, t.name, t.category, t.body, t.target))}
      {mine.length > 0 && <p className="text-xs font-medium text-[var(--dim)]">我的模板（跨项目）</p>}
      {mine.map((t) => card(`m-${t.id}`, t.name, t.category, t.body, "image", t.id))}
      {builtin.length === 0 && mine.length === 0 && <p className="text-sm text-[var(--dim)]">没有匹配的模板，换个关键词或在下方自建。</p>}
      <form className="space-y-2 rounded-xl border border-dashed border-[var(--border)] p-3" onSubmit={async (e) => {
        e.preventDefault();
        if (!form.name.trim() || !form.body.trim()) { setMsg("模板名称和内容都要填"); return; }
        await api.saveTemplate({ name: form.name.trim(), category: form.category.trim() || "自定义", body: form.body.trim() });
        setForm({ name: "", category: "自定义", body: "" }); setMsg("模板已保存，跨项目可用"); props.onChanged();
      }}>
        <p className="text-sm font-medium">自建模板</p>
        <input {...FIELDS.saveTemplate.name} aria-label="模板名称" placeholder="模板名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-2.5 text-sm outline-none" />
        <input {...FIELDS.saveTemplate.category} aria-label="模板分类" placeholder="分类，如 产品图" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-2.5 text-sm outline-none" />
        <textarea {...FIELDS.saveTemplate.body} aria-label="模板内容" placeholder="模板内容，可用 {产品名} 占位" rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="w-full resize-none rounded-lg border border-[var(--border)] bg-black/30 p-2.5 text-sm outline-none" />
        {props.selectedPrompt.trim() && (
          <button type="button" aria-label="用选中节点提示词填充模板" className="text-sm text-[var(--accent)] underline-offset-2 hover:underline"
            onClick={() => setForm((f) => ({ ...f, body: props.selectedPrompt }))}>用选中节点的提示词填充</button>
        )}
        {msg && <p role="status" className="text-xs text-[var(--dim)]">{msg}</p>}
        <button type="submit" aria-label="保存自建模板" className="w-full rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--on-accent)]">保存模板</button>
      </form>
    </div>
  );
}

function TasksPanel(props: { history: State["history"]; providers: State["providers"]; generating: boolean; onRetry: (h: State["history"][number]) => void; onOpenProviders: () => void }) {
  const done = props.history.filter((h) => h.status === "done").length;
  const queued = props.history.filter((h) => h.status === "queued").length;
  const failed = props.history.filter((h) => h.status === "failed").length;
  const exportLedger = () => {
    const rows = [["时间", "类型", "状态", "提示词", "详情"], ...props.history.map((h) => [
      new Date(h.createdAt).toLocaleString("zh-CN"), h.kind,
      h.status === "done" ? "完成" : h.status === "queued" ? "待外部生成" : "失败",
      h.prompt.replace(/"/g, '""'), h.detail.replace(/"/g, '""'),
    ])];
    const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = href; a.download = "生成台账.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(href), 4000);
  };
  return (
    <div className="space-y-3 pb-6">
      <div className="grid grid-cols-3 gap-2 text-center">
        {([["完成", done, "text-emerald-300"], ["待生成", queued, "text-amber-300"], ["失败", failed, "text-red-300"]] as const).map(([label, n, cls]) => (
          <div key={label} className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] py-2.5">
            <p className={`text-lg font-semibold ${cls}`}>{n}</p><p className="text-xs text-[var(--dim)]">{label}</p>
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 text-xs leading-relaxed text-[var(--dim)]">
        <p><strong className="text-[var(--text)]">成本口径：</strong>画布软件开源免费；默认 Muse 模型在正常额度内运行，不另收费。第三方 API / 本地后端由你自选自填，费用自理，画布不预设、不推销任何付费服务。</p>
        {props.providers.length > 0
          ? props.providers.map((p) => <p key={p.id} className="mt-1">{p.name}：成本上限 ¥{p.costCap}（{p.enabled ? "已启用，待密钥接入" : "未启用"}）</p>)
          : <p className="mt-1">尚未配置第三方服务商，成本上限在「模型」里自设。</p>}
        <button type="button" aria-label="去模型配置设成本上限" className="mt-1.5 text-sm text-[var(--accent)] underline-offset-2 hover:underline" onClick={props.onOpenProviders}>去设成本上限</button>
      </div>
      <button type="button" aria-label="导出生成台账" disabled={props.history.length === 0}
        className="w-full rounded-full bg-white/10 text-sm disabled:opacity-40" onClick={exportLedger}>导出台账（CSV）</button>
      {props.history.length === 0 && <p className="text-sm text-[var(--dim)]">还没有生成任务。选中图片/文本节点，写提示词点生成，任务会出现在这里。</p>}
      {props.history.map((h) => (
        <div key={h.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">{h.kind}</span>
            <span className={h.status === "done" ? "text-emerald-300" : h.status === "queued" ? "text-amber-300" : "text-red-300"}>
              {h.status === "done" ? "完成" : h.status === "queued" ? "待外部生成" : "失败"}
            </span>
          </div>
          <p className="mt-1 line-clamp-3 text-sm">{h.prompt}</p>
          <p className="mt-1 text-xs text-[var(--dim)]">{h.detail} · {new Date(h.createdAt).toLocaleString("zh-CN")}</p>
          <button type="button" aria-label={`重试任务 ${h.kind}`} disabled={props.generating}
            className="mt-2 rounded-full bg-white/10 px-3 text-sm disabled:opacity-40" onClick={() => props.onRetry(h)}>
            {h.status === "failed" ? "失败重试" : "再生成一次"}
          </button>
        </div>
      ))}
    </div>
  );
}

function HelpPanel(props: { onWorkflow: (wf: WorkflowDef) => void; onOnboarding: () => void }) {
  return (
    <div className="space-y-4 pb-6">
      <div>
        <p className="mb-2 text-sm font-medium">示例工作流（一键复制为新项目）</p>
        <div className="space-y-2">
          {WORKFLOWS.map((wf) => (
            <button key={wf.name} type="button" aria-label={`复制示例工作流 ${wf.name}`}
              className="block w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 text-left hover:border-[var(--accent)]"
              onClick={() => props.onWorkflow(wf)}>
              <span className="block text-sm font-semibold">{wf.name}</span>
              <span className="mt-0.5 block text-xs text-[var(--dim)]">{wf.desc}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">三分钟上手</p>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--dim)]">
          <li>左侧工具栏建节点，或双击空白处新建。</li>
          <li>从节点右侧圆点拖线到下游，建立引用关系。</li>
          <li>选中节点，底部生成器写提示词（或「词库」填模板），点生成。</li>
          <li>结果落新节点并自动入资产库；顶部导出选中或整个项目。</li>
          <li>所有改动自动保存，顶部显示保存状态；Ctrl+Z 可撤销。</li>
        </ol>
        <button type="button" aria-label="重看新手引导" className="mt-2 text-sm text-[var(--accent)] underline-offset-2 hover:underline" onClick={props.onOnboarding}>重看新手引导</button>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">快捷键</p>
        <dl className="space-y-1.5">
          {SHORTCUTS.map(([key, desc]) => (
            <div key={key} className="flex items-center justify-between gap-3 rounded-lg bg-[var(--surface2)] px-3 py-1.5 text-sm">
              <dt className="font-mono text-xs">{key}</dt><dd className="text-[var(--dim)]">{desc}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function TeamPanel() {
  const [checks, setChecks] = useState<boolean[]>([false, false, false, false, false]);
  const checklist = [
    "GitHub 账号 / 组织归属与仓库名，负责人批准",
    "许可证选定（MIT / Apache-2.0），负责人批准",
    "全仓密钥与隐私扫描：无 API Key、无账号信息、无客户/店铺数据、无未授权素材",
    "依赖与提示词来源许可证清单齐全（AGPL/GPL 代码不并入）",
    "README 写清：软件开源免费，模型 API 费用自理可选，不绕任何平台额度",
  ];
  return (
    <div className="space-y-4 pb-6 text-sm leading-relaxed">
      <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 p-3">
        <p className="font-semibold">开源免费 · API 自选 · 不被付费绑架</p>
        <p className="mt-1 text-xs text-[var(--dim)]">软件纯开源、团队免费使用。用不用付费工具是开源以后的事：模型来源完全由用户在「模型」里自选——默认 Muse、第三方 API 自填、本地后端可选，节点级可切换，成本上限用户自设。画布不预设、不推销任何付费服务。</p>
      </div>
      <div>
        <p className="mb-1.5 font-medium">差异化定位（对标即梦 + 带货超越点）</p>
        <p className="text-xs text-[var(--dim)]">即梦有的画布能力全对标：无限画布、节点连线引用、生成器、资产库、时间线。超越点在带货工作流：商品主体锁包装、钩子模板、提示词库、成本台账、Agent 可操作画布 JSON。</p>
      </div>
      <div>
        <p className="mb-1.5 font-medium">许可证（待负责人拍板）</p>
        <div className="space-y-2">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
            <p className="font-medium">Apache-2.0（推荐）</p>
            <p className="mt-0.5 text-xs text-[var(--dim)]">在 MIT 式宽松授权外多一层专利授权，团队/公司使用更安心。</p>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
            <p className="font-medium">MIT</p>
            <p className="mt-0.5 text-xs text-[var(--dim)]">最简单、传播最广，条款最短。</p>
          </div>
        </div>
        <p className="mt-1.5 text-xs text-amber-300">尚未发布 GitHub、未注册账号、未选定许可证；发布须负责人审批后进行。</p>
      </div>
      <div>
        <p className="mb-1.5 font-medium">GitHub 发布准备清单（今晚只准备，不真发布）</p>
        <div className="space-y-1.5">
          {checklist.map((item, i) => (
            <label key={item} className="flex cursor-pointer items-start gap-2 rounded-lg bg-[var(--surface2)] px-3 py-2 text-xs leading-relaxed">
              <input type="checkbox" aria-label={`发布检查 ${i + 1}`} checked={checks[i] ?? false} className="mt-0.5 shrink-0"
                onChange={(e) => setChecks((prev) => prev.map((c, j) => (j === i ? e.target.checked : c)))} />
              <span>{item}</span>
            </label>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 font-medium">团队角色权限（规格设计）</p>
        <div className="space-y-2">
          {([
            ["管理员", "服务商配置、成本上限、成员管理、发布审批"],
            ["创作者", "建项目、编辑画布、用模型生成、导出"],
            ["查看者", "只读查看、审批，不改画布不用模型"],
          ] as const).map(([role, desc]) => (
            <div key={role} className="flex gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
              <span className="shrink-0 font-medium">{role}</span><span className="text-xs text-[var(--dim)]">{desc}</span>
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-amber-300">如实标注：当前为单人版，多人实时协作与账号权限尚未实现；上表为团队版规格，不冒充已上线。</p>
      </div>
      <div>
        <p className="mb-2 font-medium">功能清单（对标即梦）</p>
        <div className="space-y-2">
          {FEATURES.map((f) => (
            <div key={f.name} className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium leading-snug">{f.name}</p>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${f.status === "done" ? "bg-emerald-500/15 text-emerald-300" : f.status === "partial" ? "bg-amber-500/15 text-amber-300" : "bg-white/10 text-[var(--dim)]"}`}>
                  {f.status === "done" ? "已可用" : f.status === "partial" ? "部分可用" : "下一期"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--dim)]">{f.note}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Minimap(props: { nodes: NodeT[]; viewport: { x: number; y: number; zoom: number }; canvasRef: React.RefObject<HTMLDivElement | null>; onJump: (wx: number, wy: number) => void }) {
  const W = 168, H = 112;
  if (!props.nodes.length) return null;
  const minX = Math.min(...props.nodes.map((n) => n.x)) - 200, minY = Math.min(...props.nodes.map((n) => n.y)) - 200;
  const maxX = Math.max(...props.nodes.map((n) => n.x + n.w)) + 200, maxY = Math.max(...props.nodes.map((n) => n.y + n.h)) + 200;
  const scale = Math.min(W / (maxX - minX), H / (maxY - minY));
  const rect = props.canvasRef.current?.getBoundingClientRect();
  const viewW = (rect?.width ?? 800) / props.viewport.zoom, viewH = (rect?.height ?? 600) / props.viewport.zoom;
  const viewX = -props.viewport.x / props.viewport.zoom, viewY = -props.viewport.y / props.viewport.zoom;
  return (
    <button type="button" data-ui aria-label="小地图，点击跳转" className="absolute bottom-safe-offset-4 right-3 z-40 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]/90 shadow-xl"
      style={{ width: W, height: H, minHeight: H }}
      onClick={(e) => {
        const r = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
        props.onJump(minX + (e.clientX - r.left) / scale, minY + (e.clientY - r.top) / scale);
      }}>
      <svg width={W} height={H} className="block">
        {props.nodes.map((n) => (
          <rect key={n.id} x={(n.x - minX) * scale} y={(n.y - minY) * scale} width={Math.max(3, n.w * scale)} height={Math.max(3, n.h * scale)} rx={2} fill={TYPE_META[n.type].color} fillOpacity={0.75} />
        ))}
        <rect x={(viewX - minX) * scale} y={(viewY - minY) * scale} width={viewW * scale} height={viewH * scale} fill="none" stroke="#e8ecf4" strokeOpacity={0.7} strokeWidth={1.2} />
      </svg>
    </button>
  );
}
