import type { UUID } from '../types/schema';

// Intents are imported from ./intent.ts
// import { Intent } from './intent'; // Unused interface import


// --- Commands ---
// A Command is a reified operation that can be executed and undone.
export interface Command {
    id: UUID;
    name: string; // For UI display (e.g. "Draw Wall")
    execute: () => void;
    undo: () => void;
}

// --- Manager ---
export class UndoRedoManager {
    private history: Command[] = [];
    private future: Command[] = [];
    private static MAX_HISTORY = 50;

    execute(command: Command) {
        command.execute();
        this.history.push(command);
        if (this.history.length > UndoRedoManager.MAX_HISTORY) {
            this.history.shift();
        }
        this.future = []; // Clear redo stack on new action
    }

    undo() {
        const command = this.history.pop();
        if (command) {
            command.undo();
            this.future.push(command);
        }
    }

    redo() {
        const command = this.future.pop();
        if (command) {
            command.execute();
            this.history.push(command);
        }
    }

    get canUndo() { return this.history.length > 0; }
    get canRedo() { return this.future.length > 0; }
}
