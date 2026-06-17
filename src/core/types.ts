// === Hex Coordinate System ===

export interface HexCoord {
  q: number; // axial column
  r: number; // axial row
}

// === Player Identity ===

export type PlayerId = 'player' | 'ai';

// === Terrain & Map System ===

export type TerrainType =
  | 'grass'
  | 'food'
  | 'trees'
  | 'stone'
  | 'iron'
  | 'gold-vein'
  | 'mana-crystal';

export interface MapDefinition {
  id: string;
  name: string; // 1-50 characters
  size: number; // 7-19 cells along each axis
  cells: { coord: HexCoord; terrain: TerrainType }[];
}

// === Resource System ===

export type ResourceType = 'Food' | 'Wood' | 'Stone' | 'Metal' | 'Gold' | 'Mana';

export interface ResourcePool {
  Food: number;
  Wood: number;
  Stone: number;
  Metal: number;
  Gold: number;
  Mana: number;
}

// === Entity Types ===

export interface Entity {
  id: string;
  owner: PlayerId;
  position: HexCoord;
  health: number;
  maxHealth: number;
}

export interface Building extends Entity {
  cardId: string;
  type: 'resource' | 'unit-producing';
  harvestRadius: number;
  harvestEntries: { resourceType: ResourceType; harvestRate: number }[];
  spawnRate: number; // seconds per unit (0 if resource-only)
  spawnTimer: number; // time accumulated toward next spawn
  occupiedCells: HexCoord[]; // multi-cell for Large attribute
  attributes: AttributeTag[];
}

export interface Unit extends Entity {
  buildingId: string; // spawned from
  attackDamage: number;
  movementSpeed: number; // hex cells per second
  targetId: string | null;
  path: HexCoord[];
  movementProgress: number; // 0-1 between current and next hex
  state: 'moving' | 'attacking' | 'idle';
  castleType: CastleTypeName; // for visual theme
  attributes: AttributeTag[];
}

export interface Castle extends Entity {
  castleType: CastleTypeName;
}

// === Card System ===

export interface CardDefinition {
  id: string;
  name: string;
  type: 'building' | 'unit-producing';
  costType: ResourceType;
  costAmount: number;
  visualAppearance: string;
  // Building properties
  harvestRadius: number;
  harvestEntries: { resourceType: ResourceType; harvestRate: number }[];
  // Unit properties (only for unit-producing)
  unitSpawnRate: number;
  unitHealth: number;
  unitAttackDamage: number;
  unitMovementSpeed: number;
  // Attributes applied
  attributes: AttributeTag[];
}

export interface DeckDefinition {
  id: string;
  name: string;
  cardIds: string[];
  castleType: CastleTypeName;
}

// === Attribute System ===

export type AttributeTag = string; // e.g., 'Large', 'Fast', 'Armored'

export interface AttributeDefinition {
  name: string;
  tag: AttributeTag;
  costModifier: { type: 'multiplier' | 'additive'; value: number };
  effects: AttributeEffect[];
}

export interface AttributeEffect {
  target: 'building' | 'unit' | 'both';
  property: string; // e.g., 'health', 'movementSpeed', 'harvestRate'
  modifier: { type: 'multiplier' | 'additive'; value: number };
}

// === Castle Types ===

export type CastleTypeName = 'Wizard Tower' | "Knight's Cathedral" | 'Orc Den';

export interface CastleTypeDefinition {
  name: CastleTypeName;
  startingHealth: number;
  unitTheme: string;
  startingResources: Partial<ResourcePool>;
  passiveProduction: Partial<ResourcePool>;
  passiveBonus: {
    target: 'buildings' | 'units';
    property: string;
    modifier: { type: 'multiplier'; value: number };
  };
  drawRate: number; // seconds between card draws
}

// === Hex Board ===

export interface HexCell {
  coord: HexCoord;
  terrain: TerrainType;
  resource: ResourceType | null; // derived from terrain via TERRAIN_TO_RESOURCE
  resourceAmount: number;
  entityId: string | null; // building or castle occupying this cell
}

export interface HexBoard {
  mapId: string; // id of the MapDefinition used to initialize this board
  size: number; // cells along each axis (7-19), from MapDefinition
  cells: Map<string, HexCell>; // key = "q,r", initialized from MapDefinition cells
  playerTerritory: Set<string>; // hex coord keys
  aiTerritory: Set<string>;
}

// === Match Statistics ===

export interface PlayerMatchStatistics {
  buildingsProduced: number;  // total buildings placed during the match
  unitsProduced: number;      // total units spawned during the match
  totalDamageDealt: number;   // sum of all attack damage applied to enemy entities
}

export interface MatchStatistics {
  player: PlayerMatchStatistics;
  ai: PlayerMatchStatistics;
}

// === Game State ===

export interface PlayerState {
  id: PlayerId;
  resources: ResourcePool;
  hand: CardDefinition[];
  deck: CardDefinition[]; // remaining draw pile
  castle: Castle;
  castleType: CastleTypeDefinition;
  drawTimer: number;
  passiveProductionActive: boolean; // true while castle alive; false after destruction
}

export interface GameState {
  board: HexBoard;
  players: Record<PlayerId, PlayerState>;
  buildings: Building[];
  units: Unit[];
  tickCount: number;
  elapsedTime: number;
  status: 'waiting-for-first-card' | 'active' | 'ended';
  winner: PlayerId | 'draw' | null;
  matchStatistics: MatchStatistics;
}
