// Delat kontrakt mellan spelmotor (src/game) och UI (src/ui). Ändra inte utan att uppdatera båda.

export type GoodId = 'spannmal' | 'malm' | 'olja' | 'stal' | 'kaffe' | 'bilar' | 'elektronik';
export type PortId =
  | 'goteborg' | 'lulea' | 'helsingfors' | 'newyork' | 'houston' | 'losangeles' | 'santos' | 'lagos' | 'kapstaden'
  | 'pireus' | 'dubai' | 'mumbai' | 'singapore' | 'shanghai' | 'sydney';
export type ZoneId =
  | 'ostersjon' | 'bottenhavet' | 'atlanten' | 'karibien' | 'panama' | 'guineabukten' | 'sydatlanten' | 'suez'
  | 'rodahavet' | 'adenviken' | 'hormuz' | 'indiska' | 'malacka' | 'sydkinesiska' | 'japanskahavet' | 'stilla';
export type NodeId = string; // port-id, knutpunkt-id (gibraltar, suez, aden, panama, aland) eller "a~b~i" för sjöruta

export interface Good { id: GoodId; basePrice: number }

export interface Port {
  id: PortId;
  x: number; y: number;          // i kartans viewBox (1600 x 1000)
  always: GoodId[];              // varor hamnen alltid producerar (Göteborg: bilar)
  producePool: GoodId[];         // övriga varor hamnen KAN producera; scenariot fyller på så att hamnen får 1-2 varor (båda tomma för HUB_PORT)
}

export interface Market { produces: GoodId[]; demands: GoodId[] } // produces: säljs här billigt, kan inte säljas hit. demands: köps här dyrt

// Världsläge: en förutsättning som gäller hela partiet. Varje scenario har två.
export interface WorldEvent {
  id: string;
  goodFactor?: Partial<Record<GoodId, number>>;        // multiplicerar varans baspris
  cardWeight?: Partial<Record<EventCardId, number>>;   // multiplicerar kortets vikt
  closed?: NodeId[];                                   // knutpunkter som är stängda hela partiet (går inte att passera)
  demandFactor?: number;                               // multiplicerar DEMAND_FACTOR
  upgradeFactor?: number;                              // multiplicerar uppgraderingskostnader (round5)
  startCash?: number;                                  // läggs till START_CASH
  exclusive?: string;                                  // två världslägen med samma grupp dras aldrig tillsammans
}

// Slumpas fram ur GameConfig.seed av generateScenario. Samma seed = samma scenario.
export interface Scenario {
  seed: number;                  // visas som "Scenario nr"
  worldEvents: string[];         // två WorldEvent-id
  startPort: PortId;
  markets: Record<PortId, Market>;
  basePrices: Record<GoodId, number>;  // efter slumpvariation och goodFactor, avrundat till 5
  closed: NodeId[];
}

export interface MapNode {
  id: NodeId;
  x: number; y: number;
  kind: 'port' | 'sea' | 'event';
  zone?: ZoneId;                 // finns på alla händelserutor; styr vilka kort som kan dras
}

export interface Route {
  a: NodeId; b: NodeId;          // hamn eller knutpunkt
  ctrl: [number, number];        // kontrollpunkt för kvadratisk bezier a -> b
  nodes: NodeId[];               // sjörutor i ordning från a till b
  wrap: boolean;                 // rutten korsar kartkanten (Stilla havet): rita från a till (b.x - MAP_W, b.y), och samma kurva förskjuten +MAP_W
}

export type UpgradeKind = 'lastrum' | 'motor' | 'vakter';

export interface Player {
  id: number;
  name: string;
  color: string;
  isAI: boolean;
  cash: number;
  position: NodeId;
  cargo: GoodId[];               // en post per enhet
  holdSize: number;              // 3..5
  engineLevel: number;           // 0..2, läggs till tärningsslaget
  guards: boolean;               // väpnade vakter: stoppar pirater
  skipTurns: number;
  gpsJammed: boolean;            // nästa slag halveras (avrundas uppåt)
}

export interface Contract {
  id: number;
  good: GoodId;
  to: PortId;
  reward: number;                // bonus utöver försäljningspriset
}

export type Phase =
  | 'roll'   // slå tärning, eller 'stay' om man ligger i hamn
  | 'move'   // välj mål bland legalMoves
  | 'port'   // handla / uppgradera, sedan endTurn
  | 'done'   // till sjöss efter flytt: bara endTurn
  | 'over';

export type EventEffect =
  | 'bonusMove'   // 3 extra steg direkt (ingen ny händelse vid landning)
  | 'skipTurn'    // stå över nästa tur
  | 'loseCargo'   // förlora en slumpad last; tom: förlora min(cash, 200). Om kortet är blockable och spelaren har vakter: ingen effekt
  | 'gainCash'    // +150..300 kr (multipel av 50)
  | 'payPercent'  // betala min(300, round5(cash * 0.1))
  | 'gainGood'    // en slumpad vara om plats finns, annars +100 kr
  | 'halveNext'   // gpsJammed = true
  | 'embargo'     // en slumpad hamn (ej HUB_PORT, ej redan under embargo) stängs för all handel t.o.m. runda round + EMBARGO_ROUNDS
  | 'nothing';

export type EventCardId =
  | 'vaderruttning' | 'fraktrusning' | 'tullar' | 'spotfrakt' | 'lugnsjo' | 'orkan' | 'overbord'
  | 'gpsstorning' | 'skuggflotta' | 'kanalstopp' | 'kanalavgift' | 'dronare' | 'forsakring'
  | 'pirater' | 'beslag' | 'torka' | 'nattligatullar' | 'embargo' | 'robottest' | 'vapenfrakt' | 'is';

export interface EventCard {
  id: EventCardId;
  effect: EventEffect;
  blockable?: boolean;           // stoppas av väpnade vakter
  zones?: ZoneId[];              // saknas = kan dras överallt
  weight: number;
}

export interface GameState {
  scenario: Scenario;
  players: Player[];
  current: number;               // index i players
  round: number;                 // börjar på 1
  phase: Phase;
  steps: number;                 // kvarvarande steg i 'move'
  lastRoll: number | null;       // tärningens ögon (utan bonus)
  bonusMove: boolean;            // sant under bonusflytt: ingen ny händelse utlöses
  saturation: Record<string, number>; // nyckel `${port}:${good}`, 1 = full efterfrågan, min 0.5
  embargo: { port: PortId; untilRound: number } | null; // köp/sälj/kontrakt i hamnen spärrat medan round <= untilRound (uppgradering går bra)
  contracts: Contract[];         // alltid 3 öppna
  nextContractId: number;
  goal: number;
  finalRound: boolean;           // någon har nått målet; spelet slutar när rundan är klar
  winner: number | null;         // player id
  rng: number;                   // tillstånd för seedad slump
}

export interface GameConfig {
  players: { name: string; color: string; isAI: boolean }[];
  goal: number;
  seed: number;                  // scenarionummer 1..999999; styr både scenario och all slump
}

export type Action =
  | { type: 'roll' }
  | { type: 'stay' }                                   // endast i hamn under 'roll': gå till 'port' utan att flytta
  | { type: 'move'; to: NodeId }
  | { type: 'buy'; good: GoodId; qty: number }
  | { type: 'sell'; good: GoodId; qty: number }
  | { type: 'upgrade'; kind: UpgradeKind }
  | { type: 'endTurn' };

// Vad ett draget kort ledde till. UI:t formulerar texten.
export type CardOutcome =
  | { kind: 'bonusMove'; steps: number }
  | { kind: 'skipTurn' }
  | { kind: 'blocked' }                                // vakterna stoppade kortet
  | { kind: 'lostCargo'; good: GoodId }
  | { kind: 'lostCash'; amount: number }
  | { kind: 'gainedCash'; amount: number }
  | { kind: 'paid'; amount: number }
  | { kind: 'gainedGood'; good: GoodId }
  | { kind: 'halveNext' }
  | { kind: 'embargo'; port: PortId; untilRound: number }
  | { kind: 'nothing' };

// Händelser som UI:t animerar/loggar, i den ordning de inträffade.
export type GameEvent =
  | { type: 'rolled'; player: number; die: number; steps: number }
  | { type: 'moved'; player: number; path: NodeId[] }              // inkl. start- och slutnod
  | { type: 'card'; player: number; card: EventCardId; outcome: CardOutcome }
  | { type: 'bought'; player: number; good: GoodId; qty: number; total: number }
  | { type: 'sold'; player: number; good: GoodId; qty: number; total: number }
  | { type: 'contract'; player: number; contract: Contract }
  | { type: 'upgraded'; player: number; kind: UpgradeKind; cost: number }
  | { type: 'skipped'; player: number }                            // stod över p.g.a. storm
  | { type: 'turnStart'; player: number; round: number }
  | { type: 'finalRound'; player: number }
  | { type: 'gameOver'; winner: number };

export interface ActionResult { state: GameState; events: GameEvent[] }
