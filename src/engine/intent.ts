
import type { UUID, Vector2 } from '../types/schema';

// --- Intents ---
// An Intent is a high-level user intention, before it becomes a concrete command.
export type IntentType = 'DRAW_WALL' | 'MOVE_ELEMENT' | 'DELETE_ELEMENT';

export interface BaseIntent {
    type: IntentType;
}

export interface DrawWallIntent extends BaseIntent {
    type: 'DRAW_WALL';
    start: Vector2;
    end: Vector2;
    levelId: UUID;
}

export interface MoveElementIntent extends BaseIntent {
    type: 'MOVE_ELEMENT';
    elementIds: UUID[];
    delta: Vector2;
}

export type Intent = DrawWallIntent | MoveElementIntent;
