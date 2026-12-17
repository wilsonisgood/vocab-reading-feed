// Legacy bookshelf main-area tab. The shelf now lives in <folder>/Bookshelf.md (code block); this stays registered
// so workspaces that still hold a tab of this type keep working.
import { ItemView, type WorkspaceLeaf } from "obsidian";
import { ShelfPanel, type ShelfDeps } from "./ShelfPanel";

export const SHELF_VIEW_TYPE = "reading-feed-shelf";

export class ShelfView extends ItemView {
  constructor(leaf: WorkspaceLeaf, private readonly deps: ShelfDeps) {
    super(leaf);
  }

  getViewType(): string {
    return SHELF_VIEW_TYPE;
  }
  getDisplayText(): string {
    return "書架";
  }
  getIcon(): string {
    return "library";
  }

  async onOpen(): Promise<void> {
    this.addChild(new ShelfPanel(this.app, this.contentEl, this.deps));
  }
}
