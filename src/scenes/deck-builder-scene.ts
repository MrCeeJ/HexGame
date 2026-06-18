/**
 * Deck Builder Scene - allows players to assemble cards into decks,
 * select a castle type, and manage saved decks.
 *
 * Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10
 */

import { Container, Graphics, Text, Application } from 'pixi.js';
import type { Scene, SceneManager } from './scene-manager';
import type { StorageService } from '../storage/storage-service';
import type { ConfigLoader } from '../config/config-loader';
import type {
  CardDefinition,
  CastleTypeName,
  CastleTypeDefinition,
  DeckDefinition,
} from '../core/types';
import { DECK_MIN, DECK_MAX } from '../core/constants';
import { validateDeck } from '../core/deck-validation';

export type DeckBuilderView = 'list' | 'edit';

export interface DeckEditorState {
  id: string;
  name: string;
  cardIds: string[];
  castleType: CastleTypeName | null;
}

export interface DeckBuilderState {
  view: DeckBuilderView;
  /** All available cards loaded from StorageService */
  availableCards: CardDefinition[];
  /** All saved decks */
  savedDecks: DeckDefinition[];
  /** Castle type definitions loaded from ConfigLoader */
  castleTypes: CastleTypeDefinition[];
  /** Current deck being edited */
  editor: DeckEditorState;
  /** Validation errors displayed to the user */
  errors: string[];
  /** Success message after save */
  message: string | null;
  messageTimer: number;
}

function generateId(): string {
  return `deck-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createEmptyEditor(): DeckEditorState {
  return {
    id: generateId(),
    name: '',
    cardIds: [],
    castleType: null,
  };
}

export class DeckBuilderScene implements Scene {
  private sceneManager: SceneManager;
  private storageService: StorageService;
  private configLoader: ConfigLoader;
  private state: DeckBuilderState;
  private container: Container | null = null;

  constructor(
    sceneManager: SceneManager,
    storageService: StorageService,
    configLoader: ConfigLoader
  ) {
    this.sceneManager = sceneManager;
    this.storageService = storageService;
    this.configLoader = configLoader;

    this.state = {
      view: 'list',
      availableCards: [],
      savedDecks: [],
      castleTypes: [],
      editor: createEmptyEditor(),
      errors: [],
      message: null,
      messageTimer: 0,
    };
  }

  enter(): void {
    this.refreshData();
    this.state.view = 'list';
    this.state.editor = createEmptyEditor();
    this.state.errors = [];
    this.state.message = null;
    this.state.messageTimer = 0;
    this.createUI();
  }

  exit(): void {
    this.destroyUI();
    this.state.errors = [];
    this.state.message = null;
    this.state.messageTimer = 0;
  }

  update(dt: number): void {
    if (this.state.message && this.state.messageTimer > 0) {
      this.state.messageTimer -= dt;
      if (this.state.messageTimer <= 0) {
        this.state.message = null;
        this.state.messageTimer = 0;
      }
    }
  }

  render(): void {
    // Rendering handled by PixiJS display objects when available
  }

  /** Get the current state for testing purposes */
  getState(): DeckBuilderState {
    return this.state;
  }

  // === Data Management ===

  /** Refreshes available cards, saved decks, and castle types from services */
  refreshData(): void {
    this.state.availableCards = this.storageService.loadCards();
    this.state.savedDecks = this.storageService.loadDecks();
    this.state.castleTypes = this.configLoader.loadCastleTypes();
  }

  // === View Navigation ===

  /** Switch to the deck editor view to create a new deck */
  startNewDeck(): void {
    this.state.editor = createEmptyEditor();
    this.state.errors = [];
    this.state.view = 'edit';
  }

  /** Switch to the deck editor view to edit an existing deck */
  editDeck(deckId: string): void {
    const deck = this.state.savedDecks.find((d) => d.id === deckId);
    if (!deck) return;

    this.state.editor = {
      id: deck.id,
      name: deck.name,
      cardIds: [...deck.cardIds],
      castleType: deck.castleType,
    };
    this.state.errors = [];
    this.state.view = 'edit';
  }

  /** Return to the deck list view */
  cancelEdit(): void {
    this.state.errors = [];
    this.state.view = 'list';
  }

  /** Navigate back to main menu */
  goBack(): void {
    this.sceneManager.goBack();
  }

  // === Card Management ===

  /**
   * Add a card to the current deck being edited.
   * Enforces maximum deck size of DECK_MAX (30).
   * Validates: Requirements 3.2, 3.4
   */
  addCard(cardId: string): void {
    if (this.state.editor.cardIds.length >= DECK_MAX) {
      return; // Cannot exceed maximum deck size
    }

    // Verify the card exists in available cards
    const cardExists = this.state.availableCards.some((c) => c.id === cardId);
    if (!cardExists) return;

    this.state.editor.cardIds.push(cardId);
    this.rebuildUI();
  }

  /**
   * Remove one instance of a card from the current deck being edited.
   * Validates: Requirements 3.3
   */
  removeCard(cardId: string): void {
    const index = this.state.editor.cardIds.indexOf(cardId);
    if (index >= 0) {
      this.state.editor.cardIds.splice(index, 1);
    }
    this.rebuildUI();
  }

  /**
   * Returns the count of a specific card in the current deck.
   * Validates: Requirements 3.2
   */
  getCardCount(cardId: string): number {
    return this.state.editor.cardIds.filter((id) => id === cardId).length;
  }

  /**
   * Returns the total card count of the current deck.
   */
  getTotalCardCount(): number {
    return this.state.editor.cardIds.length;
  }

  // === Castle Type Selection ===

  /**
   * Select a castle type for the deck being edited.
   * Validates: Requirements 3.8, 3.9
   */
  selectCastleType(castleTypeName: CastleTypeName): void {
    const castleType = this.state.castleTypes.find((ct) => ct.name === castleTypeName);
    if (!castleType) return;

    this.state.editor.castleType = castleTypeName;
    this.rebuildUI();
  }

  /**
   * Get the full definition of the currently selected castle type.
   * Returns null if no castle type is selected.
   * Validates: Requirements 3.9
   */
  getSelectedCastleTypeDetails(): CastleTypeDefinition | null {
    if (!this.state.editor.castleType) return null;
    return (
      this.state.castleTypes.find((ct) => ct.name === this.state.editor.castleType) ?? null
    );
  }

  // === Deck Name ===

  /** Update the deck name */
  setDeckName(name: string): void {
    this.state.editor.name = name;
  }

  // === Save / Delete ===

  /**
   * Save the current deck after validation.
   * Returns true if saved successfully, false if validation failed.
   * Validates: Requirements 3.4, 3.5, 3.6, 3.8, 3.10
   */
  saveDeck(): boolean {
    const deck: DeckDefinition = {
      id: this.state.editor.id,
      name: this.state.editor.name,
      cardIds: [...this.state.editor.cardIds],
      castleType: this.state.editor.castleType as CastleTypeName,
    };

    const existingCardIds = this.state.availableCards.map((c) => c.id);
    const result = validateDeck(deck, existingCardIds);

    if (!result.valid) {
      this.state.errors = result.errors;
      return false;
    }

    this.state.errors = [];
    this.storageService.saveDeck(deck);
    this.refreshData();
    this.state.message = `Deck "${deck.name}" saved successfully.`;
    this.state.messageTimer = 3000;
    this.state.view = 'list';
    this.rebuildUI();
    return true;
  }

  /**
   * Delete a saved deck by ID.
   * Validates: Requirements 3.7
   */
  deleteDeck(deckId: string): void {
    this.storageService.deleteDeck(deckId);
    this.refreshData();
    this.state.message = 'Deck deleted.';
    this.state.messageTimer = 2000;
  }

  // === UI Helpers ===

  /**
   * Returns whether the deck can accept more cards.
   */
  canAddCards(): boolean {
    return this.state.editor.cardIds.length < DECK_MAX;
  }

  /**
   * Returns whether the current deck meets minimum size requirement.
   */
  meetsMinimumSize(): boolean {
    return this.state.editor.cardIds.length >= DECK_MIN;
  }

  // === Private ===

  private createUI(): void {
    try {
      if (typeof window !== 'undefined' && (window as any).__PIXI_APP__) {
        const app = (window as any).__PIXI_APP__ as Application;
        this.createPixiUI(app);
      }
    } catch {
      // Graceful fallback for testing - UI state is still managed via this.state
    }
  }

  private createPixiUI(app: Application): void {
    const container = new Container();
    this.container = container;

    const screenW = app.screen.width;
    const screenH = app.screen.height;

    // Background panel
    const bg = new Graphics();
    bg.rect(0, 0, screenW, screenH);
    bg.fill({ color: 0x1a1a2e });
    bg.eventMode = 'none'; // don't capture pointer events
    container.addChild(bg);

    // Title
    const title = new Text({
      text: 'Deck Builder',
      style: {
        fontFamily: 'Arial',
        fontSize: 36,
        fill: 0xffffff,
        align: 'center',
      },
    });
    title.anchor.set(0.5, 0);
    title.x = screenW / 2;
    title.y = 20;
    container.addChild(title);

    // Back button
    const backBtn = new Container();
    backBtn.eventMode = 'static';
    backBtn.cursor = 'pointer';
    const backBg = new Graphics();
    backBg.roundRect(0, 0, 100, 36, 6);
    backBg.fill({ color: 0x993333 });
    backBtn.addChild(backBg);
    const backLabel = new Text({
      text: 'Back',
      style: { fontFamily: 'Arial', fontSize: 16, fill: 0xffffff, align: 'center' },
    });
    backLabel.anchor.set(0.5);
    backLabel.x = 50;
    backLabel.y = 18;
    backBtn.addChild(backLabel);
    backBtn.x = 20;
    backBtn.y = 20;
    backBtn.on('pointerdown', () => this.goBack());
    container.addChild(backBtn);

    // --- Left Panel: Available Cards ---
    const panelY = 80;
    const leftX = 20;
    const leftW = screenW * 0.45;
    const panelH = screenH - 100;

    const leftPanel = new Graphics();
    leftPanel.roundRect(leftX, panelY, leftW, panelH, 8);
    leftPanel.fill({ color: 0x2a2a4a });
    leftPanel.stroke({ color: 0x444488, width: 1 });
    leftPanel.eventMode = 'none';
    container.addChild(leftPanel);

    const leftTitle = new Text({
      text: 'Available Cards',
      style: { fontFamily: 'Arial', fontSize: 20, fill: 0xccccff, align: 'left' },
    });
    leftTitle.x = leftX + 15;
    leftTitle.y = panelY + 12;
    container.addChild(leftTitle);

    // Show available cards or placeholder
    if (this.state.availableCards.length === 0) {
      const emptyLabel = new Text({
        text: 'No cards available.\nCreate cards in\nthe Card Designer.',
        style: { fontFamily: 'Arial', fontSize: 14, fill: 0x888888, align: 'center' },
      });
      emptyLabel.anchor.set(0.5, 0);
      emptyLabel.x = leftX + leftW / 2;
      emptyLabel.y = panelY + 60;
      container.addChild(emptyLabel);
    } else {
      let cardY = panelY + 50;
      for (const card of this.state.availableCards.slice(0, 12)) {
        const cardEntry = new Container();
        cardEntry.eventMode = 'static';
        cardEntry.cursor = 'pointer';

        const entryBg = new Graphics();
        entryBg.roundRect(0, 0, leftW - 30, 28, 4);
        entryBg.fill({ color: 0x3a3a5a });
        cardEntry.addChild(entryBg);

        const countInDeck = this.getCardCount(card.id);
        const cardLabel = new Text({
          text: `${card.name} (${card.type}) [${countInDeck}x]`,
          style: { fontFamily: 'Arial', fontSize: 12, fill: 0xddddff, align: 'left' },
        });
        cardLabel.x = 8;
        cardLabel.y = 6;
        cardEntry.addChild(cardLabel);

        cardEntry.x = leftX + 15;
        cardEntry.y = cardY;
        cardEntry.on('pointerdown', () => this.addCard(card.id));
        container.addChild(cardEntry);

        cardY += 34;
      }
    }

    // --- Right Panel: Current Deck ---
    const rightX = leftX + leftW + 20;
    const rightW = screenW - rightX - 20;

    const rightPanel = new Graphics();
    rightPanel.roundRect(rightX, panelY, rightW, panelH, 8);
    rightPanel.fill({ color: 0x2a2a4a });
    rightPanel.stroke({ color: 0x444488, width: 1 });
    rightPanel.eventMode = 'none';
    container.addChild(rightPanel);

    const rightTitle = new Text({
      text: 'Current Deck',
      style: { fontFamily: 'Arial', fontSize: 20, fill: 0xccccff, align: 'left' },
    });
    rightTitle.x = rightX + 15;
    rightTitle.y = panelY + 12;
    container.addChild(rightTitle);

    // Card count display
    const countText = new Text({
      text: `Cards: ${this.getTotalCardCount()} / ${DECK_MAX} (min: ${DECK_MIN})`,
      style: { fontFamily: 'Arial', fontSize: 14, fill: 0xaaaacc, align: 'left' },
    });
    countText.x = rightX + 15;
    countText.y = panelY + 42;
    container.addChild(countText);

    // Deck name input area
    const nameLabel = new Text({
      text: 'Deck Name:',
      style: { fontFamily: 'Arial', fontSize: 14, fill: 0xaaaacc, align: 'left' },
    });
    nameLabel.x = rightX + 15;
    nameLabel.y = panelY + 68;
    container.addChild(nameLabel);

    const nameInputBg = new Graphics();
    nameInputBg.roundRect(rightX + 110, panelY + 64, rightW - 135, 24, 4);
    nameInputBg.fill({ color: 0x3a3a5a });
    nameInputBg.stroke({ color: 0x555599, width: 1 });
    nameInputBg.eventMode = 'static';
    nameInputBg.cursor = 'pointer';
    nameInputBg.on('pointerdown', () => {
      const name = window.prompt('Enter deck name:', this.state.editor.name || '');
      if (name !== null) {
        this.setDeckName(name);
        this.rebuildUI();
      }
    });
    container.addChild(nameInputBg);

    const nameValue = new Text({
      text: this.state.editor.name || '(click to set name)',
      style: { fontFamily: 'Arial', fontSize: 12, fill: this.state.editor.name ? 0xffffff : 0x666688, align: 'left' },
    });
    nameValue.x = rightX + 116;
    nameValue.y = panelY + 70;
    container.addChild(nameValue);

    // Castle type selector
    const castleLabel = new Text({
      text: 'Castle Type:',
      style: { fontFamily: 'Arial', fontSize: 14, fill: 0xaaaacc, align: 'left' },
    });
    castleLabel.x = rightX + 15;
    castleLabel.y = panelY + 100;
    container.addChild(castleLabel);

    const castleTypes: CastleTypeName[] = ['Wizard Tower', 'Knight\'s Cathedral', 'Orc Den'];
    let castleX = rightX + 15;
    const castleY = panelY + 124;

    for (const ct of castleTypes) {
      const castleBtn = new Container();
      castleBtn.eventMode = 'static';
      castleBtn.cursor = 'pointer';

      const isSelected = this.state.editor.castleType === ct;
      const btnBg = new Graphics();
      btnBg.roundRect(0, 0, 100, 28, 4);
      btnBg.fill({ color: isSelected ? 0x446644 : 0x3a3a5a });
      btnBg.stroke({ color: isSelected ? 0x66aa66 : 0x555599, width: 1 });
      castleBtn.addChild(btnBg);

      const castleBtnLabel = new Text({
        text: ct,
        style: { fontFamily: 'Arial', fontSize: 10, fill: isSelected ? 0xffffff : 0xcccccc, align: 'center' },
      });
      castleBtnLabel.anchor.set(0.5);
      castleBtnLabel.x = 50;
      castleBtnLabel.y = 14;
      castleBtn.addChild(castleBtnLabel);

      castleBtn.x = castleX;
      castleBtn.y = castleY;
      castleBtn.on('pointerdown', () => this.selectCastleType(ct));
      container.addChild(castleBtn);

      castleX += 108;
    }

    // Deck contents list
    let deckCardY = castleY + 44;
    const uniqueCardIds = [...new Set(this.state.editor.cardIds)];
    for (const cardId of uniqueCardIds.slice(0, 8)) {
      const card = this.state.availableCards.find((c) => c.id === cardId);
      if (!card) continue;

      const deckEntry = new Container();
      deckEntry.eventMode = 'static';
      deckEntry.cursor = 'pointer';

      const deckEntryBg = new Graphics();
      deckEntryBg.roundRect(0, 0, rightW - 30, 24, 4);
      deckEntryBg.fill({ color: 0x3a3a5a });
      deckEntry.addChild(deckEntryBg);

      const count = this.getCardCount(cardId);
      const deckCardLabel = new Text({
        text: `${card.name} x${count}`,
        style: { fontFamily: 'Arial', fontSize: 12, fill: 0xddddff, align: 'left' },
      });
      deckCardLabel.x = 8;
      deckCardLabel.y = 5;
      deckEntry.addChild(deckCardLabel);

      // Remove button
      const removeBtn = new Text({
        text: '[-]',
        style: { fontFamily: 'Arial', fontSize: 12, fill: 0xff6666, align: 'right' },
      });
      removeBtn.x = rightW - 60;
      removeBtn.y = 5;
      removeBtn.eventMode = 'static';
      removeBtn.cursor = 'pointer';
      removeBtn.on('pointerdown', () => this.removeCard(cardId));
      deckEntry.addChild(removeBtn);

      deckEntry.x = rightX + 15;
      deckEntry.y = deckCardY;
      container.addChild(deckEntry);

      deckCardY += 30;
    }

    // Save Deck button
    const saveBtn = new Container();
    saveBtn.eventMode = 'static';
    saveBtn.cursor = 'pointer';
    const saveBg = new Graphics();
    saveBg.roundRect(0, 0, 120, 36, 6);
    saveBg.fill({ color: 0x336633 });
    saveBtn.addChild(saveBg);
    const saveLabel = new Text({
      text: 'Save Deck',
      style: { fontFamily: 'Arial', fontSize: 16, fill: 0xffffff, align: 'center' },
    });
    saveLabel.anchor.set(0.5);
    saveLabel.x = 60;
    saveLabel.y = 18;
    saveBtn.addChild(saveLabel);
    saveBtn.x = rightX + 15;
    saveBtn.y = panelY + panelH - 60;
    saveBtn.on('pointerdown', () => this.saveDeck());
    container.addChild(saveBtn);

    // New Deck button
    const newBtn = new Container();
    newBtn.eventMode = 'static';
    newBtn.cursor = 'pointer';
    const newBg = new Graphics();
    newBg.roundRect(0, 0, 120, 36, 6);
    newBg.fill({ color: 0x335566 });
    newBtn.addChild(newBg);
    const newLabel = new Text({
      text: 'New Deck',
      style: { fontFamily: 'Arial', fontSize: 16, fill: 0xffffff, align: 'center' },
    });
    newLabel.anchor.set(0.5);
    newLabel.x = 60;
    newLabel.y = 18;
    newBtn.addChild(newLabel);
    newBtn.x = rightX + 155;
    newBtn.y = panelY + panelH - 60;
    newBtn.on('pointerdown', () => this.startNewDeck());
    container.addChild(newBtn);

    // Error messages
    if (this.state.errors.length > 0) {
      const errorText = new Text({
        text: this.state.errors.join('\n'),
        style: { fontFamily: 'Arial', fontSize: 12, fill: 0xff4444, align: 'left' },
      });
      errorText.x = rightX + 15;
      errorText.y = panelY + panelH - 95;
      container.addChild(errorText);
    }

    // Success message
    if (this.state.message) {
      const msgText = new Text({
        text: this.state.message,
        style: { fontFamily: 'Arial', fontSize: 14, fill: 0x44ff44, align: 'center' },
      });
      msgText.anchor.set(0.5, 0);
      msgText.x = screenW / 2;
      msgText.y = screenH - 30;
      container.addChild(msgText);
    }

    app.stage.addChild(container);
  }

  private destroyUI(): void {
    if (this.container) {
      this.container.destroy({ children: true });
      this.container = null;
    }
  }

  /**
   * Rebuild the UI to reflect state changes (e.g., after adding/removing cards).
   */
  private rebuildUI(): void {
    this.destroyUI();
    this.createUI();
  }
}
