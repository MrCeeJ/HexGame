import type { CardDefinition, DeckDefinition } from '../core/types';

const CARDS_KEY = 'hex-deckbuilder:cards';
const DECKS_KEY = 'hex-deckbuilder:decks';

export interface StorageService {
  saveCard(card: CardDefinition): void;
  loadCards(): CardDefinition[];
  deleteCard(id: string): void;
  saveDeck(deck: DeckDefinition): void;
  loadDecks(): DeckDefinition[];
  deleteDeck(id: string): void;
  seedExampleData(): Promise<void>;
  exportCards(): string;
  exportDecks(): string;
  importCards(json: string): void;
  importDecks(json: string): void;
}

export class LocalStorageService implements StorageService {
  saveCard(card: CardDefinition): void {
    const cards = this.loadCards();
    const existingIndex = cards.findIndex((c) => c.id === card.id);
    if (existingIndex >= 0) {
      cards[existingIndex] = card;
    } else {
      cards.push(card);
    }
    localStorage.setItem(CARDS_KEY, JSON.stringify(cards));
  }

  loadCards(): CardDefinition[] {
    try {
      const raw = localStorage.getItem(CARDS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed;
    } catch (error) {
      console.error('Failed to load cards from localStorage:', error);
      return [];
    }
  }

  deleteCard(id: string): void {
    const cards = this.loadCards();
    const filtered = cards.filter((c) => c.id !== id);
    localStorage.setItem(CARDS_KEY, JSON.stringify(filtered));
  }

  saveDeck(deck: DeckDefinition): void {
    const decks = this.loadDecks();
    const existingIndex = decks.findIndex((d) => d.id === deck.id);
    if (existingIndex >= 0) {
      decks[existingIndex] = deck;
    } else {
      decks.push(deck);
    }
    localStorage.setItem(DECKS_KEY, JSON.stringify(decks));
  }

  loadDecks(): DeckDefinition[] {
    try {
      const raw = localStorage.getItem(DECKS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed;
    } catch (error) {
      console.error('Failed to load decks from localStorage:', error);
      return [];
    }
  }

  deleteDeck(id: string): void {
    const decks = this.loadDecks();
    const filtered = decks.filter((d) => d.id !== id);
    localStorage.setItem(DECKS_KEY, JSON.stringify(filtered));
  }

  /**
   * Seeds example cards and decks into localStorage on first launch.
   * If localStorage already contains cards or decks, this is a no-op.
   */
  async seedExampleData(): Promise<void> {
    const existingCards = localStorage.getItem(CARDS_KEY);
    const existingDecks = localStorage.getItem(DECKS_KEY);

    // Only seed if both are empty (first launch)
    if (existingCards || existingDecks) {
      return;
    }

    try {
      const [cardsResponse, decksResponse] = await Promise.all([
        fetch('/data/example-cards.json'),
        fetch('/data/example-decks.json'),
      ]);

      if (!cardsResponse.ok) {
        console.warn('[StorageService] Failed to fetch example cards:', cardsResponse.status);
        return;
      }
      if (!decksResponse.ok) {
        console.warn('[StorageService] Failed to fetch example decks:', decksResponse.status);
        return;
      }

      const cards: CardDefinition[] = await cardsResponse.json();
      const decks: DeckDefinition[] = await decksResponse.json();

      if (Array.isArray(cards) && cards.length > 0) {
        localStorage.setItem(CARDS_KEY, JSON.stringify(cards));
      }
      if (Array.isArray(decks) && decks.length > 0) {
        localStorage.setItem(DECKS_KEY, JSON.stringify(decks));
      }

      console.log(`[StorageService] Seeded ${cards.length} example cards and ${decks.length} example decks.`);
    } catch (error) {
      console.warn('[StorageService] Failed to seed example data:', error);
    }
  }

  /**
   * Exports all cards as a JSON string for download.
   */
  exportCards(): string {
    const cards = this.loadCards();
    return JSON.stringify(cards, null, 2);
  }

  /**
   * Exports all decks as a JSON string for download.
   */
  exportDecks(): string {
    const decks = this.loadDecks();
    return JSON.stringify(decks, null, 2);
  }

  /**
   * Imports cards from a JSON string and saves them to localStorage.
   * Replaces all existing cards.
   */
  importCards(json: string): void {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) {
      throw new Error('Invalid cards data: expected an array');
    }
    localStorage.setItem(CARDS_KEY, JSON.stringify(parsed));
  }

  /**
   * Imports decks from a JSON string and saves them to localStorage.
   * Replaces all existing decks.
   */
  importDecks(json: string): void {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) {
      throw new Error('Invalid decks data: expected an array');
    }
    localStorage.setItem(DECKS_KEY, JSON.stringify(parsed));
  }
}
