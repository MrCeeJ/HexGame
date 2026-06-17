import type {
  AttributeDefinition,
  CastleTypeDefinition,
  DeckDefinition,
  MapDefinition,
  TerrainType,
} from '../core/types';

/**
 * Valid terrain types used for map validation.
 */
const VALID_TERRAIN_TYPES: Set<string> = new Set([
  'grass',
  'food',
  'trees',
  'stone',
  'iron',
  'gold-vein',
  'mana-crystal',
]);

/**
 * Validates that a terrain type string is one of the valid TerrainType values.
 */
function isValidTerrainType(terrain: unknown): terrain is TerrainType {
  return typeof terrain === 'string' && VALID_TERRAIN_TYPES.has(terrain);
}

/**
 * Validates that a map definition has all required cells and valid terrain types.
 * A valid map with size N (must be odd) must have cells covering a square grid
 * from -floor(N/2) to floor(N/2) for both q and r axes (N*N cells total).
 * All cells must have valid terrain types and no duplicates.
 *
 * Validates: Requirements 14.5, 14.8
 */
function isValidMap(map: unknown): map is MapDefinition {
  if (!map || typeof map !== 'object') return false;

  const m = map as Record<string, unknown>;

  // Validate basic structure
  if (typeof m.id !== 'string' || m.id.length === 0) return false;
  if (typeof m.name !== 'string' || m.name.length < 1 || m.name.length > 50) return false;
  if (typeof m.size !== 'number' || m.size < 7 || m.size > 19) return false;
  if (!Array.isArray(m.cells)) return false;

  const size = m.size;

  // Size must be odd (per design: rectangular board with odd column count)
  if (size % 2 === 0) return false;

  // Must have at least one cell
  if (m.cells.length === 0) return false;

  // Validate each cell has valid structure and terrain
  const foundCoords = new Set<string>();
  let minQ = Infinity, maxQ = -Infinity, minR = Infinity, maxR = -Infinity;
  for (const cell of m.cells as unknown[]) {
    if (!cell || typeof cell !== 'object') return false;

    const c = cell as Record<string, unknown>;
    if (!c.coord || typeof c.coord !== 'object') return false;

    const coord = c.coord as Record<string, unknown>;
    if (typeof coord.q !== 'number' || typeof coord.r !== 'number') return false;

    // Check terrain type is valid
    if (!isValidTerrainType(c.terrain)) return false;

    const key = `${coord.q},${coord.r}`;

    // Check for duplicate coordinates
    if (foundCoords.has(key)) return false;

    foundCoords.add(key);

    if (coord.q < minQ) minQ = coord.q;
    if (coord.q > maxQ) maxQ = coord.q;
    if (coord.r < minR) minR = coord.r;
    if (coord.r > maxR) maxR = coord.r;
  }

  // Verify no duplicates reduced the count
  if (foundCoords.size !== m.cells.length) return false;

  // Verify the grid is complete: columns span matches size, and all cells are present
  const cols = maxQ - minQ + 1;
  const rows = maxR - minR + 1;
  if (cols !== size) return false;
  const expectedCellCount = cols * rows;
  if (foundCoords.size !== expectedCellCount) return false;

  return true;
}

/**
 * ConfigLoader provides synchronous access to game configuration data.
 * Data must be loaded via the async `initialize()` method before accessing.
 *
 * Validates: Requirements 12.1, 13.1, 13.2, 14.1, 14.5, 14.7, 14.8
 */
export class ConfigLoader {
  private attributes: AttributeDefinition[] = [];
  private castleTypes: CastleTypeDefinition[] = [];
  private maps: MapDefinition[] = [];
  private aiDecks: DeckDefinition[] = [];
  private initialized = false;

  /**
   * Initializes the config loader by fetching all data files.
   * Must be called before using any load methods.
   */
  async initialize(): Promise<void> {
    const [attributesData, castleTypesData, mapsData, aiDecksData] = await Promise.all([
      this.fetchJson<AttributeDefinition[]>('/data/attributes.json'),
      this.fetchJson<CastleTypeDefinition[]>('/data/castle-types.json'),
      this.fetchJson<unknown[]>('/data/maps.json'),
      this.fetchJson<DeckDefinition[]>('/data/ai-decks.json').catch(() => []),
    ]);

    this.attributes = attributesData;
    this.castleTypes = castleTypesData;
    this.aiDecks = aiDecksData;

    // Validate maps - reject maps with invalid terrain types or missing cells
    this.maps = (mapsData ?? []).filter((mapData) => {
      if (!isValidMap(mapData)) {
        console.warn(`[ConfigLoader] Rejected invalid map definition:`, mapData);
        return false;
      }
      return true;
    }) as MapDefinition[];

    this.initialized = true;
  }

  /**
   * Creates a ConfigLoader pre-loaded with provided data.
   * Useful for testing without needing fetch/network access.
   */
  static createFromData(data: {
    attributes?: AttributeDefinition[];
    castleTypes?: CastleTypeDefinition[];
    maps?: unknown[];
    aiDecks?: DeckDefinition[];
  }): ConfigLoader {
    const loader = new ConfigLoader();
    loader.attributes = data.attributes ?? [];
    loader.castleTypes = data.castleTypes ?? [];
    loader.aiDecks = data.aiDecks ?? [];

    // Validate maps even when created from data
    loader.maps = (data.maps ?? []).filter((mapData) => {
      if (!isValidMap(mapData)) {
        console.warn(`[ConfigLoader] Rejected invalid map definition:`, mapData);
        return false;
      }
      return true;
    }) as MapDefinition[];

    loader.initialized = true;
    return loader;
  }

  /**
   * Returns all loaded attribute definitions.
   */
  loadAttributes(): AttributeDefinition[] {
    this.ensureInitialized();
    return this.attributes;
  }

  /**
   * Returns all loaded castle type definitions.
   */
  loadCastleTypes(): CastleTypeDefinition[] {
    this.ensureInitialized();
    return this.castleTypes;
  }

  /**
   * Returns all valid loaded map definitions.
   * Maps with invalid terrain types or missing cells are excluded.
   */
  loadMaps(): MapDefinition[] {
    this.ensureInitialized();
    return this.maps;
  }

  /**
   * Returns all loaded AI deck definitions.
   */
  loadAIDecks(): DeckDefinition[] {
    this.ensureInitialized();
    return this.aiDecks;
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error(
        '[ConfigLoader] Not initialized. Call initialize() or use createFromData() before accessing data.'
      );
    }
  }

  private async fetchJson<T>(path: string): Promise<T> {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`[ConfigLoader] Failed to fetch ${path}: ${response.status} ${response.statusText}`);
    }
    return response.json() as Promise<T>;
  }
}

// Export validation utilities for testing
export { isValidMap, isValidTerrainType };
