// Registers the bookshelf main-area tab, its ribbon icon and the "開啟書架" command (TODO 進度).
import type { Plugin, WorkspaceLeaf } from "obsidian";
import type { ReadingFeedSettings } from "../../core/types";
import { VocabCache } from "../../services/vocab/VocabCache";
import { SHELF_VIEW_TYPE, ShelfView } from "./ShelfView";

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

  plugin.registerView(SHELF_VIEW_TYPE, (leaf) => new ShelfView(leaf, { getSettings, saveSettings, cache, ready }));

  const open = async () => {
    const { workspace } = plugin.app;
    let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(SHELF_VIEW_TYPE)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: SHELF_VIEW_TYPE, active: true });
    }
    await workspace.revealLeaf(leaf);
  };

  plugin.addRibbonIcon("library", "開啟書架", () => void open());
  plugin.addCommand({ id: "open-shelf", name: "開啟書架", callback: () => void open() });
}
