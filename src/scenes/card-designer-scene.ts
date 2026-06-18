import { Container, Graphics, Text, Application } from 'pixi.js';
import type { Scene, SceneManager } from './scene-manager';
import type { StorageService } from '../storage/storage-service';
import type { ConfigLoader } from '../config/config-loader';
import type {
  CardDefinition,
  ResourceType,
  AttributeDefinition,
  AttributeTag,
} from '../core/types';
import { validateCard, validateCardNameUnique } from '../core/card-validation';
import { calculateModifiedCost } from '../core/attribute-utils';

// === Form State Types ===

export interface HarvestEntry {
  resourceType: ResourceType;
  harvestRate: number;
}

export interface CardFormState {
  id: string | null; // null = creating new card, string = editing existing
  name: string;
  type: 'building' | 'unit-producing' | '';
  costType: ResourceType | '';
  costAmount: number;
  visualAppearance: string;
  // Building-specific
  harvestRadius: number;
  harvestEntries: HarvestEntry[];
  // Unit-producing-specific
  unitSpawnRate: number;
  unitHealth: number;
  unitAttackDamage: number;
  unitMovementSpeed: number;
  // Attributes
  selectedAttributes: AttributeTag[];
}

export interface DeleteConfirmation {
  cardId: string;
  cardName: string;
  deckNames: string[];
}

export interface CardDesignerState {
  form: CardFormState;
  cards: CardDefinition[];
  validationErrors: string[];
  deleteConfirmation: DeleteConfirmation | null;
  modifiedCost: number;
}

/**
 * Creates a blank form state for a new card.
 */
export function createEmptyForm(): CardFormState {
  return {
    id: null,
    name: '',
    type: '',
    costType: '',
    costAmount: 1,
    visualAppearance: '',
    harvestRadius: 1,
    harvestEntries: [{ resourceType: 'Food', harvestRate: 1 }],
    unitSpawnRate: 1,
    unitHealth: 1,
    unitAttackDamage: 1,
    unitMovementSpeed: 1,
    selectedAttributes: [],
  };
}

/**
 * Converts form state to a partial CardDefinition for validation and saving.
 */
export function formToCardDefinition(form: CardFormState): Partial<CardDefinition> {
  const partial: Partial<CardDefinition> = {
    name: form.name,
    type: form.type === '' ? undefined : form.type,
    costType: form.costType === '' ? undefined : (form.costType as ResourceType),
    costAmount: form.costAmount,
    visualAppearance: form.visualAppearance,
    harvestRadius: form.harvestRadius,
    harvestEntries: form.harvestEntries,
    unitSpawnRate: form.unitSpawnRate,
    unitHealth: form.unitHealth,
    unitAttackDamage: form.unitAttackDamage,
    unitMovementSpeed: form.unitMovementSpeed,
    attributes: form.selectedAttributes,
  };

  if (form.id !== null) {
    partial.id = form.id;
  }

  return partial;
}

/**
 * Converts a CardDefinition to form state for editing.
 */
export function cardToFormState(card: CardDefinition): CardFormState {
  return {
    id: card.id,
    name: card.name,
    type: card.type,
    costType: card.costType,
    costAmount: card.costAmount,
    visualAppearance: card.visualAppearance,
    harvestRadius: card.harvestRadius,
    harvestEntries: card.harvestEntries.length > 0
      ? card.harvestEntries.map((e) => ({ ...e }))
      : [{ resourceType: 'Food', harvestRate: 1 }],
    unitSpawnRate: card.unitSpawnRate,
    unitHealth: card.unitHealth,
    unitAttackDamage: card.unitAttackDamage,
    unitMovementSpeed: card.unitMovementSpeed,
    selectedAttributes: [...card.attributes],
  };
}

/**
 * CardDesignerScene - manages card creation, editing, and deletion.
 *
 * Implements the Scene interface for integration with the SceneManager.
 * All logic (validation, state management, attribute cost calculation) is
 * testable independently from PixiJS rendering.
 *
 * Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10
 */
export class CardDesignerScene implements Scene {
  private sceneManager: SceneManager;
  private storageService: StorageService;
  private configLoader: ConfigLoader;

  private state: CardDesignerState;
  private availableAttributes: AttributeDefinition[] = [];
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
      form: createEmptyForm(),
      cards: [],
      validationErrors: [],
      deleteConfirmation: null,
      modifiedCost: 1,
    };
  }

  // === Scene Lifecycle ===

  /**
   * Called when the scene is entered. Loads cards and attributes.
   * Validates: Requirements 2.6, 2.9
   */
  enter(): void {
    this.state.cards = this.storageService.loadCards();
    this.availableAttributes = this.configLoader.loadAttributes();
    this.resetForm();
    this.createUI();
  }

  /**
   * Called when the scene is exited. Cleans up state.
   */
  exit(): void {
    this.destroyUI();
    this.state.deleteConfirmation = null;
    this.state.validationErrors = [];
  }

  /**
   * Update loop (called every frame). The card designer is mostly event-driven,
   * so this is a no-op for now.
   */
  update(_dt: number): void {
    // Card designer is event-driven, no per-frame logic needed
  }

  /**
   * Render loop. In a full implementation, this would render the PixiJS UI.
   * The actual rendering is delegated to a separate UI layer.
   */
  render(): void {
    // PixiJS rendering would go here
  }

  // === Public API (for UI event handlers and testing) ===

  /**
   * Returns the current state of the card designer.
   */
  getState(): Readonly<CardDesignerState> {
    return this.state;
  }

  /**
   * Returns available attributes from the config.
   */
  getAvailableAttributes(): ReadonlyArray<AttributeDefinition> {
    return this.availableAttributes;
  }

  /**
   * Resets the form to a blank state for creating a new card.
   */
  resetForm(): void {
    this.state.form = createEmptyForm();
    this.state.validationErrors = [];
    this.state.deleteConfirmation = null;
    this.state.modifiedCost = this.state.form.costAmount;
  }

  /**
   * Loads a card into the form for editing.
   * Validates: Requirement 2.6
   */
  editCard(cardId: string): void {
    const card = this.state.cards.find((c) => c.id === cardId);
    if (!card) return;

    this.state.form = cardToFormState(card);
    this.state.validationErrors = [];
    this.state.deleteConfirmation = null;
    this.recalculateModifiedCost();
  }

  /**
   * Updates a form field value.
   */
  updateField<K extends keyof CardFormState>(field: K, value: CardFormState[K]): void {
    this.state.form[field] = value;

    // Recalculate modified cost when cost amount or attributes change
    if (field === 'costAmount' || field === 'selectedAttributes') {
      this.recalculateModifiedCost();
    }

    // Clear validation errors on edit
    if (this.state.validationErrors.length > 0) {
      this.state.validationErrors = [];
    }
  }

  /**
   * Adds a harvest entry to the form.
   * Validates: Requirement 2.2
   */
  addHarvestEntry(): void {
    this.state.form.harvestEntries.push({ resourceType: 'Food', harvestRate: 1 });
  }

  /**
   * Removes a harvest entry by index.
   */
  removeHarvestEntry(index: number): void {
    if (index >= 0 && index < this.state.form.harvestEntries.length) {
      this.state.form.harvestEntries.splice(index, 1);
    }
  }

  /**
   * Updates a harvest entry field at the given index.
   */
  updateHarvestEntry(index: number, field: keyof HarvestEntry, value: ResourceType | number): void {
    if (index >= 0 && index < this.state.form.harvestEntries.length) {
      if (field === 'resourceType') {
        this.state.form.harvestEntries[index].resourceType = value as ResourceType;
      } else {
        this.state.form.harvestEntries[index].harvestRate = value as number;
      }
    }
  }

  /**
   * Toggles an attribute on/off for the current card.
   * Validates: Requirement 2.9
   */
  toggleAttribute(tag: AttributeTag): void {
    const idx = this.state.form.selectedAttributes.indexOf(tag);
    if (idx >= 0) {
      this.state.form.selectedAttributes.splice(idx, 1);
    } else {
      this.state.form.selectedAttributes.push(tag);
    }
    this.recalculateModifiedCost();
  }

  /**
   * Attempts to save the current card. Validates before saving.
   * Returns true if save succeeded, false if validation failed.
   *
   * Validates: Requirements 2.4, 2.5, 2.8
   */
  saveCard(): boolean {
    const cardPartial = formToCardDefinition(this.state.form);

    // Run structural validation
    const validationResult = validateCard(cardPartial);
    if (!validationResult.valid) {
      this.state.validationErrors = validationResult.errors;
      return false;
    }

    // Run uniqueness validation
    const uniqueResult = validateCardNameUnique(
      this.state.form.name,
      this.state.cards,
      this.state.form.id ?? undefined
    );
    if (!uniqueResult.valid) {
      this.state.validationErrors = uniqueResult.errors;
      return false;
    }

    // Build the full CardDefinition
    const cardId = this.state.form.id ?? generateId();
    const card: CardDefinition = {
      id: cardId,
      name: this.state.form.name.trim(),
      type: this.state.form.type as 'building' | 'unit-producing',
      costType: this.state.form.costType as ResourceType,
      costAmount: this.state.form.costAmount,
      visualAppearance: this.state.form.visualAppearance,
      harvestRadius: this.state.form.harvestRadius,
      harvestEntries: this.state.form.harvestEntries.map((e) => ({ ...e })),
      unitSpawnRate: this.state.form.unitSpawnRate,
      unitHealth: this.state.form.unitHealth,
      unitAttackDamage: this.state.form.unitAttackDamage,
      unitMovementSpeed: this.state.form.unitMovementSpeed,
      attributes: [...this.state.form.selectedAttributes],
    };

    // Save via storage service
    this.storageService.saveCard(card);

    // Reload cards list
    this.state.cards = this.storageService.loadCards();

    // Reset form
    this.resetForm();
    return true;
  }

  /**
   * Initiates card deletion. If the card is used in decks, shows a confirmation.
   * Validates: Requirement 2.7
   */
  requestDeleteCard(cardId: string): void {
    const card = this.state.cards.find((c) => c.id === cardId);
    if (!card) return;

    // Check if card is used in any decks
    const decks = this.storageService.loadDecks();
    const decksUsingCard = decks.filter((d) => d.cardIds.includes(cardId));

    if (decksUsingCard.length > 0) {
      // Show confirmation with deck names
      this.state.deleteConfirmation = {
        cardId,
        cardName: card.name,
        deckNames: decksUsingCard.map((d) => d.name),
      };
    } else {
      // No decks use this card, delete immediately
      this.performDelete(cardId);
    }
  }

  /**
   * Confirms the pending deletion (after user saw the warning).
   * Validates: Requirement 2.7
   */
  confirmDelete(): void {
    if (this.state.deleteConfirmation) {
      this.performDelete(this.state.deleteConfirmation.cardId);
      this.state.deleteConfirmation = null;
    }
  }

  /**
   * Cancels a pending deletion.
   */
  cancelDelete(): void {
    this.state.deleteConfirmation = null;
  }

  /**
   * Navigates back to the main menu.
   */
  goBack(): void {
    this.sceneManager.goBack();
  }

  // === Private Helpers ===

  /**
   * Creates the PixiJS UI for the card designer scene.
   */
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

  /**
   * Builds the PixiJS v8 display objects for the card designer.
   */
  private createPixiUI(app: Application): void {
    const container = new Container();
    this.container = container;

    const screenW = app.screen.width;
    const screenH = app.screen.height;

    // Background panel
    const bg = new Graphics();
    bg.rect(0, 0, screenW, screenH);
    bg.fill({ color: 0x1a1a2e });
    bg.eventMode = 'none';
    container.addChild(bg);

    // Title
    const title = new Text({
      text: 'Card Designer',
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

    // --- Left Panel: Card Form ---
    const formX = 30;
    const formY = 80;
    const formW = screenW * 0.55;
    const formH = screenH - 100;

    const formPanel = new Graphics();
    formPanel.roundRect(formX, formY, formW, formH, 8);
    formPanel.fill({ color: 0x2a2a4a });
    formPanel.stroke({ color: 0x444488, width: 1 });
    formPanel.eventMode = 'none';
    container.addChild(formPanel);

    const formTitle = new Text({
      text: 'Create / Edit Card',
      style: { fontFamily: 'Arial', fontSize: 20, fill: 0xccccff, align: 'left' },
    });
    formTitle.x = formX + 15;
    formTitle.y = formY + 12;
    container.addChild(formTitle);

    // Form field labels
    const fields = [
      'Name:',
      'Type: [Building / Unit-Producing]',
      'Cost Type: [Food / Wood / Stone / Gold]',
      'Cost Amount:',
      'Visual Appearance:',
      'Harvest Radius:',
      'Harvest Entries:',
      'Unit Spawn Rate:',
      'Attributes:',
    ];

    let fieldY = formY + 50;
    for (const fieldLabel of fields) {
      const label = new Text({
        text: fieldLabel,
        style: { fontFamily: 'Arial', fontSize: 14, fill: 0xaaaacc, align: 'left' },
      });
      label.x = formX + 20;
      label.y = fieldY;
      container.addChild(label);

      // Placeholder input box
      const inputBg = new Graphics();
      inputBg.roundRect(formX + 200, fieldY - 3, formW - 230, 22, 4);
      inputBg.fill({ color: 0x3a3a5a });
      inputBg.stroke({ color: 0x555599, width: 1 });
      container.addChild(inputBg);

      fieldY += 36;
    }

    // Save button
    const saveBtn = new Container();
    saveBtn.eventMode = 'static';
    saveBtn.cursor = 'pointer';
    const saveBg = new Graphics();
    saveBg.roundRect(0, 0, 120, 36, 6);
    saveBg.fill({ color: 0x336633 });
    saveBtn.addChild(saveBg);
    const saveLabel = new Text({
      text: 'Save Card',
      style: { fontFamily: 'Arial', fontSize: 16, fill: 0xffffff, align: 'center' },
    });
    saveLabel.anchor.set(0.5);
    saveLabel.x = 60;
    saveLabel.y = 18;
    saveBtn.addChild(saveLabel);
    saveBtn.x = formX + 20;
    saveBtn.y = fieldY + 10;
    saveBtn.on('pointerdown', () => this.saveCard());
    container.addChild(saveBtn);

    // New Card button
    const newBtn = new Container();
    newBtn.eventMode = 'static';
    newBtn.cursor = 'pointer';
    const newBg = new Graphics();
    newBg.roundRect(0, 0, 120, 36, 6);
    newBg.fill({ color: 0x335566 });
    newBtn.addChild(newBg);
    const newLabel = new Text({
      text: 'New Card',
      style: { fontFamily: 'Arial', fontSize: 16, fill: 0xffffff, align: 'center' },
    });
    newLabel.anchor.set(0.5);
    newLabel.x = 60;
    newLabel.y = 18;
    newBtn.addChild(newLabel);
    newBtn.x = formX + 160;
    newBtn.y = fieldY + 10;
    newBtn.on('pointerdown', () => this.resetForm());
    container.addChild(newBtn);

    // --- Right Panel: Card List ---
    const listX = formX + formW + 20;
    const listW = screenW - listX - 20;
    const listH = formH;

    const listPanel = new Graphics();
    listPanel.roundRect(listX, formY, listW, listH, 8);
    listPanel.fill({ color: 0x2a2a4a });
    listPanel.stroke({ color: 0x444488, width: 1 });
    listPanel.eventMode = 'none';
    container.addChild(listPanel);

    const listTitle = new Text({
      text: 'Existing Cards',
      style: { fontFamily: 'Arial', fontSize: 20, fill: 0xccccff, align: 'left' },
    });
    listTitle.x = listX + 15;
    listTitle.y = formY + 12;
    container.addChild(listTitle);

    // Show existing cards or a placeholder
    if (this.state.cards.length === 0) {
      const emptyLabel = new Text({
        text: 'No cards yet.\nCreate one using\nthe form.',
        style: { fontFamily: 'Arial', fontSize: 14, fill: 0x888888, align: 'center' },
      });
      emptyLabel.x = listX + listW / 2;
      emptyLabel.y = formY + 80;
      emptyLabel.anchor.set(0.5, 0);
      container.addChild(emptyLabel);
    } else {
      let cardY = formY + 50;
      for (const card of this.state.cards.slice(0, 10)) {
        const cardEntry = new Container();
        cardEntry.eventMode = 'static';
        cardEntry.cursor = 'pointer';

        const entryBg = new Graphics();
        entryBg.roundRect(0, 0, listW - 20, 30, 4);
        entryBg.fill({ color: 0x3a3a5a });
        cardEntry.addChild(entryBg);

        const cardLabel = new Text({
          text: `${card.name} (${card.type})`,
          style: { fontFamily: 'Arial', fontSize: 13, fill: 0xddddff, align: 'left' },
        });
        cardLabel.x = 8;
        cardLabel.y = 7;
        cardEntry.addChild(cardLabel);

        cardEntry.x = listX + 10;
        cardEntry.y = cardY;
        cardEntry.on('pointerdown', () => this.editCard(card.id));
        container.addChild(cardEntry);

        cardY += 38;
      }
    }

    app.stage.addChild(container);
  }

  /**
   * Destroys the PixiJS UI and removes it from stage.
   */
  private destroyUI(): void {
    if (this.container) {
      this.container.destroy({ children: true });
      this.container = null;
    }
  }

  /**
   * Recalculates the modified cost based on base cost and selected attributes.
   * Validates: Requirement 2.10
   */
  private recalculateModifiedCost(): void {
    const selectedAttrs = this.getSelectedAttributeDefinitions();
    this.state.modifiedCost = calculateModifiedCost(
      this.state.form.costAmount,
      selectedAttrs
    );
  }

  /**
   * Returns the full AttributeDefinition objects for selected tags.
   */
  private getSelectedAttributeDefinitions(): AttributeDefinition[] {
    return this.state.form.selectedAttributes
      .map((tag) => this.availableAttributes.find((a) => a.tag === tag))
      .filter((a): a is AttributeDefinition => a !== undefined);
  }

  /**
   * Performs the actual deletion of a card.
   */
  private performDelete(cardId: string): void {
    this.storageService.deleteCard(cardId);
    this.state.cards = this.storageService.loadCards();

    // If the deleted card was being edited, reset the form
    if (this.state.form.id === cardId) {
      this.resetForm();
    }
  }
}

/**
 * Generates a simple unique ID for new cards.
 */
function generateId(): string {
  return `card-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}
