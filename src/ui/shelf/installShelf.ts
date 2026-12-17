// Registers the legacy shelf tab, the <folder>/Bookshelf.md code block, its ribbon icon and the "開啟書架" command (TODO 進度).
import { normalizePath, type MarkdownView, type Plugin, type TFile } from "obsidian";
import type { ReadingFeedSettings } from "../../core/types";
import { VocabCache } from "../../services/vocab/VocabCache";
import { VtSource } from "../../services/vocab/VtSource";
import { ShelfPanel, type ShelfDeps } from "./ShelfPanel";
import { SHELF_VIEW_TYPE, ShelfView } from "./ShelfView";
import { SHELF_BLOCK_LANG, SHELF_FILE_TEMPLATE, shelfFilePath } from "./logic";

export function installShelf(
  plugin: Plugin,
  getSettings: () => ReadingFeedSettings,
  saveSettings: () => Promise<void>,
): void {
  const adapter = plugin.app.vault.adapter;
  const path = `${plugin.manifest.dir}/vocab-cache.json`;
  const cache = new VocabCache({
    read: async () => ((await adapter.exists(path)) ? adapter.read(path) : null),
    write: (data) => adapter.write(path, data),
  });
  const ready = cache.load().catch(() => undefined);
  plugin.register(() => void cache.flush());
  // Vocab Tracker's own files (id `vocab-tracker`), read-only; never through app.plugins.
  const vt = new VtSource(
    {
      stat: async (p) => (await adapter.stat(p))?.mtime ?? null,
      read: (p) => adapter.read(p),
    },
    `${plugin.app.vault.configDir}/plugins/vocab-tracker`,
  );
  const deps: ShelfDeps = { getSettings, saveSettings, cache, ready, vt };

  plugin.registerView(SHELF_VIEW_TYPE, (leaf) => new ShelfView(leaf, deps));
  plugin.registerMarkdownCodeBlockProcessor(SHELF_BLOCK_LANG, (_src, el, ctx) => {
    ctx.addChild(new ShelfPanel(plugin.app, el, deps, true));
  });

  /** The shelf note; created (only here, never at plugin load) with just the code block when missing. */
  const ensureFile = async (): Promise<TFile> => {
    const { vault } = plugin.app;
    const target = normalizePath(shelfFilePath(getSettings().folder));
    const existing = vault.getFileByPath(target);
    if (existing) return existing;
    const dir = target.slice(0, Math.max(0, target.lastIndexOf("/")));
    let acc = "";
    for (const seg of dir.split("/").filter(Boolean)) {
      acc = acc ? `${acc}/${seg}` : seg;
      if (!vault.getAbstractFileByPath(acc)) await vault.createFolder(acc);
    }
    return vault.create(target, SHELF_FILE_TEMPLATE);
  };

  const open = async () => {
    const { workspace } = plugin.app;
    const file = await ensureFile();
    const opened = workspace.getLeavesOfType("markdown").find((l) => (l.view as MarkdownView).file?.path === file.path);
    if (opened) {
      await workspace.revealLeaf(opened);
      return;
    }
    const leaf = workspace.getLeaf("tab");
    await leaf.openFile(file);
    const st = leaf.getViewState();
    await leaf.setViewState({ ...st, state: { ...st.state, mode: "preview" }, active: true });
    await workspace.revealLeaf(leaf);
  };

  plugin.addRibbonIcon("library", "開啟書架", () => void open());
  plugin.addCommand({ id: "open-shelf", name: "開啟書架", callback: () => void open() });
}
