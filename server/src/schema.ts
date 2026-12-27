import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  viewport: text("viewport").notNull().default('{"x":0,"y":0,"zoom":1}'),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const nodes = sqliteTable("nodes", {
  id: text("id").primaryKey(),
  projectId: integer("project_id").notNull(),
  type: text("type", { enum: ["text", "image", "video", "audio", "subject", "character", "scene", "tool", "timeline"] }).notNull(),
  title: text("title").notNull().default(""),
  x: real("x").notNull().default(0),
  y: real("y").notNull().default(0),
  w: real("w").notNull().default(280),
  h: real("h").notNull().default(200),
  content: text("content").notNull().default(""),
  blobKey: text("blob_key"),
  mime: text("mime"),
  prompt: text("prompt").notNull().default(""),
  params: text("params").notNull().default("{}"),
  status: text("status").notNull().default("idle"),
  groupId: text("group_id"),
  color: text("color"),
  z: integer("z").notNull().default(1),
});

export const edges = sqliteTable("edges", {
  id: text("id").primaryKey(),
  projectId: integer("project_id").notNull(),
  sourceId: text("source_id").notNull(),
  targetId: text("target_id").notNull(),
});

export const assets = sqliteTable("assets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  type: text("type", { enum: ["image", "video", "audio"] }).notNull(),
  blobKey: text("blob_key").notNull(),
  mime: text("mime").notNull(),
  tags: text("tags").notNull().default(""),
  prompt: text("prompt").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const providers = sqliteTable("providers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  model: text("model").notNull().default(""),
  endpoint: text("endpoint").notNull().default(""),
  capabilities: text("capabilities").notNull().default("image,video"),
  enabled: integer("enabled").notNull().default(0),
  costCap: real("cost_cap").notNull().default(0),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const templates = sqliteTable("templates", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  category: text("category").notNull().default("自定义"),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const history = sqliteTable("history", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  kind: text("kind").notNull(),
  prompt: text("prompt").notNull().default(""),
  status: text("status").notNull().default("done"),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
