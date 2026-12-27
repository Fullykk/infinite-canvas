import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

const nodeSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(["text", "image", "video", "audio", "subject", "character", "scene", "tool", "timeline"]),
  title: z.string().max(200),
  x: z.number(), y: z.number(), w: z.number().min(120).max(1600), h: z.number().min(80).max(1600),
  content: z.string().max(20000),
  blobKey: z.string().nullable(),
  mime: z.string().nullable(),
  prompt: z.string().max(4000),
  params: z.string().max(2000),
  status: z.string().max(40),
  groupId: z.string().nullable(),
  color: z.string().nullable(),
  z: z.number().int(),
});
const edgeSchema = z.object({ id: z.string().min(1).max(64), sourceId: z.string().max(64), targetId: z.string().max(64) });

async function blobUrl(ctx: Ctx, key: string | null): Promise<string | null> {
  if (!key) return null;
  try { return await ctx.blobs.getUrl(key); } catch { return `./blobs/${key}`; }
}

async function ensureSeed(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.projects).limit(1);
  if (existing.length) return;
  const [p] = await db.insert(schema.projects).values({ name: "我的第一张画布", viewport: JSON.stringify({ x: 110, y: 70, zoom: 0.85 }) }).returning();
  if (!p) return;
  const seedNodes = [
    { id: "seed-text", type: "text" as const, title: "脚本 / 提示词", x: 0, y: 60, w: 300, h: 220, content: "在这里写脚本或画面描述，例如：清晨茶园薄雾，一瓶洗发水放在青石上，水珠滑落，镜头缓推。", prompt: "", z: 1 },
    { id: "seed-image", type: "image" as const, title: "图片节点", x: 420, y: 60, w: 300, h: 300, content: "", prompt: "清晨茶园薄雾，青石上的洗发水瓶，水珠与嫩绿茶芽，电影感光影，竖版构图", z: 2 },
    { id: "seed-video", type: "video" as const, title: "视频节点", x: 840, y: 60, w: 320, h: 300, content: "", prompt: "镜头缓推，水珠滑落，薄雾流动，5秒带货钩子镜头", z: 3 },
  ];
  await db.batch([
    db.insert(schema.nodes).values(seedNodes.map((n) => ({ ...n, projectId: p.id }))),
    db.insert(schema.edges).values([
      { id: "seed-e1", projectId: p.id, sourceId: "seed-text", targetId: "seed-image" },
      { id: "seed-e2", projectId: p.id, sourceId: "seed-image", targetId: "seed-video" },
    ]),
  ]);
}

export const Actions = {
  getState: defineAction({
    description: "读取项目列表、当前画布的节点与连线、资产库和生成历史。",
    request: z.object({ projectId: z.number().int().positive().optional() }),
    response: z.object({
      projects: z.array(z.object({ id: z.number(), name: z.string() })),
      project: z.object({ id: z.number(), name: z.string(), viewport: z.string() }),
      nodes: z.array(nodeSchema.extend({ url: z.string().nullable() })),
      edges: z.array(edgeSchema),
      assets: z.array(z.object({ id: z.number(), name: z.string(), type: z.string(), blobKey: z.string(), mime: z.string(), tags: z.string(), prompt: z.string(), url: z.string().nullable(), createdAt: z.string() })),
      history: z.array(z.object({ id: z.number(), kind: z.string(), prompt: z.string(), status: z.string(), detail: z.string(), createdAt: z.string() })),
      providers: z.array(z.object({ id: z.number(), name: z.string(), model: z.string(), endpoint: z.string(), capabilities: z.string(), enabled: z.boolean(), costCap: z.number(), note: z.string() })),
      templates: z.array(z.object({ id: z.number(), name: z.string(), category: z.string(), body: z.string() })),
    }),
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const projects = await db.select().from(schema.projects).orderBy(asc(schema.projects.id));
      const project = projects.find((p) => p.id === args.projectId) ?? projects[0];
      if (!project) throw new Error("没有可用项目");
      const nodeRows = await db.select().from(schema.nodes).where(eq(schema.nodes.projectId, project.id)).orderBy(asc(schema.nodes.z));
      const edgeRows = await db.select().from(schema.edges).where(eq(schema.edges.projectId, project.id));
      const assetRows = await db.select().from(schema.assets).orderBy(desc(schema.assets.id)).limit(300);
      const providerRows = await db.select().from(schema.providers).orderBy(asc(schema.providers.id));
      const histRows = await db.select().from(schema.history).where(eq(schema.history.projectId, project.id)).orderBy(desc(schema.history.id)).limit(100);
      const templateRows = await db.select().from(schema.templates).orderBy(desc(schema.templates.id)).limit(200);
      return {
        projects: projects.map((p) => ({ id: p.id, name: p.name })),
        project: { id: project.id, name: project.name, viewport: project.viewport },
        nodes: await Promise.all(nodeRows.map(async (n) => ({
          id: n.id, type: n.type, title: n.title, x: n.x, y: n.y, w: n.w, h: n.h,
          content: n.content, blobKey: n.blobKey, mime: n.mime, prompt: n.prompt, params: n.params,
          status: n.status, groupId: n.groupId, color: n.color, z: n.z, url: await blobUrl(ctx, n.blobKey),
        }))),
        edges: edgeRows.map((e) => ({ id: e.id, sourceId: e.sourceId, targetId: e.targetId })),
        assets: await Promise.all(assetRows.map(async (a) => ({
          id: a.id, name: a.name, type: a.type, blobKey: a.blobKey, mime: a.mime, tags: a.tags,
          prompt: a.prompt, url: await blobUrl(ctx, a.blobKey), createdAt: a.createdAt.toISOString(),
        }))),
        history: histRows.map((h) => ({ id: h.id, kind: h.kind, prompt: h.prompt, status: h.status, detail: h.detail, createdAt: h.createdAt.toISOString() })),
        providers: providerRows.map((pr) => ({ id: pr.id, name: pr.name, model: pr.model, endpoint: pr.endpoint, capabilities: pr.capabilities, enabled: pr.enabled === 1, costCap: pr.costCap, note: pr.note })),
        templates: templateRows.map((t) => ({ id: t.id, name: t.name, category: t.category, body: t.body })),
      };
    },
  }),

  createProject: defineAction({
    description: "新建一个空白画布项目。",
    request: z.object({ name: z.string().trim().min(1).max(80) }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [p] = await db.insert(schema.projects).values({ name: args.name }).returning();
      if (!p) throw new Error("创建项目失败");
      ctx.invalidateQueries();
      return { id: p.id };
    },
  }),

  renameProject: defineAction({
    description: "重命名画布项目。",
    request: z.object({ id: z.number().int().positive(), name: z.string().trim().min(1).max(80) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ctx.db<typeof schema>().update(schema.projects).set({ name: args.name, updatedAt: new Date() }).where(eq(schema.projects.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteProject: defineAction({
    description: "删除画布项目及其节点连线（资产库保留）。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const all = await db.select().from(schema.projects);
      if (all.length <= 1) throw new Error("至少保留一个项目");
      await db.batch([
        db.delete(schema.nodes).where(eq(schema.nodes.projectId, args.id)),
        db.delete(schema.edges).where(eq(schema.edges.projectId, args.id)),
        db.delete(schema.history).where(eq(schema.history.projectId, args.id)),
        db.delete(schema.projects).where(eq(schema.projects.id, args.id)),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveCanvas: defineAction({
    description: "保存整张画布的节点、连线与视口。",
    request: z.object({
      projectId: z.number().int().positive(),
      viewport: z.string().max(200),
      nodes: z.array(nodeSchema).max(500),
      edges: z.array(edgeSchema).max(1000),
    }),
    response: z.object({ ok: z.boolean(), savedAt: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const stmts: BatchItem<"sqlite">[] = [
        db.delete(schema.nodes).where(eq(schema.nodes.projectId, args.projectId)),
        db.delete(schema.edges).where(eq(schema.edges.projectId, args.projectId)),
        db.update(schema.projects).set({ viewport: args.viewport, updatedAt: new Date() }).where(eq(schema.projects.id, args.projectId)),
      ];
      if (args.nodes.length) stmts.push(db.insert(schema.nodes).values(args.nodes.map((n) => ({ ...n, projectId: args.projectId }))));
      const ids = new Set(args.nodes.map((n) => n.id));
      const validEdges = args.edges.filter((e) => ids.has(e.sourceId) && ids.has(e.targetId) && e.sourceId !== e.targetId);
      if (validEdges.length) stmts.push(db.insert(schema.edges).values(validEdges.map((e) => ({ ...e, projectId: args.projectId }))));
      const [first, ...rest] = stmts;
      if (first) await db.batch([first, ...rest]);
      return { ok: true, savedAt: new Date().toISOString() };
    },
  }),

  uploadAsset: defineAction({
    description: "上传图片/视频/音频到资产库并返回可渲染地址。",
    request: z.object({
      name: z.string().trim().min(1).max(200),
      type: z.enum(["image", "video", "audio"]),
      mime: z.string().max(100),
      dataBase64: z.string().min(1).max(40_000_000),
      tags: z.string().max(200).default(""),
    }),
    response: z.object({ id: z.number(), blobKey: z.string(), url: z.string().nullable(), mime: z.string() }),
    async handler(ctx, args) {
      const ext = (args.mime.split("/")[1] ?? "bin").replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
      const key = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${ext}`;
      const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
      await ctx.blobs.put(key, bytes, { contentType: args.mime });
      const db = ctx.db<typeof schema>();
      const [a] = await db.insert(schema.assets).values({ name: args.name, type: args.type, blobKey: key, mime: args.mime, tags: args.tags }).returning();
      if (!a) throw new Error("资产保存失败");
      ctx.invalidateQueries();
      return { id: a.id, blobKey: key, url: await blobUrl(ctx, key), mime: args.mime };
    },
  }),

  deleteAsset: defineAction({
    description: "从资产库删除一个资产。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [a] = await db.select().from(schema.assets).where(eq(schema.assets.id, args.id));
      await db.delete(schema.assets).where(eq(schema.assets.id, args.id));
      if (a) { try { await ctx.blobs.delete(a.blobKey); } catch { /* 已不存在 */ } }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addAssetFromNode: defineAction({
    description: "把画布节点上的媒体存入资产库跨项目复用。",
    request: z.object({ name: z.string().trim().min(1).max(200), type: z.enum(["image", "video", "audio"]), blobKey: z.string().min(1).max(300), mime: z.string().max(100), prompt: z.string().max(4000).default("") }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [a] = await db.insert(schema.assets).values({ name: args.name, type: args.type, blobKey: args.blobKey, mime: args.mime, prompt: args.prompt }).returning();
      if (!a) throw new Error("存入资产库失败");
      ctx.invalidateQueries();
      return { id: a.id };
    },
  }),

  generateImage: defineAction({
    description: "用小慕图片生成能力按提示词与上游引用生成一张图片，存入资产库。",
    request: z.object({
      projectId: z.number().int().positive(),
      prompt: z.string().trim().min(1).max(4000),
      orientation: z.enum(["square", "landscape", "portrait"]).default("portrait"),
      refs: z.array(z.string().max(2000)).max(8).default([]),
    }),
    response: z.object({ blobKey: z.string(), url: z.string(), contentType: z.string(), assetId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const refText = args.refs.filter(Boolean).join("\n");
      const fullPrompt = refText ? `${args.prompt}\n\n参考要求（来自上游引用节点）：\n${refText}` : args.prompt;
      try {
        const media = await ctx.tool.generate_media(fullPrompt, { orientation: args.orientation });
        const [a] = await db.insert(schema.assets).values({
          name: args.prompt.slice(0, 40), type: "image", blobKey: media.blobKey,
          mime: media.contentType, tags: "AI生成", prompt: args.prompt,
        }).returning();
        await db.insert(schema.history).values({ projectId: args.projectId, kind: "图片生成", prompt: args.prompt, status: "done", detail: args.orientation });
        ctx.invalidateQueries();
        return { blobKey: media.blobKey, url: media.url, contentType: media.contentType, assetId: a?.id ?? 0 };
      } catch (e) {
        await db.insert(schema.history).values({ projectId: args.projectId, kind: "图片生成", prompt: args.prompt, status: "failed", detail: e instanceof Error ? e.message.slice(0, 300) : "生成失败" });
        ctx.invalidateQueries();
        throw new Error("图片生成失败，请稍后重试或改一下提示词");
      }
    },
  }),

  generateText: defineAction({
    description: "用小慕文本能力按提示词与上游引用生成脚本/文案。",
    request: z.object({
      projectId: z.number().int().positive(),
      prompt: z.string().trim().min(1).max(4000),
      refs: z.array(z.string().max(4000)).max(8).default([]),
    }),
    response: z.object({ text: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const refText = args.refs.filter(Boolean).join("\n---\n");
      const text = await ctx.inference.complete(
        refText ? `任务：${args.prompt}\n\n上游引用素材：\n${refText}` : args.prompt,
        { schema: z.string(), system: "你是短视频带货创作助手。输出直接可用的中文文案/脚本，不编造功效、价格与材质，不写解释性前言。", timeout_secs: 120 },
      );
      await db.insert(schema.history).values({ projectId: args.projectId, kind: "文本生成", prompt: args.prompt, status: "done", detail: `${text.length}字` });
      ctx.invalidateQueries();
      return { text };
    },
  }),

  createVideoTask: defineAction({
    description: "登记一个视频生成任务（提示词+参数+参考），等待外部后端生成后导入回填。",
    request: z.object({
      projectId: z.number().int().positive(),
      prompt: z.string().trim().min(1).max(4000),
      params: z.string().max(2000),
      refs: z.array(z.string().max(2000)).max(8).default([]),
    }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const detail = `参数 ${args.params}${args.refs.length ? `；参考 ${args.refs.length} 项` : ""}；待外部生成后在节点上导入视频回填`;
      await db.insert(schema.history).values({ projectId: args.projectId, kind: "视频任务", prompt: args.prompt, status: "queued", detail });
      ctx.invalidateQueries();
      return { ok: true, detail };
    },
  }),
  saveProvider: defineAction({
    description: "保存第三方模型服务商配置结构（不含密钥，密钥走安全入口）。",
    request: z.object({
      id: z.number().int().positive().optional(),
      name: z.string().trim().min(1).max(80),
      model: z.string().max(120).default(""),
      endpoint: z.string().max(300).default(""),
      capabilities: z.string().max(100).default("image,video"),
      enabled: z.boolean().default(false),
      costCap: z.number().min(0).max(100000).default(0),
      note: z.string().max(300).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = { name: args.name, model: args.model, endpoint: args.endpoint, capabilities: args.capabilities, enabled: args.enabled ? 1 : 0, costCap: args.costCap, note: args.note };
      if (args.id) {
        await db.update(schema.providers).set(values).where(eq(schema.providers.id, args.id));
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const [row] = await db.insert(schema.providers).values(values).returning();
      if (!row) throw new Error("保存服务商失败");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  saveTemplate: defineAction({
    description: "保存一条自建提示词模板到提示词库，跨项目复用。",
    request: z.object({
      name: z.string().trim().min(1).max(80),
      category: z.string().trim().min(1).max(40).default("自定义"),
      body: z.string().trim().min(1).max(4000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.templates).values({ name: args.name, category: args.category, body: args.body }).returning();
      if (!row) throw new Error("保存模板失败");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteTemplate: defineAction({
    description: "删除一条自建提示词模板。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ctx.db<typeof schema>().delete(schema.templates).where(eq(schema.templates.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteProvider: defineAction({
    description: "删除一个第三方模型服务商配置。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ctx.db<typeof schema>().delete(schema.providers).where(eq(schema.providers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
